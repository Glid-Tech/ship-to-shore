// Moving things: a vehicle set on a path by two points of its own (its axles), a trailer that follows its tractor's
// fifth wheel, a vehicle on rail by its guide wheels, and a box that rides its carrier (spreader, cart, chassis, deck)
// by copying the carrier's slot, never by being reparented. All pure functions of where along the path, so any T works.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

// put obj on a path so that its local z = za and z = zb points both lie on the path, at height y
export function placeOn(obj, path, s, za, zb, y = 0, flip = false) {
  _a.copy(path.at(s + za).p); _b.copy(path.at(s + zb).p);
  const yaw = Math.atan2(_b.x - _a.x, _b.z - _a.z), k = -za / (zb - za);
  obj.position.set(_a.x + (_b.x - _a.x) * k, y + _a.y + (_b.y - _a.y) * k, _a.z + (_b.z - _a.z) * k);
  obj.rotation.set(0, yaw + (flip ? Math.PI : 0), 0);
}
// a road vehicle along a path by its axles, facing along travel (or reversing: facing against it); its wheels roll
export function drive(V, path, s, { reverse = false, y = 0 } = {}) {
  const [a, b] = V.axles;
  if (reverse) placeOn(V.root, path, s, -b, -a, y, true);
  else placeOn(V.root, path, s, a, b, y);
  if (V.roll) V.roll(reverse ? -s : s);
}
// a road-rail vehicle on track: placed by its guide wheelsets, which sit on the rails
export function rail(V, path, s, { y = 0, flip = false } = {}) {
  const [a, b] = V.railAxles || V.axles;
  if (flip) placeOn(V.root, path, s, -b, -a, y, true);
  else placeOn(V.root, path, s, a, b, y);
  if (V.roll) V.roll(flip ? -s : s);
}
// a trailer behind its tractor: its kingpin stays on the tractor's fifth wheel and it points from the path at sAxle
// (where its axle runs) toward the kingpin; T is the trailer rig (root, kingpin = local z of the kingpin, roll)
export function tow(T, fifth, path, sAxle, { y = 0 } = {}) {
  fifth.updateWorldMatrix(true, false);
  _p.setFromMatrixPosition(fifth.matrixWorld);
  _a.copy(path.at(sAxle).p);
  const yaw = Math.atan2(_p.x - _a.x, _p.z - _a.z);
  T.root.rotation.set(0, yaw, 0);
  T.root.position.set(_p.x - Math.sin(yaw) * T.kingpin, _a.y + y, _p.z - Math.cos(yaw) * T.kingpin);
  if (T.roll) T.roll(sAxle);
}
// a tractor and its trailer along a path: the tractor by its axles at s, the trailer's axle following on the path
export function haul(Tr, Tl, path, s) {
  drive(Tr, path, s);
  tow(Tl, Tr.fifth, path, s + Tr.fifth.position.z - Tl.kingpin);
}
// a box rides a carrier: the carrier's slot (an Object3D at the box's floor center, length along z) gives its pose
export function carry(box, slot) {
  slot.updateWorldMatrix(true, false);
  if (box.parent) { box.parent.updateWorldMatrix(true, false); _m.multiplyMatrices(_inv.copy(box.parent.matrixWorld).invert(), slot.matrixWorld); }
  else _m.copy(slot.matrixWorld);
  _m.decompose(box.position, box.quaternion, box.scale);
}
// a pose from a stored world matrix (a fleet copy's slot), same as carry
export function carryM(box, M) {
  if (box.parent) { box.parent.updateWorldMatrix(true, false); _m.multiplyMatrices(_inv.copy(box.parent.matrixWorld).invert(), M); }
  else _m.copy(M);
  _m.decompose(box.position, box.quaternion, box.scale);
}
