// Character map prototype, step 1: builds the map's data from data/ into dist/charmap/data.json.
// Words, the characters two or more words share (hubs), topics, ladder steps and story episodes, with their positions
// from data/charmap.json (made by scripts/charmap.js, which the app uses too). Run with `npm run charmap` (this, then make.js).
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

// Positions come from data/charmap.json (scripts/charmap.js), the same file the app uses.
const MAP = J('charmap.json');
const at = (zh) => { const p = MAP.words[zh] || MAP.chars[zh]; if (!p) throw new Error('No map position for ' + zh + ': run npm run charmap-layout'); return p; };
const p2 = (p) => p.slice(0, 2), p3 = (p) => p.slice(2, 5);
const topics = T.topics.map((t, i) => {
  const p = MAP.topics[t.id];
  return { en: t.en, hu: t.hu, zh: t.zh, short: t.en.split(/,| &/)[0], p2: p2(p), p3: p3(p), n: words.filter((w) => w.tp === i).length };
});
const out = {
  words: words.map((w) => [w.zh, w.py, w.en, w.hu, w.lv, w.tp, p2(at(w.zh)), p3(at(w.zh))]),
  hubs: hubs.map((h) => { const p = at(h.ch); return [h.ch, h.w, h.m, p2(p), p3(p)]; }),
  topics,
  ladder: [...J('ladder.json').rungs, ...travel.ladder].map((g) => [g.zh, g.py, g.en, g.hu, g.words.map((z) => { if (head[z] == null) throw new Error('ladder word ' + z); return head[z]; })]),
  story: storyWords(),
  hints: Object.fromEntries(Object.entries(hints).map(([k, v]) => [k, [v.parts, v.en, v.hu]])),
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'data.json'), JSON.stringify(out));
const linked = new Set(); hubs.forEach((h) => { h.m.forEach((i) => linked.add(i)); if (h.w >= 0) linked.add(h.w); });
console.log('words', words.length, 'hubs', hubs.length, '(headword hubs', hubs.filter((h) => h.w >= 0).length + ')', 'links', hubs.reduce((n, h) => n + h.m.length, 0), 'linked words', linked.size, 'bytes', fs.statSync(path.join(OUT, 'data.json')).size);
console.log('top hubs', hubs.slice(0, 12).map((h) => h.ch + (h.m.length)).join(' '));
