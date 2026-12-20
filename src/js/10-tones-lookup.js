  /* ---------- tone colours ---------- */
  var TONE_OF = {};
  'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙ'.split('').forEach(function (ch, i) { TONE_OF[ch] = (i % 4) + 1; });
  var PY_V = 'aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
  var PY_SYL = new RegExp('(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?[' + PY_V + ']+(?:ng(?![' + PY_V + '])|n(?![' + PY_V + '])|r(?![' + PY_V + ']))?', 'gi');
  function toneOf(syl) {
    for (var i = 0; i < syl.length; i++) { var t = TONE_OF[syl.charAt(i)]; if (t) return t; }
    return 5;
  }
  function pinyinTokens(py) {
    var out = [], last = 0, m;
    PY_SYL.lastIndex = 0;
    while ((m = PY_SYL.exec(py))) {
      if (m.index > last) out.push({ text: py.slice(last, m.index) });
      out.push({ text: m[0], tone: toneOf(m[0]) });
      last = m.index + m[0].length;
    }
    if (last < py.length) out.push({ text: py.slice(last) });
    return out;
  }
  function isHan(ch) { return /[㐀-鿿]/.test(ch); }
  // With `contours`, each syllable also gets its pitch line (contourSvg) and the class `syl`.
  function renderPinyin(node, py, contours) {
    node.textContent = '';
    node.classList.toggle('contours', !!contours);
    if (!state.toneColors && !contours) { node.textContent = py; return; }
    var toks = pinyinTokens(py), si = 0;
    var shapes = contours ? contourShapes(toks.filter(function (t) { return t.tone; }).map(function (t) { return t.tone; })) : [];
    toks.forEach(function (t) {
      if (!t.tone) { node.appendChild(document.createTextNode(t.text)); return; }
      var s = el('span', (state.toneColors ? 't' + t.tone : '') + (contours ? ' syl' : ''), t.text);
      if (contours) s.appendChild(contourSvg(shapes[si++]));
      node.appendChild(s);
    });
  }
  /* ---------- tone contours ---------- */
  // A small pitch line over each syllable of the word card's pinyin, on Chao's five levels (1 low, 5 high), drawn as
  // the word is said rather than as it is written: a 3rd tone before another 3rd rises like a 2nd (t3s), a 3rd before
  // any other tone is the low "half third", 21 (t3h), only a last 3rd dips and rises (214), and a neutral tone is a
  // short mark at a height set by the tone said before it (n1-n5). traceContours() draws them one by one as the voice
  // starts the word (speakParts).
  var CONTOUR_Y = [0, 11, 8.5, 6, 3.5, 1];
  var CONTOUR_PATHS = { t1: 'M3 1H21', t2: 'M3 6L21 1', t3: 'M3 8.5Q9 14.5 21 3.5', t3h: 'M3 8.5L21 11', t4: 'M3 1L21 11' };
  var NEUTRAL_LEVEL = [3, 2, 3, 4, 1];
  var CONTOUR_STEP = 300;
  var contourWord = '', contourTimer = 0;
  function contourShapes(tones) {
    var said = 0;
    return tones.map(function (t, i) {
      if (t === 5) return 'n' + NEUTRAL_LEVEL[said];
      if (t !== 3) { said = t; return 't' + t; }
      var nx = tones[i + 1];
      said = nx === 3 ? 2 : 3;
      return nx === 3 ? 't3s' : nx ? 't3h' : 't3';
    });
  }
  function contourSvg(shape) {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    svg.setAttribute('class', 'contour');
    svg.setAttribute('viewBox', '0 0 24 12');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-shape', shape);
    p.setAttribute('d', shape.charAt(0) === 'n' ? 'M10 ' + CONTOUR_Y[+shape.charAt(1)] + 'H14' : CONTOUR_PATHS[shape === 't3s' ? 't2' : shape]);
    p.setAttribute('pathLength', '1');
    svg.appendChild(p);
    return svg;
  }
  // Draws the card's contours one syllable after another, at the pace of the voice's rate. Returns false when there
  // is nothing to trace or motion is reduced.
  function traceContours() {
    var node = els.cardPinyin, syls = node.querySelectorAll('.syl');
    if (!syls.length || reduceMotion) return false;
    var step = Math.round(CONTOUR_STEP / (state.rate || 1));
    Array.prototype.forEach.call(syls, function (s, i) {
      s.style.setProperty('--trace-at', i * step + 'ms');
      s.style.setProperty('--trace-d', step + 'ms');
    });
    node.classList.remove('tracing');
    void node.offsetWidth;
    node.classList.add('tracing');
    clearTimeout(contourTimer);
    contourTimer = setTimeout(function () { node.classList.remove('tracing'); }, syls.length * step + 900);
    return true;
  }
  // Colours each character with the tone of its syllable; 儿 used as erhua shares the previous syllable.
  // Each character sits in its own 米字格 cell and takes the tone colour of its syllable; 儿 as erhua shares the previous one.
  // `lv`, when given, is the level the text is studied at: words from a higher HSK level get their level number.
  function renderHanzi(node, zh, py, tappable, lv) {
    node.textContent = '';
    var tones = pinyinTokens(py).filter(function (t) { return t.tone; }).map(function (t) { return t.tone; });
    var chars = Array.from(zh), parts = [], ti = 0, prev = 0;
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (!isHan(ch)) { parts.push([ch, 0]); continue; }
      var erhua = ch === '儿' && i > 0 && isHan(chars[i - 1]) && chars[i - 1] !== '女' && chars[i + 1] !== '子';
      var t = erhua ? prev : tones[ti++];
      prev = t;
      parts.push([ch, t]);
    }
    var useTones = state.toneColors && ti === tones.length && !parts.some(function (p) { return isHan(p[0]) && !p[1]; });
    var put = function (into, p) {
      if (!isHan(p[0])) { into.appendChild(document.createTextNode(p[0])); return; }
      into.appendChild(el('span', 'cell' + (useTones ? ' t' + p[1] : ''), p[0]));
    };
    if (!tappable) { parts.forEach(function (p) { put(node, p); }); return; }
    var at = 0;
    segment(zh).forEach(function (sg) {
      var into = sg.word ? wordButton(sg.word) : node;
      for (var k = 0; k < sg.len; k++) put(into, parts[at + k]);
      at += sg.len;
      if (sg.word) { markLevel(into, sg.word, lv); node.appendChild(into); }
    });
  }
  // The four marks each vowel can take; PLAIN_VOWEL reverses it, so a tone can be moved or taken off.
  var TONE_MARK = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
  var PLAIN_VOWEL = {};
  Object.keys(TONE_MARK).forEach(function (v) { TONE_MARK[v].split('').forEach(function (m) { PLAIN_VOWEL[m] = v; }); });
  function stripTone(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) out += PLAIN_VOWEL[s.charAt(i)] || s.charAt(i);
    return out;
  }
  // Rewrites a syllable in another tone. The mark goes on a, e or o when there is one, on the u of iu and the i of ui,
  // and otherwise on the last vowel.
  function retone(syl, tone) {
    if (tone === 5) return stripTone(syl);
    var base = stripTone(syl), lower = base.toLowerCase(), at = -1, i;
    for (i = 0; i < lower.length && at === -1; i++) if ('aeo'.indexOf(lower.charAt(i)) !== -1) at = i;
    if (at === -1) {
      if (lower.indexOf('iu') !== -1) at = lower.indexOf('iu') + 1;
      else if (lower.indexOf('ui') !== -1) at = lower.indexOf('ui') + 1;
      else for (i = lower.length - 1; i >= 0; i--) if ('aeiouü'.indexOf(lower.charAt(i)) !== -1) { at = i; break; }
    }
    var ch = base.charAt(at), marks = TONE_MARK[ch] || TONE_MARK[ch.toLowerCase()];
    if (!marks) return base;
    var mark = marks.charAt(tone - 1);
    return base.slice(0, at) + (ch === ch.toUpperCase() ? mark.toUpperCase() : mark) + base.slice(at + 1);
  }
  // The syllable a tone quiz can ask about, or null. A neutral first syllable has no tone to hear, and speech turns the
  // first of a 3-3 pair into tone 2, so the written citation tone would not be what is said.
  function toneQuizTarget(c) {
    if (isSent() || c.sentence) return null;
    var syls = pinyinTokens(c.py).filter(function (t) { return t.tone; });
    if (!syls.length || syls[0].tone === 5) return null;
    if (syls.length > 1 && syls[0].tone === 3 && syls[1].tone === 3) return null;
    return syls[0];
  }
  // The tone-pair drill's question: a two-character word with two full tones, or null. A neutral syllable has no tone
  // to hear, and a 3-3 pair is said as 2-3, so neither is asked. `pair` is the two tones, `tone` the pair as a number (21).
  function tonePairTarget(c) {
    if (isSent() || c.sentence || charLen(c.zh) !== 2) return null;
    var syls = pinyinTokens(c.py).filter(function (t) { return t.tone; });
    if (syls.length !== 2 || syls[0].tone === 5 || syls[1].tone === 5 || (syls[0].tone === 3 && syls[1].tone === 3)) return null;
    return { text: c.py, tone: syls[0].tone * 10 + syls[1].tone, pair: [syls[0].tone, syls[1].tone] };
  }
  // The pinyin's syllables, rewritten in the given tones (one per toned syllable), as tokens for display.
  function retoneAll(py, tones) {
    var i = 0;
    return pinyinTokens(py).map(function (t) {
      if (!t.tone) return t;
      var n = tones[i++];
      return { text: retone(t.text, n), tone: n };
    });
  }

  /* ---------- word lookup in sentences ---------- */
  // The app's own word list is the dictionary: longest match first, so 学生 wins over 学. Characters that are not part
  // of any HSK 1–3 word stay plain text.
  var lexicon = null;
  function getLexicon() {
    if (lexicon) return lexicon;
    lexicon = { map: {}, max: 1 };
    wordCards.forEach(function (w) { lexicon.map[w.zh] = w; lexicon.max = Math.max(lexicon.max, charLen(w.zh)); });
    return lexicon;
  }
  // Splits a sentence into runs of { text, word, len }; word is the card for a known word, null for anything else.
  // `lex` is the dictionary to use: the word list, or the story's (storyLexicon(), which adds its names).
  function segment(zh, lex) {
    lex = lex || getLexicon();
    var chars = Array.from(zh), out = [], i = 0;
    while (i < chars.length) {
      var hit = null, len = 0;
      if (isHan(chars[i])) {
        for (var L = Math.min(lex.max, chars.length - i); L > 0 && !hit; L--) {
          var cand = chars.slice(i, i + L).join('');
          if (lex.map[cand]) { hit = lex.map[cand]; len = L; }
        }
      }
      if (hit) { out.push({ text: hit.zh, word: hit, len: len }); i += len; continue; }
      var last = out[out.length - 1];
      if (last && !last.word) { last.text += chars[i]; last.len++; } else out.push({ text: chars[i], word: null, len: 1 });
      i++;
    }
    return out;
  }
  function wordButton(w) {
    var b = el('button', 'w');
    b.type = 'button';
    b.setAttribute('data-w', w.zh);
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-expanded', 'false');
    return b;
  }
  // A word above the level the sentence is studied at gets a small level number, so a new word is no surprise.
  function markLevel(b, w, lv) {
    if (!lv || w.lv <= lv) return;
    var tag = el('sup', 'w-lv', String(w.lv));
    tag.setAttribute('aria-hidden', 'true');
    b.appendChild(tag);
    b.title = lvName(w.lv) + ' word';
    b.setAttribute('aria-label', w.zh + ', ' + lvName(w.lv) + ' word');
  }
  // An example sentence with tappable words. The card's own word is highlighted rather than tappable.
  function renderSentence(node, zh, headword, lv) {
    node.textContent = '';
    segment(zh).forEach(function (sg) {
      if (!sg.word) { node.appendChild(document.createTextNode(sg.text)); return; }
      if (sg.word.zh === headword) { node.appendChild(el('b', 'w-head', sg.text)); return; }
      var b = wordButton(sg.word);
      b.textContent = sg.text;
      markLevel(b, sg.word, lv);
      node.appendChild(b);
    });
  }
  var popAnchor = null, popWord = null;
  function openWordPop(anchor) {
    // A word of the word list, or one of the story's own (a name): those have no level, note or card.
    var w = getLexicon().map[anchor.getAttribute('data-w')] || storyWord(anchor.getAttribute('data-w'));
    if (!w) return;
    closeWordPop(false);
    popAnchor = anchor;
    popWord = w;
    renderHanzi(els.wordPopZh, w.zh, w.py);
    renderPinyin(els.wordPopPy, w.py);
    els.wordPopLv.textContent = w.kind ? (w.kind === 'names' ? 'Name' : 'Story word') : lvName(w.lv);
    els.wordPopEn.textContent = w.en;
    els.wordPopHu.textContent = w.hu;
    setSpeaker(els.wordPopEn, 'en', w.en);
    setSpeaker(els.wordPopHu, 'hu', w.hu);
    var on = langsOn();
    els.wordPopEn.parentNode.hidden = on.indexOf('en') === -1;
    els.wordPopHu.parentNode.hidden = on.indexOf('hu') === -1;
    els.wordPopMore.textContent = '';
    meaningLines(els.wordPopMore, { en: '', hu: '', tr: w.tr }, 'ex-line');
    Array.prototype.forEach.call(els.wordPopMore.querySelectorAll('[lang="en"], [lang="hu"]'), function (n) { n.parentNode.removeChild(n); });
    // Your own note for the word, when there is one; the button adds or changes it.
    els.wordPopNote.textContent = noteOf(w.zh) ? '✎ ' + noteOf(w.zh) : '';
    els.wordPopNote.hidden = !noteOf(w.zh);
    els.btnWordPopNote.hidden = !wordByZh(w.zh);
    // From the story a word can go straight to its card.
    els.btnWordPopStudy.hidden = !wordByZh(w.zh) || !els.storyView.contains(anchor);
    els.btnWordPopMap.hidden = !wordByZh(w.zh) || !mapAvailable() || !els.mapView.hidden;
    els.wordPop.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    placeWordPop(anchor);
    if (!testing && focusedByKeyboard(anchor)) { try { els.btnWordPopClose.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function closeWordPop(refocus) {
    if (els.wordPop.hidden) return;
    els.wordPop.hidden = true;
    var a = popAnchor;
    popAnchor = popWord = null;
    if (!a) return;
    a.setAttribute('aria-expanded', 'false');
    if (refocus && !testing && document.contains(a)) { try { a.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  // Below the word when it fits, above it otherwise, always inside the viewport.
  function placeWordPop(anchor) {
    var pop = els.wordPop, m = 12, r = anchor.getBoundingClientRect();
    pop.style.left = '0px';
    pop.style.top = '0px';
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
    var top = r.bottom + 8;
    if (top + h > vh - m && r.top - 8 - h >= m) top = r.top - 8 - h;
    pop.style.left = Math.max(m, Math.min(vw - w - m, r.left + r.width / 2 - w / 2)) + 'px';
    pop.style.top = Math.max(m, Math.min(vh - h - m, top)) + 'px';
  }
  function bindWordLookup() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button.w') : null;
      if (!b) return;
      if (b === popAnchor) closeWordPop(false); else openWordPop(b);
    });
    // A tap outside closes the word. On the card it only closes it, so the card does not also flip.
    document.addEventListener('click', function (e) {
      if (els.wordPop.hidden || els.wordPop.contains(e.target)) return;
      if (e.target.closest && e.target.closest('button.w')) return;
      closeWordPop(false);
      if (els.card.contains(e.target) || (e.target.closest && e.target.closest('.sy-line'))) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('resize', function () { closeWordPop(false); });
    window.addEventListener('scroll', function () { closeWordPop(false); }, true);
    on('btnWordPopClose', 'click', function () { closeWordPop(true); });
    on('btnWordPopSpeak', 'click', function () { if (popWord) speakParts([popWord.zh], els.btnWordPopSpeak); });
    on('btnWordPopStudy', 'click', function () { var w = popWord; closeWordPop(false); if (w) studyWord(w.zh); });
  }

  /* ---------- typed answers ---------- */
  // Does the typed pinyin match the card? The optional box of Meaning → Chinese: a miss only says so and lets you try
  // again. The rules (tone numbers or marks, ü, neutral tones, 一 and 不) are typedGrade()'s, in 12d-typed.js.
  function typedMatches(input, c) { return typedGrade(input, c).kind === 'right'; }
  function checkTyped(form) {
    var i = currentIndex(), input = form.querySelector('input'), res = els.cardPrompt.querySelector('.type-result');
    if (i === null || !input || !input.value.trim() || input.disabled) return;
    var c = cards[i], ok = typedMatches(input.value, c);
    res.textContent = '';
    res.className = 'type-result ' + (ok ? 'right' : 'wrong');
    res.appendChild(document.createTextNode(ok ? '✓ Right: ' : 'Not quite. It is '));
    var zh = el('b', null, c.zh);
    zh.setAttribute('lang', 'zh-CN');
    res.appendChild(zh);
    res.appendChild(document.createTextNode(' ' + c.py + (ok ? '' : '. Try again, or mark it yourself.')));
    buzz(ok ? 12 : [30, 60, 30]);
    if (!ok) { input.select(); return; }
    input.disabled = true;
    if (testing) { act('known'); return; }
    var pos = state.pos;
    setTimeout(function () { if (state.pos === pos && !busy) act('known'); }, 800);
  }

