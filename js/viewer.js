// The interior viewer: a cutaway model you can orbit and a space you can walk through, with
// the real city outside its windows and the real sun moving over it. What the interior is
// (a hotel room, an apartment) comes from a builder such as interior-deluxe.js.
import * as THREE from 'three';
import { HIGH, DETAILED, SHADOW_SIZE, sizeRenderer } from './quality.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { satelliteGround, bearing, toLatLon } from './geo.js';
import { buildCity, buildVodno } from './exterior.js';
import { createPanorama } from './panorama.js';
import { daylight, createSky, SEASONS } from './daylight.js';
import { clamp, smooth } from './kit.js';

const RADIUS = 0.22;
const STUDIO = new THREE.Color(0x10141f);
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

// Contact shade: the darkening where surfaces meet (under furniture, in corners, behind
// cushions) that makes objects sit in a room instead of floating in it. Glass, sheer
// fabric and cut-out leaves are left out of the depth picture it is worked out from.
class ContactShade extends GTAOPass {
  overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      const m = o.material;
      const clear = o.isMesh && m && !Array.isArray(m) && (m.transparent || m.alphaTest > 0);
      if (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || clear) o.visible = false;
    });
  }
}

/** Loads an .hdr panorama and hands back the light it gives, ready to use as an environment. */
export function loadProbe(renderer, url, done) {
  new RGBELoader().load(url, (hdr) => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const map = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
    done(map);
  }, undefined, (err) => console.error(`Could not load the light probe ${url}`, err));
}

/**
 * @param canvas     where to draw
 * @param interior   what a builder returned: size, group, cutaway parts, blocks, viewpoints
 * @param options    siteUrl: the surroundings to load, or null for a property that stands
 *                   nowhere in particular (it gets open ground of the colour `ground` and
 *                   the sky); subject(world): draws the building itself into the view
 *                   outside; hooks: onMode, onPov, onAttribution, onLook, onFrame, onLevel
 *                   (the floor you stand on changed), onGrab (the visitor took the view);
 *                   light: { room, sky, turn, shade, shadows } for photographic lighting:
 *                   light probes (.hdr) for the interior and for the view outside, the
 *                   room probe's turn about the vertical, contact shade, outdoor shadows
 */
export function createViewer(canvas, interior, { siteUrl = 'data/site.json', subject = null, hooks = {}, light = null, ground = 0x77806c } = {}) {
  const { w: W, d: D, h: H } = interior.size;
  const EYE = interior.eye ?? 1.6;
  // The floors you can stand on. A builder with one floor gives only `blocks`.
  const levels = interior.levels || [{ y: 0, blocks: interior.blocks }];
  const links = interior.links || [];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  scene.add(interior.group);
  let probed = false;
  if (light?.room) {
    loadProbe(renderer, light.room, (map) => {
      scene.environment = map;
      scene.environmentRotation.y = light.turn ?? 0;
      probed = true;
      applyLook();
    });
  }
  let shade = null;
  if (light?.shade) {
    const samples = COARSE || !HIGH ? 8 : 16;
    shade = new ContactShade(scene, camera, 4, 4, undefined, { radius: 0.42, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples }, { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples });
    shade.output = GTAOPass.OUTPUT.Off;
  }
  const shadeSize = new THREE.Vector2();
  const bufferSize = new THREE.Vector2();

  // ---- Outside the windows: the real surroundings ------------------------------------
  // A second scene holds the neighbourhood as it is: satellite imagery on the ground, the
  // OpenStreetMap buildings standing on it, Vodno on the horizon. It is moved so that the
  // interior sits exactly where it is in the building, at its real height and facing the
  // way it faces.
  const worldScene = new THREE.Scene();
  worldScene.fog = new THREE.Fog(0xcbd9e8, 900, 16000);
  const world = new THREE.Group();
  world.matrixAutoUpdate = false;
  worldScene.add(world);
  const worldCam = new THREE.PerspectiveCamera(40, 1, 1.5, 24000);
  const worldHemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a8478, 1.9);
  const worldSun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  world.add(worldHemi, worldSun, worldSun.target);
  if (light?.shadows) {
    const far = light.shadows;
    worldSun.castShadow = true;
    worldSun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    Object.assign(worldSun.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: 100, far: 1900 });
    worldSun.shadow.camera.updateProjectionMatrix();
    worldSun.shadow.bias = -0.0006;
    worldSun.shadow.normalBias = 0.25;
  }
  let skyProbed = false;
  if (light?.sky) {
    loadProbe(renderer, light.sky, (map) => {
      worldScene.environment = map;
      skyProbed = true;
      applyLook();
    });
  }
  const sky = createSky(20000);
  world.add(sky.mesh);
  const worldParts = { city: null, vodno: null, ready: false, loading: false };
  // Or, in place of the model: 360° photographs of a view, one for each time of day.
  const photo = createPanorama(renderer, { coarse: !DETAILED, onShot: (shot) => hooks.onPhoto?.(shot) });

  async function buildWorld() {
    if (worldParts.ready || worldParts.loading) return;
    worldParts.loading = true;
    const base = new THREE.Mesh(
      new THREE.CircleGeometry(19000, 48),
      new THREE.MeshStandardMaterial({ color: ground, roughness: 1 }),
    );
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.5;
    world.add(base);
    if (!siteUrl) {
      worldParts.ready = true;
      applyLook();
      return;
    }
    try {
      const site = await (await fetch(siteUrl)).json();
      const ground = satelliteGround({
        material: (map) => new THREE.MeshStandardMaterial({ map, roughness: 1, color: new THREE.Color().setScalar(site.gain?.ground ?? 1.25) }),
        onAttribution: (text) => hooks.onAttribution?.(text),
      });
      world.add(ground);
      worldParts.city = buildCity(world, site, ground.userData.rings);
      // A site that streams a surveyed city (site.tiles) has its own horizon.
      worldParts.vodno = site.tiles ? null : buildVodno(world, site.vodno);
      subject?.(world, site, { camera: worldCam, renderer });
      worldParts.ready = true;
      applyLook();
    } catch (err) {
      console.error('Could not build the view outside the window', err);
    }
  }

  // Where the interior stands in the site's frame: origin, floor height, turn about the
  // vertical. The surroundings get the opposite move, so the interior stays at the origin.
  const anchor = new THREE.Object3D();
  const toSite = new THREE.Quaternion();
  function place({ x = 0, z = 0, y = 0, yaw = 0 } = {}) {
    anchor.position.set(x, y, z);
    anchor.rotation.set(0, yaw, 0);
    anchor.updateMatrix();
    toSite.copy(anchor.quaternion);
    world.matrix.copy(anchor.matrix).invert();
    world.updateMatrixWorld(true);
  }
  place();

  /** Where the main window is on the map, and the compass bearing it looks along. */
  function windowGeo() {
    const win = interior.window;
    const out = new THREE.Vector3(win.x + win.nx * 24, 0, win.z + win.nz * 24).applyMatrix4(anchor.matrix);
    const n = new THREE.Vector3(win.nx, 0, win.nz).applyQuaternion(toSite);
    return { ...toLatLon(out.x, out.z), heading: (bearing(n.x, n.z) + 360) % 360, height: anchor.position.y + EYE };
  }

  // ---- Lights ----------------------------------------------------------------------
  const centre = new THREE.Vector3(W / 2, 0.4, D / 2);
  const reach = Math.hypot(W, D) / 2 + 2.5;
  const hemi = new THREE.HemisphereLight(0xfff2e0, 0x4a3c30, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.target.position.copy(centre);
  scene.add(sun, sun.target);
  // Light from the sky that comes in through the glass, with no direct sun in it.
  const skyFill = new THREE.DirectionalLight(0x7f95d8, 0.7);
  const win = interior.window;
  skyFill.position.set(win.x + win.nx * 6, 3, win.z + win.nz * 6);
  skyFill.target.position.set(win.x - win.nx * 3, 0.5, win.z - win.nz * 3);
  scene.add(skyFill, skyFill.target);

  let hour = 19.5;
  let season = SEASONS[0];
  let look = daylight(hour, season);
  let windowView = 'model'; // model | street
  let streetReady = false;
  const pov = { heading: null, pitch: null, fov: null };
  const fwd = new THREE.Vector3();
  const skyColor = new THREE.Color();
  const tmpColor = new THREE.Color();
  const tmpDir = new THREE.Vector3();
  const DAY_FILL = new THREE.Color(0xdfe9ff);
  const NIGHT_FILL = new THREE.Color(0x7f95d8);
  const DAY_ROOM = new THREE.Color(0xf4f7ff);
  const NIGHT_ROOM = new THREE.Color(0xfff0dc);
  const DAY_GROUND = new THREE.Color(0x8a8478);
  const NIGHT_GROUND = new THREE.Color(0x1a1e2c);

  function applyLook() {
    look = daylight(hour, season);
    photo.setTime(hour, season);
    const night = look.night;
    const day = 1 - night;
    sky.set(look);
    skyColor.copy(look.horizon);
    worldScene.fog.color.copy(look.fog);
    worldScene.fog.near = 500 + 400 * day;
    worldScene.fog.far = 9000 + 7000 * day;
    worldHemi.color.copy(look.skyLight);
    worldHemi.groundColor.copy(NIGHT_GROUND).lerp(DAY_GROUND, day);
    worldHemi.intensity = look.skyLightIntensity * (skyProbed ? 0.7 : 1);
    worldScene.environmentIntensity = 0.04 + 0.4 * day;
    worldSun.castShadow = !!light?.shadows && look.up > 0.02;
    worldSun.color.copy(look.lightColor);
    worldSun.intensity = look.lightIntensity;
    worldSun.position.copy(look.lightDir).multiplyScalar(1000);
    if (worldParts.city) for (const wall of worldParts.city.walls) wall.emissiveIntensity = 1.3 * night;
    if (worldParts.vodno) worldParts.vodno.material.color.copy(tmpColor.copy(look.fog).lerp(look.zenith, 0.35).multiplyScalar(1.05));
    renderer.toneMappingExposure = 0.95 + 0.03 * night;

    // Inside: the same sun, turned into the interior's own frame, comes in through the glass.
    tmpDir.copy(look.lightDir).transformDirection(world.matrix);
    sun.position.copy(centre).addScaledVector(tmpDir, 22);
    sun.color.copy(look.lightColor);
    sun.intensity = look.up > 0.02 ? look.lightIntensity * 1.3 : 0;
    sun.visible = look.up > 0.02;
    sun.castShadow = sun.visible;
    skyFill.color.copy(DAY_FILL).lerp(NIGHT_FILL, night);
    skyFill.intensity = 0.3 + 0.4 * night;
    hemi.intensity = (0.42 + 0.63 * day) * (probed ? 0.5 : 1);
    hemi.color.copy(NIGHT_ROOM).lerp(DAY_ROOM, day);
    scene.environmentIntensity = probed ? 0.2 + 0.72 * day : 0.28 + 0.32 * day;
    for (const lamp of interior.lamps || []) lamp.light.intensity = lamp.base * (0.35 + 0.65 * night);
    if (interior.spot) {
      interior.spot.intensity = 4 + 13 * night;
      interior.spot.castShadow = night > 0.5;
    }
    interior.setLook?.(look);
    // Does the sun itself reach the main window? (It has to be up, and on that side.)
    const onWindow = look.elevation > 1 && tmpDir.set(win.nx, 0, win.nz).applyQuaternion(toSite).dot(look.trueSunDir) > 0.12;
    hooks.onLook?.(look, { onWindow });
  }

  // ---- Camera rigs -----------------------------------------------------------------
  const orbit = interior.orbit;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = orbit.min;
  controls.maxDistance = orbit.max;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.28;
  const ORBIT_HOME = new THREE.Vector3(...orbit.home);
  const ORBIT_TARGET = new THREE.Vector3(...orbit.target);
  controls.target.copy(ORBIT_TARGET);

  const first = interior.viewpoints[0];
  const walk = { x: first.pos[0], z: first.pos[1], level: first.level ?? 0, zone: -1, yaw: 0, pitch: -0.06, target: null, stuck: 0 };
  let drift = 0; // a slow turn of the head while standing, for the guided tour
  const keys = new Set();
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.13, 0.17, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.02;
  marker.renderOrder = 3;
  scene.add(marker);

  let mode = 'dollhouse';
  let tween = null;
  let running = false;
  let raf = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lookTmp = new THREE.Vector3();

  function yawPitchTo(from, to) {
    const d = new THREE.Vector3().subVectors(to, from);
    return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }

  function free(x, z) {
    if (x < RADIUS || x > W - RADIUS || z < RADIUS || z > D - RADIUS) return false;
    for (const [x0, x1, z0, z1] of levels[walk.level].blocks) {
      if (x > x0 - RADIUS && x < x1 + RADIUS && z > z0 - RADIUS && z < z1 + RADIUS) return false;
    }
    return true;
  }

  // Stairs: stepping onto the foot (or the head) of a flight takes you to the other floor.
  function zoneAt() {
    return links.findIndex((l) => l.level === walk.level && walk.x > l.zone[0] && walk.x < l.zone[1] && walk.z > l.zone[2] && walk.z < l.zone[3]);
  }

  function moveBy(dx, dz) {
    let moved = false;
    if (free(walk.x + dx, walk.z)) { walk.x += dx; moved = moved || Math.abs(dx) > 1e-5; }
    if (free(walk.x, walk.z + dz)) { walk.z += dz; moved = moved || Math.abs(dz) > 1e-5; }
    return moved;
  }

  function startTween(toPos, toLook, toFov, seconds, done) {
    const fromPos = camera.position.clone();
    const fromLook = camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
    if (mode === 'dollhouse') fromLook.copy(controls.target);
    tween = { fromPos, toPos, fromLook, toLook, fromFov: camera.fov, toFov, t: 0, seconds: reducedMotion ? 0.001 : seconds, done };
  }

  function standAt(vp, seconds) {
    const level = vp.level ?? 0;
    const toPos = new THREE.Vector3(vp.pos[0], EYE + levels[level].y, vp.pos[1]);
    const toLook = new THREE.Vector3(...vp.look);
    controls.enabled = false;
    mode = 'transition';
    marker.material.opacity = 0;
    startTween(toPos, toLook, vp.fov ?? 68, seconds, () => {
      walk.x = vp.pos[0];
      walk.z = vp.pos[1];
      if (level !== walk.level) {
        walk.level = level;
        hooks.onLevel?.(level);
      }
      floorPlane.constant = -levels[level].y;
      walk.zone = zoneAt();
      Object.assign(walk, yawPitchTo(toPos, toLook));
      walk.target = null;
      mode = 'walk';
      hooks.onMode?.('walk');
    });
  }

  function setMode(next, viewpointId) {
    if (next === mode && !tween) return;
    if (next === 'walk') {
      standAt(interior.viewpoints.find((v) => v.id === viewpointId) || first, 1.5);
      hooks.onMode?.('walk');
    } else {
      controls.enabled = false;
      mode = 'transition';
      startTween(ORBIT_HOME.clone(), ORBIT_TARGET.clone(), 40, 1.4, () => {
        controls.target.copy(ORBIT_TARGET);
        controls.enabled = true;
        controls.update();
        mode = 'dollhouse';
      });
      hooks.onMode?.('dollhouse');
    }
  }

  function goTo(viewpointId) {
    const vp = interior.viewpoints.find((v) => v.id === viewpointId);
    if (!vp) return;
    if (mode !== 'walk') setMode('walk', viewpointId);
    else standAt(vp, 1.1);
  }

  // ---- Walking input ---------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let drag = null;

  function floorPoint(ev) {
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (!p || p.distanceTo(camera.position) > 12) return null;
    p.x = clamp(p.x, RADIUS + 0.02, W - RADIUS - 0.02);
    p.z = clamp(p.z, RADIUS + 0.02, D - RADIUS - 0.02);
    return p;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (mode !== 'walk') return;
    hooks.onGrab?.();
    canvas.setPointerCapture(ev.pointerId);
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, yaw: walk.yaw, pitch: walk.pitch, moved: false };
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (mode !== 'walk') return;
    if (drag && drag.id === ev.pointerId) {
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) {
        walk.yaw = drag.yaw + dx * 0.0046;
        walk.pitch = clamp(drag.pitch + dy * 0.0046, -1.15, 1.15);
        walk.target = null;
      }
      return;
    }
    if (ev.pointerType === 'mouse') {
      const p = floorPoint(ev);
      if (p && free(p.x, p.z)) {
        marker.position.set(p.x, p.y + 0.02, p.z);
        marker.material.opacity = 0.55;
      } else marker.material.opacity = 0;
    }
  });
  const endDrag = (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const wasDrag = drag.moved;
    drag = null;
    if (mode !== 'walk' || wasDrag) return;
    const p = floorPoint(ev);
    if (p) {
      walk.target = p;
      walk.stuck = 0;
      marker.position.set(p.x, p.y + 0.02, p.z);
      marker.material.opacity = 0.9;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { if (!walk.target) marker.material.opacity = 0; });

  const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const onKey = (ev) => {
    if (!running || !MOVE_KEYS.includes(ev.code) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target instanceof HTMLElement && ev.target.closest('input, textarea, select')) return;
    if (ev.type === 'keydown') {
      if (mode === 'walk') {
        if (!keys.size) hooks.onGrab?.();
        keys.add(ev.code);
        ev.preventDefault();
      }
    } else keys.delete(ev.code);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => keys.clear());

  // ---- Frame -----------------------------------------------------------------------
  const clock = new THREE.Clock();

  function updateWalk(dt) {
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    if (turn) walk.yaw += turn * 1.9 * dt;
    else if (drift && !drag) walk.yaw += drift * dt;
    const ahead = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const speed = 1.7 * dt;
    if (ahead || strafe) {
      walk.target = null;
      marker.material.opacity = 0;
      const sin = Math.sin(walk.yaw);
      const cos = Math.cos(walk.yaw);
      const len = Math.hypot(ahead, strafe);
      moveBy(((-sin * ahead + cos * strafe) / len) * speed, ((-cos * ahead - sin * strafe) / len) * speed);
    } else if (walk.target) {
      const dx = walk.target.x - walk.x;
      const dz = walk.target.z - walk.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05) walk.target = null;
      else {
        const step = Math.min(dist, speed * 1.15);
        const moved = moveBy((dx / dist) * step, (dz / dist) * step);
        walk.stuck = moved ? 0 : walk.stuck + dt;
        if (walk.stuck > 0.25) walk.target = null;
      }
      if (!walk.target) marker.material.opacity = 0;
    } else if (marker.material.opacity > 0.56) marker.material.opacity -= dt;
    camera.position.set(walk.x, EYE + levels[walk.level].y, walk.z);
    camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
    const zone = zoneAt();
    if (zone !== walk.zone) {
      walk.zone = zone;
      if (zone >= 0) standAt(links[zone].to, 1.7);
    }
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.seconds);
      const k = smooth(tween.t);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
      lookTmp.lerpVectors(tween.fromLook, tween.toLook, k);
      camera.lookAt(lookTmp);
      camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k;
      camera.updateProjectionMatrix();
      if (tween.t >= 1) {
        const done = tween.done;
        tween = null;
        done?.();
      }
    } else if (mode === 'walk') updateWalk(dt);
    else controls.update();

    draw();
  }

  function draw() {
    // Hide whatever stands between the camera and the interior.
    const c = camera.position;
    const inside = c.x > 0 && c.x < W && c.z > 0 && c.z < D && c.y < H;
    if (interior.ceiling) interior.ceiling.visible = inside;
    for (const part of interior.cutaway) part.group.visible = part.show(c, inside);
    interior.tick?.(clock.elapsedTime, look);
    hooks.onFrame?.(clock.elapsedTime);

    // Behind the glass: Google Street View (the page shows it through a transparent
    // canvas), the real surroundings in 3D, or the studio backdrop of the cutaway.
    const street = inside && windowView === 'street' && streetReady;
    if (street) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      camera.getWorldDirection(fwd).applyQuaternion(toSite);
      const heading = (bearing(fwd.x, fwd.z) + 360) % 360;
      const pitch = THREE.MathUtils.radToDeg(Math.asin(clamp(fwd.y, -1, 1)));
      const hfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect));
      if (heading !== pov.heading || pitch !== pov.pitch || hfov !== pov.fov) {
        Object.assign(pov, { heading, pitch, fov: hfov });
        hooks.onPov?.(heading, pitch, hfov);
      }
    } else if (inside && (worldParts.ready || photo.chosen)) {
      renderer.setClearColor(skyColor, 1);
      renderer.clear();
      worldCam.position.copy(camera.position);
      worldCam.quaternion.copy(camera.quaternion);
      if (worldCam.fov !== camera.fov || worldCam.aspect !== camera.aspect) {
        worldCam.fov = camera.fov;
        worldCam.aspect = camera.aspect;
        worldCam.updateProjectionMatrix();
      }
      if (photo.chosen && photo.prepare()) photo.render(worldCam);
      else if (worldParts.ready) renderer.render(worldScene, worldCam);
      renderer.clearDepth();
    } else {
      renderer.setClearColor(inside ? skyColor : STUDIO, 1);
      renderer.clear();
    }
    renderer.render(scene, camera);
    if (shade && !street) {
      renderer.getDrawingBufferSize(bufferSize);
      const k = COARSE ? 0.5 : HIGH ? 1 : 0.67;
      const w = Math.max(4, Math.round(bufferSize.x * k));
      const h = Math.max(4, Math.round(bufferSize.y * k));
      if (w !== shadeSize.x || h !== shadeSize.y) {
        shadeSize.set(w, h);
        shade.setSize(w, h);
      }
      shade.render(renderer, null, null);
      shade.blendMaterial.uniforms.intensity.value = light.shade;
      shade.blendMaterial.uniforms.tDiffuse.value = shade.pdRenderTarget.texture;
      shade.renderPass(renderer, shade.blendMaterial, null);
    }
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    sizeRenderer(renderer, w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  return {
    viewpoints: interior.viewpoints,
    /** Opens the interior where `placement` puts it; `start` is a viewpoint to stand at. */
    open(placement, start = null) {
      place(placement);
      buildWorld();
      applyLook();
      resize();
      tween = null;
      mode = 'dollhouse';
      camera.fov = 40;
      camera.updateProjectionMatrix();
      camera.position.copy(ORBIT_HOME);
      controls.target.copy(ORBIT_TARGET);
      controls.enabled = true;
      controls.update();
      keys.clear();
      marker.material.opacity = 0;
      if (!running) {
        running = true;
        clock.getDelta();
        raf = requestAnimationFrame(frame);
      }
      if (start) setMode('walk', start);
      else hooks.onMode?.('dollhouse');
    },
    close() {
      running = false;
      cancelAnimationFrame(raf);
      keys.clear();
    },
    setMode,
    goTo,
    /** Turns the head slowly while standing (radians a second); 0 stops it. */
    setDrift(rate) {
      drift = rate;
    },
    get level() {
      return walk.level;
    },
    /** Clock hour in Skopje (0 to 24) and, optionally, which of the four season days. */
    setTime(nextHour, nextSeason = season) {
      hour = clamp(nextHour, 0, 24);
      season = nextSeason;
      applyLook();
    },
    get hour() {
      return hour;
    },
    get season() {
      return season;
    },
    get look() {
      return look;
    },
    /** 'model' shows the 3D surroundings; 'street' leaves the glass clear for Street View. */
    setWindowView(next, ready = true) {
      windowView = next === 'street' ? 'street' : 'model';
      streetReady = ready;
      pov.heading = null;
    },
    /**
     * Shows 360° photographs behind the glass in place of the modelled surroundings:
     * `{ folder, shots }` as js/panorama.js describes, or null for the model again.
     */
    setPhotoView(set) {
      photo.show(set);
      photo.setTime(hour, season);
    },
    windowGeo,
    /** Resolves once the surroundings outside the windows are built. */
    whenReady() {
      return new Promise((resolve) => {
        const check = () => (worldParts.ready || !siteUrl ? resolve() : setTimeout(check, 120));
        check();
      });
    },
    /** A still of one viewpoint as a JPEG data URL, at the current time of day. */
    snapshot(viewpointId, width = 640, height = 400) {
      const vp = interior.viewpoints.find((v) => v.id === viewpointId);
      if (!vp) return null;
      const saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, aspect: camera.aspect, ratio: renderer.getPixelRatio() };
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      camera.position.set(vp.pos[0], EYE + levels[vp.level ?? 0].y, vp.pos[1]);
      camera.lookAt(...vp.look);
      camera.fov = vp.fov ?? 68;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
      const url = canvas.toDataURL('image/jpeg', 0.84);
      camera.position.copy(saved.pos);
      camera.quaternion.copy(saved.quat);
      camera.fov = saved.fov;
      camera.aspect = saved.aspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(saved.ratio);
      resize();
      return url;
    },
    get mode() {
      return mode;
    },
  };
}
