// The box the film follows, picked out wherever it goes: its twelve edges in a color of its own, drawn in the
// intelligence layer (after the air, before bloom and depth of field), so they glow a little and blur with the shot. An
// edge shows solid where it can be seen and dashed where something else hides it (the stack it waits in, a crane leg, a
// truck); the far edges, hidden by the box itself, are left out. In a wide shot, where the box is a few dozen pixels
// across, a faint cyan glow fills it too, so it can be found at a glance among a thousand others: solid where the box
// can be seen and hatched where something hides it, so a box buried in a stack reads as in the stack, not floating in
// front of it. One per set, posed each frame from that set's hero box (main.js); a pure function of the box and the camera.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { CW, CH, L20 } from './kit.js';
import { ease, span } from './ai.js';

export const HERO = '#38d6ff';   // cyan: no pillar, party or box paint in the film uses it

// the edges sit 3 cm outside the box, so they win the depth test against its own faces
const PAD = 0.03, hx = CW / 2 + PAD, hz = L20 / 2 + PAD, y0 = -PAD, y1 = CH + PAD;
const C = [[-hx, y0, -hz], [hx, y0, -hz], [hx, y0, hz], [-hx, y0, hz], [-hx, y1, -hz], [hx, y1, -hz], [hx, y1, hz], [-hx, y1, hz]];
// each edge: its two corners and the two faces it bounds (faces 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z)
const E = [[0, 1, 2, 4], [1, 2, 2, 1], [2, 3, 2, 5], [3, 0, 2, 0], [4, 5, 3, 4], [5, 6, 3, 1], [6, 7, 3, 5], [7, 4, 3, 0],
  [0, 4, 0, 4], [1, 5, 1, 4], [2, 6, 1, 5], [3, 7, 0, 5]];
// the edges on a face the camera can see (mask: one bit per face); an edge with both its faces turned away is the box's own
const edgesOn = (mask) => { const p = []; for (const [a, b, f, g] of E) if ((mask >> f | mask >> g) & 1) p.push(...C[a], ...C[b]); return p; };

const mat = (hidden) => new LineMaterial({
  color: new THREE.Color(HERO).multiplyScalar(1.7), linewidth: hidden ? 1.6 : 2.2, worldUnits: false, toneMapped: false,
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  // hidden: only where the world is nearer than the edge, in dashes about 5 px long (dashScale turns meters into px)
  ...(hidden ? { depthFunc: THREE.GreaterDepth, dashed: true, dashSize: 5, gapSize: 4 } : {}),
});

export function follow() {
  const group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false;
  const all = new LineSegmentsGeometry().setPositions(edgesOn(63));
  const seen = new LineSegments2(all, mat(false)), hidden = new LineSegments2(all, mat(true));
  seen.frustumCulled = hidden.frustumCulled = false;
  // the glow in two parts that split every pixel between them (the same depth offset as the edges): solid where the
  // world is no nearer, and where it is, diagonal stripes on the box's own faces about 4 px apart (hatch: their period
  // in meters, set from the box's size on screen)
  const glow = (behind) => {
    const m = new THREE.MeshBasicMaterial({ color: HERO, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth });
    if (behind) {
      m.userData.hatch = { value: 1 };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uHatch = m.userData.hatch;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal; uniform float uHatch;')
          .replace('void main() {', 'void main() {\n  if (fract((vLocal.x + vLocal.y + vLocal.z) / uHatch) > 0.5) discard;');
      };
      m.customProgramCacheKey = () => 'follow-hatch';
    }
    return new THREE.Mesh(new THREE.BoxGeometry(2 * hx, y1 - y0, 2 * hz).translate(0, (y0 + y1) / 2, 0), m);
  };
  const fill = glow(false), fillHid = glow(true);
  fill.frustumCulled = fillHid.frustumCulled = false;
  group.add(fill, fillHid, seen, hidden);
  const cache = new Map(), inv = new THREE.Matrix4(), c = new THREE.Vector3();
  const geoFor = (mask) => {
    if (!cache.has(mask)) { const p = edgesOn(mask); cache.set(mask, p.length ? new LineSegmentsGeometry().setPositions(p) : null); }
    return cache.get(mask);
  };
  return {
    group,
    // pose on the box (its floor center, length along z) at strength k; viewH: the canvas's height in CSS px
    update(box, camera, k, viewH) {
      let on = k > 0.001; for (let o = box; on && o; o = o.parent) on = o.visible;
      group.visible = on; if (!on) return;
      box.updateWorldMatrix(true, false);
      group.matrix.multiplyMatrices(inv.copy(group.parent.matrixWorld).invert(), box.matrixWorld); group.matrixWorldNeedsUpdate = true;
      // the camera in the box's frame: which faces it sees, and how far it is from the box's middle
      c.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv.copy(box.matrixWorld).invert());
      const mask = (c.x < -CW / 2) | (c.x > CW / 2) << 1 | (c.y < 0) << 2 | (c.y > CH) << 3 | (c.z < -L20 / 2) << 4 | (c.z > L20 / 2) << 5;
      const g = geoFor(mask);
      hidden.visible = !!g;
      if (g && hidden.geometry !== g) { hidden.geometry = g; if (!g.userData.dist) { hidden.computeLineDistances(); g.userData.dist = true; } }
      const d = Math.max(1, c.set(c.x, c.y - CH / 2, c.z).length()), px = viewH / (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      hidden.material.dashScale = px;
      seen.material.opacity = k; hidden.material.opacity = 0.7 * k;
      // the glow: full while the box is under 60 px long on screen, gone by 140
      fill.material.opacity = fillHid.material.opacity = 0.4 * k * (1 - ease(span(L20 * px, 60, 140)));
      fill.visible = fillHid.visible = fill.material.opacity > 0.002;
      fillHid.material.userData.hatch.value = 4 * Math.SQRT2 / px;
    },
  };
}
