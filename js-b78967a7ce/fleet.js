// The vehicles and people: the yard tractor (UTR) and its bomb cart, the dray's day cab and 20' chassis, a harbor tug,
// Glīd's Stōrm and Rāden on a shared road-rail base, terminal workers, and pallets. Each is a posable template built from
// merged primitives: root (place it with move.js), axles [rear z, front z], roll(dist), and where it applies fifth
// (the fifth wheel), kingpin (a trailer's, local z), slot (a box's or load's floor center), gear(t) (rail gear, 0
// stowed .. 1 on the rail) and lamps(k). Local frame: +z forward, y up, ground at y = 0. Generic liveries; Glīd's own.
import * as THREE from 'three';
import * as K from './kit.js';
import { badgeTex, markTex, wordmarkTex, decal, sides } from './brand.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TIRE = K.mat('#151515', 0.9, 0), STEEL = K.mat('#3a3d40', 0.5, 0.6), DARK = K.mat('#222426', 0.75, 0.35), CHROME = K.mat('#b9bcbd', 0.25, 0.9);
const GLASS = K.mat('#121b21', 0.08, 0.85);
const lampMat = (c) => { const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false }); m.userData.base = new THREE.Color(c); return m; };
// a paint a fleet recolors per copy (K.Fleet tint): its own material, marked before the build so it's never merged
const paint = (c, r, m, tint) => { if (!tint) return K.mat(c, r, m); const x = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); x.userData.tint = tint; return x; };
const scaleLamps = (mats, k) => { for (const m of mats) m.color.copy(m.userData.base).multiplyScalar(k); };

// ---------------------------------------------------------------- wheels
// a tire (lathe profile, its axis along x) with optional tread lugs, and a rim; cached by size
const geoCache = new Map();
// low detail, for the many background copies (fleets): coarser tires without tread, plain rims
let LOW = false;
export function lowDetail(f) { LOW = true; try { return f(); } finally { LOW = false; } }
function tireGeo(r, w, { lugs = 0, seg = 28, ri = r * 0.62 } = {}) {
  if (LOW) { lugs = 0; seg = 12; }
  const key = `t${r}|${w}|${lugs}|${seg}|${ri}`; if (geoCache.has(key)) return geoCache.get(key);
  const c = Math.min(w * 0.22, r * 0.12), pts = [V(ri, -w / 2, 0), V(r - c, -w / 2, 0), V(r, -w / 2 + c, 0), V(r, w / 2 - c, 0), V(r - c, w / 2, 0), V(ri, w / 2, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  const parts = [new THREE.LatheGeometry(pts, seg).toNonIndexed()];
  // tread: low blocks set into the crown in a staggered chevron, not cogs standing proud of it
  for (let i = 0; i < lugs; i++) { const a = (i / lugs) * Math.PI * 2, g = new THREE.BoxGeometry(r * 0.16, w * 0.46, r * 0.05).toNonIndexed(); g.rotateZ((i % 2 ? 1 : -1) * 0.35); g.translate(0, (i % 2 ? 1 : -1) * w * 0.2, r - r * 0.005); g.rotateY(a); parts.push(g); }
  for (const p of parts) p.deleteAttribute('uv');
  const g = K.mergeGeos(parts); g.rotateZ(Math.PI / 2);
  geoCache.set(key, g); return g;
}
// a rim: a steel disc with its hub and studs, or (spokes > 0) an outer ring, hub and spokes, open between them
function rimGeo(r, w, { spokes = 0, holes = 8 } = {}) {
  if (LOW) holes = 0;
  const seg = LOW ? 10 : 24, key = `r${r}|${w}|${spokes}|${holes}|${seg}`; if (geoCache.has(key)) return geoCache.get(key);
  const parts = [new THREE.CylinderGeometry(r * 0.32, r * 0.32, w + 0.05, 12).toNonIndexed()];
  if (spokes) {
    parts.push(new THREE.CylinderGeometry(r, r, w, seg, 1, true).toNonIndexed(), new THREE.CylinderGeometry(r * 0.8, r * 0.8, w, seg, 1, true).toNonIndexed());
    for (const s of [-1, 1]) { const g = new THREE.RingGeometry(r * 0.8, r, seg).toNonIndexed(); g.rotateX(-s * Math.PI / 2); g.translate(0, s * w / 2, 0); parts.push(g); }
    for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2, g = new THREE.BoxGeometry(r * 0.2, w * 0.7, r * 0.56).toNonIndexed(); g.translate(0, w * 0.12, r * 0.54); g.rotateY(a); parts.push(g); }
  } else parts.push(new THREE.CylinderGeometry(r, r, w, seg).toNonIndexed());
  for (let i = 0; i < holes; i++) { const a = (i / holes) * Math.PI * 2, g = new THREE.CylinderGeometry(r * 0.05, r * 0.05, w + 0.07, 6).toNonIndexed(); g.translate(Math.cos(a) * r * 0.22, 0, Math.sin(a) * r * 0.22); parts.push(g); }
  for (const p of parts) p.deleteAttribute('uv');
  const g = K.mergeGeos(parts); g.rotateZ(Math.PI / 2);
  geoCache.set(key, g); return g;
}
// Rāden's wheel, after Glīd's photos and the EZRA-1SIX CAD: an all-terrain tire (staggered blocks across the crown, shoulder
// blocks wrapping over its edges, biters on the upper sidewall) on a 20" wheel: a gunmetal face with a wavy rib round ten
// windows, ten dimples between them, six lugs and a black cap, inside a black beadlock-style ring of bolts. Built once per
// size with its face to +x, as [geometry, material] pairs (two meshes: rubber, and the wheel's metal)
const AT_FACE = K.mat('#7f8386', 0.42, 0.65), AT_BLACK = K.mat('#161719', 0.42, 0.65);
function beadlockWheel(r, w) {
  const key = `bw${r}|${w}|${LOW}`; if (geoCache.has(key)) return geoCache.get(key);
  const b = new K.Build(), hw = w / 2, seg = LOW ? 14 : 40, rg = r - 0.014, xf = hw - 0.018, TAU = Math.PI * 2;
  const at = (rr, a) => [rr * Math.cos(a), rr * Math.sin(a)];   // a point on the face at radius rr, angle a: [y, z]
  // the tire, lathed bead to bead: a bulged sidewall, a rounded shoulder, the crown at the tread's groove floor
  const prof = [[0.585 * r, 0.847], [0.645 * r, 0.936], [0.76 * r, 1], [0.87 * r, 0.983], [0.932 * r, 0.908], [0.962 * r, 0.8], [rg, 0.66]];
  const pts = [...prof.map(([p, a]) => new THREE.Vector2(p, -a * hw)), ...[...prof].reverse().map(([p, a]) => new THREE.Vector2(p, a * hw))];
  b.put(new THREE.LatheGeometry(pts, seg), TIRE, 0, 0, 0, 0, 0, -Math.PI / 2);
  // the rim's barrel behind the face (closes the tire from inboard), the face, and the ring standing proud of it
  b.cyl(AT_BLACK, 0.585 * r, w - 0.06, -0.01, 0, 0, 'x', seg);
  b.cyl(AT_FACE, 0.5 * r, 0.012, xf - 0.006, 0, 0, 'x', seg);
  b.put(new THREE.RingGeometry(0.487 * r, 0.605 * r, seg), AT_BLACK, xf + 0.006, 0, 0, 0, Math.PI / 2, 0);
  b.put(new THREE.CylinderGeometry(0.605 * r, 0.605 * r, 0.016, seg, 1, true), AT_BLACK, xf - 0.002, 0, 0, 0, 0, -Math.PI / 2);
  b.cyl(AT_BLACK, 0.1 * r, 0.022, xf + 0.009, 0, 0, 'x', 18);
  if (!LOW) {
    // tread: two staggered crown blocks a pitch, twisted against each other; shoulder blocks, alternately long and short
    const N = 30, pitch = TAU / N, blk = (ax, r0, r1, a, al, tl, tw = 0) => b.put(new THREE.BoxGeometry(al, r1 - r0, tl), TIRE, ax, ...at((r0 + r1) / 2, a), a, tw, 0);
    for (let i = 0; i < N; i++) {
      const t = i * pitch;
      for (const s of [-1, 1]) blk(s * 0.33 * hw, rg - 0.004, r, t + (s > 0 ? pitch / 2 : 0), 0.58 * hw, 0.62 * pitch * r, s * 0.3);
      for (const s of [-1, 1]) blk(s * 0.84 * hw, 0.935 * r, r - 0.007, t + (s > 0 ? 0 : pitch / 2), (i % 2 ? 0.27 : 0.2) * hw, 0.68 * pitch * r);
      if (i % 2 === 0) for (const s of [-1, 1]) blk(s * (0.983 * hw + 0.004), 0.86 * r, 0.92 * r, t + pitch / 4, 0.01, 0.5 * pitch * r);
    }
    // the ring's bolts, each between two square bosses
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, [y, z] = at(0.548 * r, a); if (i % 2) b.cyl(AT_BLACK, 0.0085, 0.008, xf + 0.009, y, z, 'x', 6); else b.put(new THREE.BoxGeometry(0.006, 0.018, 0.016), AT_BLACK, xf + 0.008, y, z, a, 0, 0); }
    // the face: a wavy rib bulging round each window, a dimple outside each of its valleys, six lugs, the cap's mark ring
    const rib = []; for (let i = 0; i < 100; i++) { const a = (i / 100) * TAU; rib.push(new THREE.Vector3(xf + 0.002, ...at(r * (0.345 + 0.044 * Math.cos(10 * a)), a))); }
    b.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rib, true), 120, 0.0055, 5, true), AT_FACE);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      b.put(new THREE.BoxGeometry(0.004, 0.018, 0.036), AT_BLACK, xf + 0.001, ...at(0.315 * r, a), a, 0, 0);
      b.cyl(AT_BLACK, 0.0095, 0.004, xf + 0.0005, ...at(0.4 * r, a + TAU / 20), 'x', 8);
    }
    for (let k = 0; k < 6; k++) b.cyl(AT_BLACK, 0.011, 0.02, xf + 0.008, ...at(0.156 * r, (k / 6) * TAU), 'x', 6);
    b.put(new THREE.RingGeometry(0.055 * r, 0.072 * r, 18), AT_FACE, xf + 0.0205, 0, 0, 0, Math.PI / 2, 0);
  }
  const g = b.mesh(new THREE.Group()), parts = g.children.map((o) => [o.geometry, o.material]);
  geoCache.set(key, parts); return parts;
}
// Stōrm's wheel, after Glīd's photos: a military-pattern tire (two staggered blocks a side each pitch, the shoulder blocks
// stepping down the sidewall over a band of fine ribs, a rib ring above the bead) on a dished black steel wheel: a rolled
// lip, ten holes in raised collars, ten lug nuts round the hub's bright ring of small bolts, and a capped hub.
// Built once per size with its face to +x, as [geometry, material] pairs (two meshes: rubber, and the wheel's metal)
const MIL_ZINC = K.mat('#8a8d90', 0.42, 0.65), MIL_NUT = K.mat('#55585b', 0.42, 0.65), MIL_FACE = K.mat('#2a2c2e', 0.42, 0.65), MIL_HOLE = K.mat('#070707', 0.9, 0);
function militaryWheel(r, w) {
  const key = `mw${r}|${w}|${LOW}`; if (geoCache.has(key)) return geoCache.get(key);
  const b = new K.Build(), hw = w / 2, seg = LOW ? 14 : 44, rg = r - 0.026, TAU = Math.PI * 2, V2 = (x, y) => new THREE.Vector2(x, y);
  const at = (rr, a) => [rr * Math.cos(a), rr * Math.sin(a)];   // a point on the face at radius rr, angle a: [y, z]
  const flat = (geo, m, x, rr = 0, a = 0) => b.put(geo, m, x, ...at(rr, a), 0, Math.PI / 2, 0);   // a flat part, facing +x
  const xl = 0.78 * hw, xd = xl - 0.05;   // the rim's lip, and the dished face 5 cm inboard of it
  // the tire, lathed bead to bead: tall straight sidewalls, square shoulders, the crown at the tread's groove floor
  const prof = [[0.555 * r, 0.76], [0.6 * r, 0.84], [0.65 * r, 0.92], [0.7 * r, 0.97], [0.77 * r, 1], [0.85 * r, 1], [0.905 * r, 0.985], [0.94 * r, 0.94], [rg, 0.84]];
  const pts = [...prof.map(([p, a]) => V2(p, -a * hw)), ...[...prof].reverse().map(([p, a]) => V2(p, a * hw))];
  b.put(new THREE.LatheGeometry(pts, seg), TIRE, 0, 0, 0, 0, 0, -Math.PI / 2);
  // the wheel: a barrel closing the tire from inboard, its outer end the face; the dish's wall, lathed from the lip
  // inward so it faces the axis; the flanges, the inboard one closing the gap to the bead; the hub's cap
  b.cyl(AT_BLACK, 0.53 * r, xd + 0.76 * hw, (xd - 0.76 * hw) / 2, 0, 0, 'x', seg);
  b.put(new THREE.LatheGeometry([V2(0.53 * r, xl - 0.006), V2(0.53 * r, xd)], seg), AT_BLACK, 0, 0, 0, 0, 0, -Math.PI / 2);
  flat(new THREE.RingGeometry(0.528 * r, 0.56 * r, seg), AT_BLACK, xl - 0.006);
  b.put(new THREE.RingGeometry(0.528 * r, 0.585 * r, seg), AT_BLACK, -0.76 * hw - 0.002, 0, 0, 0, -Math.PI / 2, 0);
  b.cyl(AT_BLACK, 0.085 * r, 0.05, xd + 0.025, 0, 0, 'x', LOW ? 10 : 24);
  if (LOW) flat(new THREE.RingGeometry(0.54 * r, 0.585 * r, seg), AT_BLACK, xl);
  else {
    // the rolled lip; the face, a shade lighter than the barrel; the holes, each a dark bore in a raised collar; the lug
    // nuts between them, each a washer, a hex and the stud's end; the hub's ring with its bolts round a dark bore; a
    // bright lip on the cap
    b.put(new THREE.TorusGeometry(0.565 * r, 0.012, 6, 64), AT_BLACK, xl, 0, 0, 0, Math.PI / 2, 0);
    flat(new THREE.CircleGeometry(0.528 * r, seg), MIL_FACE, xd + 0.0004);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU, [y, z] = at(0.35 * r, a), [ny, nz] = at(0.215 * r, a + TAU / 20);
      b.cyl(AT_BLACK, 0.052 * r, 0.009, xd + 0.0045, y, z, 'x', 14, 0.037 * r);
      flat(new THREE.CircleGeometry(0.035 * r, 14), MIL_HOLE, xd + 0.0096, 0.35 * r, a);
      b.cyl(MIL_NUT, 0.017, 0.005, xd + 0.0025, ny, nz, 'x', 10);
      b.cyl(MIL_NUT, 0.0125, 0.022, xd + 0.016, ny, nz, 'x', 6);
      b.cyl(MIL_NUT, 0.006, 0.012, xd + 0.032, ny, nz, 'x', 6);
    }
    b.cyl(MIL_ZINC, 0.185 * r, 0.02, xd + 0.01, 0, 0, 'x', 32);
    flat(new THREE.CircleGeometry(0.163 * r, 24), MIL_HOLE, xd + 0.0206);
    for (let k = 0; k < 20; k++) b.cyl(MIL_ZINC, 0.0036, 0.006, xd + 0.022, ...at(0.174 * r, (k / 20) * TAU), 'x', 6);
    b.put(new THREE.TorusGeometry(0.072 * r, 0.0045, 4, 24), MIL_ZINC, xd + 0.05, 0, 0, 0, Math.PI / 2, 0);
    // tread: each pitch, an outer and an inner block a side, the sides half a pitch apart so the inner blocks interleave
    // in a zigzag down the middle; a shoulder block a side stepping down the sidewall, alternately deep and shallow
    const N = 24, pitch = TAU / N, blk = (ax, r0, r1, a, al, tl, tw = 0) => b.put(new THREE.BoxGeometry(al, r1 - r0, tl), TIRE, ax, ...at((r0 + r1) / 2, a), a, tw, 0);
    for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
      const t = i * pitch + (s < 0 ? pitch / 2 : 0), tw = s * 0.07;
      blk(s * 0.695 * hw, rg - 0.004, r, t, 0.47 * hw, 0.6 * pitch * r, tw);
      blk(s * 0.17 * hw, rg - 0.004, r - 0.002, t + s * 0.08 * pitch, 0.44 * hw, 0.52 * pitch * r, tw);
      blk(s * (0.95 * hw + 0.0045), (i % 2 ? 0.88 : 0.905) * r, 0.958 * r, t - 0.006, 0.1 * hw + 0.009, 0.56 * pitch * r);
    }
    // the outboard sidewall: the band of fine ribs under the shoulder blocks, and the rib ring above the bead
    for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU; b.put(new THREE.BoxGeometry(0.005, 0.045 * r, 0.007), TIRE, hw + 0.0015, ...at(0.855 * r, a), a, 0, 0); }
    b.put(new THREE.TorusGeometry(0.65 * r, 0.0055, 4, 72), TIRE, 0.92 * hw + 0.002, 0, 0, 0, Math.PI / 2, 0);
  }
  const g = b.mesh(new THREE.Group()), parts = g.children.map((o) => [o.geometry, o.material]);
  geoCache.set(key, parts); return parts;
}
// a wheel on a pivot that rolls about x; returns the pivot (spin radius in userData). face: a builder of shared
// [geometry, material] parts with the wheel's face to +x (turned to face out on the left)
function wheel(parent, x, y, z, r, w, { tire = TIRE, rim = STEEL, lugs = 0, spokes = 0, rimR = r * 0.58, face = null } = {}) {
  const p = new THREE.Group(); p.position.set(x, y, z); p.userData.r = r; parent.add(p);
  if (face) {
    const h = new THREE.Group(); h.rotation.y = x < 0 ? Math.PI : 0; p.add(h);
    for (const [g, m] of face(r, w)) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; h.add(o); }
    return p;
  }
  const t = new THREE.Mesh(tireGeo(r, w, { lugs, ri: rimR }), tire); t.castShadow = t.receiveShadow = true; p.add(t);
  const m = new THREE.Mesh(rimGeo(rimR, w * 0.9, { spokes }), rim); m.castShadow = true; m.position.x = Math.sign(x) * 0.01; p.add(m);
  if (spokes) { const d = new THREE.Mesh(discGeo(rimR * 0.8, w * 0.3), DARK); d.position.x = -Math.sign(x) * w * 0.1; p.add(d); }
  return p;
}
function discGeo(r, w) { const key = `d${r}|${w}`; if (!geoCache.has(key)) geoCache.set(key, new THREE.CylinderGeometry(r, r, w, 20).rotateZ(Math.PI / 2)); return geoCache.get(key); }
const roller = (wheels) => (d) => { for (const w of wheels) w.rotation.x = d / w.userData.r; };

// ---------------------------------------------------------------- yard tractor (UTR) and bomb cart
// a terminal tractor: one-seat cab on the left, engine beside it, fifth wheel on a lifting boom; origin under the rear axle
export function utr({ color = '#cf9a2b', tint = null } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const C = paint(color, 0.55, 0.25, tint), b = new K.Build();
  const amber = lampMat('#ffaa2a'), head = lampMat('#fff4dc'), tail = lampMat('#ff2a1a');
  b.span(DARK, -0.5, 0.62, -1.3, 0.5, 1.0, 4.2);
  b.span(C, -0.12, 1.15, 1.25, 1.27, 3.25, 3.1);
  b.span(GLASS, -0.14, 2.05, 1.35, 1.29, 3.1, 3.0); b.span(GLASS, 0.05, 2.05, 1.23, 1.1, 3.1, 3.12);
  b.span(C, -0.2, 3.25, 1.15, 1.35, 3.35, 3.2);
  b.span(C, -1.27, 0.95, 1.4, -0.25, 2.15, 4.15);
  b.span(DARK, -1.2, 1.1, 4.15, -0.3, 2.0, 4.22);
  b.span(C, -1.27, 0.45, 4.1, 1.27, 0.95, 4.35);
  for (const s of [-1, 1]) b.span(C, s * 0.75, 1.1, 2.25, s * 1.3, 1.22, 3.55);
  b.span(C, -1.25, 1.0, -1.3, 1.25, 1.12, 0.9);
  b.span(STEEL, -0.62, 1.12, -0.6, 0.62, 1.32, 0.75); b.span(DARK, -0.12, 1.32, -0.2, 0.12, 1.36, 0.6);
  b.cyl(CHROME, 0.07, 2.4, 1.0, 2.4, 1.05, 'y', 8);
  for (const s of [-1, 1]) b.span(DARK, s * 0.9 - 0.04, 1.3, 1.2, s * 0.9 + 0.04, 2.4, 1.27);
  b.mesh(body);
  const lb = new K.Build();
  lb.box(amber, 0.22, 0.16, 0.22, 0.55, 3.45, 2.2);
  for (const x of [-1.05, 1.05]) lb.box(head, 0.22, 0.14, 0.05, x, 0.8, 4.37);
  for (const x of [-1.1, 1.1]) lb.box(tail, 0.14, 0.1, 0.05, x, 1.05, -1.32);
  lb.mesh(body, { cast: false });
  const wheels = [];
  for (const s of [-1, 1]) { wheels.push(wheel(body, s * 1.0, 0.55, 2.9, 0.55, 0.32)); for (const d of [0.64, 0.98]) wheels.push(wheel(body, s * d, 0.55, 0, 0.55, 0.3)); }
  const fifth = new THREE.Object3D(); fifth.position.set(0, 1.36, 0.15); body.add(fifth);
  const mats = [amber, head, tail];
  return { root, body, axles: [0, 2.9], fifth, paint: C, roll: roller(wheels), lamps: (k) => scaleLamps(mats, k) };
}
// a 40' bomb cart: guides at the corners for a 40' box and at mid-length for a 20'; origin under the axle, kingpin forward
export function bombCart() {
  const root = new THREE.Group(), b = new K.Build(), Y = K.mat('#c9a227', 0.55, 0.3);
  const tail = lampMat('#ff2a1a');
  b.span(STEEL, -0.55, 0.85, -1.6, 0.55, 1.24, 9.5);
  b.span(STEEL, -0.45, 1.2, 9.4, 0.45, 1.42, 11.0);
  for (let z = -1.4; z < 10.6; z += 1.5) b.span(STEEL, -1.22, 1.18, z - 0.08, 1.22, 1.32, z + 0.08);
  for (const s of [-1, 1]) b.span(STEEL, s * 1.22 - 0.1, 1.06, -1.6, s * 1.22 + 0.1, 1.34, 10.65);
  // guides ("horns"): angled plates that funnel a box onto the deck
  const guide = (x, z, dz) => { b.span(Y, x - 0.05, 1.34, z - 0.25, x + 0.05, 2.0, z + 0.25); b.strut(Y, V(x, 1.34, z + dz * 0.3), V(x * 1.06, 2.05, z + dz * 0.32), 0.08, 0.4); };
  for (const s of [-1, 1]) { guide(s * 1.32, -1.55, -1); guide(s * 1.32, 10.6, 1); guide(s * 1.32, 4.55 - 3.12, -1); guide(s * 1.32, 4.55 + 3.12, 1); }
  b.span(DARK, -0.7, 0.45, -0.5, 0.7, 0.85, 0.5);
  b.mesh(root);
  const lb = new K.Build(); for (const x of [-1.05, 1.05]) lb.box(tail, 0.16, 0.1, 0.05, x, 1.1, -1.63); lb.mesh(root, { cast: false });
  const wheels = []; for (const s of [-1, 1]) for (const d of [0.62, 0.95]) wheels.push(wheel(root, s * d, 0.45, 0, 0.45, 0.28, { rim: DARK, rimR: 0.24 }));
  const slot = new THREE.Object3D(); slot.position.set(0, 1.34, 4.55); root.add(slot);
  return { root, kingpin: 10.2, slot, roll: roller(wheels), lamps: (k) => scaleLamps([tail], k) };
}

// ---------------------------------------------------------------- dray: day cab and 20' chassis
// a Class 8 day cab; origin under the rear tandem's center
export function dray({ color = '#e3e3de', trim = '#2b2e31', tint = null } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const C = paint(color, 0.4, 0.35, tint), T = K.mat(trim, 0.6, 0.3), b = new K.Build();
  const head = lampMat('#fff4dc'), amber = lampMat('#ffaa2a'), tail = lampMat('#ff2a1a');
  b.span(DARK, -0.45, 0.72, -1.25, 0.45, 1.02, 6.35);
  b.span(C, -1.22, 1.22, 2.75, 1.22, 2.95, 4.55); b.span(C, -1.12, 2.95, 2.8, 1.12, 3.08, 4.45);
  b.span(GLASS, -1.0, 2.2, 4.56, 1.0, 2.85, 4.6); for (const s of [-1, 1]) b.span(GLASS, s * 1.22, 2.2, 3.6, s * 1.24, 2.85, 4.45);
  b.span(T, -1.24, 1.15, 2.74, 1.24, 1.32, 4.56);
  const hood = new K.GB(); { const y0 = 1.2, z0 = 4.55, z1 = 6.35, w0 = 1.02, w1 = 0.92, h0 = 2.2, h1 = 1.95;
    const P = [V(-w0, y0, z0), V(w0, y0, z0), V(w1, y0, z1), V(-w1, y0, z1)], Q = [V(-w0, h0, z0), V(w0, h0, z0), V(w1, h1, z1), V(-w1, h1, z1)];
    hood.quad(Q[0], Q[3], Q[2], Q[1]); hood.quad(P[1], P[2], Q[2], Q[1]); hood.quad(P[3], P[0], Q[0], Q[3]); hood.quad(P[2], P[3], Q[3], Q[2]); }
  b.shape(hood, C);
  b.span(CHROME, -0.72, 1.3, 6.34, 0.72, 1.92, 6.4);
  for (const s of [-1, 1]) b.span(C, s * 0.88, 0.95, 4.6, s * 1.24, 1.42, 5.9);
  b.span(T, -1.2, 0.55, 6.35, 1.2, 0.95, 6.58);
  for (const s of [-1, 1]) { b.cyl(CHROME, 0.3, 1.2, s * 0.92, 0.78, 2.0, 'z', 16); b.cyl(CHROME, 0.075, 2.1, s * 1.05, 3.0, 2.62, 'y', 10); b.box(DARK, 0.04, 0.6, 0.55, s * 1.05, 0.55, -0.98); }
  b.span(STEEL, -0.6, 1.05, -0.45, 0.6, 1.2, 0.95);
  b.mesh(body);
  const lb = new K.Build();
  for (const s of [-1, 1]) { lb.box(head, 0.3, 0.16, 0.05, s * 0.95, 1.55, 6.42); lb.box(tail, 0.12, 0.1, 0.04, s * 0.7, 0.95, -1.27); }
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) lb.box(amber, 0.1, 0.06, 0.06, x, 3.12, 4.45);
  lb.mesh(body, { cast: false });
  const wheels = [];
  for (const s of [-1, 1]) { wheels.push(wheel(body, s * 1.03, 0.52, 4.6, 0.52, 0.3)); for (const z of [-0.66, 0.66]) for (const d of [0.64, 0.97]) wheels.push(wheel(body, s * d, 0.52, z, 0.52, 0.28)); }
  const fifth = new THREE.Object3D(); fifth.position.set(0, 1.22, 0.3); body.add(fifth);
  return { root, body, axles: [0, 4.6], fifth, paint: C, roll: roller(wheels), lamps: (k) => scaleLamps([head, amber, tail], k) };
}
// a 20' container chassis with twistlocks at its corners; origin under the tandem's center, kingpin forward
// the chassis frame: a lighter, flatter gray than STEEL, which goes black on night asphalt from above; and its red and
// white conspicuity tape (49 CFR 393.11), retroreflective, so a faint glow of its own picks it out at night
const FRAME = K.mat('#767b7e', 0.6, 0.2);
const tape = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0, emissive: c, emissiveIntensity: 0.3 });
const TAPE = [tape('#c8231b'), tape('#e8e8e2')];
export function chassis20() {
  const root = new THREE.Group(), b = new K.Build(), tail = lampMat('#ff2a1a');
  const zc = 2.25, hl = K.L20 / 2;
  for (const s of [-1, 1]) b.span(FRAME, s * 0.5 - 0.08, 0.98, -1.2, s * 0.5 + 0.08, 1.3, 6.3);
  for (let z = -1.0; z < 6.2; z += 1.2) b.span(FRAME, -1.2, 1.18, z - 0.06, 1.2, 1.3, z + 0.06);
  for (const z of [zc - hl + 0.1, zc + hl - 0.1]) { b.span(FRAME, -1.22, 1.12, z - 0.18, 1.22, 1.34, z + 0.18); for (const s of [-1, 1]) b.box(DARK, 0.14, 0.12, 0.14, s * 1.12, 1.38, z); }
  for (const s of [-1, 1]) { b.span(DARK, s * 0.62 - 0.06, 0.25, 4.15, s * 0.62 + 0.06, 1.0, 4.27); b.span(DARK, s * 0.62 - 0.18, 0.22, 4.06, s * 0.62 + 0.18, 0.28, 4.36); }
  b.span(DARK, -1.15, 0.5, -1.28, 1.15, 0.68, -1.18); for (const s of [-1, 1]) b.box(DARK, 0.04, 0.55, 0.5, s * 0.82, 0.55, -1.05);
  // tape: alternating 45 cm strips down each rail's outer face and across the rear bumper
  for (const s of [-1, 1]) for (let k = 0, z = -1.15; z < 6.2; k++, z += 0.45) b.span(TAPE[k % 2], s * 0.58, 1.06, z, s * 0.595, 1.2, Math.min(z + 0.45, 6.25));
  for (let k = 0, x = -1.15; x < 1.14; k++, x += 0.46) b.span(TAPE[k % 2], x, 0.53, -1.295, Math.min(x + 0.46, 1.15), 0.65, -1.28);
  b.mesh(root);
  const lb = new K.Build(); for (const s of [-1, 1]) lb.box(tail, 0.18, 0.12, 0.04, s * 0.9, 0.95, -1.27); lb.mesh(root, { cast: false });
  const wheels = []; for (const s of [-1, 1]) for (const z of [-0.62, 0.62]) for (const d of [0.62, 0.95]) wheels.push(wheel(root, s * d, 0.5, z, 0.5, 0.28));
  const slot = new THREE.Object3D(); slot.position.set(0, 1.34, zc); root.add(slot);
  return { root, kingpin: 5.6, slot, roll: roller(wheels), lamps: (k) => scaleLamps([tail], k) };
}

// ---------------------------------------------------------------- road traffic, drawn by the hundred
// the trucks and cars on the access road, seen from a hundred meters and more: a dozen boxes each, no round parts, and
// their lamps as quads in one vertex-colored mesh (white heads, red tails, amber cab markers). Origin at the front
// bumper, +z forward. Faces that touch stand 4 cm or more apart, or the depth buffer can't part them a kilometer out
const roadLampMat = () => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); m.userData.base = new THREE.Color('#ffffff'); return m; };
const HEAD = '#fff4dc', TAIL = '#ff2a1a', MARK = '#ffaa2a';
// lamps [x, y, z, w, h, facing (+1 ahead, -1 astern), color] as one mesh
function lampQuads(list, mat) {
  const pos = [], col = [], c = new THREE.Color();
  for (const [x, y, z, w, h, dir, color] of list) {
    c.set(color);
    const x0 = x - (dir * w) / 2, x1 = x + (dir * w) / 2, y0 = y - h / 2, y1 = y + h / 2;
    for (const [px, py] of [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]) { pos.push(px, py, z); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); K.clean(g); g.computeBoundingSphere();
  const o = new THREE.Mesh(g, mat); o.castShadow = false; return o;
}
// what a road truck tows (TRAILERS[kind] = its body's length, or 0 for none): a 40', 20' or 45' box on a chassis, a 53'
// dry van, a bare 40' chassis, or nothing (a bobtail)
export const TRAILERS = { c40: 12.19, c20: 6.06, c45: 13.72, van: 16.15, bare: 12.19, bob: 0 };
// a day cab with a trailer: the trailer's front sits 5.4 m back of the bumper; pose(kind) fits the trailer and returns
// the rig's whole length. The cab's paint takes the fleet tint 'cab', the box or van's 'box'
export function roadTruck() {
  const root = new THREE.Group(), C = paint('#ffffff', 0.45, 0.3, 'cab'), Bx = paint('#ffffff', 0.6, 0.2, 'box');
  const N = (c) => K.mat(c, 0.6, 0.3), ink = N('#26282a'), frameM = N('#767b7e'), glass = N('#141c22'), chrome = N('#b9bcbd');
  const lamp = roadLampMat();
  // the tractor: the dray's proportions (rear tandem 6.58 m back, frame to 7.83)
  const p = new K.Build(); p.span(C, -1.22, 1.22, -3.83, 1.22, 3.05, -2.03); p.span(C, -1.0, 1.2, -2.03, 1.0, 2.1, -0.23); p.mesh(root);
  const n = new K.Build();
  n.span(glass, -1.0, 2.2, -2.09, 1.0, 2.85, -2.0); n.span(glass, -1.27, 2.2, -3.4, 1.27, 2.85, -2.2);
  n.span(chrome, -0.72, 1.3, -0.24, 0.72, 1.92, -0.18); n.span(ink, -1.2, 0.55, -0.23, 1.2, 0.95, 0);
  n.span(ink, -0.45, 0.72, -7.83, 0.45, 1.02, -0.23);
  n.span(ink, -1.18, 0, -2.5, 1.18, 1.04, -1.46); n.span(ink, -1.25, 0, -7.75, 1.25, 1.04, -5.41);
  n.mesh(root);
  root.add(lampQuads([[-0.86, 1.55, -0.15, 0.24, 0.16, 1, HEAD], [0.86, 1.55, -0.15, 0.24, 0.16, 1, HEAD], [0, 2.98, -2.08, 1.2, 0.06, 1, MARK],
    [-0.7, 0.9, -7.88, 0.14, 0.1, -1, TAIL], [0.7, 0.9, -7.88, 0.14, 0.1, -1, TAIL]], lamp));
  // the trailer: a body and a frame one meter long (scaled to the kind), and its tandem, bumper and lamps at the rear
  const trailer = new THREE.Group(); trailer.position.z = -5.4; root.add(trailer);
  const bb = new K.Build(); bb.span(Bx, -1.219, 1.3, -1, 1.219, 1.3 + K.CH, 0); const body = bb.mesh().children[0]; trailer.add(body);
  const fb = new K.Build(); fb.span(frameM, -1.15, 1.0, -1, 1.15, 1.28, 0); const frame = fb.mesh().children[0]; trailer.add(frame);
  const rear = new THREE.Group(); trailer.add(rear);
  const rb = new K.Build(); rb.span(ink, -1.25, 0, 0.6, 1.25, 1.0, 2.9); rb.span(ink, -1.15, 0.5, -0.32, 1.15, 0.68, -0.22); rb.mesh(rear);
  rear.add(lampQuads([[-0.9, 1.1, -0.28, 0.2, 0.14, -1, TAIL], [0.9, 1.1, -0.28, 0.2, 0.14, -1, TAIL]], lamp));
  const pose = (kind) => {
    const len = TRAILERS[kind];
    trailer.visible = len > 0; body.visible = kind !== 'bare';
    body.scale.set(1, kind === 'van' ? 1.06 : 1, len || 1); frame.scale.z = (len || 1) + 0.2; rear.position.z = -len;
    return len ? 5.4 + len + 0.22 : 7.83;
  };
  return { root, pose, lamps: (k) => scaleLamps([lamp], k) };
}
// a car 4.8 m long, 1.84 wide and 1.45 tall; scale its root for the rest (an SUV is taller, a pickup longer). Its paint
// takes the fleet tint 'body'
export function roadCar() {
  const root = new THREE.Group(), C = paint('#ffffff', 0.35, 0.4, 'body');
  const N = (c) => K.mat(c, 0.6, 0.3), ink = N('#1f2123'), glass = N('#16202a');
  const lamp = roadLampMat();
  const p = new K.Build(); p.span(C, -0.92, 0.32, -4.8, 0.92, 0.85, 0); p.span(C, -0.72, 1.38, -3.55, 0.72, 1.45, -1.75); p.mesh(root);
  const n = new K.Build(), cab = new K.GB();
  { const lo = [V(-0.86, 0.85, -3.9), V(0.86, 0.85, -3.9), V(0.86, 0.85, -1.3), V(-0.86, 0.85, -1.3)], hi = [V(-0.72, 1.38, -3.55), V(0.72, 1.38, -3.55), V(0.72, 1.38, -1.75), V(-0.72, 1.38, -1.75)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; cab.quad(lo[j], lo[i], hi[i], hi[j]); }
    cab.quad(hi[0], hi[3], hi[2], hi[1]); }
  n.shape(cab, glass);
  n.span(ink, -0.88, 0, -1.25, 0.88, 0.64, -0.55); n.span(ink, -0.88, 0, -4.15, 0.88, 0.64, -3.45);
  n.mesh(root);
  root.add(lampQuads([[-0.62, 0.66, 0.04, 0.3, 0.12, 1, HEAD], [0.62, 0.66, 0.04, 0.3, 0.12, 1, HEAD], [-0.65, 0.74, -4.84, 0.3, 0.12, -1, TAIL], [0.65, 0.74, -4.84, 0.3, 0.12, -1, TAIL]], lamp));
  return { root, len: 4.8, lamps: (k) => scaleLamps([lamp], k) };
}

// ---------------------------------------------------------------- harbor tug
// origin at the waterline amidships, bow +z
export function tug() {
  const root = new THREE.Group(), b = new K.Build();
  const hullC = K.mat('#1d2328', 0.6, 0.3), red = K.mat('#8a2b22', 0.6, 0.2), white = K.mat('#e6e4dc', 0.55, 0.1), fender = K.mat('#121212', 0.95, 0);
  const lamp = lampMat('#ffe8c0'), navR = lampMat('#ff2a1a'), navG = lampMat('#2aff6a');
  const half = (z) => (z > 6 ? 6 * Math.sqrt(Math.max(0, 1 - Math.pow((z - 6) / 11, 2))) : z < -12 ? 6 - (-12 - z) * 0.27 : 6);
  const deck = (z) => 2.5 + Math.max(0, (z - 4) / 13) * 0.8;
  const hull = new K.GB(), zs = []; for (let z = -15; z <= 17; z += 1) zs.push(z);
  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i], zb = zs[i + 1], ha = half(za), hb = half(zb), da = deck(za), db = deck(zb);
    for (const s of [-1, 1]) { const A = V(s * ha, -1, za), B = V(s * hb, -1, zb), C = V(s * hb, db, zb), D = V(s * ha, da, za); if (s > 0) hull.quad(A, B, C, D); else hull.quad(B, A, D, C); }
    hull.quad(V(-ha, da, za), V(-hb, db, zb), V(hb, db, zb), V(ha, da, za));
  }
  hull.quad(V(-half(-15), -1, -15), V(-half(-15), deck(-15), -15), V(half(-15), deck(-15), -15), V(half(-15), -1, -15));
  b.shape(hull, hullC);
  for (let i = 0; i < zs.length - 1; i++) for (const s of [-1, 1]) { const za = zs[i], zb = zs[i + 1]; b.strut(fender, V(s * (half(za) + 0.2), deck(za) - 0.4, za), V(s * (half(zb) + 0.2), deck(zb) - 0.4, zb), 0.5, 0.7); b.strut(red, V(s * half(za), deck(za) + 0.45, za), V(s * half(zb), deck(zb) + 0.45, zb), 0.15, 0.9); }
  b.cyl(fender, 1.0, 5.0, 0, deck(16) - 0.3, 16.6, 'x', 12);
  b.span(white, -4, 2.5, -1, 4, 5.0, 7); b.span(white, -3.2, 5.0, 1, 3.2, 7.6, 5.5); b.span(GLASS, -3.25, 6.2, 0.95, 3.25, 7.3, 5.55);
  b.span(DARK, -3.4, 7.6, 0.8, 3.4, 7.8, 5.7); b.strut(STEEL, V(0, 7.8, 3), V(0, 11.5, 3), 0.18);
  for (const s of [-1, 1]) b.cyl(DARK, 0.45, 2.2, s * 2.0, 6.0, -0.6, 'y', 10);
  b.cyl(STEEL, 0.8, 2.2, 0, 3.3, 11, 'x', 12); b.span(STEEL, -0.6, 2.5, -13.5, 0.6, 3.8, -12.5);
  b.mesh(root);
  const lb = new K.Build(); lb.box(lamp, 0.25, 0.25, 0.25, 0, 11.6, 3); lb.box(navR, 0.25, 0.2, 0.2, -3.3, 7.0, 4.8); lb.box(navG, 0.25, 0.2, 0.2, 3.3, 7.0, 4.8); lb.box(lamp, 0.5, 0.3, 0.2, 0, 5.2, -1.1); lb.mesh(root, { cast: false });
  return { root, lamps: (k) => scaleLamps([lamp, navR, navG], k) };
}

// ---------------------------------------------------------------- Glīd: the road-rail base, Stōrm and Rāden
// a coated body: the textured, matte finish of the vehicles, as a fine speckle in the shader
function coat(color, rough = 0.84) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.08 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vObj = position;');
    sh.fragmentShader = 'varying vec3 vObj;\nfloat c_h(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.88 + 0.24 * c_h(floor(vObj * 160.0));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + 0.12 * (c_h(floor(vObj * 90.0) + 7.0) - 0.5), 0.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'glid-coat';
  return m;
}
// a body side profile [[z, y], ...] extruded across the width, with chamfered edges (cut inside the outline, so the
// profile's numbers are the body's true size)
function shell(profile, width, bevel = 0.05) {
  const s = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 4 });
  g.rotateY(-Math.PI / 2); g.translate((width - 2 * bevel) / 2, 0, 0);
  return g;
}
// one rail gear wheelset: flanged steel wheels at the gauge on an arm that swings from a pivot (y, z) under the body;
// deployed it hangs straight down onto the railhead; stowed it folds toward the body's end (dir) and/or lifts (up).
// frame 'plate': one deep plate down to the axle; 'arms': Rāden's, a cross beam with two drop arms and a braced axle tube
function railGear(parent, y, z, rg, dir, up = 0, drums = false, frame = 'plate') {
  const pivot = new THREE.Group(); pivot.position.set(0, y, z); parent.add(pivot);
  const arm = y - rg, b = new K.Build(), half = K.GAUGE / 2 + 0.035;
  if (frame === 'arms') {
    b.span(DARK, -0.5, -0.03, -0.07, 0.5, 0.06, 0.07);
    for (const s of [-1, 1]) { b.span(DARK, s * 0.42 - 0.03, -arm, -0.045, s * 0.42 + 0.03, -0.03, 0.045); b.strut(DARK, V(s * 0.1, -arm, 0), V(s * 0.4, -0.03, 0), 0.035); }
    b.cyl(STEEL, 0.034, 2 * half - 0.1, 0, -arm, 0, 'x', 10);
  } else {
    b.span(STEEL, -0.55, -arm + 0.05, -0.09, 0.55, 0.06, 0.09);
    b.cyl(STEEL, 0.06, 2 * half + 0.1, 0, -arm, 0, 'x', 10);
  }
  // Stōrm's hub motors: ribbed drums on the axle's ends, outboard of the wheels
  const dr = rg * 0.62, dl = rg * 2.4;
  if (drums) for (const s of [-1, 1]) { const x0 = s * (half + 0.1 + dl / 2); b.cyl(DARK, dr, dl, x0, -arm, 0, 'x', 14); for (let i = 0; i < 6; i++) b.cyl(DARK, dr * 1.16, 0.022, x0 + (i - 2.5) * dl / 6.5, -arm, 0, 'x', 14); }
  b.mesh(pivot);
  const wheels = [];
  // each wheel: a steel tread on the railhead, its flange inboard with the edge worn bright, a dished face, and (without
  // hub motors) a bearing housing outboard with a bright cap
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * half, -arm, 0); w.userData.r = rg; pivot.add(w);
    const wb = new K.Build(); wb.cyl(DARK, rg, 0.11, 0, 0, 0, 'x', 22); wb.cyl(STEEL, rg + 0.032, 0.022, -s * 0.062, 0, 0, 'x', 22); wb.cyl(DARK, rg * 0.8, 0.016, s * 0.062, 0, 0, 'x', 18);
    if (drums) wb.cyl(STEEL, rg * 0.4, 0.16, 0, 0, 0, 'x', 10); else { wb.cyl(DARK, rg * 0.36, 0.1, s * 0.1, 0, 0, 'x', 12); wb.cyl(STEEL, rg * 0.2, 0.02, s * 0.155, 0, 0, 'x', 10); }
    wb.mesh(w);
    wheels.push(w);
  }
  return { pivot, wheels, set(t, lift = 0) { pivot.rotation.x = (1 - t) * dir * 1.35; pivot.position.y = y + (1 - t) * up + lift * t; } };
}
function roadRail({ axles, tire, track, gears, rg, tireOpts, drums = false }) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const wheels = [];
  for (const z of axles) for (const s of [-1, 1]) wheels.push(wheel(body, s * track, tire.r, z, tire.r, tire.w, tireOpts));
  const sets = gears.map(([y, z, dir, up, frame]) => railGear(body, y, z, rg, dir, up, drums, frame));
  const guides = sets.flatMap((g) => g.wheels);
  return { root, body, wheels, sets, guides, axles, railAxles: gears.map((g) => g[1]),
    roll(d) { for (const w of wheels) w.rotation.x = d / w.userData.r; for (const w of guides) w.rotation.x = d / w.userData.r; },
    gear(t, lift = 0) { for (const g of sets) g.set(t, lift); } };
}

// a solid lofted along z through cross-sections [{ z, pts: [[x, y], ...] counterclockwise seen from +z }], capped at both ends
function loft(sections) {
  const gb = new K.GB(), P = (p, z) => V(p[0], p[1], z);
  for (let i = 0; i < sections.length - 1; i++) {
    const A = sections[i], B = sections[i + 1], n = A.pts.length;
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; gb.quad(P(A.pts[j], A.z), P(A.pts[k], A.z), P(B.pts[k], B.z), P(B.pts[j], B.z)); }
  }
  const f = sections[sections.length - 1], r = sections[0];
  for (let j = 1; j < f.pts.length - 1; j++) gb.tri(P(f.pts[0], f.z), P(f.pts[j], f.z), P(f.pts[j + 1], f.z));
  for (let j = 1; j < r.pts.length - 1; j++) gb.tri(P(r.pts[0], r.z), P(r.pts[j + 1], r.z), P(r.pts[j], r.z));
  return gb;
}

// measured off Glīd's photos against the 20' box it carries (2.59 m tall): 6.8 m long, 2.4 m wide, deck 1.58 m, tires
// 1.04 m (the deck stands half again as high as the tires), 3.85 m between axles; the box's tail sits 1.5 m behind the rear
// axle and its door end butts the nose, a short raised block (0.64 m deep) carrying the lights and grille
export const STORM = { len: 6.83, width: 2.4, deck: 1.58, nose: 1.76, tire: 0.52, axles: [-1.95, 1.9], box: -0.42, gear: [-2.85, 2.75], z0: -3.55, z1: 3.28, hood: 2.64, y0: 0.46 };
// Stōrm: the road-rail carrier for 10' and 20' ISO boxes (one 20', or two 10'); twistlocks on its deck, rail gear front and rear
export function storm() {
  const S = STORM, R = roadRail({ axles: S.axles, tire: { r: S.tire, w: 0.4 }, track: 1.02, gears: [[0.5, S.gear[0], 1], [0.5, S.gear[1], -1]], rg: 0.2, drums: true, tireOpts: { face: militaryWheel } });
  const { root, body } = R, hw = S.width / 2;
  const C = coat('#2c2d2a'), Cd = coat('#232422', 0.9), stripe = K.mat('#d9d9d2', 0.5, 0.1), rust = K.mat('#6e4a30', 0.7, 0.4);
  const head = lampMat('#f4f7ff'), drl = lampMat('#eef3ff'), red = lampMat('#ff2414'), amber = lampMat('#ffa020');
  // the grille's slots read as holes, near black; the cameras' lenses are glossy (they share DARK's and CHROME's meshes)
  const hole = K.mat('#0b0b0c', 0.75, 0.35), lens = K.mat('#0d1618', 0.25, 0.9);
  const a0 = S.axles[0], a1 = S.axles[1], ar = S.tire + 0.14, at = S.tire * 2 + 0.16, y0 = S.y0, zf = S.z1, f = (d) => zf + d, zc = f(-0.06);
  // the side profile: tall trapezoid wheel arches, a flat deck from the tail to the nose block. It stops 6 cm short of
  // the face (at zc), which is built up in panels
  const prof = [[S.z0, y0 + 0.1], [S.z0 + 0.1, y0], [a0 - ar - 0.06, y0], [a0 - ar + 0.16, at], [a0 + ar - 0.16, at], [a0 + ar + 0.06, y0],
    [a1 - ar - 0.06, y0], [a1 - ar + 0.16, at], [a1 + ar - 0.16, at], [a1 + ar + 0.06, y0], [zc - 0.1, y0], [zc, y0 + 0.1], [zc, S.deck], [S.z0 + 0.1, S.deck], [S.z0, S.deck - 0.1]];
  const b = new K.Build();
  b.put(shell(prof, S.width, 0.05), C);
  // the nose block on the deck's front end: a big chamfer tops the face, hipped at the corners into the block's narrower
  // side chamfers; below it the block drops to 1.4 m as the brow, which stands 2 cm proud of the headlight pods
  const zb = f(0.02), zt = zb - 0.17;
  const sec = (z, bot) => { const k = Math.max(0, (z - zt) / 0.17), top = S.nose - 0.17 * k, ch = 0.07 * (1 - k);
    return { z, pts: [[-hw, bot], [hw, bot], [hw, top - ch], [hw - ch, top], [-hw + ch, top], [-hw, top - ch]] }; };
  b.shape(loft([sec(S.hood, S.deck - 0.02), sec(zt, S.deck - 0.02), sec(zc, S.deck - 0.02)]), C);
  b.shape(loft([sec(zc, 1.4), sec(zb, 1.4)]), C);
  // the deck plate, the underbody between the rail gears, the drive units
  b.span(Cd, -hw + 0.08, S.deck - 0.01, S.z0 + 0.1, hw - 0.08, S.deck + 0.02, S.hood);
  b.span(DARK, -0.85, 0.28, -2.6, 0.85, y0, 2.55);
  for (const z of S.axles) b.span(STEEL, -0.72, 0.36, z - 0.32, 0.72, 0.68, z + 0.32);
  // the face, near flat: shallow panels a few cm apart in depth, their seams dark. Under the brow (three panels, a camera
  // at its middle) each headlight pod has a light box let in, the LED headlight outboard and a camera inboard; the lower
  // pod stands 2.5 cm further out with a smoked LED bar. The slotted grille sits between the pods. The bumper stands
  // furthest out: a center block as wide as the grille, faceted back at its corners to the outer sections, with two
  // square lamps over a raked lower face; the outer sections are cut away underneath toward the corners
  const mir = (s, pts) => s > 0 ? pts : pts.map(([x, y]) => [-x, y]).reverse();
  const cb = (z, w, bot) => ({ z, pts: [[-w, bot], [w, bot], [w, 0.887], [-w, 0.887]] });
  b.shape(loft([cb(zc - 0.05, 0.735, 0.39), cb(f(-0.03), 0.735, 0.39), cb(f(0.04), 0.735, 0.514), cb(f(0.1), 0.585, 0.62)]), C);
  b.span(DARK, -0.028, 1.512, zb, 0.028, 1.548, zb + 0.026); b.cyl(lens, 0.011, 0.004, 0, 1.53, zb + 0.028, 'z', 10);
  b.span(DARK, -hw, 0.887, zc, hw, 0.893, f(-0.013));
  for (const s of [-1, 1]) {
    // the pod: a frame round the light box, the box lined dark; the lower pod, its top edge chamfered, and its LED bar
    b.span(C, s * 0.588, 1.325, zc, s * hw, 1.399, f(0)); b.span(C, s * 0.588, 1.095, zc, s * hw, 1.11, f(0));
    b.span(C, s * 0.588, 1.11, zc, s * 0.75, 1.325, f(0)); b.span(C, s * 1.105, 1.11, zc, s * hw, 1.325, f(0));
    b.span(DARK, s * 0.75, 1.11, zc, s * 1.105, 1.325, f(-0.05));
    for (const [xa, ya, xb, yb] of [[0.75, 1.322, 1.105, 1.325], [0.75, 1.11, 1.105, 1.113], [0.75, 1.11, 0.753, 1.325], [1.102, 1.11, 1.105, 1.325]]) b.span(DARK, s * xa, ya, f(-0.05), s * xb, yb, f(-0.002));
    b.span(CHROME, s * 0.865, 1.135, f(-0.05), s * 1.08, 1.295, f(-0.03));
    b.cyl(DARK, 0.048, 0.032, s * 0.8, 1.215, f(-0.034), 'z', 16); b.cyl(lens, 0.032, 0.004, s * 0.8, 1.215, f(-0.016), 'z', 16);
    const lp = (z, top) => ({ z, pts: mir(s, [[0.588, 0.893], [hw, 0.893], [hw, top], [0.588, top]]) });
    b.shape(loft([lp(zc, 1.09), lp(f(0), 1.09), lp(f(0.025), 1.065)]), C);
    b.span(CHROME, s * 0.82, 0.915, f(0.025), s * 1.09, 0.955, f(0.029)); b.span(DARK, s * 0.828, 0.921, f(0.029), s * 1.082, 0.949, f(0.032));
    // the bumper's outer section, and the bezels of the square lamps on its center block
    const ob = mir(s, [[0.741, 0.4], [hw, 0.56], [hw, 0.887], [0.741, 0.887]]);
    b.shape(loft([{ z: zc - 0.05, pts: ob }, { z: f(0.04), pts: ob }]), C);
    b.span(CHROME, s * 0.395, 0.703, f(0.1), s * 0.535, 0.807, f(0.107)); b.span(DARK, s * 0.408, 0.716, f(0.107), s * 0.522, 0.794, f(0.11));
    // seams: grille | pod, upper | lower pod, the brow's panel lines, bumper center | outer
    b.span(DARK, s * 0.583, 0.893, zc, s * 0.588, 1.399, f(-0.013)); b.span(DARK, s * 0.588, 1.09, zc, s * hw, 1.095, f(-0.003));
    b.span(DARK, s * 0.582, 1.4, zb - 0.003, s * 0.588, 1.59, zb + 0.002);
    b.span(DARK, s * 0.735, 0.4, zc - 0.05, s * 0.741, 0.887, f(0.037));
    // on the side just behind the face: a black square low down, and the side marker's bezel
    b.span(DARK, s * hw, 0.65, f(-0.25), s * (hw + 0.006), 0.79, f(-0.11)); b.span(DARK, s * hw, 1.03, f(-0.15), s * (hw + 0.007), 1.34, f(-0.09));
  }
  // the grille: a plate slotted in five rows, the slots longer toward the middle, the top two rows run together at the
  // ends, and a gap at the center for the Glīd mark (25 columns, counted off Glīd's photos)
  b.span(C, -0.583, 0.893, zc, 0.583, 1.399, f(-0.01));
  for (let c = 0; c < 25; c++) {
    const k = Math.abs(c - 12), x = (c - 12) * 0.0468, rows = [[1.338, 1.378], [1.012, k <= 4 ? 1.082 : k >= 9 ? 1.054 : 1.067], [k <= 4 ? 0.934 : k >= 9 ? 0.964 : 0.948, 1]];
    if (k >= 10) rows.push([1.098, 1.326]); else rows.push([k <= 2 ? 1.258 : 1.248, 1.326], [1.098, k <= 2 ? 1.166 : 1.2]);
    for (const [ya, yb] of rows) b.span(hole, x - 0.007, ya, f(-0.01), x + 0.007, yb, f(-0.008));
  }
  // the twistlocks: 20' corners and the 10' pair amidships; D-rings along the deck edge; the side stripe and panel seams
  for (const z of [S.box - 2.94, S.box - 0.06, S.box + 0.06, S.box + 2.94]) for (const s of [-1, 1]) { b.span(DARK, s * 1.12 - 0.14, S.deck, z - 0.14, s * 1.12 + 0.14, S.deck + 0.06, z + 0.14); b.box(rust, 0.11, 0.13, 0.17, s * 1.12, S.deck + 0.12, z); }
  for (let z = S.z0 + 0.45; z < S.hood - 0.2; z += 0.92) for (const s of [-1, 1]) b.box(DARK, 0.09, 0.035, 0.17, s * (hw - 0.09), S.deck + 0.035, z);
  for (const s of [-1, 1]) {
    const x0 = s * (hw + 0.004);
    b.span(stripe, x0 - 0.008, 1.19, a0 + ar - 0.1, x0 + 0.008, 1.215, 0.9);
    for (const y of [0.95, 1.45]) b.span(DARK, s * hw - 0.008, y, S.z0 + 0.1, s * hw + 0.008, y + 0.012, zc);
    for (const z of [-1.3, -0.2, 1.2, S.hood]) b.span(DARK, s * hw - 0.008, y0 + 0.05, z - 0.006, s * hw + 0.008, S.deck - 0.03, z + 0.006);
  }
  b.mesh(body);
  const lb = new K.Build();
  for (const s of [-1, 1]) {
    // headlight, the LED bar and the side marker (both lit red in Glīd's photos), the square lamp; tail light and marker
    lb.span(head, s * 0.877, 1.147, f(-0.03), s * 1.068, 1.283, f(-0.027)); lb.span(red, s * 0.84, 0.929, f(0.032), s * 1.07, 0.941, f(0.034));
    lb.span(red, s * (hw + 0.007), 1.045, f(-0.14), s * (hw + 0.01), 1.325, f(-0.1)); lb.span(drl, s * 0.425, 0.737, f(0.11), s * 0.505, 0.773, f(0.112));
    lb.span(red, s * 0.72, 1.12, S.z0 - 0.012, s * 1.02, 1.24, S.z0 - 0.004); lb.span(amber, s * (hw + 0.008) - 0.004, 1.08, S.z0 + 0.13, s * (hw + 0.008) + 0.004, 1.22, S.z0 + 0.19);
  }
  lb.mesh(body, { cast: false });
  // livery: the wordmark low behind the rear wheel arch, the badge at the tail, the bare G dark on the grille
  sides(body, wordmarkTex('ST', 'ŌRM'), 0.31, hw + 0.012, 0.65, -0.82);
  sides(body, badgeTex(), 0.34, hw + 0.012, 1.15, S.z0 + 0.36);
  { const d = decal(markTex('#0b0b0c'), 0.13, { rough: 0.75, metal: 0.35 }); d.position.set(0, 1.196, f(-0.0075)); body.add(d); }
  const slot = new THREE.Object3D(); slot.position.set(0, S.deck + 0.06, S.box); body.add(slot);
  const mats = [head, drl, red, amber];
  R.gear(0);
  return { ...R, slot, lamps: (k) => scaleLamps(mats, k), spec: S };
}

// after the CAD EZRA-1SIX ships (web/public/models/raden.glb) and Glīd's photos of MK-001: a flat-decked slab 6.7 m long
// over its end faces, 2.14 m wide, the deck 1.29 m up; road axles 3.67 m apart and centered, on 0.9 m all-terrain tires
// (1.83 m track) under trapezoid arches; ends alike in shape, each narrowed by a 0.59 × 0.53 m corner facet a side and
// chamfered top and bottom over a steel bumper; a hi-rail wheelset under each bumper, 0.72 m beyond its axle, lifted 0.31 m
// when stowed. The lights tell the ends apart: LED headlights at the front (+z), round red tail lights at the back
export const RADEN = { len: 6.7, width: 2.14, deck: 1.29, side: 1.2, y0: 0.47, tire: 0.4485, tw: 0.295, track: 0.915, axles: [-1.835, 1.835], gear: [-2.55, 2.55], rg: 0.15, up: 0.31, facet: [0.59, 0.53], arch: [0.51, 0.3, 0.98] };
// Rāden: the road-rail pallet carrier, 5,000 lb on its own (SOLO), 20,000 lb across four units (PAK) that run leader/follow,
// each holding its gap behind the one ahead: never coupled, so no hooking up or couplers
export function raden() {
  const S = RADEN, R = roadRail({ axles: S.axles, tire: { r: S.tire, w: S.tw }, track: S.track, rg: S.rg, tireOpts: { face: beadlockWheel }, gears: S.gear.map((z) => [0.62, z, 0, S.up, 'arms']) });
  const { root, body } = R, hw = S.width / 2, ze = S.len / 2, [fx, fz] = S.facet, zc = ze - fz, zs = 2.74, ch = 0.13, wx = 0.72;
  const yS = S.side, yT = S.deck, y0 = S.y0, [ab, at, ya] = S.arch, [a0, a1] = S.axles;
  const C = coat('#2b2c2a'), band = coat('#3d4042', 0.8), liner = K.mat('#8e9296', 0.5, 0.6), panel = K.mat('#1a1c1e', 0.42, 0.3), shackle = K.mat('#b8261c', 0.5, 0.3);
  const head = lampMat('#f4f7ff'), proj = lampMat('#cfdcf2'), red = lampMat('#ff2414'), strip = lampMat('#eef4ff');
  const b = new K.Build(), lb = new K.Build();
  // the body between the end blocks, lofted through cross-sections: the deck's edges chamfered down to the sides, and over
  // each wheel a trapezoid arch (0.51 m either side of the axle at the sill, 0.30 m at its top) into a well 0.72 m in
  const sec = (z, yn = y0) => ({ z, pts: [[-wx, y0], [wx, y0], [wx, yn], [hw, yn], [hw, yS], [hw - ch, yT], [-hw + ch, yT], [-hw, yS], [-hw, yn], [-wx, yn]] });
  const mid = [sec(-zs)]; for (const a of S.axles) mid.push(sec(a - ab), sec(a - at, ya), sec(a + at, ya), sec(a + ab)); mid.push(sec(zs));
  b.shape(loft(mid), C);
  // the end blocks: the corner facets narrow each to a 0.96 m face, the deck's chamfer runs on round the top, and a lower
  // chamfer tucks under to the bumper
  const wAt = (z) => hw - Math.max(0, z - zc) * fx / fz, yE = (z) => yT - Math.max(0, z - (ze - ch)) * (yT - yS) / ch;
  const cap = (z, top, bot) => { const w = wAt(z); return { z, pts: [[-w, bot], [w, bot], [w, Math.min(yS, top)], [w - ch, top], [-w + ch, top], [-w, Math.min(yS, top)]] }; };
  const ends = [cap(zs, yT, 0.74), cap(zc, yT, 0.74), cap(ze - ch, yT, 0.74), cap(ze - 0.08, yE(ze - 0.08), 0.74), cap(ze, yS, 0.86)];
  b.shape(loft(ends), C); b.shape(loft(ends.map((s) => ({ z: -s.z, pts: s.pts })).reverse()), C);
  // each well's ceiling, lined in bare metal (it shows over the tire)
  for (const a of S.axles) for (const s of [-1, 1]) b.span(liner, s * (wx + 0.006), ya - 0.007, a - at, s * (hw - 0.006), ya - 0.003, a + at);
  // down each side: a lighter lower band from the sill to 0.74 m, cut back along the arches; the LED strip under the deck's
  // edge; tie-down points on the chamfer
  const aw = (y) => ab - (ab - at) * (y - y0) / (ya - y0), yb0 = y0 + 0.02, yb1 = 0.74, g = 0.02;
  for (const p of [[[-zs, yb0], [a0 - aw(yb0) - g, yb0], [a0 - aw(yb1) - g, yb1], [-zs, yb1]], [[a0 + aw(yb0) + g, yb0], [a1 - aw(yb0) - g, yb0], [a1 - aw(yb1) - g, yb1], [a0 + aw(yb1) + g, yb1]], [[a1 + aw(yb0) + g, yb0], [zs, yb0], [zs, yb1], [a1 + aw(yb1) + g, yb1]]]) b.put(shell(p, S.width + 0.008, 0.002), band);
  const tilt = Math.atan2(yT - yS, ch), cn = [Math.sin(tilt), Math.cos(tilt)];
  for (const s of [-1, 1]) {
    lb.span(strip, s * hw, 1.128, -zs - 0.04, s * (hw + 0.005), 1.146, zs - 0.08);
    for (let i = -2; i <= 2; i++) b.box(DARK, 0.05, 0.026, 0.07, s * (hw - ch / 2 + cn[0] * 0.012), (yS + yT) / 2 + cn[1] * 0.012, i * 1.2, 0, 0, -s * tilt);
  }
  // under the body: a drive unit at each axle, half-shafts out to the wheels, a pair of lower arms to each
  for (const a of S.axles) {
    b.span(DARK, -0.3, 0.33, a - 0.18, 0.3, y0, a + 0.18);
    for (const s of [-1, 1]) { b.cyl(STEEL, 0.032, 0.48, s * 0.54, S.tire, a, 'x', 10); for (const d of [-1, 1]) b.strut(DARK, V(s * 0.3, 0.34, a + d * 0.3), V(s * 0.74, 0.36, a), 0.05, 0.04); }
  }
  // each end: a point on a corner facet (side s, end e) at half-width x, pushed out along the facet by o; its turn
  const facet = (s, e, x, o = 0) => { const n = V(s * fz, 0, e * fx).normalize(), z = zc + (hw - x) * fz / fx; return [s * x + n.x * o, e * z + n.z * o, Math.atan2(n.x, n.z)]; };
  const disc = (m, r, d, x, y, z, ry, seg = 16, B = b) => B.put(new THREE.CylinderGeometry(r, r, d, seg).rotateX(Math.PI / 2), m, x, y, z, 0, ry, 0);
  const D = new THREE.TorusGeometry(0.05, 0.014, 6, 12, Math.PI);   // a D-shackle standing out from the bumper
  for (const e of [-1, 1]) {
    const zb = e * (ze + 0.01), fl = Math.hypot(fx, fz);
    // the face: a smooth dark center panel, a seam under the visor all round, a camera
    b.span(panel, -0.47, 0.875, e * ze, 0.47, 1.09, zb - e * 0.007); b.span(DARK, -0.48, 1.1, e * ze, 0.48, 1.112, zb - e * 0.006); b.span(DARK, -0.03, 0.9, zb - e * 0.006, 0.03, 0.94, zb);
    for (const s of [-1, 1]) { const [x, z, ry] = facet(s, e, hw - fx / 2, 0.003); b.box(DARK, fl, 0.012, 0.006, x, 1.106, z, ry); }
    // the bumper: a center section 0.94 m wide and wings angled back along the corner facets, hex-mesh grilles in the wings,
    // two cube lamps and the winch's fairlead with its hook; red shackles on the tail's
    b.span(DARK, -0.47, 0.45, e * zs, 0.47, 0.74, zb);
    for (const s of [-1, 1]) {
      const [x, z, ry] = facet(s, e, 0.725, -0.095), [gx, gz] = facet(s, e, 0.725, -0.008);
      b.box(DARK, Math.hypot(0.51, 0.51 * fz / fx), 0.24, 0.16, x, 0.62, z, ry); b.box(panel, 0.3, 0.12, 0.012, gx, 0.63, gz, ry);
      b.span(DARK, s * 0.3 - 0.05, 0.58, zb, s * 0.3 + 0.05, 0.68, zb + e * 0.01); lb.span(head, s * 0.3 - 0.036, 0.594, zb + e * 0.01, s * 0.3 + 0.036, 0.666, zb + e * 0.014);
      b.span(DARK, s * 0.42 - 0.025, 0.5, zb, s * 0.42 + 0.025, 0.6, zb + e * 0.05);
      if (e < 0) b.put(D, shackle, s * 0.42, 0.55, zb + e * 0.05, 0, e * Math.PI / 2, Math.PI / 2);
    }
    b.span(panel, -0.15, 0.6, zb, 0.15, 0.665, zb + e * 0.02); b.span(STEEL, -0.1, 0.624, zb + e * 0.02, 0.1, 0.64, zb + e * 0.022);
    b.cyl(liner, 0.008, 0.14, 0.05, 0.56, zb + e * 0.03, 'y', 6); b.box(STEEL, 0.03, 0.06, 0.02, 0.05, 0.47, zb + e * 0.03);
    // lights on the corner facets: a rectangular LED headlight and a round projector in front; a round red lamp behind
    for (const s of [-1, 1]) {
      if (e > 0) {
        const [x, z, ry] = facet(s, e, 0.84, 0.008), [lx, lz] = facet(s, e, 0.84, 0.016), [px, pz] = facet(s, e, 0.62, 0.008), [qx, qz] = facet(s, e, 0.62, 0.016);
        b.box(DARK, 0.27, 0.15, 0.016, x, 0.98, z, ry); lb.box(head, 0.23, 0.11, 0.004, lx, 0.98, lz, ry);
        disc(DARK, 0.056, 0.016, px, 0.965, pz, ry); disc(proj, 0.04, 0.004, qx, 0.965, qz, ry, 16, lb);
      } else {
        const [x, z, ry] = facet(s, e, 0.8, 0.008), [lx, lz] = facet(s, e, 0.8, 0.016);
        b.box(DARK, 0.17, 0.17, 0.016, x, 0.98, z, ry); disc(red, 0.062, 0.004, lx, 0.98, lz, ry, 20, lb);
      }
    }
  }
  // the antenna, at the right front of the deck
  b.cyl(DARK, 0.02, 0.03, -0.84, yT + 0.015, 1.1, 'y', 8); b.cyl(DARK, 0.006, 0.8, -0.84, yT + 0.4, 1.1, 'y', 6);
  b.mesh(body); lb.mesh(body, { cast: false });
  // livery: the badge high near the tail, the wordmark low ahead of the rear wheel
  sides(body, badgeTex(), 0.22, hw + 0.01, 0.96, -2.52);
  sides(body, wordmarkTex('RA', 'DEN'), 0.24, hw + 0.01, 0.62, -0.78);
  const slot = new THREE.Object3D(); slot.position.set(0, yT + 0.004, 0); body.add(slot);
  R.gear(0);
  return { ...R, slot, spec: S, lamps: (k) => { scaleLamps([head, proj, red], k); strip.color.copy(strip.userData.base).multiplyScalar(0.45 + 0.7 * k); } };
}

// ---------------------------------------------------------------- people and loads
// a terminal worker in a hi-vis vest and hard hat; pose({ reach 0..1 (arms up), walk (a phase) })
export function worker({ vest = '#d4df3a', hat = '#ecece6', legs = '#2b3138', skin = '#a87d62' } = {}) {
  const root = new THREE.Group(), V_ = K.mat(vest, 0.7, 0), L = K.mat(legs, 0.85, 0), H = K.mat(hat, 0.45, 0.05), S = K.mat(skin, 0.8, 0);
  const b = new K.Build();
  b.span(L, -0.17, 0.86, -0.11, 0.17, 1.0, 0.11);
  b.span(V_, -0.21, 1.0, -0.13, 0.21, 1.52, 0.13);
  b.box(S, 0.08, 0.08, 0.08, 0, 1.57, 0);
  b.put(new THREE.SphereGeometry(0.11, 10, 8), S, 0, 1.68, 0);
  b.put(new THREE.SphereGeometry(0.135, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), H, 0, 1.71, 0);
  b.cyl(H, 0.16, 0.02, 0, 1.71, 0.02, 'y', 14);
  b.mesh(root);
  const limb = (x, y, w, h, m) => { const p = new THREE.Group(); p.position.set(x, y, 0); root.add(p); const lb = new K.Build(); lb.span(m, -w / 2, -h, -w / 2, w / 2, 0, w / 2); lb.mesh(p); return p; };
  const arms = [limb(-0.27, 1.48, 0.11, 0.62, V_), limb(0.27, 1.48, 0.11, 0.62, V_)], legsP = [limb(-0.09, 0.9, 0.15, 0.9, L), limb(0.09, 0.9, 0.15, 0.9, L)];
  return { root, pose({ reach = 0, walk = 0 } = {}) { const sw = Math.sin(walk) * 0.45; arms[0].rotation.x = -reach * 2.6 + sw; arms[1].rotation.x = -reach * 2.6 - sw; legsP[0].rotation.x = -sw * 0.8; legsP[1].rotation.x = sw * 0.8; } };
}
// a pallet of shrink-wrapped cartons (1.2 × 1.0 m footprint), its floor at y = 0
export function pallet({ h = 1.0, wrap = '#d9d7cf' } = {}) {
  const root = new THREE.Group(), b = new K.Build(), wood = K.mat('#9a7448', 0.9, 0), W = K.mat(wrap, 0.35, 0.05), strap = K.mat('#2a2a2a', 0.6, 0);
  b.span(wood, -0.5, 0.11, -0.6, 0.5, 0.14, 0.6); for (const x of [-0.45, 0, 0.45]) b.span(wood, x - 0.05, 0, -0.6, x + 0.05, 0.11, 0.6);
  b.span(W, -0.49, 0.14, -0.59, 0.49, 0.14 + h, 0.59);
  for (const z of [-0.3, 0.3]) b.span(strap, -0.5, 0.14, z - 0.02, 0.5, 0.16 + h, z + 0.02);
  b.mesh(root);
  return { root, h: 0.14 + h };
}
// a counterbalance forklift for the transload's dock: mast and forks at the front (+z), counterweight at the back, an
// overhead guard over the seat. lift(h) raises the carriage (the forks' top at h); slot is a pallet's floor center on
// the forks, turned a quarter so a four-way pallet is taken from its narrow side
export function forklift({ color = '#d8a124' } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const P = K.mat(color, 0.55, 0.15), b = new K.Build();
  b.span(P, -0.56, 0.22, -1.5, 0.56, 1.0, 0.36); b.span(DARK, -0.58, 0.22, -1.78, 0.58, 1.12, -1.32);
  b.span(DARK, -0.36, 1.0, -1.05, 0.36, 1.32, -0.45); b.span(DARK, -0.3, 1.32, -1.08, 0.3, 1.78, -0.98);
  for (const [x, z] of [[-0.5, -1.2], [0.5, -1.2], [-0.5, 0.22], [0.5, 0.22]]) b.span(DARK, x - 0.03, 1.0, z - 0.03, x + 0.03, 2.16, z + 0.03);
  for (const z of [-1.2, -0.7, -0.2, 0.22]) b.span(DARK, -0.52, 2.13, z - 0.02, 0.52, 2.17, z + 0.02);
  for (const s of [-1, 1]) { b.span(DARK, s * 0.5 - 0.02, 2.13, -1.22, s * 0.5 + 0.02, 2.17, 0.24); b.span(STEEL, s * 0.36 - 0.05, 0.12, 0.4, s * 0.36 + 0.05, 2.32, 0.5); }
  b.span(STEEL, -0.41, 2.22, 0.4, 0.41, 2.32, 0.5);
  b.mesh(body);
  const wheels = [[-0.48, 0.3, 0.1], [0.48, 0.3, 0.1], [-0.46, 0.24, -1.3], [0.46, 0.24, -1.3]].map(([x, r, z]) => wheel(body, x, r, z, r, 0.2));
  // the carriage: a backrest and two tines, riding the mast
  const car = new THREE.Group(); car.position.z = 0.52; body.add(car);
  const c = new K.Build();
  c.span(DARK, -0.42, 0.08, 0, 0.42, 0.14, 0.05); c.span(DARK, -0.42, 0.62, 0, 0.42, 0.68, 0.05); c.span(DARK, -0.42, 1.12, 0, 0.42, 1.18, 0.05);
  for (const x of [-0.4, -0.13, 0.13, 0.4]) c.span(DARK, x - 0.02, 0.08, 0, x + 0.02, 1.18, 0.04);
  for (const s of [-1, 1]) { c.span(STEEL, s * 0.3 - 0.06, -0.05, 0.05, s * 0.3 + 0.06, 0, 1.3); c.span(STEEL, s * 0.3 - 0.06, -0.05, 0, s * 0.3 + 0.06, 0.5, 0.05); }
  c.mesh(car);
  const slot = new THREE.Object3D(); slot.position.set(0, 0, 0.68); slot.rotation.y = Math.PI / 2; car.add(slot);
  return { root, body, axles: [-1.3, 0.1], slot,
    roll(d) { for (const w of wheels) w.rotation.x = d / w.userData.r; },
    lift(h) { car.position.y = h; } };
}
