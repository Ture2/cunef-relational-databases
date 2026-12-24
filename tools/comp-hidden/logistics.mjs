// The HIDDEN dataset of the logistics centre database (data/game-comp-db-logistics.js), docs/game-quiz.md §15.5, §16.
// Called by tools/comp-hidden.mjs (node comp-hidden.mjs --db logistics) with the public setup, the private seed and
// the helpers H. The server grades every answer on the public setup AND on this one, so an answer that hard-codes
// what the public data looks like (a list of ids, a typed price or total, a fixed date) fails.
//
// What stays: the three tables and their constraints, every id, company name and product name, and every key
// relationship (each shipment keeps its client and its product, so who never received a shipment and which products
// were never shipped stay); the NULL count of weight_kg, the zero count of stock, which shipments are discounted.
// What changes (seeded, reproducible):
//   clients    country and priority shuffled among clients; contract_date regenerated (2–14 months before the
//              client's first shipment; with no shipment, a random day of 2023–2025), all different
//   products   category, stock and weight_kg (NULLs included) shuffled among products; unit_price shuffled, then
//              moved ±1–3 (never the product's public price, all different, and "float-safe": quantity × price is
//              never above the invoice rounded to cents, so a discount test such as total < quantity × price only
//              finds the discounted shipments)
//   shipments  quantity shuffled; ship_date shuffled, then moved ±0–9 days (2024–2025, all different), except that
//              two dates the questions name (ANCHORS) are kept as they are, on other shipments;
//              invoice_total = quantity × the hidden unit_price × the shipment's public discount (rounded to cents)
// Every column the public data keeps free of ties stays free of ties. An attempt is drawn again until the hidden data
// keeps the questions meaningful (see valid() below: the facts a question needs on both datasets).

const ANCHORS = ['2024-04-15', '2025-02-17'];

export function hiddenSetup(publicSetup, seedText, H) {
  const r = H.rngFrom(seedText);
  const { head, rows } = H.parseSetup(publicSetup);
  for (let attempt = 0; attempt < 2000; attempt++) {
    const out = attemptOnce(r, rows, H);
    if (valid(out, H)) return H.writeSetup(head, out);
  }
  throw new Error('logistics: no valid hidden dataset after 2000 attempts');
}

const floatSafe = (v, H) => [1, 2, 3, 4, 5, 6].every((q) => { const t = H.round2(q * v); return q * v <= t && t / q >= v; });

function attemptOnce(r, rows, H) {
  const C = rows.clients.map((x) => [...x]);     // client_id, company, country, contract_date, priority
  const P = rows.products.map((x) => [...x]);    // product_id, name, category, unit_price, stock, weight_kg
  const S = rows.shipments.map((x) => [...x]);   // shipment_id, client_id, product_id, ship_date, quantity, invoice_total

  // Products.
  const cats = H.derange(r, P.map((p) => p[2]));
  const stocks = H.derange(r, P.map((p) => p[4]));
  const weights = H.derange(r, P.map((p) => p[5]));
  const pubPrice = new Map(P.map((p) => [p[0], p[3]]));
  const prices = H.derange(r, P.map((p) => p[3]));
  const usedP = new Set();
  P.forEach((p, i) => {
    p[2] = cats[i];
    p[4] = stocks[i];
    p[5] = weights[i];
    let v;
    for (let k = 0; k < 200; k++) {
      const d = (1 + Math.floor(r() * 3)) * (r() < 0.5 ? -1 : 1) + (k >= 50 ? Math.round(r() * 10) / 10 : 0);
      v = H.round2(prices[i] + d);
      if (v >= 2 && v < 100 && !usedP.has(v) && v !== pubPrice.get(p[0]) && floatSafe(v, H)) break;
    }
    usedP.add(v);
    p[3] = v;
  });
  // cs13a: the most expensive product must have shipments: swap prices with the dearest shipped product if not.
  const shippedIds = new Set(S.map((s) => s[2]));
  const top = P.reduce((a, b) => (b[3] > a[3] ? b : a));
  if (!shippedIds.has(top[0])) {
    const alt = P.filter((p) => shippedIds.has(p[0])).reduce((a, b) => (b[3] > a[3] ? b : a));
    if (top[3] !== pubPrice.get(alt[0]) && alt[3] !== pubPrice.get(top[0])) [top[3], alt[3]] = [alt[3], top[3]];
  }
  // cd09a: product 6 (it has shipments) must weigh 6 kg or more, so that the question never deletes it.
  const p6 = P.find((p) => p[0] === 6);
  if (p6[5] === null || p6[5] < 6) {
    const heavy = P.filter((p) => p[0] !== 6 && p[5] !== null && p[5] >= 6);
    const h = heavy[Math.floor(r() * heavy.length)];
    [p6[5], h[5]] = [h[5], p6[5]];
  }
  const price = new Map(P.map((p) => [p[0], p[3]]));

  // Shipments: quantities and dates shuffled; totals recomputed with the public discount of the shipment.
  const qty = H.derange(r, S.map((s) => s[4]));
  const dates = H.derange(r, S.map((s) => s[3].date));
  const usedD = new Set(ANCHORS.map((a) => H.toDay(a)));
  const lo = H.toDay('2024-01-02');
  const hi = H.toDay('2025-12-30');
  S.forEach((s, i) => {
    const disc = s[5] / (s[4] * pubPrice.get(s[2]));
    let d;
    if (ANCHORS.includes(dates[i])) d = H.toDay(dates[i]);
    else {
      for (let k = 0; k < 50; k++) {
        d = Math.min(hi, Math.max(lo, H.toDay(dates[i]) + (Math.floor(r() * 19) - 9) * H.DAY));
        if (!usedD.has(d)) break;
      }
      usedD.add(d);
    }
    s[3] = { date: H.fromDay(d) };
    s[4] = qty[i];
    s[5] = H.round2(s[4] * price.get(s[2]) * (Math.abs(disc - 1) < 0.005 ? 1 : disc));
  });

  // ci10b: client 5 has shipments in 2024 and in 2025: swap a date with another shipment's when it has not.
  for (const y of ['2024', '2025']) {
    const own = S.filter((s) => s[1] === 5);
    if (own.some((s) => s[3].date.startsWith(y))) continue;
    const others = S.filter((s) => s[1] !== 5 && s[3].date.startsWith(y));
    const a = own[Math.floor(r() * own.length)];
    const b = others[Math.floor(r() * others.length)];
    [a[3], b[3]] = [b[3], a[3]];
  }

  // Clients: country and priority shuffled; contract signed 2–14 months before the first shipment (or, with no
  // shipment, at a random day of 2023–2025), every date different.
  const countries = H.derange(r, C.map((c) => c[2]));
  const prios = H.derange(r, C.map((c) => c[4]));
  const usedC = new Set();
  C.forEach((c, i) => {
    c[2] = countries[i];
    c[4] = prios[i];
    const firsts = S.filter((s) => s[1] === c[0]).map((s) => H.toDay(s[3].date));
    let d;
    for (let k = 0; k < 50; k++) {
      d = firsts.length ? Math.min(...firsts) - (60 + Math.floor(r() * 365)) * H.DAY : H.toDay('2023-01-10') + Math.floor(r() * 990) * H.DAY;
      if (!usedC.has(d)) break;
    }
    usedC.add(d);
    c[3] = { date: H.fromDay(d) };
  });
  // cu05b: client 13 at priority 1 (it goes up two levels, and a typed "priority = 2" must fail): swap if not.
  const c13 = C.find((c) => c[0] === 13);
  if (c13[4] !== 1) {
    const ones = C.filter((c) => c[0] !== 13 && c[4] === 1);
    const o = ones[Math.floor(r() * ones.length)];
    [c13[4], o[4]] = [o[4], c13[4]];
  }
  return { clients: C, products: P, shipments: S };
}

// The facts the questions need on the hidden dataset too (each line names the questions it keeps meaningful).
function valid({ clients: C, products: P, shipments: S }) {
  const cl = new Map(C.map((c) => [c[0], c]));
  const pr = new Map(P.map((p) => [p[0], p]));
  const shipsOf = (id) => S.filter((s) => s[1] === id);
  const from2025 = (c) => c[3].date >= '2025-01-01';
  const shipped = new Set(S.map((s) => s[2]));
  // All values different where the public data has no ties.
  const distinct = (xs) => new Set(xs.map(String)).size === xs.length;
  if (!distinct(P.map((p) => p[3])) || !distinct(S.map((s) => s[3].date)) || !distinct(C.map((c) => c[3].date))) return false;
  if (!distinct(P.filter((p) => p[5] !== null).map((p) => p[5]))) return false;
  // cs13a: the most expensive product was shipped.
  const top = P.reduce((a, b) => (b[3] > a[3] ? b : a));
  if (!shipped.has(top[0])) return false;
  // ci10b, ci10b's traps: client 5 received something in 2024 and something in 2025.
  if (!shipsOf(5).some((s) => s[3].date < '2025-01-01') || !shipsOf(5).some((s) => s[3].date >= '2025-01-01')) return false;
  // cu05b: client 13 can go up two priority levels; cu12a: no client from Portugal has more than 3 shipments.
  if (cl.get(13)[4] > 1) return false;
  if (C.some((c) => c[2] === 'Portugal' && shipsOf(c[0]).length > 3)) return false;
  // cd09a: product 6 is not deleted (it has shipments): it is weighed and weighs 6 kg or more.
  if (pr.get(6)[5] === null || pr.get(6)[5] < 6) return false;
  // cd10b: among clients 13, 14, 18 and 20, some client without shipments has priority 0–1 and a contract from 2025,
  // and client 14 (who has shipments) does not.
  const cd10b = (c) => c[4] <= 1 && from2025(c);
  if (cd10b(cl.get(14)) || ![13, 18, 20].some((id) => cd10b(cl.get(id)))) return false;
  // cd14a: some client with priority 0–1 and a contract from 2025 has shipments.
  if (!C.some((c) => c[4] <= 1 && from2025(c) && shipsOf(c[0]).length)) return false;
  // cd11a: a shipment under 10.00 to a priority-0 client.
  if (!S.some((s) => s[5] < 10 && cl.get(s[1])[4] === 0)) return false;
  // cd12b: an Electronics product shipped to a client with a contract from 2025.
  if (!S.some((s) => pr.get(s[2])[2] === 'Electronics' && from2025(cl.get(s[1])))) return false;
  // cd12a: the never-shipped products under 45.00 are some, and not the public ones (9 and 22).
  const idle = P.filter((p) => !shipped.has(p[0]) && p[3] < 45).map((p) => p[0]).join(',');
  if (!idle || idle === '9,22') return false;
  // The hidden traps (answers right on the public data only) must be wrong here:
  // cs03b: a shipment from 2025-03-01 to 2025-03-09 or on 2025-04-30 (a wider range than the one asked).
  if (!S.some((s) => (s[3].date >= '2025-03-01' && s[3].date <= '2025-03-09') || s[3].date === '2025-04-30')) return false;
  // cs15a: the clients with 4 or more categories are not exactly those with the most categories.
  const cats = C.map((c) => new Set(shipsOf(c[0]).map((s) => pr.get(s[2])[2])).size);
  const most = Math.max(...cats);
  if (cats.map((n) => n >= 4).join() === cats.map((n) => n === most).join()) return false;
  // ci10a: the client with the latest contract is not client 20.
  if (C.reduce((a, b) => (b[3].date > a[3].date ? b : a))[0] === 20) return false;
  // cu05b: client 13 is not at priority 0 (a typed "priority = 2" must fail).
  if (cl.get(13)[4] !== 1) return false;
  // cd03b: client 7's shipments under 30.00 are not exactly shipments 4 and 31.
  if (shipsOf(7).filter((s) => s[5] < 30).map((s) => s[0]).join() === '4,31') return false;
  // cd09a: among products 9, 17 and 22, some are deleted (not weighed or under 6 kg) and some are not.
  const light = [9, 17, 22].map((id) => pr.get(id)[5] === null || pr.get(id)[5] < 6);
  if (light.every(Boolean) || !light.some(Boolean)) return false;
  return true;
}
