// Camera and motion helpers for the chapters. A shot is { p, l, fov, near, far, shadow: [center, extent], look?, ap?,
// still? }; these build one, move one through points, and key a value along a route with a smooth speed. All are pure
// functions of chapter time.
import * as THREE from 'three';
import { ease, span } from './ai.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const cam = (p, l, fov = 35, o = {}) => ({ p, l, fov, ...o });
// a camera move through points, eased
export function move(t, t0, t1, pts, e = ease) {
  const k = e(span(t, t0, t1));
  if (pts.length === 2) return pts[0].clone().lerp(pts[1], k);
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoint(k);
}
// near and far planes by kind of shot (the plan's table)
export const AERIAL = { far: 14000, near: 2 }, CRANE = { far: 6000, near: 0.5 }, YARD = { far: 4000, near: 0.3 }, CLOSE = { far: 1500, near: 0.05 };

// a value through keys [[t, v, speed?], ...] with a smooth, monotone speed (Fritsch-Butland): where a vehicle is along
// its route. Speeds left out are zero at the ends (it starts or stops there) and chosen to keep it monotone inside
export function track(t, ks) {
  const n = ks.length;
  if (t <= ks[0][0]) return ks[0][1];
  if (t >= ks[n - 1][0]) return ks[n - 1][1];
  let i = 0; while (t > ks[i + 1][0]) i++;
  const sec = (j) => (ks[j + 1][1] - ks[j][1]) / (ks[j + 1][0] - ks[j][0]);
  const tan = (j) => { if (ks[j][2] !== undefined) return ks[j][2]; if (j === 0 || j === n - 1) return 0; const a = sec(j - 1), b = sec(j); return a * b <= 0 ? 0 : 2 / (1 / a + 1 / b); };
  const [t0, v0] = ks[i], [t1, v1] = ks[i + 1], h = t1 - t0, x = (t - t0) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * v0 + (x3 - 2 * x2 + x) * h * tan(i) + (3 * x2 - 2 * x3) * v1 + (x3 - x2) * h * tan(i + 1);
}
