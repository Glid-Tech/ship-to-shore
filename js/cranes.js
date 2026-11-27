// The cranes: the ship-to-shore (STS) quay crane that works the ship, and the rubber-tired gantry (RTG) that works the
// yard stacks, each with a telescopic spreader on its hoist ropes. Each is a posable template built from merged
// primitives (a few draw calls): pose() sets boom, trolley and hoist; slot sits where a box hangs (its floor center).
// Put one in the scene directly, or many through K.Fleet. Generic colors; no terminal's livery.
import * as THREE from 'three';
import * as K from './kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), FWD = V(0, 0, 1), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const GLASS = K.mat('#14212a', 0.1, 0.85), DARK = K.mat('#2a2c2e', 0.62, 0.45), ROPE = K.mat('#1b1c1d', 0.55, 0.6);
const SPREAD = K.mat('#d2a128', 0.5, 0.35);

// a member that runs between two points, as a unit box scaled along its length (ropes, stays)
function member(geo, m) { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = false; return o; }
function setMember(o, a, b, axis) { _d.subVectors(b, a); const L = _d.length(); o.position.addVectors(a, b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(axis, _d.normalize()); o.scale.set(1, 1, 1); if (axis === UP) o.scale.y = L; else o.scale.z = L; }

// ---------------------------------------------------------------- spreader
// a telescopic spreader and its headblock; y = 0 is its twistlocks (the top of the box it holds); len(L) sets 20' or 40'
export function spreader({ frame = SPREAD, dark = DARK } = {}) {
  const g = new THREE.Group(), c = new K.Build();
  c.box(frame, 2.1, 0.55, 3.7, 0, 0.42, 0);
  c.box(dark, 1.6, 0.85, 2.4, 0, 1.55, 0);
  c.box(frame, 2.0, 0.16, 3.0, 0, 1.06, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { c.cyl(dark, 0.24, 0.22, sx * 0.62, 2.1, sz * 1.0, 'x', 12); c.box(frame, 0.12, 0.6, 0.12, sx * 0.9, 0.85, sz * 1.5); }
  c.box(K.mat('#3a3d40', 0.6, 0.4), 0.5, 0.35, 0.9, 0.7, 0.85, 0); // the power and hydraulic pack
  c.mesh(g);
  const ends = [-1, 1].map((s) => {
    const e = new THREE.Group(), b = new K.Build();
    b.box(frame, 0.66, 0.42, 4.4, 0, 0.44, -s * 2.1);
    b.box(frame, 2.44, 0.52, 0.5, 0, 0.42, 0);
    for (const sx of [-1, 1]) {
      b.box(dark, 0.15, 0.2, 0.15, sx * 1.12, 0.02, 0);
      b.box(frame, 0.06, 0.62, 0.42, sx * 1.32, -0.02, s * 0.16, 0, 0, -sx * 0.32);   // the flipper, swung down outside
      b.box(frame, 0.42, 0.62, 0.06, sx * 1.12, -0.02, s * 0.36, 0, s * 0.32, 0);
    }
    b.box(K.glow('#ffb347', 2.5), 0.12, 0.1, 0.12, 0.9, 0.72, 0);   // the locked-indicator lamp
    b.mesh(e); g.add(e);
    return e;
  });
  const api = { group: g, ends, len(L) { ends[0].position.z = -(L / 2 - 0.09); ends[1].position.z = L / 2 - 0.09; } };
  api.len(K.L20);
  return api;
}

// ---------------------------------------------------------------- ship-to-shore crane
// local frame: x along the quay, z across it (landside +z), the waterside rail at z = 0, the quay deck at y = 0.
// pose({ boom 0 down .. 1 up, trolley z, hoist (twistlocks' height), len }); lamps(k) scales its floodlights
export const STS = { gauge: 30.5, legX: 9, girderY: [45.5, 48.9], back: 52.5, out: 66, apexY: 80 };
export function stsCrane() {
  const root = new THREE.Group();
  const W = K.mat('#dcdcd4', 0.52, 0.35), Y = K.mat('#cf9f28', 0.5, 0.3), H = K.mat('#b2b5b1', 0.62, 0.3), D = DARK;
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff1d6', toneMapped: false }), red = new THREE.MeshBasicMaterial({ color: '#ff3a24', toneMapped: false });
  const GA = STS.gauge, LX = STS.legX, GX = 3.8, [GY0, GY1] = STS.girderY, BACK = STS.back, OUT = STS.out, AY = STS.apexY, AZ = 4.5;
  const b = new K.Build(), lb = new K.Build();
  // sills along each rail, bogies at their ends, the legs, portal beams across x at the top and ties along z
  for (const z of [0, GA]) {
    b.span(Y, -14.2, 1.25, z - 0.95, 14.2, 2.6, z + 0.95);
    for (const sx of [-1, 1]) {
      b.span(D, sx * 10.3, 0.22, z - 0.75, sx * 14.4, 1.25, z + 0.75);
      for (let k = 0; k < 4; k++) b.cyl(D, 0.42, 0.32, sx * (10.8 + k * 1.05), 0.44, z, 'z', 12);
      b.span(W, sx * LX - 1.15, 2.6, z - 1.15, sx * LX + 1.15, GY0, z + 1.15);
      b.span(Y, sx * (LX + 1.15), 2.6, z - 0.04, sx * (LX + 1.45), 30, z + 0.04);   // ladder rails up the leg
    }
    b.span(W, -LX - 1.15, GY0 - 2.8, z - 1.05, LX + 1.15, GY0, z + 1.05);
  }
  for (const sx of [-1, 1]) {
    b.span(W, sx * LX - 1.0, 16.2, 1.15, sx * LX + 1.0, 18.8, GA - 1.15);
    b.strut(W, V(sx * LX, 18.8, GA - 1.2), V(sx * LX, GY0 - 2.8, 10), 1.25);
    b.strut(W, V(sx * LX, 18.8, 1.2), V(sx * LX, GY0 - 2.8, 12), 1.0);
  }
  // the electrical house and the festoon cable reel on the landside sill; the elevator shaft on a landside leg
  b.span(H, -7, 2.6, GA + 1.0, 2, 6.8, GA + 4.6); b.cyl(D, 1.9, 1.0, 5.5, 3.3, GA + 2.0, 'x', 20);
  b.span(H, LX + 1.2, 2.6, GA - 1.0, LX + 3.0, GY0, GA + 1.0);
  // the girders over the backreach, trolley rails on top, walkways outside
  for (const sx of [-1, 1]) {
    b.span(W, sx * GX - 0.8, GY0, -0.9, sx * GX + 0.8, GY1, BACK);
    b.span(D, sx * GX - 0.12, GY1, -0.9, sx * GX + 0.12, GY1 + 0.16, BACK - 13);
    b.span(Y, sx * (GX + 0.8), GY0 + 0.4, 0, sx * (GX + 1.9), GY0 + 0.5, BACK);
    b.span(Y, sx * (GX + 1.86), GY0 + 0.5, 0, sx * (GX + 1.92), GY0 + 1.6, BACK);
    for (const z of [8, 20, 32]) lb.box(lamp, 0.8, 0.2, 0.55, sx * GX, GY0 - 0.12, z);
  }
  for (const z of [-0.9, GA, BACK - 0.6]) { b.span(W, -GX - 0.8, GY1 + 3.4, z - 0.5, GX + 0.8, GY1 + 4.1, z + 0.5); for (const sx of [-1, 1]) b.span(W, sx * GX - 0.4, GY1, z - 0.4, sx * GX + 0.4, GY1 + 3.4, z + 0.4); }
  // the apex (an A-frame over the waterside legs) with its backstays down to the girders' end
  for (const sx of [-1, 1]) {
    b.strut(W, V(sx * 5.4, GY1, 0.3), V(sx * 2.4, AY, AZ - 0.4), 1.3);
    b.strut(W, V(sx * 5.4, GY1, GA - 4), V(sx * 2.4, AY, AZ + 1.0), 1.15);
    b.strut(D, V(sx * 2.4, AY + 0.4, AZ + 1.2), V(sx * GX, GY1 + 4.1, BACK - 1), 0.28);
  }
  b.span(W, -3.0, AY - 1.3, AZ - 1.2, 3.0, AY + 0.7, AZ + 1.8);
  lb.box(red, 0.45, 0.45, 0.45, 0, AY + 1.0, AZ + 0.3);
  // the machinery house on the backreach
  b.span(H, -6.6, GY1, GA + 8.5, 6.6, GY1 + 7.4, BACK - 0.4);
  b.span(D, -6.8, GY1 + 7.4, GA + 8.3, 6.8, GY1 + 7.8, BACK - 0.2);
  b.span(D, -6.62, GY1 + 2.0, GA + 10, 6.62, GY1 + 2.6, BACK - 2.5);
  b.mesh(root); lb.mesh(root, { cast: false });

  // the boom, hinged at the waterside legs: lowered, it carries the trolley out over the ship
  const boom = new THREE.Group(); boom.position.set(0, GY0, -0.9); root.add(boom);
  const bb = new K.Build(), bl = new K.Build(), TH = GY1 - GY0;
  for (const sx of [-1, 1]) {
    const gb = new K.GB();   // a girder that tapers toward the tip
    const x0 = sx * GX - 0.8, x1 = sx * GX + 0.8, zt = -OUT, ht = 2.3;
    const P = [V(x0, 0, 0), V(x1, 0, 0), V(x1, TH, 0), V(x0, TH, 0)], Q = [V(x0, TH - ht, zt), V(x1, TH - ht, zt), V(x1, TH, zt), V(x0, TH, zt)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; gb.quad(P[i], Q[i], Q[j], P[j]); }
    gb.quad(Q[0], Q[3], Q[2], Q[1]);
    bb.shape(gb, W);
    bb.span(D, sx * GX - 0.12, TH, zt, sx * GX + 0.12, TH + 0.16, 0);
    bb.span(Y, sx * (GX + 0.8), 0.9, zt + 1, sx * (GX + 1.9), 1.0, 0);
    bb.span(Y, sx * (GX + 1.86), 1.0, zt + 1, sx * (GX + 1.92), 2.1, 0);
    for (const z of [-10, -22, -34, -46, -58]) bl.box(lamp, 0.8, 0.2, 0.55, sx * GX, (TH - 2.3) * (-z / OUT) - 0.12, z);   // under the tapering girder
  }
  // arches over the trolley's path where the forestays pull, and the tip frame
  for (const z of [-34, -62]) { bb.span(W, -GX - 0.8, TH + 3.6, z - 0.5, GX + 0.8, TH + 4.3, z + 0.5); for (const sx of [-1, 1]) bb.span(W, sx * GX - 0.4, TH, z - 0.4, sx * GX + 0.4, TH + 3.6, z + 0.4); }
  bb.span(W, -GX - 0.8, TH - 2.3, -OUT - 0.7, GX + 0.8, TH, -OUT);
  bl.box(red, 0.4, 0.4, 0.4, 0, TH + 0.3, -OUT - 0.4);
  bb.mesh(boom); bl.mesh(boom, { cast: false });
  // forestays from the apex to the arches: they follow the boom
  const stayGeo = new THREE.BoxGeometry(0.26, 0.26, 1), stays = [];
  for (const sx of [-1, 1]) for (const z of [-34, -62]) { const o = member(stayGeo, D); root.add(o); stays.push({ o, a: V(sx * 2.4, AY - 0.6, AZ - 1.0), b: V(sx * GX, TH + 4.3, z) }); }

  // the trolley, with the operator's cab hung under it on the sea side
  const trolley = new THREE.Group(); root.add(trolley);
  const tb = new K.Build();
  tb.span(Y, -5.2, GY1 + 0.16, -4.4, 5.2, GY1 + 2.3, 4.4);
  tb.span(D, -5.3, GY1 + 2.3, -4.5, 5.3, GY1 + 2.5, 4.5);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tb.cyl(D, 0.42, 0.3, sx * GX, GY1 + 0.55, sz * 3.2, 'x', 12);
  tb.span(W, -0.35, GY0 - 1.0, -6.2, 0.35, GY1 + 0.2, -5.0);
  tb.span(W, -1.35, GY0 - 3.7, -7.3, 1.35, GY0 - 0.9, -4.2);
  tb.span(GLASS, -1.37, GY0 - 3.2, -7.32, 1.37, GY0 - 1.5, -4.18);
  tb.box(GLASS, 2.2, 0.05, 2.6, 0, GY0 - 3.72, -5.75);
  tb.mesh(trolley);
  // hoist ropes from the trolley's sheaves to the headblock
  const ropeGeo = new THREE.BoxGeometry(0.07, 1, 0.07), ropes = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const o = member(ropeGeo, ROPE); root.add(o); ropes.push({ o, sx, sz }); }
  // the spreader turned a quarter, its length along the quay: boxes lie fore and aft on the ship and on the tractors
  const sp = spreader(); sp.group.rotation.y = Math.PI / 2; root.add(sp.group);
  const slot = new THREE.Object3D(); slot.position.y = -K.CH; sp.group.add(slot);

  const LAMP = new THREE.Color('#fff1d6'), RED = new THREE.Color('#ff3a24');
  const api = {
    root, boom, trolley, spreader: sp, slot, stays, lampMat: lamp,
    state: { boom: 0, trolley: -30, hoist: 20, len: K.L20 },
    pose({ boom: up = 0, trolley: tz = -30, hoist = 20, len = K.L20 } = {}) {
      Object.assign(api.state, { boom: up, trolley: tz, hoist, len });
      const th = up * THREE.MathUtils.degToRad(78), c = Math.cos(th), s = Math.sin(th);
      boom.rotation.x = th;
      for (const st of stays) { _b.set(st.b.x, GY0 + st.b.y * c - st.b.z * s, -0.9 + st.b.y * s + st.b.z * c); setMember(st.o, st.a, _b, FWD); }
      trolley.position.z = tz;
      sp.group.position.set(0, hoist, tz); sp.len(len);
      for (const r of ropes) { _a.set(r.sx * 1.4, GY0 + 0.4, tz + r.sz * 0.95); _b.set(r.sx * 1.0, hoist + 2.1, tz + r.sz * 0.62); setMember(r.o, _a, _b, UP); }
    },
    lamps(k) { lamp.color.copy(LAMP).multiplyScalar(k); red.color.copy(RED).multiplyScalar(0.6 + k * 0.6); },
  };
  api.pose();
  return api;
}

// ---------------------------------------------------------------- rubber-tired gantry
// local frame: the span across x (rows), travel along z (bays), ground at y = 0. pose({ trolley x, hoist, len })
export const RTG = { span: 23.6, legZ: 3.6, girderY: [18.6, 20.6] };
export function rtg() {
  const root = new THREE.Group();
  const W = K.mat('#d8d8d0', 0.52, 0.32), Y = K.mat('#cf9f28', 0.5, 0.3), B = K.mat('#40566a', 0.6, 0.3), T = K.mat('#151515', 0.92, 0), D = DARK;
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff1d6', toneMapped: false });
  const S = RTG.span / 2, LZ = RTG.legZ, [H0, H1] = RTG.girderY;
  const b = new K.Build(), lb = new K.Build();
  for (const sx of [-1, 1]) {
    b.span(Y, sx * S - 0.65, 0.95, -5.9, sx * S + 0.65, 1.85, 5.9);
    for (const sz of [-1, 1]) for (const dz of [-0.82, 0.82]) { b.cyl(T, 0.72, 0.56, sx * S, 0.72, sz * 4.6 + dz, 'x', 18); b.cyl(D, 0.34, 0.58, sx * S, 0.72, sz * 4.6 + dz, 'x', 10); }
    for (const sz of [-1, 1]) b.span(W, sx * S - 0.55, 1.85, sz * LZ - 0.55, sx * S + 0.55, H0, sz * LZ + 0.55);
    b.span(W, sx * S - 0.45, 9.6, -LZ, sx * S + 0.45, 10.5, LZ);
    b.strut(W, V(sx * S, 1.85, -LZ + 0.4), V(sx * S, 9.6, LZ - 0.4), 0.45);
    b.strut(W, V(sx * S, 10.5, LZ - 0.4), V(sx * S, H0, -LZ + 0.4), 0.45);
    b.span(W, sx * S - 0.75, H0, -LZ - 0.75, sx * S + 0.75, H1, LZ + 0.75);
  }
  for (const sz of [-1, 1]) {
    b.span(W, -S - 1.4, H0, sz * LZ - 0.62, S + 1.4, H1, sz * LZ + 0.62);
    b.span(D, -S, H1, sz * LZ - 0.1, S, H1 + 0.14, sz * LZ + 0.1);
    for (const x of [-S * 0.5, 0, S * 0.5]) lb.box(lamp, 0.7, 0.18, 0.45, x, H0 - 0.1, sz * LZ);
  }
  // the e-house on the power side, its stair, and the boom-up light mast
  b.span(B, S + 0.8, 4.4, -2.8, S + 3.3, 8.2, 2.8); b.span(D, S + 0.7, 8.2, -2.9, S + 3.4, 8.45, 2.9);
  for (let i = 0; i < 6; i++) b.span(Y, S + 0.6, 1.85 + i * 1.1, -4.6 + i * 0.5, S + 1.4, 1.95 + i * 1.1, -4.0 + i * 0.5);
  b.mesh(root); lb.mesh(root, { cast: false });
  const trolley = new THREE.Group(); root.add(trolley);
  const tb = new K.Build();
  tb.span(Y, -2.5, H1 + 0.14, -LZ - 1.0, 2.5, H1 + 2.1, LZ + 1.0);
  tb.span(D, -2.6, H1 + 2.1, -LZ - 1.1, 2.6, H1 + 2.3, LZ + 1.1);
  tb.span(W, -0.3, H0 - 2.4, -LZ - 2.0, 0.3, H1 + 0.6, -LZ - 1.4);
  tb.span(W, -1.25, H0 - 2.9, -LZ - 3.6, 1.25, H0 - 0.4, -LZ - 1.4);
  tb.span(GLASS, -1.27, H0 - 2.5, -LZ - 3.62, 1.27, H0 - 1.0, -LZ - 1.38);
  tb.mesh(trolley);
  const ropeGeo = new THREE.BoxGeometry(0.06, 1, 0.06), ropes = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const o = member(ropeGeo, ROPE); root.add(o); ropes.push({ o, sx, sz }); }
  const sp = spreader(); root.add(sp.group);
  const slot = new THREE.Object3D(); slot.position.y = -K.CH; sp.group.add(slot);
  const LAMP = new THREE.Color('#fff1d6');
  const api = {
    root, trolley, spreader: sp, slot, lampMat: lamp,
    pose({ trolley: tx = 0, hoist = 12, len = K.L20 } = {}) {
      trolley.position.x = tx;
      sp.group.position.set(tx, hoist, 0); sp.len(len);
      for (const r of ropes) { _a.set(tx + r.sx * 0.9, H0 + 0.4, r.sz * 1.5); _b.set(tx + r.sx * 0.62, hoist + 2.1, r.sz * 1.0); setMember(r.o, _a, _b, UP); }
    },
    lamps(k) { lamp.color.copy(LAMP).multiplyScalar(k); },
  };
  api.pose();
  return api;
}

// a value on keyed curves: ks = [[t, v], ...], eased between keys (crane moves, hoists)
export function key(t, ks, e = (k) => k * k * (3 - 2 * k)) {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const [t0, a] = ks[i - 1], [t1, b] = ks[i]; return a + (b - a) * e((t - t0) / (t1 - t0)); }
  return ks[ks.length - 1][1];
}
