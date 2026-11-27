// The film's clock, pure (no three.js): minutes since the ship tied up as a function of film time T, from the chapters'
// timer keys (cues.js); the calendar that implies; free time and demurrage; the tally of lifts, machines, handoffs and
// rehandles from the chapters' events; and the totals the finale compares, computed here so the card can't drift from
// the keys. Each act has its own clock: Act II resets to all fast and runs the same call again.
import { CUES, ANCHOR, STARTS, TOTAL } from './cues.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const sstep = (x) => x * x * (3 - 2 * x);

// free time: 4 working days from 03:00 after discharge (Tue 03:00), so Friday is the Last Free Day; California doesn't
// bill demurrage on days the gate is closed (Sat, Sun). Tariff: a California carrier's import tariff, 6 Aug 2026, 20' dry
// (cited in docs/sources.md).
export const FREE = { start: 1440 + 180 - ANCHOR, days: 4, lfd: 'Fri' };
export const TARIFF = [[5, 350], [10, 400], [14, 475]];
export const DETENTION = 200, GATE_FEE = 50.63;
const rate = (d) => TARIFF.reduce((r, [from, v]) => (d >= from ? v : r), 0);
// the billable days if a box leaves on free-time day n (Day 1 = Tue): days 5..n, skipping Sat and Sun; and what they cost
export const billableDays = (n) => { const out = []; for (let d = 5; d <= n; d++) if (d % 7 !== 5 && d % 7 !== 6) out.push(d); return out; };
export const demurrageOn = (n) => billableDays(n).reduce((s, d) => s + rate(d), 0);

// the calendar at m minutes since all fast
export function calendar(m) {
  const a = Math.floor(ANCHOR + m), day = Math.floor(a / 1440), min = a - day * 1440;
  return { day, dow: DOW[((day % 7) + 7) % 7], hh: Math.floor(min / 60), mm: min % 60, hour: min / 60 };
}
export const fmtCal = (m) => { const c = calendar(m); return `${c.dow} ${pad(c.hh)}:${pad(c.mm)}`; };
// 3d 21h 30m: always days, hours and minutes, zero-padded so the width never changes
export function split(m) { m = Math.max(0, Math.floor(m + 1e-6)); return { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 }; }
export const fmtDur = (m) => { const s = split(m); return `${s.d}d ${pad(s.h)}h ${pad(s.m)}m`; };
// short form for cards: 13h 45m, 45 min, 2d 19h
export function fmtShort(m) {
  const s = split(m);
  if (s.d) return s.h || s.m ? `${s.d}d ${s.h}h${s.m ? ' ' + s.m + 'm' : ''}` : `${s.d}d`;
  if (s.h) return `${s.h}h${s.m ? ' ' + pad(s.m) + 'm' : ''}`;
  return `${s.m} min`;
}
export const money = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });

// minutes at chapter time t from a chapter's keys
function minutesIn(c, t) {
  const k = c.timer;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    const [t1, m1, e] = k[i], [t0, m0] = k[i - 1];
    if (t <= t1) { const x = (t - t0) / Math.max(1e-6, t1 - t0); return m0 + (m1 - m0) * (e === 'e' ? sstep(x) : x); }
  }
  return k[k.length - 1][1];
}
export function chapterAt(T) {
  for (let i = 0; i < CUES.length; i++) if (T < STARTS[i] + CUES[i].dur || i === CUES.length - 1) return { i, c: CUES[i], t: T - STARTS[i] };
}
// just the minutes at film time T (for scene logic that samples the clock often)
export const minAt = (T) => { const { c, t } = chapterAt(T); return minutesIn(c, t); };

// what the HUD shows at film time T
export function timerAt(T) {
  const { i, c, t } = chapterAt(T);
  const min = minutesIn(c, t);
  const r = (minutesIn(c, t + 0.05) - minutesIn(c, t - 0.05)) / 0.1;   // minutes per film second
  let step = ['', ''];
  for (const [at, s, typ] of c.steps || []) if (t >= at) step = [s, typ];
  return { i, id: c.id, part: c.part, t, min, rate: r, speed: r * 60, step: step[0], typical: step[1], cal: fmtCal(min), hour: calendar(min).hour, meter: !!c.meter };
}
export const hourAt = (T) => timerAt(T).hour;

// the first chapter time at which chapter `id`'s clock reads m minutes (for lines and chips keyed to the calendar)
export function tOf(id, m) {
  const c = CUES.find((x) => x.id === id);
  let lo = 0, hi = c.dur;
  if (minutesIn(c, hi) < m) return hi;
  for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; if (minutesIn(c, mid) < m) lo = mid; else hi = mid; }
  return hi;
}

// free time and demurrage at m minutes, for the meter
export function freeAt(m) {
  const span = FREE.days * 1440, used = Math.min(span, Math.max(0, m - FREE.start));
  const day = Math.floor(Math.max(0, m - FREE.start) / 1440) + 1;
  return { started: m >= FREE.start, used, left: span - used, frac: used / span, day, owed: m > FREE.start + span ? demurrageOn(day) : 0 };
}

// the tally at film time T: counts of everything that has happened in this act so far
const ACTS = [1, 2];
function tallyOf(act, T) {
  const out = { lifts: 0, machines: 0, handoffs: 0, rehandles: 0, last: null, marks: {} };
  CUES.forEach((c, i) => {
    if (c.part !== act) return;
    for (const [at, kind, label] of c.events || []) {
      const Te = STARTS[i] + at;
      if (Te > T) continue;
      if (kind === 'lift' || kind === 'rehandle') out.lifts++;
      if (kind === 'rehandle') out.rehandles++;
      if (kind === 'machine') out.machines++;
      if (kind === 'handoff') out.handoffs++;
      if (kind === 'mark') out.marks[label] = minutesIn(c, at);
      else out.last = { kind, label, T: Te };
    }
  });
  return out;
}
export const tallyAt = (T) => tallyOf(chapterAt(T).c.part, T);

// the comparison the finale shows, from the same keys
function totalsOf(act) {
  const k = tallyOf(act, TOTAL), M = k.marks;
  const out = M.gateOut ?? M.door;
  return {
    door: M.door, hook: M.hook, hookToDoor: M.door - M.hook, pallets: M.pallets ?? null,
    lifts: k.lifts, machines: k.machines, handoffs: k.handoffs, rehandles: k.rehandles,
    freeUsed: Math.max(0, out - FREE.start), visit: M.visit != null ? M.gateOut - M.visit : null,
    owed: freeAt(out).owed,
  };
}
export const totals = { today: totalsOf(1), glid: totalsOf(2) };
export { ACTS };
