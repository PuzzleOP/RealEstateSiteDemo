// Copy only public files. Leave the original licensed ez-tree distribution intact.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const out = 'dist';
mkdirSync(out, { recursive: true });
for (const name of ['index.html', 'property.html', 'showroom.html', 'hotel.html', 'finder.html', 'stills.html', 'assets', 'css', 'js', 'data', 'vendor']) {
  cpSync(name, join(out, name), { recursive: true });
}

// This bundle eagerly decodes 20 embedded images. Externalize the original
// bytes and memoize each texture on first access. If the vendor changes,
// fall back to the unmodified module until its new layout has been checked.
const dir = join(out, 'vendor', 'ez-tree');
const file = join(dir, 'ez-tree.es.js');
const source = readFileSync(file, 'utf8');
const images = new Map();
const split = source.replace(/"data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)"/g, (_, type, data) => {
  const bytes = Buffer.from(data, 'base64');
  const id = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const name = id + (type === 'jpeg' ? '.jpg' : '.png');
  images.set(name, bytes);
  return 'new URL("./' + name + '", import.meta.url).href';
});
let getters = 0;
const lazy = split.replace(/^(\s+)(ao|color|normal|roughness|ash|aspen|oak|pine): (k\(\w+(?:, !1)?\))([,]?)$/gm,
  (_, indent, prop, init, comma) => {
    getters++;
    return indent + 'get ' + prop + '() { return Object.defineProperty(this, "' + prop +
      '", { value: ' + init + ', enumerable: true }).' + prop + '; }' + comma;
  });
if (images.size === 20 && getters === images.size) {
  for (const [name, bytes] of images) writeFileSync(join(dir, name), bytes);
  writeFileSync(file, lazy);
  console.log('Split', images.size, 'textures from ez-tree:', source.length, '->', lazy.length, 'bytes of JS');
} else {
  console.warn('Unexpected ez-tree format. Using original library.');
}
