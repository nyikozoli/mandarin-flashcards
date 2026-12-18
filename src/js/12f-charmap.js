  /* ---------- character map: words linked by the characters they share ---------- */
  // Seals are characters that two or more words share (a one-character word that others contain is its own seal); dots
  // are words, coloured by their mark in the chosen skill. Positions come from data/charmap.json (EXTRA.charmap, made by
  // scripts/charmap.js), flat and on a globe. Wide screens with a mouse get the globe, which turns; phones get the flat
  // map. The canvas redraws only while something moves: the camera easing, a flick, the idle drift (4 to 30 seconds
  // after the last touch, never while something is picked or traced) or the pulses for a few seconds after a pick.
  // The panel says the same as the picture in text, and "All characters" lists every seal, so the map works without it.
  var MAP_PRACTICE = { read: 'zh', chars: 'hanzi', recall: 'reverse', listen: 'listen' };
  var MAP_DIST = 3.2, MAP_HZ = 1 / MAP_DIST, MAP_DRIFT_FROM = 4000, MAP_DRIFT_TO = 30000, MAP_PULSE_FOR = 6000;
  var mapData = null, mapPal = null, mapMarks = {};
  var mapSkill = 'read', mapLevel = 'all', mapTrace = '', mapSel = null, mapHover = null, mapList = false, mapStudy = [];
  var mapDim = 2, mapDimPick = 0, mapCw = 0, mapCh = 0, mapDpr = 1, mapPw = 0, mapPh = 0, mapRs = 0, mapMx = 0, mapMy = 0;
  var mapCam = { s: 1, cx: 0, cy: 0, yaw: 0.5, pitch: -0.3 }, mapGoal = { s: 1, cx: 0, cy: 0, yaw: 0.5, pitch: -0.3 };
  var mapRot = null, mapNow = 0, mapQueued = false, mapSpin = 0, mapTilt = 0, mapLastMove = 0, mapPulseUntil = 0, mapWake = 0;
  var mapPts = {}, mapDrag = null, mapPinch = null, mapHits = [], mapHitOn = 0, mapObserver = null;
  var mapWide = window.matchMedia ? window.matchMedia('(min-width: 900px) and (pointer: fine)') : null;

  function mapAvailable() { return !!(EXTRA.charmap && EXTRA.charmap.words && wordCards.length); }
  function mapReduced() { return reduceMotion || testing; }
  function uniqueChars(s) { var out = []; Array.from(s).forEach(function (ch) { if (isHan(ch) && out.indexOf(ch) === -1) out.push(ch); }); return out; }

  /* ---------- the map's data: nodes, seals, links ---------- */
  function buildMapData() {
    if (mapData || !mapAvailable()) return mapData;
    var P = EXTRA.charmap, D = { words: [], hubs: [], nodes: [], edges: [], wordOf: {}, hubOf: {}, topics: [], linked: 0 }, byChar = {};
    wordCards.forEach(function (c) {
      var p = P.words[c.zh];
      if (!p) return;
      var n = { kind: 'w', c: c, zh: c.zh, p2: [p[0], p[1]], p3: [p[2], p[3], p[4]], hubs: [], hub: null };
      D.words.push(n); D.nodes.push(n); D.wordOf[c.zh] = n;
    });
    D.words.forEach(function (w) { uniqueChars(w.zh).forEach(function (ch) { (byChar[ch] = byChar[ch] || []).push(w); }); });
    Object.keys(byChar).forEach(function (ch) {
      var list = byChar[ch], self = D.wordOf[ch] || null, node = self;
      if (list.length < 2) return;
      if (!self) {
        var p = P.chars && P.chars[ch];
        if (!p) return;
        node = { kind: 'c', p2: [p[0], p[1]], p3: [p[2], p[3], p[4]] };
        D.nodes.push(node);
      }
      var members = list.filter(function (w) { return w !== self; });
      var h = { ch: ch, node: node, self: self, members: members, words: (self ? [self] : []).concat(members) };
      node.hub = h;
      members.forEach(function (w) { w.hubs.push(h); D.edges.push({ a: node, b: w, hub: h, ph: (hashDay(ch + w.zh) % 1000) / 1000, arc: null }); });
      D.hubs.push(h); D.hubOf[ch] = h;
    });
    D.hubs.sort(function (a, b) { return b.words.length - a.words.length || (a.ch < b.ch ? -1 : 1); });
    D.linked = D.words.filter(function (w) { return w.hubs.length || w.hub; }).length;
    D.edges.forEach(function (e) { e.arc = mapArc(e.a.p3, e.b.p3, 12); });
    EXTRA.topics.forEach(function (t) {
      var p = P.topics && P.topics[t.id];
      if (p) D.topics.push({ t: t, p2: [p[0], p[1]], p3: [p[2], p[3], p[4]] });
    });
    // The globe's dot shell, on a sunflower spiral so it has no seams.
    D.dots = [];
    for (var k = 0, n = 1500; k < n; k++) {
      var y = 1 - (2 * k + 1) / n, r = Math.sqrt(1 - y * y), a = k * 2.39996;
      D.dots.push({ p: [Math.cos(a) * r, y, Math.sin(a) * r], ph: (k * 0.6180339) % 1 * 6.283 });
    }
    var sd = 42, rnd = function () { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    D.stars = [];
    for (var s = 0; s < 240; s++) D.stars.push({ x: rnd(), y: rnd(), r: 0.35 + rnd() * 1.1, a: 0.12 + rnd() * 0.45 });
    mapData = D;
    return D;
  }
  // A link on the globe: a great-circle arc that rises with its length, as points to project.
  function mapArc(A, B, n) {
    var dt = Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])), h = 0.03 + 0.3 * Math.acos(dt) / Math.PI, out = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, m = [A[0] * (1 - t) + B[0] * t, A[1] * (1 - t) + B[1] * t, A[2] * (1 - t) + B[2] * t];
      var l = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) || 1, r = 1 + h * Math.sin(Math.PI * t);
      out.push({ p: [m[0] / l * r, m[1] / l * r, m[2] / l * r] });
    }
    return out;
  }
  function mapStatus(w) { return mapMarks[w.zh] === 'known' || mapMarks[w.zh] === 'learning' ? mapMarks[w.zh] : 'unmarked'; }
  function mapComplete(h) { return h.words.every(function (w) { return mapMarks[w.zh] === 'known'; }); }
  function mapInLevel(n) {
    if (mapLevel === 'all') return true;
    if (n.kind === 'c') return n.hub.words.some(function (w) { return String(w.c.lv) === mapLevel; });
    return String(n.c.lv) === mapLevel;
  }
  function mapLangHu() { return baseLang() === 'hu'; }
  function mapTopicName(t) { return mapLangHu() ? t.hu : t.en; }

  /* ---------- traces: a topic, a ladder step, a story episode ---------- */
  var mapStoryWords = {};
  function mapEpisodeWords(ep) {
    if (mapStoryWords[ep.id]) return mapStoryWords[ep.id];
    var D = buildMapData(), out = [];
    ep.lines.forEach(function (l) {
      segment(l.zh).forEach(function (sg) { var w = sg.word && D.wordOf[sg.word.zh]; if (w && out.indexOf(w) === -1) out.push(w); });
    });
    mapStoryWords[ep.id] = out;
    return out;
  }
  function mapTraceWords() {
    if (!mapTrace) return null;
    var D = buildMapData(), k = mapTrace.split(':')[0], v = mapTrace.split(':')[1], out = [];
    if (k === 't') return D.words.filter(function (w) { return w.c.tp === v; });
    if (k === 'l') {
      var r = rungById(v);
      if (r) r.words.forEach(function (zh) { if (D.wordOf[zh]) out.push(D.wordOf[zh]); });
      return out;
    }
    if (k === 's') { var ep = storyEpisode(Number(v)); return ep && ep.id <= storyAvailable() ? mapEpisodeWords(ep) : []; }
    if (k === 'so') {
      storyEpisodes().slice(0, storyAvailable()).forEach(function (e) { mapEpisodeWords(e).forEach(function (w) { if (out.indexOf(w) === -1) out.push(w); }); });
      return out;
    }
    return null;
  }
  // What the pick or the trace lights up; null lights everything.
  function mapFocus() {
    var f = [];
    var add = function (n) { if (f.indexOf(n) === -1) f.push(n); };
    if (mapSel) {
      add(mapSel);
      var hubs = mapSel.kind === 'c' ? [mapSel.hub] : mapSel.hubs.concat(mapSel.hub ? [mapSel.hub] : []);
      hubs.forEach(function (h) { add(h.node); h.words.forEach(add); });
      return f;
    }
    var tw = mapTraceWords();
    if (!tw) return null;
    tw.forEach(add);
    buildMapData().hubs.forEach(function (h) { if (h.words.filter(function (w) { return tw.indexOf(w) !== -1; }).length >= 2) add(h.node); });
    return f;
  }

  /* ---------- colours: read from the theme's tokens ---------- */
  function mapHex(v, d) { v = String(v || '').trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : d; }
  function mapMix(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = '#';
    [16, 8, 0].forEach(function (s) { var v = Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t); out += (v < 16 ? '0' : '') + v.toString(16); });
    return out;
  }
  // The share of the shown words known in the map's skill: the globe's halo turns from warm to green with it.
  function mapKnownShare() {
    var n = 0, k = 0;
    mapData.words.forEach(function (w) { if (!mapInLevel(w)) return; n++; if (mapMarks[w.zh] === 'known') k++; });
    return n ? k / n : 0;
  }
  function mapHalo(share) {
    var t = Math.max(0, Math.min(1, share)), P = mapPal;
    return { inner: mapMix(P.pinyin, P.known, t), outer: mapMix(P.seal, P.known, t), a: (P.light ? 0.3 : 0.22) + 0.12 * t, t: t };
  }
  function mapRgba(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function mapPalette() {
    var cs = window.getComputedStyle(document.documentElement), g = function (k, d) { return mapHex(cs.getPropertyValue(k), d); };
    var P = { light: state.theme === 'sepia', bg: g('--bg', '#12171d'), surface: g('--surface', '#1a2129'), surface2: g('--surface2', '#222b35'), surface3: g('--surface3', '#2c3642'),
      line: g('--line', '#313c48'), text: g('--text', '#f1ece2'), muted: g('--muted', '#a3acb8'), seal: g('--cinnabar', '#e04a2f'), onSeal: g('--on-seal', '#f1ece2'),
      known: g('--known', '#4fd1a1'), learn: g('--learn', '#f0b03f'), pinyin: g('--pinyin', '#ecd2a6'), focus: g('--focus', '#8ec5ff'), glow: {} };
    ['known', 'learn', 'seal', 'pinyin', 'focus'].forEach(function (k) { P.glow[k] = mapSprite(P[k]); });
    return P;
  }
  function mapSprite(col) {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    if (!g) return c;
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, mapRgba(col, 0.8)); gr.addColorStop(0.25, mapRgba(col, 0.33)); gr.addColorStop(1, mapRgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
  }

  /* ---------- projection ---------- */
  // The middle of the free part of the stage: beside the panel when it stands on the side, above it when it sits below.
  function mapMid() {
    if (!mapPw) return [mapCw / 2, mapCh / 2];
    return els.mapStage.classList.contains('map-side') ? [(mapCw - mapPw - 14) / 2, mapCh / 2] : [mapCw / 2, Math.max(60, (mapCh - mapPh - 8) / 2)];
  }
  function mapBase() {
    var side = mapPw && els.mapStage.classList.contains('map-side') ? mapPw + 14 : 0;
    return mapDim === 3 ? Math.min(mapCw - side, mapCh) * 0.33 : Math.min(mapCw, mapCh) * 0.47;
  }
  function mapProject3(p, o) {
    var R = mapRot, x = p[0], y = p[1], z = p[2];
    var x1 = x * R[0] - z * R[1], z1 = x * R[1] + z * R[0], y1 = y * R[2] - z1 * R[3], z2 = y * R[3] + z1 * R[2];
    var f = MAP_DIST / (MAP_DIST - z2);
    o.sx = mapMx + x1 * R[4] * f; o.sy = mapMy + y1 * R[4] * f; o.k = f; o.z = z2;
    o.off = z2 < MAP_HZ && Math.sqrt((o.sx - mapMx) * (o.sx - mapMx) + (o.sy - mapMy) * (o.sy - mapMy)) < mapRs - 0.5; // behind the horizon
    return o;
  }
  function mapProject() {
    var D = mapData, mid = mapMid(), base = mapBase();
    mapMx = mid[0]; mapMy = mid[1];
    if (mapDim === 2) {
      var s = base * mapCam.s;
      D.nodes.forEach(function (n) { n.sx = mapMx + (n.p2[0] - mapCam.cx) * s; n.sy = mapMy + (n.p2[1] - mapCam.cy) * s; n.k = 1; n.z = 1; n.off = false; });
      D.topics.forEach(function (t) { t.sx = mapMx + (t.p2[0] - mapCam.cx) * s; t.sy = mapMy + (t.p2[1] - mapCam.cy) * s; t.k = 1; t.z = 1; t.off = false; });
      return;
    }
    mapRot = [Math.cos(mapCam.yaw), Math.sin(mapCam.yaw), Math.cos(mapCam.pitch), Math.sin(mapCam.pitch), base * mapCam.s];
    mapRs = base * mapCam.s * MAP_DIST / Math.sqrt(MAP_DIST * MAP_DIST - 1);
    D.nodes.forEach(function (n) { mapProject3(n.p3, n); });
    D.topics.forEach(function (t) { mapProject3([t.p3[0] * 1.06, t.p3[1] * 1.06, t.p3[2] * 1.06], t); });
  }
  function mapZoomK() { return Math.sqrt(mapCam.s); }
  function mapWordR(n) { return Math.min(9, Math.max(2.2, 2.6 * mapZoomK() * n.k * (mapDim === 3 ? 0.8 : 1))); }
  function mapHubR(h) { return Math.min(28, Math.max(5, (5.5 + 1.9 * Math.sqrt(h.words.length)) * mapZoomK() * h.node.k * (mapDim === 3 ? 0.72 : 1))); }

  /* ---------- drawing ---------- */
  function mapRedraw() {
    if (els.mapView.hidden || !mapData) return;
    if (testing) { mapFrame(0); return; }
    if (!mapQueued) { mapQueued = true; window.requestAnimationFrame(mapFrame); }
  }
  function mapDrifting() {
    return mapDim === 3 && !mapReduced() && !mapSel && !mapTrace && !mapDrag && mapNow - mapLastMove > MAP_DRIFT_FROM && mapNow - mapLastMove < MAP_DRIFT_TO;
  }
  function mapFrame(ts) {
    mapQueued = false;
    if (els.mapView.hidden || !mapData) return;
    mapNow = ts || (window.performance ? performance.now() : Date.now());
    var moving = false, ease = mapReduced() ? 1 : mapDim === 3 ? 0.09 : 0.2;
    ['s', 'cx', 'cy', 'yaw', 'pitch'].forEach(function (k) {
      var d = mapGoal[k] - mapCam[k];
      if (Math.abs(d) > 1e-4) { mapCam[k] += d * ease; moving = true; } else mapCam[k] = mapGoal[k];
    });
    if (mapDim === 3 && !mapReduced()) {
      if (Math.abs(mapSpin) > 1e-5 || Math.abs(mapTilt) > 1e-5) { // a flick keeps the globe turning for a moment
        mapGoal.yaw += mapSpin; mapCam.yaw += mapSpin;
        mapGoal.pitch = Math.max(-1.4, Math.min(1.4, mapGoal.pitch + mapTilt)); mapCam.pitch = mapGoal.pitch;
        mapSpin *= 0.95; mapTilt *= 0.9; moving = true;
        if (Math.abs(mapSpin) <= 1e-5 && Math.abs(mapTilt) <= 1e-5) mapSpin = mapTilt = 0;
      } else if (mapDrifting()) { mapGoal.yaw += 0.0015; mapCam.yaw = mapGoal.yaw; moving = true; }
      if (mapNow < mapPulseUntil) moving = true; // twinkle, pulses and the ring around the pick
    }
    mapDraw();
    if (testing) return;
    if (moving && !document.hidden) mapRedraw();
    else if (!moving) mapSleep();
  }
  // When everything is still, wake once for the drift to begin.
  function mapSleep() {
    clearTimeout(mapWake);
    if (mapDim !== 3 || mapReduced() || mapSel || mapTrace) return;
    var wait = mapLastMove + MAP_DRIFT_FROM - (window.performance ? performance.now() : Date.now());
    if (wait > 0) mapWake = setTimeout(mapRedraw, wait + 20);
  }
  function mapPulse() { mapPulseUntil = (window.performance ? performance.now() : Date.now()) + MAP_PULSE_FOR; }
  function mapAlpha(n, f) {
    var a = mapDim === 3 ? 0.3 + 0.7 * Math.min(1, Math.max(0, n.z) * 1.4) : 1;
    if (!mapInLevel(n)) a *= 0.1;
    else if (f && f.indexOf(n) === -1) a *= 0.16;
    return a;
  }
  function mapScenery(ctx) {
    var P = mapPal, D = mapData, rs = mapRs, mx = mapMx, my = mapMy, calm = mapReduced();
    var sky = ctx.createRadialGradient(mx, my, rs * 0.5, mx, my, Math.max(mapCw, mapCh));
    sky.addColorStop(0, P.light ? P.surface : P.surface); sky.addColorStop(1, P.light ? P.surface3 : P.bg);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, mapCw, mapCh);
    if (!P.light) { // stars, with a slow parallax as the globe turns
      ctx.fillStyle = P.text;
      D.stars.forEach(function (s) {
        var x = ((s.x * mapCw + mapCam.yaw * 30 * s.r) % mapCw + mapCw) % mapCw, y = ((s.y * mapCh + mapCam.pitch * 30 * s.r) % mapCh + mapCh) % mapCh;
        ctx.globalAlpha = s.a * (calm ? 1 : 0.75 + 0.25 * Math.sin(mapNow * 0.001 + s.x * 40));
        ctx.fillRect(x, y, s.r, s.r);
      });
    }
    ctx.globalAlpha = 1;
    var H = mapHalo(mapKnownShare()), halo = ctx.createRadialGradient(mx, my, rs * 0.92, mx, my, rs * 1.32);
    halo.addColorStop(0, mapRgba(H.inner, H.a)); halo.addColorStop(0.35, mapRgba(H.outer, 0.07 + 0.05 * H.t)); halo.addColorStop(1, mapRgba(H.outer, 0));
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(mx, my, rs * 1.32, 0, 7); ctx.fill();
    // the body, lit from the upper left
    var body = ctx.createRadialGradient(mx - rs * 0.35, my - rs * 0.4, rs * 0.1, mx, my, rs);
    body.addColorStop(0, P.light ? P.surface : P.surface3); body.addColorStop(0.7, P.light ? P.surface2 : P.surface2); body.addColorStop(1, P.light ? P.surface3 : P.surface);
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(mx, my, rs, 0, 7); ctx.fill();
    ctx.strokeStyle = mapRgba(H.inner, 0.35); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(mx, my, rs, 0, 7); ctx.stroke();
    // the dot shell, fainter towards the rim
    var o = {};
    ctx.fillStyle = P.muted;
    D.dots.forEach(function (d) {
      mapProject3(d.p, o);
      if (o.z < MAP_HZ) return;
      ctx.globalAlpha = (0.07 + 0.22 * o.z) * (calm ? 1 : 0.8 + 0.2 * Math.sin(mapNow * 0.0016 + d.ph));
      var r = 0.7 * o.k * mapZoomK();
      ctx.fillRect(o.sx - r / 2, o.sy - r / 2, r, r);
    });
    ctx.globalAlpha = 1;
  }
  function mapStroke(ctx, pts, color, width, alpha) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha;
    ctx.beginPath();
    var on = false;
    pts.forEach(function (q) {
      if (q.off) { on = false; return; }
      if (on) ctx.lineTo(q.sx, q.sy); else { ctx.moveTo(q.sx, q.sy); on = true; }
    });
    ctx.stroke();
  }
  function mapGlow(ctx, img, x, y, size, alpha) {
    ctx.globalAlpha = Math.min(1, mapPal.light ? alpha * 0.55 : alpha);
    if (!mapPal.light) ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }
  function mapPulseDot(ctx, pts, t, img, size) {
    var i = t * (pts.length - 1), k = Math.floor(i), q = pts[k], q2 = pts[Math.min(k + 1, pts.length - 1)];
    if (q.off || q2.off) return;
    mapGlow(ctx, img, q.sx + (q2.sx - q.sx) * (i - k), q.sy + (q2.sy - q.sy) * (i - k), size, 1);
  }
  var MAP_SEAL_FONT = 'KaiTi, STKaiti, "Kaiti SC", "PingFang SC", "Microsoft YaHei", serif';
  var MAP_ZH_FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
  var MAP_UI_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  function mapDraw() {
    var cv = els.mapCanvas, ctx = cv.getContext && cv.getContext('2d');
    if (!ctx || !mapCw || !mapCh) return;
    var P = mapPal, D = mapData, globe = mapDim === 3, pulsing = !mapReduced() && mapNow < mapPulseUntil;
    ctx.setTransform(mapDpr, 0, 0, mapDpr, 0, 0);
    mapMarks = marksOf(mapSkill).status;
    mapProject();
    if (globe) mapScenery(ctx); else { ctx.fillStyle = P.bg; ctx.fillRect(0, 0, mapCw, mapCh); }
    var f = mapFocus(), lensTopic = mapTrace.indexOf('t:') === 0 ? mapTrace.slice(2) : '';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // links: straight on the flat map, rising arcs on the globe
    var hot = [];
    D.edges.forEach(function (e) {
      var a = e.a, b = e.b, lit = f && f.indexOf(a) !== -1 && f.indexOf(b) !== -1;
      if (!globe) {
        var al = Math.min(mapAlpha(a, f), mapAlpha(b, f)) * (lit ? 0.95 : 0.55);
        if (f && !lit) al = Math.min(al, 0.08);
        ctx.globalAlpha = al; ctx.strokeStyle = lit ? P.pinyin : P.line; ctx.lineWidth = lit ? 1.6 : 1;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        return;
      }
      if (a.off && b.off && !lit) return;
      e.arc.forEach(function (q) { mapProject3(q.p, q); });
      if (!mapInLevel(a) || !mapInLevel(b)) { mapStroke(ctx, e.arc, P.line, 1, 0.05); return; }
      if (lit) { hot.push(e); return; }
      mapStroke(ctx, e.arc, P.line, 1, f ? 0.07 : 0.22 + 0.4 * Math.max(0, Math.min(1, (a.z + b.z) / 2)));
    });
    hot.forEach(function (e) { mapStroke(ctx, e.arc, P.pinyin, 1.8, 0.9); });
    if (pulsing) hot.forEach(function (e) { mapPulseDot(ctx, e.arc, (mapNow / 1600 + e.ph) % 1, P.glow.pinyin, 16); });
    // a ladder step is a path through its words, in order
    if (mapTrace.indexOf('l:') === 0 && !mapSel) {
      var ws = mapTraceWords();
      ctx.setLineDash([6, 5]);
      if (!globe) {
        ctx.globalAlpha = 0.85; ctx.strokeStyle = P.focus; ctx.lineWidth = 2;
        ctx.beginPath(); ws.forEach(function (w, k) { if (k) ctx.lineTo(w.sx, w.sy); else ctx.moveTo(w.sx, w.sy); }); ctx.stroke();
      } else {
        for (var k = 1; k < ws.length; k++) {
          var pts = mapArc(ws[k - 1].p3, ws[k].p3, 16);
          pts.forEach(function (q) { mapProject3(q.p, q); });
          mapStroke(ctx, pts, P.focus, 1.8, 0.9);
          if (pulsing) mapPulseDot(ctx, pts, (mapNow / 2200 + k * 0.13) % 1, P.glow.focus, 18);
        }
      }
      ctx.setLineDash([]);
    }
    // nodes, far to near
    var order = D.nodes.filter(function (n) { return !n.off && n.sx > -40 && n.sy > -40 && n.sx < mapCw + 40 && n.sy < mapCh + 40; });
    if (globe) order.sort(function (a, b) { return a.z - b.z; });
    else order.sort(function (a, b) { return (a.hub ? 1 : 0) - (b.hub ? 1 : 0); });
    var labels = [];
    order.forEach(function (n) {
      var a = mapAlpha(n, f), r, st;
      if (n.hub) {
        var h = n.hub;
        r = mapHubR(h);
        if (globe && a > 0.3) mapGlow(ctx, P.glow.seal, n.sx, n.sy, r * 4.4, a * 0.55);
        ctx.globalAlpha = a;
        if (mapComplete(h)) { ctx.beginPath(); ctx.arc(n.sx, n.sy, r + 3, 0, 7); ctx.strokeStyle = P.known; ctx.lineWidth = 2.5; ctx.stroke(); }
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, 7); ctx.fillStyle = P.seal; ctx.fill();
        if (r >= 7) {
          ctx.fillStyle = P.onSeal; ctx.font = Math.round(r * 1.15) + 'px ' + MAP_SEAL_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(h.ch, n.sx, n.sy + r * 0.04);
        }
        if (n.kind === 'w') { // a seal that is also a word carries the word's own mark
          st = mapStatus(n);
          if (st !== 'unmarked') {
            ctx.beginPath(); ctx.arc(n.sx + r * 0.72, n.sy + r * 0.72, Math.max(2.5, r * 0.28), 0, 7);
            ctx.fillStyle = st === 'known' ? P.known : P.learn; ctx.fill(); ctx.strokeStyle = P.bg; ctx.lineWidth = 1.5; ctx.stroke();
          }
        }
      } else {
        r = mapWordR(n); st = mapStatus(n);
        // on the globe, what you know glows like city lights at night
        if (globe && st !== 'unmarked' && a > 0.25) mapGlow(ctx, st === 'known' ? P.glow.known : P.glow.learn, n.sx, n.sy, r * (st === 'known' ? 6.5 : 4.5), a * (st === 'known' ? 1.2 : 0.75));
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, 7);
        if (st === 'unmarked') { ctx.fillStyle = P.surface3; ctx.fill(); ctx.strokeStyle = P.muted; ctx.lineWidth = 1; ctx.stroke(); }
        else { ctx.fillStyle = st === 'known' ? P.known : P.learn; ctx.fill(); }
      }
      n.r = r;
      if (n === mapSel || n === mapHover) {
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(n.sx, n.sy, r + 5, 0, 7);
        ctx.strokeStyle = n === mapSel ? P.text : P.muted; ctx.lineWidth = 2; ctx.stroke();
        if (n === mapSel && globe && pulsing) {
          var q = (mapNow / 1400) % 1;
          ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(n.sx, n.sy, r + 5 + q * 22, 0, 7); ctx.strokeStyle = P.pinyin; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      if (n.kind === 'w' && a > 0.3) {
        var pri = n === mapSel ? 3 : f && f.indexOf(n) !== -1 ? 2 : 0;
        var near = globe ? mapCam.s >= 1.9 && n.z > 0.6 : mapCam.s >= 2.6;
        if (pri || near || n === mapHover) labels.push([pri + (n.hub ? 0.5 : 0) + Math.max(0, n.z), n, a]);
      }
    });
    // topic names
    if (globe || mapCam.s < 2.4) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      D.topics.forEach(function (t) {
        if (t.off || (globe && t.z < 0.3)) return;
        var a = globe ? Math.min(0.85, (t.z - 0.3) * 1.6) : Math.max(0, Math.min(0.75, (2.4 - mapCam.s) / 1.2)), mine = t.t.id === lensTopic;
        if (f) a *= mine ? 1.4 : 0.35;
        var text = t.t.zh + ' ' + mapTopicName(t.t).split(/,| &| és/)[0];
        ctx.globalAlpha = Math.min(1, a);
        ctx.font = '600 ' + Math.round(globe ? 11 + 4 * t.k * mapZoomK() : 15) + 'px ' + MAP_UI_FONT;
        ctx.lineWidth = 4; ctx.strokeStyle = P.bg; ctx.strokeText(text, t.sx, t.sy);
        ctx.fillStyle = mine || globe ? P.pinyin : P.muted; ctx.fillText(text, t.sx, t.sy);
      });
    }
    // word labels, the most important first, never on top of each other
    labels.sort(function (x, y) { return y[0] - x[0]; });
    var boxes = [];
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    labels.slice(0, 220).forEach(function (l) {
      var p = l[0], n = l[1], size = p >= 3 ? 18 : 15;
      ctx.font = (p >= 2 ? '600 ' : '') + size + 'px ' + MAP_ZH_FONT;
      var w = ctx.measureText(n.zh).width, x = n.sx + n.r + 5, y = n.sy, b = [x - 2, y - size * 0.65, x + w + 2, y + size * 0.65];
      if (boxes.some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; })) return;
      boxes.push(b);
      ctx.globalAlpha = Math.max(l[2], p ? 0.95 : 0);
      ctx.lineWidth = 4; ctx.strokeStyle = P.bg; ctx.strokeText(n.zh, x, y);
      ctx.fillStyle = p >= 2 ? P.text : P.muted; ctx.fillText(n.zh, x, y);
    });
    ctx.globalAlpha = 1;
  }

  /* ---------- size ---------- */
  function mapMeasure() {
    mapCw = els.mapStage.clientWidth; mapCh = els.mapStage.clientHeight; // not getBoundingClientRect: the sheet's opening animation scales it
    mapDpr = Math.min(2, window.devicePixelRatio || 1);
    els.mapCanvas.width = Math.round(mapCw * mapDpr);
    els.mapCanvas.height = Math.round(mapCh * mapDpr);
    els.mapStage.classList.toggle('map-side', mapCw >= 700);
    mapPanelSize();
    mapRedraw();
  }
  function mapPanelSize() { mapPw = els.mapPanel.hidden ? 0 : els.mapPanel.offsetWidth; mapPh = els.mapPanel.hidden ? 0 : els.mapPanel.offsetHeight; }

  /* ---------- camera ---------- */
  function mapHome() { mapGoal.s = 1; mapGoal.cx = 0; mapGoal.cy = 0; mapRedraw(); }
  // On the globe the node turns to face you, the shorter way round; on the flat map it moves to the middle.
  function mapCentre(n, minS) {
    if (mapDim === 2) { mapGoal.cx = n.p2[0]; mapGoal.cy = n.p2[1]; }
    else {
      var x = n.p3[0], y = n.p3[1], z = n.p3[2], Y = Math.atan2(x, z), tw = Math.PI * 2;
      mapGoal.yaw = Y + tw * Math.round((mapCam.yaw - Y) / tw);
      mapGoal.pitch = Math.atan2(y, Math.sqrt(x * x + z * z));
      mapSpin = mapTilt = 0;
    }
    if (minS) mapGoal.s = Math.max(mapGoal.s, minS);
    mapRedraw();
  }
  function mapZoom(k, px, py) {
    var ns = Math.min(mapDim === 3 ? 5 : 14, Math.max(0.6, mapGoal.s * k));
    if (mapDim === 2 && px != null) {
      var base = mapBase(), mid = mapMid();
      var wx = mapGoal.cx + (px - mid[0]) / (base * mapGoal.s), wy = mapGoal.cy + (py - mid[1]) / (base * mapGoal.s);
      mapGoal.cx = wx - (px - mid[0]) / (base * ns); mapGoal.cy = wy - (py - mid[1]) / (base * ns);
      mapCam.cx = mapGoal.cx; mapCam.cy = mapGoal.cy;
    }
    mapGoal.s = ns; mapCam.s = ns;
    mapRedraw();
  }
  function mapTouched() { mapLastMove = window.performance ? performance.now() : Date.now(); }
  function setMapDim(d) {
    mapDim = d === 3 ? 3 : 2;
    Array.prototype.forEach.call(els.mapDim.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-dim')) === mapDim)); });
    mapCam.s = mapGoal.s = 1; mapCam.cx = mapGoal.cx = 0; mapCam.cy = mapGoal.cy = 0; mapSpin = mapTilt = 0;
    if (mapSel) mapCentre(mapSel, mapDim === 2 ? 2.2 : 1.15);
    else if (mapTrace) mapFaceTrace();
    els.mapHint.textContent = mapDim === 3 ? 'Drag or flick to turn · scroll to zoom · tap a seal' : 'Drag to move · pinch or scroll to zoom · tap a seal';
    mapRedraw();
  }
  function fitMapDim() {
    var wide = !!(mapWide && mapWide.matches);
    els.mapDim.hidden = !wide;
    setMapDim(wide ? (mapDimPick || 3) : 2);
  }
  function mapFaceTrace() {
    var ws = mapTraceWords();
    if (!ws || !ws.length || mapDim !== 3) return;
    var c = [0, 1, 2].map(function (d) { return ws.reduce(function (s, w) { return s + w.p3[d]; }, 0); });
    if (Math.sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]) > 0.01) mapCentre({ p3: c });
  }

  /* ---------- picking ---------- */
  function mapPick(x, y) {
    var best = null, bd = Infinity;
    mapData.nodes.forEach(function (n) {
      if (n.off || n.r == null) return;
      var d = Math.sqrt((n.sx - x) * (n.sx - x) + (n.sy - y) * (n.sy - y)) - n.r;
      if (d < (mapDim === 3 ? 10 : 12) && (d < bd - 2 || (Math.abs(d - bd) <= 2 && (n.z || 1) > ((best && best.z) || 1)))) { bd = d; best = n; }
    });
    return best;
  }
  // Picks a word or a seal (null clears). centre: also bring it to the middle and zoom in; the globe always turns to it.
  function mapSelect(n, centre) {
    mapSel = n || null;
    mapList = false;
    mapTouched();
    if (n) mapPulse();
    if (n && (centre || mapDim === 3)) mapCentre(n, centre ? (mapDim === 2 ? 2.2 : 1.15) : 0);
    renderMapPanel();
    mapRedraw();
  }
  function setMapTrace(v) {
    mapTrace = v || '';
    els.mapTrace.value = mapTrace;
    mapSel = null; mapList = false;
    mapTouched();
    if (mapTrace) mapPulse();
    renderMapPanel();
    mapHome();
    mapFaceTrace();
  }

  /* ---------- the panel: the same as the picture, in words ---------- */
  function mapChip(w) {
    var b = el('button', 'map-chip' + (w === mapSel ? ' cur' : ''));
    b.type = 'button';
    b.setAttribute('data-w', w.zh);
    var st = mapStatus(w), dot = el('span', 'map-dot ' + st);
    dot.setAttribute('aria-hidden', 'true');
    b.appendChild(dot);
    var zh = el('span', 'map-chip-zh', w.zh);
    zh.setAttribute('lang', 'zh-CN');
    b.appendChild(zh);
    var py = el('small', null, w.c.py);
    py.setAttribute('lang', 'zh-Latn-pinyin');
    b.appendChild(py);
    b.setAttribute('aria-label', w.zh + ', ' + w.c.py + ', ' + STATUS_NAMES[st]);
    return b;
  }
  function mapChips(ws) { var box = el('div', 'map-chips'); ws.forEach(function (w) { box.appendChild(mapChip(w)); }); return box; }
  function mapSealBtn(h, big) {
    var b = el(big ? 'span' : 'button', 'map-seal' + (big ? ' big' : '') + (h && mapComplete(h) ? ' done' : '') + (h ? '' : ' lone'));
    if (!big && h) { b.type = 'button'; b.setAttribute('data-hub', h.ch); b.setAttribute('aria-label', 'The character ' + h.ch + ': all its words'); }
    return b;
  }
  function mapHintLine(ch) {
    var h = EXTRA.hints[ch];
    if (!h) return null;
    var p = el('p', 'map-hint-line');
    var text = mapLangHu() && h.hu ? h.hu : h.en || '';
    if (h.parts && text.indexOf(h.parts) === -1) p.appendChild(el('i', null, h.parts + '. ')); // most explanations already name the parts
    p.appendChild(document.createTextNode(text));
    return p;
  }
  function mapProgress(ws, both) {
    var box = el('div', 'map-prog-wrap'), n = ws.length || 1, read = both && marksOf('read').status, listen = both && marksOf('listen').status;
    var kn = ws.filter(function (w) { return both ? read[w.zh] === 'known' && listen[w.zh] === 'known' : mapMarks[w.zh] === 'known'; }).length;
    var le = both ? 0 : ws.filter(function (w) { return mapMarks[w.zh] === 'learning'; }).length;
    var bar = el('div', 'map-prog');
    bar.setAttribute('aria-hidden', 'true');
    var a = el('i', 'k'), b = el('i', 'l');
    a.style.width = (kn / n * 100) + '%'; b.style.width = (le / n * 100) + '%';
    bar.appendChild(a); bar.appendChild(b);
    box.appendChild(bar);
    box.appendChild(el('p', 'map-meta', kn + ' of ' + ws.length + ' known in ' + (both ? 'reading and listening' : SKILLS[mapSkill].toLowerCase()) + (le ? ' · ' + le + ' learning' : '')));
    return box;
  }
  // Study: the words not known yet in the map's skill, as a deck; when all are known, all of them again.
  function mapStudyRow(ws) {
    var want = ws.filter(function (w) { return mapMarks[w.zh] !== 'known'; }), row = el('div', 'map-acts');
    mapStudy = (want.length ? want : ws).map(function (w) { return w.zh; });
    var b = el('button', 'btn primary map-study');
    b.type = 'button';
    b.setAttribute('data-study', '1');
    b.appendChild(zhLabel(want.length ? 'Study' : 'Review', false));
    b.appendChild(el('span', 'map-study-n', want.length ? want.length + ' not known yet' : 'all ' + ws.length));
    row.appendChild(b);
    row.appendChild(el('span', 'map-meta', 'in ' + SKILLS[mapSkill].toLowerCase()));
    return row;
  }
  function mapWordPanel(p, w) {
    var head = el('div', 'map-word');
    var zh = el('div', 'map-zh', w.zh);
    zh.setAttribute('lang', 'zh-CN');
    head.appendChild(zh);
    var py = el('p', 'map-py');
    py.setAttribute('lang', 'zh-Latn-pinyin');
    renderPinyin(py, w.c.py);
    head.appendChild(py);
    p.appendChild(head);
    meaningLines(p, w.c, 'ex-line map-mean', false);
    var meta = el('p', 'map-meta', lvName(w.c.lv) + (topicById(w.c.tp) ? ' · ' + mapTopicName(topicById(w.c.tp)) : '') + ' ');
    meta.appendChild(skillMarks(w.c));
    p.appendChild(meta);
    var fam = [w];
    uniqueChars(w.zh).forEach(function (ch) {
      var h = mapData.hubOf[ch], sec = el('div', 'map-sec'), hd = el('h3', 'map-h');
      var seal = mapSealBtn(h, false);
      seal.textContent = ch;
      seal.setAttribute('lang', 'zh-CN');
      hd.appendChild(seal);
      if (h) {
        var others = h.words.filter(function (x) { return x !== w; });
        others.forEach(function (x) { if (fam.indexOf(x) === -1) fam.push(x); });
        hd.appendChild(el('span', null, 'also in ' + others.length + (others.length === 1 ? ' word' : ' words')));
        sec.appendChild(hd);
        var hl = mapHintLine(ch);
        if (hl) sec.appendChild(hl);
        sec.appendChild(mapChips(others));
      } else {
        hd.appendChild(el('span', null, 'only in this word'));
        sec.appendChild(hd);
        var hl2 = mapHintLine(ch);
        if (hl2) sec.appendChild(hl2);
      }
      p.appendChild(sec);
    });
    if (fam.length > 1) p.appendChild(mapStudyRow(fam));
  }
  function mapHubPanel(p, h) {
    var hd = el('div', 'map-h map-hub-head'), seal = mapSealBtn(h, true);
    seal.textContent = h.ch;
    seal.setAttribute('lang', 'zh-CN');
    hd.appendChild(seal);
    var txt = el('div', 'map-hub-txt');
    if (h.self) {
      var t = el('span', null, 'Also a word: ');
      var z = el('b', null, h.self.zh);
      z.setAttribute('lang', 'zh-CN');
      t.appendChild(z);
      t.appendChild(document.createTextNode(' ' + h.self.c.py + ', ' + baseMeaning(h.self.c)));
      txt.appendChild(t);
    } else txt.appendChild(el('span', null, 'A character in ' + h.words.length + ' words'));
    hd.appendChild(txt);
    p.appendChild(hd);
    var hl = mapHintLine(h.ch);
    if (hl) p.appendChild(hl);
    p.appendChild(mapProgress(h.words, false));
    p.appendChild(mapChips(h.words));
    if (mapComplete(h)) p.appendChild(el('p', 'map-meta map-done', 'Every word with ' + h.ch + ' is known: the seal has its green ring.'));
    p.appendChild(mapStudyRow(h.words));
  }
  function mapTracePanel(p) {
    var k = mapTrace.split(':')[0], v = mapTrace.split(':')[1], ws = mapTraceWords() || [], sub = '', zh = '', py = '', name = '', both = false;
    if (k === 't') { var t = topicById(v); if (t) { zh = t.zh; name = mapTopicName(t); sub = 'Topic'; } }
    else if (k === 'l') {
      var r = rungById(v);
      if (r) { zh = r.zh; py = r.py; name = rungName(r); sub = 'Ladder step ' + (EXTRA.ladder.indexOf(r) + 1) + ' of ' + EXTRA.ladder.length; both = true; }
    } else if (k === 's') {
      var ep = storyEpisode(Number(v));
      if (ep) { zh = ep.title.zh; py = ep.title.py; name = baseMeaning(ep.title); sub = 'Story, episode ' + ep.id; }
    } else { zh = '故事'; py = 'gùshi'; sub = 'The story so far'; name = storyAvailable() + ' of ' + storyEpisodes().length + ' episodes open, ' + ws.length + ' different words'; }
    p.appendChild(el('p', 'map-meta map-sub', sub));
    var z = el('div', 'map-zh small', zh);
    z.setAttribute('lang', 'zh-CN');
    p.appendChild(z);
    if (py) { var pp = el('p', 'map-py'); pp.setAttribute('lang', 'zh-Latn-pinyin'); renderPinyin(pp, py); p.appendChild(pp); }
    if (name) p.appendChild(el('p', 'map-name', name));
    if (!ws.length) return;
    p.appendChild(mapProgress(ws, both));
    if (k === 'l') p.appendChild(el('p', 'map-meta', 'The dashed line runs through its words in order. The step is reached when every one is known in reading and listening.'));
    p.appendChild(mapChips(ws));
    p.appendChild(mapStudyRow(ws));
  }
  function mapListPanel(p) {
    var D = mapData;
    p.appendChild(el('p', 'map-meta map-sub', D.hubs.length + ' characters shared by two or more words, the biggest families first. ' + D.hubs.filter(mapComplete).length + ' complete in ' + SKILLS[mapSkill].toLowerCase() + '.'));
    var box = el('div', 'map-seals');
    D.hubs.forEach(function (h) {
      var b = mapSealBtn(h, false);
      b.textContent = h.ch;
      b.setAttribute('lang', 'zh-CN');
      b.setAttribute('aria-label', h.ch + ': ' + h.words.length + ' words' + (mapComplete(h) ? ', all known' : ''));
      box.appendChild(b);
    });
    p.appendChild(box);
  }
  function renderMapPanel() {
    var p = els.mapPanel;
    p.textContent = '';
    mapStudy = [];
    if (!mapData || (!mapSel && !mapTrace && !mapList)) { p.hidden = true; mapPanelSize(); return; }
    mapMarks = marksOf(mapSkill).status;
    var x = el('button', 'close-btn map-x', '✕');
    x.type = 'button';
    x.setAttribute('data-close', '1');
    x.setAttribute('aria-label', 'Close this panel');
    p.appendChild(x);
    if (mapList) mapListPanel(p);
    else if (mapSel) { if (mapSel.kind === 'c') mapHubPanel(p, mapSel.hub); else mapWordPanel(p, mapSel); }
    else mapTracePanel(p);
    p.hidden = false;
    p.scrollTop = 0;
    mapPanelSize();
  }
  function mapPanelClick(e) {
    var b = e.target.closest ? e.target.closest('button') : null;
    if (!b || !els.mapPanel.contains(b)) return;
    if (b.getAttribute('data-close')) {
      if (mapSel || mapList) mapSelect(null); else setMapTrace('');
      try { els.mapCanvas.focus({ preventScroll: true }); } catch (er) { /* ignore */ }
    } else if (b.getAttribute('data-w')) mapSelect(mapData.wordOf[b.getAttribute('data-w')], true);
    else if (b.getAttribute('data-hub')) mapSelect(mapData.hubOf[b.getAttribute('data-hub')].node, true);
    else if (b.getAttribute('data-study')) studyMapWords(mapStudy);
  }
  function showMapList() {
    mapSel = null; mapList = true;
    renderMapPanel();
    mapRedraw();
    var first = els.mapPanel.querySelector('[data-hub]');
    if (first && !testing) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  // Opens the words as a deck in the map's skill, like a ladder step: picking a study mode goes back to the full deck.
  function studyMapWords(list) {
    var skill = MAP_PRACTICE[mapSkill] ? mapSkill : 'read', idx = {}, deckIdx = [];
    wordCards.forEach(function (c, i) { idx[c.zh] = i; });
    (list || []).forEach(function (zh) { if (idx[zh] != null && deckIdx.indexOf(idx[zh]) === -1) deckIdx.push(idx[zh]); });
    if (!deckIdx.length) return false;
    OVERLAYS.forEach(function (o) { closeOverlay(els[o]); });
    stopSpeech();
    rememberDeck();
    useDeckType('words');
    if (skillOf(state.practice) !== skill) state.practice = MAP_PRACTICE[skill];
    useSkill(skill);
    state.mode = 'all';
    state.deck = deckIdx;
    state.pos = 0;
    state.shuffled = false;
    state.revealed = state.autoReveal && state.practice === 'zh';
    undoStack = [];
    syncPracticeSelect();
    render(true);
    save();
    toast('Practising ' + deckIdx.length + ' word' + (deckIdx.length === 1 ? '' : 's') + ' from the map in ' + SKILLS[skill].toLowerCase() + '. Choose a study mode to go back to the full deck.', 5000);
    return true;
  }

  /* ---------- the controls above the map ---------- */
  function renderMapStats() {
    var D = mapData, st = marksOf(mapSkill).status, kn = 0, le = 0, total = 0, box = els.mapStats;
    mapMarks = st;
    D.words.forEach(function (w) {
      if (mapLevel !== 'all' && String(w.c.lv) !== mapLevel) return;
      total++;
      if (st[w.zh] === 'known') kn++; else if (st[w.zh] === 'learning') le++;
    });
    var hubs = D.hubs.filter(function (h) { return mapLevel === 'all' || h.words.some(function (w) { return String(w.c.lv) === mapLevel; }); });
    box.textContent = '';
    [['known', kn, 'known'], ['learning', le, 'learning'], ['unmarked', total - kn - le, 'new']].forEach(function (x) {
      var s = el('span', 'map-stat'), d = el('span', 'map-dot ' + x[0]);
      d.setAttribute('aria-hidden', 'true');
      s.appendChild(d); s.appendChild(el('b', null, String(x[1]))); s.appendChild(document.createTextNode(' ' + x[2]));
      box.appendChild(s);
    });
    var c = el('span', 'map-stat'), cd = el('span', 'map-dot seal');
    cd.setAttribute('aria-hidden', 'true');
    c.appendChild(cd); c.appendChild(el('b', null, String(hubs.filter(mapComplete).length)));
    c.appendChild(document.createTextNode(' of ' + hubs.length + ' characters complete'));
    box.appendChild(c);
  }
  function renderMapControls() {
    var sk = els.mapSkill;
    sk.textContent = '';
    Object.keys(BASE_SKILLS).forEach(function (k) { var o = el('option', null, SKILL_ZH[k] + ' ' + BASE_SKILLS[k]); o.value = k; sk.appendChild(o); });
    sk.value = mapSkill;
    var lv = els.mapLevel;
    lv.textContent = '';
    var all = el('option', null, 'All levels');
    all.value = 'all';
    lv.appendChild(all);
    LEVELS.forEach(function (l) { var o = el('option', null, lvName(l)); o.value = String(l); lv.appendChild(o); });
    if (mapLevel !== 'all' && LEVELS.map(String).indexOf(mapLevel) === -1) mapLevel = 'all';
    lv.value = mapLevel;
    var tr = els.mapTrace;
    tr.textContent = '';
    var none = el('option', null, 'Trace: nothing');
    none.value = '';
    tr.appendChild(none);
    var group = function (label, items) {
      if (!items.length) return;
      var g = el('optgroup');
      g.label = label;
      items.forEach(function (it) { var o = el('option', null, it[1]); o.value = it[0]; if (it[2]) o.disabled = true; g.appendChild(o); });
      tr.appendChild(g);
    };
    group('Topics', mapData.topics.map(function (t) { return ['t:' + t.t.id, t.t.zh + ' ' + mapTopicName(t.t)]; }));
    group('Ladder steps', EXTRA.ladder.map(function (r, i) { return ['l:' + r.id, (i + 1) + '. ' + rungName(r)]; }));
    var open = storyAvailable();
    group('Story', storyEpisodes().length ? [['so', 'The story so far']].concat(storyEpisodes().map(function (e) {
      return ['s:' + e.id, e.id + '. ' + (e.id <= open ? baseMeaning(e.title) : 'Not open yet'), e.id > open];
    })) : []);
    tr.value = mapTrace;
  }
  function mapFind(q) {
    q = str(q);
    if (!q || !mapData) return [];
    var D = mapData, out = [];
    var push = function (n) { if (n && out.indexOf(n) === -1) out.push(n); };
    if (/[\u3400-\u9fff]/.test(q)) {
      if (D.hubOf[q]) push(D.hubOf[q].node);
      D.words.forEach(function (w) { if (w.zh === q) push(w); });
      D.words.forEach(function (w) { if (w.zh.indexOf(q) !== -1) push(w); });
    } else {
      var f = fold(q), fc = compact(f);
      if (!fc) return [];
      D.words.forEach(function (w) { if (compact(fold(w.c.py)) === fc) push(w); });
      D.words.forEach(function (w) { if (compact(fold(w.c.py)).indexOf(fc) === 0) push(w); });
      D.words.forEach(function (w) { if (w.c.search.indexOf(f) !== -1 || w.c.searchCompact.indexOf(fc) !== -1) push(w); });
    }
    return out.slice(0, 8);
  }
  function renderMapHits() {
    var ul = els.mapResults;
    ul.textContent = '';
    els.mapSearch.setAttribute('aria-expanded', String(!!mapHits.length));
    if (!mapHits.length) { ul.hidden = true; return; }
    mapHits.forEach(function (n, k) {
      var li = el('li'), b = el('button', 'map-hit' + (k === mapHitOn ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('data-k', String(k));
      var z = el('span', 'map-hit-zh', n.kind === 'c' ? n.hub.ch : n.zh);
      z.setAttribute('lang', 'zh-CN');
      b.appendChild(z);
      b.appendChild(el('small', null, n.kind === 'c' ? 'character in ' + n.hub.words.length + ' words' : n.c.py + ' · ' + baseMeaning(n.c)));
      li.appendChild(b);
      ul.appendChild(li);
    });
    ul.hidden = false;
  }
  function mapChoose(n) {
    mapHits = []; renderMapHits();
    if (mapTrace) { mapTrace = ''; els.mapTrace.value = ''; }
    mapSelect(n, true);
  }

  /* ---------- open and close ---------- */
  // Opens the map on a word (or a seal): the one asked for, else the word on the card, else the whole map.
  function openMap(zh) {
    var D = buildMapData();
    if (!D) return false;
    closeSuggest();
    mapPal = mapPalette();
    mapSkill = MAP_PRACTICE[skillNow()] ? skillNow() : 'read';
    mapTrace = ''; mapSel = null; mapHover = null; mapList = false; mapHits = [];
    els.mapSearch.value = '';
    renderMapHits();
    renderMapControls();
    openOverlay(els.mapView, els.btnCloseMap);
    fitMapDim();
    mapMeasure();
    if (!zh && state.deckType === 'words' && cards[state.deck[state.pos]]) zh = cards[state.deck[state.pos]].zh;
    var start = zh ? (D.hubOf[zh] && !D.wordOf[zh] ? D.hubOf[zh].node : D.wordOf[zh]) : null;
    if (mapDim === 3 && !mapReduced()) { mapCam.s = 0.55; mapCam.yaw = mapGoal.yaw - 2.2; mapCam.pitch = 0.6; }
    renderMapStats();
    mapSelect(start || null, !!start);
    if (!start) mapHome();
    return true;
  }
  function closeMap() {
    clearTimeout(mapWake);
    closeOverlay(els.mapView);
  }

  /* ---------- wiring ---------- */
  function wireMap() {
    els.btnMap.hidden = els.btnListMap.hidden = !mapAvailable();
    on('btnMap', 'click', function () { openMap(); });
    on('btnListMap', 'click', function () { closeOverlay(els.listView); openMap(); });
    on('btnCloseMap', 'click', closeMap);
    on('btnWordPopMap', 'click', function () { var zh = popWord && popWord.zh; closeWordPop(false); openMap(zh); });
    on('mapPanel', 'click', mapPanelClick);
    on('btnMapZoomIn', 'click', function () { mapTouched(); mapZoom(1.4); });
    on('btnMapZoomOut', 'click', function () { mapTouched(); mapZoom(1 / 1.4); });
    on('btnMapHome', 'click', function () { mapSelect(null); mapHome(); });
    on('btnMapList', 'click', showMapList);
    on('mapSkill', 'change', function () { mapSkill = els.mapSkill.value; renderMapStats(); renderMapPanel(); mapRedraw(); });
    on('mapLevel', 'change', function () { mapLevel = els.mapLevel.value; renderMapStats(); mapRedraw(); });
    on('mapTrace', 'change', function () { setMapTrace(els.mapTrace.value); });
    on('mapDim', 'click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (b) { mapDimPick = Number(b.getAttribute('data-dim')); setMapDim(mapDimPick); }
    });
    on('mapSearch', 'input', function () { mapHits = mapFind(els.mapSearch.value); mapHitOn = 0; renderMapHits(); });
    on('mapSearch', 'keydown', function (e) {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && mapHits.length) {
        mapHitOn = (mapHitOn + (e.key === 'ArrowDown' ? 1 : mapHits.length - 1)) % mapHits.length;
        renderMapHits(); e.preventDefault();
      } else if (e.key === 'Enter' && mapHits.length) { mapChoose(mapHits[mapHitOn]); e.preventDefault(); }
      else if ((e.key === 'Escape' || e.key === 'Esc') && mapHits.length) { mapHits = []; renderMapHits(); e.preventDefault(); }
    });
    on('mapResults', 'click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (b) mapChoose(mapHits[Number(b.getAttribute('data-k'))]);
    });
    els.mapView.addEventListener('pointerdown', function (e) {
      if (!e.target.closest || !e.target.closest('.map-search')) { if (mapHits.length) { mapHits = []; renderMapHits(); } }
    });
    // The canvas: a drag moves the flat map or turns the globe, two fingers or the wheel zoom, a tap picks.
    var cv = els.mapCanvas;
    on('mapCanvas', 'pointerdown', function (e) {
      if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } }
      mapPts[e.pointerId] = [e.offsetX, e.offsetY];
      mapTouched(); mapSpin = mapTilt = 0;
      var ids = Object.keys(mapPts);
      if (ids.length === 1) mapDrag = { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY, moved: false };
      else if (ids.length === 2) {
        var a = mapPts[ids[0]], b = mapPts[ids[1]];
        mapPinch = { d: Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])) || 1, s: mapGoal.s };
        mapDrag = null;
      }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!mapPts[e.pointerId]) {
        if (e.pointerType === 'mouse' && mapData) {
          var n = mapPick(e.offsetX, e.offsetY);
          if (n !== mapHover) { mapHover = n; cv.style.cursor = n ? 'pointer' : ''; mapRedraw(); }
        }
        return;
      }
      mapPts[e.pointerId] = [e.offsetX, e.offsetY];
      mapTouched();
      var ids = Object.keys(mapPts);
      if (mapPinch && ids.length === 2) {
        var a = mapPts[ids[0]], b = mapPts[ids[1]], d = Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
        mapZoom((mapPinch.s * d / mapPinch.d) / mapGoal.s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        return;
      }
      if (!mapDrag) return;
      var dx = e.offsetX - mapDrag.x, dy = e.offsetY - mapDrag.y;
      if (Math.abs(e.offsetX - mapDrag.x0) + Math.abs(e.offsetY - mapDrag.y0) > 6) { mapDrag.moved = true; cv.classList.add('drag'); }
      mapDrag.x = e.offsetX; mapDrag.y = e.offsetY;
      if (!mapDrag.moved) return;
      if (mapDim === 2) {
        var base = mapBase() * mapCam.s;
        mapGoal.cx -= dx / base; mapGoal.cy -= dy / base; mapCam.cx = mapGoal.cx; mapCam.cy = mapGoal.cy;
      } else {
        var k = 0.005 / Math.max(0.6, mapCam.s);
        mapGoal.yaw += dx * k; mapGoal.pitch = Math.max(-1.4, Math.min(1.4, mapGoal.pitch + dy * k));
        mapCam.yaw = mapGoal.yaw; mapCam.pitch = mapGoal.pitch;
        mapSpin = dx * k * 0.6; mapTilt = dy * k * 0.4;
      }
      mapRedraw();
    });
    var up = function (e) {
      if (!mapPts[e.pointerId]) return;
      delete mapPts[e.pointerId];
      cv.classList.remove('drag');
      if (mapPinch) { if (Object.keys(mapPts).length < 2) mapPinch = null; mapDrag = null; return; }
      if (mapDrag && !mapDrag.moved && e.type === 'pointerup') mapSelect(mapPick(e.offsetX, e.offsetY), false);
      if (mapReduced()) mapSpin = mapTilt = 0;
      mapDrag = null;
      mapTouched();
      mapRedraw();
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function () { if (mapHover) { mapHover = null; mapRedraw(); } });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); mapTouched(); mapZoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
    cv.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === '+' || k === '=') mapZoom(1.3);
      else if (k === '-') mapZoom(1 / 1.3);
      else if (k === '0') { mapSelect(null); mapHome(); }
      else if (/^Arrow/.test(k)) {
        var dx = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, dy = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
        if (mapDim === 2) { mapGoal.cx += dx * 0.25 / mapGoal.s; mapGoal.cy += dy * 0.25 / mapGoal.s; }
        else { mapGoal.yaw += dx * 0.2; mapGoal.pitch = Math.max(-1.4, Math.min(1.4, mapGoal.pitch + dy * 0.2)); }
        mapTouched(); mapRedraw();
      } else return;
      e.preventDefault();
    });
    // Esc first lets go of the pick or the list, then (from the overlay handler) closes the map.
    els.mapView.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && !e.defaultPrevented && els.wordPop.hidden && (mapSel || mapList)) {
        e.preventDefault();
        mapSelect(null);
        try { els.mapCanvas.focus({ preventScroll: true }); } catch (er) { /* ignore */ }
      }
    });
    if (window.ResizeObserver) { mapObserver = new ResizeObserver(function () { if (!els.mapView.hidden) mapMeasure(); }); mapObserver.observe(els.mapStage); }
    else window.addEventListener('resize', function () { if (!els.mapView.hidden) mapMeasure(); });
    if (mapWide && mapWide.addEventListener) mapWide.addEventListener('change', function () { if (!els.mapView.hidden) { fitMapDim(); mapMeasure(); } });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) mapRedraw(); });
  }
