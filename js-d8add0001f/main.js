// The player: builds the sets behind a loading veil, then plays the film as a pure function of its clock T.
// Each frame: find the chapter and shot, run the chapter's actions, place the camera, light it from the clock's hour,
// render it through the post chain, and draw the HUD: the elapsed timer and free-time meter (top right), the lower
// third, the tally, labels pinned to the world, title cards, and the stage rail grouped by act.
import * as THREE from 'three';
import { makePost } from './post.js';
import { makeSky, dayLook, look } from './sky.js';
import { PILLAR, env, ease, span, clamp01 } from './ai.js';
import { CHAPTERS, TOTAL, chapterAt, chapterStart } from './film.js';
import * as clock from './clock.js';
import { buildPort } from './sets/port.js';
import { buildTransload } from './sets/transload.js';
import { follow } from './follow.js';
import { makeScore } from './score.js';
import { cullFleets } from './kit.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
// reduced motion: the OS setting, or ?reduce=1 to check it in dev; the root's .reduce class turns off the HUD's motion
const reduced = qs.has('reduce') || matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('reduce', reduced);
const coarse = matchMedia('(pointer: coarse)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

function veil(p, msg) { $('veilBar').style.width = Math.round(p * 100) + '%'; if (msg) $('veilMsg').textContent = msg; }
function fail(msg) { const m = $('veilMsg'); m.className = 'err'; m.textContent = msg; $('veilBar').style.background = 'var(--p-sentinel)'; }

// ---------------------------------------------------------------- renderer, camera, scenes
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('no webgl2');
} catch (e) {
  fail('This film needs WebGL 2, and this browser or device has it turned off. Try a current desktop browser.');
  throw e;
}
const maxScale = coarse ? 0.85 : 1;
// detail: the radius, in CSS pixels, under which a fleet's part is skipped (kit.js cullFleets); a phone draws fewer
const quality = { renderScale: maxScale, msaa: coarse ? 2 : 4, shadowMap: coarse ? 1024 : 2048, detail: coarse ? 2 : 1 };
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const camera = new THREE.PerspectiveCamera(36, 2.2, 0.3, 5000);
const scene = new THREE.Scene(), holo = new THREE.Scene();
const FILM = 2.2;
let filmAspect = FILM, dirty = true;
function layout() {
  const W = innerWidth, H = innerHeight, a = W / H;
  let h = H;
  if (a > 1.1) h = Math.min(H, Math.round(W / Math.min(FILM, a * 1.25)));
  const top = Math.round((H - h) / 2);
  canvas.style.top = top + 'px'; canvas.style.height = h + 'px'; canvas.style.width = W + 'px';
  renderer.setSize(W, h, false);
  const R = document.documentElement.style;
  R.setProperty('--film-top', top + 'px'); R.setProperty('--film-h', h + 'px'); R.setProperty('--bar', top + 'px');
  document.documentElement.classList.toggle('has-bars', top >= 60);
  filmAspect = W / h; camera.aspect = filmAspect;
  dirty = true;
}
layout();
addEventListener('resize', layout);

const sky = makeSky(renderer, quality);
scene.add(sky.dome, sky.key, sky.fill, sky.target);
const post = makePost(renderer, quality);

// ---------------------------------------------------------------- the film state
const S = {};
const ctx = { T: 0, camera, flash: 0, tm: null, clock };
let T = 0, playing = false, curI = -1, trans = null, seeking = false;

// the light: a chapter or shot may fix a look; otherwise it follows the clock's hour of the day
function applySky(L, set) {
  sky.apply(L);
  scene.environment = sky.state.env; scene.environmentIntensity = sky.state.envIntensity;
  const a = post.air.uniforms;
  a.uSunDir.value.copy(L.sunDir);
  a.uSunColor.value.copy(L.sunLight).multiplyScalar(0.05);
  a.uHaze.value = L.haze[0]; a.uHazeH.value = L.haze[1];
  a.uHazeColor.value.copy(L.hazeColor);
  a.uGroundFog.value = L.fog[0]; a.uGroundFogH.value = L.fog[1];
  const f = post.fin.uniforms;
  f.uExposure.value = L.exposure; f.uTint.value.set(...L.tint);
  if (reduced) { f.uGrain.value = 0.012; f.uAberr.value = 0; }
  post.bloom.strength = L.bloom;
  if (set && set.lamps) set.lamps(L.lamps);
}
// hide every piece of the intelligence layer in a set; the chapter's actions bring back what they use
function resetHolo(set) { for (const o of set.holo.children) if (o.userData && typeof o.userData.set === 'function') o.userData.set(0, 0); }

function enterChapter(i, natural) {
  const c = CHAPTERS[i], prev = CHAPTERS[curI];
  for (const k in S) { const on = k === c.set; S[k].world.visible = on; S[k].holo.visible = on; }
  resetHolo(S[c.set]);
  c.enter(S);
  hudEnter(c);
  if (natural && prev) { post.hold(); trans = { t0: chapterStart(i), d: prev.set === c.set ? 0.9 : 1.3, wipe: prev.set !== c.set && !reduced }; }
  else trans = null;
  curI = i;
}

// ---------------------------------------------------------------- the viewer's own view
// drag the picture to swing the camera around what the shot looks at (yaw) and up or down (pitch, never lower than 2°
// above level); wheel or pinch to move in and out (a factor on the shot's distance). It's an offset on the director's
// camera and never film state: the next cut clears it, as do a double-click and the Reset view button
const PHI_MIN = 0.08, PHI_MAX = Math.PI / 2 - 0.035;
const view = { yaw: 0, pitch: 0, zoom: 1, shot: -1, phi0: 1 };
const viewOn = () => view.yaw !== 0 || view.pitch !== 0 || view.zoom !== 1;
function setView(yaw, pitch, zoom) {
  view.yaw = yaw; view.pitch = THREE.MathUtils.clamp(pitch, PHI_MIN - view.phi0, PHI_MAX - view.phi0); view.zoom = THREE.MathUtils.clamp(zoom, 0.35, 3);
  $('resetView').hidden = !viewOn(); dirty = true;
}
const resetView = () => setView(0, 0, 1);
{
  const ptrs = new Map(); let pinch0 = 0, zoom0 = 1;
  const spread = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.classList.add('grabbing');
    if (ptrs.size === 2) { pinch0 = spread(); zoom0 = view.zoom; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { const k = Math.PI / Math.max(1, canvas.clientHeight); setView(view.yaw - dx * k, view.pitch - dy * k, view.zoom); }
    else if (ptrs.size === 2 && pinch0) setView(view.yaw, view.pitch, zoom0 * pinch0 / spread());
  });
  const drop = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (!ptrs.size) canvas.classList.remove('grabbing'); };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  // a trackpad pinch arrives as a wheel with ctrlKey, in bigger steps
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); setView(view.yaw, view.pitch, view.zoom * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });
  canvas.addEventListener('dblclick', resetView);
}

// ---------------------------------------------------------------- camera
const _look = new THREE.Vector3(), _off = new THREE.Vector3(), _sph = new THREE.Spherical();
function applyCam(sh, Tn) {
  let dist = sh.p.distanceTo(sh.l);
  camera.position.copy(sh.p);
  _look.copy(sh.l);
  if (!reduced && !sh.still) {
    // a slow, deterministic drift, as if the camera breathes
    const a = Math.min(dist, 400) * 0.0035;
    camera.position.x += (Math.sin(Tn * 0.53) + 0.5 * Math.sin(Tn * 1.31 + 1.7)) * a;
    camera.position.y += (Math.sin(Tn * 0.71 + 0.4) + 0.4 * Math.sin(Tn * 1.77)) * a * 0.6;
    _look.x += Math.sin(Tn * 0.37 + 2.1) * a * 0.5; _look.y += Math.sin(Tn * 0.61) * a * 0.3;
  }
  // the viewer's offset, about the look point
  _sph.setFromVector3(_off.subVectors(camera.position, _look)); view.phi0 = _sph.phi;
  if (viewOn()) {
    _sph.theta += view.yaw; _sph.phi = THREE.MathUtils.clamp(_sph.phi + view.pitch, PHI_MIN, PHI_MAX); _sph.radius *= view.zoom;
    camera.position.copy(_look).add(_off.setFromSpherical(_sph)); camera.position.y = Math.max(camera.position.y, 1.2);
    dist = camera.position.distanceTo(_look);
  }
  camera.lookAt(_look);
  const k = Math.max(1, Math.pow(2.0 / filmAspect, 0.6));
  camera.fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(sh.fov) / 2) * k) * 180 / Math.PI;
  camera.near = sh.near ?? 0.3; camera.far = sh.far ?? 6000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const f = post.fin.uniforms, h = renderer.domElement.height * quality.renderScale;
  f.uDof.value = sh.ap ? 9 * h / 1000 : 0;
  f.uFocus.value = sh.focus === 'look' || !sh.focus ? dist : sh.focus;
  f.uAperture.value = sh.ap ?? 0;
}

// ---------------------------------------------------------------- one frame of the film at time Tn
function renderAt(Tn) {
  const ch = chapterAt(Tn);
  if (ch.i !== curI) enterChapter(ch.i, !seeking && playing && ch.i === curI + 1);
  const c = ch.c, t = ch.t, tm = clock.timerAt(Tn);
  ctx.T = Tn; ctx.flash = 0; ctx.tm = tm;
  c.act(t, S, ctx);
  const shot = c.shots.find((s) => t >= s.t0 && t < s.t1) || c.shots[c.shots.length - 1];
  const sid = ch.i * 100 + c.shots.indexOf(shot);
  if (sid !== view.shot) { view.shot = sid; if (viewOn()) resetView(); }   // a cut goes back to the director's camera
  const sh = shot.cam(t, S, ctx);
  applyCam(sh, Tn);
  ctx.flash = 0;
  c.act(t, S, ctx);                 // again, so cards face this frame's camera
  applySky(sh.look ? look(sh.look) : c.look ? look(c.look) : dayLook(tm.hour), S[c.set]);
  if (sh.shadow) sky.aim(sh.shadow[0], sh.shadow[1] * THREE.MathUtils.clamp(view.zoom, 1, 2));   // a wider shadow map when pulled back   // after the look, so the key comes from this frame's sun
  sky.uniforms.uTime.value = Tn;
  sky.uniforms.uCloudT.value = Tn + (reduced ? 0 : tm.min * 0.25);   // clouds race with the clock, unless motion is reduced
  if (S[c.set].frame) S[c.set].frame(Tn, tm);
  // the box we follow, picked out unless the shot (or else the chapter) says follow: false
  if (S[c.set].follow) S[c.set].follow.update(S[c.set].box, camera, (shot.follow ?? c.follow) === false ? 0 : 1, renderer.domElement.clientHeight);
  cullFleets(camera, renderer.domElement.clientHeight, quality.detail);   // last, once every fleet holds this frame's poses
  const f = post.fin.uniforms;
  f.uTime.value = Tn; f.uFlash.value = ctx.flash;
  f.uFade.value = ease(span(Tn, 0, 1.8));
  let mix = 1, wipe = false;
  if (trans) { const k = (Tn - trans.t0) / trans.d; if (k >= 1 || k < 0) trans = null; else { mix = ease(k); wipe = trans.wipe; } }
  post.render(scene, holo, camera, { bloom: true, mix, wipe });
  hudFrame(c, t, Tn, tm);
}

// ---------------------------------------------------------------- HUD
const pad = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const mark = (h = '') => `<svg viewBox="0 0 172 40" role="img" aria-label="Glīd"${h}><use href="#glid-mark"/></svg>`;
// the stage rail, a row per act
const stageEls = [];
CHAPTERS.forEach((c, i) => {
  if (!c.n) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'stage';
  b.innerHTML = `<span class="n">${pad(c.n)}</span><span class="l">${esc(c.label)}</span><i class="fill"></i>`;
  b.setAttribute('aria-label', `Stage ${c.n}, ${c.part === 1 ? 'Today' : 'With Glīd'}: ${c.label}`);
  b.addEventListener('click', () => seek(chapterStart(i) + 0.01));
  $('act' + c.part).appendChild(b);
  stageEls.push({ i, el: b, fill: b.querySelector('.fill') });
});
// who a line or a label speaks for: an EZRA-1SIX pillar (Act II) or a party holding the box (Act I)
const PARTY = { terminal: 'Terminal', carrier: 'Carrier', cbp: 'CBP', trucker: 'Trucker', chassis: 'Chassis pool' };
const PNAME = { ...Object.fromEntries(Object.entries(PILLAR).map(([k, v]) => [k, v.name])), ...PARTY, glid: 'Glīd', warn: 'Risk', money: 'Demurrage' };
let chipEls = [], cardEls = [], lineEls = [];
const legendEls = [...document.querySelectorAll('#legend [data-p]')];

const TT = clock.totals.today, TG = clock.totals.glid, fs = clock.fmtShort;
function cardHTML(k) {
  if (k.kind === 'title') return `<div class="card card-title"><div class="mark">${mark()}</div><h1>Ship to Shore</h1><p class="sub">One box. One port. Two ways out.</p></div>`;
  if (k.kind === 'quote') return `<div class="card card-quote"${k.top ? ` style="top: ${k.top}"` : ''}><p class="over">${esc(k.over)}</p><p class="big">${esc(k.big)}</p>${k.sub ? `<p class="sub">${esc(k.sub)}</p>` : ''}</div>`;
  if (k.kind === 'recap') return `<div class="card card-recap"><p class="over">Today<em>·</em>${clock.fmtCal(TT.door)}</p>
      <p class="big"><b>${clock.fmtDur(TT.door)}</b> from all fast to the transload door.</p>
      <div class="stats"><div><b>${TT.lifts}</b><small>Crane lifts · ${TT.rehandles} rehandles</small></div><div><b>${TT.machines}</b><small>Machines hold it</small></div>
      <div><b>${TT.handoffs}</b><small>Handoffs</small></div><div><b>${TT.visit} min</b><small>Truck visit</small></div></div>
      <p class="foot">Free time used: <em>${fs(TT.freeUsed).replace(/ \d+m$/, '')} of 4 working days</em>. It left a day inside free time, as most do. Miss the Last Free Day and it’s <em>${clock.money(clock.TARIFF[0][1])} a day</em>; and the empty owes detention after 4 free working days, <em>$${clock.DETENTION} a day</em>.</p></div>`;
  if (k.kind === 'compare') {
    const row = (h, a, b, as = '', bs = '') => `<tr><th scope="row">${h}</th><td>${a}${as ? `<small>${as}</small>` : ''}</td><td class="g">${b}${bs ? `<small>${bs}</small>` : ''}</td></tr>`;
    return `<div class="card card-compare"><p class="over">The same box, the same call</p><h2>Ship to shore, two ways.</h2>
      <table class="cmp"><thead><tr><th></th><th>Today</th><th class="g">With Glīd</th></tr></thead><tbody>
      ${row('Ship tied up → box at the transload door', fs(TT.door), fs(TG.door))}
      ${row('Crane hook → transload door', fs(TT.hookToDoor), fs(TG.hookToDoor))}
      ${row('Crane lifts needed', TT.lifts, TG.lifts, `${TT.lifts - TT.rehandles} of the box + ${TT.rehandles} rehandles`, 'straight from the hook')}
      ${row('Machines that hold it', TT.machines, TG.machines, 'STS crane, yard tractor, RTG, dray truck', 'STS crane, Stōrm')}
      ${row('Handoffs', TT.handoffs, TG.handoffs, '', 'ship → crane → Stōrm → door 3')}
      ${row('Free time used', fs(TT.freeUsed).replace(/ \d+m$/, '') + ' of 4 working days', 'none')}
      ${row('Gate queue and truck visit', TT.visit + ' min', 'none', '', 'left on rail')}
      </tbody></table>
      <p class="foot">With Glīd the pallets reach the consignee at ${fs(TG.pallets)} after all fast. Today’s column is a typical case built from sourced, dated public figures; Glīd’s is an illustrative scenario: design intent, subject to testing and validation.</p></div>`;
  }
  if (k.kind === 'end') return `<div class="card card-end"><div class="mark">${mark()}</div>
      <p class="tagline">Road<span>\\</span>Rail synchronized</p><p class="unit">Stōrm <span>\\</span> Rāden <span>\\</span> EZRA-1SIX</p>
      <p class="credit">After IANA’s “AI: An Intelligent Container Journey” (<a href="https://www.intermodal.org/an-intelligent-container-journey" target="_blank" rel="noopener">intermodal.org</a>). Port figures: the World Bank’s port performance index (2024), LA/LB dwell data (Sept–Oct 2026), a California carrier tariff (6 Aug 2026), PierPass and the Clean Truck Fund, and published port studies, as typical public numbers. Illustrative scenario; capabilities shown are design intent, subject to testing and validation. No real ship, carrier or terminal is shown.</p>
      <button type="button" data-replay><svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor"><path d="M6 1a5 5 0 1 0 5 5h-1.6A3.4 3.4 0 1 1 6 2.6V5l3.2-2.8L6-.6z"/></svg>Watch again</button></div>`;
  return '';
}

function hudEnter(c) {
  // lower third
  if (c.head) {
    $('kicker').innerHTML = `${pad(c.n)}<span>\\</span>${esc(c.label)}<span>\\</span><em>${c.part === 1 ? 'Today' : 'With Glīd'}</em>`;
    $('tag').textContent = c.head.tag;
    $('challengeK').textContent = c.head.k || (c.part === 1 ? 'The cost' : 'The change');
    $('challenge').classList.toggle('good', c.part === 2);
    $('challengeText').textContent = c.head.challenge;
    $('lines').innerHTML = (c.lines || []).map((l) => `<li data-state="off" style="--c: var(--p-${l.p})"><span class="pill"><i></i>${esc(PNAME[l.p])}</span><span class="txt">${esc(l.text)}</span></li>`).join('');
    lineEls = [...$('lines').children];
  } else { lineEls = []; }
  $('lower').style.visibility = 'hidden';
  // world labels
  $('chips').innerHTML = (c.chips || []).map((k) => `<div class="chip${k.p === 'warn' ? ' warn' : k.p === 'money' ? ' money' : ''}" style="--c: var(--p-${k.p})"><span class="stem"></span><span class="dot"></span><div class="box"><span class="k">${esc(k.k || PNAME[k.p])}</span><b>${esc(k.text)}</b><small>${esc(k.sub)}</small></div></div>`).join('');
  chipEls = [...$('chips').children].map((el, j) => ({ el, def: c.chips[j], box: el.querySelector('.box'), w: 0, h: 0 }));
  // title cards
  $('cards').innerHTML = (c.cards || []).map(cardHTML).join('');
  cardEls = [...$('cards').children].map((el, j) => ({ el, def: c.cards[j] }));
  const rb = $('cards').querySelector('[data-replay]');
  if (rb) rb.addEventListener('click', () => { seek(0); play(); });
  // the act's furniture
  $('legend').style.display = c.part === 2 && c.n ? '' : 'none';
  $('tGhost').hidden = c.part !== 2;
  $('tGhostV').innerHTML = dhm(clock.split(TT.door)); $('tGhostC').textContent = clock.fmtCal(TT.door);
  lastTally = null;                 // force a redraw: "hidden" is also the empty string
}

const _v = new THREE.Vector3();
let lastTc = '', lastVal = '', lastCal = '', lastStep = '', lastRate = '', lastTally = '', lastMeter = '', lastSaid = '', freeWas = null;
function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
const speedTxt = (x) => { const n = Math.round(x), p = Math.pow(10, Math.max(0, String(n).length - 2)); return '×' + (Math.round(n / p) * p).toLocaleString('en-US'); };
function say(s) { if (s && s !== lastSaid) { lastSaid = s; $('live').textContent = s; } }
// an elapsed time as the timer draws it: 3d 21h 30m, units small
const dhm = (d, m = pad(d.m)) => `${d.d}<i>d</i>${pad(d.h)}<i>h</i>${m}<i>m</i>`;

function hudFrame(c, t, Tn, tm) {
  // the panels a world label must keep clear of, as laid out for the last frame (read before any write: no reflow)
  const ft = canvas.getBoundingClientRect().top, keepOut = [];
  for (const el of [$('lower'), $('side')]) {
    if (el.style.visibility === 'hidden' || +(el.style.opacity || 1) <= 0.01 || !el.offsetParent) continue;
    const r = el.getBoundingClientRect(); keepOut.push({ x0: r.left, x1: r.right, y0: r.top - ft, y1: r.bottom - ft });
  }
  // the timer: elapsed since all fast, the calendar, the step and how hard the clock is racing
  const racing = tm.speed > 90, d = clock.split(tm.min);
  const val = dhm(d, reduced && racing ? '--' : pad(d.m));
  if (val !== lastVal) { $('tVal').innerHTML = val; lastVal = val; }
  const cal = reduced && racing ? tm.cal.slice(0, -2) + '--' : tm.cal;
  if (cal !== lastCal) { $('tCal').textContent = cal; lastCal = cal; }
  const rate = racing ? speedTxt(tm.speed) : '';
  if (rate !== lastRate) { const r = $('tRate'); r.textContent = rate || '×1'; r.style.visibility = rate ? 'visible' : 'hidden'; r.setAttribute('aria-hidden', 'true'); lastRate = rate; }
  const step = tm.step ? `<b>${esc(tm.step)}</b>${tm.typical ? ' · ' + esc(tm.typical) : ''}` : '';
  if (step !== lastStep) {
    lastStep = step;
    if (tm.step) say(`${c.n ? `Stage ${c.n}, ${c.label}. ` : ''}${tm.step}${tm.typical ? ': ' + tm.typical : ''}. Elapsed ${d.d} days ${d.h} hours ${d.m} minutes since the ship tied up.`);
  }
  $('timer').style.opacity = c.id === 'finale' ? String(1 - ease(span(t, 0.2, 1.6))) : '1';
  // the free-time meter
  let meter = '';
  const f = clock.freeAt(tm.min);
  if (tm.meter) {
    const left = clock.split(f.left), out = c.id === 'gate' && t > 27.2;
    meter = [f.started ? `${left.d}d ${pad(left.h)}h left` : 'starts Tue 03:00', ((1 - f.frac) * 100).toFixed(1), f.left < 1440 ? 1 : 0,
      out ? `Out Thursday, a day inside free time: <em>$0</em> demurrage; gate fees <em>${clock.money(clock.GATE_FEE)}</em>.`
        : `Miss Friday: <em>${clock.money(clock.TARIFF[0][1])} a day</em> from Monday (closed-gate days, Sat and Sun here, aren’t billed).`].join('|');
  }
  if (meter !== lastMeter) {
    $('meter').hidden = !meter;
    if (meter) { const [l, w, low, note] = meter.split('|'); $('mLeft').textContent = l; $('mFill').style.width = w + '%'; $('mBar').classList.toggle('low', low === '1'); $('mNote').innerHTML = note; }
    lastMeter = meter;
  }
  if (tm.meter && f.started !== freeWas) { if (f.started && freeWas === false) say('Free time is running: 4 working days, Last Free Day Friday.'); }
  freeWas = tm.meter ? f.started : null;
  // the tally: this act's count, and in Act II, Today's beside it; the count that just changed lights for a moment
  const ty = clock.tallyAt(Tn), show = !!c.n || c.id === 'recap';
  const hit = ty.last && Tn >= ty.last.T && Tn - ty.last.T < 1.2 ? ty.last.kind : '';
  const tk = show ? [c.part, ty.lifts, ty.machines, ty.handoffs, ty.rehandles, hit].join('|') : '';
  if (tk !== lastTally) {
    const was = c.part === 2 ? [TT.lifts, TT.machines, TT.handoffs, TT.rehandles] : null, now = [ty.lifts, ty.machines, ty.handoffs, ty.rehandles];
    const cell = (j, label, kinds) => `<div><b${kinds.includes(hit) ? ' class="hit"' : ''}>${was ? `<s aria-label="Today ${was[j]}">${was[j]}</s>` : ''}${now[j]}</b><small>${label}</small></div>`;
    $('tally').innerHTML = show ? `<p class="tl">This box<b>${c.part === 1 ? ' · Today' : ' · With Glīd'}</b></p>${cell(0, 'Lifts', ['lift', 'rehandle'])}${cell(1, 'Machines', ['machine'])}${cell(2, 'Handoffs', ['handoff'])}${cell(3, 'Rehandles', ['rehandle'])}` : '';
    $('side').style.opacity = show ? '1' : '0';
    if (hit) say(`${{ machine: 'Machine', handoff: 'Handoff', rehandle: 'Rehandle', lift: 'Lift' }[hit]}: ${ty.last.label}.`);
    lastTally = tk;
  }
  // lower third
  const lower = $('lower');
  if (c.head) {
    const o = env(t, 0.2, c.dur - 0.2, 0.5);
    lower.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    lower.style.opacity = o.toFixed(3);
    let newest = -1; (c.lines || []).forEach((l, j) => { if (t >= l.at) newest = j; });
    const fh = canvas.clientHeight, keep = innerWidth < 560 ? 2 : fh >= 860 ? 4 : fh >= 680 ? 3 : 2;   // older lines give way on a short picture
    lineEls.forEach((el, j) => { const st = j > newest || j <= newest - keep ? 'off' : j === newest ? 'new' : 'old'; if (el.dataset.state !== st) el.dataset.state = st; });
    const active = new Set(); (c.lines || []).forEach((l, j) => { if (j <= newest && j > newest - 2) active.add(l.p); });
    legendEls.forEach((el) => el.classList.toggle('on', active.has(el.dataset.p)));
    $('legend').style.opacity = o.toFixed(3);
  } else {
    lower.style.visibility = 'hidden';
  }
  // world labels: project, then nudge apart, and up off the panels
  const W = canvas.clientWidth, H = canvas.clientHeight, placed = keepOut;
  for (const k of chipEls) {
    const o = env(t, k.def.t0, k.def.t1, 0.35);
    if (o <= 0.01) { k.el.style.visibility = 'hidden'; continue; }
    _v.copy(k.def.at(S, ctx)).project(camera);
    if (_v.z > 1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) { k.el.style.visibility = 'hidden'; continue; }
    const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H;
    if (!k.w) { k.w = k.box.offsetWidth || 180; k.h = k.box.offsetHeight || 52; }
    const flip = x + k.w > W - 20;
    let stem = 40;
    const bx0 = flip ? x - k.w : x, bx1 = flip ? x : x + k.w;
    for (const p of placed) {
      if (bx0 < p.x1 && bx1 > p.x0) { const top = y - stem - 5 - k.h, bot = y - stem - 5; if (top < p.y1 + 6 && bot > p.y0 - 6) stem += bot - (p.y0 - 8); }
    }
    stem = Math.min(stem, Math.max(16, y - k.h - 12));
    placed.push({ x0: bx0, x1: bx1, y0: y - stem - 5 - k.h, y1: y - stem - 5 });
    k.el.classList.toggle('flip', flip);
    k.el.style.setProperty('--stem', stem.toFixed(0) + 'px');
    k.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    k.el.style.opacity = o.toFixed(3);
    k.el.style.visibility = 'visible';
  }
  // title cards
  for (const k of cardEls) {
    const o = env(t, k.def.t0, k.def.t1, 0.8);
    k.el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
    k.el.style.opacity = o.toFixed(3);
    k.el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
  }
  // stage rail and transport
  for (const s of stageEls) {
    const st = chapterStart(s.i), dd = CHAPTERS[s.i].dur, k = clamp01((Tn - st) / dd);
    s.el.classList.toggle('on', s.i === curI);
    s.el.classList.toggle('done', Tn >= st + dd);
    s.fill.style.width = s.i === curI ? (k * 100).toFixed(2) + '%' : '';
  }
  const tc = fmt(Tn) + ' / ' + fmt(TOTAL);
  if (tc !== lastTc) { $('tc').textContent = tc; lastTc = tc; }
  if (!scrubbing) { $('scrub').value = Tn.toFixed(2); }
  $('scrub').style.setProperty('--pct', (Tn / TOTAL * 100).toFixed(2) + '%');
}

// ---------------------------------------------------------------- transport
let scrubbing = false, wasPlaying = false;
const ICON_PAUSE = '<path d="M2 1h3v10H2zM7 1h3v10H7z"/>', ICON_PLAY = '<path d="M2 1l9 5-9 5z"/>';
function setPlayUI() { $('playIcon').innerHTML = playing ? ICON_PAUSE : ICON_PLAY; $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
function play() { if (T >= TOTAL - 0.05) seek(0); playing = true; setPlayUI(); $('start').hidden = true; }
function pause() { playing = false; setPlayUI(); dirty = true; }
function seek(t) { seeking = true; T = THREE.MathUtils.clamp(t, 0, TOTAL - 0.001); trans = null; dirty = true; score.jump(); }
$('play').addEventListener('click', () => (playing ? pause() : play()));
$('resetView').addEventListener('click', resetView);
$('startBtn').addEventListener('click', play);
$('scrub').max = TOTAL.toFixed(2);
$('scrub').addEventListener('pointerdown', () => { scrubbing = true; wasPlaying = playing; playing = false; });
$('scrub').addEventListener('input', (e) => seek(+e.target.value));
const endScrub = () => { if (!scrubbing) return; scrubbing = false; if (wasPlaying) play(); else setPlayUI(); };
$('scrub').addEventListener('pointerup', endScrub); $('scrub').addEventListener('change', endScrub);
// a button reached from the keyboard keeps its own Space; a clicked one leaves Space to play and pause
const keyFocus = (el) => { try { return el.tagName === 'BUTTON' && el.matches(':focus-visible'); } catch (e) { return false; } };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.key !== ' ' && e.key !== 'm' && e.key !== 'M' && e.key !== '<' && e.key !== '>') return;
  if (e.key === ' ' && keyFocus(e.target)) return;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); playing ? pause() : play(); }
  else if (e.key === 'ArrowRight') seek(T + 5);
  else if (e.key === 'ArrowLeft') seek(T - 5);
  else if (/^[1-9]$/.test(e.key)) { const i = CHAPTERS.findIndex((c) => c.n === +e.key); if (i >= 0) seek(chapterStart(i) + 0.01); }
  else if ((e.key === 'm' || e.key === 'M') && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && score.supported) toggleSound();
  else if ((e.key === '>' || e.key === '<') && !e.metaKey && !e.ctrlKey) setSpeed(speed + (e.key === '>' ? 1 : -1));
});

// ---------------------------------------------------------------- sound: an original score, synthesized live, that follows T
const score = makeScore(CHAPTERS, { debug: qs.has('debug') });
const SOUND_KEY = 'glid-port.sound';
const ICON_SOUND = '<path d="M1 4.2h2.2l3.2-2.6v8.8L3.2 7.8H1z"/><path class="s" d="M8 4.3a2.4 2.4 0 0 1 0 3.4M9.4 2.8a4.4 4.4 0 0 1 0 6.4"/>';
const ICON_MUTE = '<path d="M1 4.2h2.2l3.2-2.6v8.8L3.2 7.8H1z"/><path class="s" d="M8.3 4.5l3 3m0-3l-3 3"/>';
let soundOn = true;
try { soundOn = localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) { /* storage blocked: sound stays on */ }
// a toggle keeps one name, "Sound", and says on or off through aria-pressed
function setSoundUI() { $('sound').setAttribute('aria-pressed', String(soundOn)); $('soundIcon').innerHTML = soundOn ? ICON_SOUND : ICON_MUTE; }
function toggleSound() {
  soundOn = !soundOn;
  try { localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); } catch (e) { /* not remembered, still applied */ }
  score.setOn(soundOn); score.unlock(); setSoundUI();
}
if (score.supported) { score.setOn(soundOn); setSoundUI(); $('sound').addEventListener('click', toggleSound); }
else $('sound').hidden = true;
// playback speed: 1×, 2× or 3× for the picture and the music; the film's own clock and its badge are unchanged
const SPEEDS = [1, 2, 3];
let speed = 1;
function setSpeed(s) {
  speed = Math.min(SPEEDS[SPEEDS.length - 1], Math.max(SPEEDS[0], s));
  const b = $('speed'); b.textContent = speed + '×'; b.classList.toggle('fast', speed !== 1); b.setAttribute('aria-label', `Playback speed ${speed}×`);
  score.setRate(speed);
}
$('speed').addEventListener('click', () => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]));
// browsers hold audio until a gesture: the first press or key anywhere wakes it, in step with the picture. The Sound
// button wakes it itself, after it has set on or off, so a first click to mute never plays a moment first.
const unlock = (e) => { if (!(e.target && e.target.closest && e.target.closest('#sound'))) score.unlock(); };
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(ev, unlock, { capture: true, passive: true });

// ---------------------------------------------------------------- the loop, with quality that follows the frame rate
let last = performance.now(), facc = 0, fn = 0;
function adapt(dt) {
  facc += dt; fn++;
  if (facc < 2.5) return;
  const avg = facc / fn; facc = 0; fn = 0;
  if (avg > 1 / 34 && quality.renderScale > 0.55) quality.renderScale = Math.max(0.55, +(quality.renderScale - 0.12).toFixed(2));
  else if (avg < 1 / 57 && quality.renderScale < maxScale) quality.renderScale = Math.min(maxScale, +(quality.renderScale + 0.05).toFixed(2));
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) {
    T += dt * speed; dirty = true; adapt(dt);
    if (T >= TOTAL) { T = TOTAL - 0.001; playing = false; setPlayUI(); }
  }
  score.frame(T, playing);
  if (!dirty) return;
  dirty = false;
  renderAt(T);
  seeking = false;
}

// ---------------------------------------------------------------- checks, for the console with ?debug
// what the scene pass drew last frame (calls, tris) and what its shadow map drew (shadow: three.js leaves those out of
// renderer.info, so with ?debug the shadow map's render is counted), and a hash of the frame at film time t (seek in,
// render, read the pixels), so "any T renders the same however you reach it" can be tested
let shadowCalls = 0;
function countShadows() {
  const sm = renderer.shadowMap, r0 = sm.render;
  sm.render = function (lights, ...a) { const c0 = renderer.info.render.calls; r0.call(this, lights, ...a); if (lights.length) shadowCalls = renderer.info.render.calls - c0; };
}
function stats() { return { ...post.sceneInfo, shadow: shadowCalls }; }
function hashAt(t) {
  seek(t); renderAt(T); seeking = false;
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let a = 2166136261 >>> 0; for (let i = 0; i < px.length; i += 7) { a ^= px[i]; a = Math.imul(a, 16777619) >>> 0; }
  return a.toString(16);
}

// ---------------------------------------------------------------- boot
async function boot() {
  veil(0.03, 'Loading type');
  await Promise.race([Promise.all(['600 44px Sora', '600 30px Sora', '400 30px Manrope', '700 92px "JetBrains Mono"', '500 22px "JetBrains Mono"'].map((f) => document.fonts.load(f))).catch(() => {}), wait(3500)]);
  const builds = [['port', 'The terminal', buildPort], ['transload', 'The transload', buildTransload]];
  for (let k = 0; k < builds.length; k++) {
    const [key, label, fn] = builds[k];
    veil(0.08 + 0.5 * k / builds.length, 'Building ' + label.toLowerCase());
    await nextFrame();
    const s = fn({ renderer });
    s.world.visible = s.holo.visible = false;
    if (s.box) { s.follow = follow(); s.holo.add(s.follow.group); }   // the box we follow, picked out in every shot
    scene.add(s.world); holo.add(s.holo);
    S[key] = s;
  }
  veil(0.62, 'Baking the light'); await nextFrame();
  sky.bakeAll();
  // render each chapter once behind the veil so shaders, textures and buffers are ready before they are needed
  for (let i = 0; i < CHAPTERS.length; i++) {
    veil(0.7 + 0.28 * i / CHAPTERS.length, 'Setting the scene');
    await nextFrame();
    seeking = true; renderAt(chapterStart(i) + Math.min(6, CHAPTERS[i].dur / 2));
  }
  const fromHash = CHAPTERS.findIndex((c) => '#' + c.id === location.hash);
  const t0 = qs.has('t') ? +qs.get('t') : fromHash >= 0 ? chapterStart(fromHash) + 0.01 : 0;
  seek(t0); renderAt(T); seeking = false;
  veil(1, '');
  if (qs.has('debug')) countShadows(), window.__film = { id: 'glid-port', S, seek, play, pause, setSpeed, get speed() { return speed; }, get T() { return T; }, renderer, camera, quality, chapterAt, CHAPTERS, renderAt, THREE, score, clock, sky, stats, hashAt, view, setView, resetView };
  const lift = () => { $('veil').classList.add('gone'); setTimeout(() => $('veil').remove(), 1200); };
  requestAnimationFrame(loop);
  if (qs.has('pause') || qs.has('t')) { lift(); setPlayUI(); dirty = true; return; }
  // browsers hold sound until a press, so the film waits for one: Start lifts the veil and plays, music and all
  $('veilMsg').textContent = 'Ready';
  const go = $('go'); go.hidden = false; $('vhint').hidden = false; go.focus({ preventScroll: true });
  go.addEventListener('click', () => { score.unlock(); lift(); play(); }, { once: true });
}
setPlayUI();
boot().catch((e) => { console.error(e); fail('The film could not load: ' + (e && e.message ? e.message : e) + '. Reload the page to try again.'); });
