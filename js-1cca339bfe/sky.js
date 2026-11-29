// The sky, driven by the clock: a graded dome (zenith, horizon, a glow around the sun, clouds, stars after dark), the sun
// or moon as a shadow-casting key, and an image-based light baked from the same dome. Every look is baked once at boot;
// after that a frame only moves uniforms. day(hour) blends the two looks either side of an hour of the day, so a
// time-lapse runs from night to noon to dusk without rebaking: the dome and key light lerp, and the baked light swaps to
// the nearer look at the midpoint, under a small dip in its intensity that hides the swap.
import * as THREE from 'three';

const SKY_VS = /* glsl */`varying vec3 vDir; void main() { vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FS = /* glsl */`precision highp float;
varying vec3 vDir;
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunDir; uniform vec3 uGlow;
uniform float uSunSize; uniform float uSunDisc; uniform float uStars; uniform float uTime; uniform float uCloudT; uniform vec3 uBand; uniform float uBandDir;
uniform float uClouds; uniform vec3 uCloudLit; uniform vec3 uCloudDark;
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float up = pow(clamp(h, 0.0, 1.0), 0.42);
  vec3 col = mix(uHorizon, uZenith, up);
  // the warm band low on the horizon toward the sun's side (dawn and dusk)
  vec2 sd = normalize(uSunDir.xz + 1e-5), dd = normalize(d.xz + 1e-5);
  float side = 0.5 + 0.5 * dot(sd, dd);
  col += uBand * pow(side, 3.0) * exp(-max(h, 0.0) * 9.0) * (0.25 + 0.75 * uBandDir);
  // the sun's glow and disc
  float mu = max(dot(d, uSunDir), 0.0);
  col += uGlow * (pow(mu, 8.0) * 0.5 + pow(mu, 64.0) * 1.5);
  col += uGlow * uSunDisc * smoothstep(1.0 - uSunSize * 1.15, 1.0 - uSunSize, mu) * 40.0;
  // clouds: a thin deck of strata, lit on the sun's side; they race with the clock in a time-lapse
  if (uClouds > 0.0 && h > 0.0) {
    vec2 cp = d.xz / (h + 0.08) * 1.4 + vec2(uCloudT * 0.004, uCloudT * 0.0011);
    float c = smoothstep(0.52, 0.86, fbm(cp * vec2(0.7, 2.2)));
    c *= smoothstep(0.0, 0.12, h) * uClouds;
    vec3 cc = mix(uCloudDark, uCloudLit, pow(mu, 3.0) * 0.8 + 0.2 * side);
    col = mix(col, cc, c);
  }
  // stars, faded near the horizon; they twinkle on film time, never the lapse, so they don't strobe
  if (uStars > 0.0 && h > 0.0) {
    vec3 sp = d * 420.0; vec3 cell = floor(sp);
    float r = hash13(cell);
    if (r > 0.9965) {
      vec3 f = fract(sp) - 0.5;
      float s = exp(-dot(f, f) * 42.0) * (0.5 + 0.5 * sin(uTime * (1.0 + r * 5.0) + r * 80.0));
      col += vec3(0.85, 0.9, 1.0) * s * uStars * smoothstep(0.0, 0.25, h) * (r - 0.9965) * 900.0;
    }
  }
  if (h < 0.0) col = mix(col, uGround, smoothstep(0.0, -0.08, h));
  gl_FragColor = vec4(col, 1.0);
}`;

// the lights of a day at the port; colors are linear and scaled for the AgX grade. sun: [altitude, azimuth] in degrees
// (azimuth 90 is +x, east; 180 is +z, inland and south, so the quay is lit from behind a camera on land). bloom is the
// bloom strength; lamps (0..1) how far the floodlights, lamps and windows are on.
const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
export const LOOKS = {
  // the small hours: a moonlit sky over sodium and LED floodlights
  night: { sun: [-25, 200], key: 'moon', keyDir: [40, 140], keyColor: C('#8aa0d8', 0.32), zenith: C('#020309', 1), horizon: C('#1a1622', 1.0), band: C('#5a3a2a', 0.5), glow: C('#000000', 0),
    ground: C('#050506'), stars: 0.55, sunDisc: 0, env: 0.22, haze: [1 / 2200, 500, '#2a2230', 0.55], fog: [0.002, 10], exposure: 1.7, tint: [1.0, 0.98, 1.04], clouds: 0.3, cloudLit: C('#4a3a40', 0.5), cloudDark: C('#05060a', 0.6), bloom: 0.48, lamps: 1 },
  // before dawn: blue air, a rim of warm light low in the east
  predawn: { sun: [-7, 78], key: 'moon', keyDir: [32, 230], keyColor: C('#9fb4e6', 0.55), zenith: C('#03060e', 1), horizon: C('#1b2a48', 1.1), band: C('#c2704a', 0.55), glow: C('#ff9a6a', 0.08),
    ground: C('#06080a'), stars: 1, sunDisc: 0, env: 0.35, haze: [1 / 2600, 600, '#2a3550', 0.55], fog: [0.010, 5], exposure: 1.55, tint: [0.93, 0.98, 1.08], clouds: 0.25, cloudLit: C('#6a5a6a', 0.4), cloudDark: C('#0a0f1c', 0.6), bloom: 0.42, lamps: 0.9 },
  // sunrise: long low light, warm haze
  sunrise: { sun: [5, 92], key: 'sun', keyColor: C('#ffb27a', 4.2), zenith: C('#3f6aa6', 0.9), horizon: C('#f2a978', 1.6), band: C('#ff8a4c', 1.3), glow: C('#ffb27a', 0.9),
    ground: C('#1c1a18'), stars: 0, sunDisc: 1, env: 0.75, haze: [1 / 3800, 700, '#c99a7a', 0.7], fog: [0.0025, 8], exposure: 1.0, tint: [1.02, 1.0, 0.97], clouds: 0.5, cloudLit: C('#ffc69a', 1.8), cloudDark: C('#6b6a80', 0.6), bloom: 0.3, lamps: 0.35 },
  // mid-morning: clean light from the south-east, a little haze off the water
  morning: { sun: [30, 128], key: 'sun', keyColor: C('#ffe6c8', 5.0), zenith: C('#3468b0', 1.0), horizon: C('#c6d3de', 1.55), band: C('#ffd2a0', 0.2), glow: C('#ffe4bc', 0.6),
    ground: C('#24231f'), stars: 0, sunDisc: 1, env: 0.95, haze: [1 / 6000, 900, '#b6c4cf', 0.8], fog: [0.0008, 8], exposure: 0.94, tint: [1.0, 1.0, 1.0], clouds: 0.35, cloudLit: C('#ffffff', 1.9), cloudDark: C('#8a93a8', 0.8), bloom: 0.24, lamps: 0 },
  // early afternoon: a high sun over the yard
  day: { sun: [52, 188], key: 'sun', keyColor: C('#fff3e2', 5.5), zenith: C('#2e62b0', 1.0), horizon: C('#bccfe0', 1.6), band: C('#000000', 0), glow: C('#fff0d8', 0.5),
    ground: C('#26251f'), stars: 0, sunDisc: 1, env: 1.0, haze: [1 / 7000, 1000, '#b4c4d4', 0.85], fog: [0, 8], exposure: 0.9, tint: [0.99, 1.0, 1.02], clouds: 0.3, cloudLit: C('#ffffff', 2.0), cloudDark: C('#8c96aa', 0.85), bloom: 0.2, lamps: 0 },
  // late afternoon: gold light low in the west
  golden: { sun: [11, 250], key: 'sun', keyColor: C('#ffcf8a', 5.2), zenith: C('#3a6fb8', 1.0), horizon: C('#f4cf9a', 1.7), band: C('#ffb060', 0.8), glow: C('#ffd49a', 1.0),
    ground: C('#2a2418'), stars: 0, sunDisc: 1, env: 0.9, haze: [1 / 5200, 900, '#d8b48a', 0.75], fog: [0, 8], exposure: 0.95, tint: [1.03, 1.0, 0.95], clouds: 0.35, cloudLit: C('#fff0d0', 2.0), cloudDark: C('#7c7f92', 0.8), bloom: 0.28, lamps: 0.15 },
  // dusk: the sun just down, violet and amber, the floodlights coming on
  dusk: { sun: [-2.5, 262], key: 'sun', keyColor: C('#ff9a6a', 0.9), zenith: C('#1a2550', 0.9), horizon: C('#e0866a', 1.25), band: C('#ff7a4a', 1.4), glow: C('#ff8a5a', 0.45),
    ground: C('#0e0c10'), stars: 0.25, sunDisc: 0, env: 0.45, haze: [1 / 3000, 600, '#6a4a5a', 0.6], fog: [0.004, 6], exposure: 1.35, tint: [1.0, 0.97, 1.03], clouds: 0.45, cloudLit: C('#ff9a7a', 1.1), cloudDark: C('#2a2440', 0.5), bloom: 0.4, lamps: 0.85 },
  // the finale: a dark field, lit only by the intelligence layer
  void: { sun: [30, 140], key: 'sun', keyColor: C('#9fd8b0', 0.25), zenith: C('#010402', 1), horizon: C('#061309', 1), band: C('#000000', 0), glow: C('#000000', 0),
    ground: C('#010201'), stars: 0.35, sunDisc: 0, env: 0.08, haze: [1 / 9000, 2000, '#04140a', 0.5], fog: [0, 8], exposure: 1.4, tint: [0.98, 1.02, 1.0], clouds: 0, cloudLit: C('#000000'), cloudDark: C('#000000'), bloom: 0.6, lamps: 0.6 },
};
// the day, as looks pinned to hours; day(hour) blends the two either side
export const DAY = [[0, 'night'], [4.6, 'night'], [5.6, 'predawn'], [6.6, 'sunrise'], [8.4, 'morning'], [11.4, 'day'], [14.8, 'day'], [17.4, 'golden'], [19.0, 'dusk'], [20.3, 'night'], [24, 'night']];

const dirOf = ([alt, az]) => { const a = alt * Math.PI / 180, z = az * Math.PI / 180; return new THREE.Vector3(Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)); };
const lerp = THREE.MathUtils.lerp;
const NUM = ['stars', 'sunDisc', 'env', 'exposure', 'clouds', 'bloom', 'lamps'];
const FILL = 0.85;   // the floodlit fill's strength with every lamp on
const COL = ['zenith', 'horizon', 'ground', 'band', 'glow', 'keyColor', 'cloudLit', 'cloudDark'];
// a look in the form every consumer reads: vectors and colors resolved, the key's direction worked out
function norm(name) {
  const L = { ...LOOKS[name], name, env_: name };
  L.sunDir = dirOf(L.sun);
  L.keyDirV = L.key === 'moon' ? dirOf(L.keyDir) : L.sunDir.clone();
  if (L.keyDirV.y < 0.05) { L.keyDirV.y = 0.05; L.keyDirV.normalize(); }
  L.hazeColor = new THREE.Color(L.haze[2]).multiplyScalar(L.haze[3] ?? 1);
  L.sunLight = L.key === 'sun' ? L.keyColor.clone() : new THREE.Color(0, 0, 0);
  L.dip = 1;
  return L;
}
const BASE = Object.fromEntries(Object.keys(LOOKS).map((n) => [n, norm(n)]));
export function mixLooks(a, b, k) {
  const A = BASE[a], B = BASE[b];
  if (k <= 0 || a === b) return A;
  if (k >= 1) return B;
  const L = { name: a + '>' + b, env_: k < 0.5 ? a : b, haze: [lerp(A.haze[0], B.haze[0], k), lerp(A.haze[1], B.haze[1], k)], fog: [lerp(A.fog[0], B.fog[0], k), lerp(A.fog[1], B.fog[1], k)] };
  for (const n of NUM) L[n] = lerp(A[n], B[n], k);
  for (const c of COL) L[c] = A[c].clone().lerp(B[c], k);
  L.tint = A.tint.map((v, i) => lerp(v, B.tint[i], k));
  L.sunDir = A.sunDir.clone().lerp(B.sunDir, k).normalize();
  L.keyDirV = A.keyDirV.clone().lerp(B.keyDirV, k).normalize();
  L.hazeColor = A.hazeColor.clone().lerp(B.hazeColor, k);
  L.sunLight = A.sunLight.clone().lerp(B.sunLight, k);
  L.dip = 1 - 0.3 * Math.exp(-Math.pow((k - 0.5) / 0.09, 2));
  return L;
}
export function dayLook(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < DAY.length; i++) {
    const [h1, b] = DAY[i], [h0, a] = DAY[i - 1];
    if (h <= h1) { const x = (h - h0) / (h1 - h0); return mixLooks(a, b, x * x * (3 - 2 * x)); }
  }
  return BASE.night;
}
export const look = (name) => BASE[name];

export function makeSky(renderer, quality) {
  const uniforms = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: new THREE.Color() }, uSunSize: { value: 0.0006 }, uSunDisc: { value: 1 }, uStars: { value: 0 }, uTime: { value: 0 }, uCloudT: { value: 0 },
    uBand: { value: new THREE.Color() }, uBandDir: { value: 1 }, uClouds: { value: 0 }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms, side: THREE.BackSide, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  dome.scale.setScalar(90000); dome.frustumCulled = false; dome.renderOrder = -10;

  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.04;
  const sc = key.shadow.camera; sc.near = 10; sc.far = 3000;
  const target = new THREE.Object3D(); key.target = target;
  // the terminal's floodlights after dark, as a soft warm fill from above: none by day, rising with the lamps
  const fill = new THREE.HemisphereLight('#ffdcb4', '#2a2420', 0);

  // image-based light from the same dome (no disc or stars in it: the key carries the sun), one per look, baked once
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envMat = mat.clone(); envMat.uniforms = THREE.UniformsUtils.clone(uniforms);
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), envMat); envDome.scale.setScalar(100);
  envScene.add(envDome);
  const envs = new Map();
  function dress(u, L) {
    u.uSunDir.value.copy(L.sunDir);
    u.uZenith.value.copy(L.zenith); u.uHorizon.value.copy(L.horizon); u.uGround.value.copy(L.ground);
    u.uGlow.value.copy(L.glow); u.uBand.value.copy(L.band); u.uStars.value = L.stars; u.uSunDisc.value = L.sunDisc;
    u.uClouds.value = L.clouds; u.uCloudLit.value.copy(L.cloudLit); u.uCloudDark.value.copy(L.cloudDark);
  }
  function bake(name) {
    if (envs.has(name)) return envs.get(name);
    dress(envMat.uniforms, BASE[name]);
    envMat.uniforms.uSunDisc.value = 0; envMat.uniforms.uStars.value = 0;
    const rt = pmrem.fromScene(envScene, 0, 0.1, 1000);
    envs.set(name, rt.texture);
    return rt.texture;
  }
  const bakeAll = () => { for (const n of Object.keys(LOOKS)) bake(n); };

  const state = { look: null, sunDir: new THREE.Vector3(), keyDir: new THREE.Vector3(), env: null, envIntensity: 1 };
  // put a look (one of LOOKS, or a blend of two) on the dome, the key and the baked light
  function apply(L) {
    state.look = L;
    dress(uniforms, L);
    state.sunDir.copy(L.sunDir);
    state.keyDir.copy(L.keyDirV);
    key.color.copy(L.keyColor); key.intensity = 1;
    fill.intensity = L.lamps * FILL;
    state.env = bake(L.env_);
    state.envIntensity = L.env * L.dip;
    return L;
  }
  const set = (name) => apply(BASE[name]);
  // the shadow camera follows the subject, along the key, snapped to texels so edges stay still
  const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function aim(focus, ext = 60) {
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    target.position.copy(focus);
    key.position.copy(focus).addScaledVector(state.keyDir, 1200);
    const texel = (2 * ext) / key.shadow.mapSize.x;
    _m.lookAt(key.position, target.position, UP);
    _inv.copy(_m).invert();
    _p.copy(target.position).applyMatrix4(_inv);
    _p.x = Math.round(_p.x / texel) * texel; _p.y = Math.round(_p.y / texel) * texel;
    _p.applyMatrix4(_m).sub(target.position);
    target.position.add(_p); key.position.add(_p);
    target.updateMatrixWorld(); key.updateMatrixWorld();
  }
  return { dome, key, fill, target, apply, set, bakeAll, aim, state, uniforms, envs };
}
