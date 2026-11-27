// The ship: a generic 366 m container ship (about 14,000 TEU), moored port side to. No real ship's name, colors or
// layout. Local frame: bow at +x, the waterline at y = 0, centerline z = 0, port side -z (the quay side once moored).
// Bays count from the bow (odd numbers 20' slots, even numbers 40'), rows from the centerline (even to port, odd to
// starboard), tiers on deck from 82. The deck load is instanced; work(fn) clears the slots already discharged.
import * as THREE from 'three';
import * as K from './kit.js';

export const SHIP = { loa: 366, beam: 51, hc: 13.0, rowPitch: 2.5, tierPitch: 2.62, bayPitch: 14, rows: 20 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ss = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// where a 40' bay (k = 0 at the bow, bay 4k + 2) is centered: the deckhouse sits after bay 30, the engine casing after 66
const bay40X = (k) => 153 - 14 * k - (k >= 8 ? 14 : 0) - (k >= 17 ? 14 : 0);
export function bayX(bay) { const k = Math.floor((bay - 1) / 4), r = (bay - 1) % 4; return bay40X(k) + (r === 0 ? 3.05 : r === 2 ? -3.05 : 0); }
export const rowZ = (row) => (row % 2 === 0 ? -1 : 1) * (Math.ceil(row / 2) - 0.5) * SHIP.rowPitch;
export const tierY = (tier) => SHIP.hc + ((tier - 82) / 2) * SHIP.tierPitch;

// the hull's half-breadth at (x along, y up): parallel midbody, a raked and flared bow, a wide transom
function half(x, y) {
  const B = SHIP.beam / 2;
  if (x > 95) { const stem = 176 + 7 * THREE.MathUtils.clamp(y / 18, 0, 1), u = (x - 95) / (stem - 95); if (u >= 1) return 0; return B * (1 - Math.pow(u, 2.0 + 1.3 * THREE.MathUtils.clamp(y / 14, 0, 1))); }
  if (x < -95) { const bt = 14 + 5 * THREE.MathUtils.clamp(y / 14, 0, 1), u = THREE.MathUtils.clamp((-95 - x) / 85, 0, 1); return B - (B - bt) * u * u; }
  return B;
}
const deckAt = (x) => SHIP.hc - 3.0 + 6 * ss(122, 168, x);                 // the main deck; coamings and covers stand on it
const sternX = (y) => -177.5 - 2.5 * THREE.MathUtils.clamp(y / 10, 0, 1);   // the transom overhangs aft above the water

function hullGeo() {
  const xs = []; for (let x = -180; x <= 183.01; x += x > 120 || x < -140 ? 2 : 6) xs.push(x);
  // the boot-top's red shows 1.5 m above the water; the last height is the deck edge, set per station
  const hs = [-3, 1.42, 1.58, 3.5, 6.5, 9.0, 1];
  const pos = [], col = [], idx = [], red = new THREE.Color('#6a2520'), hull = new THREE.Color('#1e2b35'), line = new THREE.Color('#c9cbc6');
  const nh = hs.length;
  for (const s of [-1, 1]) {
    const base = pos.length / 3;
    for (const x of xs) {
      const top = deckAt(x);
      for (let j = 0; j < nh; j++) {
        const y = j === nh - 1 ? top : Math.min(hs[j], top - 0.3), xx = Math.max(x, sternX(y));
        pos.push(xx, y, s * half(xx, y));
        const c = y < 1.5 ? red : y > top - 0.6 ? line : hull; col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < nh - 1; j++) {
      const a = base + i * nh + j, b = a + nh, c = a + 1, d = b + 1;
      if (s < 0) idx.push(a, c, b, c, d, b); else idx.push(a, b, c, c, b, d);
    }
  }
  // the transom: a flat face closing the stern
  const t0 = pos.length / 3;
  for (let j = 0; j < nh; j++) for (const s of [-1, 1]) { const y = j === nh - 1 ? deckAt(-180) : hs[j], x = sternX(y); pos.push(x - 0.01, y, s * half(x, y)); const c = y < 1.5 ? red : hull; col.push(c.r, c.g, c.b); }
  for (let j = 0; j < nh - 1; j++) { const a = t0 + j * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); K.clean(g);
  return g;
}
// the main deck: a flat strip between the deck edges
function deckGeo() {
  const pos = [], idx = [];
  const xs = []; for (let x = -180; x <= 183; x += 3) xs.push(x);
  xs.forEach((x, i) => { const y = deckAt(x) - 0.02, xx = Math.max(x, sternX(y)), b = half(xx, y); pos.push(xx, y, -b, xx, y, b); if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); K.clean(g);
  return g;
}

export function containerShip({ seed = 260419, hero = { bay: 35, row: 6, tier: 84 } } = {}) {
  const root = new THREE.Group(), rnd = K.mulberry(seed);
  // at night the hull's own paint glows a little (lamps), as the deck lights and the harbor would light it, a little
  // more toward the deck edge: unlit, the side away from the quay was lost in the black water
  const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3, emissive: '#ffffff', emissiveIntensity: 0 });
  hullMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHullY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHullY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHullY;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.45 + 0.55 * smoothstep(0.0, 10.0, vHullY));');
  };
  hullMat.customProgramCacheKey = () => 'ship-hull-glow';
  const hullMesh = new THREE.Mesh(hullGeo(), hullMat); hullMesh.castShadow = hullMesh.receiveShadow = true; root.add(hullMesh);
  const deck = new THREE.Mesh(deckGeo(), K.mat('#55605c', 0.85, 0.1)); deck.receiveShadow = true; root.add(deck);
  const W = K.mat('#e2e2dc', 0.6, 0.15), G = K.mat('#8d918f', 0.6, 0.35), D = K.mat('#2a2d2f', 0.7, 0.35), Y = K.mat('#c9a227', 0.55, 0.3), R = K.mat('#7a2a22', 0.6, 0.25);
  const HC = K.mat('#465a52', 0.7, 0.3), GLASS = K.mat('#101a20', 0.1, 0.85);
  const lamp = new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false }), win = new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false });
  const navR = new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false }), navG = new THREE.MeshBasicMaterial({ color: '#2aff6a', toneMapped: false });
  const b = new K.Build(), lb = new K.Build(), wb = new K.Build();
  const Hc = SHIP.hc, B = SHIP.beam / 2;

  // hatch coamings and covers, three pontoons across each 40' bay
  const pontoons = [];
  for (let k = 0; k <= 20; k++) {
    const x = bay40X(k), w = 13.4, x0 = x - w / 2 + 0.3, x1 = x + w / 2 - 0.3, y0 = deckAt(x) - 0.05, y1 = Hc - 1.2;
    if (k !== 9) b.span(G, x0, y0, -B + 2.2, x1, y1, B - 2.2);
    else { b.span(G, x0, y0, -8.6, x1, y1, B - 2.2); b.span(G, x0, y0, -B + 2.2, x1, y1, -B + 2.6); b.span(G, x0, y0, -9.0, x1, y1, -8.6); b.span(G, x0, y0, -B + 2.2, x0 + 0.4, y1, -8.6); b.span(G, x1 - 0.4, y0, -B + 2.2, x1, y1, -8.6); }
    for (const [z0, z1] of [[-B + 1.6, -8.6], [-8.4, 8.4], [8.6, B - 1.6]]) pontoons.push({ k, x, z0, z1 });
  }
  const hatchB = new K.Build(); let lift = null;
  for (const p of pontoons) {
    if (p.k === 9 && p.z0 < -8) { lift = p; continue; }   // the cover over bay 38's port side comes off in the berth chapter
    hatchB.span(HC, p.x - 6.7, Hc - 1.2, p.z0, p.x + 6.7, Hc, p.z1);
  }
  hatchB.mesh(root);
  const hatch = new THREE.Group(); root.add(hatch);
  { const hb = new K.Build(); hb.span(HC, -6.7, -1.2, lift.z0 - lift.z0, 6.7, 0, lift.z1 - lift.z0); for (const z of [1, lift.z1 - lift.z0 - 1]) for (const x of [-5.9, 5.9]) hb.box(D, 0.5, 0.4, 0.5, x, 0.2, z); hb.mesh(hatch); }
  const hatchHome = V(lift.x, Hc, lift.z0);
  hatch.position.copy(hatchHome);
  // the open hold under it: a dark well, and the roofs of the boxes stowed below deck
  b.span(D, lift.x - 6.2, Hc - 16, lift.z0 + 0.6, lift.x + 6.2, Hc - 6.2, lift.z1 - 0.4);
  { const hold = []; for (let row = 10; row <= 20; row += 2) hold.push({ p: V(lift.x, Hc - 6.2, rowZ(row)), yaw: Math.PI / 2, L: K.L40, color: K.BOX_COLORS[(row * 7) % K.BOX_COLORS.length] }); root.add(K.containerField(hold, { low: true })); }

  // lashing bridges between the bays: posts at every second row and two platforms
  for (let k = 0; k <= 21; k++) {
    if (k === 8 || k === 17) continue;
    const x = k <= 20 ? bay40X(k) + 7 : bay40X(20) - 7;
    if (x > 158) continue;
    const y0 = Hc, y1 = Hc + 2.62, y2 = Hc + 5.24, zs = [];
    for (let r = -B + 1.5; r <= B - 1.4; r += 5) zs.push(r);
    for (const z of zs) b.span(Y, x - 0.15, y0, z - 0.15, x + 0.15, y2 + 1.0, z + 0.15);
    for (const y of [y1, y2]) { b.span(Y, x - 0.6, y - 0.08, -B + 1.4, x + 0.6, y, B - 1.4); b.span(Y, x - 0.62, y + 0.95, -B + 1.4, x - 0.56, y + 1.0, B - 1.4); }
    lb.box(lamp, 0.4, 0.2, 0.3, x, y2 + 1.1, -B + 1.6); lb.box(lamp, 0.4, 0.2, 0.3, x, y2 + 1.1, B - 1.6);
  }

  // the deckhouse forward of bay 34: accommodation, the bridge with its wings, the mast and radar
  { const x0 = 33.6, x1 = 47.4, zH = 12.5, top = 44;
    b.span(W, x0, deckAt(40), -zH, x1, top, zH);
    for (let y = Hc + 3.5; y < top - 2; y += 2.9) { wb.span(win, x1 + 0.02, y, -zH + 1, x1 + 0.08, y + 0.9, zH - 1); wb.span(win, x0 - 0.08, y, -zH + 1, x0 - 0.02, y + 0.9, zH - 1); wb.span(win, x0 + 1, y, -zH - 0.08, x1 - 1, y + 0.9, -zH - 0.02); wb.span(win, x0 + 1, y, zH + 0.02, x1 - 1, y + 0.9, zH + 0.08); }
    b.span(W, x0 - 1.0, top, -B - 0.6, x1 + 0.6, top + 3.6, B + 0.6);
    b.span(GLASS, x1 + 0.62, top + 1.1, -B, x1 + 0.66, top + 3.2, B);
    b.span(D, x0 - 1.2, top + 3.6, -B - 0.8, x1 + 0.8, top + 3.9, B + 0.8);
    b.span(W, 39, top + 3.9, -2, 42, top + 5.5, 2);
    b.strut(G, V(40.5, top + 5.5, 0), V(40.5, top + 13, 0), 0.5);
    b.span(G, 40, top + 9.5, -3, 41, top + 9.8, 3); b.span(D, 40.3, top + 11, -2.6, 40.7, top + 11.3, 2.6); b.span(D, 40.3, top + 7.4, -2.2, 40.7, top + 7.7, 2.2);
    lb.box(lamp, 0.4, 0.4, 0.4, 40.5, top + 13.3, 0);
    lb.box(navR, 0.5, 0.5, 0.3, x1, top + 2.6, -B - 0.75); lb.box(navG, 0.5, 0.5, 0.3, x1, top + 2.6, B + 0.75);
  }
  // the engine casing and funnel aft
  { const x0 = -106, x1 = -92;
    b.span(W, x0, deckAt(-99), -10, x1, Hc + 20, 10);
    b.span(G, x0 + 1.5, Hc + 20, -6, x1 - 1.5, Hc + 27, 6);
    b.span(D, x0 + 1.4, Hc + 27, -6.1, x1 - 1.4, Hc + 28.5, 6.1);
    for (const z of [-2.5, 2.5]) b.cyl(D, 1.0, 3.5, -99, Hc + 29.5, z, 'y', 12);
    lb.box(lamp, 0.4, 0.4, 0.4, -99, Hc + 31.5, 0);
  }
  // the forecastle: a bulwark around the bow, the breakwater, mooring gear; the stern's mooring deck
  { const yb = deckAt(170); for (let x = 150; x < 182; x += 2) for (const s of [-1, 1]) { const za = half(x, yb), zb = half(x + 2, yb); b.strut(R, V(x, yb + 1.0, s * za), V(x + 2, yb + 1.0, s * zb), 0.25, 2.0); }
    for (const s of [-1, 1]) b.strut(W, V(162, deckAt(162) + 2.5, 0), V(155, deckAt(155) + 2.5, s * (B - 3)), 0.5, 5);
    for (const z of [-6, 6]) b.cyl(D, 1.2, 1.0, 170, yb + 0.5, z, 'y', 12);
    for (const z of [-8, 8]) b.cyl(D, 1.1, 1.0, -170, deckAt(-170) + 0.5, z, 'y', 12);
    lb.box(lamp, 0.4, 0.4, 0.4, -180, deckAt(-180) + 2, 0);
  }
  b.mesh(root); lb.mesh(root, { cast: false }); wb.mesh(root, { cast: false });

  // the deck load: stacks on the hatch covers, lower forward of the bridge (the officers must see over them)
  const det = (s) => (s.bay === 33 || s.bay === 35) && s.row <= 14;   // full detail where the camera comes close
  const slots = [], hidden = new Set();
  for (let k = 0; k <= 20; k++) {
    const x40 = bay40X(k), fwd = k < 8, aft = k >= 19, twenty = k === 8 || k === 3 || k === 13;
    for (let row = 1; row <= SHIP.rows; row++) {
      const side = Math.ceil(row / 2) / (SHIP.rows / 2);
      let h = (fwd ? 3 + Math.round(k * 0.35) : aft ? 6 : 7) - (side > 0.85 ? 1 : 0) + Math.floor(rnd() * 2.2) - 1;
      h = THREE.MathUtils.clamp(h, 2, 8);
      for (let t = 0; t < h; t++) {
        const tier = 82 + 2 * t, color = K.BOX_COLORS[Math.floor(rnd() * K.BOX_COLORS.length)];
        if (twenty) for (const bay of [4 * k + 1, 4 * k + 3]) slots.push({ bay, row, tier, L: K.L20, color, x: bayX(bay) });
        else slots.push({ bay: 4 * k + 2, row, tier, L: K.L40, color, x: x40 });
      }
    }
  }
  // the hero's own slot: the box itself is a separate object. The boxes stowed over it stay in the load, so it waits
  // inside a full stack when the ship ties up; crane 3 works bay 35 down to it before its hook (port.js)
  const heroKey = `${hero.bay}|${hero.row}|${hero.tier}`;
  const load = slots.filter((s) => !(s.bay === hero.bay && s.row === hero.row && s.tier === hero.tier));
  const groups = new Map();
  for (const s of load) { const g = (det(s) ? 'd' : 'l') + s.L; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
  const fields = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), one = V(1, 1, 1), col = new THREE.Color(), p = new THREE.Vector3();
  const boxMat = K.containerMaterial();
  for (const [g, list] of groups) {
    const L = +g.slice(1), low = g[0] === 'l';
    const im = new THREE.InstancedMesh(low ? K.containerGeoLow(L) : K.containerGeo(L), boxMat, list.length);
    list.forEach((s, i) => { p.set(s.x, tierY(s.tier) + 0.03, rowZ(s.row)); m4.compose(p, q, one); im.setMatrixAt(i, m4); col.set(s.color); im.setColorAt(i, col); s.m = m4.clone(); });
    im.castShadow = true; im.receiveShadow = true;
    root.add(im); fields.push({ im, list });
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const api = {
    root, hatch, hatchHome, slots: load, lampMat: lamp,
    // the box floor center of a slot, in the ship's frame
    slotAt: (bay, row, tier, out = new THREE.Vector3()) => out.set(bayX(bay), tierY(tier) + 0.03, rowZ(row)),
    heroKey,
    // clear every slot for which fn(slot) is true (already discharged); the rest show
    work(fn) { for (const { im, list } of fields) { list.forEach((s, i) => im.setMatrixAt(i, fn(s) ? zero : s.m)); im.instanceMatrix.needsUpdate = true; } },
    lamps(k) { hullMat.emissiveIntensity = 1.2 * k; lamp.color.set('#ffe2b0').multiplyScalar(k); win.color.set('#ffd9a0').multiplyScalar(k * 0.8); navR.color.set('#ff2a1a').multiplyScalar(0.5 + k); navG.color.set('#2aff6a').multiplyScalar(0.5 + k); },
  };
  return api;
}
