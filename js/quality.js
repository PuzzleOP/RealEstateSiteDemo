// Keep a presentation option for large displays. Default downloads use the
// existing lighter versions of the same images, including on desktop.
export const HIGH = new URLSearchParams(location.search).get('quality') === 'high';
export const MOBILE = matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) < 4;
export const DETAILED = HIGH && !MOBILE;
export const SHADOW_SIZE = DETAILED ? 4096 : 2048;

// Limit fill rate on large and high-DPI screens. Keep the CSS canvas unchanged.
export function sizeRenderer(renderer, width, height) {
  const dpr = window.devicePixelRatio || 1;
  const budget = MOBILE ? 1280 * 720 : 1920 * 1080;
  const ratio = HIGH ? Math.min(dpr, 2)
    : Math.min(dpr, 1.5, Math.sqrt(budget / (width * height)));
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
}
