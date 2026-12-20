// The HIDDEN dataset of the public library database (data/game-comp-db-library.js), for tools/comp-hidden.mjs
// --db library (docs/game-quiz.md §15.5, §16). The server grades every answer on the public setup AND on this one, so
// an answer that hard-codes what the public data looks like (a list of ids, a typed price or fine, a fixed date)
// fails.
//
// What stays: the three tables and their constraints, every id, member name, book title and author, every key
// relationship (each loan keeps its member and its book, so who borrowed what, the members who never borrowed and
// the books never lent stay), which loans are still out (return_date NULL) and which one is the lost book, and the
// NULL count of rating.
// What changes (seeded, reproducible):
//   members  city and tier deranged among the members; joined_on regenerated (a member who borrowed joined 20–400
//            days before the first loan; the others at a random day of 2023–2025), all different
//   books    genre, copies and rating (NULLs included) deranged among the books; price deranged, then moved
//            ±0.30–2.90 (never the book's public price, all different)
//   loans    loan_date deranged among the returned loans and among the loans still out, then moved ±0–9 days
//            (2024-01-02 … 2025-12-20, all different); return_date = the new loan_date + the public length of the
//            loan ±0–3 days (all different); renewals deranged (0–3); fine deranged among the returned loans
//            (zeros included), each non-zero fine then moved ±0.10–0.40 (all different); the lost book's fine is
//            its book's new price; the other loans still out keep 0
// A few values are then swapped between two rows (fixUp) so that some questions keep their meaning: book 6 stays
// rated 7 or more, loans 18 and 33 keep a renewal, loan 18 keeps a fine of 2.50 or more, member 16 is at tier 0 and
// member 1 not at tier 3.
// Every column the public data keeps free of ties stays free of ties. A draw is rejected (and the next one taken)
// when a question would lose its meaning on it; the conditions are listed in `usable` below.

export function hiddenSetup(publicSetup, seedText, H) {
  const r = H.rngFrom(seedText);
  const { head, rows } = H.parseSetup(publicSetup);
  for (let attempt = 0; attempt < 2000; attempt++) {
    const out = attemptOnce(r, rows, H);
    if (out && usable(out, rows, H)) return H.writeSetup(head, out);
  }
  throw new Error('library hidden: no usable draw in 2000 attempts');
}

const cents = (x) => Math.round(x * 100) / 100;
// Swaps column c of row i with that of the first other row j whose value meets ok (when row i's value does not).
const fixUp = (rows, i, c, ok, skip = []) => {
  if (ok(rows[i][c])) return true;
  const j = rows.findIndex((x, k) => k !== i && !skip.includes(k) && ok(x[c]));
  if (j < 0) return false;
  [rows[i][c], rows[j][c]] = [rows[j][c], rows[i][c]];
  return true;
};
const tenths = (x) => Math.round(x * 10) / 10;

function attemptOnce(r, rows, H) {
  const M = rows.members.map((x) => [...x]);   // member_id, name, city, joined_on, tier
  const B = rows.books.map((x) => [...x]);     // book_id, title, author, genre, price, copies, rating
  const L = rows.loans.map((x) => [...x]);     // loan_id, member_id, book_id, loan_date, return_date, renewals, fine
  const pub = new Map(rows.loans.map((x) => [x[0], x]));

  // Books.
  const genres = H.derange(r, B.map((b) => b[3]));
  const copies = H.derange(r, B.map((b) => b[5]));
  const ratings = H.derange(r, B.map((b) => b[6]));
  const prices = H.derange(r, B.map((b) => b[4]));
  const usedP = new Set();
  for (const [i, b] of B.entries()) {
    const pubPrice = b[4];
    b[3] = genres[i];
    b[5] = copies[i];
    b[6] = ratings[i];
    let p = null;
    for (let k = 0; k < 60; k++) {
      const d = (3 + Math.floor(r() * 27)) / 10 * (r() < 0.5 ? -1 : 1);
      const v = cents(prices[i] + d);
      if (v >= 5 && !usedP.has(v) && v !== pubPrice) { p = v; break; }
    }
    if (p === null) return null;
    usedP.add(p);
    b[4] = p;
  }
  // Book 6 keeps a rating of 7 or more (a DELETE question must not reach it: it has loans).
  if (!fixUp(B, B.findIndex((b) => b[0] === 6), 6, (v) => v !== null && v >= 7)) return null;
  const price = new Map(B.map((b) => [b[0], b[4]]));

  // Loans: dates within each group (returned / still out), lengths kept.
  const isOpen = (x) => x[4] === null;
  const days = (a, b) => Math.round((H.toDay(b) - H.toDay(a)) / H.DAY);
  const lo = H.toDay('2024-01-02');
  const hi = H.toDay('2025-12-20');
  const usedD = new Set();
  const usedR = new Set();
  for (const group of [L.filter((x) => !isOpen(x)), L.filter(isOpen)]) {
    const ds = H.derange(r, group.map((x) => x[3].date));
    for (const [k, x] of group.entries()) {
      let d = null;
      for (let t = 0; t < 60; t++) {
        const v = Math.min(hi, Math.max(lo, H.toDay(ds[k]) + (Math.floor(r() * 19) - 9) * H.DAY));
        if (!usedD.has(v)) { d = v; break; }
      }
      if (d === null) return null;
      usedD.add(d);
      x[3] = { date: H.fromDay(d) };
      if (isOpen(x)) continue;
      const p = pub.get(x[0]);
      const len = days(p[3].date, p[4].date);
      let e = null;
      for (let t = 0; t < 60; t++) {
        const v = d + Math.max(5, len + Math.floor(r() * 7) - 3) * H.DAY;
        if (!usedR.has(v) && v <= H.toDay('2025-12-30')) { e = v; break; }
      }
      if (e === null) return null;
      usedR.add(e);
      x[4] = { date: H.fromDay(e) };
    }
  }
  // Renewals among all loans; fines among the returned loans; the lost book pays its new price.
  const ren = H.derange(r, L.map((x) => x[5]));
  L.forEach((x, i) => { x[5] = ren[i]; });
  const back = L.filter((x) => !isOpen(x));
  const fines = H.derange(r, back.map((x) => x[6]));
  const usedF = new Set();
  for (const [k, x] of back.entries()) {
    if (fines[k] === 0) { x[6] = 0; continue; }
    let f = null;
    for (let t = 0; t < 60; t++) {
      const v = tenths(fines[k] + (1 + Math.floor(r() * 4)) / 10 * (r() < 0.5 ? -1 : 1));
      if (v >= 0.1 && !usedF.has(v)) { f = v; break; }
    }
    if (f === null) return null;
    usedF.add(f);
    x[6] = f;
  }
  // Loan 18 keeps a renewal and at least 2.50 of fine (an UPDATE takes 1 and 2.50 off).
  const i18 = L.findIndex((x) => x[0] === 18);
  if (!fixUp(L, i18, 5, (v) => v >= 1)) return null;
  // Loan 33 has a renewal (an UPDATE sets it to 1, so adding 1 to the old value must not give the same).
  if (!fixUp(L, L.findIndex((x) => x[0] === 33), 5, (v) => v >= 1, [i18])) return null;
  if (!fixUp(L, i18, 6, (v) => v >= 2.5, L.map((x, k) => (isOpen(x) ? k : -1)).filter((k) => k >= 0))) return null;
  for (const x of L.filter(isOpen)) x[6] = x[6] > 0 ? price.get(x[2]) : 0;
  if (L.filter((x) => x[6] > 0).some((x) => isOpen(x) && usedF.has(x[6]))) return null;

  // Members: city and tier deranged; joined_on before the first loan (or at random), all different.
  const cities = H.derange(r, M.map((m) => m[2]));
  const tiers = H.derange(r, M.map((m) => m[4]));
  // Member 16 at tier 0 (an UPDATE adds 2), member 1 not at tier 3 (an UPDATE sets 3).
  const tt = tiers.map((v) => [v]);
  const i16 = M.findIndex((m) => m[0] === 16);
  const i1 = M.findIndex((m) => m[0] === 1);
  if (!fixUp(tt, i16, 0, (v) => v === 0)) return null;
  if (!fixUp(tt, i1, 0, (v) => v !== 3, [i16])) return null;
  tt.forEach((v, k) => { tiers[k] = v[0]; });
  const usedJ = new Set();
  for (const [i, m] of M.entries()) {
    m[2] = cities[i];
    m[4] = tiers[i];
    const firsts = L.filter((x) => x[1] === m[0]).map((x) => H.toDay(x[3].date));
    let d = null;
    for (let t = 0; t < 60; t++) {
      const v = firsts.length ? Math.min(...firsts) - (20 + Math.floor(r() * 381)) * H.DAY : H.toDay('2023-01-10') + Math.floor(r() * 990) * H.DAY;
      if (!usedJ.has(v)) { d = v; break; }
    }
    if (d === null) return null;
    usedJ.add(d);
    m[3] = { date: H.fromDay(d) };
  }
  return { members: M, books: B, loans: L };
}

/* The conditions a draw must meet so that every question keeps its meaning on it (no ties where a question sorts or
   cuts, no empty result, no answer that is right on both datasets only by luck). */
function usable(out, rows) {
  const { members: M, books: B, loans: L } = out;
  const book = new Map(B.map((b) => [b[0], b]));
  const year = (x) => x[3].date.slice(0, 4);
  const distinct = (xs) => new Set(xs).size === xs.length;
  // Average rating per genre above 7.5: all different (a question orders those genres by it).
  const g = {};
  B.forEach((b) => { if (b[6] !== null) (g[b[3]] = g[b[3]] || []).push(b[6]); });
  const avgs = Object.values(g).map((v) => Math.round(v.reduce((a, c) => a + c, 0) / v.length * 10000)).filter((v) => v > 75000);
  if (!avgs.length || !distinct(avgs)) return false;
  // Fines per book in 2025: the top 4 different (a question takes the top 3).
  const f25 = {};
  L.filter((x) => year(x) === '2025').forEach((x) => { f25[x[2]] = cents((f25[x[2]] || 0) + x[6]); });
  const top = Object.values(f25).sort((a, b) => b - a).slice(0, 4);
  if (top.length < 4 || !distinct(top)) return false;
  // The most different genres one member borrowed must differ from the public one.
  // A typed threshold (4 genres or more, the public maximum) must not find the same members as the true maximum.
  const s = {};
  L.forEach((x) => { (s[x[1]] = s[x[1]] || new Set()).add(book.get(x[2])[3]); });
  const counts = Object.entries(s).map(([k, v]) => [k, v.size]);
  const max = Math.max(...counts.map((c) => c[1]));
  const atMax = counts.filter((c) => c[1] === max).map((c) => c[0]).join();
  const from4 = counts.filter((c) => c[1] >= 4).map((c) => c[0]).join();
  if (atMax === from4) return false;
  // No member has more than 3 loans in 2025 (an UPDATE sets tier, CHECK 0–3, to that number).
  const n25 = {};
  L.filter((x) => year(x) === '2025').forEach((x) => { n25[x[1]] = (n25[x[1]] || 0) + 1; });
  if (Math.max(...Object.values(n25)) > 3) return false;
  // UPDATE questions that must change something and keep the CHECKs: member 1 is not at tier 3 yet; loan 18 keeps
  // a renewal and at least 2.50 of fine to take off; book 10 has fines to cut.
  const member = new Map(M.map((m) => [m[0], m]));
  const loan = new Map(L.map((x) => [x[0], x]));
  if (member.get(1)[4] === 3 || member.get(16)[4] !== 0) return false;
  if (loan.get(18)[5] < 1 || loan.get(18)[6] < 2.5) return false;
  if (!L.some((x) => x[2] === 10 && x[6] > 0)) return false;
  // Loans from 2025-03-08 to 2025-04-28 exist, and a typed wider range (from 2025-03-01 to 2025-04-30) catches more.
  const on = (x, a, b) => x[3].date >= a && x[3].date <= b;
  if (!L.some((x) => on(x, '2025-03-08', '2025-04-28'))) return false;
  if (!L.some((x) => on(x, '2025-03-01', '2025-03-07') || on(x, '2025-04-29', '2025-04-30'))) return false;
  // The latest member to join is not the public one (an INSERT reads it with MAX).
  const latest = M.reduce((a, m) => (m[3].date > a[3].date ? m : a));
  const pubLatest = rows.members.reduce((a, m) => (m[3].date > a[3].date ? m : a));
  if (latest[0] === pubLatest[0]) return false;
  // Member 5 borrowed in 2024, but not the same books as in the public data.
  const b24 = (ls) => [...new Set(ls.filter((x) => x[1] === 5 && year(x) === '2024').map((x) => x[2]))].sort().join();
  if (!b24(L) || b24(L) === b24(rows.loans)) return false;
  // DELETE questions: a loan falls on one of three typed days (and not only loans 7 and 28); the loans of books
  // 2, 12 and 20 before 2025 exist and are not the public ones; a member who joined in 2025 borrowed a Crime book.
  const days3 = L.filter((x) => ['2024-04-12', '2025-02-14', '2025-11-19'].includes(x[3].date)).map((x) => x[0]);
  if (!days3.length || days3.join() === '7,28') return false;
  const old = L.filter((x) => [2, 12, 20].includes(x[2]) && x[3].date < '2025-01-01').map((x) => x[0]).join();
  if (!old || old === '14,19,23') return false;
  if (!L.some((x) => member.get(x[1])[3].date >= '2025-01-01' && book.get(x[2])[3] === 'Crime')) return false;
  // Some book never lent is priced under 20, and not just books 9 and 22 as in the public data.
  const cheapIdle = [9, 17, 22].filter((id) => book.get(id)[4] < 20).join();
  if (!cheapIdle || cheapIdle === '9,22') return false;
  // Of books 9, 17 and 22 (never lent) some are unrated or rated below 7, but not exactly all three.
  const low = [9, 17, 22].filter((id) => book.get(id)[6] === null || book.get(id)[6] < 7).join();
  if (!low || low === '9,17,22') return false;
  // Members at tier 0 or 1 who joined in 2025: some exist; among 13, 14, 18 and 20 they are some of those with no
  // loans (13, 18, 20), not exactly 18 and 20, and never 14 (who has loans).
  const fresh = (m) => m[4] <= 1 && m[3].date >= '2025-01-01';
  if (!M.some(fresh)) return false;
  const rev = [13, 18, 20].filter((id) => fresh(member.get(id))).join();
  if (!rev || rev === '18,20' || fresh(member.get(14))) return false;
  return true;
}
