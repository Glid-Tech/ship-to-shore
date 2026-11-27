// The score: an original soundtrack, synthesized live with Web Audio and locked to film time. Two acts: Today in D,
// darker, with a driving time-lapse and a riser into the dig-out; With Glīd a whole step up in E, with the theme home at
// the end. The
// arrangement is pure: what plays when, as a function of the bar and beat, with seeded variation by index and nothing
// random or wall-clock, so any moment can be heard directly. The engine schedules it a moment ahead on the audio
// clock, follows the picture through drift, and lets go cleanly on pause, seek and scrub.
// No samples and no files: detuned saws for the pad and its glow, a filtered saw pluck with a ping-pong echo, a
// sine sub, an FM bell for the theme, a sine kick and filtered noise, all into one procedural hall and a limiter.
import { CUES } from './cues.js';

// ---------------------------------------------------------------- the arrangement
export const BEAT = 0.6;                 // 100 bpm nominal; each chapter rounds to whole beats, so every cut lands on a downbeat
export const LAYERS = ['pad', 'glow', 'arp', 'bass', 'bell', 'perc', 'fx'];
export const REL = { pad: 2.2, glow: 2.6, arp: 0.7, bass: 0.16, bell: 2.0, perc: 0.02, fx: 0.05 };  // tails past the gate, s
export const CAP = { pad: 16, glow: 8, arp: 10, bass: 4, bell: 14, perc: 10, fx: 3, all: 56 };    // live voices at once
export const SUSTAIN = new Set(['pad', 'glow', 'bass']);   // lines that resume mid-note after a seek
export const GRACE = 0.04;   // a seek this soon after an onset still hears it (a chapter jump lands 10 ms past its downbeat)
// the film's chapters (cues.js is the source of truth, shared with the picture)
export { CUES };

// seeded variation: a hash of an index, never Math.random
const hash = (n, s = 0) => {
  let x = Math.imul(n | 0, 0x9E3779B1) ^ Math.imul((s | 0) + 1, 0x85EBCA77);
  x = Math.imul(x ^ (x >>> 15), 0x2C1B3C6D); x = Math.imul(x ^ (x >>> 12), 0x297A2D39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
};
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const val = (x, b, nb) => (Array.isArray(x) ? x[0] + (x[1] - x[0]) * b / Math.max(1, nb - 1) : x);
const range = (n) => Array.from({ length: n }, (_, i) => i);

// diatonic harmony: 'vi7', 'IVadd9', 'V/3', 'Vsus' as intervals above the key's tonic
const SCALE = [0, 2, 4, 5, 7, 9, 11], ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
const deg = (d, k) => SCALE[(d + k) % 7] + 12 * Math.floor((d + k) / 7);
export function chord(sym) {
  const m = /^(vii|vi|iv|v|iii|ii|i)(7)?(add9)?(sus2|sus)?(?:\/([35]))?$/i.exec(sym);
  if (!m) throw new Error('score: unknown chord ' + sym);
  const d = ROMAN.indexOf(m[1].toLowerCase());
  const root = deg(d, 0), third = deg(d, m[4] === 'sus' ? 3 : m[4] === 'sus2' ? 1 : 2), fifth = deg(d, 4);
  const color = m[2] ? deg(d, 6) : m[3] ? deg(d, 8) : null;
  return { sym, d, root, third, fifth, color, tones: color == null ? [root, third, fifth] : [root, third, fifth, color],
    bass: m[5] === '3' ? third : m[5] === '5' ? fifth : root, nine: d !== 2 && d !== 6 && !m[4] };
}

// the pad's four voices: chord tones in D3..D5, open low and closer high, moving as little as they can
function lead(prev, pcs, need) {
  const cand = []; for (let m = 50; m <= 74; m++) if (pcs.includes(m % 12)) cand.push(m);
  let best = prev, cost = Infinity;
  const n = cand.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let e = c + 1; e < n; e++) {
    const v = [cand[a], cand[b], cand[c], cand[e]];
    if (v[1] - v[0] < (v[0] < 57 ? 5 : 3) || v[2] - v[1] < (v[1] < 60 ? 3 : 2) || v[3] - v[2] < 2) continue;
    const pc = v.map((x) => x % 12);
    if (!need.every((p) => pc.includes(p))) continue;
    let k = 0; for (let i = 0; i < 4; i++) k += Math.abs(v[i] - prev[i]);
    k += Math.max(0, Math.abs(v[3] - prev[3]) - 3) * 1.5;               // keep the top line singable
    k += (Math.min(4, pcs.length) - new Set(pc).size) * 2;              // prefer every chord tone present
    k += Math.abs((v[0] + v[3]) / 2 - 62) * 0.25;                       // and the middle of the range
    if (k < cost) { cost = k; best = v; }
  }
  return best;
}
const near = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;          // lowest MIDI note >= lo with this pitch class
// the arpeggio's ladder: root, fifth, a color (seventh or ninth), then third, fifth and root an octave up
function ladder(B) {
  const c = B.ch, r = near(B.key + c.root, 55);
  const col = c.color != null ? c.color : c.nine ? deg(c.d, 8) : c.root + 12;
  const t = [r, r + c.fifth - c.root, r + 12 + ((col - c.root) % 12), r + 12 + c.third - c.root, r + 12 + c.fifth - c.root, r + 24];
  return [...new Set(t)].filter((m) => m <= 88).sort((a, b) => a - b);
}

// the theme, in beats and semitones above the bell's tonic: a rising sixth that falls home
const MOTIF = {
  a: [[0, 4, 1.5], [1.5, 7, 0.5], [2, 12, 2]],
  b: [[0, 11, 1], [1, 9, 1], [2, 7, 2]],
  c: [[0, 4, 1.5], [1.5, 2, 0.5], [2, 4, 1], [3, 7, 1]],
  d: [[0, 9, 4]],
  c2: [[0, 9, 1.5], [1.5, 7, 0.5], [2, 5, 1], [3, 4, 1]],
  e: [[0, 7, 2], [2, 5, 1], [3, 2, 1]],
  f: [[0, 12, 7]],
  g: [[0, 7, 2], [0.67, 14, 2], [1.33, 16, 4]],
};
const PHRASE = { open: ['a', 'b', 'c', 'd'], home: ['a', 'b', 'c2', 'e', 'f'], a: ['a'], ring: ['g'] };
const ARP = {
  1: [[0, 2, 1, 3]],
  2: [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 3, 2, 4, 2, 3, 1]],
  4: [[0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 5, 4, 3, 2], [0, 2, 1, 3, 2, 4, 3, 5, 4, 3, 2, 1, 3, 2, 1, 2], [0, 1, 2, 4, 3, 2, 1, 3, 2, 3, 4, 5, 4, 2, 3, 1]],
};
const KICK = { 1: [0], 2: [0, 2], 4: [0, 1, 2, 3] };
const HAT = { off: [[0.5, 1]], 16: [[0.25, 0.55], [0.5, 1], [0.75, 0.55]] };
const SHK = { 2: [0.6, 1], 4: [0.6, 0.35, 1, 0.35] };
function bassPat(p, n) {   // [beat, gate in beats, weight]
  if (p === 'half') return [[0, 2, 1], [2, n - 2, 0.85]];
  if (p === 'pulse') return range(n).map((q) => [q, 0.8, q % 2 ? 0.8 : 1]);
  if (p === 'drive') return range(n * 2).map((s) => [s / 2, 0.42, s % 2 ? 0.72 : 1]);
  const out = []; for (let q = 0; q < n; q += 4) for (const [o, g, k] of [[0, 0.9, 1], [1.5, 0.45, 0.75], [2, 0.9, 0.9], [3.5, 0.45, 0.7]]) if (q + o < n) out.push([q + o, g, k]);
  return out;  // 'sync'
}

// the cue sheet, chapter by chapter. key: tonic pitch class (2 = D, 4 = E). prog: a chord per bar, the last one held
// through the chapter's long final bar. cut: the pad's low-pass across the chapter. Layer rules apply from bar
// `from` to `to` (negative counts back from the end); v, p and cut may be [start, end] across the chapter.
const PLAN = {
  // night at the berth: a low pad on the relative minor, the theme on a bell under the title
  title: { key: 2, prog: 'vi7 IV7 Iadd9 V/3 vi7 IV7 ii7 Vsus', pad: 0.36, cut: [640, 1150, 1350],
    arp: { from: 2, rate: 2, p: 0.5, v: [0.2, 0.32], c: 2000 }, bass: { from: 4, pat: 'whole', v: 0.4 },
    bell: [[1, 'open', 0.5]] },
  // the clock races from night to noon: sixteenths, a shaker, the filter opening with the day
  berth: { key: 2, prog: 'vi7 IV7 I V/3 vi7 IV7 ii7 Vsus I V', pad: 0.42, cut: [1200, 2400, 3200],
    arp: { rate: 4, p: [0.6, 0.9], v: [0.3, 0.4], c: 3000 }, bass: [{ to: 4, pat: 'half', v: 0.46 }, { pat: 'pulse', v: 0.5 }],
    kick: { from: 4, pat: 2, v: 0.42 }, hat: { from: 2, pat: 16, v: 0.28 }, shk: { rate: 4, v: 0.22 }, riser: 0.4 },
  // one lift in real time: steady eighths, the bass walking, a soft kick
  discharge: { key: 2, prog: 'I V/3 vi7 IV I V/3 IV Vsus vi7 IV7 Vsus', pad: 0.44, cut: [2200, 2700],
    arp: { rate: 2, p: [0.75, 0.95], v: [0.34, 0.4], c: 2800 }, bass: { pat: 'half', v: 0.5 },
    kick: { from: 2, pat: 2, v: 0.4 }, shk: { rate: 2, v: 0.26 }, spark: { from: 2, p: 0.3, v: 0.2 }, riser: 0.35 },
  // to the stack, then the afternoon goes by
  stack: { key: 2, prog: 'vi7 IV I V vi7 IV ii7 Vsus I', pad: 0.44, cut: [2400, 1900],
    arp: [{ to: 5, rate: 2, p: 0.9, v: 0.36, c: 2600 }, { rate: 4, p: 0.7, v: 0.34, c: 2600 }], bass: [{ to: 5, pat: 'pulse', v: 0.48 }, { pat: 'whole', v: 0.46 }],
    kick: { to: 5, pat: 2, v: 0.4 }, hat: { from: 5, pat: 16, v: 0.26 }, shk: { rate: 2, v: 0.22 }, riser: 0.35 },
  // the wait: three days and nights in thirty seconds; sixteenth hats and a shaker over a held, darker harmony
  dwell: { key: 2, prog: 'vi7 vi7 IV7 IV7 I I V/3 V/3 ii7 ii7 IV7 Vsus', pad: 0.46, cut: [1600, 2600, 1700],
    arp: { rate: 4, p: [0.55, 0.85], v: 0.34, c: 2400 }, bass: { pat: 'drive', v: 0.48 },
    kick: { from: 2, pat: 4, v: 0.42 }, hat: { pat: 16, v: 0.3 }, shk: { rate: 4, v: 0.26 }, glow: { from: 6, v: 0.3 }, riser: 0.4 },
  // the night gate: a queue, then a riser into the dig-out, the drums in for the rehandles
  gate: { key: 2, prog: 'vi7 IV7 vi7 IV7 ii7 Vsus vi7 IV7 I V/3 IV7 Vsus', pad: 0.42, cut: [1500, 1900, 2800],
    arp: [{ to: 6, rate: 2, p: 0.7, v: 0.3, c: 2000 }, { rate: 4, p: 0.85, v: 0.38, c: 3200 }],
    bass: [{ to: 6, pat: 'whole', v: 0.46 }, { pat: 'sync', v: 0.54 }],
    kick: { from: 6, pat: 4, v: 0.48 }, hat: [{ to: 6, pat: 'off', v: 0.26 }, { pat: 16, v: 0.32 }], shk: { from: 6, rate: 2, v: 0.22 }, lift: [5], riser: 0.3 },
  // the recap: the drums rest, the pad holds, a riser into the act break
  recap: { key: 2, prog: 'IV7 I/3 ii7 Vsus Vsus', pad: 0.4, cut: [1500, 1100],
    arp: { rate: 2, p: 0.5, v: 0.26, c: 1800 }, bass: { pat: 'whole', v: 0.42 }, riser: 0.55 },
  // With Glīd: up a whole step to E, a wash on the reset, the plan laid out over a brightening pad
  plan: { key: 4, prog: 'Iadd9 V/3 vi7 IV7 I V/3 IV Vsus', pad: 0.46, cut: [1800, 3400],
    arp: [{ to: 3, rate: 2, p: 0.8, v: 0.32, c: 2600 }, { rate: 4, p: 0.75, v: 0.36, c: 3400 }], bass: [{ to: 3, pat: 'whole', v: 0.46 }, { pat: 'half', v: 0.5 }],
    kick: { from: 4, pat: 2, v: 0.4 }, shk: { from: 2, rate: 2, v: 0.24 }, glow: { from: 2, v: 0.32 }, wash: [0], riser: 0.4 },
  // straight from the hook: the same lift, lighter on its feet; a riser under the pin men, a wash as the box lands on
  // Stōrm (bar 6's downbeat)
  storm: { key: 4, prog: 'I V vi7 IV I V/3 IV7 Vsus vi7 Vsus', pad: 0.46, cut: [2600, 3300],
    arp: { rate: 4, p: [0.7, 0.9], v: 0.38, c: 3600 }, bass: { pat: 'pulse', v: 0.5 },
    kick: { pat: 2, v: 0.44 }, hat: { from: 2, pat: 'off', v: 0.32 }, shk: { rate: 2, v: 0.26 }, spark: { p: 0.35, v: 0.22 }, lift: [5], wash: [6], riser: 0.4 },
  // out on rail: four on the floor and driving eighths past the queue, a lift through the gate into the theme
  rail: { key: 4, prog: 'Iadd9 V vi7 IV7 I V/3 vi7 IV7 ii7 Vsus', pad: 0.48, cut: [3000, 3800],
    arp: { rate: 4, p: 0.95, v: 0.42, c: 4000 }, bass: { pat: 'drive', v: 0.56 },
    kick: { pat: 4, v: 0.5 }, hat: { pat: 16, v: 0.34 }, shk: { rate: 2, v: 0.24 }, glow: { v: 0.38 }, bell: [[6, 'a', 0.45]], lift: [5], riser: 0.45 },
  // pallets to the line: warm halves and wholes; a lift into the PAK's link, the drums in as it runs for the crossing,
  // a wash as the record closes (16:05, the last bar)
  raden: { key: 4, prog: 'IV7 I/3 ii7 Vsus I vi7 IV7 ii7 IV7 V I Vsus', pad: 0.46, cut: [2600, 2100, 3000],
    arp: { rate: 2, p: 0.9, v: 0.34, c: 2600 }, bass: [{ to: 6, pat: 'half', v: 0.5 }, { pat: 'pulse', v: 0.5 }],
    kick: { from: 6, pat: 2, v: 0.42 }, shk: { rate: 2, v: 0.22 }, spark: { p: 0.35, v: 0.22 }, glow: { from: 6, v: 0.34 }, lift: [4], wash: [11], riser: 0.5 },
  // the finale: everything in, the theme home in octaves under the comparison, then it rings out under the end card
  finale: { key: 4, prog: 'IVadd9 V vi7 IV I V/3 IV Vsus Iadd9', pad: 0.54, cut: [3400, 4300, 2000],
    arp: [{ to: 7, rate: 4, p: 1, v: 0.4, c: 4300 }, { to: 8, rate: 2, p: 0.8, v: 0.28, c: 3000 }],
    bass: [{ to: 7, pat: 'drive', v: 0.56 }, { pat: 'whole', v: 0.52 }],
    kick: [{ to: 7, pat: 4, v: 0.52 }, { from: 7, to: 8, pat: 1, v: 0.56 }], hat: { to: 7, pat: 16, v: 0.34 }, shk: { to: 7, rate: 4, v: 0.24 },
    glow: { v: 0.46 }, bell: [[2, 'home', 0.58, [0, -12]], [8, 'ring', 0.34]], lift: [1], wash: [7] },
};
const ORDER = Object.values(PLAN);

// a layer's rule for bar b: one rule, or a list with from/to bars (negative counts back from the end)
function rule(spec, b, nb) {
  for (const r of spec ? (Array.isArray(spec) ? spec : [spec]) : []) {
    const f = r.from ?? 0, t = r.to ?? nb;
    if (b >= (f < 0 ? nb + f : f) && b < (t < 0 ? nb + t : t)) return r;
  }
  return null;
}

// the whole score as a sorted list of note events { t, d, l, m, v, ... } in film seconds
export function arrange(chapters = CUES) {
  const bars = [], list = [], sections = [];
  let t0 = 0, gi = 0;
  chapters.forEach((c, ci) => {
    const P = PLAN[c.id] || ORDER[Math.min(ci, ORDER.length - 1)];
    const beats = Math.max(4, Math.round(c.dur / BEAT)), bl = c.dur / beats, nb = beats >> 2, extra = beats - nb * 4;
    const prog = P.prog.trim().split(/\s+/);
    sections.push({ id: c.id, t: t0, dur: c.dur, P, bl, nb });
    for (let b = 0; b < nb; b++) {
      const sym = b < prog.length - 1 ? prog[b] : b === nb - 1 ? prog[prog.length - 1] : prog[b % Math.max(1, prog.length - 1)];
      bars.push({ ci, id: c.id, P, b, nb, gi: gi++, t: t0 + b * 4 * bl, beats: b === nb - 1 ? 4 + extra : 4, bl, key: P.key, ch: chord(sym) });
    }
    t0 += c.dur;
  });
  const total = t0;
  let prev = [50, 57, 62, 66];
  for (const B of bars) {
    B.pcs = B.ch.tones.map((x) => (B.key + x) % 12);
    const need = [(B.key + B.ch.third) % 12]; if (B.ch.color != null) need.push((B.key + B.ch.color) % 12);
    B.voicing = prev = lead(prev, B.pcs, need);
  }

  const ev = (e) => { list.push(e); return e; };
  // sustained lines tie common tones across the barline instead of striking them again
  const sustain = (l) => {
    const held = new Map();
    return {
      bar(B, ms, v) {
        for (const [m, e] of held) if (!ms.includes(m)) { e.d = B.t - e.t; held.delete(m); }
        ms.forEach((m, i) => { if (!held.has(m)) held.set(m, ev({ t: B.t, d: 0, l, m, v, pan: ms.length > 1 ? -0.45 + 0.9 * i / (ms.length - 1) : 0 })); });
      },
      close(t, r) { for (const e of held.values()) { e.d = t - e.t; if (r) e.r = r; } held.clear(); },
    };
  };
  const pad = sustain('pad'), glow = sustain('glow'), sub = sustain('bass');
  for (const B of bars) {
    const { P, b, nb, bl, t } = B, end = t + B.beats * bl, last = b === nb - 1, ladderB = ladder(B);
    pad.bar(B, B.voicing, val(P.pad, b, nb));
    const gr = rule(P.glow, b, nb);
    if (gr) glow.bar(B, [B.voicing[1] + 12, B.voicing[3] + 12], val(gr.v, b, nb)); else glow.close(t);
    // bass: the chord's bass note, D2..C#3
    const br = rule(P.bass, b, nb), bm = near(B.key + B.ch.bass, 38);
    if (br && br.pat === 'whole') sub.bar(B, [bm], val(br.v, b, nb));
    else { sub.close(t); if (br) for (const [o, g, k] of bassPat(br.pat, B.beats)) ev({ t: t + o * bl, d: g * bl, l: 'bass', m: bm, v: val(br.v, b, nb) * k }); }
    // arpeggio: a pattern per bar, notes kept or dropped by a hash of their step
    const ar = rule(P.arp, b, nb);
    if (ar) {
      const rate = ar.rate, pats = ARP[rate], pat = pats[Math.floor(hash(B.gi, 3) * pats.length)], p = val(ar.p, b, nb), v = val(ar.v, b, nb);
      for (let s = 0; s < B.beats * rate; s++) {
        const id = B.gi * 64 + s;
        if (hash(id, 7) >= p) continue;
        ev({ t: t + s * bl / rate, d: bl / rate * 0.6, l: 'arp', m: ladderB[pat[s % pat.length] % ladderB.length], v: v * (s % rate ? 0.72 : 1) * (0.88 + 0.24 * hash(id, 9)), c: ar.c ?? 2400, pan: s % 2 ? 0.28 : -0.28 });
      }
    }
    // percussion on the first four beats; a long last bar breathes before the cut
    const kr = rule(P.kick, b, nb), hr = rule(P.hat, b, nb), sr = rule(P.shk, b, nb);
    for (let q = 0; q < 4; q++) {
      const bt = t + q * bl, id = B.gi * 16 + q * 4;
      if (kr && KICK[kr.pat].includes(q)) ev({ t: bt, d: 0.36, l: 'perc', k: 'kick', v: val(kr.v, b, nb) * (q ? 0.86 : 1) });
      if (hr) for (const [o, k] of HAT[hr.pat]) ev({ t: bt + o * bl, d: 0.08, l: 'perc', k: 'hat', v: val(hr.v, b, nb) * k * (0.85 + 0.3 * hash(id + o * 4, 17)), pan: 0.22 });
      if (sr) SHK[sr.rate].forEach((k, s) => ev({ t: bt + s * bl / sr.rate, d: 0.1, l: 'perc', k: 'shk', v: val(sr.v, b, nb) * k * (0.85 + 0.3 * hash(id + s, 19)), pan: -0.3 }));
    }
    // risers into the next chapter or into a lift, a cymbal-like wash on a landing
    if ((last && P.riser) || (P.lift || []).includes(b)) { const n = Math.min(4, B.beats) * bl; ev({ t: end - n, d: n - 0.02, l: 'fx', k: 'riser', v: last && P.riser ? P.riser : 0.45 }); }
    if ((P.wash || []).includes(b)) ev({ t, d: 4.5, l: 'fx', k: 'wash', v: 0.5 });
    // the theme on the bell, or a few high chord tones when it rests
    const tonic = near(B.key, 72);
    let sang = false;
    for (const [mb, name, v, octs = [0]] of P.bell || []) {
      const part = PHRASE[name][b - mb];
      if (!part) continue;
      sang = true;
      for (const [o, iv, len] of MOTIF[part]) for (const oc of octs) ev({ t: t + o * bl, d: len * bl, l: 'bell', m: tonic + iv + oc, v: v * (oc ? 0.55 : 1), pan: oc ? -0.2 : 0.15 });
    }
    const sp = rule(P.spark, b, nb);
    if (sp && !sang) {
      const pool = ladderB.map((m) => m + 12).filter((m) => m >= 74 && m <= 90);
      for (const q of [0, 2]) if (q < B.beats && hash(B.gi * 8 + q, 21) < sp.p) ev({ t: t + q * bl, d: 1.5 * bl, l: 'bell', m: pool[Math.floor(hash(B.gi * 8 + q, 23) * pool.length)], v: sp.v, pan: q ? 0.35 : -0.35 });
    }
  }
  // the last chord lets go a moment before the end and rings out under the end card
  pad.close(total - 1.2, 4); glow.close(total - 1.2, 4); sub.close(total - 1.2, 3);
  list.sort((a, b) => a.t - b.t || LAYERS.indexOf(a.l) - LAYERS.indexOf(b.l) || (a.m || 0) - (b.m || 0));
  list.forEach((e) => Object.freeze(e));

  const starts = list.map((e) => e.t);
  const lo = (x) => { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (starts[m] < x) a = m + 1; else b = m; } return a; };
  const longest = list.reduce((m, e) => (SUSTAIN.has(e.l) ? Math.max(m, e.d) : m), 0);
  // the events that start in [t0, t1); with carry, also the sustained notes already sounding at t0, trimmed to start
  // there; with grace, also the other onsets of the last `grace` seconds, as they are (the engine plays them at once)
  function events(t0, t1, carry = false, grace = 0) {
    const out = [];
    if (carry) for (let i = lo(t0 - longest - 0.01), n = lo(t0); i < n; i++) { const e = list[i]; if (SUSTAIN.has(e.l) && e.t + e.d > t0 + 0.05) out.push({ ...e, t: t0, d: e.t + e.d - t0, carry: true }); }
    if (grace > 0) for (let i = lo(t0 - grace), n = lo(t0); i < n; i++) if (!SUSTAIN.has(list[i].l)) out.push(list[i]);
    for (let i = lo(t0), n = lo(t1); i < n; i++) out.push(list[i]);
    return out;
  }
  // the first beat at or after film time t (the long last bar of a chapter keeps counting)
  function beat(t) {
    let a = 0, b = bars.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (bars[m].t <= t) a = m; else b = m - 1; }
    const B = bars[a], k = Math.max(0, Math.ceil((t - B.t) / B.bl - 1e-9));
    return B.t + Math.min(k, B.beats) * B.bl;
  }
  // continuous settings at film time t: the pad's and glow's low-pass, Hz
  function mixAt(t) {
    const s = sections.find((x) => t < x.t + x.dur) || sections[sections.length - 1], cut = s.P.cut;
    const k = Math.min(1, Math.max(0, (t - s.t) / s.dur)) * (cut.length - 1), i = Math.min(cut.length - 2, Math.floor(k));
    const pad = cut[i] + (cut[i + 1] - cut[i]) * (k - i);
    return { pad, glow: pad * 1.8 };
  }
  return { total, bars, sections, list, events, beat, mixAt };
}

// ---------------------------------------------------------------- the engine
const LOOK = 0.15;       // schedule this far ahead of the picture, s (plus the device's output latency)
const DISPLAY = 0.03;    // a frame drawn now reaches the screen about this much later
const SLIP = 0.04;       // a sync error past this is a slip, taken up on the next beat; under it, drift, followed gently
const STALL = 0.25;      // past this, start again where the picture is
const MASTER = 0.72, FB = 0.36, ECHO = 0.3;
// each layer's lane: level, hall send, echo send, and for the pad, glow and bass a low-pass (Hz, Q)
const LANE = { pad: [0.125, 0.35, 0, 900, 0.5], glow: [0.065, 0.5, 0, 1400, 0.5], arp: [0.15, 0.25, 0.4], bass: [0.22, 0, 0, 320, 0.707], bell: [0.2, 0.55, 0.15], perc: [0.42, 0.12, 0], fx: [0.12, 0.5, 0] };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// the room: two decorrelated tails of seeded noise that darken as they decay
function hall(c, secs = 3, seed = 7) {
  const sr = c.sampleRate, n = Math.floor(sr * secs), b = c.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), r = mulberry(seed + ch * 101);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      y += (0.1 + 0.6 * Math.exp(-t / 0.8)) * (r() * 2 - 1 - y);
      d[i] = t < 0.012 ? 0 : y * Math.exp(-6.9 * t / 2.6) * Math.min(1, (t - 0.012) / 0.01);
    }
  }
  return b;
}
function noise(c) { const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0), r = mulberry(29); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; return b; }
// a safety net after the limiter: linear to 0.8, then a soft shoulder that never reaches 1
function shoulder() { const n = 2049, k = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); k[i] = a < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)); } return k; }

// makeScore(chapters) -> { supported, unlock(), setOn(on), setRate(r), jump(), frame(T, playing), meter() }
// Call unlock from any user gesture, jump on every seek, and frame once per animation frame with the film clock.
// setRate follows the picture's playback speed: the same notes, sooner and shorter, at the same pitch.
// opt.context injects a context (an OfflineAudioContext in tests); then nothing listens to the page.
export function makeScore(chapters = CUES, opt = {}) {
  // a chapter without a cue sheet would silently borrow another's: say so while developing
  if (opt.debug) for (const c of chapters) if (!PLAN[c.id]) console.warn(`score: no cue sheet for chapter "${c.id}"; it borrows one by position`);
  const A = arrange(chapters);
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  const doc = opt.context || typeof document === 'undefined' ? null : document;
  const api = { supported: !!(opt.context || AC), A, unlock, setOn, setRate, jump, frame, meter, get on() { return on; }, get rate() { return rate; }, get state() { return ctx ? ctx.state : 'none'; } };
  let ctx = opt.context || null, G = null, seg = null, on = true, jumped = false, fresh = true, schedT = 0, mixT = -Infinity, hideTimer = 0, wetOn = 0, restarts = 0, refused = 0, lastNow = 0;
  let errS = 0;   // the sync error smoothed over about 0.15 s: one late frame or a jittery clock reading is not a slip
  let rate = 1;   // film seconds per audio second: the picture's playback speed
  // live voices per layer; voices of a segment being let go are silent within moments and count only as fading
  const count = Object.fromEntries([...LAYERS, 'all'].map((l) => [l, 0]));
  let fading = 0;
  const retired = [];   // rooms fading out after a seek, let go once silent
  if (ctx) build();
  if (doc) doc.addEventListener('visibilitychange', onVis);
  return api;

  function unlock() {
    if (!on || !api.supported || (doc && doc.hidden)) return;
    try {
      if (!ctx) { ctx = new AC(); build(); }
      wake();
    } catch (e) { api.supported = false; }
  }
  // resume and suspend, quietly: older WebKit returns no promise
  function wake() { if (ctx.state !== 'running' && ctx.state !== 'closed') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } }
  function sleep() { if (ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }
  function setOn(v) { on = !!v; if (!on && ctx && G) { if (seg) { drop(seg, 0.05); seg = null; } wet(0); } }
  function jump() { jumped = true; fresh = true; }
  // a new speed starts the music again where the picture is, in the same room
  function setRate(r) { r = Math.min(4, Math.max(0.25, +r || 1)); if (r !== rate) { rate = r; jumped = true; } }

  // once per frame: start, follow, or let go of the music to match the picture
  function frame(T, playing) {
    if (!ctx || !G) return;
    const now = ctx.currentTime, dt = Math.min(0.1, Math.max(0, now - lastNow)); lastNow = now;
    while (retired.length && retired[0].at <= now) retired.shift().out.disconnect();
    const run = (opt.context || ctx.state === 'running') && !(doc && doc.hidden);   // an offline context reads 'suspended' between renders
    if (jumped) { jumped = false; if (seg) { drop(seg, 0.03); seg = null; } }
    if (!playing || !on || !run) {
      if (seg && !seg.ring) {
        if (!playing && on && run && T >= A.total - 0.05) seg.ring = true;      // the end: let the last chord ring
        else { drop(seg, 0.05); seg = null; }                                  // pause: gone in about 0.3 s,
      }
      if (!seg && wetOn) wet(0);                                                // hall and echo tails too
      return;
    }
    const want = speaker() + DISPLAY - T / rate;
    if (!seg || seg.ring) begin(T, want);
    else {
      errS += (want - seg.off - errS) * Math.min(1, dt / 0.15);
      if (Math.abs(errS) > STALL) begin(T, want);                                                           // a stall: start again here
      else if (Math.abs(errS) > SLIP) seg.shift = { t: seg.shift ? seg.shift.t : A.beat(schedT), off: seg.off + errS };   // a slip: on the next beat
      else { seg.shift = null; const k = Math.max(-dt * 0.01, Math.min(dt * 0.01, errS * Math.min(1, dt * 2))); seg.off += k; errS -= k; }   // drift: never past 1% tempo
    }
    const ahead = T + (LOOK + lag()) * rate;
    if (ahead > schedT) { schedule(seg, schedT, ahead, false); schedT = ahead; }
    if (Math.abs(T - mixT) > 0.25) { tone(T, 0.5); mixT = T; }
  }
  // a new segment at film time T; after a seek it also hears an onset just passed, and plays into a fresh room
  function begin(T, off) {
    if (seg) drop(seg, 0.03);
    const f = fresh; fresh = false;
    if (f) flush();
    seg = { off, rate, shift: null, g: {}, lanes: [], room: G.hall, voices: new Set(), ring: false, dead: false }; errS = 0; restarts++;
    G.hall.used = true;
    lanes(seg, A.mixAt(T)); mixT = T;
    wet(1);
    schedT = T + (LOOK + lag()) * rate;
    schedule(seg, T, schedT, true, f ? GRACE : 0);
  }
  // a segment's own lanes, so what it plays, tails included, stays in the room it began in: level, low-pass, hall and
  // echo sends. Every voice ramps up from silence, so the lanes open at once.
  function lanes(s, m) {
    for (const l of LAYERS) {
      const [level, send, echo, lp, q] = LANE[l], inp = gain(1), lv = gain(level);
      let head = inp;
      if (lp) { const f = filter('lowpass', l === 'pad' ? m.pad : l === 'glow' ? m.glow : lp, q); inp.connect(f); head = f; s[l + 'Lp'] = f; s.lanes.push(f); }
      head.connect(lv); lv.connect(G.mix); s.lanes.push(inp, lv);
      if (send) { const n = gain(send); lv.connect(n); n.connect(s.room.rIn); s.lanes.push(n); }
      if (echo) { const n = gain(echo); lv.connect(n); n.connect(s.room.dl); s.lanes.push(n); }
      s.g[l] = inp;
    }
  }
  function release(s) { for (const n of s.lanes) n.disconnect(); s.lanes = []; }
  // let a segment go: fade its lanes, stop what it started, disconnect when the last voice ends
  function drop(s, tau) {
    const now = ctx.currentTime, end = now + tau * 7;
    s.dead = true;
    for (const l in s.g) { const p = s.g[l].gain; p.cancelScheduledValues(now); p.setTargetAtTime(0, now, tau); }
    for (const v of [...s.voices]) {
      if (v.at >= end) { for (const o of v.src) { o.onended = null; try { o.stop(end); } catch (e) { /* not started */ } } finish(s, v); continue; }
      if (v.end > end) { for (const o of v.src) { try { o.stop(end); } catch (e) { /* already stopping */ } } v.end = end; }
      if (!v.gone) { v.gone = true; count[v.l]--; count.all--; fading++; }   // silent within 7 tau, so the next segment may have its place
    }
    if (!s.voices.size) release(s);
  }
  function finish(s, v) {
    if (!s.voices.delete(v)) return;
    for (const n of v.nodes) n.disconnect();
    for (const o of v.src) o.disconnect();
    if (v.gone) fading--; else { count[v.l]--; count.all--; }
    if (s.dead && !s.voices.size) release(s);
  }
  function ease(p, v, tau) { const now = ctx.currentTime; p.cancelScheduledValues(now); p.setTargetAtTime(v, now, tau); }
  function wet(k) { if (wetOn === k) return; wetOn = k; ease(G.wet.gain, k, k ? 0.05 : 0.06); }
  // after a seek the old position's hall and echoes must not ring under the new one: fade the old room out with the
  // segment that played into it, let it go, and begin in a fresh one (at most every 0.4 s: a room costs an IR setup)
  function flush() {
    const old = G.hall;
    if (!old.used || ctx.currentTime - old.at < 0.4) return;
    ease(old.out.gain, 0, 0.03);
    old.at = ctx.currentTime + 0.5; retired.push(old);
    G.hall = G.room();
  }
  function tone(T, tau) { const m = A.mixAt(T), now = ctx.currentTime; seg.padLp.frequency.setTargetAtTime(m.pad, now, tau); seg.glowLp.frequency.setTargetAtTime(m.glow, now, tau); }
  function gain(v) { const n = ctx.createGain(); n.gain.value = v; return n; }
  function filter(type, f, q = 0.707) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  // the context time now reaching the speakers
  function speaker() {
    const now = ctx.currentTime;
    let ts = null; try { ts = ctx.getOutputTimestamp && ctx.getOutputTimestamp(); } catch (e) { /* not implemented here */ }
    const s = ts && ts.contextTime > 0 && ts.performanceTime > 0 ? ts.contextTime + (performance.now() - ts.performanceTime) / 1000 : now - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
    return Math.min(now, Math.max(now - 0.4, s || now));
  }
  function lag() { return ctx.currentTime - speaker(); }

  // the held lines (pad, glow, bass) are carried only when a segment begins, so the caps never refuse them a place
  // that a dying segment still holds; the shared cap and a hard ceiling with the fading voices limit the rest
  function schedule(s, t0, t1, carry, grace = 0) {
    const now = ctx.currentTime, sh = s.shift;
    for (const e of A.events(t0, t1, carry, grace)) {
      let at = e.t / s.rate + (sh && e.t >= sh.t - 1e-6 ? sh.off : s.off), gate = e.d / s.rate;
      const late = now + 0.01 - at, held = SUSTAIN.has(e.l);
      if (late > 0) { if (!held && late > 0.05) continue; at += late; gate = Math.max(0.05, gate - late); }
      if (count[e.l] >= CAP[e.l] || (!held && (count.all >= CAP.all || count.all + fading >= CAP.all * 2))) { refused++; continue; }
      sound(s, e, at, gate);
    }
    if (sh && t1 > sh.t) { errS -= sh.off - s.off; s.off = sh.off; s.shift = null; }   // the slip is taken up from this beat on
  }
  // the bass is one line: a new note takes over from one still sounding, so two sines at one pitch never beat
  function cut(w, x) {
    const p = w.out.gain;
    p.cancelScheduledValues(x); p.linearRampToValueAtTime(level(w.env, x), x); p.linearRampToValueAtTime(0, x + 0.012);
    for (const o of w.src) { try { o.stop(x + 0.015); } catch (e) { /* older engines refuse a second stop; it ends silent */ } }
    w.cut = true; w.end = Math.min(w.end, x + 0.015);
  }
  // an envelope's value at time x, from its breakpoints [[t, v], ...]
  function level(env, x) { for (let i = 1; i < env.length; i++) { const [t0, v0] = env[i - 1], [t1, v1] = env[i]; if (x < t1) return x <= t0 ? v0 : v0 + (v1 - v0) * (x - t0) / (t1 - t0); } return 0; }

  // one note: a few nodes, built for it and disconnected when it ends
  function sound(s, e, at, gate) {
    const c = ctx, l = e.l, v = e.v, f = hz(e.m || 60), src = [], nodes = [];
    const out = c.createGain(), g = out.gain;
    nodes.push(out); g.value = 0;
    const osc = (type, fr, det = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = fr; if (det) o.detune.value = det; src.push(o); return o; };
    const node = (n) => { nodes.push(n); return n; };
    const filter = (type, fr, q = 0.707) => { const n = node(c.createBiquadFilter()); n.type = type; n.frequency.value = fr; n.Q.value = q; return n; };
    const rel = (e.r ?? REL[l]) / s.rate;   // faster playback, shorter tails: as many voices sound at once as at 1×
    let end = at + gate + rel, env = null;
    if (l === 'pad' || l === 'glow') {
      const att = Math.min(e.carry ? 0.35 : l === 'pad' ? 1.1 : 1.8, Math.max(0.05, gate)), hold = Math.max(gate, att);
      end = at + hold + rel;
      g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + att); g.setValueAtTime(v, at + hold); g.linearRampToValueAtTime(0, end);
      for (const d of l === 'pad' ? [-7, 6] : [-11, 10]) osc('sawtooth', f, d).connect(out);
    } else if (l === 'arp') {
      const lp = filter('lowpass', e.c, 1.4);
      lp.frequency.setValueAtTime(e.c, at); lp.frequency.exponentialRampToValueAtTime(1000, at + 0.3);
      g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + 0.004); g.exponentialRampToValueAtTime(v * 1e-3, end);
      osc('sawtooth', f).connect(lp); lp.connect(out);
    } else if (l === 'bass') {
      const att = Math.min(e.carry ? 0.2 : gate > 1 ? 0.06 : 0.012, gate);
      for (const w of s.voices) if (w.l === 'bass' && !w.cut && w.at < at && w.end > at) cut(w, at);
      env = [[at, 0], [at + att, v], [at + Math.max(att, gate), v], [end, 0]];
      g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + att); g.setValueAtTime(v, at + Math.max(att, gate)); g.linearRampToValueAtTime(0, end);
      osc('sine', f).connect(out);
      const tg = node(c.createGain()); tg.gain.value = 0.3; osc('triangle', f).connect(tg); tg.connect(out);   // odd harmonics, so small speakers hear it
    } else if (l === 'bell') {
      const car = osc('sine', f), mod = osc('sine', f * 3.5), mg = node(c.createGain()), og = node(c.createGain());
      const ix = Math.min(1.1, 1100 / f);   // a gentler index up high keeps the sidebands under Nyquist
      mg.gain.setValueAtTime(f * 3.5 * ix, at); mg.gain.exponentialRampToValueAtTime(f * 3.5 * ix * 0.04, at + 0.7);
      mod.connect(mg); mg.connect(car.frequency); car.connect(out);
      og.gain.setValueAtTime(0.25, at); og.gain.exponentialRampToValueAtTime(0.005, at + 0.9); osc('sine', f * 2).connect(og); og.connect(out);
      g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + 0.005); g.exponentialRampToValueAtTime(v * 1e-3, end);
    } else if (e.k === 'kick') {
      const k = osc('sine', 130);
      k.frequency.setValueAtTime(130, at); k.frequency.exponentialRampToValueAtTime(46, at + 0.12); k.connect(out);
      g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + 0.003); g.exponentialRampToValueAtTime(v * 1e-3, end);
    } else {   // filtered noise: hat, shaker, riser, wash
      const n = c.createBufferSource(); n.buffer = G.noise; n.loop = true; n.off = (e.t * 7.31) % 0.9; src.push(n);
      if (e.k === 'riser') {
        const bp = filter('bandpass', 320, 2.2); bp.frequency.setValueAtTime(320, at); bp.frequency.exponentialRampToValueAtTime(5200, at + gate);
        g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + gate * 0.9); g.linearRampToValueAtTime(0, at + gate);
        n.connect(bp); bp.connect(out);
      } else if (e.k === 'wash') {
        const hp = filter('highpass', 2400), lp = filter('lowpass', 9000); lp.frequency.setValueAtTime(9000, at); lp.frequency.exponentialRampToValueAtTime(2200, end);
        g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + 0.015); g.exponentialRampToValueAtTime(v * 1e-3, end);
        n.connect(hp); hp.connect(lp); lp.connect(out);
      } else {
        const hat = e.k === 'hat', fl = hat ? filter('highpass', 7200) : filter('bandpass', 4600, 1.3);
        g.setValueAtTime(0, at); g.linearRampToValueAtTime(v, at + (hat ? 0.002 : 0.012)); g.exponentialRampToValueAtTime(v * 1e-3, end);
        n.connect(fl); fl.connect(out);
      }
    }
    g.setValueAtTime(0, end);
    let tail = out;
    if (e.pan && c.createStereoPanner) { const p = node(c.createStereoPanner()); p.pan.value = e.pan; out.connect(p); tail = p; }
    tail.connect(s.g[l]);
    for (const o of src) { if (o.off) o.start(at, o.off); else o.start(at); o.stop(end + 0.005); }
    const vc = { l, src, nodes, out, env, at, end: end + 0.005 };
    s.voices.add(vc); count[l]++; count.all++;
    src[0].onended = () => finish(s, vc);
  }

  // the shared graph: the segments' lanes into a mix, the rooms into a wet return, glue, limiter, a soft shoulder
  function build() {
    const c = ctx;
    const comp = (th, knee, ratio, att, rel) => { const n = c.createDynamicsCompressor(); n.threshold.value = th; n.knee.value = knee; n.ratio.value = ratio; n.attack.value = att; n.release.value = rel; return n; };
    const pan = (p) => { if (!c.createStereoPanner) return gain(1); const n = c.createStereoPanner(); n.pan.value = p; return n; };
    const mix = gain(1), wetBus = gain(0), glue = comp(-12, 10, 2, 0.03, 0.3), lim = comp(-3, 0, 20, 0.002, 0.1), out = gain(0);
    const clip = c.createWaveShaper(), meterN = c.createAnalyser();
    clip.curve = shoulder(); meterN.fftSize = 2048;
    mix.connect(glue); wetBus.connect(glue); glue.connect(lim); lim.connect(out); out.connect(clip); clip.connect(meterN); meterN.connect(c.destination);
    out.gain.setTargetAtTime(MASTER, c.currentTime, 0.1);
    // a room: the hall and a ping-pong echo, three sixteenths long, darkening on each repeat. A segment's lanes send
    // into rIn and dl; a seek begins in a fresh room so the old position's tails never ring under the new one
    const IR = hall(c);
    const room = () => {
      const r = { at: c.currentTime, used: false, out: gain(1), rIn: filter('highpass', 220), dl: c.createDelay(1) }, verb = c.createConvolver();
      const dr = c.createDelay(1), fb = gain(FB), dTone = filter('lowpass', 2400), dOut = gain(ECHO), pl = pan(-0.75), pr = pan(0.75);
      verb.buffer = IR; r.rIn.connect(verb); verb.connect(r.out);
      r.dl.delayTime.value = dr.delayTime.value = BEAT * 0.75;
      r.dl.connect(dr); dr.connect(dTone); dTone.connect(fb); fb.connect(r.dl);
      r.dl.connect(pl); dr.connect(pr); pl.connect(dOut); pr.connect(dOut); dOut.connect(r.out); dOut.connect(r.rIn);
      r.out.connect(wetBus);
      return r;
    };
    G = { mix, wet: wetBus, room, hall: room(), meter: meterN, noise: noise(c) };
  }

  // hidden tab: let go and suspend; visible again: wake, and the next frame picks the music up at T
  function onVis() {
    if (!ctx || !G) return;
    clearTimeout(hideTimer);
    if (doc.hidden) {
      if (seg) { drop(seg, 0.02); seg = null; }
      wet(0);
      hideTimer = setTimeout(() => { if (doc.hidden) sleep(); }, 160);
    } else if (on) wake();
  }

  // for checking in a console: RMS and peak of the output (dBFS), the sync error (ms, smoothed), how often it restarted,
  // and how many notes the caps turned away
  function meter() {
    if (!G) return null;
    const a = G.meter, d = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(d);
    let s = 0, pk = 0; for (const x of d) { s += x * x; pk = Math.max(pk, Math.abs(x)); }
    const db = (x) => Math.round(20 * Math.log10(Math.max(x, 1e-9)) * 10) / 10;
    return { rms: db(Math.sqrt(s / d.length)), peak: db(pk), state: ctx.state, voices: count.all, fading, playing: !!seg, err: Math.round(errS * 1e4) / 10, restarts, refused };
  }
}
