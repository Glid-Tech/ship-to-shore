// Traffic on the access road, heavy and slow, two trucks to every car, all a pure function of film time. Inbound, toward
// the gate, a jam stands still from behind the gate queue to the edge of the land, with gaps (a third of the places
// stand empty). Outbound, every lane runs stop and go:
// each vehicle follows the one ahead by Newell's rule (it does what that one did a moment earlier, a jam spacing back),
// so the stops travel back down the lane as waves at W m/s and no two ever touch. A lane is a platoon with a last
// vehicle (its tail), which pulls away from the gate through the film; lane specs can set that tail so a follower holds
// a given place at a given time (the dray joins the back of lane 7 in the recap). The vehicles are two fleets (fleet.js
// roadTruck and roadCar); the inbound ones are written once, the outbound ones each frame as they move.
import * as THREE from 'three';
import * as K from './kit.js';
import * as F from './fleet.js';

// the waves' speed back through the queue (about 18 km/h), and the gaps at a standstill
export const W = 5;
const gapOf = (rnd) => 2.4 + 2.8 * rnd();
const CABS = ['#e3e3de', '#9b1c1c', '#36639a', '#5a6168', '#c9c9c4', '#6b7378', '#b8552a', '#4d7a49', '#ece9e0', '#8a3343'];
const VANS = ['#e8e8e4', '#d9dad6', '#c9ccce', '#f0efe9', '#9ea3a6', '#e4e1d6'];
const CARS = ['#e6e6e2', '#c3c6c8', '#8e9396', '#5b6166', '#3a4045', '#7a1f22', '#2b4a78', '#d9d4c5', '#3d4f46', '#a33a1e', '#b8b9b4'];
// trailer kinds by share, and car shapes as [share, length scale, height scale] (sedan, SUV, pickup, compact, minivan)
const KINDS = [['c40', 0.45], ['c20', 0.15], ['c45', 0.05], ['van', 0.2], ['bare', 0.07], ['bob', 0.08]];
const SHAPES = [[0.35, 1, 1], [0.3, 1.02, 1.2], [0.15, 1.17, 1.25], [0.12, 0.9, 0.98], [0.08, 1.06, 1.22]];
const draw = (rnd, list) => { let u = rnd(); for (const it of list) { u -= it[it.length === 2 ? 1 : 0]; if (u < 0) return it; } return list[list.length - 1]; };

// stop and go, as distance gone by time t: a period P s, moving for its first f (speed v sin², peaking at v), then
// standing; phase ph; 0 at t = 0
function stopGo({ P, f, v, ph = 0 }) {
  const G = (t) => { const u = t / P, n = Math.floor(u), m = Math.min(u - n, f); return P * (n * f / 2 + m / 2 - f * Math.sin(2 * Math.PI * m / f) / (4 * Math.PI)); };
  const G0 = G(ph);
  return (t) => v * (G(t + ph) - G0);
}

// lanes: [{ x, dir (-1 inbound, +1 outbound), from (inbound: the first vehicle's front z; outbound: the tail's front z at
// T = 0), go (outbound: stop-and-go params), meet (outbound, instead of from: { T, z, gap }, the front z a follower gap m
// behind the tail holds at T), trucks (the first n behind the gate are trucks: no cars come out of a terminal) }],
// end: where the land ends (z)
export function buildTraffic({ lanes, end, seed = 2604 }) {
  const rnd = K.mulberry(seed), group = new THREE.Group();
  const truck = F.roadTruck(), car = F.roadCar();
  // every vehicle in every lane, from the gate end: kind, length, paint, its gap at a standstill to the next one away from
  // the gate, and S. Inbound S is its front's distance back from the first one's; outbound, from the tail's front up to
  // its own (so S_j+1 = S_j + gap_j + len_j+1)
  let nT = 0, nC = 0;
  const L = lanes.map((spec) => {
    const v = [], reach = end - (spec.from ?? spec.meet.z) + (spec.dir > 0 ? 250 : 0);
    let carAt = 0, nt = 0, nc = 0, owed = 0;
    const cut = { car: 0, truck: 0 };
    for (let j = 0, s = 0; s < reach; j++) {
      // two trucks to every car: one car in each run of three, at a random place in it; a car's place among the trucks
      // nearest the gate goes to the first truck after them
      if (j % 3 === 0) carAt = Math.floor(rnd() * 3);
      const lead = j < (spec.trucks || 0), slot = j % 3 === carAt;
      let isCar = slot && !lead;
      if (slot && lead) owed++; else if (!slot && !lead && owed > 0) { owed--; isCar = true; }
      let it;
      if (isCar) { const [, ls, hs] = draw(rnd, SHAPES); it = { car: true, len: car.len * ls, sc: [1, hs, ls], body: CARS[Math.floor(rnd() * CARS.length)] }; }
      else { const [kind] = draw(rnd, KINDS); it = { car: false, kind, len: truck.pose(kind), cab: CABS[Math.floor(rnd() * CABS.length)], box: kind === 'van' ? VANS[Math.floor(rnd() * VANS.length)] : K.BOX_COLORS[Math.floor(rnd() * K.BOX_COLORS.length)] }; }
      it.gap = gapOf(rnd);
      if (spec.dir < 0) { it.S = s; s += it.len + it.gap; } else { it.S = j ? s + it.len : 0; s = it.S + it.gap; }
      // then a third of them taken out again, one in each run of three trucks and one in each three cars, so the mix holds:
      // the rest keep their places, and the road has gaps where those stood. An outbound lane keeps its tail (the dray
      // follows it in the recap)
      const k = it.car ? nc++ : nt++, kind = it.car ? 'car' : 'truck';
      if (k % 3 === 0) cut[kind] = Math.floor(rnd() * 3);
      if (k % 3 === cut[kind] && !(spec.dir > 0 && j === 0)) continue;
      it.i = it.car ? nC++ : nT++;
      v.push(it);
    }
    const D = spec.go ? stopGo(spec.go) : () => 0;
    const lane = { ...spec, v, D };
    if (spec.meet) { const d = v[0].len + spec.meet.gap; lane.from = spec.meet.z + d - D(spec.meet.T - d / W); }
    return lane;
  });
  const trucks = new K.Fleet(truck.root, nT), cars = new K.Fleet(car.root, nC);
  group.add(trucks.group, cars.group);
  // a vehicle with its front at z, heading its lane's way
  const put = (lane, it, z) => {
    if (it.car) { car.root.position.set(lane.x, 0, z); car.root.rotation.set(0, lane.dir > 0 ? 0 : Math.PI, 0); car.root.scale.set(...it.sc); cars.write(it.i, { body: it.body }); }
    else { truck.pose(it.kind); truck.root.position.set(lane.x, 0, z); truck.root.rotation.set(0, lane.dir > 0 ? 0 : Math.PI, 0); trucks.write(it.i, { cab: it.cab, box: it.box }); }
  };
  const hide = (it) => (it.car ? cars : trucks).hide(it.i);
  // the jam inbound: written once; the S of each is its front's distance back from the first one's
  for (const lane of L) if (lane.dir < 0) for (const it of lane.v) { const z = lane.from + it.S; if (z + it.len < end) put(lane, it, z); else hide(it); }
  const moving = L.filter((l) => l.dir > 0);
  // vehicle j's front at T: the tail's way, S_j up the lane and S_j / W s ahead in its stop-and-go
  const frontAt = (lane, it, T) => lane.from + it.S + lane.D(T + it.S / W);
  return {
    group, lanes: L, counts: { trucks: nT, cars: nC },
    // the outbound lanes at film time T; a vehicle written last at the same place isn't written again
    at(T) {
      for (const lane of moving) for (const it of lane.v) {
        const z = frontAt(lane, it, T);
        if (z - it.len < 400 || z > end - 2) { if (it.z !== null) { hide(it); it.z = null; } continue; }
        if (it.z === z) continue;
        put(lane, it, z); it.z = z;
      }
    },
    // the front z a follower gap m behind lane i's tail holds at T (and so never runs into it)
    behind(i, T, gap) { const lane = L[i], d = lane.v[0].len + gap; return lane.from + lane.D(T - d / W) - d; },
    lamps(k) { truck.lamps(k); car.lamps(k); },
  };
}
