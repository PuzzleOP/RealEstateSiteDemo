// A city as it was surveyed, streamed while you look at it: OGC 3D Tiles drawn in the site's
// own frame (metres from the site's origin, y up), in place of buildings raised from a map.
//
// The Tokyo example uses Project PLATEAU, the open 3D city model of Japan's Ministry of Land,
// Infrastructure, Transport and Tourism (CC BY 4.0): buildings with photographed facades and
// roofs, bridges, single trees and street furniture. Tiles come straight from PLATEAU's own
// servers, coarse ones first and finer ones as the camera comes close; nothing is copied
// into this site. The loader is NASA-AMMOS 3DTilesRendererJS (vendor/3d-tiles-renderer).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { TilesRenderer } from '../vendor/3d-tiles-renderer/index.three.js';
import { ORIGIN, AXIS } from './geo.js';

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * The move from Earth-centred metres (WGS 84, what the tiles are in) to the site's frame:
 * the origin at `height` above the ellipsoid, x and z along the site's axes, y up.
 */
export function earthToSite(height = 0) {
  const A = 6378137;
  const E2 = 0.00669437999014;
  const lat = THREE.MathUtils.degToRad(ORIGIN.lat);
  const lon = THREE.MathUtils.degToRad(ORIGIN.lon);
  const [sp, cp, sl, cl] = [Math.sin(lat), Math.cos(lat), Math.sin(lon), Math.cos(lon)];
  const n = A / Math.sqrt(1 - E2 * sp * sp);
  const p0 = new THREE.Vector3((n + height) * cp * cl, (n + height) * cp * sl, (n * (1 - E2) + height) * sp);
  const east = new THREE.Vector3(-sl, cl, 0);
  const north = new THREE.Vector3(-sp * cl, -sp * sl, cp);
  const up = new THREE.Vector3(cp * cl, cp * sl, sp);
  const x = east.clone().multiplyScalar(AXIS.x[0]).addScaledVector(north, AXIS.x[1]);
  const z = east.clone().multiplyScalar(AXIS.z[0]).addScaledVector(north, AXIS.z[1]);
  return new THREE.Matrix4().set(
    x.x, x.y, x.z, -x.dot(p0),
    up.x, up.y, up.z, -up.dot(p0),
    z.x, z.y, z.z, -z.dot(p0),
    0, 0, 0, 1,
  );
}

let draco = null;

/**
 * Streams `sets` ([{ url, error, night, late }]) into `parent`. Call update() every frame, after
 * the camera has moved. `hide(x, z)` says which features to leave out, by where they stand:
 * the listing's own tower, when the apartment is drawn in its place. `gain` brightens the
 * survey's photographs, which are darker than this site's daylight expects.
 */
export function buildSurvey(parent, sets, { camera, renderer, height = 0, shadows = true, hide = null, gain = 1 } = {}) {
  const group = new THREE.Group();
  parent.add(group);
  const toSite = earthToSite(height);
  if (!draco) draco = new DRACOLoader().setDecoderPath(new URL('../vendor/three/addons/libs/draco/gltf/', import.meta.url).href);
  const lit = new Set(); // materials that glow a little after dark
  let night = 0;
  const glow = (material) => { material.emissiveIntensity = 0.5 * night; };

  // A tile's photographs come 2048 pixels square, 23 MB each once unpacked: far more than the
  // view needs away from the tower, and enough to fill a graphics card after forty tiles. So
  // each is brought down to what its distance from the tower can show.
  const corner = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const sizeFor = (far) => (far < 170 ? 2048 : far < 520 ? 1024 : far < 1700 ? 512 : 256) / (COARSE ? 2 : 1);
  async function shrink(texture, size) {
    const image = texture.image;
    if (!image || Math.max(image.width, image.height) <= size || typeof createImageBitmap !== 'function') return;
    const k = size / Math.max(image.width, image.height);
    const small = await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(image.width * k)), resizeHeight: Math.max(1, Math.round(image.height * k)), resizeQuality: 'medium' });
    image.close?.();
    texture.image = small;
    texture.needsUpdate = true;
  }

  /** Makes a tile ready before it is first drawn (and before its memory is counted). */
  async function dress(scene, set) {
    scene.updateMatrixWorld(true); // the tile has no parent yet: these are positions on the Earth
    const jobs = [];
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      const material = mesh.material;
      material.roughness = 0.92;
      material.metalness = 0;
      material.color.multiplyScalar(gain);
      if (material.map) {
        mesh.geometry.computeBoundingSphere();
        middle.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(toSite);
        const far = Math.max(0, Math.hypot(middle.x, middle.z) - mesh.geometry.boundingSphere.radius * 0.6);
        material.map.anisotropy = 8;
        jobs.push(shrink(material.map, sizeFor(far)));
      }
      if (set.night) {
        // The photograph of the facade, shown faintly by its own light: a city with its lamps on.
        material.emissive = new THREE.Color(material.map ? 0xffe2bd : 0x4a4038);
        material.emissiveMap = material.map || null;
        glow(material);
        lit.add(material);
      }
      if (hide) leaveOut(mesh);
    });
    await Promise.all(jobs);
  }
  // Each building of a tile carries its number on every vertex (_BATCHID). One whose middle
  // stands where `hide` says is folded away to a point.
  function leaveOut(mesh) {
    const geo = mesh.geometry;
    const ids = geo.getAttribute('_batchid');
    const pos = geo.getAttribute('position');
    if (!ids || !pos) return;
    const boxes = new Map();
    for (let i = 0; i < pos.count; i++) {
      corner.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(toSite);
      const id = ids.getX(i);
      const box = boxes.get(id) || boxes.set(id, [Infinity, -Infinity, Infinity, -Infinity]).get(id);
      box[0] = Math.min(box[0], corner.x);
      box[1] = Math.max(box[1], corner.x);
      box[2] = Math.min(box[2], corner.z);
      box[3] = Math.max(box[3], corner.z);
    }
    const gone = new Set();
    for (const [id, box] of boxes) if (hide((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, box)) gone.add(id);
    if (!gone.size) return;
    for (let i = 0; i < pos.count; i++) if (gone.has(ids.getX(i))) pos.setXYZ(i, 0, 0, 0);
    pos.needsUpdate = true;
  }

  const all = [];
  for (const set of sets) {
    // A set baked into this site has an address relative to the page; the loader wants a whole one.
    const tiles = new TilesRenderer(new URL(set.url, document.baseURI).href);
    const loader = new GLTFLoader(tiles.manager);
    loader.setDRACOLoader(draco);
    // The tiles keep their vertices near zero and say where their middle is on the Earth.
    loader.register((parser) => ({
      name: 'CESIUM_RTC',
      afterRoot(result) {
        const centre = parser.json.extensions?.CESIUM_RTC?.center;
        if (centre) result.scene.position.set(result.scene.position.x + centre[0], result.scene.position.y + centre[1], result.scene.position.z + centre[2]);
        return null;
      },
    }));
    tiles.manager.addHandler(/\.(gltf|glb)$/g, loader);
    if (all.length) {
      // One queue and one memory budget for all the sets.
      tiles.lruCache = all[0].lruCache;
      tiles.downloadQueue = all[0].downloadQueue;
      tiles.parseQueue = all[0].parseQueue;
    } else {
      tiles.lruCache.maxBytesSize = (COARSE ? 260 : 900) * 1024 * 1024;
      tiles.lruCache.minBytesSize = tiles.lruCache.maxBytesSize * 0.7;
      tiles.downloadQueue.maxJobsPerOrigin = 10;
    }
    tiles.errorTarget = (set.error || 12) * (COARSE ? 1.7 : 1);
    tiles.errorFalloffDensity = 1 / 1400;
    tiles.setCamera(camera);
    toSite.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    tiles.registerPlugin({ name: 'DRESS_TILES', processTileModel: (scene) => dress(scene, set) });
    tiles.addEventListener('dispose-model', ({ scene }) => scene.traverse((mesh) => mesh.isMesh && lit.delete(mesh.material)));
    group.add(tiles.group);
    tiles.late = !!set.late;
    all.push(tiles);
  }

  // Trees and street furniture wait until the buildings have arrived, so the small things do
  // not hold up the big ones on a slow connection.
  let settled = false;
  let frames = 0;

  return {
    group,
    update() {
      frames += 1;
      if (!settled && frames > 30) {
        settled = all.every((tiles) => tiles.late || tiles.stats.downloading + tiles.stats.parsing === 0);
      }
      for (const tiles of all) {
        if (tiles.late && !settled) continue;
        tiles.setResolutionFromRenderer(camera, renderer);
        tiles.update();
      }
    },
    /** Tiles still on their way. */
    get pending() {
      return all.reduce((sum, tiles) => sum + tiles.stats.downloading + tiles.stats.parsing, 0);
    },
    /**
     * From the air a coarser level will do far from the eye (`true`): without it the whole
     * ward sharpens at once and a first visit waits on a couple of hundred downloads. From a
     * window the far city is the view, so there it is left off.
     */
    setNear(on) {
      for (const tiles of all) tiles.errorFalloff = on ? 40 : 0;
    },
    setNight(value) {
      night = value;
      for (const material of lit) glow(material);
    },
    dispose() {
      for (const tiles of all) tiles.dispose();
    },
  };
}
