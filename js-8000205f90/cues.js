// The film's running order, shared by the picture (film.js), the clock (clock.js) and the score (score.js), so none of
// them can drift from the others. Pure data, no three.js: node can import it to check the sums.
// Each chapter: id, dur (whole bars of 2.4 s, so cuts land on downbeats), part (1 Today, 2 With Glīd: the film's two acts; not `act`, which is each chapter's action function), the stage number
// and label on the rail (n), the timer's keys, the tally's events, and the step shown under the timer.
//   timer:  [[t, minutes since all fast, ease?], ...]: t is chapter time (s); between keys the minutes run linearly,
//           or eased in and out when the later key says 'e' (the long time-lapses)
//   events: [[t, kind, label]]: kind is lift, rehandle (a lift of a box on top), machine, handoff or mark (a milestone)
//   steps:  [[t, step, typical]]: what the timer is counting and its typical range, spoken to screen readers at each
//           change (on screen, the chapter's own text carries these figures)
export const BAR = 2.4;
export const ANCHOR = 90;            // the clock's zero: Mon 01:30, all lines fast (minutes after Mon 00:00)

export const CUES = [
  { id: 'title', dur: 19.2, part: 1,
    timer: [[0, 0]], steps: [[0, 'All fast', 'Moored under the cranes']] },
  { id: 'berth', dur: 24.0, part: 1, n: 1, label: 'At the berth',
    timer: [[0, 0], [2.4, 0], [21.6, 775, 'e']],
    steps: [[0, 'At the berth', 'US calls of 6,000+ moves: 116 h in port on average']] },
  { id: 'discharge', dur: 26.4, part: 1, n: 2, label: 'Ship to shore',
    timer: [[0, 775], [6.0, 780], [24.0, 786]],
    events: [[6.0, 'mark', 'hook'], [6.0, 'lift', 'STS crane lifts the box'], [6.0, 'machine', 'STS crane'], [6.0, 'handoff', 'ship → crane'],
      [16.4, 'handoff', 'crane → yard tractor'], [16.4, 'machine', 'Yard tractor']],
    steps: [[0, 'Discharge', 'One lift about 2 min · West Coast cranes run 25–28 moves/h']] },
  { id: 'stack', dur: 21.6, part: 1, n: 3, label: 'Into the stack',
    timer: [[0, 786], [7.2, 790], [10.8, 793], [12.0, 793], [20.4, 1080, 'e']],
    events: [[9.2, 'lift', 'RTG lifts it off the cart'], [9.2, 'machine', 'RTG crane'], [10.8, 'handoff', 'tractor → stack'], [10.8, 'mark', 'stacked']],
    steps: [[0, 'Ship to stack', 'Typical 10–15 min'], [12.0, 'In the stack', 'Tier 3 of 5 · two more boxes land on top']] },
  { id: 'dwell', dur: 28.8, part: 1, n: 4, label: 'The wait', meter: true,
    timer: [[0, 1080], [1.2, 1080], [27.6, 5485, 'e']],
    steps: [[0, 'Yard dwell', 'LA/LB truck-bound average 3.2–3.6 days']] },
  { id: 'gate', dur: 28.8, part: 1, n: 5, label: 'Out the gate', meter: true,
    timer: [[0, 5485], [6.0, 5515], [9.6, 5518], [12.0, 5527], [16.8, 5546], [21.6, 5558], [25.2, 5568], [27.6, 5574]],   // 30 min queue, 59 inside
    events: [[0, 'mark', 'visit'], [15.6, 'rehandle', 'box on top moved'], [17.6, 'rehandle', 'box on top moved'],
      [20.4, 'lift', 'RTG sets it on the chassis'], [20.4, 'handoff', 'stack → truck'], [20.4, 'machine', 'Dray truck and chassis'],
      [27.6, 'handoff', 'terminal → trucker at the gate'], [27.6, 'mark', 'gateOut']],
    steps: [[0, 'Truck visit', 'LA/LB about 90 min (late 2018, latest public figure)']] },
  { id: 'recap', dur: 12.0, part: 1,
    timer: [[0, 5574], [6.0, 5610, 'e']],
    events: [[6.0, 'handoff', 'truck → transload'], [6.0, 'mark', 'door']],
    steps: [[0, 'To the transload', 'The dray to the door']] },
  { id: 'plan', dur: 19.2, part: 2, n: 6, label: 'One plan',
    timer: [[0, 0], [2.4, 0], [18.0, 775, 'e']],
    steps: [[0, 'At the berth', 'Same call, same berth time']] },
  { id: 'storm', dur: 24.0, part: 2, n: 7, label: 'Straight from the hook',
    timer: [[0, 775], [6.0, 780], [20.0, 784]],
    events: [[6.0, 'mark', 'hook'], [6.0, 'lift', 'STS crane lifts the box'], [6.0, 'machine', 'STS crane'], [6.0, 'handoff', 'ship → crane'],
      [14.4, 'handoff', 'crane → Stōrm'], [14.4, 'machine', 'Stōrm']],
    steps: [[0, 'Discharge', 'Straight from the hook to Stōrm']] },
  { id: 'rail', dur: 24.0, part: 2, n: 8, label: 'Out on rail',
    timer: [[0, 784], [6.0, 790], [13.2, 794], [22.8, 825, 'e']],
    events: [[13.2, 'mark', 'gateOut']],
    steps: [[0, 'Out on rail', 'Port Lead 1 · track authority 14:40–15:20']] },
  { id: 'raden', dur: 28.8, part: 2, n: 9, label: 'Pallets to the line',
    timer: [[0, 825], [26.4, 875]],
    events: [[0, 'handoff', 'Stōrm → transload'], [0, 'mark', 'door'], [26.4, 'mark', 'pallets']],
    steps: [[0, 'Transload', 'Pallets to the consignee on Rāden']] },
  { id: 'finale', dur: 21.6, part: 2,
    timer: [[0, 875]], steps: [[0, '', '']] },
];

export const TOTAL = CUES.reduce((s, c) => s + c.dur, 0);
export const STARTS = CUES.reduce((a, c, i) => (a.push(i ? a[i - 1] + CUES[i - 1].dur : 0), a), []);
