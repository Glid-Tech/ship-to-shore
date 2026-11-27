// The intelligence layer: what the four pillars look like in the world. Everything here is drawn after the air, over
// the world's depth, in additive light, so it blooms; the cards are the exception, drawn sharp after the grade (see
// panel). Pillar colors are shared with the page's HUD.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export const PILLAR = {
  interpreter: { name: 'Interpreter', term: 'GenAI / LLM', hex: '#bfe0ff' },
  conductor: { name: 'Conductor', term: 'Agentic AI', hex: '#00ca51' },
  optimizer: { name: 'Optimizer', term: 'Applied AI', hex: '#ffb547' },
  sentinel: { name: 'Sentinel', term: 'Analytical AI', hex: '#ff6a55' },
};
export const pc = (p, k = 1) => new THREE.Color(PILLAR[p] ? PILLAR[p].hex : p).multiplyScalar(k);

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };

// ---------------------------------------------------------------- a glowing line along a path, revealed and pulsing
const RIBBON_VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RIBBON_FS = /* glsl */`precision highp float; varying vec2 vUv;
uniform vec3 uColor; uniform float uOpacity; uniform float uHead; uniform float uTail; uniform float uTime; uniform float uSpeed; uniform float uSpacing; uniform float uCore; uniform float uWarn;
void main() {
  float x = abs(vUv.x - 0.5) * 2.0, v = vUv.y;
  if (v > uHead || v < uTail) discard;
  float core = exp(-x * x * uCore) ;
  float halo = exp(-x * 3.0) * 0.35;
  float p = fract((v - uTime * uSpeed) / uSpacing);
  float chev = smoothstep(0.0, 0.06, p) * (1.0 - smoothstep(0.06, 0.32, p));
  float head = exp(-(uHead - v) * 0.35) * 1.6;
  float tail = smoothstep(uTail, uTail + 6.0, v);
  float a = (core * (0.9 + 0.9 * chev) + halo + head * core) * tail * uOpacity;
  vec3 c = uColor;
  if (uWarn > 0.0) { float st = step(0.5, fract((v + x * 2.0) * 0.5 - uTime * 0.6)); c = mix(c, c * 0.25, st * uWarn); }
  gl_FragColor = vec4(c * a, 1.0);
}`;
export function routeLine(path, { width = 1.2, color = 'conductor', k = 3, y = 0.08, s0 = 0, s1 = path.length, step = 1, speed = 9, spacing = 7, core = 9 } = {}) {
  const n = Math.max(2, Math.ceil((s1 - s0) / step) + 1), pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const s = s0 + (s1 - s0) * i / (n - 1), f = path.frame(s);
    for (const u of [0, 1]) { const off = (u - 0.5) * width; pos.push(f.p.x + f.side.x * off, f.p.y + y, f.p.z + f.side.z * off); uv.push(u, s - s0); }
    if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uHead: { value: 0 }, uTail: { value: -1 }, uTime: { value: 0 }, uSpeed: { value: speed }, uSpacing: { value: spacing }, uCore: { value: core }, uWarn: { value: 0 } } });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  mesh.userData.len = s1 - s0;
  mesh.userData.set = (head, opacity = 1, time = 0, tail = -1) => { m.uniforms.uHead.value = head; m.uniforms.uOpacity.value = opacity; m.uniforms.uTime.value = time; m.uniforms.uTail.value = tail; mesh.visible = opacity > 0.001 && head > tail; };
  mesh.userData.color = (c, kk = k) => m.uniforms.uColor.value.copy(pc(c, kk));
  mesh.userData.warn = (w) => { m.uniforms.uWarn.value = w; };
  mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------- corner brackets around a box (computer vision)
export function brackets(size, { color = 'optimizer', k = 2.5, width = 2.2, len = 0.22 } = {}) {
  const [sx, sy, sz] = size, hx = sx / 2, hy = sy / 2, hz = sz / 2, pts = [];
  const lx = sx * len, ly = sy * len, lz = sz * len;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const c = [x * hx, y * hy, z * hz];
    pts.push(...c, c[0] - x * lx, c[1], c[2]);
    pts.push(...c, c[0], c[1] - y * ly, c[2]);
    pts.push(...c, c[0], c[1], c[2] - z * lz);
  }
  const g = new LineSegmentsGeometry(); g.setPositions(pts);
  const m = new LineMaterial({ color: pc(color, k), linewidth: width, worldUnits: false, ...ADD });
  const l = new LineSegments2(g, m); l.frustumCulled = false;
  l.userData.set = (opacity, scale = 1) => { m.opacity = opacity; l.scale.setScalar(scale); l.visible = opacity > 0.001; };
  l.userData.mat = m;
  l.visible = false;
  return l;
}

// glowing edges along a box's twelve edges (the container's data seams)
export function edges(size, { color = 'conductor', k = 2.2, width = 1.6 } = {}) {
  const [sx, sy, sz] = size, hx = sx / 2, hz = sz / 2, pts = [];
  const V = [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [-hx, sy, -hz], [hx, sy, -hz], [hx, sy, hz], [-hx, sy, hz]];
  for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) pts.push(...V[a], ...V[b]);
  const g = new LineSegmentsGeometry(); g.setPositions(pts);
  const m = new LineMaterial({ color: pc(color, k), linewidth: width, worldUnits: false, ...ADD });
  const l = new LineSegments2(g, m); l.frustumCulled = false;
  l.userData.set = (opacity, c) => { m.opacity = opacity; if (c) m.color.copy(pc(c, k)); l.visible = opacity > 0.001; };
  l.visible = false;
  return l;
}

// ---------------------------------------------------------------- a scanning plane: a bright edge with a fading wake
const SCAN_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uGrid; uniform float uTime;
void main() {
  float edge = exp(-pow((1.0 - vUv.y) * 26.0, 2.0)) * 2.4;
  float wake = pow(vUv.y, 3.0) * 0.45;
  vec2 g = abs(fract(vUv * vec2(uGrid, uGrid * 0.4)) - 0.5);
  float grid = (1.0 - smoothstep(0.0, 0.04, min(g.x, g.y))) * vUv.y * 0.6 * step(0.5, uGrid);
  float side = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
  gl_FragColor = vec4(uColor * (edge + wake + grid) * side * uOpacity, 1.0);
}`;
export function scanPlane(w, h, { color = 'optimizer', k = 2.2, grid = 10 } = {}) {
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: SCAN_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uGrid: { value: grid }, uTime: { value: 0 } } });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.userData.set = (o) => { m.uniforms.uOpacity.value = o; mesh.visible = o > 0.001; };
  mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------- rings and beams
const RING_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uSegs; uniform float uFill; uniform float uSpin;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x) / 6.2831853 + 0.5;
  float band = exp(-pow((r - 0.9) * 40.0, 2.0)) * 1.6 + exp(-pow((r - 0.9) * 10.0, 2.0)) * 0.4;
  float seg = step(0.12, fract(a * uSegs + uTime * uSpin)) ;
  float arc = step(a, uFill);
  float inner = exp(-pow((r - 0.62) * 60.0, 2.0)) * 0.6 * step(0.5, fract(a * uSegs * 4.0 - uTime * uSpin * 2.0));
  float fillGlow = smoothstep(0.9, 0.0, r) * 0.06;
  gl_FragColor = vec4(uColor * ((band * seg + inner) * arc + fillGlow) * uOpacity, 1.0);
}`;
export function ring(radius, { color = 'conductor', k = 2.4, segs = 24, spin = 0.05 } = {}) {
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RING_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uTime: { value: 0 }, uSegs: { value: segs }, uFill: { value: 1 }, uSpin: { value: spin } } });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.22, radius * 2.22), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.set = (o, time = 0, fill = 1) => { m.uniforms.uOpacity.value = o; m.uniforms.uTime.value = time; m.uniforms.uFill.value = fill; mesh.visible = o > 0.001; };
  mesh.userData.color = (c, kk = k) => m.uniforms.uColor.value.copy(pc(c, kk));
  mesh.visible = false;
  return mesh;
}
const BEAM_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
void main() { float a = pow(1.0 - vUv.y, 1.6); float s = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 6.0); float edge = 0.6 + 0.4 * pow(abs(vUv.x * 2.0 - 1.0), 3.0);
  gl_FragColor = vec4(uColor * a * s * edge * uOpacity, 1.0); }`;
export function beam(radius, height, { color = 'conductor', k = 1.6 } = {}) {
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: BEAM_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uTime: { value: 0 } } });
  const g = new THREE.CylinderGeometry(radius, radius, height, 32, 1, true); g.translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(g, m);
  mesh.userData.set = (o, time = 0, h = 1) => { m.uniforms.uOpacity.value = o; m.uniforms.uTime.value = time; mesh.scale.y = Math.max(h, 1e-3); mesh.visible = o > 0.001 && h > 0.001; };
  mesh.userData.color = (c, kk = k) => m.uniforms.uColor.value.copy(pc(c, kk));
  mesh.visible = false;
  return mesh;
}

// a prediction band ahead along a path: it widens with uncertainty and fades with distance
const BAND_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uLen; uniform float uTime;
void main() { float x = abs(vUv.x - 0.5) * 2.0; float v = vUv.y / uLen;
  float edge = exp(-pow((1.0 - x) * 9.0, 2.0)) * 1.4; float fill = 0.2 * (1.0 - x * x);
  float ticks = step(0.92, fract(vUv.y / 25.0 - uTime * 0.4)) * 0.6 * (1.0 - x);
  float fade = smoothstep(0.0, 0.05, v) * (1.0 - smoothstep(0.6, 1.0, v));
  gl_FragColor = vec4(uColor * (edge + fill + ticks) * fade * uOpacity, 1.0); }`;
export function predictionBand(path, s0, len, w0, w1, { color = 'sentinel', k = 1.8, y = 0.3, step = 4 } = {}) {
  const n = Math.max(2, Math.ceil(len / step) + 1), pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const d = len * i / (n - 1), f = path.frame(s0 + d), w = w0 + (w1 - w0) * Math.pow(i / (n - 1), 1.4);
    for (const u of [0, 1]) { const off = (u - 0.5) * w; pos.push(f.p.x + f.side.x * off, f.p.y + y, f.p.z + f.side.z * off); uv.push(u, d); }
    if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: BAND_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uLen: { value: len }, uTime: { value: 0 } } });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  mesh.userData.set = (o, time = 0) => { m.uniforms.uOpacity.value = o; m.uniforms.uTime.value = time; mesh.visible = o > 0.001; };
  // lay the band again from a new start along the same path (it follows a moving train)
  let at = s0;
  mesh.userData.at = (s) => {
    if (Math.abs(s - at) < 0.5) return; at = s;
    const P = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const d = len * i / (n - 1), f = path.frame(s + d), w = w0 + (w1 - w0) * Math.pow(i / (n - 1), 1.4);
      for (const u of [0, 1]) { const off = (u - 0.5) * w; P.setXYZ(i * 2 + u, f.p.x + f.side.x * off, f.p.y + y, f.p.z + f.side.z * off); }
    }
    P.needsUpdate = true;
  };
  mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------- arcs between places (the network)
const ARC_FS = /* glsl */`precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uDraw; uniform float uSpeed;
void main() { if (vUv.x > uDraw) discard; float x = abs(vUv.y - 0.5) * 2.0;
  float core = exp(-x * x * 6.0); float p = fract(vUv.x * 3.0 - uTime * uSpeed); float pulse = smoothstep(0.0, 0.05, p) * (1.0 - smoothstep(0.05, 0.25, p));
  float head = exp(-(uDraw - vUv.x) * 30.0) * 1.5;
  gl_FragColor = vec4(uColor * core * (0.35 + 1.4 * pulse + head) * uOpacity, 1.0); }`;
export function arc(a, b, { height = null, color = 'conductor', k = 2.0, width = 0.8, speed = 0.4, seg = 64 } = {}) {
  const h = height ?? a.distanceTo(b) * 0.28;
  const mid = a.clone().lerp(b, 0.5); mid.y += h;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const g = new THREE.TubeGeometry(curve, seg, width / 2, 6, false);
  // the tube's uv: x along, y around; good enough for a soft core when seen from any side
  const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: ARC_FS, side: THREE.DoubleSide, ...ADD,
    uniforms: { uColor: { value: pc(color, k) }, uOpacity: { value: 1 }, uTime: { value: 0 }, uDraw: { value: 1 }, uSpeed: { value: speed } } });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  mesh.userData.curve = curve;
  mesh.userData.set = (o, time = 0, draw = 1) => { m.uniforms.uOpacity.value = o; m.uniforms.uTime.value = time; m.uniforms.uDraw.value = draw; mesh.visible = o > 0.001 && draw > 0; };
  mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------- particles (data in motion), positions set by the caller
const PT_VS = /* glsl */`attribute float aSize; attribute vec3 aColor; varying vec3 vC; uniform float uScale;
void main() { vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`;
const PT_FS = /* glsl */`precision highp float; varying vec3 vC; uniform float uOpacity;
void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float a = exp(-r * 4.0) + exp(-r * 18.0) * 1.5; gl_FragColor = vec4(vC * a * uOpacity, 1.0); }`;
export function points(n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  const m = new THREE.ShaderMaterial({ vertexShader: PT_VS, fragmentShader: PT_FS, ...ADD, uniforms: { uScale: { value: 300 }, uOpacity: { value: 1 } } });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  p.userData.n = n;
  return p;
}

// ---------------------------------------------------------------- cards: documents, the clean order, a message
// drawn on a canvas and shown as glass panels in the world. They live on their own layer: post.js keeps them out of
// the graded image (no depth of field, bloom, grain or aberration) and lays them over it at the screen's full
// resolution, so the type stays sharp. They float over the world rather than behind it.
export const CARD_LAYER = 3;
const CARD_SS = matchMedia('(pointer: coarse)').matches ? 1.5 : 2, CARD_MAX = 2048, CARD_PAD = 2;
// premultiplied end to end: the canvas as the browser keeps it, its mips, and the layer post.js composites
const CARD_BLEND = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
// a slight negative lod bias: trilinear filtering otherwise reaches for the next, softer mip too early for type
const crisp = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.5 )')); };
function panel(w, h, px = 512) {
  const ph = Math.round(px * h / w), P = CARD_PAD;
  // supersampled (at most CARD_MAX a side) in the logical px the cards are written in, inside a clear margin that gives
  // the glass a filtered edge rather than a stair-stepped one
  const ss = Math.min(CARD_SS, CARD_MAX / (Math.max(px, ph) + 2 * P));
  const cv = document.createElement('canvas'); cv.width = Math.round((px + 2 * P) * ss); cv.height = Math.round((ph + 2 * P) * ss);
  const ctx = cv.getContext('2d');
  ctx.scale(cv.width / (px + 2 * P), cv.height / (ph + 2 * P)); ctx.translate(P, P);
  ctx.beginPath(); ctx.rect(0, 0, px, ph); ctx.clip();
  // the canvas's own sRGB values (no decode), ungraded like the page's HUD; post.js blends the layer in linear light
  const tex = new THREE.CanvasTexture(cv);
  tex.premultiplyAlpha = true; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 16;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...CARD_BLEND });
  m.onBeforeCompile = crisp;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * (px + 2 * P) / px, h * (ph + 2 * P) / ph), m);
  mesh.layers.set(CARD_LAYER);
  mesh.userData = { cv, ctx, tex, mat: m, w: px, h: ph };
  // premultiplied, so a fade scales color with alpha
  mesh.userData.set = (o) => { m.opacity = o; m.color.setScalar(o); mesh.visible = o > 0.001; };
  mesh.visible = false;
  return mesh;
}
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace', SANS = '"Manrope", system-ui, sans-serif', DISP = '"Sora", system-ui, sans-serif';
function frame(x, w, h, col, a = 1) {
  x.clearRect(0, 0, w, h);
  x.fillStyle = `rgba(8, 16, 11, ${0.78 * a})`; x.fillRect(0, 0, w, h);
  x.strokeStyle = col; x.globalAlpha = 0.9 * a; x.lineWidth = 3; x.strokeRect(1.5, 1.5, w - 3, h - 3); x.globalAlpha = 1;
}
// a messy source document: email, PDF booking, EDI, or rate confirmation, with a flagged conflict
export function docCard(kind, seed = 1) {
  const m = panel(1.6, 1.1, 512), { ctx: x, w, h } = m.userData;
  const col = PILLAR.interpreter.hex, warn = PILLAR.sentinel.hex;
  frame(x, w, h, col, 0.8);
  x.fillStyle = col; x.font = `600 26px ${MONO}`;
  const title = { email: 'RE: RE: FW: booking chg', pdf: 'BOOKING_REQ_v3.pdf', edi: 'EDI 300 · BKG REQ', rate: 'RATE CONF #44190', bol: 'BILL OF LADING', eir: 'EIR · INTERCHANGE' }[kind];
  x.fillText(title, 22, 44);
  x.globalAlpha = 0.5; x.fillRect(22, 58, w - 44, 2); x.globalAlpha = 1;
  const lines = {
    email: ['hi team - pls move to', 'the 20 HC (or DV?) and', 'pickup thurs not wed??', 'see attached. thx'],
    pdf: ['EQUIP: 20\' DV', 'ORIGIN: WHSE 3, DOCK 7', 'WT: 18420 KG', 'CUT: 0900'],
    edi: ['B1*GLID*BK77120*N', 'Y4*BK77120**20HC', 'N9*BN*77120', 'W09*CN*0*FA'],
    rate: ['LANE: ORIGIN > RAMP B', 'EQUIP: 20 STD', 'ACCESSORIALS: TBD', 'VALID: 30 DAYS'],
    bol: ['SHIPPER: WHSE 3', 'CONSIGNEE: DC NORTH', 'PCS 1,240 · 18,420 KG', 'SEAL 0447123'],
    eir: ['OUT: 0 DAMAGE', 'IN: DENT R-SIDE 2/5', 'DISPUTE?', 'PHOTOS: 0'],
  }[kind];
  x.font = `400 24px ${MONO}`;
  lines.forEach((l, i) => {
    const flagged = (kind === 'email' && i === 1) || (kind === 'edi' && i === 1) || (kind === 'eir' && i === 2);
    x.fillStyle = flagged ? warn : 'rgba(220, 235, 255, 0.85)';
    x.fillText(l, 22, 104 + i * 40);
    if (flagged) { x.strokeStyle = warn; x.lineWidth = 2; x.strokeRect(16, 104 + i * 40 - 26, w - 32, 36); }
  });
  m.userData.tex.needsUpdate = true;
  return m;
}
// the single clean order the Interpreter writes; fields fill in one by one, one goes to a person and comes back
export function manifestCard() {
  const m = panel(2.6, 1.9, 768), { ctx: x, w, h } = m.userData;
  const rows = [['BOOKING', 'BK-77120'], ['EQUIPMENT', '20′ DRY (22G1)'], ['CONTAINER', 'GLDU 260419 2'], ['ORIGIN', 'WHSE 3 · DOCK 7'], ['DESTINATION', 'DC NORTH via RAMP B'], ['WEIGHT', '18,420 KG'], ['RAIL CUT-OFF', 'MON 09:00']];
  let last = '';
  m.userData.draw = (filled, review) => {
    const key = filled.toFixed(2) + '|' + review;
    if (key === last) return; last = key;
    const col = PILLAR.interpreter.hex, ok = PILLAR.conductor.hex, warn = PILLAR.optimizer.hex;
    frame(x, w, h, col, 1);
    x.fillStyle = col; x.font = `600 30px ${DISP}`; x.fillText('ORDER · ONE SOURCE OF TRUTH', 30, 54);
    x.globalAlpha = 0.45; x.fillRect(30, 72, w - 60, 2); x.globalAlpha = 1;
    rows.forEach(([k, v], i) => {
      const y = 122 + i * 58, f = THREE.MathUtils.clamp(filled * rows.length - i, 0, 1);
      x.font = `500 22px ${MONO}`; x.fillStyle = 'rgba(191, 224, 255, 0.6)'; x.fillText(k, 30, y);
      if (f <= 0) { x.fillStyle = 'rgba(191,224,255,0.18)'; x.fillRect(300, y - 22, 380, 28); return; }
      const isReview = i === 1 && review !== 'done';
      x.font = `600 28px ${MONO}`; x.fillStyle = isReview ? warn : '#eaf4ff';
      const text = isReview ? '20′ DV  or  20′ HC ?' : v;
      x.fillText(text.slice(0, Math.ceil(text.length * f)), 300, y);
      if (isReview && review === 'flag') { x.strokeStyle = warn; x.lineWidth = 3; x.strokeRect(292, y - 32, w - 322, 44); x.font = `600 18px ${MONO}`; x.fillText('LOW CONFIDENCE · SENT TO A PERSON', 300, y + 30); }
      else if (f >= 1) { x.fillStyle = ok; x.font = `700 26px ${MONO}`; x.fillText('✓', w - 60, y); }
    });
    m.userData.tex.needsUpdate = true;
  };
  m.userData.draw(0, 'none');
  return m;
}
// a short message typed out in plain language (the Interpreter writing to a customer)
export function messageCard(title, body, { color = 'interpreter', w = 3.2, hgt = 1.5 } = {}) {
  const m = panel(w, hgt, 900), { ctx: x, w: W, h: H } = m.userData;
  let last = -1;
  m.userData.draw = (chars) => {
    const c = Math.max(0, Math.floor(chars)); if (c === last) return; last = c;
    const col = PILLAR[color].hex;
    frame(x, W, H, col, 1);
    x.fillStyle = col; x.font = `600 30px ${DISP}`; x.fillText(title, 34, 56);
    x.globalAlpha = 0.4; x.fillRect(34, 74, W - 68, 2); x.globalAlpha = 1;
    x.fillStyle = '#eef6ff'; x.font = `400 30px ${SANS}`;
    const words = body.slice(0, c).split(' '); let line = '', y = 124;
    for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (x.measureText(t).width > W - 68) { x.fillText(line, 34, y); y += 42; line = wd; } else line = t; }
    x.fillText(line + (c < body.length ? '▍' : ''), 34, y);
    m.userData.tex.needsUpdate = true;
  };
  m.userData.draw(0);
  return m;
}
// a small reading of characters, as a camera sees them (OCR): text appears behind a sweeping cursor
export function readout(text, { color = 'optimizer', w = 3.4, h = 0.62 } = {}) {
  const m = panel(w, h, 900), { ctx: x, w: W, h: H } = m.userData;
  let last = -1;
  m.userData.draw = (f, conf = '') => {
    const k = Math.round(f * 100); if (k === last) return; last = k;
    const col = PILLAR[color].hex;
    x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(14, 12, 6, 0.72)'; x.fillRect(0, 0, W, H);
    x.strokeStyle = col; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
    x.font = `700 ${Math.round(H * 0.52)}px ${MONO}`; x.fillStyle = col;
    const n = Math.ceil(text.length * f);
    let s = text.slice(0, n);
    for (let i = n; i < text.length; i++) s += text[i] === ' ' ? ' ' : '░';
    x.fillText(s, 26, H * 0.68);
    if (conf && f >= 1) { x.font = `600 ${Math.round(H * 0.22)}px ${MONO}`; x.fillText(conf, W - 26 - x.measureText(conf).width, H * 0.32); }
    m.userData.tex.needsUpdate = true;
  };
  m.userData.draw(0);
  return m;
}

// ---------------------------------------------------------------- easing
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const ease3 = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const span = (t, a, b) => clamp01((t - a) / (b - a));
// an envelope: rises over [a, a+r], holds, falls over [b-r, b]
export const env = (t, a, b, r = 0.6) => ease(span(t, a, a + r)) * (1 - ease(span(t, b - r, b)));
