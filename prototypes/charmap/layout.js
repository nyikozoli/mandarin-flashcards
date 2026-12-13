// Character map prototype, step 1: builds the map's data from data/ into dist/charmap/data.json.
// Words, the characters two or more words share (hubs), topics, ladder steps and story episodes, plus two
// layouts worked out here once so a phone never has to: a flat force layout (p2) and one on a globe (p3).
// Run with `npm run charmap` (this, then make.js). Takes about 30 seconds.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'dist', 'charmap');
const { loadCards } = require(ROOT + '/scripts/cards.js');
const J = (p) => JSON.parse(fs.readFileSync(ROOT + '/data/' + p, 'utf8'));
const cards = loadCards().cards;
const T = J('topics.json'), travel = J('travel.json'), hints = J('hints.json').hints;
Object.assign(T.words, travel.topics);
const tIdx = Object.fromEntries(T.topics.map((t, i) => [t.id, i]));
const words = cards.map((c) => ({ zh: c.zh, py: c.py, en: c.en, hu: c.hu, lv: c.lv, tp: tIdx[T.words[c.zh]] }));
words.forEach((w) => { if (w.tp == null) throw new Error('no topic ' + w.zh); });
const head = Object.fromEntries(words.map((w, i) => [w.zh, i]));

// Hubs: characters that occur in two or more headwords (counting a one-character headword itself).
const byChar = {};
words.forEach((w, i) => [...new Set(w.zh)].forEach((ch) => (byChar[ch] = byChar[ch] || []).push(i)));
const hubs = Object.entries(byChar).filter(([, l]) => l.length >= 2).map(([ch, l]) => ({ ch, w: head[ch] ?? -1, m: l.filter((i) => words[i].zh !== ch) }))
  .sort((a, b) => b.m.length - a.m.length);

// Story episodes: the headwords each one uses (longest match, as segment() does in the app).
function storyWords() {
  const st = J('stories.json'), maxLen = Math.max(...words.map((w) => w.zh.length));
  return st.episodes.map((ep) => {
    const seen = new Set(), order = [];
    ep.lines.forEach((ln) => { const z = ln.zh; for (let i = 0; i < z.length;) {
      let hit = 0; for (let L = Math.min(maxLen, z.length - i); L >= 1; L--) if (head[z.substr(i, L)] != null) { hit = L; break; }
      if (hit) { const w = head[z.substr(i, hit)]; if (!seen.has(w)) { seen.add(w); order.push(w); } i += hit; } else i++;
    } });
    return [ep.title.zh, ep.title.en, ep.title.hu, order];
  });
}

// Graph nodes: words, pure-character hubs, topic anchors.
const N = [];
words.forEach((w, i) => N.push({ k: 'w', i, tp: w.tp }));
const hubNode = hubs.map((h) => { if (h.w >= 0) return h.w; N.push({ k: 'c', h }); return N.length - 1; });
const T0 = N.length; T.topics.forEach((t, i) => N.push({ k: 't', i }));
const E = []; // [a, b, rest length, strength]
hubs.forEach((h, j) => h.m.forEach((i) => E.push([hubNode[j], i, 0.05, 0.35])));
words.forEach((w, i) => E.push([i, T0 + w.tp, 0.18, 0.12]));

const K0 = T.topics.length, AFF = [...Array(K0)].map(() => new Array(K0).fill(0));
hubs.forEach((h) => { const ts = [...new Set([...(h.w >= 0 ? [h.w] : []), ...h.m].map((i) => words[i].tp))];
  ts.forEach((a) => ts.forEach((b) => { if (a !== b) AFF[a][b]++; })); });
const ORDER = [AFF.map((r, i) => [r.reduce((x, y) => x + y, 0), i]).sort((a, b) => b[0] - a[0])[0][1]];
while (ORDER.length < K0) { const last = ORDER[ORDER.length - 1]; let best = -1;
  for (let t = 0; t < K0; t++) if (!ORDER.includes(t) && (best < 0 || AFF[last][t] > AFF[last][best])) best = t; ORDER.push(best); }
console.log('topic order', ORDER.map((i) => T.topics[i].id).join(' > '));

// Seeded start positions, then a plain O(n²) force layout with cooling, in 2 or 3 dimensions.
function layout(D) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const K = T.topics.length, P = N.map(() => ({ p: [0, 0, 0], v: [0, 0, 0] }));
  // Topics sit in ORDER (neighbours share the most characters): on a ring in 2D, along a Fibonacci spiral on a globe in 3D.
  const anchor = (tp) => {
    const k = ORDER.indexOf(tp);
    if (D === 2) { const a = (k / K) * Math.PI * 2; return [Math.cos(a), Math.sin(a), 0]; }
    const y = 1 - (2 * k + 1) / K, rr = Math.sqrt(1 - y * y), a = k * 2.39996; return [Math.cos(a) * rr, y, Math.sin(a) * rr];
  };
  N.forEach((n, i) => {
    const tp = n.k === 'w' ? n.tp : n.k === 't' ? n.i : words[n.h.m[0]].tp, a = anchor(tp);
    for (let d = 0; d < D; d++) P[i].p[d] = n.k === 't' ? a[d] : a[d] * 0.8 + (rnd() - 0.5) * 0.3;
  });
  const ITER = 600, rep = D === 2 ? 1 : 1.6;
  for (let it = 0; it < ITER; it++) {
    const temp = 1 - it / ITER;
    for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
      const A = P[a].p, B = P[b].p, dl = [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
      const d2 = dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2] + 1e-6;
      let q = 0.00002; if (N[a].k === 't' && N[b].k === 't') q = 0.02; else if (N[a].k === 't' || N[b].k === 't') q = 0.0002;
      const f = q * rep / (D === 2 ? d2 : Math.pow(d2, 1.2));
      for (let d = 0; d < D; d++) { P[a].v[d] += dl[d] * f; P[b].v[d] -= dl[d] * f; }
    }
    E.forEach(([a, b, L, st]) => {
      const A = P[a].p, B = P[b].p, dl = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const dd = Math.hypot(...dl) + 1e-9, f = (dd - L) * st * 0.1 / dd;
      for (let d = 0; d < D; d++) { P[a].v[d] += dl[d] * f; P[b].v[d] -= dl[d] * f; }
    });
    P.forEach((n, i) => {
      if (N[i].k === 't') return; // anchors stay put
      for (let d = 0; d < D; d++) n.v[d] -= n.p[d] * 0.002;
      const m = Math.min(1, 0.02 * temp / (Math.hypot(...n.v) + 1e-9));
      for (let d = 0; d < D; d++) { n.p[d] += n.v[d] * m; n.v[d] *= 0.5; }
    });
  }
  // Centre, and scale so the farthest node sits at radius 1 (3D) or the box spans [-1, 1] (2D).
  const c = [0, 1, 2].map((d) => (Math.max(...P.map((n) => n.p[d])) + Math.min(...P.map((n) => n.p[d]))) / 2);
  P.forEach((n) => { for (let d = 0; d < 3; d++) n.p[d] -= c[d]; });
  const sc = D === 2 ? 2 / Math.max(...[0, 1].map((d) => Math.max(...P.map((n) => n.p[d])) - Math.min(...P.map((n) => n.p[d]))))
    : 1 / P.map((n) => Math.hypot(...n.p)).sort((a, b) => a - b)[Math.floor(P.length * 0.97)];
  return P.map((n) => n.p.slice(0, D).map((v) => Math.round(v * sc * 10000) / 10000));
}
// The globe: every node lives on the unit sphere. Topic anchors are fixed on a Fibonacci spiral (in ORDER, so
// neighbouring topics share the most characters); words repel along the surface, character links pull them together.
function layoutSphere() {
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const K = T.topics.length, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const fib = (k) => { const y = 1 - (2 * k + 1) / K, rr = Math.sqrt(1 - y * y), a = k * 2.39996; return [Math.cos(a) * rr, y, Math.sin(a) * rr]; };
  const P = N.map((n) => {
    const tp = n.k === 'w' ? n.tp : n.k === 't' ? n.i : words[n.h.m[0]].tp, a = fib(ORDER.indexOf(tp));
    return { p: n.k === 't' ? a : unit(a.map((x) => x + (rnd() - 0.5) * 0.35)), v: [0, 0, 0] };
  });
  const ITER = 700;
  for (let it = 0; it < ITER; it++) {
    const temp = 1 - it / ITER;
    for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
      if (N[a].k === 't' || N[b].k === 't') continue;
      const A = P[a].p, B = P[b].p, dl = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], d2 = dl[0] * dl[0] + dl[1] * dl[1] + dl[2] * dl[2] + 1e-5;
      const f = 0.00003 / d2;
      for (let d = 0; d < 3; d++) { P[a].v[d] += dl[d] * f; P[b].v[d] -= dl[d] * f; }
    }
    E.forEach(([a, b, L, st]) => {
      const A = P[a].p, B = P[b].p, dl = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const dd = Math.hypot(...dl) + 1e-9, rest = N[b].k === 't' ? 0.22 : 0.07, f = (dd - rest) * st * 0.1 / dd;
      for (let d = 0; d < 3; d++) { P[a].v[d] += dl[d] * f; P[b].v[d] -= dl[d] * f; }
    });
    P.forEach((n, i) => {
      if (N[i].k === 't') return;
      const m = Math.min(1, 0.02 * temp / (Math.hypot(...n.v) + 1e-9));
      n.p = unit(n.p.map((x, d) => x + n.v[d] * m)); n.v = n.v.map((x) => x * 0.5);
    });
  }
  return P.map((n) => n.p.map((v) => Math.round(v * 10000) / 10000));
}
const L2 = layout(2), L3 = layoutSphere();
const r = (v) => Math.round(v * 10000) / 10000;

// Topic label = centroid of its words (the anchor itself can sit off-centre).
const topics = T.topics.map((t, i) => {
  const ws = words.map((w, j) => [w, j]).filter(([w]) => w.tp === i);
  // the label sits on the rim, in the direction of the topic's fixed anchor
  const at = (L, D) => {
    const a = L[T0 + i], len = Math.hypot(...a) || 1, rs = ws.map(([, j]) => Math.hypot(...L[j])).sort((x, y) => x - y);
    const rad = rs[Math.floor(rs.length * 0.85)];
    return a.map((v) => r(v / len * rad));
  };
  return { en: t.en, hu: t.hu, zh: t.zh, short: t.en.split(/,| &/)[0], p2: at(L2, 2), p3: (() => { const c = [0, 1, 2].map((d) => ws.reduce((s, [, j]) => s + L3[j][d], 0)); const l = Math.hypot(...c); return c.map((v) => r(v / l)); })(), n: ws.length };
});
const out = {
  words: words.map((w, i) => [w.zh, w.py, w.en, w.hu, w.lv, w.tp, L2[i], L3[i]]),
  hubs: hubs.map((h, j) => { const k = hubNode[j]; return [h.ch, h.w, h.m, L2[k], L3[k]]; }),
  topics,
  ladder: [...J('ladder.json').rungs, ...travel.ladder].map((g) => [g.zh, g.py, g.en, g.hu, g.words.map((z) => { if (head[z] == null) throw new Error('ladder word ' + z); return head[z]; })]),
  story: storyWords(),
  hints: Object.fromEntries(Object.entries(hints).map(([k, v]) => [k, [v.parts, v.en, v.hu]])),
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify(out));
const linked = new Set(); hubs.forEach((h) => { h.m.forEach((i) => linked.add(i)); if (h.w >= 0) linked.add(h.w); });
console.log('words', words.length, 'hubs', hubs.length, '(headword hubs', hubs.filter((h) => h.w >= 0).length + ')', 'links', E.length - words.length, 'linked words', linked.size, 'bytes', fs.statSync(path.join(OUT, 'data.json')).size);
console.log('top hubs', hubs.slice(0, 12).map((h) => h.ch + (h.m.length)).join(' '));
