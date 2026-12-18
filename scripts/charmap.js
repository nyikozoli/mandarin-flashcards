// Works out where every word sits on the character map and writes data/charmap.json: `npm run charmap-layout`.
// Run it again whenever the word list or the topics change; the build refuses a map that misses a word or a shared
// character. Two layouts, so no device has to compute them: a flat force layout (2D, topics anchored on a ring) and one
// on the unit sphere (the globe, topics anchored on a Fibonacci spiral). Topics are placed so that neighbours share the
// most characters. Deterministic (seeded), so the same data gives the same file. Takes about 25 seconds.
const fs = require('fs');
const path = require('path');
const { loadCards } = require('./cards');
const ROOT = path.join(__dirname, '..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', p), 'utf8'));
const cards = loadCards().cards;
const T = J('topics.json'), travel = J('travel.json');
Object.assign(T.words, travel.topics);
const tIdx = Object.fromEntries(T.topics.map((t, i) => [t.id, i]));
const words = cards.map((c) => ({ zh: c.zh, tp: tIdx[T.words[c.zh]] }));
words.forEach((w) => { if (w.tp == null) throw new Error('No topic for ' + w.zh); });
const head = Object.fromEntries(words.map((w, i) => [w.zh, i]));

// Hubs: characters that occur in two or more headwords (counting a one-character headword itself).
const byChar = {};
words.forEach((w, i) => [...new Set(w.zh)].forEach((ch) => (byChar[ch] = byChar[ch] || []).push(i)));
const hubs = Object.entries(byChar).filter(([, l]) => l.length >= 2).map(([ch, l]) => ({ ch, w: head[ch] ?? -1, m: l.filter((i) => words[i].zh !== ch) }))
  .sort((a, b) => b.m.length - a.m.length);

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

// Where each topic's name goes.
const topics = T.topics.map((t, i) => {
  const ws = words.map((w, j) => [w, j]).filter(([w]) => w.tp === i);
  // the label sits on the rim, in the direction of the topic's fixed anchor
  const at = (L, D) => {
    const a = L[T0 + i], len = Math.hypot(...a) || 1, rs = ws.map(([, j]) => Math.hypot(...L[j])).sort((x, y) => x - y);
    const rad = rs[Math.floor(rs.length * 0.85)];
    return a.map((v) => r(v / len * rad));
  };
  // on the globe, the direction of its words' middle
  return { id: t.id, p2: at(L2, 2), p3: (() => { const c = [0, 1, 2].map((d) => ws.reduce((s, [, j]) => s + L3[j][d], 0)); const l = Math.hypot(...c); return c.map((v) => r(v / l)); })() };
});
const pos = (k) => L2[k].concat(L3[k]);
const out = {
  about: 'Character map positions from scripts/charmap.js: [x, y] on the flat map, then [x, y, z] on the globe. Regenerate with npm run charmap-layout.',
  words: Object.fromEntries(words.map((w, i) => [w.zh, pos(i)])),
  chars: Object.fromEntries(hubs.map((h, j) => [h.ch, h.w >= 0 ? null : pos(hubNode[j])]).filter((e) => e[1])),
  topics: Object.fromEntries(topics.map((t) => [t.id, t.p2.concat(t.p3)]))
};
// One entry per line, so a change to the map reads as a small diff.
const lines = (o) => Object.entries(o).map(([k, v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n');
const text = '{\n  "about": ' + JSON.stringify(out.about) + ',\n  "words": {\n' + lines(out.words) + '\n  },\n  "chars": {\n' + lines(out.chars) +
  '\n  },\n  "topics": {\n' + lines(out.topics) + '\n  }\n}\n';
JSON.parse(text);
fs.writeFileSync(path.join(ROOT, 'data', 'charmap.json'), text);
console.log('data/charmap.json: ' + words.length + ' words, ' + Object.keys(out.chars).length + ' shared characters that are not words themselves, ' + topics.length + ' topics, ' + text.length + ' bytes');
