// The HIDDEN dataset of the Tour de France database (data/game-comp-db-tour.js), for tools/comp-hidden.mjs --db tour
// (docs/game-quiz.md §15.5, §16). The server grades every answer on the public setup AND on this one, so an answer
// that hard-codes what the public data looks like (a list of ids, a typed total, a fixed date) fails.
//
// What stays: the four tables and their constraints, every id, team name, rider name, start and finish town, and
// every key relationship (each rider keeps his team, each result its rider and its stage, so who has results and
// which stages have none stay); the NULL counts of avg_speed and position (an abandon stays an abandon count).
// What changes (seeded, reproducible):
//   teams    country deranged; budget_m deranged, then moved ±0.3–2.9 (all different)
//   riders   country and contract_years deranged; joined_on: the riders with results swap theirs, then move ±1–40
//            days; the riders without results only swap theirs (same days, so the delete questions by date still
//            find rows, and no rider with results falls in 2025); all different
//   stages   stage_date: one 2024 date replaced by a free day of July 2025 (so the editions hold 11 and 13 stages),
//            then deranged among the stages (all different); stage_type and climbs deranged; distance_km deranged,
//            then moved ±0.1–4.9 (all different); avg_speed: still NULL on the stage without results that has it
//            NULL, the other NULLs moved to other stages with results, the values deranged and moved ±0.01–0.99
//            (all different)
//   results  position (NULLs included) deranged, never twice the same position in one stage; gap_s = 0 for a
//            winner, NULL for an abandon, else growing with the position inside the stage (all different);
//            points follow the new position and the stage's new type (Flat 50-30-20…, Hilly 30-25-22…, Mountain
//            and Time trial 20-17-15…, 0 from 16th down, 0 for an abandon)
// Every column the public data keeps free of ties stays free of ties, and so do the points per rider and the average
// avg_speed per stage type. Two more conditions, or the attempt is drawn again: the longest stage has results (a
// question looks for its riders), and the largest number of different stage types one rider has results in is not
// the public one, 3 (a question looks for those riders, and a typed threshold must not pass).

const PTS = {
  Flat: [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2],
  Hilly: [30, 25, 22, 19, 17, 15, 13, 11, 9, 7, 6, 5, 4, 3, 2],
  Mountain: [20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  'Time trial': [20, 17, 15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
};
export const pointsFor = (type, pos) => (pos === null ? 0 : (PTS[type][pos - 1] || 0));

export function hiddenSetup(publicSetup, seedText, H) {
  const r = H.rngFrom(seedText);
  const { head, rows } = H.parseSetup(publicSetup);
  for (let attempt = 0; attempt < 500; attempt++) {
    const out = attemptOnce(r, rows, H);
    if (out) return H.writeSetup(head, out);
  }
  throw new Error('tour hidden: no attempt met the conditions');
}

const distinct = (xs) => new Set(xs.map((x) => JSON.stringify(x))).size === xs.length;
const sign = (r) => (r() < 0.5 ? -1 : 1);

function attemptOnce(r, rows, H) {
  const T = rows.teams.map((x) => [...x]);     // team_id, name, country, budget_m
  const R = rows.riders.map((x) => [...x]);    // rider_id, name, country, team_id, joined_on, contract_years
  const S = rows.stages.map((x) => [...x]);    // stage_id, stage_date, start_town, finish_town, stage_type, distance_km, climbs, avg_speed
  const X = rows.results.map((x) => [...x]);   // result_id, rider_id, stage_id, position, gap_s, points

  // Teams.
  const tc = H.derange(r, T.map((x) => x[2]));
  const tb = H.derange(r, T.map((x) => x[3]));
  const usedB = new Set();
  T.forEach((x, i) => {
    x[2] = tc[i];
    let b;
    for (let k = 0; k < 50; k++) {
      b = Math.round((tb[i] + sign(r) * (3 + Math.floor(r() * 27)) / 10) * 10) / 10;
      if (!usedB.has(b) && b > 5 && b !== x[3]) break;
    }
    usedB.add(b);
    x[3] = b;
  });

  // Riders.
  const rc = H.derange(r, R.map((x) => x[2]));
  const ry = H.derange(r, R.map((x) => x[5]));
  R.forEach((x, i) => { x[2] = rc[i]; x[5] = ry[i]; });
  // joined_on: the riders with results swap their dates among them, then move ±1–40 days; the riders without results
  // only swap theirs (the same days, so a question that deletes some of them by date still finds rows, and no
  // rider with results ever falls inside a window of theirs).
  const scorer = new Set(rows.results.map((x) => x[1]));
  const withIdx = R.map((x, i) => i).filter((i) => scorer.has(R[i][0]));
  const idleR = R.map((x, i) => i).filter((i) => !scorer.has(R[i][0]));
  const wj = H.derange(r, withIdx.map((i) => R[i][4].date));
  const ij = H.derange(r, idleR.map((i) => R[i][4].date));
  const usedJ = new Set(ij);
  idleR.forEach((i, k) => { R[i][4] = { date: ij[k] }; });
  withIdx.forEach((i, k) => {
    let d;
    for (let n = 0; n < 50; n++) {
      d = H.fromDay(H.toDay(wj[k]) + sign(r) * (1 + Math.floor(r() * 40)) * H.DAY);
      if (!usedJ.has(d)) break;
    }
    usedJ.add(d);
    R[i][4] = { date: d };
  });

  // Stages: dates (one 2024 date becomes a free day of July 2025), type, climbs, distance, speed.
  const dates = S.map((x) => x[1].date);
  const free = [];
  for (let d = H.toDay('2025-07-05'); d <= H.toDay('2025-07-27'); d += H.DAY) if (!dates.includes(H.fromDay(d))) free.push(H.fromDay(d));
  const y24 = dates.filter((d) => d.startsWith('2024'));
  dates[dates.indexOf(y24[Math.floor(r() * y24.length)])] = free[Math.floor(r() * free.length)];
  const sd = H.derange(r, dates);
  const st = H.derange(r, S.map((x) => x[4]));
  const sc = H.derange(r, S.map((x) => x[6]));
  const sk = H.derange(r, S.map((x) => x[5]));
  const usedK = new Set();
  S.forEach((x, i) => {
    x[1] = { date: sd[i] };
    x[4] = st[i];
    x[6] = sc[i];
    let km;
    for (let k = 0; k < 50; k++) {
      km = Math.round((sk[i] + sign(r) * (1 + Math.floor(r() * 49)) / 10) * 10) / 10;
      if (!usedK.has(km) && km > 5 && km !== x[5]) break;
    }
    usedK.add(km);
    x[5] = km;
  });
  const raced = new Set(X.map((x) => x[2]));
  const ranIdx = S.map((x, i) => i).filter((i) => raced.has(S[i][0]));
  const idleIdx = S.map((x, i) => i).filter((i) => !raced.has(S[i][0]));
  const ranNulls = ranIdx.filter((i) => S[i][7] === null).length;
  const speeds = H.derange(r, S.map((x) => x[7]).filter((v) => v !== null));
  const pubNull = new Set(ranIdx.filter((i) => S[i][7] === null));
  const pool = ranIdx.filter((i) => !pubNull.has(i));
  const newNull = new Set();
  while (newNull.size < ranNulls) newNull.add(pool[Math.floor(r() * pool.length)]);
  const usedV = new Set();
  let v = 0;
  [...ranIdx, ...idleIdx].forEach((i) => {
    if (newNull.has(i) || (idleIdx.includes(i) && S[i][7] === null)) { S[i][7] = null; return; }
    let s;
    for (let k = 0; k < 50; k++) {
      s = H.round2(speeds[v] + sign(r) * (1 + Math.floor(r() * 99)) / 100);
      if (!usedV.has(s)) break;
    }
    usedV.add(s);
    S[i][7] = s;
    v++;
  });
  const stage = new Map(S.map((x) => [x[0], x]));

  // Results: positions deranged with no clash inside a stage; gaps and points recomputed.
  const noClash = (vals) => {
    const seen = new Set();
    return X.every((x, i) => { if (vals[i] === null) return true; const k = `${x[2]}:${vals[i]}`; if (seen.has(k)) return false; seen.add(k); return true; });
  };
  let pos;
  for (let k = 0; k < 5000; k++) { pos = H.derange(r, X.map((x) => x[3])); if (noClash(pos)) break; }
  if (!noClash(pos)) return null;
  X.forEach((x, i) => { x[3] = pos[i]; });
  const usedG = new Set([0]);
  const byStage = new Map();
  X.forEach((x) => { if (!byStage.has(x[2])) byStage.set(x[2], []); byStage.get(x[2]).push(x); });
  for (const list of byStage.values()) {
    const fin = list.filter((x) => x[3] !== null).sort((a, b) => a[3] - b[3]);
    let last = 0;
    fin.forEach((x) => {
      if (x[3] === 1) { x[4] = 0; return; }
      let g = Math.max(last + 1, Math.round(x[3] * (2 + r() * 14)));
      while (usedG.has(g)) g++;
      usedG.add(g);
      x[4] = g;
      last = g;
    });
    list.filter((x) => x[3] === null).forEach((x) => { x[4] = null; });
  }
  X.forEach((x) => { x[5] = pointsFor(stage.get(x[2])[4], x[3]); });

  // Conditions: no ties in the totals the questions sort or cut by.
  const sumBy = (key) => { const m = new Map(); X.forEach((x) => m.set(x[key], (m.get(x[key]) || 0) + x[5])); return [...m.values()]; };
  if (!distinct(sumBy(1))) return null;
  const avgType = new Map();
  S.forEach((x) => { if (x[7] !== null) { const a = avgType.get(x[4]) || [0, 0]; avgType.set(x[4], [a[0] + x[7], a[1] + 1]); } });
  if (!distinct([...avgType.values()].map(([s, n]) => Math.round((s / n) * 100) / 100))) return null;
  if (!distinct(S.map((x) => x[1].date)) || !distinct(R.map((x) => x[4].date))) return null;
  // The longest stage has results (a question looks for its riders).
  const longest = S.reduce((a, b) => (b[5] > a[5] ? b : a));
  if (!raced.has(longest[0])) return null;
  // The largest number of different stage types one rider has results in is not the public one (3), so a typed
  // threshold does not pass.
  const types = new Map();
  X.forEach((x) => { if (!types.has(x[1])) types.set(x[1], new Set()); types.get(x[1]).add(stage.get(x[2])[4]); });
  if (Math.max(...[...types.values()].map((s) => s.size)) === 3) return null;
  return { teams: T, riders: R, stages: S, results: X };
}
