// Act I, the terminal as it works today: what each chapter stages, moves and labels, and where its camera looks. The
// copy (heads, lines, cards) stays in film.js. Every pose is a function of chapter time t and the clock, and each
// chapter's enter stages everything it uses, so any moment renders the same however it's reached.
import * as THREE from 'three';
import * as K from './kit.js';
import * as AI from './ai.js';
import { haul, carry } from './move.js';
import { key } from './cranes.js';
import { L, HERO, laneX, rtgRow, RTG_LANE, JOIN } from './sets/port.js';
import { V, cam, move, track, AERIAL, CRANE, YARD, CLOSE } from './shots.js';
import { billableDays, demurrageOn, money } from './clock.js';

const { ease, span, env } = AI;
// where a spreader's twistlocks sit on a box's top: on a cart or chassis, at pin height, at yard tier n
const ON_CART = K.CH + 1.34, PIN = K.CH + 2.0, TIER = (n) => (n + 1) * K.CH;
const LANE17 = L.lanes[2] - L.railZ[0], ROW2 = rtgRow(L.hero.row);
const _p = new THREE.Vector3();
// a point just over a box's top (boxes sit by their floor center), and a vehicle's place a little above its root
const over = (o, dy = 0.4) => o.position.clone().add(V(0, K.CH + dy, 0));
const at = (o, dy = 2) => o.position.clone().add(V(0, dy, 0));

// arc lengths on the routes, found once: where the tractor's route enters block 4C's lane, and where the dray's way out
// reaches z on its last leg north (the portals, the gate, the access road)
const memo = new Map();
const once = (k, f) => (memo.has(k) ? memo.get(k) : (memo.set(k, f()), memo.get(k)));
function sForZ(path, z, lo = 0) { let hi = path.length; for (let k = 0; k < 44; k++) { const m = (lo + hi) / 2; if (path.at(m).p.z < z) lo = m; else hi = m; } return hi; }
const laneIn = (P) => once('laneIn', () => sForZ(P.routes.utr, P.routes.utr.at(P.routes.utr.length).p.z - 0.05));
const outZ = (P, z) => once('out' + z, () => {
  const R = P.routes.out; let lo = R.length;
  while (lo > 0 && R.at(lo - 4).p.z > 405) lo -= 4;
  return sForZ(R, z, lo);
});

// ---------------------------------------------------------------- 0 title: night at the berth; the booms come down
export const title = {
  enter(S) { S.port.reset(); },
  act(t, S, ctx) {
    S.port.life(t, ctx, { boom: (c) => 1 - ease(span(t, 4 + c * 1.7, 9 + c * 1.7)) });
    S.port.tugsAt(ease(span(t, 2, 18)));
  },
  shots: [
    { t0: 0, t1: 10, cam: (t) => cam(move(t, 0, 10, [V(380, 150, -480), V(250, 110, -400)]), V(-40, 10, 40), 34, { ...AERIAL, shadow: [V(-30, 0, 0), 320] }) },
    { t0: 10, t1: 19.2, cam: (t) => cam(move(t, 10, 19.2, [V(60, 60, -170), V(20, 48, -150)]), V(-30, 14, -10), 36, { ...CRANE, shadow: [V(-30, 0, -10), 160] }) },
  ],
};

// ---------------------------------------------------------------- 1 berth: the lashing gang, then the berth at work
// the gang on the lashing bridge between bays 35 and 38, on its top platform, freeing the rods; the clock then races
// and the cranes work the ship down (life() runs the plan)
const LASHERS = [[-17, 0], [-12, 1.3], [-8, 2.6]];
export const berth = {
  enter(S) { S.port.reset(); },
  act(t, S, ctx) {
    const P = S.port;
    P.life(t, ctx);
    LASHERS.forEach(([z, ph], i) => (t < 8 ? P.crewPose(i, -26.05, 13.74, z, -Math.PI / 2, { reach: 0.3 + 0.3 * Math.sin(t * 2.2 + ph) }) : P.hideCrew(i)));
  },
  chips: [{ t0: 1.0, t1: 7.6, p: 'carrier', k: 'Discharge list', text: 'GLDU 260419 2', sub: 'Bay 35 · Row 06 · Tier 84', at: (S) => over(S.port.box) }],
  shots: [
    { t0: 0, t1: 8, cam: (t) => cam(move(t, 0, 8, [V(-25.4, 19.5, 1.5), V(-25.8, 18.5, -0.5)]), V(-26.6, 13.6, -13), 38, { ...CRANE, shadow: [V(-26, 12, -12), 30] }) },
    { t0: 8, t1: 24, cam: (t) => cam(move(t, 8, 24, [V(110, 95, 170), V(70, 80, 140)]), V(-40, 10, -20), 36, { ...AERIAL, shadow: [V(-40, 0, -10), 220] }) },
  ],
};

// ---------------------------------------------------------------- 2 discharge: crane 3 lifts the box onto a tractor
// down onto the box (locked by 6.0, the hook), up clear of the stacks, across to lane 17, down to pin height while two
// pin men pull the cones, down onto the cart (16.4, the handoff), and back out over the ship
function liftPose(t, hz, hh) {
  return {
    boom: 0, len: K.L20,
    trolley: key(t, [[7.4, hz], [10.8, LANE17], [18.4, LANE17], [22.6, hz]]),
    hoist: key(t, [[3.0, 30], [5.6, hh], [6.0, hh], [7.8, 35], [9.4, 35], [12.0, PIN], [15.2, PIN], [16.4, ON_CART], [16.6, ON_CART], [17.8, 30]]),
  };
}
// the pin men, one each side, at opposite ends of the box: [x, z, facing]
const PIN_MEN = [[-32.9, 18.85, Math.PI], [-27.1, 15.15, 0]];
export const discharge = {
  enter(S) { const P = S.port; P.reset(); P.utrRig.visible = true; },
  act(t, S, ctx) {
    const P = S.port, sQ = P.stops.quay;
    P.life(t, ctx, { crane3: false });
    P.heroSlot.updateWorldMatrix(true, false);
    P.sts.pose(liftPose(t, P.heroZ - L.railZ[0], _p.setFromMatrixPosition(P.heroSlot.matrixWorld).y + K.CH));
    // the tractor in along lane 17, waiting under the crane, then away with the box toward the yard
    haul(P.utr, P.cart, P.routes.utr, track(t, [[2.0, sQ - 70], [10.0, sQ], [17.6, sQ], [26.4, sQ + 66, 15]]));
    carry(P.box, t < 6.0 ? P.heroSlot : t < 16.4 ? P.sts.slot : P.cart.slot);
    // a cone from each corner of their end, reaching up under the hanging box
    PIN_MEN.forEach(([x, z, yaw], i) => {
      if (t < 11.0 || t >= 17.2) return P.hideCrew(3 + i);
      const d = i * 0.3, reach = Math.sin(Math.PI * span(t, 12.2 + d, 13.5 + d)) + Math.sin(Math.PI * span(t, 13.7 + d, 15.0 + d));
      P.crewPose(3 + i, x, 0, z, yaw, { reach: Math.max(0, reach) });
    });
  },
  chips: [
    { t0: 12.4, t1: 15.4, p: 'terminal', k: 'Pin men', text: 'Four cones, by hand', sub: 'about 20 seconds', at: (S) => over(S.port.box, 0.2) },
    { t0: 17.6, t1: 23.0, p: 'terminal', k: 'Yard tractor', text: 'Off to block 4C', sub: 'machine 2 · handoff 2', at: (S) => over(S.port.box) },
  ],
  shots: [
    { t0: 0, t1: 7.6, cam: (t, S) => cam(move(t, 0, 7.6, [V(-29.6, 27, -47), V(-29.6, 25.5, -44.5)]), V(-30, 13, -21.25).lerp(at(S.port.box, 1.3), 0.6), 40, { ...CRANE, shadow: [V(-30, 12, -24), 40] }) },
    { t0: 7.6, t1: 12.4, cam: (t, S) => cam(move(t, 7.6, 12.4, [V(-8, 6, 40), V(-10, 6.5, 38)]), at(S.port.box, 1.3), 42, { ...CRANE, shadow: [V(-28, 0, 10), 50] }) },
    { t0: 12.4, t1: 17.2, cam: (t) => cam(move(t, 12.4, 17.2, [V(-21, 2.2, 24), V(-21.6, 2.3, 23.4)]), V(-30, 2.5, 17), 44, { ...CLOSE, shadow: [V(-30, 0, 17), 16] }) },
    { t0: 17.2, t1: 26.4, cam: (t, S) => cam(V(4, 16, 58), at(S.port.utr.root), 34, { ...CRANE, shadow: [at(S.port.utr.root, 0), 70] }) },
  ],
};

// ---------------------------------------------------------------- 3 stack: up to block 4C, into the stack, buried
// the tractor comes up the central road and into the block's lane; the RTG takes the box off the cart and grounds it
// on tier 3 of row 2 (handoff at 10.8). As the clock races to evening two more tractors bring the boxes that go on top
const RTG_STACK = {
  hoist: [[7.2, 16], [8.6, ON_CART], [9.2, ON_CART], [9.9, 16.6], [10.4, 16.6], [10.8, TIER(2)], [11.0, TIER(2)], [11.4, 16], [12.6, 16], [13.3, ON_CART], [13.6, ON_CART], [14.3, 16.6], [14.8, 16.6], [15.4, TIER(3)], [15.6, TIER(3)], [16.0, 16], [16.6, 16], [17.0, ON_CART], [17.3, ON_CART], [17.9, 16.6], [18.4, 16.6], [19.0, TIER(4)], [19.2, TIER(4)], [19.7, 16]],
  trolley: [[9.9, RTG_LANE], [10.4, ROW2], [11.4, ROW2], [12.0, RTG_LANE], [14.3, RTG_LANE], [14.8, ROW2], [16.0, ROW2], [16.6, RTG_LANE], [17.9, RTG_LANE], [18.4, ROW2], [19.7, ROW2], [20.4, RTG_LANE]],
};
export const stack = {
  enter(S) { const P = S.port; P.reset(); P.utrRig.visible = true; },
  act(t, S, ctx) {
    const P = S.port, R = P.routes.utr, sY = P.stops.yard;
    P.life(t, ctx, { rtg3: false });
    haul(P.utr, P.cart, R, track(t, [[0, P.stops.quay + 66, 15], [4.6, laneIn(P) + 8, 22], [7.2, sY], [11.0, sY], [21.6, sY + 300, 30]]));
    P.rtg.root.position.x = HERO.x;
    P.rtg.pose({ trolley: key(t, RTG_STACK.trolley), hoist: key(t, RTG_STACK.hoist) });
    carry(P.box, t < 9.2 ? P.cart.slot : t < 10.8 ? P.rtg.slot : P.slots.hero);
    // tractors A and B (fleet copies 24 and 25), each with a box for the top of the stack
    const bring = (i, j, keys, tPick, tSet) => {
      const o = P.onTop[j]; o.visible = t >= keys[0][0];
      if (!o.visible) return P.hideUtr(i);
      P.utrPose(i, (tr, tl) => haul(tr, tl, R, track(t, keys)));
      carry(o, t < tPick ? P.utrSlot : t < tSet ? P.rtg.slot : P.slots.top[j]);
    };
    bring(24, 0, [[12.0, sY - 70, 30], [13.0, sY], [13.8, sY], [21.6, sY + 200, 30]], 13.6, 15.4);
    bring(25, 1, [[14.6, sY - 70, 30], [16.4, sY], [17.6, sY], [21.6, sY + 140, 30]], 17.3, 19.0);
  },
  chips: [
    { t0: 10.8, t1: 15.0, p: 'terminal', k: 'Block 4C', text: 'Tier 3 of 5', sub: 'grounded 14:43', at: (S) => over(S.port.box) },
    { t0: 19.2, t1: 21.6, p: 'warn', k: 'Two on top', text: 'Both must move first', sub: 'before ours can come out', at: (S) => over(S.port.onTop[1]) },
  ],
  shots: [
    { t0: 0, t1: 4.6, cam: (t, S) => { const q = at(S.port.utr.root, 0); return cam(q.clone().add(V(-38, 34, -30)), q.add(V(0, 2, 14)), 38, { ...AERIAL, shadow: [q, 90] }); } },
    { t0: 4.6, t1: 7.2, cam: (t) => cam(move(t, 4.6, 7.2, [V(-96, 13, 371), V(-93, 12.5, 369.5)]), V(-48, 3, 353), 38, { ...YARD, shadow: [V(-58, 0, 350), 60] }) },
    { t0: 7.2, t1: 12, cam: (t) => cam(move(t, 7.2, 12, [V(-38, 13, 373), V(-40, 14, 371)]), V(-59, 6, 346), 42, { ...YARD, shadow: [V(-59, 0, 347), 40] }) },
    { t0: 12, t1: 21.6, cam: (t) => cam(move(t, 12, 21.6, [V(-30, 27, 380), V(-37, 23, 373)]), V(-60, 7, 343), 38, { ...YARD, shadow: [V(-60, 0, 347), 50] }) },
  ],
};

// ---------------------------------------------------------------- 4 dwell: three days and nights, not moving
// an aerial orbit over block 4C while the clock (and the sky) runs three days; two neighbors past their Last Free Day
// glow with what they owe, worked out from the clock's tariff so the chips can't drift from it
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const owes = (n, b = billableDays(n).length) => ({ k: `Day ${n}`, text: `${money(demurrageOn(n))} owed`, sub: `${WORDS[b] ?? b} billable day${b === 1 ? '' : 's'} past free time` });
const OWE = [{ bay: L.hero.bay - 3, row: 0, ...owes(7) }, { bay: L.hero.bay + 2, row: 4, ...owes(10) }];
const owing = (S) => once('owing', () => OWE.map((o) => {
  const b = S.port.stackBox(o.bay, o.row) || { p: S.port.stackTop(o.bay, o.row).sub(V(0, K.CH, 0)), L: K.L20 };
  const g = AI.edges([b.L, K.CH, K.CW], { color: '#ff6a55', k: 2.4 }); g.position.copy(b.p); S.port.holo.add(g);
  return { ...o, g, top: b.p.clone().add(V(0, K.CH + 0.4, 0)) };
}));
export const dwell = {
  enter(S) {
    const P = S.port; P.reset();
    carry(P.box, P.slots.hero); P.onTop.forEach((o, j) => { o.visible = true; carry(o, P.slots.top[j]); });
    owing(S);
  },
  act(t, S, ctx) {
    S.port.life(t, ctx);
    for (const o of owing(S)) o.g.userData.set(env(t, 6.0, 26.0, 1.2) * 0.9);
  },
  chips: OWE.map((o, j) => ({ t0: 6.0 + j * 1.6, t1: 26.0, p: 'money', k: o.k, text: o.text, sub: o.sub, at: (S) => owing(S)[j].top })),
  shots: [{ t0: 0, t1: 28.8, cam: (t) => { const a = 2.3 + t * 0.028; return cam(V(-59 + 175 * Math.sin(a), 105 - t * 0.6, 341 + 175 * Math.cos(a)), V(-59, 4, 341), 34, { ...AERIAL, shadow: [V(-59, 0, 341), 200] }); } }],
};

// ---------------------------------------------------------------- 5 gate: the truck's visit
// the in-gate queue moves up a truck at a time (the first three drive on in turn); ours is fourth, clears the booth
// and drives to block 4C. The RTG digs out the box (two rehandles, 15.6 and 17.6) and sets it on the chassis (20.4);
// out on the inner road, through the radiation portal and OCR, and out of the gate at 27.6
// the booth truck drives on at LEAVE; the one behind moves up DRAW later, as the leaver pulls away, and each truck
// further back a BEAT after the one ahead, so the queue closes up like a real one and never runs into itself (bumpers
// at least 3.7 m apart). The second leaver is past shot 2's camera by the cut at 4.2; ours reaches the booth at 7.05
const LEAVE = [0.5, 2.45, 5.7, 9.6], DRAW = 0.35, BEAT = 0.2, UP = 1.0;
// slots truck n0 has moved up by t: in move j it goes from slot n0 - j to n0 - j - 1
const moved = (t, n0) => LEAVE.slice(0, Math.min(n0, 3)).reduce((a, t1, j) => { const t0 = t1 + DRAW + (n0 - j - 1) * BEAT; return a + ease(span(t, t0, t0 + UP)); }, 0);
function queued(t, n0, P) {
  if (n0 < LEAVE.length && t >= LEAVE[n0]) { const u = t - LEAVE[n0]; return P.queueS(0) + 18 * u * u / (u + 0.5); }
  return P.queueS(n0 - moved(t, n0));
}
const ROW = (r) => rtgRow(L.hero.row + r);
const RTG_DIG = {
  hoist: [[13.6, 16.6], [14.2, TIER(4)], [14.4, TIER(4)], [14.8, 16.6], [15.2, 16.6], [15.6, TIER(3)], [15.75, TIER(3)], [16.0, 13.5], [16.15, 13.5], [16.45, TIER(3)], [16.6, TIER(3)], [16.75, 11.6], [17.1, 11.6], [17.6, TIER(3)], [17.75, TIER(3)], [18.0, 11.0], [18.3, 11.0], [18.7, TIER(2)], [18.8, TIER(2)], [19.3, 16.6], [19.7, 16.6], [20.4, ON_CART], [20.55, ON_CART], [21.2, 16]],
  trolley: [[14.8, ROW(0)], [15.15, ROW(1)], [15.9, ROW(1)], [16.15, ROW(0)], [16.75, ROW(0)], [17.05, ROW(-1)], [18.0, ROW(-1)], [18.3, ROW(0)], [19.25, ROW(0)], [19.7, RTG_LANE]],
};
const outKeys = (P) => once('outKeys', () => [[20.4, P.stops.out], [24.0, outZ(P, 404)], [24.6, outZ(P, 408)], [25.4, outZ(P, 416)], [26.0, outZ(P, 436)], [27.6, outZ(P, 470)], [28.8, outZ(P, 490), 20]]);
export const gate = {
  enter(S) {
    const P = S.port; P.reset(); P.truckRig.visible = true;
    P.onTop.forEach((o) => { o.visible = true; });
  },
  act(t, S, ctx) {
    const P = S.port;
    P.life(t, ctx, { rtg3: false });
    // lane 2's queue: the booth truck and two more ahead of ours (they drive on), the rest behind
    P.lane2.forEach((i, k) => { const n0 = k < 3 ? k : k + 1; if (n0 < 3 && t >= 9.6) P.hideTruck(i); else P.queueAt(i, queued(t, n0, P)); });
    if (t < 20.4) haul(P.truck, P.chassis, P.routes.in, t < 9.6 ? queued(t, 3, P) : track(t, [[9.6, P.queueS(0)], [13.6, P.stops.truck]]));
    else haul(P.truck, P.chassis, P.routes.out, track(t, outKeys(P)));
    P.rtg.root.position.x = HERO.x;
    P.rtg.pose({ trolley: key(t, RTG_DIG.trolley), hoist: key(t, RTG_DIG.hoist) });
    carry(P.onTop[1], t < 14.4 ? P.slots.top[1] : t < 15.6 ? P.rtg.slot : P.slots.aside[1]);
    carry(P.onTop[0], t < 16.6 ? P.slots.top[0] : t < 17.6 ? P.rtg.slot : P.slots.aside[0]);
    carry(P.box, t < 18.8 ? P.slots.hero : t < 20.4 ? P.rtg.slot : P.chassis.slot);
  },
  chips: [
    { t0: 0.6, t1: 4.2, p: 'trucker', k: 'Our truck', text: 'Fourth in line', sub: 'appointment 21:00–22:00', at: (S) => at(S.port.truck.root, 4.6) },
    { t0: 14.4, t1: 16.2, p: 'warn', k: 'Rehandle 1 of 2', text: 'An extra move', sub: 'the top box set aside', at: (S) => over(S.port.onTop[1]) },
    { t0: 16.6, t1: 18.6, p: 'warn', k: 'Rehandle 2 of 2', text: 'Another', sub: 'now ours is on top', at: (S) => over(S.port.onTop[0]) },
    { t0: 24.2, t1: 26.2, p: 'cbp', k: 'CBP', text: 'Radiation portal monitor', sub: 'on the way out', at: () => V(laneX(L.gate.outLane), 6.4, 412) },
  ],
  shots: [
    { t0: 0, t1: 4.2, cam: (t) => cam(move(t, 0, 4.2, [V(84, 3.5, 600), V(84, 3.5, 560)]), V(74.5, 2, 480), 36, { ...YARD, shadow: [V(76, 0, 520), 80] }) },
    { t0: 4.2, t1: 9.6, cam: (t) => cam(move(t, 4.2, 9.6, [V(78.5, 3.2, 431), V(78.2, 3.0, 433)]), V(74.5, 2.4, 452), 40, { ...YARD, shadow: [V(75, 0, 450), 30] }) },
    { t0: 9.6, t1: 13.6, cam: (t, S) => { const q = at(S.port.truck.root, 0); return cam(q.clone().add(V(20, 26, 32)), q, 38, { ...AERIAL, shadow: [q, 60] }); } },
    { t0: 13.6, t1: 20.4, cam: (t) => cam(move(t, 13.6, 20.4, [V(-35, 22, 395), V(-38, 21, 392)]), V(-59, 8, 345), 40, { ...YARD, shadow: [V(-59, 0, 350), 45] }) },
    { t0: 20.4, t1: 24, cam: (t, S) => { const q = at(S.port.truck.root, 0); return cam(q.clone().add(V(-30, 64, -56)), q, 38, { ...AERIAL, shadow: [q, 90] }); } },
    { t0: 24, t1: 25.8, cam: (t, S) => cam(move(t, 24, 25.8, [V(124, 12, 390), V(122, 11.4, 393)]), V(105.5, 3, 420).lerp(at(S.port.truck.root, 2.4), 0.6), 38, { ...YARD, shadow: [V(106, 0, 415), 40] }) },
    { t0: 25.8, t1: 28.8, cam: (t, S) => cam(move(t, 25.8, 28.8, [V(106.3, 3.4, 404), V(106.1, 3.7, 409)]), V(105.5, 3, 470).lerp(at(S.port.truck.root, 2.4), 0.5), 44, { ...YARD, shadow: [V(106, 0, 440), 40] }) },
  ],
};

// ---------------------------------------------------------------- 6 recap: out of the gate and into the traffic
// the dray leaves the gate at 20 m/s and brakes into the back of its lane's stop-and-go (traffic.js), then holds its place
// JOIN.gap m behind the last vehicle there as the clock runs on: free of the yard, stuck on the road. Its front closes
// on that place C(t) along a cubic that starts at its speed and lands on C with no step in speed, never past it
const FRONT = 6.58;   // the dray's front bumper, ahead of its rear tandem
function joinFront(t, T0, P) {
  const C = (u) => P.traffic.behind(L.gate.outLane, T0 + u, JOIN.gap), h0 = 490 + FRONT, G = C(0) - h0, m0 = 20 - (C(0.05) - C(0)) / 0.05, tj = 2 * G / m0;
  if (t >= tj) return C(t);
  const x = t / tj, x2 = x * x, x3 = x2 * x;
  return C(t) - (2 * x3 - 3 * x2 + 1) * G + (x3 - 2 * x2 + x) * tj * m0;
}
export const recap = {
  enter(S) { const P = S.port; P.reset(); P.truckRig.visible = true; },
  act(t, S, ctx) {
    const P = S.port;
    P.life(t, ctx);
    // the way out runs straight up lane 7 from well before z 490, so arc length goes with z there
    haul(P.truck, P.chassis, P.routes.out, outZ(P, 490) + joinFront(t, ctx.T - t, P) - FRONT - 490);
    carry(P.box, P.chassis.slot);
  },
  shots: [{ t0: 0, t1: 12, cam: (t, S) => { const q = at(S.port.truck.root, 0); return cam(q.clone().add(V(-140, 120 + t * 4, -150)), q.clone().add(V(0, 2, 30)), 36, { ...AERIAL, shadow: [q, 200] }); } }],
};
