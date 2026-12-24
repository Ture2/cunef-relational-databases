'use strict';

/* ==========================================================================
   ER diagrams as inline SVG, in the course's Chen notation:
   entity = rectangle (weak: double), relationship = diamond (identifying: double),
   attribute = ellipse (key underlined, partial key dashed underline,
   multivalued double, derived dashed), hierarchy = triangle with d / o.
   Cardinalities are look-across (min,max) written next to each entity.

   chenSvg(spec)   free layout with normalized centres (concept cards, quiz).
   modelSvg(ex)    an exercise's ER model on a grid; the attributes are ellipses around their
                   owner (the parts of a composite around the composite), placed clear of
                   shapes, lines and cardinalities; one with `xy` stays there.
   modelSvg(ex, { tag, alt })  the same, as the editable canvas of the ER practice:
                   items may carry `xy` (a centre in pixels, used instead of the
                   grid cell `at`) and `label` (shown instead of the id); tag(kind, item)
                   gives the attributes of the group of each entity, relationship and
                   hierarchy, which also gets data-kind and its centre (data-cx / data-cy).
                   The viewBox is in model pixels, with no shift.
                   An attribute with an id is a group with data-attr, data-owner and its centre.
   ========================================================================== */

const ErDiagram = (() => {
  const CH = 7.1;                          // approx. width of one character at the diagram font size
  const tw = (s) => String(s).length * CH;
  /* Entity names are bold and often upper case (LIBRO, DEPARTAMENTO): capitals are wider. */
  const twBold = (s) => [...String(s)].reduce((w, c) => w + (/[A-ZÁÉÍÓÚÜÑ0-9]/.test(c) ? 9.4 : 7.4), 0);
  /* Closer width of a name in the label font, for the line under a key. */
  const twText = (s) => [...String(s)].reduce((w, c) => w + (/[ijlíI.,' ]/.test(c) ? 3.2 : /[frt()-]/.test(c) ? 4 : /[mwMW]/.test(c) ? 10.4 : /[A-ZÁÉÍÓÚÜÑ]/.test(c) ? 8.7 : 6.8), 0);
  const r1 = (n) => Math.round(n * 10) / 10;

  /* Where the segment from the centre of a shape towards (tx, ty) leaves the shape. */
  function exitPoint(n, tx, ty) {
    const dx = tx - n.x;
    const dy = ty - n.y;
    if (!dx && !dy) return { x: n.x, y: n.y };
    const hw = n.w / 2;
    const hh = n.h / 2;
    let t;
    if (n.shape === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
    else if (n.shape === 'ellipse') t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
    else if (n.shape === 'tri') t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9)) * 0.85;
    else t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
    t = Math.min(t, 1);
    return { x: n.x + dx * t, y: n.y + dy * t };
  }

  function line(a, b, { total = false, dashed = false, cls = '' } = {}) {
    const dash = dashed ? ' stroke-dasharray="5 4"' : '';
    if (!total) return `<line class="er-edge ${cls}" x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}"${dash}/>`;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ox = (-(b.y - a.y) / len) * 2.2;
    const oy = ((b.x - a.x) / len) * 2.2;
    return [1, -1].map((k) =>
      `<line class="er-edge ${cls}" x1="${r1(a.x + ox * k)}" y1="${r1(a.y + oy * k)}" x2="${r1(b.x + ox * k)}" y2="${r1(b.y + oy * k)}"${dash}/>`).join('');
  }

  /* Label near point a of the segment a→b, pushed to one side so it does not sit on the line. */
  function labelPos(a, b, along = 16, side = 11, flip = false) {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    let nx = -uy;
    let ny = ux;
    if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }   // above / right of the line by default
    if (flip) { nx = -nx; ny = -ny; }
    const anchor = Math.abs(nx) < 0.35 ? 'middle' : nx > 0 ? 'start' : 'end';
    return { x: a.x + ux * along + nx * side, y: a.y + uy * along + ny * side, anchor };
  }
  const labelSvg = (pos, text) => `<text class="er-card" x="${r1(pos.x)}" y="${r1(pos.y + 4)}" text-anchor="${pos.anchor}">${esc(text)}</text>`;
  const edgeLabel = (a, b, text, along, side) => labelSvg(labelPos(a, b, along, side), text);

  function shapeSvg(n) {
    const { x, y, w, h } = n;
    const L = x - w / 2;
    const T = y - h / 2;
    switch (n.type) {
      case 'entity': {
        const inner = n.weak ? `<rect class="er-line" x="${r1(L + 4)}" y="${r1(T + 4)}" width="${r1(w - 8)}" height="${r1(h - 8)}" fill="none"/>` : '';
        return `<rect class="er-ent" x="${r1(L)}" y="${r1(T)}" width="${r1(w)}" height="${r1(h)}"/>${inner}
          <text class="er-name" x="${r1(x)}" y="${r1(y + 4.5)}" text-anchor="middle">${esc(n.label)}</text>`;
      }
      case 'relationship': {
        const pts = (k) => `${r1(x)},${r1(y - h / 2 + k)} ${r1(x + w / 2 - k * 1.8)},${r1(y)} ${r1(x)},${r1(y + h / 2 - k)} ${r1(x - w / 2 + k * 1.8)},${r1(y)}`;
        return `<polygon class="er-rel" points="${pts(0)}"/>${n.identifying ? `<polygon class="er-line" fill="none" points="${pts(5)}"/>` : ''}
          <text class="er-label" x="${r1(x)}" y="${r1(y + 4)}" text-anchor="middle">${esc(n.label)}</text>`;
      }
      case 'attribute': {
        const k = n.kind;
        const dash = k === 'derived' ? ' stroke-dasharray="4 3"' : '';
        const dbl = k === 'multivalued' ? `<ellipse class="er-line" fill="none" cx="${r1(x)}" cy="${r1(y)}" rx="${r1(w / 2 - 4)}" ry="${r1(h / 2 - 4)}"/>` : '';
        const ul = k === 'key' || k === 'partial'
          ? `<line class="er-line" x1="${r1(x - twText(n.label) / 2)}" y1="${r1(y + 7)}" x2="${r1(x + twText(n.label) / 2)}" y2="${r1(y + 7)}"${k === 'partial' ? ' stroke-dasharray="3 2"' : ''}/>`
          : '';
        return `<ellipse class="er-att" cx="${r1(x)}" cy="${r1(y)}" rx="${r1(w / 2)}" ry="${r1(h / 2)}"${dash}/>${dbl}
          <text class="er-label" x="${r1(x)}" y="${r1(y + 4)}" text-anchor="middle">${esc(n.label)}</text>${ul}`;
      }
      case 'isa':
        return `<polygon class="er-isa" points="${r1(x)},${r1(T)} ${r1(x + w / 2)},${r1(T + h)} ${r1(x - w / 2)},${r1(T + h)}"/>
          <text class="er-label" x="${r1(x)}" y="${r1(y + 9)}" text-anchor="middle">${esc(n.label || '')}</text>`;
      default:
        return '';
    }
  }

  function sized(n) {
    const out = { ...n };
    if (n.type === 'entity') Object.assign(out, { w: Math.max(96, twBold(n.label) + 24), h: 40, shape: 'rect' });
    else if (n.type === 'relationship') Object.assign(out, { w: Math.max(92, tw(n.label) + 48), h: 52, shape: 'diamond' });
    else if (n.type === 'attribute') Object.assign(out, { w: Math.max(70, tw(n.label) + 28), h: 32, shape: 'ellipse' });
    else Object.assign(out, { w: 40, h: 34, shape: 'tri' });
    return out;
  }

  function svgWrap(w, h, body, alt) {
    return `<svg class="er-svg" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" style="max-width:${Math.ceil(w)}px" role="img" aria-label="${esc(alt)}">
      <title>${esc(alt)}</title>${body}</svg>`;
  }

  function autoAlt(nodes, edges) {
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const ents = nodes.filter((n) => n.type === 'entity').map((n) => (n.weak ? t('weak entity {name}', { name: n.label }) : t('entity {name}', { name: n.label })));
    const rels = nodes.filter((n) => n.type === 'relationship').map((r) => {
      const ends = edges.filter((e) => e.to === r.id || e.from === r.id).map((e) => {
        const other = byId[e.from === r.id ? e.to : e.from];
        return other && other.type === 'entity' ? `${other.label}${e.card ? ` ${e.card}` : ''}` : null;
      }).filter(Boolean);
      return t('relationship {name} between {ends}', { name: r.label, ends: ends.join(t(' and ')) });
    });
    const kindName = (k) => ({ key: t('key'), partial: t('partial key'), multivalued: t('multivalued'), derived: t('derived'), composite: t('composite') }[k] || k);
    const atts = nodes.filter((n) => n.type === 'attribute').map((a) => `${a.label}${a.kind ? ` (${kindName(a.kind)})` : ''}`);
    return atts.length
      ? t('ER diagram: {items}. Attributes: {attributes}.', { items: [...ents, ...rels].join('; '), attributes: atts.join(', ') })
      : t('ER diagram: {items}.', { items: [...ents, ...rels].join('; ') });
  }

  /* ---- Free layout --------------------------------------------------------- */

  function chenSvg(spec) {
    const W = spec.w || 560;
    const H = spec.h || 240;
    const nodes = spec.nodes.map((n) => sized({ ...n, x: n.cx * W, y: n.cy * H }));
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    // Grow the canvas if a shape touches the border.
    let minX = 0; let minY = 0; let maxX = W; let maxY = H;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x - n.w / 2 - 6); maxX = Math.max(maxX, n.x + n.w / 2 + 6);
      minY = Math.min(minY, n.y - n.h / 2 - 6); maxY = Math.max(maxY, n.y + n.h / 2 + 6);
    });
    nodes.forEach((n) => { n.x -= minX; n.y -= minY; });
    const edges = (spec.edges || []).map((e) => {
      const a = byId[e.from];
      const b = byId[e.to];
      if (!a || !b) return '';
      const p = exitPoint(a, b.x, b.y);
      const q = exitPoint(b, a.x, a.y);
      return line(p, q, e) + (e.card ? edgeLabel(p, q, e.card) : '');
    }).join('');
    const body = `<g>${edges}</g><g>${nodes.map(shapeSvg).join('')}</g>`;
    return svgWrap(maxX - minX, maxY - minY, body, spec.alt || autoAlt(spec.nodes, spec.edges || []));
  }

  /* ---- Exercise models ----------------------------------------------------- */

  const labelOf = (o) => o.label || o.id;

  /* Centres of grid lines: each integer row/column is as big as its biggest item. */
  function gridAxis(items, key, sizeKey, gap) {
    const coords = items.map((it) => it.at[key]);
    const lo = Math.floor(Math.min(...coords));
    const hi = Math.ceil(Math.max(...coords));
    const size = {};
    for (let i = lo; i <= hi; i++) size[i] = 24;
    items.forEach((it) => {
      const c = it.at[key];
      if (Number.isInteger(c)) size[c] = Math.max(size[c], it[sizeKey]);
    });
    const centre = { [lo]: size[lo] / 2 };
    for (let i = lo + 1; i <= hi; i++) centre[i] = centre[i - 1] + size[i - 1] / 2 + gap + size[i] / 2;
    return (c) => {
      const f = Math.floor(c);
      const k = c - f;
      const a = centre[Math.max(lo, Math.min(hi, f))];
      const b = centre[Math.max(lo, Math.min(hi, f + 1))];
      return a + (b - a) * k;
    };
  }

  const endEntity = (end) => end.entity;

  /* ---- Attributes as ellipses around their owner ------------------------------ */

  const attrSize = (a, part) => (part
    ? { w: Math.max(56, tw(a.name) + 22), h: 28 }
    : { w: Math.max(70, tw(a.name) + (a.kind === 'multivalued' ? 36 : 28)), h: 34 });
  /* Straight up first, then the sides of it, then below, and level with the owner last. */
  const ANGLES = [-90, -60, -120, 90, 60, 120, -35, -145, 35, 145, -75, -105, 75, 105, -15, -165, 15, 165, 0, 180];
  const hits = (a, b, m) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + m && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + m;
  /* Does the segment p–q cross the box b? (Liang–Barsky clipping) */
  function crossesBox(p, q, b, m) {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const hw = b.w / 2 + m;
    const hh = b.h / 2 + m;
    let lo = 0;
    let hi = 1;
    for (const [d, r] of [[-dx, p.x - b.x + hw], [dx, b.x + hw - p.x], [-dy, p.y - b.y + hh], [dy, b.y + hh - p.y]]) {
      if (!d) { if (r < 0) return false; continue; }
      if (d < 0) lo = Math.max(lo, r / d); else hi = Math.min(hi, r / d);
      if (lo > hi) return false;
    }
    return true;
  }
  const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const segsCross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

  /* The clearest spot for an ellipse of size `size` linked to `owner`: each candidate pays for what it
     covers or crosses and for its distance. `near`, its offset in the last drawing, is kept while it is
     clear, so that the ellipses do not jump when something else moves. `from` is the owner's owner, for the parts of a composite,
     which go on the far side of it. */
  function attrSpot(owner, size, solids, segs, from, near) {
    const out = from ? Math.atan2(owner.y - from.y, owner.x - from.x) : 0;
    const angles = from ? [0, 32, -32, 64, -64, 90, -90, 16, -16, 48, -48] : ANGLES;
    const mess = (spot, slack = 0) => {      // slack: how much closer than usual is still fine
      let cost = 0;
      solids.forEach((o) => {
        if (hits(o, spot, 7 - slack)) cost += 1000;
        else if (o !== owner && crossesBox(owner, spot, o, 2 - slack)) cost += 400;
      });
      segs.forEach(([p, q]) => {
        if (crossesBox(p, q, spot, 5 - slack * 1.5)) cost += 500;
        else if (p !== owner && q !== owner && segsCross(p, q, owner, spot)) cost += 150;
      });
      return cost;
    };
    if (near) {
      const spot = { ...size, shape: 'ellipse', x: owner.x + near[0], y: owner.y + near[1] };
      if (!mess(spot, 6)) return spot;
    }
    let best = null;
    let bestCost = Infinity;
    for (let ring = 0; ring < 7; ring++) {
      angles.forEach((deg, i) => {
        const a = out + (deg * Math.PI) / 180;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const reach = (from ? 24 : 38) + ring * 42;
        const spot = {
          ...size, shape: 'ellipse',
          x: owner.x + cos * (owner.w / 2 + size.w / 2 + reach * 0.6),
          y: owner.y + sin * (owner.h / 2 + size.h / 2 + reach),
        };
        let cost = ring * 40 + i * 2;
        if (cost >= bestCost) return;
        cost += mess(spot);
        if (cost < bestCost) { bestCost = cost; best = spot; }
      });
      if (bestCost < (ring + 1) * 40) break;      // a farther ring cannot be better
    }
    return best;
  }

  /* Places the attributes of `owner` (and the parts of its composites); each one placed joins
     `solids` and `segs`, so that the next ones keep clear of it. */
  function placeAttrs(owner, attrs, solids, segs) {
    const put = (a, size, host, from) => {
      const n = a.xy ? { ...size, shape: 'ellipse', x: a.xy[0], y: a.xy[1] } : attrSpot(host, size, solids, segs, from, a.near);
      solids.push(n);
      segs.push([n, host]);
      return Object.assign(n, { type: 'attribute', label: a.name, kind: a.kind, a, host });
    };
    const addParts = (n) => { n.parts = (n.a.parts || []).map((name) => put({ name }, attrSize({ name }, true), n, owner)); };
    const seen = attrs.some((a) => a.near);
    // Those placed by hand first, then those that can stay where they were drawn: the others go around them.
    const stays = (a) => a.near && !solids.some((o) => hits(o, { ...attrSize(a), x: owner.x + a.near[0], y: owner.y + a.near[1] }, 1));
    const rank = new Map(attrs.map((a) => [a, a.xy ? 0 : stays(a) ? 1 : 2]));
    const list = [...attrs].sort((a, b) => rank.get(a) - rank.get(b)).map((a) => {
      const n = put(a, attrSize(a), owner);
      if (!seen) addParts(n);
      return n;
    });
    if (seen) list.forEach(addParts);
    return list;
  }
  const withParts = (list) => list.flatMap((n) => [n, ...n.parts]);

  /* The room an owner needs in the grid: its attributes placed on their own, given where its lines go. */
  function footprint(n, attrs, towards) {
    const owner = { ...n, x: 0, y: 0 };
    const solids = [owner];
    const segs = towards.map(([x, y]) => [owner, { x: x * 400, y: y * 400 }]);
    const list = withParts(placeAttrs(owner, attrs.map((a) => ({ ...a, xy: null, near: null })), solids, segs));
    return {
      w: 2 * Math.max(n.w / 2, ...list.map((b) => Math.abs(b.x) + b.w / 2)),
      h: 2 * Math.max(n.h / 2, ...list.map((b) => Math.abs(b.y) + b.h / 2)),
    };
  }

  /* Large models keep at least 80% of their size (the frame scrolls) instead of shrinking to unreadable text. */
  const readable = (svg) => svg.replace(/style="max-width:(\d+)px"/, (m, w) => `style="max-width:${w}px;min-width:${Math.min(+w, Math.max(560, Math.round(w * 0.8)))}px"`);

  function modelSvg(ex, opts = {}) {
    const hier = ex.hierarchies || [];
    const tag = opts.tag;
    const tagged = (kind, item, n) => ` data-kind="${kind}" data-cx="${r1(n.x)}" data-cy="${r1(n.y)}"${tag(kind, item)}`;
    const posOf = Object.fromEntries(ex.entities.map((e) => [e.id, e.at]));
    const relAt = (r) => {
      if (r.at) return r.at;
      const ats = r.ends.map((end) => posOf[endEntity(end)]);
      const uniq = new Set(r.ends.map(endEntity));
      if (uniq.size === 1) return [ats[0][0] + 1, ats[0][1] + 1];
      return [ats.reduce((s, a) => s + a[0], 0) / ats.length, ats.reduce((s, a) => s + a[1], 0) / ats.length];
    };
    const hierAt = (hh) => {
      if (hh.at) return hh.at;
      const sup = posOf[hh.super];
      const subs = hh.subs.map((s) => posOf[s]);
      return [sup[0], (sup[1] + subs.reduce((s, a) => s + a[1], 0) / subs.length) / 2];
    };

    const boxOf = (e, x, y) => ({ ...sized({ type: 'entity', label: labelOf(e), weak: e.weak, x, y }), id: e.id, e });
    const relSize = (r) => ({ w: Math.max(92, tw(labelOf(r)) + 48), h: 52 });
    // Where the lines of an item leave to, in grid cells: its attributes will keep off them.
    const linesFrom = (at, cells) => cells.filter(Boolean).map((c) => [c[0] - at[0], c[1] - at[1]]);
    const entLines = (e) => linesFrom(e.at, [
      ...ex.relationships.filter((r) => r.ends.some((x) => x.entity === e.id)).map(relAt),
      ...hier.filter((hh) => hh.super === e.id || hh.subs.includes(e.id)).map((hh) => hierAt(hh)),
    ]);
    const room = (n, attrs, lines) => (attrs.length ? footprint(n, attrs, lines) : { w: n.w, h: n.h });
    const probe = ex.entities.map((e) => room(boxOf(e, 0, 0), e.attrs, entLines(e)));
    const items = [
      ...probe.map((b, i) => ({ at: ex.entities[i].at, w: b.w, h: b.h })),
      ...ex.relationships.map((r) => ({ at: relAt(r), ...room({ ...relSize(r), shape: 'diamond' }, r.attrs || [], linesFrom(relAt(r), r.ends.map((x) => posOf[x.entity]))) })),
      ...hier.map((hh) => ({ at: hierAt(hh), w: 44, h: 36 })),
    ];
    const X = gridAxis(items, 0, 'w', 56);
    const Y = gridAxis(items, 1, 'h', 40);
    // Centre of an item: its own pixel position when it has one, else its grid cell.
    const P = (it, at) => (it.xy ? { x: it.xy[0], y: it.xy[1] } : { x: X(at[0]), y: Y(at[1]) });

    const boxes = Object.fromEntries(ex.entities.map((e) => { const c = P(e, e.at); return [e.id, boxOf(e, c.x, c.y)]; }));
    const out = [];
    const labels = [];
    const shapes = [];
    const extents = [];

    const legs = [];                       // every relationship line, to place the labels afterwards
    const solids = Object.values(boxes).slice();   // shapes a label must not cover
    const diamonds = [];                   // [relationship, its shape], for its attributes
    const blocked = (x, y, w, h) => Object.values(boxes).some((b) =>
      Math.abs(b.x - x) < (b.w + w) / 2 + 6 && Math.abs(b.y - y) < (b.h + h) / 2 + 6);

    ex.relationships.forEach((r) => {
      const at = relAt(r);
      const d = sized({ type: 'relationship', label: labelOf(r), identifying: r.identifying, ...P(r, at) });
      r.ends.forEach((end, k) => {
        const b = boxes[end.entity];
        if (!b) return;
        const same = r.ends.filter((e) => endEntity(e) === endEntity(end)).length;
        let p;
        if (same > 1) {
          // The legs of a recursive relationship leave side by side from the box side facing the diamond,
          // spread from -1 to 1 (two legs: -1 and 1; three: -1, 0, 1).
          // A diamond clearly above or below a wide box takes the top / bottom side, near the diamond.
          const idx = r.ends.slice(0, k).filter((e) => endEntity(e) === endEntity(end)).length;
          const off = (2 * idx - (same - 1)) / (same - 1);
          const hGap = Math.abs(d.x - b.x) - b.w / 2;
          const vGap = Math.abs(d.y - b.y) - b.h / 2;
          if (hGap > vGap && !(b.w > d.w * 2.5 && vGap > 20 && hGap < d.w * 1.5)) {
            p = { x: b.x + Math.sign(d.x - b.x) * b.w / 2, y: b.y + off * Math.min(12, b.h / 4) };
          } else {
            const edge = b.w / 2 - 30;
            const cx = Math.max(b.x - edge, Math.min(b.x + edge, d.x));
            p = { x: cx + off * Math.min(22, b.w / 4), y: b.y + Math.sign(d.y - b.y) * b.h / 2 };
          }
        } else {
          p = exitPoint(b, d.x, d.y);
        }
        const q = exitPoint(d, p.x, p.y);
        out.push(line(p, q, { total: false }));
        legs.push({ p, q, box: end.entity, text: end.role ? `${end.role} ${end.card}` : end.card });
      });
      shapes.push(tag ? `<g${tagged('relationship', r, d)}>${shapeSvg(d)}</g>` : shapeSvg(d));
      solids.push(d);
      diamonds.push([r, d]);
    });

    // Ellipses placed by hand or already drawn, and the triangles, hold their place: labels and the other ellipses keep off them.
    const owners = [...ex.entities.map((e) => [e, boxes[e.id]]), ...diamonds].filter(([o]) => (o.attrs || []).length);
    const fixed = owners.flatMap(([o, n]) => o.attrs.filter((a) => a.xy || a.near).map((a) => {
      const [x, y] = a.xy || [n.x + a.near[0], n.y + a.near[1]];
      return { a, x, y, ...attrSize(a) };
    }));
    solids.push(...hier.map((hh) => ({ ...P(hh, hierAt(hh)), w: 40, h: 34 })));

    // Cardinality labels: next to the entity end of each line, on whichever side covers no shape
    // and stays farthest from the other lines and labels of the same box.
    const placed = [];
    const rectOf = (pos, text) => {
      const w = tw(text) * 0.9;
      const x0 = pos.anchor === 'start' ? pos.x : pos.anchor === 'end' ? pos.x - w : pos.x - w / 2;
      return { x: x0 + w / 2, y: pos.y, w, h: 14 };
    };
    // How much a label would cover: shapes count a lot, other labels a bit less.
    const overlap = (a, b, padX, padY) => Math.max(0, (a.w + b.w) / 2 + padX - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 + padY - Math.abs(a.y - b.y));
    const covered = (r) => [...solids, ...fixed].reduce((sum, o) => sum + overlap(o, r, 2, 1), 0) * 3
      + placed.reduce((sum, o) => sum + overlap(o, r, 2, 1), 0) * 2;
    legs.forEach((leg) => {
      const others = legs.filter((o) => o !== leg && o.box === leg.box).map((o) => o.p);
      const cands = [];
      [14, 30, 48].forEach((along) => [false, true].forEach((flip) => cands.push(labelPos(leg.p, leg.q, along, 10, flip))));
      // Farther spots, used only when every close one covers something (long role labels).
      [14, 30, 48, 66].forEach((along) => [false, true].forEach((flip) => cands.push(labelPos(leg.p, leg.q, along, 20, flip))));
      const score = (pos, i) => {
        const r = rectOf(pos, leg.text);
        const near = [...others, ...placed].map((o) => Math.hypot(o.x - r.x, o.y - r.y));
        const c = covered(r);
        return (c ? -1000 - c : 0) + Math.min(60, near.length ? Math.min(...near) : 60) - i * 3;
      };
      let best = cands[0];
      let bestScore = -Infinity;
      cands.forEach((c, i) => { const sc = score(c, i); if (sc > bestScore) { bestScore = sc; best = c; } });
      placed.push(rectOf(best, leg.text));
      labels.push(labelSvg(best, leg.text));
    });

    // Attributes as ellipses, once every shape, line and cardinality label has its place.
    const segs = legs.map((leg) => [leg.p, leg.q]);
    solids.push(...placed);
    hier.forEach((hh) => {
      const c = { ...P(hh, hierAt(hh)), w: 40, h: 34 };
      [hh.super, ...hh.subs].forEach((id) => { if (boxes[id]) segs.push([boxes[id], c]); });
    });
    owners.forEach(([o, n]) => {
      const all = [...solids, ...fixed.filter((f) => !o.attrs.includes(f.a))];
      const list = withParts(placeAttrs(n, o.attrs, all, segs));
      solids.push(...list);
      list.forEach((b) => {
        out.push(line(exitPoint(b.host, b.x, b.y), exitPoint(b, b.host.x, b.host.y)));
        const drag = tag && b.a.id ? ` data-attr="${esc(b.a.id)}" data-owner="${esc(o.id)}" data-cx="${r1(b.x)}" data-cy="${r1(b.y)}"` : '';
        shapes.push(drag ? `<g${drag}>${shapeSvg(b)}</g>` : shapeSvg(b));
        extents.push(b);
      });
    });

    hier.forEach((hh) => {
      const at = hierAt(hh);
      const t = sized({ type: 'isa', label: hh.disjoint ? 'd' : 'o', ...P(hh, at) });
      const sup = boxes[hh.super];
      const apex = { x: t.x, y: t.y - t.h / 2 };
      const p = sup ? exitPoint(sup, apex.x, apex.y) : apex;   // the canvas draws a hierarchy before its supertype is chosen
      if (sup) out.push(line(p, apex, { total: hh.total }));
      if (sup && hh.discriminator) labels.push(`<text class="er-card" x="${r1(apex.x + 8)}" y="${r1((p.y + apex.y) / 2 + 4)}">${esc(hh.discriminator)}</text>`);
      hh.subs.forEach((s) => {
        const b = boxes[s];
        if (!b) return;
        const base = { x: t.x, y: t.y + t.h / 2 };
        out.push(line(base, exitPoint(b, base.x, base.y)));
      });
      shapes.push(tag ? `<g${tagged('hierarchy', hh, t)}>${shapeSvg(t)}</g>` : shapeSvg(t));
    });

    // On the canvas the entities come first, so that Tab reaches them before the relationships.
    if (tag) shapes.unshift(...Object.values(boxes).map((b) => `<g${tagged('entity', b.e, b)}>${shapeSvg(b)}</g>`));
    else Object.values(boxes).forEach((b) => shapes.push(shapeSvg(b)));

    // Bounding box of everything drawn.
    const all = [
      ...Object.values(boxes),
      ...ex.relationships.map((r) => ({ ...P(r, relAt(r)), w: Math.max(92, tw(labelOf(r)) + 48), h: 52 })),
      ...extents,
      ...hier.map((hh) => ({ ...P(hh, hierAt(hh)), w: 60, h: 40 })),
    ];
    const pad = 34;
    const minX = Math.min(...all.map((b) => b.x - b.w / 2)) - pad;
    const minY = Math.min(...all.map((b) => b.y - b.h / 2)) - pad;
    const maxX = Math.max(...all.map((b) => b.x + b.w / 2)) + pad;
    const maxY = Math.max(...all.map((b) => b.y + b.h / 2)) + pad;
    if (tag) {
      const box = [minX, minY, maxX - minX, maxY - minY].map(Math.round);
      return `<svg class="er-svg" viewBox="${box.join(' ')}" role="group" aria-label="${esc(opts.alt || '')}"><g>${out.join('')}</g><g>${shapes.join('')}</g><g>${labels.join('')}</g></svg>`;
    }
    const body = `<g transform="translate(${r1(-minX)} ${r1(-minY)})"><g>${out.join('')}</g><g>${shapes.join('')}</g><g>${labels.join('')}</g></g>`;
    return svgWrap(maxX - minX, maxY - minY, body, t('ER model of “{title}”. The same model is described as text below the diagram.', { title: ex.title }));
  }

  /* Ratio of a relationship from its look-across cards ('1:1', '1:N', 'M:N', 'ternary' for any n-ary). */
  const isMany = (card) => !/,\s*1\s*\)/.test(card || '');
  function ratioOf(r) {
    if (r.ends.length > 2) return 'ternary';
    const many = r.ends.map((e) => isMany(e.card));
    if (many[0] && many[1]) return 'M:N';
    return many[0] || many[1] ? '1:N' : '1:1';
  }

  /* Degree of an n-ary relationship, as a word: 'ternary', 'quaternary' (more ends: 'n-ary'). */
  const degreeName = (r) => ({ 3: 'ternary', 4: 'quaternary' }[r.ends.length] || (r.ends.length > 4 ? 'n-ary' : ''));

  /* Ratio of an n-ary relationship in end order, from the maxima: '1' or M, N, P, Q… for each "many" end ('M:N:1').
     Ends without a card yet show '?'. */
  function naryRatio(r) {
    const letters = 'MNPQRS';
    let k = 0;
    return r.ends.map((e) => (!e.card ? '?' : isMany(e.card) ? letters[k++] || 'N' : '1')).join(':');
  }

  /* The tag of a relationship: '1:N', 'M:N'… for a binary one, 'ternary · M:N:1' for an n-ary one. */
  const ratioTag = (r) => (r.ends.length > 2 ? `${t(degreeName(r))} · ${naryRatio(r)}` : ratioOf(r));

  /* The same model as text, for screen readers and for reading it closely (ER → Logical, ER practice). */
  function modelTextHtml(ex) {
    const attrs = (list) => list.map((a) => {
      const kind = { key: t('key'), partial: t('partial key'), multivalued: t('multivalued'), derived: t('derived'), composite: t('composite: {parts}', { parts: (a.parts || []).join(', ') }) }[a.kind];
      return `<code>${esc(a.name)}</code>${kind ? ` <span class="muted">(${esc(kind)})</span>` : ''}`;
    }).join(', ');
    const ents = ex.entities.map((e) => `<li><strong>${esc(e.id)}</strong>${e.weak ? ` <span class="tag-sm">${esc(t('weak'))}</span>` : ''}: ${attrs(e.attrs) || `<span class="muted">${esc(t('no attributes of its own'))}</span>`}</li>`).join('');
    const rels = ex.relationships.map((r) => {
      const ends = r.ends.map((e) => `<code>${esc(e.entity)}</code>${e.role ? ` ${esc(t('as {role}', { role: e.role }))}` : ''} ${esc(e.card)}`).join(' — ');
      const at = (r.attrs || []).length ? `; ${esc(t('attributes:'))} ${attrs(r.attrs)}` : '';
      return `<li><strong>${esc(r.id)}</strong> <span class="tag-sm">${r.identifying ? esc(t('identifying')) : esc(ratioTag(r))}</span>: ${ends}${at}</li>`;
    }).join('');
    const hier = (ex.hierarchies || []).map((h) => {
      const props = [h.disjoint ? t('disjoint') : t('overlapping'), h.total ? t('total') : t('partial')];
      if (h.discriminator) props.push(t('discriminator {name}', { name: h.discriminator }));
      return `<li>${t('{super} is specialized into {subs}', { super: `<strong>${esc(h.super)}</strong>`, subs: h.subs.map((s) => `<code>${esc(s)}</code>`).join(', ') })} <span class="muted">(${esc(props.join(', '))})</span></li>`;
    }).join('');
    return `<details class="model-text"><summary>${esc(t('The model as text'))}</summary>
        <div class="model-text-body">
          <h4>${esc(t('Entities'))}</h4><ul class="plain">${ents}</ul>
          ${rels ? `<h4>${esc(t('Relationships'))}</h4><ul class="plain">${rels}</ul>` : ''}
          ${hier ? `<h4>${esc(t('Hierarchies'))}</h4><ul class="plain">${hier}</ul>` : ''}
        </div></details>`;
  }

  /* The legend of the traditional notation: each kind of attribute beside its ellipse. */
  const LEGEND = (() => {
    const key = (kind, label) => {
      const parts = kind === 'composite';
      const n = { type: 'attribute', kind, label: 'a', x: 25, y: parts ? 27 : 14, w: 46, h: parts ? 18 : 24 };
      const small = parts ? [12, 38].map((x) => `<line class="er-edge" x1="25" y1="18" x2="${x}" y2="10"/><ellipse class="er-att" cx="${x}" cy="6" rx="10" ry="5"/>`).join('') : '';
      return `<span><svg viewBox="0 0 50 ${parts ? 37 : 28}" width="50" height="${parts ? 37 : 28}" aria-hidden="true">${small}${shapeSvg(n)}</svg>${esc(label)}</span>`;
    };
    return `<p class="er-legend">${key('', t('attribute'))}${key('key', t('key'))}${key('partial', t('partial key'))}${key('multivalued', t('multivalued'))}${key('derived', t('derived'))}${key('composite', t('composite (parts)'))}<span>${esc(t('(min,max) look-across'))}</span></p>`;
  })();

  return { chenSvg, modelSvg, modelTextHtml, ratioOf, degreeName, naryRatio, ratioTag, LEGEND, readable };
})();
