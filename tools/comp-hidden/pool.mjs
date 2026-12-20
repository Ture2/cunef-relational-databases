// The HIDDEN dataset of the swimming-pool database (data/game-comp-db-pool.js), docs/game-quiz.md §15.5, §16.4.
// Called by tools/comp-hidden.mjs (node comp-hidden.mjs --db pool) with the public setup, the private seed and the
// helpers H. The server grades every answer on the public setup AND on this one, so an answer that hard-codes what
// the public data looks like (a list of ids, a literal total, a fixed date) fails.
//
// What stays: the three tables and their constraints, every id, member name and class title, and every key
// relationship (each booking keeps its member and its class, so who booked what, the members who never booked and the
// classes never booked stay); the NULL count of rating, the number of full classes (spots_left 0), the multisets of
// sessions, cities, categories, instructors and swim levels, and the 10% discount of bookings 18 and 46.
// What changes (seeded, reproducible):
//   members   city and swim_level deranged among members; joined_on regenerated (2–14 months before the member's first
//             booking, or a random day of 2023–2025 for a member who never booked), all different
//   classes   category, instructor, spots_left and rating (NULLs included) deranged among classes; fee deranged, then
//             moved ±0.15–0.95 (never the class's public fee, 2.50–25.00, all different, and such that sessions × fee
//             is already a value in cents for every number of sessions, so `amount_paid < sessions * fee` holds only
//             for the discounted bookings, as in the public data)
//   bookings  sessions deranged; booked_on deranged, then moved ±0–9 days (2024-01-02 … 2025-12-30, all different);
//             amount_paid = sessions × the hidden fee × the booking's public discount (rounded to cents)
// Every column the public data keeps free of ties stays free of ties. One more condition, or the attempt is drawn
// again: the largest number of different categories one member booked is not the public one (a question looks for
// those members, and a typed threshold must not pass).

// The largest number of different class categories booked by one member.
function maxCategories(C, B) {
  const cat = new Map(C.map((c) => [c[0], c[2]]));
  const per = new Map();
  B.forEach((b) => { if (!per.has(b[1])) per.set(b[1], new Set()); per.get(b[1]).add(cat.get(b[2])); });
  return Math.max(...[...per.values()].map((s) => s.size));
}

export function hiddenSetup(publicSetup, seedText, H) {
  const r = H.rngFrom(seedText);
  const { head, rows } = H.parseSetup(publicSetup);
  const pubMax = maxCategories(rows.classes, rows.bookings);
  for (let attempt = 0; attempt < 500; attempt++) {
    const out = attemptOnce(r, rows, H);
    if (maxCategories(out.classes, out.bookings) !== pubMax) return H.writeSetup(head, out);
  }
  throw new Error('pool hidden: no attempt met the conditions');
}

function attemptOnce(r, rows, H) {
  const M = rows.members.map((x) => [...x]);    // member_id, name, city, joined_on, swim_level
  const C = rows.classes.map((x) => [...x]);    // class_id, title, category, instructor, fee, spots_left, rating
  const B = rows.bookings.map((x) => [...x]);   // booking_id, member_id, class_id, booked_on, sessions, amount_paid

  // Classes.
  const pubFee = new Map(C.map((c) => [c[0], c[4]]));
  const cats = H.derange(r, C.map((c) => c[2]));
  const teachers = H.derange(r, C.map((c) => c[3]));
  const spots = H.derange(r, C.map((c) => c[5]));
  const ratings = H.derange(r, C.map((c) => c[6]));
  const fees = H.derange(r, C.map((c) => c[4]));
  const sessionValues = [...new Set(rows.bookings.map((b) => b[4]))];
  const exact = (f) => sessionValues.every((n) => H.round2(n * f) === n * f);
  const usedF = new Set();
  C.forEach((c, i) => {
    c[2] = cats[i];
    c[3] = teachers[i];
    c[5] = spots[i];
    c[6] = ratings[i];
    let f;
    for (let k = 0; k < 80; k++) {
      const d = (15 + Math.floor(r() * 81)) / 100 * (r() < 0.5 ? -1 : 1);
      f = H.round2(fees[i] + d);
      if (f >= 2.5 && f <= 25 && !usedF.has(f) && f !== pubFee.get(c[0]) && exact(f)) break;
    }
    usedF.add(f);
    c[4] = f;
  });
  const fee = new Map(C.map((c) => [c[0], c[4]]));

  // Bookings: sessions and dates deranged; amounts recomputed with the public discount of the booking.
  const sess = H.derange(r, B.map((b) => b[4]));
  const dates = H.derange(r, B.map((b) => b[3].date));
  const usedD = new Set();
  const lo = H.toDay('2024-01-02');
  const hi = H.toDay('2025-12-30');
  B.forEach((b, i) => {
    const disc = b[5] / (b[4] * pubFee.get(b[2]));
    let d;
    for (let k = 0; k < 50; k++) {
      d = Math.min(hi, Math.max(lo, H.toDay(dates[i]) + (Math.floor(r() * 19) - 9) * H.DAY));
      if (!usedD.has(d)) break;
    }
    usedD.add(d);
    b[3] = { date: H.fromDay(d) };
    b[4] = sess[i];
    b[5] = H.round2(b[4] * fee.get(b[2]) * (Math.abs(disc - 1) < 0.005 ? 1 : Math.round(disc * 100) / 100));
  });

  // Members: city and swim level deranged; joined 2–14 months before the first booking (or, with no booking, at a
  // random day of 2023–2025), every date different.
  const cities = H.derange(r, M.map((m) => m[2]));
  const levels = H.derange(r, M.map((m) => m[4]));
  const usedJ = new Set();
  M.forEach((m, i) => {
    m[2] = cities[i];
    m[4] = levels[i];
    const firsts = B.filter((b) => b[1] === m[0]).map((b) => H.toDay(b[3].date));
    let d;
    for (let k = 0; k < 50; k++) {
      d = firsts.length ? Math.min(...firsts) - (60 + Math.floor(r() * 365)) * H.DAY : H.toDay('2023-01-10') + Math.floor(r() * 990) * H.DAY;
      if (!usedJ.has(d)) break;
    }
    usedJ.add(d);
    m[3] = { date: H.fromDay(d) };
  });
  return { members: M, classes: C, bookings: B };
}
