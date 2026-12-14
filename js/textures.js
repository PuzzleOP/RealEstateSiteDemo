// Photographic surface textures (all CC0, see assets/textures/CREDITS.txt) and helpers that
// keep them at their real size on boxes and planes of any dimensions.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();

// Desktops load the 2048 px copies in assets/textures/2k/ (every colour map, and the normal
// maps of the plain surfaces); phones and low-memory devices keep the 1024 px set.
const SHARP = !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
  && (navigator.deviceMemory ?? 8) >= 4;
const inSharpSet = (file) => file.endsWith('_color') || (file.endsWith('_normal') && !file.startsWith('facade_'));

function load(file, srgb) {
  if (!cache.has(file)) {
    const t = loader.load(`assets/textures/${SHARP && inSharpSet(file) ? '2k/' : ''}${file}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(file, t);
  }
  return cache.get(file);
}

/**
 * Material maps for one surface. `tile` is the size in metres that one repeat of the
 * photograph covers; boxUV / planeUV read it from material.userData.tile.
 */
export function surface(name, { color = true, normal = true, rough = true, emit = false } = {}) {
  const maps = {};
  if (color) maps.map = load(`${name}_color`, true);
  if (normal) maps.normalMap = load(`${name}_normal`, false);
  if (rough) maps.roughnessMap = load(`${name}_rough`, false);
  if (emit) maps.emissiveMap = load(`${name}_emit`, true);
  return maps;
}

/** Rescale a BoxGeometry's UVs so a texture repeats every `tile` metres on every face. */
export function boxUV(geo, w, h, d, tile, turn = false) {
  const uv = geo.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z, four vertices each.
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    for (let i = f * 4; i < f * 4 + 4; i++) {
      const u = (uv.getX(i) * du) / tile;
      const v = (uv.getY(i) * dv) / tile;
      if (turn) uv.setXY(i, v, u);
      else uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** The same for any geometry whose UVs run 0..1 over a known width and height. */
export function scaleUV(geo, w, h, tile, turn = false) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) * w) / tile;
    const v = (uv.getY(i) * h) / tile;
    if (turn) uv.setXY(i, v, u);
    else uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}
