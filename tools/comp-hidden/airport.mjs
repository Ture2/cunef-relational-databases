// The HIDDEN dataset of the airport database (data/game-comp-db-airport.js), for tools/comp-hidden.mjs --db airport
// (docs/game-quiz.md §15.5, §16). The server grades every answer on the public setup AND on this one, so an answer
// that hard-codes what the public data looks like (a list of ids, a typed fare or total, a fixed date) fails.
//
// What stays: the three tables and their constraints, every id, passenger name, flight number and destination, and
// every key relationship (each booking keeps its passenger and its flight, so who flew where, the passengers who never
// booked and the flights never booked stay); the NULL count of delay_minutes, the zero count of seats_left, which
// bookings were discounted and by how much.
// What changes (seeded, reproducible):
//   passengers  country and tier deranged among passengers (no passenger keeps its public value); joined_on
//               regenerated (2–14 months before the passenger's first booking; a passenger without bookings joins on
//               a random day of 2023–2025), all different
//   flights     airline, gate, seats_left and delay_minutes (NULLs included) deranged among flights (no flight keeps
//               its public value); fare deranged, then moved ±2–15 (it keeps its cents, stays above 30, every fare
//               different and never the flight's public fare)
//   bookings    seats shuffled; booked_on deranged, then moved ±0–9 days (2024–2025, all different);
//               amount_paid = seats × the hidden fare × the booking's discount in the public data (rounded to cents)
// Every column the public data keeps free of ties stays free of ties. More conditions, or the attempt is drawn again:
//   - the totals a question ranks (amount_paid per flight in 2025) have no tie in their top 4;
//   - the flight with the highest fare has bookings (a question looks for its passengers);
//   - the largest number of different airlines one passenger booked is not the public one (a question looks for those
//     passengers, and a typed threshold must not pass); the passenger who joined last is not the public one;
//   - no passenger from Germany has more than 3 bookings (a question sets tier, 0–3, to that count);
//   - the filters some questions read, update or delete by still find rows, and keep apart the answers they must tell
//     apart (the guards in valid(): a Skyvela flight with fewer than 10 seats left, a passenger with 3 bookings or
//     more in 2025, a booking just outside a date range a question asks for, passengers 10 and 13 not on tier 3 (a
//     question sets 3, another adds 1), a 2-seat booking under 200, a booking on one of three dates a question lists,
//     another set of flights among 9, 12, 22 and 24 removed by a delete on delay_minutes, a Velora Air booking by a
//     passenger who joined from 2024-07-01, passengers 11, 18 or 20 but not 7 removed by a delete on tier and
//     joined_on, unbooked flights under a fare of 300 other than the public ones, a booking of passenger 7 under 150
//     and one of passengers 8 or 17 under 100).

export function hiddenSetup(publicSetup, seedText, H) {
  const r = H.rngFrom(`airport:${seedText}`);
  const { head, rows } = H.parseSetup(publicSetup);
  for (let attempt = 0; attempt < 20000; attempt++) {
    const out = attemptOnce(r, rows, H);
    if (out && valid(out, rows)) return H.writeSetup(head, out);
  }
  throw new Error('airport: no valid hidden dataset after 20000 attempts');
}

// A derangement of a list with repeated values: no position keeps a value equal to its own (H.derange gives up
// after 200 random tries, which happens with few distinct values). The positions, grouped by value in a random
// order, take the value found s places further on, with max multiplicity ≤ s ≤ n − max multiplicity.
function derangeAll(r, shuffle, xs) {
  const n = xs.length;
  const key = (v) => JSON.stringify(v);
  const rank = new Map(shuffle(r, [...new Set(xs.map(key))]).map((k, i) => [k, i]));
  const order = shuffle(r, xs.map((_, i) => i)).sort((a, b) => rank.get(key(xs[a])) - rank.get(key(xs[b])));
  const counts = {};
  xs.forEach((v) => { counts[key(v)] = (counts[key(v)] || 0) + 1; });
  const m = Math.max(...Object.values(counts));
  if (2 * m > n) throw new Error('derangeAll: one value fills more than half of the list');
  const s = m + Math.floor(r() * (n - 2 * m + 1));
  const out = new Array(n);
  order.forEach((pos, i) => { out[pos] = xs[order[(i + s) % n]]; });
  return out;
}

function attemptOnce(r, rows, H) {
  const derange = (rr, xs) => derangeAll(rr, H.shuffle, xs);
  const P = rows.passengers.map((x) => [...x]);   // passenger_id, name, country, joined_on, tier
  const F = rows.flights.map((x) => [...x]);      // flight_id, flight_no, airline, destination, gate, fare, seats_left, delay_minutes
  const B = rows.bookings.map((x) => [...x]);     // booking_id, passenger_id, flight_id, booked_on, seats, amount_paid
  const sign = () => (r() < 0.5 ? -1 : 1);

  // Flights.
  const airlines = derange(r, F.map((f) => f[2]));
  const gates = derange(r, F.map((f) => f[4]));
  const seatsLeft = derange(r, F.map((f) => f[6]));
  const delays = derange(r, F.map((f) => f[7]));
  const pubFare = new Map(F.map((f) => [f[0], f[5]]));
  const fares = derange(r, F.map((f) => f[5]));
  const usedF = new Set();
  for (const [i, f] of F.entries()) {
    f[2] = airlines[i];
    f[4] = gates[i];
    f[6] = seatsLeft[i];
    f[7] = delays[i];
    let v = null;
    for (let k = 0; k < 80; k++) {
      const c = H.round2(fares[i] + sign() * (2 + Math.floor(r() * 14)));
      if (c > 30 && !usedF.has(c) && c !== pubFare.get(f[0])) { v = c; break; }
    }
    if (v === null) return null;
    usedF.add(v);
    f[5] = v;
  }
  const fare = new Map(F.map((f) => [f[0], f[5]]));

  // Bookings: seats and dates shuffled; amounts recomputed with the public discount of the booking.
  const seats = H.derange(r, B.map((b) => b[4]));   // mostly 1: a plain shuffle when no derangement is found
  const dates = derange(r, B.map((b) => b[3].date));
  const usedD = new Set();
  const lo = H.toDay('2024-01-02');
  const hi = H.toDay('2025-12-30');
  for (const [i, b] of B.entries()) {
    const disc = b[5] / (b[4] * pubFare.get(b[2]));
    let d = null;
    for (let k = 0; k < 80; k++) {
      const c = Math.min(hi, Math.max(lo, H.toDay(dates[i]) + (Math.floor(r() * 19) - 9) * H.DAY));
      if (!usedD.has(c)) { d = c; break; }
    }
    if (d === null) return null;
    usedD.add(d);
    b[3] = { date: H.fromDay(d) };
    b[4] = seats[i];
    b[5] = H.round2(b[4] * fare.get(b[2]) * (Math.abs(disc - 1) < 0.005 ? 1 : disc));
  }

  // Passengers: country and tier shuffled; joined 2–14 months before the first booking (or at random), all different.
  const countries = derange(r, P.map((p) => p[2]));
  const tiers = derange(r, P.map((p) => p[4]));
  const usedJ = new Set();
  for (const [i, p] of P.entries()) {
    p[2] = countries[i];
    p[4] = tiers[i];
    const firsts = B.filter((b) => b[1] === p[0]).map((b) => H.toDay(b[3].date));
    let d = null;
    for (let k = 0; k < 80; k++) {
      const c = firsts.length ? Math.min(...firsts) - (60 + Math.floor(r() * 365)) * H.DAY : H.toDay('2023-01-10') + Math.floor(r() * 1050) * H.DAY;
      if (!usedJ.has(c)) { d = c; break; }
    }
    if (d === null) return null;
    usedJ.add(d);
    p[3] = { date: H.fromDay(d) };
  }
  return { passengers: P, flights: F, bookings: B };
}

// The most different airlines one passenger booked.
function maxAirlines({ flights, bookings }) {
  const airline = new Map(flights.map((f) => [f[0], f[2]]));
  const per = new Map();
  bookings.forEach((b) => { if (!per.has(b[1])) per.set(b[1], new Set()); per.get(b[1]).add(airline.get(b[2])); });
  return Math.max(...[...per.values()].map((s) => s.size));
}

function valid(out, pub) {
  const { passengers, flights, bookings } = out;
  const d = (b) => b[3].date;
  const tier = (id) => passengers.find((p) => p[0] === id)[4];
  const joined = (id) => passengers.find((p) => p[0] === id)[3].date;
  const delay = (id) => flights.find((f) => f[0] === id)[7];
  const booked = new Set(bookings.map((b) => b[2]));
  // Ranked totals free of ties: amount_paid per flight in 2025, the top 4.
  const per = new Map();
  bookings.filter((b) => d(b).startsWith('2025')).forEach((b) => per.set(b[2], Math.round(((per.get(b[2]) || 0) + b[5]) * 100) / 100));
  const top = [...per.values()].sort((a, b) => b - a).slice(0, 4);
  if (new Set(top).size !== top.length) return false;
  // The flight with the highest fare has bookings.
  const maxFare = Math.max(...flights.map((f) => f[5]));
  if (!booked.has(flights.find((f) => f[5] === maxFare)[0])) return false;
  // Another largest number of airlines per passenger than the public data.
  if (maxAirlines(out) === maxAirlines(pub)) return false;
  // Another passenger joined last.
  const last = (ps) => [...ps].sort((a, b) => (a[3].date < b[3].date ? 1 : -1))[0][0];
  if (last(passengers) === last(pub.passengers)) return false;
  // Germany: at most 3 bookings per passenger.
  const german = passengers.filter((p) => p[2] === 'Germany').map((p) => p[0]);
  if (!german.every((id) => bookings.filter((b) => b[1] === id).length <= 3)) return false;
  // Filters that must still find rows, or tell answers apart.
  const guards = [
    () => flights.some((f) => f[2] === 'Skyvela' && f[6] < 10),
    () => { const n = new Map(); bookings.filter((b) => d(b).startsWith('2025')).forEach((b) => n.set(b[1], (n.get(b[1]) || 0) + 1)); return Math.max(0, ...n.values()) >= 3; },
    () => bookings.some((b) => (d(b) >= '2025-03-01' && d(b) <= '2025-03-11') || (d(b) >= '2025-04-23' && d(b) <= '2025-04-30')),
    () => tier(13) !== 3 && tier(10) !== 3,
    () => bookings.some((b) => b[4] === 2 && b[5] < 200),
    () => bookings.some((b) => ['2024-04-04', '2025-02-12', '2025-11-19'].includes(d(b))),
    () => { const hit = [9, 12, 22, 24].filter((id) => delay(id) === null || delay(id) < 30); return hit.length > 0 && hit.join() !== '9,22'; },
    () => bookings.some((b) => joined(b[1]) >= '2024-07-01' && flights.find((f) => f[0] === b[2])[2] === 'Velora Air'),
    () => { const gone = (id) => tier(id) <= 1 && joined(id) >= '2024-07-01'; return !gone(7) && [11, 18, 20].some(gone); },
    () => bookings.some((b) => b[1] === 7 && b[5] < 150) && bookings.some((b) => [8, 17].includes(b[1]) && b[5] < 100),
    () => { const cheap = flights.filter((f) => !booked.has(f[0]) && f[5] < 300).map((f) => f[0]); return cheap.length > 0 && cheap.join() !== '9,12'; },
  ];
  return guards.every((g) => g());
}
