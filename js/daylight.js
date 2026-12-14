// The sky over Skopje at any hour of any day: where the sun really stands, and the colours
// of the light that follow from it. Both the outdoor model and the view through a window
// are lit from here, so the same slider moves the same sun in both.
import * as THREE from 'three';
import { ORIGIN, AXIS } from './geo.js';

const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The four days the year turns on. Clock offsets are Skopje's: CET in winter, CEST in summer. */
export const SEASONS = [
  { id: 'jun', label: 'June', long: '21 June', doy: 172, tz: 2 },
  { id: 'sep', label: 'September', long: '23 September', doy: 266, tz: 2 },
  { id: 'dec', label: 'December', long: '21 December', doy: 355, tz: 1 },
  { id: 'mar', label: 'March', long: '21 March', doy: 80, tz: 1 },
];

/**
 * Sun position (NOAA's short solar equations): clock hour at the site on a day of the year
 * gives the compass azimuth (degrees clockwise from north) and the elevation in degrees.
 */
export function sunPosition(hour, season = SEASONS[0]) {
  const g = ((2 * Math.PI) / 365) * (season.doy - 1 + (hour - 12) / 24);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const solarMinutes = hour * 60 + eot + 4 * ORIGIN.lon - 60 * (ORIGIN.tz ?? season.tz);
  const ha = (solarMinutes / 4 - 180) * RAD;
  const lat = ORIGIN.lat * RAD;
  const cosZenith = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const elevation = 90 - Math.acos(clamp(cosZenith, -1, 1)) / RAD;
  const azimuth = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) / RAD + 180 + 360) % 360;
  return { azimuth, elevation };
}

/** Sunrise, solar noon and sunset as clock hours, found by walking the day minute by minute. */
export function sunTimes(season = SEASONS[0]) {
  let sunrise = null;
  let sunset = null;
  let noon = 12;
  let best = -90;
  let prev = sunPosition(0, season).elevation;
  for (let m = 1; m <= 1440; m++) {
    const e = sunPosition(m / 60, season).elevation;
    if (prev < -0.833 && e >= -0.833 && sunrise == null) sunrise = m / 60;
    if (prev >= -0.833 && e < -0.833) sunset = m / 60;
    if (e > best) { best = e; noon = m / 60; }
    prev = e;
  }
  return { sunrise, noon, sunset, peak: best };
}

export function clockText(hour) {
  const total = Math.round(((hour % 24) + 24) % 24 * 60) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compassName = (azimuth) => COMPASS[Math.round((((azimuth % 360) + 360) % 360) / 45) % 8];

/** A compass direction and elevation as a unit vector in the model's own frame. */
export function directionVector(azimuth, elevation, out = new THREE.Vector3()) {
  const east = Math.sin(azimuth * RAD);
  const north = Math.cos(azimuth * RAD);
  const c = Math.cos(elevation * RAD);
  return out.set((east * AXIS.x[0] + north * AXIS.x[1]) * c, Math.sin(elevation * RAD), (east * AXIS.z[0] + north * AXIS.z[1]) * c);
}

// Colours by sun elevation: [elevation, r, g, b] rows, read off with straight-line blends.
const ramp = (rows) => (e, out) => {
  let i = 0;
  while (i < rows.length - 2 && e > rows[i + 1][0]) i++;
  const a = rows[i];
  const b = rows[i + 1];
  const t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1);
  return out.setRGB(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t);
};
const ZENITH = ramp([[-18, 0.010, 0.016, 0.050], [-8, 0.030, 0.055, 0.170], [-2, 0.100, 0.180, 0.400], [4, 0.150, 0.300, 0.620], [14, 0.170, 0.390, 0.800], [50, 0.150, 0.380, 0.830]]);
const HORIZON = ramp([[-18, 0.030, 0.040, 0.090], [-8, 0.180, 0.170, 0.300], [-3, 0.620, 0.420, 0.420], [1, 0.960, 0.660, 0.460], [8, 0.900, 0.790, 0.680], [22, 0.780, 0.860, 0.940], [50, 0.740, 0.850, 0.960]]);
const GLOW = ramp([[-14, 0.300, 0.150, 0.250], [-5, 0.980, 0.420, 0.220], [2, 1.000, 0.600, 0.280], [10, 1.000, 0.820, 0.600], [25, 1.000, 0.950, 0.880]]);
const SUN = ramp([[-2, 1.000, 0.450, 0.200], [3, 1.000, 0.640, 0.360], [10, 1.000, 0.820, 0.620], [25, 1.000, 0.940, 0.850], [50, 1.000, 0.970, 0.920]]);
const CLOUD = ramp([[-18, 0.090, 0.100, 0.170], [-6, 0.360, 0.300, 0.420], [0, 0.980, 0.700, 0.560], [8, 1.000, 0.900, 0.820], [20, 1.000, 1.000, 1.000]]);
const FOG = ramp([[-18, 0.050, 0.065, 0.130], [-6, 0.230, 0.220, 0.340], [0, 0.800, 0.640, 0.560], [8, 0.830, 0.790, 0.760], [22, 0.790, 0.850, 0.920]]);
const SKYLIGHT = ramp([[-18, 0.300, 0.380, 0.700], [-4, 0.520, 0.560, 0.880], [4, 0.780, 0.820, 1.000], [20, 0.810, 0.880, 1.000]]);

/**
 * Everything a scene needs to look like a given moment: the sun's direction and strength,
 * the sky's colours, and how far the night has come on (for lamps and lit windows).
 */
export function daylight(hour, season = SEASONS[0]) {
  const { azimuth, elevation } = sunPosition(hour, season);
  const e = elevation;
  const night = 1 - smoothstep(-7, 3, e); // 0 in daylight, 1 once it is dark
  const up = smoothstep(-1.5, 9, e);
  const sunDir = directionVector(azimuth, Math.max(e, 2));
  // The moon is not tracked; a pale light from the opposite quarter stands in for it.
  const moonDir = directionVector(azimuth + 150, 38);
  return {
    hour,
    season,
    azimuth,
    elevation: e,
    night,
    up,
    sunDir,
    moonDir,
    // Where direct light comes from: the sun by day, the moon stand-in by night.
    lightDir: up > 0.02 ? sunDir : moonDir,
    lightColor: up > 0.02 ? SUN(e, new THREE.Color()) : new THREE.Color(0.55, 0.65, 1.0),
    lightIntensity: up > 0.02 ? 0.25 + 2.6 * up * (0.55 + 0.45 * smoothstep(5, 35, e)) : 0.22,
    skyLight: SKYLIGHT(e, new THREE.Color()),
    skyLightIntensity: 0.28 + 1.55 * smoothstep(-9, 12, e),
    zenith: ZENITH(e, new THREE.Color()),
    horizon: HORIZON(e, new THREE.Color()),
    glow: GLOW(e, new THREE.Color()),
    glowAmount: smoothstep(-13, -4, e) * (1 - smoothstep(9, 28, e)) * 0.9,
    sunColor: SUN(e, new THREE.Color()),
    sunDisc: smoothstep(-2.5, 0.5, e),
    cloud: CLOUD(e, new THREE.Color()),
    fog: FOG(e, new THREE.Color()),
    stars: 1 - smoothstep(-12, -4, e),
    trueSunDir: directionVector(azimuth, e),
  };
}

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return v;
  }`;

/** A sky dome that follows `daylight()`: call `set(look)` whenever the hour changes. */
export function createSky(radius) {
  const uniforms = {
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
    uGlowAmount: { value: 0 },
    uSunDisc: { value: 1 },
    uStars: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uSun, uMoon, uZenith, uHorizon, uGlow, uSunColor, uCloud;
      uniform float uGlowAmount, uSunDisc, uStars;
      varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.72, h), 0.62));
        // The band of colour low in the sky on the sun's side at dawn and dusk.
        float toward = max(dot(normalize(d.xz + vec2(1e-5)), normalize(uSun.xz + vec2(1e-5))), 0.0);
        col = mix(col, uGlow, smoothstep(0.42, -0.02, h) * pow(toward, 2.2) * uGlowAmount);
        float s = max(dot(d, uSun), 0.0);
        col += uSunColor * (pow(s, 26.0) * 0.32 + pow(s, 240.0) * 0.5 + smoothstep(0.99975, 0.99993, s) * 3.0) * uSunDisc;
        if (uStars > 0.01 && h > 0.0) {
          vec2 sp = d.xz / (h + 0.35) * 90.0;
          float star = step(0.9965, hash(floor(sp))) * smoothstep(0.42, 0.0, length(fract(sp) - 0.5));
          col += vec3(0.9, 0.93, 1.0) * star * uStars * smoothstep(0.02, 0.3, h) * (0.5 + 0.5 * hash(floor(sp) + 7.0));
          float m = max(dot(d, uMoon), 0.0);
          col += vec3(0.82, 0.88, 1.0) * (smoothstep(0.99955, 0.9997, m) * 0.95 + pow(m, 90.0) * 0.12) * uStars;
        }
        if (h > 0.02) {
          vec2 p = d.xz / (h + 0.12);
          float c = smoothstep(0.52, 0.86, fbm(p * vec2(0.9, 2.2) + 3.1)) * smoothstep(0.02, 0.2, h);
          vec3 lit = mix(uCloud, mix(uCloud, uGlow, 0.7), pow(toward, 1.5) * uGlowAmount);
          col = mix(col, lit, c * 0.72);
        }
        col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.08, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    set(look) {
      uniforms.uSun.value.copy(look.trueSunDir);
      uniforms.uMoon.value.copy(look.moonDir);
      uniforms.uZenith.value.copy(look.zenith);
      uniforms.uHorizon.value.copy(look.horizon);
      uniforms.uGlow.value.copy(look.glow);
      uniforms.uSunColor.value.copy(look.sunColor);
      uniforms.uCloud.value.copy(look.cloud);
      uniforms.uGlowAmount.value = look.glowAmount;
      uniforms.uSunDisc.value = look.sunDisc;
      uniforms.uStars.value = look.stars;
    },
  };
}
