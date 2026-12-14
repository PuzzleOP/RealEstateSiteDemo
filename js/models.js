// Real furniture: glTF models (see assets/models/CREDITS.txt), loaded once each and set down
// by their size in metres rather than by whatever units and origin the file was made with.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();
const SINGLE_FILE = new Set(['GlamVelvetSofa', 'SheenChair', 'GlassVaseFlowers']);
const url = (id) => (SINGLE_FILE.has(id) ? `assets/models/${id}.glb` : `assets/models/${id}/${id}.gltf`);

function load(id) {
  if (!cache.has(id)) cache.set(id, loader.loadAsync(url(id)));
  return cache.get(id);
}

const greys = new WeakMap();
/** A grey copy of a colour texture, for upholstery that should not keep its colour. */
function greyCopy(texture, brightness) {
  if (!greys.has(texture)) {
    const img = texture.image;
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const g = canvas.getContext('2d');
    g.filter = `grayscale(1) brightness(${brightness})`;
    g.drawImage(img, 0, 0);
    const copy = texture.clone();
    copy.source = new THREE.Source(canvas);
    copy.needsUpdate = true;
    greys.set(texture, copy);
  }
  return greys.get(texture);
}

async function useVariant(gltf, root, name) {
  const variants = gltf.parser.json.extensions?.KHR_materials_variants?.variants || [];
  const index = variants.findIndex((v) => v.name === name);
  if (index < 0) return;
  const jobs = [];
  root.traverse((mesh) => {
    const mapping = mesh.userData.gltfExtensions?.KHR_materials_variants?.mappings?.find((m) => m.variants.includes(index));
    if (mesh.isMesh && mapping) jobs.push(gltf.parser.getDependency('material', mapping.material).then((material) => { mesh.material = material; }));
  });
  await Promise.all(jobs);
}

/**
 * Sets a model down in `parent`. It appears when its file has loaded.
 *
 * at       [x, y, z] of the middle of its footprint, y being what it stands on
 * turn     radians about the vertical; models face +z before turning
 * width, depth, height   one of them, in metres: the model is scaled evenly to match it
 * hang     true to hang it from `at` (its top goes there) instead of standing it on it
 * only     keep just the parts with these node names (one name or a list)
 * variant  a material variant by name; grey: desaturate materials whose name contains it
 *          (true for all of them); hide: drop the parts whose material name contains it
 * each     called with every material, for adjustments
 */
export function place(parent, id, { at = [0, 0, 0], turn = 0, width, depth, height, hang = false, only = null, variant = null, grey = null, greyLevel = 1, hide = null, each = null, shadow = true } = {}) {
  const holder = new THREE.Group();
  holder.position.set(...at);
  holder.rotation.y = turn;
  parent.add(holder);
  load(id).then(async (gltf) => {
    let model = gltf.scene.clone(true);
    if (only) {
      // Keep just the named parts, where they are.
      model.updateMatrixWorld(true);
      const names = [].concat(only);
      const kept = new THREE.Group();
      const parts = [];
      model.traverse((o) => { if (names.some((n) => o.name === n || o.name.endsWith(n))) parts.push(o); });
      for (const part of parts) {
        const world = part.matrixWorld.clone();
        kept.add(part);
        world.decompose(part.position, part.quaternion, part.scale);
      }
      model = kept;
    }
    if (variant) await useVariant(gltf, model, variant);
    model.traverse((o) => {
      if (o.isLight) o.visible = false;
      if (!o.isMesh) return;
      o.castShadow = shadow;
      o.receiveShadow = true;
      if (hide && [].concat(o.material).some((m) => m.name.includes(hide))) o.visible = false;
      for (const m of [].concat(o.material)) {
        if (grey && (grey === true || m.name.includes(grey)) && m.map?.image) {
          if (!m.userData.greyed) {
            m.map = greyCopy(m.map, greyLevel);
            if (m.sheenColor) m.sheenColor.setScalar(0.35);
            m.userData.greyed = true;
          }
        }
        if (m.transmission > 0) {
          // Glass as plain see-through: cheaper than a refraction pass and good enough here.
          m.transmission = 0;
          m.transparent = true;
          m.opacity = 0.28;
          m.depthWrite = false;
          o.castShadow = false;
          o.userData.noAO = true;
        }
        if (m.map) m.map.anisotropy = 8;
        each?.(m, o);
      }
    });
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const scale = width ? width / size.x : depth ? depth / size.z : height ? height / size.y : 1;
    model.scale.multiplyScalar(scale);
    box.setFromObject(model);
    const mid = box.getCenter(new THREE.Vector3());
    model.position.x -= mid.x;
    model.position.z -= mid.z;
    model.position.y -= hang ? box.max.y : box.min.y;
    holder.add(model);
  }).catch((err) => console.error(`Could not load the model ${id}`, err));
  return holder;
}

/** Resolves when every model asked for so far has arrived (or failed to). */
export const modelsLoaded = () => Promise.allSettled([...cache.values()]).then(() => new Promise((done) => requestAnimationFrame(done)));

/** Sizes of a model's parts, for working out how to place it: logs name and extent of each node. */
export async function describe(id) {
  const gltf = await load(id);
  const out = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  gltf.scene.updateMatrixWorld(true);
  box.setFromObject(gltf.scene).getSize(size);
  out.push(`${id}: ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o).getSize(size);
    out.push(`  ${o.name}: ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} at ${box.getCenter(new THREE.Vector3()).toArray().map((v) => v.toFixed(2)).join(',')}`);
  });
  return out.join('\n');
}
