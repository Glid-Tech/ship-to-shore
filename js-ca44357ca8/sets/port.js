// The container terminal, as one set: the ship at the berth under five ship-to-shore cranes, the yard of RTG blocks, the
// gate with its truck queue, the on-dock rail and the port rail lead, the terminals next door and the city beyond. Meters;
// x runs along the quay, +z is inland, the quay deck is y = 0 and the harbor's water line is y = -4.5. The many copies
// (cranes, gantries, tractors, trucks, masts, portals, people) are instanced from one posed template each (K.Fleet), so
// the whole port stays near a couple of hundred draw calls. The hero's own machines are separate objects the chapters
// pose. The terminal also keeps working on its own: life() takes the berth's cranes through the discharge plan (each deck
// slot comes off at its minute and later goes back on as an export), lifts bay 38's hatch cover and works the yard's
// gantries, all from the clock's minutes and film time, so any moment shows the same however it is reached.
import * as THREE from 'three';
import * as K from '../kit.js';
import * as F from '../fleet.js';
import { makeWater } from '../water.js';
import { containerShip, rowZ } from '../ship.js';
import { stsCrane, rtg, key } from '../cranes.js';
import { makeTrain } from '../train.js';
import { haul, carry } from '../move.js';
import { buildTraffic } from '../traffic.js';
import { CUES, STARTS } from '../cues.js';

export const WATER_Y = -4.5;
// where things are; film.js reads these
export const L = {
  quayZ: 0, apronZ: 45, landZ: 2600,
  // port side to, bow toward -x, so that Bay 35 lies under crane 3 (x -30)
  ship: { x: -6.05, z: -27.5, loa: 366, beam: 51 },
  cranes: [-150, -90, -30, 30, 90], heroCrane: 2, railZ: [3, 33.5],
  // tractor lanes under the cranes; the hero's tractor (and Stōrm) use lane 17, the others 12.5
  lanes: [8, 12.5, 17, 21.5, 26],
  // RTG blocks: 38 twenty-foot bays along x by 6 rows across z, five high; the gantry straddles the rows and a truck lane
  // on their +z side (its center sits rtg m inland of the block's; the lane's center sits lane m inland)
  blocks: { rows: 6, tiers: 5, bays: 38, pitchX: 6.5, pitchZ: 2.85, z: [80, 117.5, 155, 192.5, 230, 267.5, 305, 342.5], x: [-160, 150], rtg: 2.0, lane: 10.9 },
  // the import box's yard slot: block 7, the one nearest the gate (import stacks usually sit landside), west side
  hero: { block: 7, side: 0, bay: 34, row: 2, tier: 2 },
  // yard roads: northbound up the central road at x 0; the inner road between yard and gate, westbound at z 382 and
  // eastbound at z 398
  roads: { north: 0, west: 382, east: 398 },
  // the gate: in-lanes (inbound, heading -z) on the west half, out-lanes on the east; the queue backs up the access road
  // from the booths (a truck's rear axle at z 451.6 puts its cab at the window), one truck every 21 m
  gate: { z0: 425, z1: 470, x: 90, inLanes: 6, outLanes: 4, pitch: 6.2, booth: 451.6, slot: 21, inLane: 2, outLane: 7 },
  // the lead's center (x, z): off the east track, round to x 160, through the pad and inland (Stōrm's road joins it)
  rail: { onDock: [318, 326, 334], leadX: 160, pad: [392, 422], lead: [[334, 50], [334, 300], [322, 336], [268, 362], [196, 375], [165, 388], [160, 404], [160, 600], [160, 1400]] },
  next: { cranes: [-470, -530, -590, 470, 530, 590], blocks: [-500, 520] },
  // the minute crane 3 hooks the box (the same in both acts: it's the same call)
  hook: 780,
};
// the center of gate lane i (in-lanes 0..5, then out-lanes)
export const laneX = (i) => L.gate.x - (L.gate.inLanes + L.gate.outLanes) * L.gate.pitch / 2 + (i + 0.5) * L.gate.pitch;

// the yard: block b's slot (bay, row, tier) as a floor-center point; bays run along x, rows across z
export function slot(b, side, bay, row, tier) {
  const B = L.blocks, x0 = B.x[side] - (B.bays - 1) * B.pitchX / 2, z0 = B.z[b] - (B.rows - 1) * B.pitchZ / 2;
  return new THREE.Vector3(x0 + bay * B.pitchX, tier * K.CH, z0 + row * B.pitchZ);
}
// where an RTG stands to work a bay of a block (its local x spans the rows, so it turns a quarter)
export const rtgAt = (b, side, bay) => new THREE.Vector3(slot(b, side, bay, 0, 0).x, 0, L.blocks.z[b] + L.blocks.rtg);
// the trolley offset (RTG local x) that puts its spreader over a row, and over the block's truck lane
export const rtgRow = (row) => -(L.blocks.rows - 1) * L.blocks.pitchZ / 2 + row * L.blocks.pitchZ - L.blocks.rtg;
export const RTG_LANE = L.blocks.lane - L.blocks.rtg;
export const laneZ = (b) => L.blocks.z[b] + L.blocks.lane;
// a yard slot as a carrier slot for move.carry (boxes lie along x)
export function yardSlot(b, side, bay, row, tier) {
  const o = new THREE.Object3D(); o.position.copy(slot(b, side, bay, row, tier)); o.rotation.y = Math.PI / 2; o.updateMatrixWorld(true); return o;
}
// the hero's bay (x), its block's truck lane (z) and where that block's gantry stands (z)
export const HERO = { x: slot(L.hero.block, L.hero.side, L.hero.bay, 0, 0).x, laneZ: laneZ(L.hero.block), rtgZ: L.blocks.z[L.hero.block] + L.blocks.rtg };

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const line = (x0, z0, x1, z1) => new K.Path([V(x0, 0, z0), V((x0 + x1) / 2, 0, (z0 + z1) / 2), V(x1, 0, z1)]);
// a path through points [x, z], with points along long straights so the spline keeps them straight
export function route(pts, step = 18) {
  const P = pts.map(([x, z]) => V(x, 0, z)), out = [P[0]];
  for (let i = 1; i < P.length; i++) { const n = Math.floor(P[i - 1].distanceTo(P[i]) / step); for (let j = 1; j < n; j++) out.push(P[i - 1].clone().lerp(P[i], j / n)); out.push(P[i]); }
  return new K.Path(out);
}
// corners rounded at r: each interior point becomes two, r back along the way in and r on along the way out
export function round(pts, r) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, z] = pts[i], [x0, z0] = pts[i - 1], [x1, z1] = pts[i + 1], d0 = Math.hypot(x0 - x, z0 - z), d1 = Math.hypot(x1 - x, z1 - z);
    out.push([x + (x0 - x) * r / d0, z + (z0 - z) * r / d0], [x + (x1 - x) * r / d1, z + (z1 - z) * r / d1]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// a tractor and trailer parked at (x, z) facing yaw, the trailer straight behind
function park(tr, tl, x, z, yaw) { const dx = Math.sin(yaw), dz = Math.cos(yaw); haul(tr, tl, line(x - dx * 60, z - dz * 60, x + dx * 20, z + dz * 20), 60); }
// a single box with its own paint (the stacked-on-top boxes and the like)
export function looseBox(color, len = K.L20) {
  const m = new THREE.Mesh(K.containerGeo(len), new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.6, metalness: 0.2 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}
// the number of sorted values at or below v
const upper = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m + 1; else hi = m; } return lo; };
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// one move of a ship-to-shore crane at phase u (0..1), starting and ending high over the lane: out to the ship, down, up
// with the box (latched 0.45), back, down onto the tractor's cart and let go (0.93), up. Run backward it's a load
export function workCycle(u, tzShip, hShip, tzLane, hLane = K.CH + 1.34, high = 34) {
  const hoist = key(u, [[0, high], [0.3, high], [0.42, hShip], [0.48, hShip], [0.6, high], [0.82, high], [0.9, hLane], [0.95, hLane], [1, high]]);
  const trolley = key(u, [[0, tzLane], [0.06, tzLane], [0.3, tzShip], [0.6, tzShip], [0.82, tzLane], [1, tzLane]]);
  return { trolley, hoist, carrying: u >= 0.45 && u < 0.93 };
}
// the dray joins the back of the outbound traffic in its out-lane in the recap: a gap behind the tail it holds, and how
// far up the road that place is when the recap begins
export const JOIN = { gap: 3.5, ahead: 55 };
// cab colors; none darker than a mid navy, or it reads as a black hole at night under the gate canopy
const TRUCKS = ['#e3e3de', '#9b1c1c', '#36639a', '#5a6168', '#c9c9c4', '#6b7378', '#b8552a', '#4d7a49', '#ece9e0', '#8a3343'];

export function buildPort() {
  const world = new THREE.Group(), holo = new THREE.Group();
  const add = (o, parent = world) => (parent.add(o), o);
  const rnd = K.mulberry(41), pick = (a) => a[Math.floor(rnd() * a.length)];
  const lampFns = [], lampMats = [], solos = [];
  const one = (root) => { const s = K.solo(root); add(s.group); solos.push(s); return root; };
  const dim = (m) => { if (!m.userData.base) m.userData.base = m.color.clone(); lampMats.push(m); return m; };
  // a box material a fleet (or a solo) tints per copy
  const tintBox = () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff', roughness: 0.6, metalness: 0.2 }); m.userData.tint = 'box'; return m; };
  const boxOf = (geo, m) => { const b = new THREE.Mesh(geo, m); b.castShadow = b.receiveShadow = true; return b; };
  // a box on a spreader (20' or 40', shown while it carries one), tinted per copy; returns show(len or null)
  const hang = (at) => {
    const m = tintBox(), b = [K.L20, K.L40].map((len) => { const o = boxOf(K.containerGeoLow(len), m); o.visible = false; at.add(o); return [len, o]; });
    return (len) => b.forEach(([l, o]) => { o.visible = l === len; });
  };
  const _q = new THREE.Vector3(), slotX = (o) => { o.updateWorldMatrix(true, false); return _q.setFromMatrixPosition(o.matrixWorld).x; };
  const color = () => pick(K.BOX_COLORS);
  const B = L.blocks, H = L.hero, G = L.gate, RL = L.rail;

  // ---------------------------------------------------------------- land, quay and water
  const W = 4200;
  // the land starts where the apron ends, edge to edge: laid one over the other a centimeter apart, the two traded pixels
  // along the dock in the long shots
  const land = add(new THREE.Mesh(new THREE.PlaneGeometry(W, L.landZ - L.apronZ).rotateX(-Math.PI / 2), K.groundMat('asphalt')));
  land.position.set(0, 0, (L.apronZ + L.landZ) / 2); land.receiveShadow = true;
  const apron = add(new THREE.Mesh(new THREE.PlaneGeometry(W, L.apronZ).rotateX(-Math.PI / 2), K.groundMat('concrete')));
  apron.position.set(0, 0, L.apronZ / 2); apron.receiveShadow = true;
  const wall = add(new THREE.Mesh(new THREE.BoxGeometry(W, 7, 1.2), K.mat('#6d6a63', 0.92)));
  wall.position.set(0, -3.5, -0.6); wall.receiveShadow = true;
  {
    // fenders along the face, bollards along the edge, the crane rails
    const q = new K.Build(), rub = K.mat('#1b1c1d', 0.9), iron = K.mat('#2e3134', 0.55, 0.5), railM = K.mat('#5a5652', 0.4, 0.7);
    for (let x = -700; x <= 700; x += 20) q.box(rub, 2.2, 2.6, 1.0, x, -2.2, -1.5);
    for (let x = -690; x <= 690; x += 30) { q.cyl(iron, 0.32, 0.7, x, 0.35, 1.0, 'y', 10); q.cyl(iron, 0.42, 0.12, x, 0.72, 1.0, 'y', 10); }
    for (const z of L.railZ) for (const d of [-0.4, 0.4]) q.span(railM, -700, 0, z + d - 0.04, 700, 0.1, z + d + 0.04);
    q.mesh(world);
  }
  const water = add(makeWater({ y: WATER_Y }));
  water.position.z = -14000;
  const shore = add(new THREE.Mesh(new THREE.PlaneGeometry(12000, 2400).rotateX(-Math.PI / 2), K.groundMat('dirt')));
  shore.position.set(0, -2, -4200); shore.receiveShadow = true;

  // ---------------------------------------------------------------- the ship and its mooring lines
  const ship = containerShip();
  ship.root.position.set(L.ship.x, WATER_Y, L.ship.z); ship.root.rotation.y = Math.PI;
  add(ship.root); lampFns.push(ship.lamps);
  ship.root.updateMatrixWorld(true);
  // the hero's place aboard, as a carrier slot (the box copies it, the ship never parents it)
  const heroSlot = new THREE.Object3D(); ship.slotAt(35, 6, 84, heroSlot.position); heroSlot.rotation.y = Math.PI / 2; ship.root.add(heroSlot);
  {
    const ropes = new K.Build(), rope = K.mat('#d8cfb4', 0.8), shipW = (x, y, z) => ship.root.localToWorld(V(x, y, z));
    const lines = [[160, 15, -24, -18], [150, 15, -24, 8], [120, 14, -25, 32], [-150, 14, -25, -8], [-165, 15, -24, 20], [-170, 15, -22, 48]];
    for (const [lx, ly, lz, dx] of lines) { const a = shipW(lx, ly, lz), b = V(a.x + dx, 0.7, 1.0); ropes.strut(rope, a, b, 0.09); }
    ropes.mesh(world, { cast: false });
  }

  // ---------------------------------------------------------------- the discharge plan
  // when each deck slot comes off (minutes since all fast) and goes back on as an export. The cranes split the ship into
  // runs of bays and each works its run bay by bay, a bay's top tier first and from the sea side in, a move every
  // 2.4 min from 05:00; after an hour's pause it loads them back in the mirror order (last off, first on). Crane 3 starts
  // at 03:30 on bay 38's port side, lifts that hatch cover, works bay 35 down to the hero box (it hooks it at minute 780:
  // the chapters do that lift), then the rest of its bays; in the mirror order the cover goes back on before bay 38's
  // port side is loaded
  // a crane is 28.8 m over its bogies and 40' bays two apart are 28 m, so neighbors never work them at once, and the two
  // tractors under each crane but 3 share lane 12.5. The others go west to east from 05:00, except crane 2, which takes
  // bay 30 before bay 26 (it's off 30 before crane 3 comes to bay 33), and crane 4, which starts on bay 50 at 05:20 and
  // comes back for 46 while crane 3 is on bays 35 and 33. The late start is for the tractors: on time, crane 4 would
  // reach bay 53 while crane 5 is still on bay 62, 31 m apart, and their rigs would run 6.5 m into each other (rigs
  // need 37.5 m between cranes). Cranes stay 31 m apart or more (2.2 m between bogies), tractors at least 1.4 m
  const ORDER = [null, [18, 22, 30, 26], null, [50, 53, 46, 55, 58], null], LATE = [0, 0, 0, 20, 0];
  const kOf = (bay) => Math.floor((bay - 1) / 4), zoneOf = (k) => (k <= 3 ? 0 : k <= 7 ? 1 : k <= 10 ? 2 : k <= 14 ? 3 : 4);
  const wx = (s) => L.ship.x - s.x, wz = (s) => L.ship.z - rowZ(s.row), floorY = (s) => WATER_Y + s.m.elements[13];
  const topFirst = (a, b) => b.tier - a.tier || wz(a) - wz(b);
  const heroZ = L.ship.z - rowZ(6), HATCH = [245, 436], START = 210, STEP = 2.4;
  const timeline = (list, m0, m1) => list.forEach((s, i) => { s.dm = m0 + (m1 - m0) * i / list.length; });
  const moves = [], runs = [];
  let E3 = 0;
  for (let c = 0; c < L.cranes.length; c++) {
    const zone = ship.slots.filter((s) => zoneOf(kOf(s.bay)) === c);
    let list;
    if (c === L.heroCrane) {
      const port38 = zone.filter((s) => s.bay === 38 && rowZ(s.row) < -8.6).sort(topFirst);
      const before = zone.filter((s) => s.bay === 35 && (s.tier > 84 || (s.tier === 84 && wz(s) < heroZ))).sort(topFirst);
      const rest = zone.filter((s) => !port38.includes(s) && !before.includes(s)).sort((a, b) => Math.abs(wx(a) + 30) - Math.abs(wx(b) + 30) || topFirst(a, b));
      timeline(port38, START - 90, HATCH[0]); timeline(before, HATCH[1] + 20, L.hook - 5); timeline(rest, L.hook + 7, L.hook + 7 + STEP * rest.length);
      list = [...port38, ...before, ...rest];
    } else {
      const rank = (s) => (ORDER[c] ? ORDER[c].indexOf(s.bay) : wx(s)), t0 = START + LATE[c];
      list = zone.sort((a, b) => rank(a) - rank(b) || topFirst(a, b));
      timeline(list, t0, t0 + STEP * list.length);
    }
    const E = list[list.length - 1].dm + 60;
    for (const s of list) s.lm = 2 * E - s.dm;
    const P = [...list.map((s) => ({ m: s.dm, s, load: false })), ...list.map((s) => ({ m: s.lm, s, load: true }))];
    if (c === L.heroCrane) {
      // markers, not moves: the hatch cover's lift (off, and back on) and the hero box, which the chapters lift
      E3 = E;
      const hatch = { x: ship.hatchHome.x, mark: true };
      P.push({ m: HATCH[1], s: hatch }, { m: 2 * E - HATCH[1], s: hatch }, { m: L.hook, s: { x: heroSlot.position.x, mark: true, hero: true } });
    }
    P.sort((a, b) => a.m - b.m); P.at = P.map((v) => v.m);
    // where the crane stands: over its moves' bay, gantrying to the next over the eight minutes before that one's first
    const X = []; for (let k = 1; k < P.length; k++) if (wx(P[k].s) !== wx(P[k - 1].s)) X.push({ m: P[k].m, a: wx(P[k - 1].s), b: wx(P[k].s) });
    X.at = X.map((v) => v.m); X.last = wx(P[P.length - 1].s);
    moves.push(P); runs.push(X);
  }
  const events = ship.slots.flatMap((s) => [s.dm, s.lm]).sort((a, b) => a - b);
  let deckAt = -1;
  // the deck at minute m: what's off and not yet back on is hidden (redrawn only when that changes)
  function deck(m) { const i = upper(events, m); if (i === deckAt) return; deckAt = i; ship.work((s) => m >= s.dm && m < s.lm); }

  // bay 38's port hatch cover: crane 3 lifts it off between minutes 245 and 436 and sets it on the quay behind the legs,
  // and puts it back in the mirror order. Its group's origin is the cover's top at its inboard edge: the center sits 0.6
  // below and 7.65 along (in the ship's frame, which faces the other way)
  const hatchHome = ship.root.localToWorld(ship.hatchHome.clone().add(V(0, -0.6, 7.65))), hatchQuay = V(hatchHome.x, 0.65, 43), _h = new THREE.Vector3();
  function hatchAt(m) {
    const mm = m > E3 ? 2 * E3 - m : m, u = THREE.MathUtils.clamp((mm - HATCH[0]) / (HATCH[1] - HATCH[0]), 0, 1);
    const c = V(hatchHome.x, key(u, [[0.2, hatchHome.y], [0.34, 20], [0.7, 20], [0.86, hatchQuay.y]]), key(u, [[0.34, hatchHome.z], [0.7, hatchQuay.z]]));
    ship.hatch.position.copy(ship.root.worldToLocal(_h.copy(c).add(V(0, 0.6, 7.65))));
    return { u, c };
  }

  // ---------------------------------------------------------------- the ship-to-shore cranes: the hero's, then the rest
  const IDLE = { trolley: 20, hoist: 30 }, CYCLE = 6, laneOf = (c) => (c === L.heroCrane ? L.lanes[2] : L.lanes[1]);
  const sts = stsCrane(), stsHang = hang(sts.slot);
  sts.root.position.set(L.cranes[L.heroCrane], 0, L.railZ[0]); one(sts.root); lampFns.push(sts.lamps);
  const stsT = stsCrane(), stsTHang = hang(stsT.slot), stsX = L.cranes.filter((_, i) => i !== L.heroCrane).concat(L.next.cranes);
  const stsFleet = new K.Fleet(stsT.root, stsX.length); add(stsFleet.group); lampFns.push(stsT.lamps);
  // copy i of the other cranes (the berth's four, then the neighbors'): a pose, its place on the rails, its box if any
  const cranePose = (i, pose, x = stsX[i], box = null) => { stsT.root.position.set(x, 0, L.railZ[0]); stsT.pose(pose); stsTHang(box && box.L); stsFleet.write(i, box ? { box: box.color } : null); };
  stsX.forEach((x, i) => cranePose(i, Math.abs(x) < 300 ? { boom: 0, ...IDLE } : { boom: 1, trolley: 22, hoist: 34 }));
  // the berth's cranes at work. Each makes a move every 6 s of film time (a cycle, phased per crane). Cycle n works the
  // move due next at the minute it began (never before the chapter began, T0), so the trolley only retargets over the
  // lane; a crane with nothing due within ten minutes waits, and one that's done raises its boom
  function craneX(c, m) { const X = runs[c], i = upper(X.at, m); if (i >= X.length) return X.last; const r = X[i]; return THREE.MathUtils.lerp(r.a, r.b, sstep((m - r.m + 8) / 8)); }
  function cycleMove(c, n, T0, now = false) {
    const Tn = (n - c * 0.37) * CYCLE;
    if (Tn < T0 && !now) return null;
    const m = clockMin(Math.max(T0, Tn)), P = moves[c], M = P[upper(P.at, m)];
    return M && !M.s.mark && M.m - m <= 10 ? M : null;
  }
  let clockMin = () => 0;
  // crane c at film time T: where it stands, its pose, the box on its spreader and the one on its tractor's cart
  function craneAt(c, T, T0, boom) {
    const m = clockMin(T), P = moves[c], last = P[P.length - 1].m, x = craneX(c, m);
    if (m > last) boom = Math.max(boom, sstep((m - last) / 30));
    const f = T / CYCLE + c * 0.37, n = Math.floor(f), u0 = f - n, M = boom > 0 ? null : cycleMove(c, n, T0, true);
    let pose = { boom, ...IDLE }, box = null, cart = null;
    if (M) {
      const s = M.s, w = workCycle(M.load ? 1 - u0 : u0, wz(s) - L.railZ[0], floorY(s) + K.CH, laneOf(c) - L.railZ[0]);
      pose = { boom, trolley: w.trolley, hoist: w.hoist, len: s.L };
      if (w.carrying) box = s;
      if (M.load ? u0 < 0.07 : u0 >= 0.93) cart = s;
    } else if (boom <= 0 && P[Math.min(upper(P.at, m), P.length - 1)].s.hero) pose = { boom, trolley: heroZ - L.railZ[0], hoist: 30 };
    // a box set down last cycle waits on the cart a while; the next load's arrives before the crane comes for it
    if (!cart && !(M && M.load) && u0 < 0.3) { const A = cycleMove(c, n - 1, T0); if (A && !A.load) cart = A.s; }
    if (!cart && !(M && !M.load) && u0 >= 0.7) { const A = cycleMove(c, n + 1, T0); if (A && A.load) cart = A.s; }
    return { x, pose, box, cart };
  }
  // crane 3 on bay 38's hatch cover: down onto it, lift, across to the quay, down, let go (backward, it puts it back)
  function craneOnHatch(h) {
    const top0 = hatchHome.y + 0.6, z = h.c.z - L.railZ[0];
    const hoist = h.u < 0.2 ? key(h.u, [[0, 30], [0.16, top0]]) : h.u < 0.9 ? h.c.y + 0.6 : key(h.u, [[0.9, hatchQuay.y + 0.6], [1, 30]]);
    return { x: hatchHome.x, pose: { boom: 0, trolley: z, hoist, len: K.L40 }, box: null, cart: null };
  }

  // ---------------------------------------------------------------- the yard: blocks of boxes, five high at most
  const near = [], far = [], next = [];
  const height = (b, side, bay, row) => THREE.MathUtils.clamp(Math.round(3.2 + 1.3 * Math.sin(bay * 0.41 + b * 1.7 + side * 2.3) + 0.7 * Math.sin(row * 1.1 + bay * 0.23 + b) + (rnd() - 0.5) * 1.8), 0, B.tiers);
  for (let b = 0; b < B.z.length; b++) for (let side = 0; side < 2; side++) for (let bay = 0; bay < B.bays; bay += 2) {
    const heroBlock = b === H.block && side === H.side, heroPair = heroBlock && (bay === H.bay || bay + 1 === H.bay);
    const forty = !heroPair && rnd() < 0.55, list = heroBlock && Math.abs(bay - H.bay) <= 6 ? near : far;
    for (let row = 0; row < B.rows; row++) {
      if (forty) { const h = height(b, side, bay, row); for (let t = 0; t < h; t++) { const p = slot(b, side, bay, row, t); p.x += B.pitchX / 2; list.push({ p, yaw: Math.PI / 2, L: K.L40, color: color() }); } }
      else for (const by of [bay, bay + 1]) {
        let h = height(b, side, by, row);
        // the hero's stack holds two boxes under it (the hero and what lands on it are actors); its neighbors leave room
        if (heroBlock && by === H.bay) h = row === H.row ? H.tier : Math.abs(row - H.row) === 1 ? 3 : h;
        for (let t = 0; t < h; t++) list.push({ p: slot(b, side, by, row, t), yaw: Math.PI / 2, color: color() });
      }
    }
  }
  // the terminals next door: their stacks, no detail
  for (const cx of L.next.blocks) for (let b = 0; b < 7; b++) for (let bay = 0; bay < 30; bay++) for (let row = 0; row < 6; row++) {
    const h = height(b + 3, 1, bay, row); for (let t = 0; t < h; t++) next.push({ p: V(cx - 97.5 + bay * 6.5, t * K.CH, B.z[b] - 7.125 + row * 2.85), yaw: Math.PI / 2, color: color() });
  }
  add(K.containerField(near));
  add(K.containerField(far, { low: true, shadows: true }));
  add(K.containerField(next, { low: true }));
  // the top box of a stack near the hero's ({ p: its floor center, L }, or null), and that stack's top center
  const stackBox = (bay, row) => { const p = slot(H.block, H.side, bay, row, 0); let top = null; for (const it of near) if (Math.abs(it.p.x - p.x) < 3.4 && Math.abs(it.p.z - p.z) < 0.5 && (!top || it.p.y > top.p.y)) top = it; return top && { p: top.p, L: top.L || K.L20 }; };
  const stackTop = (bay, row) => { const b = stackBox(bay, row), p = slot(H.block, H.side, bay, row, 0); return b ? b.p.clone().add(V(0, K.CH, 0)) : p; };

  // ---------------------------------------------------------------- the RTGs: the hero's, and one in every other block
  const rtgH = rtg(), rtgHHang = hang(rtgH.slot); rtgH.root.rotation.y = -Math.PI / 2; rtgH.root.position.copy(rtgAt(H.block, H.side, H.bay)); rtgH.pose({ trolley: RTG_LANE, hoist: 14 });
  one(rtgH.root); lampFns.push(rtgH.lamps);
  const rtgT = rtg(), rtgTHang = hang(rtgT.slot); rtgT.root.rotation.y = -Math.PI / 2;
  const rtgSpots = [];
  for (let b = 0; b < B.z.length; b++) for (let side = 0; side < 2; side++) if (!(b === H.block && side === H.side)) rtgSpots.push([b, side, 6 + ((b * 13 + side * 7) % 26)]);
  const rtgFleet = new K.Fleet(rtgT.root, rtgSpots.length); add(rtgFleet.group); lampFns.push(rtgT.lamps);
  // a working gantry: along its block over the hours, and on film time taking a box off a row and down to the lane
  const rtgWork = (i, m, T) => {
    const f = T / 5 + i * 0.29, u = f - Math.floor(f), r = (i * 5) % 6;
    return {
      dx: 13 * Math.sin(m / 83 + i * 1.7),
      pose: { trolley: key(u, [[0, rtgRow(r)], [0.35, rtgRow(r)], [0.55, RTG_LANE], [0.85, RTG_LANE], [1, rtgRow(r)]]), hoist: key(u, [[0, 16], [0.15, 5 * K.CH - 0.4], [0.25, 16], [0.6, 16], [0.7, K.CH + 1.34], [0.78, 16]]) },
      box: u >= 0.15 && u < 0.7 ? K.BOX_COLORS[(Math.floor(f) * 7 + i * 3) % K.BOX_COLORS.length] : null,
    };
  };
  const rtgPose = (i, m, T) => { const [b, side, bay] = rtgSpots[i], w = rtgWork(i, m, T); rtgT.root.position.copy(rtgAt(b, side, bay)); rtgT.root.position.x += w.dx; rtgT.pose(w.pose); rtgTHang(w.box && K.L20); rtgFleet.write(i, w.box ? { box: w.box } : null); };
  rtgSpots.forEach((_, i) => rtgPose(i, 0, 0));
  // the hero's gantry when no chapter is using it: working its block east of the hero's bay
  const rtgHomeX = (m) => HERO.x + 9 + 12 * Math.sin(m / 70);

  // ---------------------------------------------------------------- yard tractors with their carts, some loaded
  const [uT, cT] = F.lowDetail(() => [F.utr(), F.bombCart()]), uRig = new THREE.Group(), uTint = tintBox();
  const uBox = new Map([K.L20, K.L40].map((len) => [len, boxOf(K.containerGeoLow(len), uTint)]));
  uRig.add(uT.root, cT.root, ...uBox.values());
  const utrFleet = new K.Fleet(uRig, 26); add(utrFleet.group); lampFns.push(uT.lamps, cT.lamps);
  // copy i placed by place(tractor, cart), carrying box ({ L, color }) or nothing
  const utrPose = (i, place, box = null) => { place(uT, cT); for (const [len, o] of uBox) { o.visible = !!box && box.L === len; if (o.visible) carry(o, cT.slot); } utrFleet.write(i, box ? { box: box.color } : null); };
  // copies 0..7: the tractor each of the berth's other cranes is serving (its cart under the spreader) and the next in
  // line; 23: crane 3's (lane 17); all heading east and moved with their crane by life(). 24 and 25 are the stack
  // chapter's; the rest are parked along the quay road and in the yard's roads
  const cartBack = (() => { park(uT, cT, 0, 0, Math.PI / 2); return -slotX(cT.slot); })();
  function underCrane(c, x, box = null) {
    const hero = c === L.heroCrane, j = c < L.heroCrane ? c : c - 1, at = (dx) => (tr, tl) => park(tr, tl, x + cartBack + dx, laneOf(c), Math.PI / 2);
    utrPose(hero ? 23 : 2 * j, at(0), box);
    if (!hero) utrPose(2 * j + 1, at(-21));
  }
  L.cranes.forEach((x, c) => underCrane(c, x));
  {
    let i = 8;
    const parked = (x, z, yaw, p) => utrPose(i++, (tr, tl) => park(tr, tl, x, z, yaw), rnd() < p ? { L: rnd() < 0.35 ? K.L40 : K.L20, color: color() } : null);
    for (const [x, z, yaw] of [[-210, 52, 1], [-120, 58, -1], [-60, 52, 1], [10, 58, -1], [60, 52, 1], [140, 58, -1], [210, 52, 1]]) parked(x, z, yaw * Math.PI / 2, 0.6);
    for (const [x, z, yaw] of [[-250, 99, Math.PI / 2], [-90, 136, -Math.PI / 2], [-28, 120, 0], [9, 160, Math.PI], [80, 174, Math.PI / 2], [200, 99, -Math.PI / 2], [-150, 212, -Math.PI / 2], [120, 249, Math.PI / 2]]) parked(x, z, yaw, 0.5);
  }

  // ---------------------------------------------------------------- the gate: canopy, booths, lane islands, portals
  const nLanes = G.inLanes + G.outLanes, gx0 = G.x - nLanes * G.pitch / 2, gx1 = G.x + nLanes * G.pitch / 2;
  {
    const g = new K.Build(), roof = K.mat('#d9dcd8', 0.6, 0.2), post = K.mat('#8d9296', 0.5, 0.5), curb = K.mat('#b9b5aa', 0.85), booth = K.mat('#e7e4da', 0.6), glass = K.mat('#20303a', 0.1, 0.8), yellow = K.mat('#d6b02a', 0.6, 0.2);
    g.span(roof, gx0 - 2, 7.0, 441, gx1 + 2, 7.6, 457);
    for (let i = 0; i <= nLanes; i++) {
      const x = gx0 + i * G.pitch;
      for (const z of [443, 455]) g.span(post, x - 0.2, 0, z - 0.2, x + 0.2, 7.0, z + 0.2);
      g.span(curb, x - 0.6, 0, 430, x + 0.6, 0.2, 466);
      if (i > 0 && i < nLanes) { g.span(booth, x - 0.55, 0.2, 446, x + 0.55, 2.8, 452); g.span(glass, x - 0.57, 1.3, 446.5, x + 0.57, 2.4, 451.5); g.span(yellow, x - 0.3, 0.2, 431, x + 0.3, 1.1, 431.6); }
    }
    g.mesh(world);
    // in-lanes get an OCR portal before the booths, out-lanes a radiation portal monitor and then an OCR portal
    const ocr = K.ocrPortal({ w: G.pitch - 1.2 }), ocrFleet = new K.Fleet(ocr, nLanes); add(ocrFleet.group); dim(ocr.userData.lamp);
    for (let i = 0; i < nLanes; i++) { ocr.position.set(laneX(i), 0, i < G.inLanes ? 466 : 433); ocrFleet.write(i); }
    const mon = K.rpm({ w: G.pitch - 1.4 }), rpmFleet = new K.Fleet(mon, G.outLanes); add(rpmFleet.group); dim(mon.userData.lamp);
    for (let j = 0; j < G.outLanes; j++) { mon.position.set(laneX(G.inLanes + j), 0, 412); rpmFleet.write(j); }
  }
  // the access road out of the gate, ten lanes
  const road = add(new THREE.Mesh(K.ribbon(line(G.x, G.z1 - 4, G.x, L.landZ), gx1 - gx0, { y: 0.02, step: 20 }), K.overlay(K.roadMat({ lanes: nLanes, width: gx1 - gx0 }))));
  road.receiveShadow = true;

  // ---------------------------------------------------------------- routes: the hero's tractor, and the dray's visit
  const LZ = HERO.laneZ, R = L.roads;
  const routes = {
    // east along lane 17 under the cranes, up the central road, west along block 7's lane and on past the yard
    utr: route(round([[-210, L.lanes[2]], [R.north, L.lanes[2]], [R.north, LZ], [-400, LZ]], 12)),
    // in-lane 2 from the queue, through the booth, west on the inner road, down into block 7's lane
    in: route(round([[laneX(G.inLane), 780], [laneX(G.inLane), R.west], [5, R.west], [-30, LZ], [-260, LZ]], 14)),
    // on west out of the lane, round to the inner road eastbound, out through lane 7 and up the access road
    out: route([[-20, LZ], [-104, LZ], ...[1, 2, 3].map((k) => [-104 - 22.3 * Math.sin(k * Math.PI / 4), (LZ + R.east) / 2 - 22.3 * Math.cos(k * Math.PI / 4)]), [-104, R.east], ...round([[-60, R.east], [laneX(G.outLane), R.east], [laneX(G.outLane), 2700]], 12).slice(1)]),
  };

  // ---------------------------------------------------------------- dray trucks: the gate queue, the out-lanes, the yard
  const [dT, chT] = F.lowDetail(() => [F.dray({ color: '#ffffff', tint: 'cab' }), F.chassis20()]), tRig = new THREE.Group();
  const tBox = boxOf(K.containerGeoLow(K.L20), tintBox());
  tRig.add(dT.root, chT.root, tBox);
  const truckFleet = new K.Fleet(tRig, 56); add(truckFleet.group); lampFns.push(dT.lamps, chT.lamps);
  // copy i placed by place(truck, chassis), its cab in that color, carrying a 20' box of that color (or nothing)
  const truckPose = (i, place, cab, box = null) => { place(dT, chT); tBox.visible = !!box; if (box) carry(tBox, chT.slot); truckFleet.write(i, box ? { cab, box } : { cab }); };
  // the queue: in-lane trucks at slots back from the booth (slot 0; fractions are trucks moving up), heading -z; a slot's
  // arc length on its lane's path (each starts at z 780)
  const queueS = (n) => 780 - (G.booth + G.slot * n + 8 * THREE.MathUtils.clamp(n, 0, 1));
  const lanePath = [0, 1, 2, 3].map((l) => (l === G.inLane ? routes.in : line(laneX(l), 780, laneX(l), 300)));
  const truckHome = [], lane2 = [];
  {
    [11, 10, 9, 7].forEach((n, lane) => { for (let k = 0; k < n; k++) { if (lane === G.inLane) lane2.push(truckHome.length); truckHome.push(['q', lane, k + 1 + (rnd() - 0.5) * 0.14, pick(TRUCKS), rnd() < 0.4 ? color() : null]); } });
    for (let lane = 0; lane < 4; lane++) { if (lane === G.inLane) lane2.unshift(truckHome.length); truckHome.push(['q', lane, 0, pick(TRUCKS), rnd() < 0.4 ? color() : null]); }
    for (const [lane, z] of [[6, 424], [8, 452], [9, 505], [9, 470], [6, 560]]) truckHome.push(['p', laneX(lane), z, 0, pick(TRUCKS), color()]);
    for (const [b, side, bay] of [[0, 1, 20], [3, 0, 8], [5, 1, 30], [1, 0, 28]]) { const p = rtgAt(b, side, bay); truckHome.push(['p', p.x, laneZ(b), Math.PI / 2, pick(TRUCKS), rnd() < 0.5 ? color() : null]); }
  }
  // a queued truck at slot n of its in-lane, or anywhere along that lane's way in (arc length s)
  const queueAt = (i, s) => { const h = truckHome[i]; truckPose(i, (tr, tl) => haul(tr, tl, lanePath[h[1]], s), h[3], h[4]); };
  const truckQueued = (i, lane, n, cab, box) => truckPose(i, (tr, tl) => haul(tr, tl, lanePath[lane], queueS(n)), cab, box);
  const truckRest = (i) => { const h = truckHome[i]; if (h[0] === 'q') truckQueued(i, h[1], h[2], h[3], h[4]); else truckPose(i, (tr, tl) => park(tr, tl, h[1], h[2], h[3]), h[4], h[5]); };
  truckHome.forEach((_, i) => truckRest(i));

  // ---------------------------------------------------------------- traffic on the access road (traffic.js)
  // inbound, the jam stands from 5 m behind each in-lane's queue (lane 2's as the gate chapter lines it up, ours fourth)
  // back to the edge of the land; in-lanes 4 and 5 have no queue at the gate, and jam further back. Outbound, stop and go
  // in all four lanes, each tail clear of the trucks parked in the out-lanes; lane 7's set so that when the recap begins
  // a follower JOIN.gap m behind it is JOIN.ahead m up the road from the dray (whose front is then at z 496.58)
  const tailSlot = (l) => Math.max(l === G.inLane ? 10 : 0, ...truckHome.filter((h) => h[0] === 'q' && h[1] === l).map((h) => h[2]));
  const inFrom = (l) => (l < 4 ? G.booth + 8 + G.slot * tailSlot(l) + 6.6 + 5 : [690, 712][l - 4]);
  const GO = { 6: { P: 21, f: 0.6, v: 2.6, ph: 4 }, 7: { P: 24, f: 0.62, v: 2.4, ph: 11 }, 8: { P: 19, f: 0.55, v: 2.8, ph: 2 }, 9: { P: 26, f: 0.66, v: 2.3, ph: 17 } };
  const recapT = STARTS[CUES.findIndex((c) => c.id === 'recap')];
  const traffic = buildTraffic({
    end: L.landZ,
    lanes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => (l < G.inLanes
      ? { x: laneX(l), dir: -1, from: inFrom(l), trucks: 3 }
      : { x: laneX(l), dir: 1, go: GO[l], trucks: 6, ...(l === G.outLane ? { meet: { T: recapT, z: 496.58 + JOIN.ahead, gap: JOIN.gap } } : { from: { 6: 600, 8: 500, 9: 545 }[l] }) })),
  });
  add(traffic.group); lampFns.push(traffic.lamps);

  // ---------------------------------------------------------------- rail: on-dock tracks with a train, the port lead
  const rails = add(new THREE.Group());
  const dockPaths = RL.onDock.map((x) => line(x, 50, x, 330));
  dockPaths.forEach((p, i) => { if (i < 2) rails.add(K.makeTrack(p, { tieStep: 0.75, step: 3 })); });
  // the lead: off the east track, round to x 160, through the pad (street track, where Stōrm mounts) and inland
  const lead = new K.Path(RL.lead.map(([x, z]) => V(x, 0, z)));
  const sAt = (z) => { let lo = 0, hi = lead.length; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (lead.at(m).p.z < z) lo = m; else hi = m; } return lo; };
  const pad0 = sAt(RL.pad[0]), pad1 = sAt(RL.pad[1]);
  rails.add(K.makeTrack(lead, { tieStep: 0.75, step: 3, s1: pad0 }), K.makeTrack(lead, { embedded: true, step: 2, s0: pad0, s1: pad1 }), K.makeTrack(lead, { tieStep: 0.75, step: 6, s0: pad1 }));
  { const pad = new THREE.Mesh(new THREE.PlaneGeometry(14, RL.pad[1] - RL.pad[0] + 6).rotateX(-Math.PI / 2), K.overlay(K.groundMat('concrete'))); pad.position.set(RL.leadX, 0.012, (RL.pad[0] + RL.pad[1]) / 2); pad.receiveShadow = true; rails.add(pad); }
  // the parked train fits its track: two locomotives and ten well cars (259 m) from z 58 to its head at z 317, short of
  // where the lead closes within 5 m of track 1 (track 1's arc length is z - 50)
  const train = makeTrain({ cars: 10, seed: 9 }); rails.add(train.group); train.place(dockPaths[1], 317 - 50);
  K.freeze(rails);   // the parked train and the laid track never move

  // ---------------------------------------------------------------- high-mast lights over the quay and the yard
  const mast = K.lightTower(), mastFleet = new K.Fleet(mast, 64); add(mastFleet.group); dim(mast.userData.lamp);
  {
    let i = 0;
    const put = (x, z, yaw = 0) => { mast.position.set(x, 0, z); mast.rotation.y = yaw; mastFleet.write(i++); };
    // behind the quay road; between the blocks, clear of the central road; next door; along the access road
    for (let x = -280; x <= 280; x += 80) put(x, 64, Math.PI);
    for (let k = 0; k < B.z.length - 1; k++) for (const x of [-292, -160, -40, 32, 150, 282]) put(x, (B.z[k] + B.z[k + 1]) / 2 + 1, k % 2 ? 0 : Math.PI);
    for (const x of [-500, 520]) for (const z of [60, 150, 240]) put(x, z);
    for (const z of [480, 560]) put(gx0 - 8, z, Math.PI / 2);
  }

  // ---------------------------------------------------------------- tugs, the city inland and across the harbor
  const tugT = F.tug(), tugFleet = new K.Fleet(tugT.root, 2); add(tugFleet.group); lampFns.push(tugT.lamps);
  const tugPose = (i, x, z, yaw) => { tugT.root.position.set(x, WATER_Y, z); tugT.root.rotation.y = yaw; tugFleet.write(i); };
  // the tugs k of the way through backing off (0 at the bow and the stern, 1 well clear)
  const TUGS = [[-215, -62, -330, -230, Math.PI * 0.6, Math.PI * 0.85], [195, -66, 300, -250, -Math.PI * 0.35, -Math.PI * 0.15]];
  const tugsAt = (k) => TUGS.forEach(([x0, z0, x1, z1, a0, a1], i) => tugPose(i, THREE.MathUtils.lerp(x0, x1, k), THREE.MathUtils.lerp(z0, z1, k), THREE.MathUtils.lerp(a0, a1, k)));
  tugsAt(1);
  {
    // a block's whole footprint stays clear of the access road (plus its shoulders) and the rail lead; the draws are made
    // either way, so the seeded stream after the city doesn't shift
    const city = [], free = (x) => !(Math.abs(x - G.x) < 60 || Math.abs(x - RL.leadX) < 20);
    const clear = (x, w) => Math.abs(x - G.x) > w / 2 + (gx1 - gx0) / 2 + 12 && Math.abs(x - RL.leadX) > w / 2 + 14;
    for (let k = 0; k < 140; k++) {
      const x = -1900 + rnd() * 3800, z = 650 + rnd() * 1800; if (!free(x)) continue;
      const w = 60 + rnd() * 150, d = 50 + rnd() * 90, h = 9 + rnd() * 7, color = pick(['#8c8a84', '#9a958a', '#7d7f80', '#a7a294', '#6f716f']);
      if (clear(x, w)) city.push({ p: V(x, 0, z), w, h, d, color });
    }
    for (let k = 0; k < 46; k++) { const x = -1350 + rnd() * 700, z = 2150 + rnd() * 380; city.push({ p: V(x, 0, z), w: 24 + rnd() * 30, h: 40 + rnd() * rnd() * 170, d: 24 + rnd() * 30, color: pick(['#5d6670', '#76808a', '#4a525a', '#8a9098']) }); }
    for (let k = 0; k < 90; k++) { const x = -4000 + rnd() * 8000, z = -3250 - rnd() * 600; city.push({ p: V(x, -2, z), w: 50 + rnd() * 160, h: 10 + rnd() * (rnd() < 0.1 ? 90 : 18), d: 40 + rnd() * 90, color: pick(['#6c6e6a', '#7a7a74', '#5f6466']) }); }
    add(K.cityBlocks(city, { lit: 0.3 }));
  }

  // ---------------------------------------------------------------- people: lashers and pin men, one instanced crew
  const crewT = F.worker(), crewFleet = new K.Fleet(crewT.root, 6); add(crewFleet.group);
  const crewPose = (i, x, y, z, yaw, pose = {}) => { crewT.root.position.set(x, y, z); crewT.root.rotation.set(0, yaw, 0); crewT.pose(pose); crewFleet.write(i); };

  // ---------------------------------------------------------------- the hero's own machines (the chapters stage them)
  const box = K.heroBox(); add(box);
  const onTop = [looseBox('#2c4c6e'), looseBox('#7d2a22')]; onTop.forEach((o) => add(o));
  const utr = F.utr(), cart = F.bombCart(), utrRig = new THREE.Group(); utrRig.add(utr.root, cart.root); one(utrRig);
  const truck = F.dray({ color: '#d9822b' }), chassis = F.chassis20(), truckRig = new THREE.Group(); truckRig.add(truck.root, chassis.root); one(truckRig);
  const storm = F.storm(); one(storm.root);
  lampFns.push(utr.lamps, cart.lamps, truck.lamps, chassis.lamps, storm.lamps);

  // where each rig stops: the arc length on its route at which its box slot sits at world x = target
  const solve = (place, o, s0, target) => { place(s0); const a = slotX(o); place(s0 + 1); const b = slotX(o); return s0 + (target - a) / (b - a); };
  const placeUtr = (s) => haul(utr, cart, routes.utr, s), placeTruck = (s) => haul(truck, chassis, routes.in, s);
  const stops = {
    quay: solve(placeUtr, cart.slot, 170, L.cranes[L.heroCrane]),
    yard: solve(placeUtr, cart.slot, routes.utr.length - 190, HERO.x),
    truck: solve(placeTruck, chassis.slot, routes.in.length - 190, HERO.x),
  };
  // the truck's stop as an arc length on the way out (the two routes share block 7's lane, heading west)
  {
    placeTruck(stops.truck); const xr = truck.root.position.x, s0 = -20 - xr;
    haul(truck, chassis, routes.out, s0); stops.out = s0 + (truck.root.position.x - xr);
  }

  // the yard slots the hero's stack uses: the hero's, the two that land on it, and where the dig-out sets those aside
  const ys = (row, tier) => yardSlot(H.block, H.side, H.bay, row, tier);
  const slots = { hero: ys(H.row, H.tier), top: [ys(H.row, H.tier + 1), ys(H.row, H.tier + 2)], aside: [ys(H.row - 1, H.tier + 1), ys(H.row + 1, H.tier + 1)] };

  const api = {
    world, holo, L, ship, heroSlot, sts, stsHang, rtg: rtgH, rtgHang: rtgHHang, box, onTop, utr, cart, utrRig, truck, chassis, truckRig, storm, train, lead,
    routes, stops, slots, stackBox, stackTop, hatchHome, heroZ, utrSlot: cT.slot, traffic,
    cranePose, utrPose, truckPose, truckQueued, truckRest, queueAt, lane2, queueS, crewPose, tugsAt, rtgHomeX,
    hideUtr: (i) => utrFleet.hide(i), hideTruck: (i) => truckFleet.hide(i), hideCrew: (i) => crewFleet.hide(i),
    // back to how the terminal stands when no chapter is using anything: every port chapter's enter calls this first
    reset() {
      for (const i of [23, 24, 25]) utrFleet.hide(i);
      for (const i of lane2) truckRest(i);
      for (let i = 0; i < 6; i++) crewFleet.hide(i);
      tugsAt(1);
      carry(box, heroSlot); box.visible = true;
      onTop.forEach((o, j) => { carry(o, slots.top[j]); o.visible = false; });
      utrRig.visible = truckRig.visible = storm.root.visible = false;
      stsHang(null); sts.root.userData.tints = null; sts.root.position.x = L.cranes[L.heroCrane];
      rtgHHang(null); rtgH.root.userData.tints = null; rtgH.root.position.x = HERO.x; rtgH.pose({ trolley: RTG_LANE, hoist: 14 });
    },
    // the terminal at work at chapter time t: the deck, the hatch, the berth's cranes and their tractors, the yard's
    // gantries. A chapter that poses crane 3 or the hero's gantry itself says so; boom (a number, or one per crane
    // index) raises the booms
    life(t, ctx, { crane3 = true, rtg3 = true, boom = 0 } = {}) {
      const T = ctx.T, T0 = T - t, m = ctx.tm.min;
      clockMin = ctx.clock.minAt;
      deck(m);
      const h = hatchAt(m);
      for (let c = 0; c < L.cranes.length; c++) {
        const hero = c === L.heroCrane;
        if (hero && !crane3) continue;
        const bm = typeof boom === 'function' ? boom(c) : boom;
        const w = hero && h.u > 0 && h.u < 1 && bm <= 0 ? craneOnHatch(h) : craneAt(c, T, T0, bm);
        if (hero) { sts.root.position.x = w.x; sts.pose(w.pose); stsHang(w.box && w.box.L); sts.root.userData.tints = w.box ? { box: w.box.color } : null; }
        else cranePose(c < L.heroCrane ? c : c - 1, w.pose, w.x, w.box);
        underCrane(c, w.x, w.cart);
      }
      for (let i = 0; i < rtgSpots.length; i++) rtgPose(i, m, T);
      if (rtg3) { const w = rtgWork(rtgSpots.length, m, T); rtgH.root.position.x = rtgHomeX(m); rtgH.pose(w.pose); rtgHHang(w.box && K.L20); rtgH.root.userData.tints = w.box ? { box: w.box } : null; }
    },
    lamps(k) { for (const f of lampFns) f(k); for (const m of lampMats) m.color.copy(m.userData.base).multiplyScalar(k); },
    frame(T) { water.userData.set(T); traffic.at(T); for (const s of solos) s.sync(); },
  };
  api.reset();
  return api;
}
