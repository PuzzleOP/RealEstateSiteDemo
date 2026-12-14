// 360° photographs behind the glass.
//
// A sales kiosk does not draw the view from a window live: it shows a 360° picture taken
// (or rendered) from that spot, one for each time of day, and fades from one to the next
// as the time slider moves. This does the same with photographs: a set is one place
// photographed at several times of day, each shot tied to the sun (so many hours after
// sunrise, such a part of the night), so the picture follows the clock in any season.
//
// Every shot of a set is stored turned the same way, with the part meant to be seen from
// the window in the middle of the file (tools/fetch-panoramas.py does that).
//
// A set marked `grade` has too few photographs to cover the day (one daytime picture, say):
// those are darkened and coloured for the hour, so the view still follows the clock.

import * as THREE from 'three';
import { sunTimes, daylight } from './daylight.js';

const VERTEX = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// The textures are ordinary photographs, already toned for a screen: they are mixed and
// shown as they are, without the renderer's tone mapping.
const FRAGMENT = `
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uMix;
uniform float uFace;
uniform vec4 uGradeA; // rgb gain and, in w, how much colour is left
uniform vec4 uGradeB;
varying vec3 vDir;
vec3 graded(vec3 c, vec4 g) {
  return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, g.w) * g.rgb;
}
void main() {
  vec3 d = normalize(vDir);
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + uFace - 0.25, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  gl_FragColor = vec4(mix(graded(texture2D(tA, uv).rgb, uGradeA), graded(texture2D(tB, uv).rgb, uGradeB), uMix), 1.0);
  #include <colorspace_fragment>
}`;

// How bright and what colour daylight is: [gain, r, g, b] for a `look` from daylight().
function lightOf(look) {
  const low = (1 - look.night) * (1 - Math.min(1, Math.max(0, (look.elevation - 1) / 13)));
  const n = look.night;
  const gain = 1 - 0.93 * n;
  return [gain * (1 - 0.3 * n), gain * (1 - 0.12 * n - 0.16 * low), gain * (1 + 0.25 * n - 0.32 * low), 1 - 0.45 * n];
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The clock hour a shot belongs to on a given day. */
function hourOf(shot, t) {
  const night = 24 - t.sunset + t.sunrise;
  let hour = 12;
  if (shot.rise != null) hour = t.sunrise + shot.rise;
  else if (shot.set != null) hour = t.sunset + shot.set;
  else if (shot.day != null) hour = t.sunrise + shot.day * (t.sunset - t.sunrise);
  else if (shot.night != null) hour = t.sunset + shot.night * night;
  return ((hour % 24) + 24) % 24;
}

/**
 * @param renderer the page's WebGLRenderer
 * @param coarse use the 4096 px panoramas in the default mode and on mobile
 * @param onShot called with the shot now on screen (or null) whenever that changes
 */
export function createPanorama(renderer, { coarse = false, onShot } = {}) {
  const size = !coarse && renderer.capabilities.maxTextureSize >= 8192 ? '8k' : '4k';
  const scene = new THREE.Scene();
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tA: { value: blank },
      tB: { value: blank },
      uMix: { value: 0 },
      uFace: { value: 0.5 },
      uGradeA: { value: new THREE.Vector4(1, 1, 1, 1) },
      uGradeB: { value: new THREE.Vector4(1, 1, 1, 1) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), material);
  ball.frustumCulled = false;
  scene.add(ball);

  const loader = new THREE.TextureLoader();
  const cache = new Map(); // address -> { texture, ready, used }
  let uses = 0;
  let set = null;
  let wanted = null; // { a, b, mix } for the time now
  let shown = null;
  let season = null;
  let ordered = [];

  function texture(shot) {
    const url = `${set.folder}/${shot.file}_${size}.jpg`;
    let entry = cache.get(url);
    if (!entry) {
      entry = { texture: null, ready: false, used: 0 };
      cache.set(url, entry);
      entry.texture = loader.load(url, (map) => {
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = THREE.RepeatWrapping;
        map.generateMipmaps = false;
        map.minFilter = THREE.LinearFilter;
        map.needsUpdate = true;
        entry.ready = true;
      }, undefined, () => {
        cache.delete(url);
        console.error('Could not load the photograph', url);
      });
    }
    entry.used = ++uses;
    return entry;
  }

  // Photographs this size take a lot of memory: keep the two on screen and two more.
  function trim() {
    if (cache.size <= 4) return;
    const old = [...cache.entries()].filter(([, e]) => e.ready).sort((p, q) => p[1].used - q[1].used);
    while (cache.size > 4 && old.length) {
      const [url, entry] = old.shift();
      if (entry.texture === material.uniforms.tA.value || entry.texture === material.uniforms.tB.value) continue;
      entry.texture.dispose();
      cache.delete(url);
    }
  }

  function setTime(hour, nextSeason) {
    if (!set) return;
    if (nextSeason !== season || !ordered.length) {
      season = nextSeason;
      const times = sunTimes(season);
      ordered = set.shots.map((shot) => {
        const at = hourOf(shot, times);
        return { shot, hour: at, light: lightOf(daylight(at, season)) };
      }).sort((p, q) => p.hour - q.hour);
    }
    const now = set.grade ? lightOf(daylight(hour, season)) : null;
    // From the light a photograph was taken in to the light of the hour.
    const grade = (entry) => (now ? [...now.slice(0, 3).map((v, i) => Math.min(1.5, v / entry.light[i])), Math.min(1, now[3] / entry.light[3])] : [1, 1, 1, 1]);
    const n = ordered.length;
    if (n === 1) {
      wanted = { a: ordered[0].shot, b: ordered[0].shot, mix: 0, gradeA: grade(ordered[0]), gradeB: grade(ordered[0]) };
      return;
    }
    let i = n - 1;
    for (let k = 0; k < n; k++) if (ordered[k].hour <= hour) i = k;
    if (hour < ordered[0].hour) i = n - 1;
    const from = ordered[i];
    const to = ordered[(i + 1) % n];
    const span = (to.hour - from.hour + 24) % 24 || 24;
    const gone = (hour - from.hour + 24) % 24;
    // Hold each photograph, and fade to the next around the half-way point.
    wanted = { a: from.shot, b: to.shot, mix: smoothstep(0.28, 0.72, gone / span), gradeA: grade(from), gradeB: grade(to) };
  }

  return {
    /** A set is `{ folder, grade?, shots: [{ file, name, rise | set | day | night }] }`; null turns photographs off. */
    show(next) {
      set = next;
      ordered = [];
      wanted = null;
      if (!next && shown) {
        shown = null;
        onShot?.(null);
      }
    },
    setTime,
    get chosen() {
      return !!set;
    },
    /** Sets up the photographs for the time now; false while there is nothing to draw yet. */
    prepare() {
      if (!set || !wanted) return false;
      // At either end of a blend only one photograph contributes to the frame.
      const a = texture(wanted.mix === 1 ? wanted.b : wanted.a);
      const b = wanted.mix === 0 || wanted.mix === 1 ? a : texture(wanted.b);
      const u = material.uniforms;
      let front = null;
      if (a.ready && b.ready) {
        u.tA.value = a.texture;
        u.tB.value = b.texture;
        u.uMix.value = wanted.mix;
        u.uGradeA.value.fromArray(wanted.gradeA);
        u.uGradeB.value.fromArray(wanted.gradeB);
        front = wanted.mix > 0.5 ? wanted.b : wanted.a;
      } else if (a.ready || b.ready) {
        u.tA.value = u.tB.value = (a.ready ? a : b).texture;
        u.uMix.value = 0;
        u.uGradeA.value.fromArray(a.ready ? wanted.gradeA : wanted.gradeB);
        front = a.ready ? wanted.a : wanted.b;
      } else if (u.tA.value === blank) return false;
      if (front && front !== shown) {
        shown = front;
        onShot?.(front);
        trim();
      }
      return true;
    },
    render(camera) {
      ball.position.copy(camera.position);
      ball.updateMatrixWorld();
      renderer.render(scene, camera);
    },
  };
}
