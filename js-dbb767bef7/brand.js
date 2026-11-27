// The Glīd mark and the vehicles' livery, drawn on canvases from the logo's own paths (the <symbol id="glid-mark"> in
// the page), so there are no image files: the round badge, the bare G, the full lockup, and the wordmarks, "ST" with
// "ŌRM" knocked out of a white tab as on the vehicles. No memorial or flag decals.
import * as THREE from 'three';

let P = null;
function paths() {
  if (P) return P;
  const ds = [...document.querySelectorAll('#glid-mark path')].map((p) => p.getAttribute('d'));
  const x0 = (d) => parseFloat(d.replace(/^\s*M\s*/i, ''));
  P = { icon: ds.filter((d) => x0(d) < 45).map((d) => new Path2D(d)), all: ds.map((d) => new Path2D(d)) };
  return P;
}
const cache = new Map();
function tex(key, w, h, draw) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData.aspect = w / h;
  cache.set(key, t);
  return t;
}
// the round mark alone (the logo's first 40 units)
export const badgeTex = (color = '#eceee8') => tex('badge|' + color, 256, 256, (x, w, h) => { x.scale(w / 40, h / 40); x.fillStyle = color; for (const p of paths().icon) x.fill(p); });
// the bare G, the shape the round mark knocks out of its disc: a disc just inside the mark's, less the mark
export const markTex = (color = '#eceee8') => tex('mark|' + color, 256, 256, (x, w, h) => {
  x.scale(w / 40, h / 40); x.fillStyle = color; x.beginPath(); x.arc(20, 20, 19.2, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = 'destination-out'; for (const p of paths().icon) x.fill(p);
});
// the whole lockup, mark and letters (172 × 40)
export const lockupTex = (color = '#eceee8') => tex('lockup|' + color, 1032, 240, (x, w, h) => { x.scale(w / 172, h / 40); x.fillStyle = color; for (const p of paths().all) x.fill(p); });
// a vehicle's wordmark: `a` in letters, then `b` knocked out of a rounded tab
export function wordmarkTex(a, b, { color = '#eceee8', ink = '#2a2c28' } = {}) {
  const font = '500 150px Sora, system-ui, sans-serif', pad = 28, gap = 16, m = 12;
  const probe = document.createElement('canvas').getContext('2d'); probe.font = font;
  const wa = probe.measureText(a).width, wb = probe.measureText(b).width;
  const W = Math.ceil(m + wa + gap + wb + 2 * pad + m), H = 240;
  return tex('wm|' + a + '|' + b + '|' + color, W, H, (x) => {
    x.font = font; x.textBaseline = 'alphabetic'; x.fillStyle = color;
    const base = 178;
    x.fillText(a, m, base);
    const tx = m + wa + gap;
    x.beginPath(); x.roundRect(tx, 22, wb + 2 * pad, 196, 30); x.fill();
    x.fillStyle = ink; x.fillText(b, tx + pad, base);
  });
}
// a decal: a texture on a small plane held just off its surface (polygon offset), height h, width from the texture
export function decal(t, h, { w = h * (t.userData.aspect || 1), rough = 0.7, metal = 0, emissive = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: rough, metalness: metal, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  if (emissive) { m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = t; m.emissiveIntensity = emissive; }
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  o.receiveShadow = true;
  return o;
}
// the same decal on both sides of a body, reading forward on each (no mirrored letters): at x = ±hx, centered at (y, z)
export function sides(parent, t, h, hx, y, z, opts) {
  for (const s of [-1, 1]) { const d = decal(t, h, opts); d.position.set(s * hx, y, z); d.rotation.y = s * Math.PI / 2; parent.add(d); }
}
