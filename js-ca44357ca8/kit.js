// The parts the sets are built from: materials, ISO containers, track, rolling stock, lamps, buildings, roads.
// Meters throughout; y up. A container's frame: length along z, width along x, its floor at y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const GAUGE = 1.435;   // standard gauge, m

export const RAIL_H = 0.16, TIE_H = 0.18, BALLAST_H = 0.33, RAIL_TOP = BALLAST_H + TIE_H + RAIL_H;
export const CW = 2.438, CH = 2.591, L20 = 6.058, L40 = 12.192, L53 = 16.154, CH_HC = 2.896;

const NOISE = /* glsl */`
float k_hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float k_vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(k_hash12(i), k_hash12(i + vec2(1, 0)), u.x), mix(k_hash12(i + vec2(0, 1)), k_hash12(i + vec2(1, 1)), u.x), u.y); }
float k_fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * k_vnoise(p); p *= 2.07; a *= 0.5; } return s; }
`;

// ---------------------------------------------------------------- materials
const cache = new Map();
export function mat(color, rough = 0.7, metal = 0, extra = {}) {
  const key = [color, rough, metal, JSON.stringify(extra)].join('|');
  if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
  return cache.get(key);
}
export function glow(color, k = 1) {
  const key = 'glow|' + color + '|' + k;
  if (!cache.has(key)) cache.set(key, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false }));
  return cache.get(key);
}

// antialiasing for the ground's and the road's fine detail, which the shader draws: a stripe c ± h and a dash pattern as
// the share of the pixel's footprint fw they cover (box-filtered), and a per-cell speckle that fades to its mean once
// its cells are under a pixel. Unfiltered, a 14 cm line or a 4 cm cell a few hundred meters out lands on a pixel one
// frame and misses it the next, and the background blinks as the camera moves
const AA = `
float k_band(float x, float c, float h, float fw) { return clamp((min(x + fw * 0.5, c + h) - max(x - fw * 0.5, c - h)) / fw, 0.0, 1.0); }
float k_dashF(float v, float on, float per) { return floor(v / per) * on + min(mod(v, per), on); }
float k_dashes(float v, float on, float per, float fw) { return clamp((k_dashF(v + fw * 0.5, on, per) - k_dashF(v - fw * 0.5, on, per)) / fw, 0.0, 1.0); }
float k_speck(vec2 p, float cells, float amp) { float f = clamp(length(fwidth(p)) * cells - 0.5, 0.0, 1.0); return mix(1.0 - amp * 0.5 + amp * k_hash12(floor(p * cells)), 1.0, f); }
`;
// ground: world-space variation so a large plane does not read as flat paint
export function groundMat(kind, opts = {}) {
  const P = {
    asphalt: { a: '#2a2c2e', b: '#1d1f21', s: 0.05, r: 0.86, joints: 0 },
    concrete: { a: '#77756f', b: '#5f5d58', s: 0.03, r: 0.9, joints: 1 },
    grass: { a: '#8a7a45', b: '#5d6a35', s: 0.004, r: 0.95, joints: 0 },
    dirt: { a: '#6e5e48', b: '#4e4436', s: 0.01, r: 0.95, joints: 0 },
    gravel: { a: '#6a665e', b: '#4a4842', s: 0.4, r: 0.95, joints: 0 },
    void: { a: '#030806', b: '#020402', s: 0.01, r: 0.9, joints: 0 },
    ...opts.preset,
  }[kind];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: P.r, metalness: 0 });
  m.userData.ca = new THREE.Color(opts.a || P.a); m.userData.cb = new THREE.Color(opts.b || P.b);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCa = { value: m.userData.ca }; sh.uniforms.uCb = { value: m.userData.cb };
    sh.uniforms.uS = { value: opts.s ?? P.s }; sh.uniforms.uJ = { value: P.joints }; sh.uniforms.uWet = { value: opts.wet ?? 0 };
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vW; uniform vec3 uCa; uniform vec3 uCb; uniform float uS; uniform float uJ; uniform float uWet;\n' + NOISE + AA + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float n = k_fbm(vW.xz * uS) * 0.8 + k_vnoise(vW.xz * uS * 9.0) * 0.2;
          vec3 c = mix(uCb, uCa, smoothstep(0.25, 0.75, n)) * k_speck(vW.xz, 22.0, 0.16);
          // the joints, 3.6 cm each side of the line, widen with the pixel's footprint and fade by as much (same average)
          if (uJ > 0.5) { vec2 g = abs(fract(vW.xz / 6.0) - 0.5); float fw = max(fwidth(vW.x), fwidth(vW.z)) / 6.0, j = 0.006 + fw;
            c *= 1.0 - 0.35 * (0.006 / j) * (1.0 - smoothstep(0.0, j, min(g.x, g.y))); }
          diffuseColor.rgb *= c; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.22, uWet * smoothstep(0.45, 0.7, k_fbm(vW.xz * 0.08 + 3.0)));`);
  };
  return m;
}

// a road: lanes along +v (meters), across u in [0, 1]; dashed center line, solid edges
export function roadMat({ lanes = 2, width = 7.4, dash = 3, gap = 9, edge = true, center = '#e8c867', wet = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLanes = { value: lanes }; sh.uniforms.uW = { value: width }; sh.uniforms.uDash = { value: new THREE.Vector2(dash, gap) };
    sh.uniforms.uEdge = { value: edge ? 1 : 0 }; sh.uniforms.uCenter = { value: new THREE.Color(center) }; sh.uniforms.uWet = { value: wet };
    sh.vertexShader = 'varying vec2 vRUv; varying vec3 vW;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vRUv = uv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec2 vRUv; varying vec3 vW; uniform float uLanes; uniform float uW; uniform vec2 uDash; uniform float uEdge; uniform vec3 uCenter; uniform float uWet;\n' + NOISE + AA + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float x = vRUv.x * uW, v = vRUv.y, fx = max(fwidth(x), 1e-4), fv = max(fwidth(v), 1e-4);
          vec3 c = mix(vec3(0.075), vec3(0.11), k_fbm(vW.xz * 0.05)) * k_speck(vW.xz, 24.0, 0.2);
          float lw = uW / uLanes;
          // tire tracks: slightly darker, smoother bands in each lane
          for (float i = 0.0; i < 6.0; i++) { if (i >= uLanes) break; float cx = (i + 0.5) * lw; c *= 1.0 - 0.12 * (exp(-pow((x - cx - 0.9) * 2.2, 2.0)) + exp(-pow((x - cx + 0.9) * 2.2, 2.0))); }
          // the markings, each as the share of the pixel it covers: white edge lines and lane dashes, the yellow double center
          float mk = 0.0, mid = uW * 0.5, yl = 0.0;
          if (uEdge > 0.5) mk = k_band(x, 0.25, 0.07, fx) + k_band(x, uW - 0.25, 0.07, fx);
          if (mod(uLanes, 2.0) < 0.5) yl = k_band(x, mid - 0.13, 0.07, fx) + k_band(x, mid + 0.13, 0.07, fx);
          for (float i = 1.0; i < 6.0; i++) { if (i >= uLanes) break; if (abs(i - uLanes * 0.5) < 0.1) continue;
            mk += k_band(x, i * lw, 0.07, fx) * k_dashes(v, uDash.x, uDash.x + uDash.y, fv); }
          c = mix(c, vec3(0.82) * 0.75, clamp(mk, 0.0, 1.0)); c = mix(c, uCenter * 0.75, clamp(yl, 0.0, 1.0));
          diffuseColor.rgb *= c; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.18, uWet * smoothstep(0.4, 0.7, k_fbm(vW.xz * 0.1)));`);
  };
  return m;
}

export const mergeGeos = (list) => mergeGeometries(list, false);

// a surface laid on another (a road on the land, a pad by the track): drawn a few depth steps nearer, so the two never
// trade pixels in a long shot, where the centimeter between them is finer than the depth buffer can tell
export const overlay = (m) => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });

// a triangle with no area (two corners on one point, or three on a line) draws nothing, but its zero normal turns to NaN
// in the shader; on the rare frame that rounds it onto a sample, bloom spreads that one NaN into a dark block. clean()
// drops such triangles and gives any normal still zero (or NaN) its face's (flat) or straight up (smooth)
const _nA = new THREE.Vector3(), _nB = new THREE.Vector3(), _nC = new THREE.Vector3();
const faceN = (p, i, j, k) => _nB.fromBufferAttribute(p, j).sub(_nA.fromBufferAttribute(p, i)).cross(_nC.fromBufferAttribute(p, k).sub(_nA));
const unset = (n, i) => !(n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 > 1e-12);
export function clean(g) {
  const p = g.attributes.position;
  if (g.index) {
    const a = g.index.array, keep = [];
    for (let t = 0; t + 2 < a.length; t += 3) if (faceN(p, a[t], a[t + 1], a[t + 2]).lengthSq() > 1e-16) keep.push(a[t], a[t + 1], a[t + 2]);
    if (keep.length < a.length) { g.setIndex(keep); if (g.attributes.normal) g.computeVertexNormals(); }
    const n = g.attributes.normal; if (n) for (let i = 0; i < n.count; i++) if (unset(n, i)) n.setXYZ(i, 0, 1, 0);
    return g;
  }
  const keep = []; for (let t = 0; t + 2 < p.count; t += 3) if (faceN(p, t, t + 1, t + 2).lengthSq() > 1e-16) keep.push(t);
  if (keep.length * 3 < p.count && Object.values(g.attributes).every((at) => at.isBufferAttribute)) {
    for (const [name, at] of Object.entries(g.attributes)) {
      const s = at.itemSize, d = new at.array.constructor(keep.length * 3 * s);
      keep.forEach((t, i) => d.set(at.array.subarray(t * s, (t + 3) * s), i * 3 * s));
      g.setAttribute(name, new THREE.BufferAttribute(d, s, at.normalized));
    }
    g.clearGroups();
  }
  const n = g.attributes.normal, q = g.attributes.position;
  if (n) for (let t = 0; t + 2 < q.count; t += 3) for (let i = t; i < t + 3; i++) if (unset(n, i)) { const f = faceN(q, t, t + 1, t + 2).normalize(); n.setXYZ(i, f.x, f.y, f.z); }
  return g;
}

// ---------------------------------------------------------------- models from primitives, merged by material
// Build: boxes, cylinders and struts placed in a model's frame; mesh() merges them into one mesh per material, so a crane
// or a truck costs a handful of draw calls. A part that moves (a boom, a trolley, a wheel) gets a Build of its own.
const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bs = new THREE.Vector3(1, 1, 1), _bp = new THREE.Vector3(), _bz = new THREE.Vector3(0, 0, 1);
export class Build {
  constructor() { this.by = new Map(); }
  // any geometry, turned by (rx, ry, rz) and moved to (x, y, z); uv dropped and a white color added so all merge
  put(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    g.applyMatrix4(_bm.compose(_bp.set(x, y, z), _bq.setFromEuler(_be.set(rx, ry, rz)), _bs));
    if (!this.by.has(m)) this.by.set(m, []);
    this.by.get(m).push(g);
    return this;
  }
  box(m, w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return this.put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz); }
  // a box by two corners
  span(m, x0, y0, z0, x1, y1, z1) { return this.box(m, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
  // a cylinder along an axis ('x', 'y' or 'z'); r1 is the far end's radius
  cyl(m, r, h, x = 0, y = 0, z = 0, axis = 'y', seg = 14, r1 = r) {
    return this.put(new THREE.CylinderGeometry(r1, r, h, seg), m, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0);
  }
  // a square member from a to b
  strut(m, a, b, w, h = w) {
    const d = _bp.copy(b).sub(a), L = d.length(), g = new THREE.BoxGeometry(w, h, L).toNonIndexed();
    g.applyMatrix4(_bm.compose(a.clone().add(b).multiplyScalar(0.5), _bq.setFromUnitVectors(_bz, d.normalize()), _bs));
    return this.put(g, m);
  }
  // a flat-shaded GB shape
  shape(gb, m) { return this.put(gb.geo(), m); }
  empty() { return this.by.size === 0; }
  // one Mesh per material; plain materials that differ only in color (and a little in finish) share one mesh, their
  // colors baked into its vertex colors under a shared vertex-colored material
  mesh(parent = new THREE.Group(), { cast = true, receive = true } = {}) {
    const groups = new Map();
    for (const [m, list] of this.by) {
      const k = paintKey(m);
      if (k) for (const g of list) { const a = g.attributes.color.array, c = m.color, vc = m.vertexColors; for (let i = 0; i < a.length; i += 3) { a[i] = (vc ? a[i] : 1) * c.r; a[i + 1] = (vc ? a[i + 1] : 1) * c.g; a[i + 2] = (vc ? a[i + 2] : 1) * c.b; } }
      const key = k || m.uuid;
      if (!groups.has(key)) groups.set(key, { m: k ? paintMat(m, k) : m, list: [] });
      groups.get(key).list.push(...list);
    }
    for (const { m, list } of groups.values()) {
      const g = clean(mergeGeometries(list, false)); g.computeBoundingSphere(); g.computeBoundingBox();
      const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; parent.add(o);
    }
    this.by.clear();
    return parent;
  }
}
// which materials can share a vertex-colored mesh: plain standard ones (no maps, own shader, glow, transparency, or a
// fleet tint); roughness and metalness to the nearest 0.1
const paintMats = new Map();
const own = (m, k) => Object.prototype.hasOwnProperty.call(m, k);
function paintKey(m) {
  if (!m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.map || m.normalMap || m.roughnessMap || own(m, 'onBeforeCompile') || m.transparent || m.userData.tint || m.userData.keep || m.emissive.getHex() !== 0) return null;
  return [Math.round(m.roughness * 10), Math.round(m.metalness * 10), m.side, m.flatShading ? 1 : 0, m.polygonOffset ? m.polygonOffsetFactor : 0].join('|');
}
function paintMat(m, k) {
  if (!paintMats.has(k)) paintMats.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: Math.round(m.roughness * 10) / 10, metalness: Math.round(m.metalness * 10) / 10, side: m.side, flatShading: m.flatShading, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits }));
  return paintMats.get(k);
}

// merge a static group's plain meshes (instanced ones stay) the way Build does: one mesh per material, plain materials
// that differ only in color sharing one; for things that never move again (a parked train, laid track)
export function freeze(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), rel = new THREE.Matrix4(), sets = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible) return;
    const m = o.material, k = paintKey(m);
    let g = o.geometry.clone().applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld)); if (g.index) g = g.toNonIndexed();
    if (k) {
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
      const n = g.attributes.position.count, c = g.attributes.color, a = new Float32Array(n * 3), vc = c && m.vertexColors;
      for (let i = 0; i < n; i++) { a[i * 3] = (vc ? c.getX(i) : 1) * m.color.r; a[i * 3 + 1] = (vc ? c.getY(i) : 1) * m.color.g; a[i * 3 + 2] = (vc ? c.getZ(i) : 1) * m.color.b; }
      g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
    }
    const key = (k || m.uuid) + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    if (!sets.has(key)) sets.set(key, { m: k ? paintMat(m, k) : m, list: [], from: [], cast: o.castShadow, receive: o.receiveShadow });
    const e = sets.get(key); e.list.push(g); e.from.push(o);
  });
  for (const { m, list, from, cast, receive } of sets.values()) {
    if (from.length < 2 && m === from[0].material) continue;
    const mg = mergeGeometries(list, false); if (!mg) continue; clean(mg);
    for (const o of from) o.removeFromParent();
    const o = new THREE.Mesh(mg, m); o.castShadow = cast; o.receiveShadow = receive; group.add(o);
  }
  return group;
}

// Fleet: many copies of one posable model in a few draw calls. The model is a template (never added to the scene):
// pose it, place its root, and write(i) copies each of its meshes into instance slot i; meshes that share geometry and
// material (four wheels, say) share one InstancedMesh. Copies not written stay hidden. A part no copy shows draws
// nothing, the rest are bounded by the copies shown (so a fleet off screen, or out of the shadow's reach, is skipped),
// and cullFleets() skips, frame by frame, the parts too small on screen to see.
const _zero = new THREE.Matrix4().makeScale(0, 0, 0), _white = new THREE.Color(1, 1, 1), _tc = new THREE.Color();
const _m4 = new THREE.Matrix4(), _sp = new THREE.Sphere(), _eye = new THREE.Vector3(), fleets = [];
export class Fleet {
  constructor(root, n, { cast = true } = {}) {
    this.root = root; this.n = n; this.group = new THREE.Group();
    const pairs = new Map();
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!o.isMesh) return; const k = o.geometry.uuid + '|' + o.material.uuid; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(o); });
    this.sets = [...pairs.values()].map((list) => {
      const m = list[0].material, im = new THREE.InstancedMesh(list[0].geometry, m, n * list.length), tint = m.userData.tint || null;
      for (let i = 0; i < n * list.length; i++) { im.setMatrixAt(i, _zero); if (tint) im.setColorAt(i, _white); }
      im.castShadow = cast && list[0].castShadow; im.receiveShadow = list[0].receiveShadow;
      im.visible = false; im.computeBoundingSphere = shownBounds;
      if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
      this.group.add(im);
      // on: which slots show a part; glow: a lamp, never culled for size (lit, it reads at any distance)
      return { im, list, tint, on: new Uint8Array(n * list.length), live: 0, glow: !!(m.isMeshBasicMaterial || (m.emissive && m.emissive.getHex())) };
    });
    this.shown = new Array(n).fill(false);
    fleets.push(this);
  }
  // copy i takes the template's current pose; tints colors the parts whose material is marked userData.tint = name
  write(i, tints = null) {
    this.root.updateMatrixWorld(true);
    for (const s of this.sets) {
      const { im, list, tint, on } = s, L = list.length;
      for (let j = 0; j < L; j++) { const o = list[j], k = i * L + j, v = o.visible && visibleUp(o, this.root) ? 1 : 0; im.setMatrixAt(k, v ? o.matrixWorld : _zero); s.live += v - on[k]; on[k] = v; }
      im.instanceMatrix.needsUpdate = true; im.boundingSphere = null; im.visible = s.live > 0;
      if (tint && tints && tints[tint]) { _tc.set(tints[tint]); for (let j = 0; j < L; j++) im.setColorAt(i * L + j, _tc); im.instanceColor.needsUpdate = true; }
    }
    this.shown[i] = true;
  }
  hide(i) {
    if (!this.shown[i]) return;
    for (const s of this.sets) {
      const { im, list, on } = s, L = list.length;
      for (let j = 0; j < L; j++) { const k = i * L + j; im.setMatrixAt(k, _zero); s.live -= on[k]; on[k] = 0; }
      im.instanceMatrix.needsUpdate = true; im.boundingSphere = null; im.visible = s.live > 0;
    }
    this.shown[i] = false;
  }
}
// an InstancedMesh's bounds from the slots that show a part (three.js would count the hidden ones, at the origin)
function shownBounds() {
  const g = this.geometry, e = this.instanceMatrix.array, b = this.boundingSphere || (this.boundingSphere = new THREE.Sphere());
  b.makeEmpty();
  for (let i = 0; i < this.count; i++) if (e[i * 16] || e[i * 16 + 1] || e[i * 16 + 2]) b.union(_sp.copy(g.boundingSphere).applyMatrix4(_m4.fromArray(e, i * 16)));
}
// before each render: hide each fleet part that no copy shows at px pixels of radius or more, on a screen h pixels
// tall (lamps excepted); a pure function of this frame's camera and poses, so any T still renders the same
export function cullFleets(camera, h, px) {
  const k = h / 2 / Math.tan(camera.fov * Math.PI / 360);
  for (const f of fleets) {
    if (!shownUp(f.group)) continue;
    f.group.updateWorldMatrix(true, false);
    _eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m4.copy(f.group.matrixWorld).invert());
    for (const s of f.sets) {
      const { im, on } = s;
      if (!s.live || s.glow || !px) { im.visible = s.live > 0; continue; }
      const e = im.instanceMatrix.array, { center: c, radius: r0 } = im.geometry.boundingSphere;
      let seen = false;
      for (let i = 0; i < on.length && !seen; i++) {
        if (!on[i]) continue;
        const o = i * 16, x = e[o] * c.x + e[o + 4] * c.y + e[o + 8] * c.z + e[o + 12] - _eye.x, y = e[o + 1] * c.x + e[o + 5] * c.y + e[o + 9] * c.z + e[o + 13] - _eye.y, z = e[o + 2] * c.x + e[o + 6] * c.y + e[o + 10] * c.z + e[o + 14] - _eye.z;
        const r = r0 * Math.sqrt(Math.max(e[o] * e[o] + e[o + 1] * e[o + 1] + e[o + 2] * e[o + 2], e[o + 4] * e[o + 4] + e[o + 5] * e[o + 5] + e[o + 6] * e[o + 6], e[o + 8] * e[o + 8] + e[o + 9] * e[o + 9] + e[o + 10] * e[o + 10])), d = Math.sqrt(x * x + y * y + z * z) - r;
        seen = d <= 0 || r * k >= px * d;
      }
      im.visible = seen;
    }
  }
}
// one posable model drawn as a fleet of one, so its repeated parts (wheels, ropes) share draw calls: pose the model
// (never added to the scene) and sync() before the frame renders; hide it with root.visible; root.userData.tints
// colors its tinted parts
export function solo(root) {
  const f = new Fleet(root, 1);
  return { group: f.group, sync() { f.group.visible = root.visible; if (root.visible) f.write(0, root.userData.tints || null); } };
}
const visibleUp = (o, root) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };
const shownUp = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

// ---------------------------------------------------------------- a small geometry builder (flat-shaded, vertex colors)
export class GB {
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, k = 1) {
    const ab = new THREE.Vector3().subVectors(b, a), ac = new THREE.Vector3().subVectors(c, a), n = ab.cross(ac).normalize();
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.c.push(k, k, k); }
  }
  quad(a, b, c, d, k = 1) { this.tri(a, b, c, k); this.tri(a, c, d, k); }
  box(x0, y0, z0, x1, y1, z1, k = 1, faces = 'xXyYzZ') {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    if (faces.includes('X')) this.quad(V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(x1, y0, z1), k);
    if (faces.includes('x')) this.quad(V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), V(x0, y0, z0), k);
    if (faces.includes('Y')) this.quad(V(x0, y1, z0), V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), k);
    if (faces.includes('y')) this.quad(V(x0, y0, z1), V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), k);
    if (faces.includes('Z')) this.quad(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), k);
    if (faces.includes('z')) this.quad(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), k);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    clean(g); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// ---------------------------------------------------------------- ISO containers
const geoCache = new Map();
export function containerGeo(L = L20, H = CH) {
  const key = L + 'x' + H;
  if (geoCache.has(key)) return geoCache.get(key);
  const b = new GB(), W = CW, hw = W / 2, hl = L / 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const yb = 0.16, yt = H - 0.11, dep = 0.035, post = 0.17;
  // side walls: trapezoidal corrugation along z between the corner posts
  const z0 = -hl + post, z1 = hl - post, n = Math.max(4, Math.round((z1 - z0) / 0.278)), per = (z1 - z0) / n;
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = z0 + i * per;
      pts.push([a, 0], [a + per * 0.18, dep], [a + per * 0.5, dep], [a + per * 0.68, 0]);
    }
    pts.push([z1, 0]);
    for (let i = 0; i < pts.length - 1; i++) {
      const [za, da] = pts[i], [zb, db] = pts[i + 1], xa = s * (hw - dep + da), xb = s * (hw - dep + db);
      if (s > 0) b.quad(V(xa, yb, za), V(xa, yt, za), V(xb, yt, zb), V(xb, yb, zb));
      else b.quad(V(xb, yb, zb), V(xb, yt, zb), V(xa, yt, za), V(xa, yb, za));
    }
    // top and bottom side rails
    b.box(s > 0 ? hw - 0.05 : -hw, yt, -hl, s > 0 ? hw : -hw + 0.05, H, hl, 0.95, s > 0 ? 'XYy' : 'xYy');
    b.box(s > 0 ? hw - 0.06 : -hw, 0, -hl, s > 0 ? hw : -hw + 0.06, yb, hl, 0.8, s > 0 ? 'Xy' : 'xy');
  }
  // front end: vertical corrugation across x (wound to face -z, out of the box), with its header and sill
  {
    const m = 9, x0 = -hw + post, x1 = hw - post, pw = (x1 - x0) / m, zf = -hl;
    for (let i = 0; i < m; i++) {
      const a = x0 + i * pw, segs = [[a, 0], [a + pw * 0.2, 0.04], [a + pw * 0.5, 0.04], [a + pw * 0.7, 0], [a + pw, 0]];
      for (let j = 0; j < segs.length - 1; j++) {
        const [xa, da] = segs[j], [xb, db] = segs[j + 1];
        b.quad(V(xa, yb, zf + da), V(xa, yt, zf + da), V(xb, yt, zf + db), V(xb, yb, zf + db));
      }
    }
    b.box(-hw, yt, zf, hw, H, zf + 0.05, 0.9, 'zY');
    b.box(-hw, 0, zf, hw, yb, zf + 0.05, 0.8, 'zY');
  }
  // door end: two leaves, four locking bars, the header and sill
  {
    const zd = hl - 0.02;
    b.quad(V(-hw + post, yb, zd), V(hw - post, yb, zd), V(hw - post, yt, zd), V(-hw + post, yt, zd), 0.97);
    b.box(-0.008, yb, zd, 0.008, yt, zd + 0.012, 0.45);
    for (const x of [-0.92, -0.38, 0.38, 0.92]) {
      b.box(x - 0.022, yb + 0.05, zd, x + 0.022, yt - 0.05, zd + 0.06, 0.62);
      b.box(x - 0.03, 1.0, zd + 0.04, x + 0.17 * Math.sign(x), 1.05, zd + 0.1, 0.5);
    }
    b.box(-hw, yt, zd - 0.05, hw, H, hl, 0.9, 'ZY');
    b.box(-hw, 0, zd - 0.05, hw, yb, hl, 0.8, 'ZY');
  }
  // corner posts and castings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx > 0 ? hw - post : -hw, z0p = sz > 0 ? hl - post : -hl;
    b.box(x0, 0, z0p, x0 + post, H, z0p + post, 0.88);
    for (const y of [0, H - 0.118]) b.box(sx > 0 ? hw - 0.178 : -hw - 0.004, y, sz > 0 ? hl - 0.162 : -hl - 0.004, sx > 0 ? hw + 0.004 : -hw + 0.178, y + 0.118, sz > 0 ? hl + 0.004 : -hl + 0.162, 0.35);
  }
  // roof and floor
  b.quad(V(-hw, H - 0.004, -hl), V(-hw, H - 0.004, hl), V(hw, H - 0.004, hl), V(hw, H - 0.004, -hl), 0.92);
  b.quad(V(-hw, 0.02, hl), V(-hw, 0.02, -hl), V(hw, 0.02, -hl), V(hw, 0.02, hl), 0.25);
  const g = b.geo();
  geoCache.set(key, g);
  return g;
}

export const BOX_COLORS = ['#7d2a22', '#a8452a', '#2c4c6e', '#1f3550', '#8b8f8a', '#5c6670', '#3d6b5c', '#9a6a2c', '#c9c4b8', '#6e3a52', '#2e2f33', '#b3381f', '#40576a', '#7a7d4a'];
const boxMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.18 });
export function containerMaterial() { return boxMat; }

// the same box as 12 triangles, for the thousands seen from a distance: faces shaded a little apart (roof, ends, the
// door end darker) so a stack still reads as boxes
export function containerGeoLow(L = L20, H = CH) {
  const key = 'low' + L + 'x' + H;
  if (geoCache.has(key)) return geoCache.get(key);
  const g = new THREE.BoxGeometry(CW, H, L).toNonIndexed(); g.translate(0, H / 2, 0);
  const shade = [1, 0.96, 0.9, 0.3, 0.8, 0.88], c = [];   // +x, -x, roof, floor, door end (+z), front (-z)
  for (let f = 0; f < 6; f++) for (let v = 0; v < 6; v++) c.push(shade[f], shade[f], shade[f]);
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  geoCache.set(key, g);
  return g;
}

// many containers: one instanced mesh per size; list rows are { p: Vector3 (floor center), yaw, L, H, color }.
// low: the 12-triangle box, without shadows (distant stacks)
export function containerField(list, { low = false, shadows = !low } = {}) {
  const groups = new Map();
  for (const it of list) { const k = (it.L || L20) + 'x' + (it.H || CH); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const out = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  for (const [k, items] of groups) {
    const [L, H] = k.split('x').map(Number);
    const im = new THREE.InstancedMesh(low ? containerGeoLow(L, H) : containerGeo(L, H), boxMat, items.length);
    items.forEach((it, i) => {
      q.setFromAxisAngle(up, it.yaw || 0);
      m4.compose(it.p, q, s1); im.setMatrixAt(i, m4);
      col.set(it.color || BOX_COLORS[i % BOX_COLORS.length]); im.setColorAt(i, col);
    });
    im.castShadow = shadows; im.receiveShadow = true;
    out.add(im);
  }
  return out;
}

// the hero: a 20-foot dry box with its BIC code painted on (doors at +z)
export function heroBox({ id = 'GLDU 260419 2', type = '22G1', color = '#d4d7d0' } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(containerGeo(L20, CH), new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.5, metalness: 0.2 }));
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const x = cv.getContext('2d');
  x.fillStyle = '#1b1f1c';
  x.font = '700 92px "JetBrains Mono", ui-monospace, monospace';
  x.fillText(id.slice(0, 4), 40, 120);
  x.fillText(id.slice(5, 11), 40, 225);
  x.strokeStyle = '#1b1f1c'; x.lineWidth = 7; x.strokeRect(360, 142, 70, 95);
  x.fillText(id.slice(12), 372, 225);
  x.font = '700 64px "JetBrains Mono", ui-monospace, monospace';
  x.fillText(type, 40, 320);
  x.font = '500 30px "JetBrains Mono", ui-monospace, monospace';
  x.fillText('MAX GROSS  30,480 KG', 40, 400); x.fillText('TARE        2,200 KG', 40, 440);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const decal = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), decal); door.position.set(0.55, 2.0, L20 / 2 + 0.07); g.add(door);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), decal);
    side.position.set(s * (CW / 2 + 0.01), 2.05, -s * 1.9); side.rotation.y = s * Math.PI / 2; g.add(side);
  }
  g.userData = { body, tex, door };
  return g;
}

// a square member between two points (bracing, stays, legs that lean)
export const strut = (a, b, w, m) => {
  const d = b.clone().sub(a), s = new THREE.Mesh(new THREE.BoxGeometry(w, w, d.length()), m);
  s.position.copy(a).add(b).multiplyScalar(0.5); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  s.castShadow = s.receiveShadow = true;
  return s;
};

// ---------------------------------------------------------------- paths
export class Path {
  constructor(points, { tension = 0.5, closed = false, divisions } = {}) {
    this.curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal', tension);
    let L = 0; for (let i = 1; i < points.length; i++) L += points[i].distanceTo(points[i - 1]);
    this.curve.arcLengthDivisions = divisions || Math.max(200, Math.ceil(L / 2));
    this.length = this.curve.getLength();
  }
  at(s, out = {}) {
    const u = THREE.MathUtils.clamp(s / this.length, 0, 1);
    out.p = this.curve.getPointAt(u, out.p || new THREE.Vector3());
    out.t = this.curve.getTangentAt(u, out.t || new THREE.Vector3());
    out.yaw = Math.atan2(out.t.x, out.t.z);
    return out;
  }
  // a frame along the path: p, forward t, side (to the right of travel), up
  frame(s) {
    const f = this.at(s); f.side = new THREE.Vector3(f.t.z, 0, -f.t.x).normalize().negate(); f.up = new THREE.Vector3(0, 1, 0); return f;
  }
}

// a flat ribbon along a path (roads, ballast tops, glow lines), uv.x across 0..1, uv.y in meters along
export function ribbon(path, width, { y = 0, step = 2, s0 = 0, s1 = path.length, profile = null } = {}) {
  const n = Math.max(2, Math.ceil((s1 - s0) / step) + 1), pos = [], uv = [], idx = [];
  const cols = profile ? profile.length : 2;
  for (let i = 0; i < n; i++) {
    const s = s0 + (s1 - s0) * i / (n - 1), f = path.frame(s);
    for (let j = 0; j < cols; j++) {
      const [u, h] = profile ? profile[j] : [j, 0];
      const off = (u - 0.5) * width;
      pos.push(f.p.x + f.side.x * off, f.p.y + y + h, f.p.z + f.side.z * off);
      uv.push(u, s);
    }
    if (i < n - 1) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); clean(g);
  return g;
}

// ---------------------------------------------------------------- track
// street track's rail tops stand 2.5 cm up, just proud of the pavement they're set in (an overlay() pad at 1.2 cm, site
// concrete at 1.6), and its band, grooves and rails take a polygon offset twice overlay()'s, so they draw over that pavement
const EMB_TOP = 0.025, over2 = (m) => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
const trackMats = new Map(), trackMat = (k, f) => (trackMats.has(k) ? trackMats.get(k) : (trackMats.set(k, f()), trackMats.get(k)));
export function makeTrack(path, { embedded = false, ballast = true, tieStep = 0.6, s0 = 0, s1 = path.length, railColor = '#5a504a', step = 1.5 } = {}) {
  const g = new THREE.Group();
  const base = embedded ? 0 : BALLAST_H + TIE_H;
  if (!embedded && ballast) {
    const prof = [[0, -0.05], [0.18, BALLAST_H * 0.9], [0.82, BALLAST_H * 0.9], [1, -0.05]];
    const bm = trackMat('ballast', () => groundMat('gravel', { s: 0.6 }));
    const b = new THREE.Mesh(ribbon(path, 5.2, { step: 3, s0, s1, profile: prof }), bm);
    b.receiveShadow = true; g.add(b);
  }
  // rails: a head-and-web section swept along
  const prof = [[-0.036, 0], [0.036, 0], [0.036, 0.03], [0.009, 0.05], [0.009, RAIL_H - 0.045], [0.034, RAIL_H - 0.04], [0.034, RAIL_H], [-0.034, RAIL_H], [-0.034, RAIL_H - 0.04], [-0.009, RAIL_H - 0.045], [-0.009, 0.05], [-0.036, 0.03]];
  for (const s of [-1, 1]) {
    const pts = [], n = Math.ceil((s1 - s0) / step) + 1;
    const pos = [], idx = [];
    for (let i = 0; i < n; i++) {
      const f = path.frame(s0 + (s1 - s0) * i / (n - 1));
      const cx = s * (GAUGE / 2 + 0.035);
      for (const [px, py] of prof) {
        const off = cx + px;
        pos.push(f.p.x + f.side.x * off, f.p.y + base + (embedded ? EMB_TOP - RAIL_H : 0) + py, f.p.z + f.side.z * off);
      }
      if (i < n - 1) { const m = prof.length; for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m; idx.push(a, c, b, b, c, d); } }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); clean(geo);
    const r = new THREE.Mesh(geo, embedded ? trackMat('rail-emb', () => over2(new THREE.MeshStandardMaterial({ color: '#9a9690', roughness: 0.3, metalness: 0.8 })))
      : trackMat('rail' + railColor, () => new THREE.MeshStandardMaterial({ color: railColor, roughness: 0.38, metalness: 0.75 })));
    r.castShadow = !embedded; r.receiveShadow = true; g.add(r);
    pts.length = 0;
  }
  if (embedded) {
    // the dark band of street track and its flangeway grooves, just above the pavement it's set in (an overlay() pad or
    // site concrete, 1-2 cm up), with a stronger polygon offset than theirs so it wins in the long shots
    const band = new THREE.Mesh(ribbon(path, 2.6, { y: EMB_TOP - 0.006, step: 3, s0, s1 }), trackMat('emb-band', () => over2(new THREE.MeshStandardMaterial({ color: '#2f2e2c', roughness: 0.85 }))));
    band.receiveShadow = true; g.add(band);
    // a groove 6 cm wide inside each rail head (a unit-width ribbon whose profile sets the strip's offset)
    for (const sd of [-1, 1]) { const c = 0.5 + sd * (GAUGE / 2 - 0.035); g.add(new THREE.Mesh(ribbon(path, 1, { y: EMB_TOP - 0.004, step: 3, s0, s1, profile: [[c - 0.03, 0], [c + 0.03, 0]] }), trackMat('emb-groove', () => over2(new THREE.MeshStandardMaterial({ color: '#121212', roughness: 0.95 }))))); }
  } else {
    const n = Math.floor((s1 - s0) / tieStep);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, TIE_H, 0.23), mat('#3b3029', 0.92), n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const f = path.at(s0 + i * tieStep);
      q.setFromAxisAngle(up, f.yaw); p.set(f.p.x, f.p.y + BALLAST_H + TIE_H / 2, f.p.z);
      m4.compose(p, q, sc); ties.setMatrixAt(i, m4);
    }
    ties.receiveShadow = true; ties.castShadow = false; g.add(ties);
  }
  g.userData.top = base + (embedded ? 0 : RAIL_H);
  return g;
}

// ---------------------------------------------------------------- rolling stock
function truckGeo(axles = 2, spacing = 1.8, r = 0.46) {
  const parts = [];
  const frame = new THREE.BoxGeometry(2.5, 0.45, spacing * (axles - 1) + 1.4); frame.translate(0, r + 0.15, 0); parts.push(frame);
  for (let i = 0; i < axles; i++) {
    const z = (i - (axles - 1) / 2) * spacing;
    for (const s of [-1, 1]) { const w = new THREE.CylinderGeometry(r, r, 0.14, 16); w.rotateZ(Math.PI / 2); w.translate(s * 0.75, r, z); parts.push(w); }
    const ax = new THREE.CylinderGeometry(0.08, 0.08, 1.6, 8); ax.rotateZ(Math.PI / 2); ax.translate(0, r, z); parts.push(ax);
  }
  return mergeGeometries(parts.map((p) => p.toNonIndexed()));
}

// a six-axle road locomotive in a plain charcoal scheme (no railroad's colors), 22.3 m over couplers
export function locomotive() {
  const g = new THREE.Group();
  const body = mat('#2b2e33', 0.48, 0.25), dark = mat('#141517', 0.7, 0.2), stripe = mat('#d9d4c4', 0.45, 0.1), glass = mat('#0c1418', 0.08, 0.9);
  const amber = mat('#d9a02a', 0.4, 0.2);
  const L = 22.3, add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(3.1, 0.42, L - 0.6), dark, 0, 1.52, 0);
  add(new THREE.BoxGeometry(3.12, 0.12, L - 0.7), stripe, 0, 1.78, 0);
  add(new THREE.BoxGeometry(2.7, 2.6, 14.6), body, 0, 3.05, -2.6);
  add(new THREE.BoxGeometry(3.0, 0.6, 4.2), body, 0, 4.35, -7.6);
  add(new THREE.BoxGeometry(3.1, 2.95, 3.6), body, 0, 3.22, 6.45);
  add(new THREE.BoxGeometry(3.0, 1.55, 2.0), body, 0, 2.55, 9.25);
  add(new THREE.BoxGeometry(2.7, 0.75, 0.04), glass, 0, 4.15, 8.27).rotation.x = -0.12;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.7, 1.4), glass, s * 1.56, 4.0, 6.8);
  add(new THREE.BoxGeometry(2.5, 1.0, 6.4), dark, 0, 1.05, 0);
  add(new THREE.BoxGeometry(3.12, 0.3, 0.06), amber, 0, 1.5, L / 2 - 0.28);
  const tg = truckGeo(3, 2.0, 0.53);
  for (const z of [-7.3, 7.3]) add(tg, dark, 0, 0, z);
  const head = add(new THREE.BoxGeometry(0.5, 0.22, 0.05), glow('#fff3d6', 6), 0, 4.75, 8.33);
  const ditch = [-1, 1].map((s) => add(new THREE.BoxGeometry(0.18, 0.18, 0.05), glow('#fff3d6', 8), s * 1.15, 1.95, 10.26));
  g.userData = { len: L, lamps: [head, ...ditch], trucks: [-7.3, 7.3] };
  return g;
}

// a single-unit double-stack well car: 40-foot well, low side sills, trucks at the ends
export function wellCar() {
  const g = new THREE.Group();
  const steel = mat('#5b4a3e', 0.7, 0.35), dk = mat('#2a2622', 0.8, 0.3);
  const L = 20.4, add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.28, 1.25, 13.4), steel, s * 1.36, 1.0, 0);
  for (const z of [-1, 1]) add(new THREE.BoxGeometry(3.0, 0.5, 3.4), steel, 0, 1.25, z * (L / 2 - 1.9));
  add(new THREE.BoxGeometry(2.5, 0.12, 13.2), dk, 0, 0.36, 0);
  const tg = truckGeo(2, 1.8, 0.42);
  for (const z of [-1, 1]) add(tg, dk, 0, 0, z * (L / 2 - 1.5));
  g.userData = { len: L, floor: 0.42, trucks: [-(L / 2 - 1.5), L / 2 - 1.5] };
  return g;
}

// ---------------------------------------------------------------- yard equipment and structures
// a rail-mounted gantry crane spanning x; runs along z. setPose({ z, trolley x, hoist y })
export function gantryCrane({ span = 34, height = 22, legs = 14, color = '#d4d2c8', trim = '#c9a227' } = {}) {
  const g = new THREE.Group(), m = mat(color, 0.55, 0.3), tm = mat(trim, 0.5, 0.3), dk = mat('#2a2c2e', 0.6, 0.5);
  const add = (geo, mm, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  for (const s of [-1, 1]) {
    for (const z of [-legs / 2, legs / 2]) add(new THREE.BoxGeometry(1.0, height, 1.0), m, s * span / 2, height / 2, z);
    add(new THREE.BoxGeometry(1.4, 1.1, legs + 3), tm, s * span / 2, 0.55, 0);
    add(new THREE.BoxGeometry(1.2, 1.4, legs + 1.2), m, s * span / 2, height * 0.55, 0);
    for (const z of [-legs / 2 - 1, legs / 2 + 1]) for (const dz of [-0.6, 0.6]) { const w = add(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), dk, s * span / 2, 0.42, z + dz); w.rotation.z = Math.PI / 2; }
  }
  for (const z of [-legs / 2, legs / 2]) add(new THREE.BoxGeometry(span + 12, 1.8, 1.3), m, 0, height + 0.9, z);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(1.4, 1.4, legs + 1.4), m, s * span / 2, height + 0.9, 0);
  const cab = add(new THREE.BoxGeometry(2.6, 2.4, 2.4), mat('#e8e6dc', 0.4, 0.2), span / 2 + 3.5, height - 1.2, -legs / 2 - 0.2);
  add(new THREE.BoxGeometry(2.62, 0.9, 0.05), mat('#0e1418', 0.1, 0.8), span / 2 + 3.5, height - 0.9, -legs / 2 - 1.42);
  void cab;
  const trolley = new THREE.Group(); g.add(trolley);
  add(new THREE.BoxGeometry(5.5, 2.2, legs + 2.4), tm, 0, height + 3.0, 0, trolley);
  const spreader = new THREE.Group(); trolley.add(spreader);
  add(new THREE.BoxGeometry(2.5, 0.35, 6.2), dk, 0, 0.2, 0, spreader);
  add(new THREE.BoxGeometry(1.2, 0.8, 1.8), tm, 0, 0.75, 0, spreader);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.25, 0.3), tm, sx * 1.1, -0.05, sz * 2.9, spreader);
  const cableMat = mat('#1a1a1a', 0.6, 0.4);
  const cables = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const c = add(new THREE.BoxGeometry(0.05, 1, 0.05), cableMat, sx * 0.9, 0, sz * 1.6, trolley); c.castShadow = false; cables.push(c); }
  // floodlights on the girders
  const lamps = [];
  for (const x of [-span / 4, span / 4]) for (const z of [-legs / 2, legs / 2]) lamps.push(add(new THREE.BoxGeometry(0.6, 0.3, 0.4), glow('#fff1d8', 0.2), x, height - 0.2, z));
  const api = {
    group: g, trolley, spreader, lamps, height, span,
    pose({ z = 0, x = 0, hoist = 8 } = {}) {
      g.position.z = z; trolley.position.x = x;
      spreader.position.y = hoist;
      const top = height + 1.9, len = Math.max(0.1, top - hoist - 1.1);
      for (const c of cables) { c.scale.y = len; c.position.y = hoist + 1.1 + len / 2; }
    },
    lampsOn(k) { for (const l of lamps) l.material = glow('#fff1d8', k); },
  };
  api.pose();
  return api;
}

// a light pole: tall pole, arm, lamp head; the lamp glows (and optionally lights)
export function lightPole({ h = 11, color = '#ffb35c', k = 6, arm = 1.8, twin = false } = {}) {
  const g = new THREE.Group(), pm = mat('#3a3d40', 0.6, 0.5);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, h, 8), pm); pole.position.y = h / 2; pole.castShadow = true; g.add(pole);
  const heads = [];
  for (const s of twin ? [-1, 1] : [1]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, arm), pm); a.position.set(0, h - 0.1, s * arm / 2); g.add(a);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.8), pm); hd.position.set(0, h - 0.18, s * arm); g.add(hd);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.66), glow(color, k)); lens.position.set(0, h - 0.27, s * arm); g.add(lens);
    heads.push(new THREE.Vector3(0, h - 0.4, s * arm));
  }
  g.userData.heads = heads;
  return g;
}

// a high-mast light: a tapered pole, a head frame and eight floodlights (one lamp material, userData.lamp, to dim)
export function lightTower({ h = 32, color = '#fff0d8' } = {}) {
  const g = new THREE.Group(), pm = mat('#6a6d70', 0.6, 0.5), lamp = new THREE.MeshBasicMaterial({ color, toneMapped: false }), b = new Build(), lb = new Build();
  lamp.userData.base = new THREE.Color(color);
  b.cyl(pm, 0.55, h, 0, h / 2, 0, 'y', 8, 0.3); b.box(pm, 4.2, 1.4, 0.3, 0, h + 0.4, 0); b.box(pm, 1.2, 0.5, 1.2, 0, h - 0.6, 0);
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [0, 0.7]) lb.box(lamp, 0.75, 0.5, 0.2, x, h + 0.05 + y, 0.2, 0, 0.35, 0);
  b.mesh(g); lb.mesh(g, { cast: false });
  g.userData.lamp = lamp;
  return g;
}

// a radiation portal monitor: a pillar each side of a lane (every box leaving passes between them); lane along z, width w
export function rpm({ w = 5.2 } = {}) {
  const g = new THREE.Group(), b = new Build(), body = mat('#c8cbc6', 0.55, 0.15), dark = mat('#3a3f44', 0.6, 0.3), base = mat('#d6b02a', 0.6, 0.2);
  const amber = new THREE.MeshBasicMaterial({ color: '#ffb02a', toneMapped: false });
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.3);
    b.span(body, x - 0.3, 0.15, -0.8, x + 0.3, 4.4, 0.8);
    b.span(dark, x - s * 0.31, 0.9, -0.62, x - s * 0.29, 3.9, 0.62);
    b.span(body, x - 0.34, 4.4, -0.84, x + 0.34, 4.6, 0.84);
    b.span(base, x - 0.4, 0, -0.9, x + 0.4, 0.15, 0.9);
    b.cyl(base, 0.12, 1.1, x, 0.55, -1.4, 'y', 10);
  }
  b.mesh(g);
  const lb = new Build(); for (const s of [-1, 1]) lb.box(amber, 0.16, 0.12, 0.16, s * (w / 2 + 0.3), 4.7, 0); lb.mesh(g, { cast: false });
  g.userData.lamp = amber;
  return g;
}
// an OCR portal over a lane: posts, a crossbeam with cameras looking both ways, light bars; lane along z, width w
export function ocrPortal({ w = 5.6, h = 6.4 } = {}) {
  const g = new THREE.Group(), b = new Build(), steel = mat('#9aa0a4', 0.45, 0.6), dark = mat('#24282c', 0.6, 0.3);
  const light = new THREE.MeshBasicMaterial({ color: '#eef4ff', toneMapped: false });
  for (const s of [-1, 1]) { b.span(steel, s * w / 2 - 0.2, 0, -0.2, s * w / 2 + 0.2, h, 0.2); b.span(dark, s * w / 2 - 0.3, 0, -0.3, s * w / 2 + 0.3, 0.12, 0.3); }
  b.span(steel, -w / 2 - 0.3, h, -0.3, w / 2 + 0.3, h + 0.6, 0.3);
  for (const x of [-w / 3, 0, w / 3]) for (const s of [-1, 1]) b.span(dark, x - 0.16, h - 0.35, s * 0.3, x + 0.16, h - 0.05, s * 0.75);
  for (const s of [-1, 1]) b.span(dark, s * (w / 2 - 0.25) - 0.12, 1.2, -0.4, s * (w / 2 - 0.25) + 0.12, 3.6, -0.2);
  b.mesh(g);
  const lb = new Build(); lb.span(light, -w / 2, h - 0.08, -0.32, w / 2, h - 0.02, 0.32); lb.mesh(g, { cast: false });
  g.userData.lamp = light;
  return g;
}

// tilt-up concrete warehouse with a dock face along +z
export function warehouse({ w = 120, d = 60, h = 12, doors = 12, lit = [], seed = 1, label = null } = {}) {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 0.9 });
  wall.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vW2;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vW2 = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vW2;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float p = abs(fract((vW2.x + vW2.z) / 7.5) - 0.5); diffuseColor.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.004, p));
        diffuseColor.rgb *= 0.9 + 0.1 * smoothstep(0.0, 3.0, vW2.y); diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(${(h - 1.2).toFixed(2)}, ${h.toFixed(2)}, vW2.y); }`);
  };
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); box.position.set(0, h / 2, -d / 2); box.castShadow = box.receiveShadow = true; g.add(box);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6), mat('#5a5852', 0.9)); roof.position.set(0, h + 0.3, -d / 2); g.add(roof);
  const doorMat = mat('#9aa0a2', 0.6, 0.3), recess = mat('#0b0c0d', 0.9), bump = mat('#111', 0.9);
  const spacing = (w - 16) / Math.max(1, doors - 1), out = [];
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + 8 + i * spacing, isLit = lit.includes(i);
    const r = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 0.2), isLit ? glow('#ffcf96', 1.3) : recess); r.position.set(x, 1.25 + 1.7, 0.02); g.add(r);
    if (!isLit) { const dm = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.2, 0.06), doorMat); dm.position.set(x, 2.95, 0.14); g.add(dm); }
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.25), bump); b.position.set(x + s * 1.3, 1.0, 0.2); g.add(b); }
    const dl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.3), glow('#ffd9a8', isLit ? 5 : 1.2)); dl.position.set(x, 5.2, 0.3); g.add(dl);
    out.push(new THREE.Vector3(x, 0, 0));
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(w - 4, 0.25, 3.2), mat('#4b4d4f', 0.7, 0.4)); canopy.position.set(0, 6.0, 1.6); canopy.castShadow = true; g.add(canopy);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, 1.4), mat('#6c6a64', 0.9)); apron.position.set(0, 0.6, 0.7); apron.receiveShadow = true; g.add(apron);
  if (label) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const x = cv.getContext('2d');
    x.fillStyle = '#e9e6dc'; x.font = '600 96px "Sora", system-ui, sans-serif'; x.textBaseline = 'middle'; x.fillText(label, 10, 84);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const sgn = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.25 }));
    sgn.position.set(-w / 2 + 12, h - 2.2, 0.06); g.add(sgn);
  }
  g.userData.doors = out;
  return g;
}

// low-poly trees, instanced: conifers and broadleaf
export function trees(points, { kind = 'mixed', seed = 7, scale = 1 } = {}) {
  const rnd = mulberry(seed);
  const con = mergeGeometries([new THREE.ConeGeometry(2.2, 7, 7).translate(0, 6.5, 0).toNonIndexed(), new THREE.ConeGeometry(1.6, 5, 7).translate(0, 9.5, 0).toNonIndexed(), new THREE.CylinderGeometry(0.25, 0.3, 3.2, 6).translate(0, 1.6, 0).toNonIndexed()]);
  const brd = mergeGeometries([new THREE.IcosahedronGeometry(3.0, 0).translate(0, 6.2, 0).toNonIndexed(), new THREE.IcosahedronGeometry(2.2, 0).translate(1.2, 7.6, 0.6).toNonIndexed(), new THREE.CylinderGeometry(0.28, 0.36, 4, 6).translate(0, 2, 0).toNonIndexed()]);
  const out = new THREE.Group(), tm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
  const groups = { con: [], brd: [] };
  for (const p of points) groups[kind === 'mixed' ? (rnd() < 0.55 ? 'con' : 'brd') : kind].push(p);
  const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [k, pts] of Object.entries(groups)) {
    if (!pts.length) continue;
    const im = new THREE.InstancedMesh(k === 'con' ? con : brd, tm, pts.length);
    pts.forEach((p, i) => {
      const s = scale * (0.7 + rnd() * 0.7);
      q.setFromAxisAngle(up, rnd() * 6.28); m4.compose(p, q, new THREE.Vector3(s, s * (0.85 + rnd() * 0.4), s)); im.setMatrixAt(i, m4);
      col.setHSL(k === 'con' ? 0.28 + rnd() * 0.06 : 0.2 + rnd() * 0.1, 0.35 + rnd() * 0.2, 0.16 + rnd() * 0.1); im.setColorAt(i, col);
    });
    im.castShadow = true; im.receiveShadow = true; out.add(im);
  }
  return out;
}

// city blocks: instanced boxes whose facades carry windows, some lit (by a per-building seed in the shader)
export function cityBlocks(list, { lit = 0.35, warm = '#ffcf8a' } = {}) {
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = { value: lit }; sh.uniforms.uWarm = { value: new THREE.Color(warm) }; sh.uniforms.uTime = { value: 0 };
    m.userData.sh = sh;
    sh.vertexShader = 'varying vec3 vW3; varying vec3 vN3; varying vec3 vSeed;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vW3 = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vN3 = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal); vSeed = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;`);
    sh.fragmentShader = 'varying vec3 vW3; varying vec3 vN3; varying vec3 vSeed; uniform float uLit; uniform vec3 uWarm; uniform float uTime;\n' + NOISE + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { if (abs(vN3.y) < 0.5) {
          float along = abs(vN3.x) > 0.5 ? vW3.z : vW3.x;
          vec2 cell = vec2(along / 3.1, (vW3.y - 0.6) / 3.6);
          vec2 f = fract(cell); vec2 id = floor(cell);
          float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.8) * step(0.0, id.y);
          float aa = clamp(1.6 - max(fwidth(cell.x), fwidth(cell.y)) * 2.2, 0.0, 1.0);
          float r = k_hash12(id + vSeed.xz * 0.37 + floor(vSeed.y));
          float on = step(1.0 - uLit, r) * win;
          float flick = 0.75 + 0.25 * k_hash12(id * 1.7 + vSeed.xz);
          vec3 wc = mix(uWarm, vec3(0.75, 0.85, 1.0), step(0.82, k_hash12(id.yx + vSeed.zx)));
          totalEmissiveRadiance += wc * mix(uLit * 0.22, on * flick, aa) * 1.25;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.07), mix(0.3, win * 0.85, aa));
        } }`);
  };
  const im = new THREE.InstancedMesh(geo, m, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  list.forEach((b, i) => { m4.compose(b.p, q, new THREE.Vector3(b.w, b.h, b.d)); im.setMatrixAt(i, m4); col.set(b.color || '#55585c'); im.setColorAt(i, col); });
  im.castShadow = true; im.receiveShadow = true;
  return im;
}

export function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// a soft round glow sprite for lamps seen at a distance (bloom does the rest)
let glowTex = null;
export function glowSprite(color, size = 2, k = 1) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(color).multiplyScalar(k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}
