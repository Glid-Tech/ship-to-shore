// The transload: a rail-served warehouse a few miles from the port, where the box is opened and its pallets go on to the
// consignee. Street track runs the length of the site in a concrete band: along the warehouse's dock (Stōrm spots the
// box at door 3, the Rāden PAK waits just ahead of it), over a grade crossing on the local road, and past the consignee,
// DC North, whose dock stands back from the track so a Rāden can turn in to it. x runs along the track (+x toward the
// consignee); the transload's dock faces +z at z = 0, DC North's at z = -8, and the track runs at z = 7. The raden
// chapter poses Stōrm, the box and its doors, the PAK (four Rādens and their sixteen pallets, each an instanced fleet),
// each unit's way in to its own door at DC North, a forklift and the crossing, all from film time.
import * as THREE from 'three';
import * as K from '../kit.js';
import * as F from '../fleet.js';
import * as AI from '../ai.js';
import { rail, drive, carryM } from '../move.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// the track's line (z), where it starts (x0) and ends (x1), the road it crosses (x), the PAK's pitch (a Rāden and the 2 m
// gap each follower holds behind the unit ahead: leader/follow, never coupled), and the forklift's lane by the dock
export const TL = { z: 7, x0: -900, x1: 330, road: 100, pitch: 8.7, lane: 3.4 };
// DC North: its dock face, and the four doors the PAK splits to (of its six); each Rāden stops on the track 2 m short of
// where it turns (both axles still on the straight), lifts its rail gear and turns in on its tires, a 6 m radius, to
// stand nose to the dock with 5 cm to spare (the dock's apron is 1.4 m deep)
export const DC = { x: 175, z: -8, doors: [4, 3, 2, 1], r: 6, stop: 2 };
export const sOf = (x) => x - TL.x0;
// the pallets on a Rāden's bed (its local x across, z along), loaded far side first, rear before front
const BED = [[-0.51, -0.65], [-0.51, 0.65], [0.51, -0.65], [0.51, 0.65]];

// a crossing signal for one approach: mast, crossbuck, two flashing red lamps facing the traffic (-z in its own frame),
// and a striped gate arm that swings down across the lane (toward -x)
function crossingSignal() {
  const g = new THREE.Group(), b = new K.Build(), pole = K.mat('#c9cbc6', 0.5, 0.4), dark = K.mat('#1d1f21', 0.7, 0.2), white = K.mat('#e9e7df', 0.6, 0);
  b.cyl(pole, 0.09, 4.6, 0, 2.3, 0, 'y', 10); b.span(dark, -0.35, 0, -0.35, 0.35, 0.4, 0.35);
  for (const a of [-1, 1]) b.box(white, 1.6, 0.22, 0.03, 0, 4.15, -0.12, 0, 0, a * Math.PI / 4);
  b.span(dark, -0.62, 3.05, -0.14, 0.62, 3.13, -0.1);
  for (const s of [-1, 1]) { b.cyl(dark, 0.19, 0.12, s * 0.48, 3.08, -0.18, 'z', 16); b.cyl(dark, 0.24, 0.03, s * 0.48, 3.08, -0.24, 'z', 16); }
  b.span(dark, -0.2, 0.9, -0.25, 0.2, 1.6, 0.25);
  b.mesh(g);
  const lamps = [-1, 1].map((s) => { const m = new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false }); m.userData.base = new THREE.Color('#ff2a1a'); const o = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), m); o.position.set(s * 0.48, 3.08, -0.245); o.rotation.y = Math.PI; g.add(o); return m; });
  // the gate: a pivot on the mast's side, the arm in red and white bands along its local -x
  const pivot = new THREE.Group(); pivot.position.set(-0.25, 1.25, 0); g.add(pivot);
  const a = new K.Build(), red = K.mat('#c8231b', 0.6, 0);
  for (let i = 0; i < 8; i++) a.span(i % 2 ? red : white, -0.4 - i * 0.62, -0.07, -0.06, -0.4 - (i + 1) * 0.62, 0.07, 0.06);
  a.span(dark, 0.1, -0.12, -0.08, 0.6, 0.12, 0.08);
  a.mesh(pivot);
  return { g, set(t, on, down) {
    const f = on ? Math.floor(t * 2.4) % 2 : -1;
    lamps.forEach((m, i) => m.color.copy(m.userData.base).multiplyScalar(on ? (f === i ? 1.6 : 0.06) : 0.04));
    pivot.rotation.z = -(1 - down) * Math.PI / 2;
  } };
}

export function buildTransload() {
  const world = new THREE.Group(), holo = new THREE.Group(), solos = [];
  const add = (o) => (world.add(o), o);
  // a flat laid over the grass takes a polygon offset: without one, in playback the grass came through every concrete flat
  // at once, a frame at a time (the yard, the track's band and DC North's aprons blinked off)
  const flat = (w, d, x, z, y, kind) => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), y > 0 ? K.overlay(K.groundMat(kind)) : K.groundMat(kind))); m.position.set(x, y, z); m.receiveShadow = true; return m; };
  const rnd = K.mulberry(71);

  // ---------------------------------------------------------------- ground, yards, the road
  flat(6000, 6000, 0, 0, 0, 'grass');
  flat(170, 34, 0, 17, 0.016, 'concrete');
  // DC North's yard, either side of the track's band, and the band itself either side of the transload's yard (never one
  // under another: two concrete planes a few millimeters apart fight, and their fine speckle differs, so it sparkles)
  flat(100, 10, DC.x, DC.z + 5, 0.016, 'concrete'); flat(100, 18, DC.x, 21, 0.016, 'concrete');
  flat(220, 10, -195, TL.z, 0.011, 'concrete'); flat(250, 10, 210, TL.z, 0.011, 'concrete');
  // the road 2 cm over the grass takes one too
  const road = (z0, z1) => { const m = add(new THREE.Mesh(K.ribbon(new K.Path([V(TL.road, 0, z0), V(TL.road, 0, (z0 + z1) / 2), V(TL.road, 0, z1)]), 8.5, { y: 0.02, step: 10 }), K.overlay(K.roadMat({ lanes: 2, width: 8.5 })))); m.receiveShadow = true; };
  road(-900, TL.z - 5); road(TL.z + 5, 1400);

  // ---------------------------------------------------------------- the track: street track on site, ballast beyond
  const path = new K.Path([V(TL.x0, 0, TL.z), V(-300, 0, TL.z), V(0, 0, TL.z), V(TL.x1, 0, TL.z)]);
  const rails = add(new THREE.Group());
  rails.add(K.makeTrack(path, { tieStep: 0.75, step: 6, s1: sOf(-300) }), K.makeTrack(path, { embedded: true, step: 2, s0: sOf(-300) }));
  { const b = new K.Build(), y = K.mat('#d9b532', 0.6, 0), d = K.mat('#26282a', 0.7, 0.3); b.span(d, TL.x1 - 0.4, 0, TL.z - 1.3, TL.x1, 1.0, TL.z + 1.3); b.span(y, TL.x1 - 0.42, 0.55, TL.z - 1.3, TL.x1 - 0.4, 0.95, TL.z + 1.3); b.mesh(rails); }
  K.freeze(rails);

  // ---------------------------------------------------------------- the transload warehouse and the consignee's
  const wh = add(K.warehouse({ w: 150, d: 60, h: 12, doors: 12, lit: [3], seed: 4, label: 'TRANSLOAD 7' }));
  const dc = add(K.warehouse({ w: 80, d: 40, h: 10, doors: 6, lit: DC.doors, seed: 5, label: 'DC NORTH' })); dc.position.set(DC.x, 0, DC.z);
  // the doors in the PAK's order: its front unit takes the farthest
  const door3 = wh.userData.doors[3].x, dcDoors = DC.doors.map((i) => DC.x + dc.userData.doors[i].x);
  K.freeze(wh); K.freeze(dc);   // a few draw calls each, not one per door part
  // light poles along the yards, trees behind and along the road, low buildings beyond
  for (const x of [-80, -40, 0, 40, 80, 140, 210]) { const p = add(K.lightPole({ h: 10, arm: 1.6 })); p.position.set(x, 0, 30); p.rotation.y = Math.PI; }
  {
    const pts = [];
    for (let k = 0; k < 120; k++) { const x = -700 + rnd() * 1400, z = -75 - rnd() * 260; if (Math.abs(x - TL.road) > 12) pts.push(V(x, 0, z)); }
    for (let k = 0; k < 70; k++) { const x = -600 + rnd() * 1200, z = 48 + rnd() * 120; if (Math.abs(x - TL.road) > 12 && !(x > -95 && x < 230 && z < 60)) pts.push(V(x, 0, z)); }
    add(K.trees(pts, { seed: 12 }));
    const city = [];
    for (let k = 0; k < 60; k++) { const x = -1400 + rnd() * 2800, z = 260 + rnd() * 900; if (Math.abs(x - TL.road) > 30) city.push({ p: V(x, 0, z), w: 40 + rnd() * 110, h: 7 + rnd() * 9, d: 30 + rnd() * 70, color: ['#8c8a84', '#9a958a', '#7d7f80', '#a7a294'][Math.floor(rnd() * 4)] }); }
    add(K.cityBlocks(city, { lit: 0.25 }));
  }

  // ---------------------------------------------------------------- the grade crossing, and a truck held at it
  const sig = [crossingSignal(), crossingSignal()];
  sig[0].g.position.set(TL.road + 5.6, 0, TL.z - 5.2);
  sig[1].g.position.set(TL.road - 5.6, 0, TL.z + 5.2); sig[1].g.rotation.y = Math.PI;
  sig.forEach((s) => add(s.g));
  const truck = F.dray({ color: '#5d6f80' }); add(truck.root); truck.root.position.set(TL.road + 2.1, 0, TL.z - 17.2);

  // ---------------------------------------------------------------- Stōrm and the box, with doors that open
  const storm = F.storm(); { const s = K.solo(storm.root); add(s.group); solos.push(s); }
  const box = add(K.heroBox());
  const leafMat = K.mat('#cfd2cb', 0.55, 0.25), bar = K.mat('#8d918c', 0.4, 0.6);
  const leaves = [-1, 1].map((s) => {
    const p = new THREE.Group(); p.position.set(s * (K.CW / 2 - 0.02), 0.14, K.L20 / 2 + 0.03); box.add(p);
    const b = new K.Build(); b.span(leafMat, 0, 0, -0.025, -s * 1.18, 2.3, 0.025);
    for (const x of [0.3, 0.85]) b.span(bar, -s * x - 0.025, 0.05, 0.025, -s * x + 0.025, 2.25, 0.06);
    b.mesh(p); p.visible = false; return { p, s };
  });
  // the box's number rides on its right-hand leaf once the doors move (its own decal shows only while they're shut, or
  // it would print over the pallets in the doorway)
  const mark = box.userData.door, markLeaf = mark.clone(); markLeaf.position.set(-0.65, 1.86, 0.066); leaves[1].p.add(markLeaf);
  // the open end: the dark hold, and the first stack of pallets just inside it
  const hold = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.42), new THREE.MeshBasicMaterial({ color: '#0d0d0c' }));
  hold.position.set(0, 1.3, K.L20 / 2 + 0.075); hold.visible = false; box.add(hold);
  const inner = [];
  for (const [x, y] of [[-0.6, 0.1], [0.6, 0.1], [-0.6, 1.26], [0.6, 1.26]]) { const p = F.pallet({ h: 1.0 }); p.root.position.set(x, y, K.L20 / 2 - 0.41); p.root.rotation.y = Math.PI / 2; p.root.visible = false; box.add(p.root); inner.push(p.root); }

  // ---------------------------------------------------------------- the PAK: four Rādens and sixteen pallets, instanced
  const rd = F.raden(), radens = new K.Fleet(rd.root, 4); add(radens.group);
  const pl = F.pallet({ h: 1.0, wrap: '#d6d2c4' }), pallets = new K.Fleet(pl.root, 17); add(pallets.group);
  const slotM = [0, 1, 2, 3].map(() => new THREE.Matrix4()), _m = new THREE.Matrix4(), _o = new THREE.Matrix4();
  const fork = F.forklift(); add(fork.root);
  // each unit's way in to its door: along the track to where it stops, a quarter turn left, then straight to the dock
  // (and on past it, so the front axle has path to stand on); the four are the same way, a door's spacing apart
  const R = DC.r, dockZ = DC.z + 1.45 + F.RADEN.len / 2;
  const routes = dcDoors.map((D) => {
    const pts = [V(D - R - 14, 0, TL.z), V(D - R - DC.stop, 0, TL.z), V(D - R, 0, TL.z)];
    for (let k = 1; k <= 8; k++) { const a = k / 8 * Math.PI / 2; pts.push(V(D - R + R * Math.sin(a), 0, TL.z - R + R * Math.cos(a))); }
    pts.push(V(D, 0, dockZ + 1.5), V(D, 0, dockZ - 1.5), V(D, 0, dockZ - 5));
    return new K.Path(pts);
  });
  // where along its way a unit stops on the track, starts and ends its turn, and stands at the dock (the same for all four)
  const sAt = (z) => { let lo = 14, hi = routes[0].length; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (routes[0].at(m).p.z > z) lo = m; else hi = m; } return (lo + hi) / 2; };
  const way = { stop: 14 - DC.stop, turn: 14, straight: sAt(TL.z - R + 0.01), dock: sAt(dockZ) };
  const stopX = dcDoors.map((D) => D - R - DC.stop);

  // ---------------------------------------------------------------- the intelligence layer: the PAK's block, four units
  // in leader/follow held at their gaps (no couplers, so nobody hooks or unhooks them)
  const link = AI.routeLine(path, { color: 'conductor', width: 2.6, s0: sOf(-60), s1: sOf(TL.x1), k: 2.6 }); holo.add(link);
  // and at DC North, each unit's way in to its door, from where it stops to the dock's edge
  const ways = routes.map((r) => { const l = AI.routeLine(r, { color: 'conductor', width: 1.8, s0: way.stop, s1: way.dock + F.RADEN.len / 2, k: 2.6 }); holo.add(l); return l; });

  const lampFns = [storm.lamps, rd.lamps, truck.lamps];
  const api = {
    world, holo, path, sOf, door3, dcDoors, stopX, way, storm, box, fork, truck, link, ways, TL, pakX: 0, unitX: [0, 0, 0, 0],
    // DC North's four doors: their middle, at the dock face
    dcAt: V(dcDoors.reduce((a, b) => a + b) / 4, 0, DC.z),
    // Stōrm on the track with its box center at x (the nose toward +x), rail gear down, the box aboard
    stormAt(x) { rail(storm, path, sOf(x - storm.spec.box)); storm.gear(1); storm.root.visible = true; },
    // the box's doors, 0 shut .. 1 swung right round against its sides; the hold shows while they're open, with its first
    // stack of pallets while full (n of the four still in the doorway)
    doors(k, n = 0) {
      for (const { p, s } of leaves) { p.visible = k > 0.001; p.rotation.y = s * k * 4.5; }
      mark.visible = k <= 0.001;
      hold.visible = k > 0.15; inner.forEach((o, i) => { o.visible = hold.visible && i < n; });
    },
    // the PAK in leader/follow with its front unit's center at x, each unit a pitch behind the one ahead
    pak(x) { api.pakX = x; for (let u = 0; u < 4; u++) api.onRail(u, x - u * TL.pitch); },
    // one unit (0 the front .. 3 the rear): on the track with its center at x and its rail gear at g (1 on the rail .. 0
    // stowed), or s along its way in to its door on its tires; either keeps its bed's frame for the pallets
    onRail(u, x, g = 1) { rail(rd, path, sOf(x)); rd.gear(g); api.unitX[u] = x; put(u); },
    toDoor(u, s) { drive(rd, routes[u], s); rd.roll(sOf(stopX[u]) + s - way.stop); rd.gear(0); put(u); },
    // n pallets on the beds, loaded from the rear unit forward, far side first; the 17th rides the forks while held
    load(n, held = false) {
      for (let i = 0; i < 16; i++) {
        if (i >= n) { pallets.hide(i); continue; }
        const u = 3 - Math.floor(i / 4), [x, z] = BED[i % 4];
        carryM(pl.root, _o.multiplyMatrices(slotM[u], _m.makeTranslation(x, 0, z))); pallets.write(i);
      }
      if (held) { fork.slot.updateWorldMatrix(true, false); carryM(pl.root, fork.slot.matrixWorld); pallets.write(16); } else pallets.hide(16);
    },
    // where pallet i sits on its bed (world), for the forklift to aim at
    bedAt(i) { const u = 3 - Math.floor(i / 4), [x, z] = BED[i % 4]; return V(x, 0, z).applyMatrix4(slotM[u]); },
    // the crossing: lamps flashing while on, gates 0 up .. 1 down
    crossing(t, on, down) { for (const s of sig) s.set(t, on, down); },
    lamps(k) { for (const f of lampFns) f(k); },
    frame() { for (const s of solos) s.sync(); },
  };
  const put = (u) => { radens.write(u); rd.slot.updateWorldMatrix(true, false); slotM[u].copy(rd.slot.matrixWorld); };
  api.pak(9.45); api.load(0); api.doors(0); api.crossing(0, false, 0);
  return api;
}
