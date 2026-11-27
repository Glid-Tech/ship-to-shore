// A double-stack train, drawn with a handful of instanced meshes: two road locomotives and a string of well cars,
// each car carrying its containers. place(path, sHead) sets every unit on its two trucks along the path.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as K from './kit.js';

function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const by = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const ng = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(ng.attributes)) if (!['position', 'normal'].includes(k)) ng.deleteAttribute(k);
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(ng);
  });
  return [...by].map(([m, gs]) => ({ mat: m, geo: K.clean(mergeGeometries(gs)) }));
}

// loads: per car, a list of { z (along the car, floor center), L, H, tier (0 bottom, 1 top), color }
export function makeTrain({ cars = 24, locos = 2, seed = 5, hero = null, emptyChance = 0.08, holdHero = true } = {}) {
  const rnd = K.mulberry(seed);
  const group = new THREE.Group();
  const car = K.wellCar(), carParts = mergeByMaterial(car);
  const units = [];
  // locomotives are real groups (lamps, few of them)
  for (let i = 0; i < locos; i++) { const l = K.locomotive(); group.add(l); units.push({ kind: 'loco', obj: l, len: l.userData.len, tr: 7.3, flip: i > 0 }); }
  const carIMs = carParts.map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, cars); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im); return im; });
  const loads = [];
  for (let c = 0; c < cars; c++) {
    const list = [], isHero = hero && hero.car === c;
    const floor = car.userData.floor;
    if (isHero) {
      list.push({ z: -3.08, L: K.L20, H: K.CH, y: floor, color: K.BOX_COLORS[(c * 3) % K.BOX_COLORS.length] });
      if (!holdHero) list.push({ z: 3.08, L: K.L20, H: K.CH, y: floor, color: '#d4d7d0' });
    } else if (rnd() > emptyChance) {
      if (rnd() < 0.3) { list.push({ z: -3.08, L: K.L20, H: K.CH, y: floor, color: K.BOX_COLORS[Math.floor(rnd() * 14)] }); list.push({ z: 3.08, L: K.L20, H: K.CH, y: floor, color: K.BOX_COLORS[Math.floor(rnd() * 14)] }); }
      else list.push({ z: 0, L: K.L40, H: K.CH, y: floor, color: K.BOX_COLORS[Math.floor(rnd() * 14)] });
      if (rnd() < 0.8) { const big = rnd() < 0.55; list.push({ z: 0, L: big ? K.L53 : K.L40, H: big ? K.CH_HC : K.CH, y: floor + K.CH, color: big ? ['#c9c4b8', '#8b8f8a', '#b3381f', '#2c4c6e', '#e2e0d8'][Math.floor(rnd() * 5)] : K.BOX_COLORS[Math.floor(rnd() * 14)] }); }
    }
    loads.push(list);
    units.push({ kind: 'car', idx: c, len: car.userData.len, tr: car.userData.len / 2 - 1.5 });
  }
  // one instanced mesh per container size
  const sizes = new Map();
  loads.forEach((list, c) => list.forEach((b) => { const k = b.L + 'x' + b.H; if (!sizes.has(k)) sizes.set(k, []); sizes.get(k).push({ c, b }); }));
  const boxIMs = [];
  for (const [k, items] of sizes) {
    const [L, H] = k.split('x').map(Number);
    const im = new THREE.InstancedMesh(K.containerGeo(L, H), K.containerMaterial(), items.length);
    const col = new THREE.Color();
    items.forEach((it, i) => { col.set(it.b.color); im.setColorAt(i, col); });
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    group.add(im); boxIMs.push({ im, items });
  }
  const heroAnchor = new THREE.Object3D(); group.add(heroAnchor);
  const gap = 0.95;
  let length = 0; for (const u of units) length += u.len + gap; length -= gap;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const carM = [], local = new THREE.Matrix4(), tmp = new THREE.Matrix4(), pos = new THREE.Vector3();
  function unitMatrix(path, sc, tr, y, flip, out) {
    const A = path.at(sc - tr).p.clone(), B = path.at(sc + tr).p;
    let yaw = Math.atan2(B.x - A.x, B.z - A.z); if (flip) yaw += Math.PI;
    pos.set((A.x + B.x) / 2, y + (A.y + B.y) / 2, (A.z + B.z) / 2);
    q.setFromAxisAngle(up, yaw);
    return out.compose(pos, q, one);
  }
  return {
    group, units, length, heroAnchor, loads,
    // the head of the train (the lead locomotive's front) at sHead, moving toward larger s
    place(path, sHead, y = K.RAIL_TOP) {
      let s = sHead;
      for (const u of units) {
        const sc = s - u.len / 2;
        if (u.kind === 'loco') { unitMatrix(path, sc, u.tr, y, u.flip, m4); u.obj.matrixAutoUpdate = false; u.obj.matrix.copy(m4); }
        else { unitMatrix(path, sc, u.tr, y, false, m4); carM[u.idx] = (carM[u.idx] || new THREE.Matrix4()).copy(m4); for (const im of carIMs) im.setMatrixAt(u.idx, m4); }
        s -= u.len + gap;
      }
      for (const im of carIMs) im.instanceMatrix.needsUpdate = true;
      for (const { im, items } of boxIMs) {
        items.forEach((it, i) => { local.makeTranslation(0, it.b.y, it.b.z); tmp.multiplyMatrices(carM[it.c], local); im.setMatrixAt(i, tmp); });
        im.instanceMatrix.needsUpdate = true;
      }
      if (hero) { local.makeTranslation(0, car.userData.floor, 3.08); tmp.multiplyMatrices(carM[hero.car], local); heroAnchor.matrixAutoUpdate = false; heroAnchor.matrix.copy(tmp); heroAnchor.matrixWorldNeedsUpdate = true; }
    },
    // s of a car's center when the head is at sHead
    carCenter(c, sHead) { let s = sHead; for (const u of units) { if (u.kind === 'car' && u.idx === c) return s - u.len / 2; s -= u.len + gap; } return s; },
    lamps(k) { for (const u of units) if (u.kind === 'loco' && !u.flip) for (const l of u.obj.userData.lamps) l.visible = k > 0; },
  };
}
