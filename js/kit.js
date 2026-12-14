// Shared building blocks for the interiors: seeded randomness, drawn textures, materials
// that know how many metres one repeat of their photograph covers, and box-by-corners helpers.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { surface, boxUV, scaleUV } from './textures.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (t) => t * t * (3 - 2 * t);

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 8;
  return t;
}

/** A plain painted or metal surface. */
export const standard = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

/** A photographed surface, `tile` metres to one repeat; `turn` lays the grain sideways. */
export function photo(name, tile, o = {}, turn = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, ...surface(name), ...o });
  m.userData.tile = tile;
  m.userData.turn = turn;
  return m;
}

export function make(parent, geo, mat, x, y, z, { cast = true, receive = true } = {}) {
  // Photographic materials say how many metres one repeat covers; fit the UVs once.
  const tile = mat.userData?.tile;
  if (tile && !geo.userData.fitted) {
    const p = geo.parameters || {};
    const turn = !!mat.userData.turn;
    if (geo.type === 'BoxGeometry') boxUV(geo, p.width, p.height, p.depth, tile, turn);
    else if (geo.type === 'PlaneGeometry') scaleUV(geo, p.width, p.height, tile, turn);
    else if (geo.type === 'SphereGeometry') scaleUV(geo, 1.8, 0.9, tile);
    geo.userData.fitted = true;
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/** Box given by its min/max corners. */
export function slab(parent, x0, x1, y0, y1, z0, z1, mat, opts) {
  return make(parent, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, opts);
}

/**
 * A looking glass: a pane that shows the room in front of it. `geo` is flat and faces +z
 * before `turn` (radians about the vertical). It draws the room a second time whenever it
 * is in view, so a room gets one or two of these, not a wall of them.
 */
export function mirror(parent, geo, x, y, z, turn = 0) {
  const glass = new Reflector(geo, { textureWidth: 768, textureHeight: 768, color: 0xe4e9ea, clipBias: 0.003 });
  glass.position.set(x, y, z);
  glass.rotation.y = turn;
  glass.userData.noAO = true; // and it stays out of the contact-shade passes
  parent.add(glass);
  return glass;
}

/** A box by its corners with eased edges, for upholstery and anything a hand would touch. */
export function rounded(parent, x0, x1, y0, y1, z0, z1, material, radius = 0.02) {
  const size = [x1 - x0, y1 - y0, z1 - z0];
  const geo = new RoundedBoxGeometry(...size, 4, Math.max(0.001, Math.min(radius, Math.min(...size) / 2 - 0.001)));
  const tile = material.userData?.tile;
  if (tile) {
    // Lay the photograph on by position, so it keeps its real size on every face.
    const { position: p, normal: n, uv } = geo.attributes;
    const turn = !!material.userData.turn;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i));
      const ay = Math.abs(n.getY(i));
      const az = Math.abs(n.getZ(i));
      let u = p.getX(i);
      let v = p.getY(i);
      if (ay >= ax && ay >= az) v = p.getZ(i);
      else if (ax >= az) u = p.getZ(i);
      if (turn) uv.setXY(i, v / tile, u / tile);
      else uv.setXY(i, u / tile, v / tile);
    }
    geo.userData.fitted = true;
  }
  return make(parent, geo, material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}

export function rod(parent, a, b, radius, mat) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function pleated(width, height, folds, depth) {
  const geo = new THREE.PlaneGeometry(width, height, folds * 6, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) / width + 0.5) * folds * Math.PI * 2;
    p.setZ(i, Math.sin(t) * depth);
  }
  geo.computeVertexNormals();
  return geo;
}

export const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + 7.3; a *= 0.5; }
    return v;
  }`;
