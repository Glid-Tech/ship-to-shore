// Act II, the same call with Glīd: what each chapter stages, moves and labels, and where its camera looks. The copy
// (heads, lines, cards) stays in film.js. EZRA-1SIX's plan is drawn in the world in its pillars' colors: Stōrm's road to
// the rail pad and the track authority on Port Lead 1 (Conductor), crane 3's predicted lift and the gate queue Stōrm
// skips (Sentinel), what the cameras read (Optimizer). Every pose is a function of chapter time t and the clock, and
// each chapter's enter stages everything it uses, so any moment renders the same however it's reached.
import * as THREE from 'three';
import * as K from './kit.js';
import * as AI from './ai.js';
import { STORM, RADEN } from './fleet.js';
import { drive, rail, carry } from './move.js';
import { key } from './cranes.js';
import { L, route, round } from './sets/port.js';
import { TL, sOf } from './sets/transload.js';
import { V, cam, move, track, AERIAL, CRANE, YARD, CLOSE } from './shots.js';

const { ease, span, env } = AI;
const billboard = (o, camera) => o.quaternion.copy(camera.quaternion);
// where the spreader's twistlocks sit on the box: on Stōrm's deck, and at pin height for the cones
const ON_STORM = K.CH + STORM.deck + 0.06, PIN = K.CH + 2.0, LANE17 = L.lanes[2] - L.railZ[0];
const _p = new THREE.Vector3();
const over = (o, dy = 0.4) => o.position.clone().add(V(0, K.CH + dy, 0));
const at = (o, dy = 2) => o.position.clone().add(V(0, dy, 0));
// a ground glow seen from high up needs a little height to win the depth test against the asphalt (about 0.2 m from
// 600 m away), so it rises with the camera and lies flat in close shots
const lift = (camera, ...os) => { for (const o of os) o.position.y = Math.min(0.4, camera.position.y / 900); };
const memo = new Map();
const once = (k, f) => (memo.has(k) ? memo.get(k) : (memo.set(k, f()), memo.get(k)));
// the arc length s in [lo, hi] at which f(s) reaches v (f increasing)
function solve(f, lo, hi, v) { for (let k = 0; k < 48; k++) { const m = (lo + hi) / 2; if (f(m) < v) lo = m; else hi = m; } return (lo + hi) / 2; }

// Stōrm's road in the port: in along lane 17 under the cranes, up the central road and east on the inner road, then a
// 9 m turn onto the rail pad that comes out tangent to Port Lead 1, and on along the lead's own center. So where it
// stops on the pad its rail gear comes down on the rails, and it leaves the pad on rail from the same pose
const R = L.roads, RL = L.rail, PAD_Z = 413;
const ROAD = (() => {
  const lead = new K.Path(RL.lead.map(([x, z]) => V(x, 0, z))), r = 9, z0 = solve((s) => lead.at(s).p.z, 0, lead.length, R.east);
  // the turn ends on the lead at sj, where a 9 m arc tangent to it there starts tangent to the inner road
  const sj = solve((s) => { const f = lead.at(s); return f.p.z + r * Math.sin(f.yaw) - r; }, z0, z0 + 40, R.east), f = lead.at(sj);
  const cx = f.p.x - r * Math.cos(f.yaw), cz = R.east + r;
  const pts = route(round([[-210, L.lanes[2]], [R.north, L.lanes[2]], [R.north, R.east], [cx, R.east]], 9)).curve.points;
  for (let i = 1; i < 8; i++) { const a = Math.PI / 2 + (f.yaw - Math.PI / 2) * i / 8; pts.push(V(cx + r * Math.cos(a), 0, cz - r * Math.sin(a))); }
  for (let s = sj; s < sj + 40; s += 2) pts.push(lead.at(s).p.clone());
  return new K.Path(pts);
})();
// the stops, found once: under crane 3 (its box slot at the crane's x), on the pad (on the road, then on the lead)
const stops = (P) => once('stops', () => {
  const st = P.storm, slotX = (s) => { drive(st, ROAD, s); st.slot.updateWorldMatrix(true, false); return _p.setFromMatrixPosition(st.slot.matrixWorld).x; };
  const crane = solve(slotX, 100, 260, L.cranes[L.heroCrane]);
  const pad = solve((s) => (drive(st, ROAD, s), st.root.position.z), ROAD.length - 80, ROAD.length - 1, PAD_Z);
  const lead = solve((s) => (rail(st, P.lead, s), st.root.position.z), 300, P.lead.length, PAD_Z);
  const leadZ = (z) => solve((s) => P.lead.at(s).p.z, lead, P.lead.length, z);
  return { crane, pad, lead, gate: leadZ(470), run: leadZ(650) };
});
// past the pad the lead is ballasted: Stōrm rides up onto the railheads as its rear wheelset leaves the street track
const rideY = (P, s) => K.RAIL_TOP * ease(span(P.lead.at(s).p.z, RL.pad[1] + 3, RL.pad[1] + 9));

// the lead as the authority's glow follows it: on the pad's street track at the ground, past it on the ties, just under
// the railheads (ballast would hide it at ground level)
function glowPath(lead, s0) {
  const pts = [], z1 = RL.pad[1];
  for (let s = s0; s < lead.length; s += 4) { const p = lead.at(s).p.clone(); p.y = 0.04 + (K.RAIL_TOP - 0.15) * ease(span(p.z, z1 + 1, z1 + 6)); pts.push(p); }
  return new K.Path(pts);
}
// the plan's marks in the port's intelligence layer, made once: the road and the track authority (Conductor), crane 3's
// predicted lift (Sentinel), the gate queue Stōrm skips (Sentinel), the cameras' sweep and readout (Optimizer)
const marks = (S) => once('marks', () => {
  const P = S.port, h = P.holo, s = stops(P), add = (o) => (h.add(o), o);
  const qLen = P.queueS(0) - 2;
  return {
    road: add(AI.routeLine(ROAD, { color: 'conductor', width: 6, s0: s.crane, s1: s.pad + 6, k: 3, core: 4 })),
    lead: add(AI.routeLine(glowPath(P.lead, s.lead - 4), { color: 'conductor', width: 6, y: 0, k: 3, core: 4 })),
    ring: add(AI.ring(9, { color: 'sentinel', segs: 30 })),
    beam: add(AI.beam(2.2, 46, { color: 'sentinel' })),
    queue: add(AI.predictionBand(P.routes.in, 0, qLen, 25, 25, { color: 'sentinel', y: 0.4 })),
    cv: add(AI.brackets([K.CW + 0.6, K.CH + 0.5, K.L20 + 0.6], { color: 'optimizer' })),
    scan: add(AI.scanPlane(3.2, 3.4, { color: 'optimizer' })),
    read: add(AI.readout('GLDU 260419 2', { color: 'optimizer', w: 2.6, h: 0.48 })),
    ahead: add(AI.scanPlane(12, 6.5, { color: 'optimizer', grid: 8 })),
  };
});

// ---------------------------------------------------------------- 6 plan: the same night, a plan before the ship ties up
// the clock races to 14:25 again while the plan draws itself over the port; Stōrm rolls into lane 17 by 14:20
export const plan = {
  enter(S) { const P = S.port; P.reset(); marks(S); },
  act(t, S, ctx) {
    const P = S.port, M = marks(S), s = stops(P), st = P.storm;
    P.life(t, ctx);
    if (t >= 14.4) P.hideUtr(23);        // crane 3's own tractor gives lane 17 to Stōrm
    P.box.updateWorldMatrix(true, false);
    M.ring.position.copy(P.box.position).add(V(0, K.CH + 0.6, 0)); M.ring.userData.set(env(t, 6.6, 19.0, 0.6) * 0.9, ctx.T);
    M.beam.position.copy(P.box.position).add(V(0, K.CH, 0)); M.beam.userData.set(env(t, 6.6, 19.0, 0.6) * 0.7, ctx.T, ease(span(t, 6.6, 8.0)));
    M.road.userData.set(M.road.userData.len * ease(span(t, 9.2, 11.0)), env(t, 9.2, 19.0, 0.5), ctx.T);
    M.lead.userData.set(M.lead.userData.len * ease(span(t, 9.8, 12.4)), env(t, 9.8, 19.0, 0.5), ctx.T);
    lift(ctx.camera, M.road, M.lead);
    st.root.visible = t >= 14.4;
    if (st.root.visible) { drive(st, ROAD, track(t, [[14.4, s.crane - 16, 7], [16.8, s.crane]])); st.gear(0); }   // stopped by 14:11
  },
  chips: [
    { t0: 6.8, t1: 12.8, p: 'sentinel', k: 'Crane 3 · Bay 35', text: 'Lift ≈ 14:30', sub: 'from the crane’s pace so far', at: (S) => over(S.port.box, 2.4) },
    { t0: 10.0, t1: 14.6, p: 'conductor', k: 'Port Lead 1', text: 'Track authority', sub: '14:40–15:20', at: () => V(RL.leadX, 2, PAD_Z) },
    { t0: 15.6, t1: 19.2, p: 'conductor', k: 'Stōrm S-02', text: 'In lane 3 by 14:20', sub: 'Operator 2 supervising', at: (S) => at(S.port.storm.root, 3.4) },
  ],
  shots: [
    { t0: 0, t1: 3.6, cam: (t) => cam(move(t, 0, 3.6, [V(430, 165, -530), V(400, 155, -500)]), V(-40, 10, -20), 34, { ...AERIAL, shadow: [V(-40, 0, 0), 300] }) },
    { t0: 3.6, t1: 14.4, cam: (t) => cam(move(t, 3.6, 14.4, [V(390, 300, -250), V(350, 270, -200)]), V(60, 0, 300), 40, { ...AERIAL, shadow: [V(60, 0, 250), 420] }) },
    // inside the lane corridor, east of crane 3's landside leg: Stōrm rolls up lane 17 to its stop under the crane
    { t0: 14.4, t1: 19.2, cam: (t, S) => cam(move(t, 14.4, 19.2, [V(-12, 4.6, 29), V(-13, 4.2, 28.2)]), at(S.port.storm.root, 1.4), 38, { ...YARD, shadow: [V(-36, 0, 17), 40] }) },
  ],
};

// ---------------------------------------------------------------- 7 storm: straight from the hook onto Stōrm
// down onto the box (locked at 6.0, the hook), up and across to lane 17, down to pin height while two pin men pull the
// cones, onto Stōrm's deck on bar 6's downbeat (14.4, the handoff); its four corner locks close and the cameras log the
// box; at 18.6 it pulls away east under Operator 2's supervision
function stormLift(t, hz, hh) {
  return {
    boom: 0, len: K.L20,
    trolley: key(t, [[7.4, hz], [10.4, LANE17], [16.6, LANE17], [20.8, hz]]),
    hoist: key(t, [[3.0, 30], [5.6, hh], [6.0, hh], [7.8, 35], [9.0, 35], [11.0, PIN], [13.6, PIN], [14.4, ON_STORM], [15.0, ON_STORM], [16.2, 30]]),
  };
}
const PIN_MEN = [[-32.9, 18.95, Math.PI], [-27.1, 15.05, 0]];
// the operator's seat: just under crane 3's cab (hung on the trolley's sea side), looking down past the box and ahead
function cabCam(S) {
  const tr = S.port.sts.trolley; tr.updateWorldMatrix(true, false); _p.setFromMatrixPosition(tr.matrixWorld);
  return [V(_p.x + 0.4, 41.4, _p.z - 5.2), V(_p.x, 0, _p.z + 12)];
}
export const storm = {
  enter(S) { const P = S.port; P.reset(); P.storm.root.visible = true; marks(S); },
  act(t, S, ctx) {
    const P = S.port, st = P.storm, M = marks(S), s = stops(P);
    P.life(t, ctx, { crane3: false });
    P.heroSlot.updateWorldMatrix(true, false);
    P.sts.pose(stormLift(t, P.heroZ - L.railZ[0], _p.setFromMatrixPosition(P.heroSlot.matrixWorld).y + K.CH));
    drive(st, ROAD, track(t, [[0, s.crane], [18.6, s.crane], [24, s.crane + 30, 8]])); st.gear(0);
    carry(P.box, t < 6.0 ? P.heroSlot : t < 14.4 ? P.sts.slot : st.slot);
    // the pin men wait beside lane 17, pull the cones at pin height, then step back clear of the box (one each side)
    PIN_MEN.forEach(([x, z, yaw], i) => {
      const d = i * 0.3, reach = Math.sin(Math.PI * span(t, 11.1 + d, 12.2 + d)) + Math.sin(Math.PI * span(t, 12.4 + d, 13.5 + d));
      const k = ease(span(t, 13.9 + d, 15.3 + d));
      P.crewPose(3 + i, x, 0, z + (i ? -3.2 : 3.2) * k, yaw, { reach: Math.max(0, reach), walk: k * 9 });
    });
    // the locks close and the cameras sweep the box: brackets, a scan along it, the number read
    const box = P.box, c = box.position.clone().add(V(0, K.CH / 2, 0));
    M.cv.position.copy(c); M.cv.quaternion.copy(box.quaternion); M.cv.userData.set(env(t, 15.0, 19.2, 0.4), 1 + 0.15 * (1 - ease(span(t, 15.0, 15.8))));
    const u = span(t, 15.6, 17.6), dir = V(0, 0, 1).applyQuaternion(box.quaternion);
    M.scan.position.copy(c).addScaledVector(dir, (u - 0.5) * K.L20); M.scan.quaternion.copy(box.quaternion); M.scan.userData.set(env(t, 15.6, 17.6, 0.3) * 0.8);
    M.read.position.copy(over(box, 1.1)); billboard(M.read, ctx.camera); M.read.userData.set(env(t, 15.6, 19.2, 0.3)); M.read.userData.draw(span(t, 15.8, 16.8), 'SEAL OK · LOGGED');
  },
  chips: [
    { t0: 0.8, t1: 5.6, p: 'sentinel', k: 'Lane 3', text: 'S-02 waiting', sub: 'Bay 35 on time', at: (S) => at(S.port.storm.root, 3.6) },
    { t0: 11.6, t1: 14.6, p: 'terminal', k: 'Pin men', text: 'Four cones, by hand', sub: 'the same crew as today', at: (S) => over(S.port.box, 0.2) },
    { t0: 15.2, t1: 18.4, p: 'optimizer', k: 'Corner locks', text: 'Four engaged', sub: 'machine 2 · handoff 2', at: (S) => at(S.port.storm.root, 0.9).add(V(0, 0, 1.6)) },
    { t0: 19.2, t1: 23.6, p: 'conductor', k: 'Teleops', text: 'Operator 2 · S-02', sub: 'remote supervision', at: (S) => over(S.port.box, 0.4) },
  ],
  shots: [
    // through crane 3's portal from landside: Stōrm waits in lane 17, the spreader goes down into Bay 35 beyond
    { t0: 0, t1: 6.0, cam: (t) => cam(move(t, 0, 6.0, [V(-25, 24, 58), V(-25.6, 22.6, 54.5)]), V(-30, 9, -4), 44, { ...CRANE, shadow: [V(-30, 4, 4), 60] }) },
    // the operator's view: the box comes up out of the bay, rides landward under the trolley and drops toward Stōrm
    { t0: 6.0, t1: 10.2, cam: (t, S) => { const [p, l] = cabCam(S); return cam(p, l, 62, { ...CRANE, shadow: [l.clone().setZ(l.z - 8), 70] }); } },
    // down at lane 17: Stōrm and the pin men wait; the box drops into frame and stops at pin height
    { t0: 10.2, t1: 15.6, cam: (t) => cam(move(t, 10.2, 15.6, [V(-20.6, 2.3, 24.4), V(-21.2, 2.4, 23.8)]), V(-30, 3.0, 17), 44, { ...CLOSE, shadow: [V(-30, 0, 17), 16] }) },
    { t0: 15.6, t1: 19.2, cam: (t) => cam(move(t, 15.6, 19.2, [V(-23.6, 5.2, 24.6), V(-24.4, 5.0, 23.8)]), V(-30, 3.0, 17), 40, { ...CLOSE, shadow: [V(-30, 0, 17), 18] }) },
    // head-on in the gap between cranes 3 and 4 as Stōrm rolls away from the hook
    { t0: 19.2, t1: 24, cam: (t, S) => cam(V(14, 3.2, 23.5), at(S.port.storm.root, 1.5), 36, { ...YARD, shadow: [at(S.port.storm.root, 0), 40] }) },
  ],
};

// ---------------------------------------------------------------- 8 rail: onto the pad, gear down, out on the lead
// it rolls onto the pad and stops; the rail gear drops and Stōrm runs out on Port Lead 1 under track authority, past
// the gate and its queue (gateOut at 13.2), and on inland (the clock races, so the run is shown at a believable pace)
const railKeys = (s) => once('railKeys', () => [[6.0, s.lead], [13.2, s.gate], [24, s.run, 16]]);
// the gear comes down in the close-up (from 3.2): a beat stowed, then it swings down and sits on the railhead
const GEAR = [3.6, 5.4];
// the close-up, in Stōrm's own frame (+z forward, +x its right): low off its front right corner, between the hub
// motors' drums, the street track's railheads running in under its nose as the front wheelset swings down onto them
const gearCam = (t, S) => {
  const r = S.port.storm.root, w = (x, y, z) => (r.updateWorldMatrix(true, false), r.localToWorld(V(x, y, z)));
  return cam(move(t, 3.2, 6.0, [w(2.55, 0.53, 6.7), w(2.3, 0.48, 6.1)]), w(0.2, 0.22, 2.75), 30, { ...CLOSE, shadow: [w(0, 0, 2.4), 8] });
};
export const railCh = {
  enter(S) { const P = S.port; P.reset(); P.storm.root.visible = true; marks(S); },
  act(t, S, ctx) {
    const P = S.port, st = P.storm, M = marks(S), s = stops(P);
    P.life(t, ctx);
    let sl = s.lead;
    if (t < 6.0) { drive(st, ROAD, track(t, [[0, s.pad - 24, 7], [2.8, s.pad]])); st.gear(ease(span(t, GEAR[0], GEAR[1]))); }
    else { sl = track(t, railKeys(s)); rail(st, P.lead, sl, { y: rideY(P, sl) }); st.gear(1); }
    carry(P.box, st.slot);
    // the authority lights the lead ahead once the gear is down (not in the close-up: from down at the rail it would
    // wash over the gear), then follows Stōrm as a block; the queue it skips; the sensors' sweep ahead
    const s0 = s.lead - 4;
    M.lead.userData.set(M.lead.userData.len * ease(span(t, 6.0, 8.0)), env(t, 6.0, 24, 0.5), ctx.T, Math.max(-1, sl - 14 - s0));
    M.queue.userData.set(env(t, 8.8, 13.6, 0.6) * 0.9, ctx.T);
    lift(ctx.camera, M.lead);
    const f = P.lead.frame(sl + 26);
    M.ahead.position.copy(f.p).add(V(0, 2.6 + rideY(P, sl), 0)); M.ahead.rotation.set(0, f.yaw, 0); M.ahead.userData.set(env(t, 14.4, 20.4, 0.5) * 0.7);
  },
  chips: [
    { t0: 0.6, t1: 5.4, p: 'conductor', k: 'Rail pad', text: 'Gear down', sub: 'Port Lead 1 from 14:40', at: (S) => at(S.port.storm.root, 3.8) },
    { t0: 8.8, t1: 13.2, p: 'sentinel', k: 'Gate queue', text: 'About 30 min', sub: 'Stōrm isn’t in it', at: () => V(74.5, 6, 486) },
    { t0: 13.4, t1: 18.0, p: 'conductor', k: 'Out of the port', text: 'On rail, no gate visit', sub: 'handoffs: still 2', at: (S) => over(S.port.box, 1.2) },
  ],
  shots: [
    // Stōrm turns off the inner road onto the pad and stops on the street track; then close on its front rail gear
    { t0: 0, t1: 3.2, cam: (t) => cam(move(t, 0, 3.2, [V(184, 7, 434), V(182.2, 6.6, 431.6)]), V(158, 1.6, 408), 40, { ...YARD, shadow: [V(160, 0, 410), 40] }) },
    { t0: 3.2, t1: 6.0, follow: false, cam: gearCam },
    { t0: 6.0, t1: 13.2, cam: (t) => cam(move(t, 6.0, 13.2, [V(224, 48, 546), V(212, 43, 528)]), V(138, 0, 458), 40, { ...AERIAL, shadow: [V(130, 0, 470), 110] }) },
    { t0: 13.2, t1: 24, cam: (t, S) => { const q = at(S.port.storm.root, 0); return cam(q.clone().add(V(-120, 130, -170)), q.add(V(0, 0, 110)), 36, { ...AERIAL, shadow: [q, 220] }); } },
  ],
};

// ---------------------------------------------------------------- 9 raden: at the transload, pallets to the line
// Stōrm spots the box at door 3 (custody passes, 0.0); its doors open and a forklift works the pallets onto the waiting
// Rāden PAK (time-lapse: the first one out, then the last one on); the four units run in leader/follow, each holding its
// gap with no coupler, over the grade crossing to the consignee, DC North. There the gaps open to the doors' spacing as
// each unit eases to its own stop (21.2); all four lift their rail gear (seen close on the front unit, 21.0 to 23.0) and
// turn in on their tires, one to a door, nose to the dock by 27.3. The proof of delivery closes the record at 16:05 (26.4) while Stōrm backs away with the empty for
// an export load
const FA = new K.Path([V(-12, 0, 3.4), V(-17, 0, 3.4), V(-21, 0, 4.3), V(-23.6, 0, 6.1), V(-24.8, 0, 6.4), V(-26.5, 0, 6.4)]);
const FB = new K.Path([V(-2.2, 0, 3.0), V(4.8, 0, 3.0), V(8.1, 0, 3.3), V(9.8, 0, 4.3), V(10.1, 0, 5.2), V(10.1, 0, 6.0)]);
// where the PAK waits: PAK0 is its front unit, which takes the last pallet (bed 15); the rear unit is three pitches back
const PICK = FA.length - 0.58, PLACE = FB.length - 0.71, PAK0 = 9.45;
// the split at DC North: where the PAK's front unit is after the cut (18.6, at 10 m/s), when the four stand at their
// stops, their rail gear lifting (lift0 to lift1, slow enough to watch in the cutaway) before they turn in (go), and when
// they stand at the dock
// one shot from the whole site in to DC North's doors (cut away from while the rail gear lifts)
const SITE = (t) => { const k = ease(span(t, 18.6, 26.6)); return cam(V(60, 105, 175).lerp(V(175, 21, 44), k), V(70, 0, -5).lerp(V(175, 1.2, -3), k), 40, { ...AERIAL, shadow: [V(70, 0, 0).lerp(V(175, 0, -2), k), 260 - 196 * k] }); };
const CUTAWAY = [21.0, 23.0];
const SPLIT = { x: 162, stop: 21.2, lift0: 21.35, lift1: 22.75, go: 22.85, dock: 27.3 };
export const raden = {
  enter(S) { const X = S.transload; X.storm.root.visible = true; X.pak(PAK0); X.load(0); X.doors(0); X.crossing(0, false, 0); },
  act(t, S, ctx) {
    const X = S.transload;
    // Stōrm: in to door 3, then (with the box empty and shut) back out the way it came
    X.stormAt(t < 18.6 ? track(t, [[0, X.door3 - 26, 8], [3.2, X.door3]]) : track(t, [[18.6, X.door3], [28.8, X.door3 - 56, -9]]));
    carry(X.box, X.storm.slot);
    X.doors(t < 12.6 ? ease(span(t, 4.4, 5.6)) : 1 - ease(span(t, 12.6, 13.6)), t < 6.2 ? 4 : t < 8.4 ? 3 : 0);
    // the PAK: waiting, then away in leader/follow at a believable pace, the distance taken up at two cuts (12.6: it comes
    // out from behind the warehouse's corner toward the crossing; 18.6: past it, nearing DC North). There each unit eases to
    // its own stop, the gaps opening to the doors' spacing; then all four lift their rail gear and turn in together, so
    // they keep that spacing all the way to the dock (one way, a door's spacing apart: they can't meet)
    let sU = X.way.stop;
    if (t < 18.6) X.pak(t < 12.6 ? PAK0 : track(t, [[12.6, 56, 6], [18.6, 132.8, 14]]));
    else if (t < SPLIT.go) for (let u = 0; u < 4; u++) X.onRail(u, track(t, [[18.6, SPLIT.x - u * TL.pitch, 10], [SPLIT.stop, X.stopX[u]]]), 1 - ease(span(t, SPLIT.lift0, SPLIT.lift1)));
    else {
      // about 3.5 m/s through the turn, then easing to a stop at the dock
      sU = track(t, [[SPLIT.go, X.way.stop], [SPLIT.go + 1, X.way.turn + 0.2, 3.4], [SPLIT.go + 3.6, X.way.straight, 3.2], [SPLIT.dock, X.way.dock]]);
      for (let u = 0; u < 4; u++) X.toDoor(u, sU);
    }
    // the forklift: the first pallet out of the box (to 8.4), then the last onto the front unit
    const fk = X.fork;
    if (t < 8.4) {
      drive(fk, FA, t < 6.4 ? ease(span(t, 4.8, 6.0)) * PICK : PICK - 7 * ease(span(t, 6.4, 8.6)));
      fk.lift(1.84); X.load(0, t >= 6.2);
    } else {
      const bed = X.bedAt(15).y;
      drive(fk, FB, t < 10.1 ? ease(span(t, 8.2, 9.6)) * PLACE : PLACE - 6 * ease(span(t, 10.3, 11.8)));
      fk.lift(t < 9.6 ? bed + 0.26 : t < 10.1 ? bed + 0.26 * (1 - ease(span(t, 9.6, 10.1))) : bed - 0.06 * ease(span(t, 10.1, 10.4)));
      X.load(t < 10.1 ? 15 : 16, t < 10.1);
    }
    // the crossing: lamps from 12.4, gates down for the PAK, up once it's clear; then the truck held there goes
    X.crossing(ctx.T, t >= 12.4 && t < 19.8, ease(span(t, 13.0, 13.8)) * (1 - ease(span(t, 18.8, 19.6))));
    const dz = track(t, [[19.8, 0], [26.4, 70, 11]]); X.truck.root.position.z = TL.z - 17.2 + dz; X.truck.roll(dz);
    // its block on the track, front unit to rear, until they turn off it; then each unit's way to its door, ahead of it
    // (both off in the rail-gear cutaway, on its cuts: from down at the rail they'd glow over the gear)
    const o = sOf(-60), cutaway = t >= CUTAWAY[0] && t < CUTAWAY[1] ? 0 : 1;
    X.link.userData.set(sOf(X.unitX[0] + 4.6) - o, cutaway * env(t, 11.8, SPLIT.go + 0.5, 0.6), ctx.T, sOf(X.unitX[3] - 4.6) - o);
    for (const w of X.ways) w.userData.set(w.userData.len, cutaway * env(t, 19.8, SPLIT.dock + 0.5, 0.6), ctx.T, sU - X.way.stop);
  },
  chips: [
    { t0: 0.6, t1: 4.2, p: 'interpreter', k: 'Custody record', text: 'Door 3 · 15:15', sub: 'ship → crane → Stōrm → transload', at: (S) => over(S.transload.box, 0.6) },
    { t0: 10.2, t1: 12.4, p: 'optimizer', k: 'Pallet count', text: '16 of 16', sub: 'matched to the packing list', at: (S) => S.transload.bedAt(15).add(V(0, 1.6, 0)) },
    { t0: 12.6, t1: 16.2, p: 'conductor', k: 'Rāden PAK ×4', text: 'Leader/follow · up to 20,000 lb', sub: 'gaps held, no couplers', at: (S) => V(S.transload.pakX - 1.5 * TL.pitch, 3.6, TL.z) },
    { t0: 23.2, t1: 26.0, p: 'conductor', k: 'DC North', text: 'Four units, four doors', sub: 'split up, nothing to uncouple', at: (S) => S.transload.dcAt.clone().add(V(0, 5.4, 11)) },
    { t0: 26.4, t1: 28.8, p: 'interpreter', k: 'Proof of delivery', text: '16:05 · record closed', sub: 'matched to the bill of lading', at: (S) => S.transload.dcAt.clone().add(V(0, 6.5, 2)) },
  ],
  shots: [
    { t0: 0, t1: 4.2, cam: (t) => cam(move(t, 0, 4.2, [V(-80, 30, 70), V(-74, 27, 64)]), V(-24, 2, 6), 40, { ...YARD, shadow: [V(-24, 0, 10), 80] }) },
    { t0: 4.2, t1: 8.4, cam: (t) => cam(move(t, 4.2, 8.4, [V(-18.6, 3.6, 14.2), V(-19.4, 3.4, 13.4)]), V(-25.6, 1.8, 6.4), 46, { ...CLOSE, shadow: [V(-25, 0, 6), 16] }) },
    { t0: 8.4, t1: 12.6, cam: (t) => cam(move(t, 8.4, 12.6, [V(18.6, 2.9, 1.6), V(17.8, 2.8, 1.9)]), V(9.4, 1.5, 6.0), 44, { ...CLOSE, shadow: [V(9.8, 0, 5), 18] }) },
    // the shot that goes with the pallets leaves the box (empty now, behind the warehouse) unmarked
    { t0: 12.6, t1: 18.6, follow: false, cam: (t) => cam(move(t, 12.6, 18.6, [V(116, 4.2, -16), V(113, 4.0, -14)]), V(92, 2.0, 7), 40, { ...YARD, shadow: [V(96, 0, 4), 50] }) },
    // then one shot from the whole site in to DC North's doors: Stōrm backs away with the empty at the left while the PAK
    // spreads out to the doors' spacing, and the four turn in, one to a door
    { t0: 18.6, t1: CUTAWAY[0], cam: SITE },
    // the cutaway: low by the front unit's leading rail gear as it swings up off the rail, the next unit beyond
    { t0: CUTAWAY[0], t1: CUTAWAY[1], follow: false, cam: (t, S) => { const x = S.transload.stopX[0] + RADEN.gear[1]; return cam(move(t, CUTAWAY[0], CUTAWAY[1], [V(x + 3.4, 0.75, TL.z + 3.3), V(x + 3.0, 0.7, TL.z + 3.0)]), V(x - 0.6, 0.42, TL.z), 34, { ...CLOSE, shadow: [V(x - 2, 0, TL.z), 9] }); } },
    { t0: CUTAWAY[1], t1: 28.8, cam: SITE },
  ],
};

// ---------------------------------------------------------------- finale: the port at dusk, under the cards
export const finale = {
  enter(S) { S.port.reset(); },
  act(t, S, ctx) { S.port.life(t, ctx); },
};
