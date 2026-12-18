  /* ---------- self-check: the character map ---------- */
  // Runs inside functionalTest (testing = true, so the canvas draws at once and never animates), after storyTests.
  // mapTests puts the deck, the skill, the marks it touched and the map's own data back after every entry.
  var MAP_TESTS = [];
  function mapTests(add) {
    stashSkill();
    var keep = { practice: state.practice, deckType: state.deckType, deck: state.deck.slice(), pos: state.pos, mode: state.mode,
      revealed: state.revealed, shuffled: state.shuffled, mem: JSON.stringify(state.deckMemory), data: EXTRA.charmap, marks: JSON.stringify(state.marks) };
    var back = function () {
      OVERLAYS.forEach(function (id) { closeOverlay(els[id]); });
      closeWordPop(false);
      EXTRA.charmap = keep.data;
      mapData = null; mapSel = null; mapTrace = ''; mapList = false; mapLevel = 'all';
      useDeckType(keep.deckType);
      state.practice = keep.practice;
      useSkill(skillOf(state.practice));
      state.marks = JSON.parse(keep.marks);
      loadSkill();
      state.deckMemory = JSON.parse(keep.mem);
      state.mode = keep.mode;
      state.deck = keep.deck.slice(); state.pos = keep.pos; state.revealed = keep.revealed; state.shuffled = keep.shuffled;
      undoStack = [];
      syncPracticeSelect();
    };
    if (!mapAvailable()) {
      add('Character map: hidden without map data', els.btnMap.hidden && els.btnListMap.hidden && !openMap() && els.mapView.hidden,
        'no map positions in this build: the buttons stay hidden and nothing opens');
      return;
    }
    MAP_TESTS.forEach(function (t) {
      try { t.run(add); } catch (e) { add(t.title, false, 'The test stopped with an error: ' + e.message); }
      back();
    });
    render(false);
  }
  // A seal whose words are all in the deck: 电 (电脑, 电视…) when the build has it, else the biggest family.
  function mapTestHub() { var D = buildMapData(); return D.hubOf['电'] || D.hubs[0]; }
  function mapTestMarks(skill) { stashSkill(); return (state.marks[skill] = state.marks[skill] || emptyMarks()).status; }

  MAP_TESTS.push({ title: 'Character map: seals are the characters two or more words share', run: function (add) {
    var D = buildMapData(), bad = [];
    D.hubs.forEach(function (h) {
      if (h.words.length < 2) bad.push(h.ch + ' has ' + h.words.length + ' word');
      h.words.forEach(function (w) { if (w.zh.indexOf(h.ch) === -1) bad.push(w.zh + ' lacks ' + h.ch); });
      if (h.self && (h.self.zh !== h.ch || h.members.indexOf(h.self) !== -1)) bad.push(h.ch + ' lists itself');
    });
    // every shared character is a seal, and every word with a seal's character is in it
    var count = {};
    D.words.forEach(function (w) { uniqueChars(w.zh).forEach(function (ch) { count[ch] = (count[ch] || 0) + 1; }); });
    Object.keys(count).forEach(function (ch) {
      if (count[ch] >= 2 && (!D.hubOf[ch] || D.hubOf[ch].words.length !== count[ch])) bad.push(ch + ' is shared by ' + count[ch] + ' words');
    });
    var placed = D.words.length === wordCards.length && D.edges.every(function (e) { return e.hub.words.indexOf(e.b) !== -1 && e.hub.node === e.a; });
    var h = D.hubOf['电'], dian = !h || h.words.some(function (w) { return w.zh === '电脑'; });
    add(this.title, !bad.length && placed && dian && D.hubs.length > 50,
      D.hubs.length + ' seals, ' + D.edges.length + ' links, ' + D.linked + ' of ' + D.words.length + ' words linked' + (bad.length ? '; wrong: ' + bad.slice(0, 4).join(', ') : ''));
  } });

  MAP_TESTS.push({ title: 'Character map: opens on a word, draws flat and as a globe', run: function (add) {
    var D = buildMapData(), h = mapTestHub(), w = h.members[0];
    var btns = !els.btnMap.hidden && !els.btnListMap.hidden;
    var opened = openMap(w.zh) && !els.mapView.hidden && mapSel === w && !els.mapPanel.hidden;
    var panel = els.mapPanel.textContent.indexOf(w.c.py) !== -1 && !!els.mapPanel.querySelector('[data-hub="' + h.ch + '"]') &&
      !!els.mapPanel.querySelector('[data-study]');
    var sized = els.mapCanvas.width > 0 && els.mapCanvas.height > 0;
    var drawn = true;
    try { setMapDim(3); mapFrame(0); setMapDim(2); mapFrame(0); } catch (e) { drawn = false; }
    var projected = D.nodes.every(function (n) { return isFinite(n.sx) && isFinite(n.sy); });
    var still = !mapDrifting(); // a pick holds the globe still
    closeMap();
    add(this.title, btns && opened && panel && sized && drawn && projected && still && els.mapView.hidden,
      'buttons shown: ' + btns + ', opens on ' + w.zh + ': ' + opened + ', panel: ' + panel + ', canvas ' + els.mapCanvas.width + '×' + els.mapCanvas.height + ', drawn: ' + drawn + ', held still: ' + still);
  } });

  MAP_TESTS.push({ title: 'Character map: a seal lists its words and their progress', run: function (add) {
    var h = mapTestHub(), w = h.members[0], skill = 'read', st = mapTestMarks(skill);
    openMap(w.zh);
    els.mapSkill.value = skill; els.mapSkill.dispatchEvent(new Event('change'));
    els.mapPanel.querySelector('[data-hub="' + h.ch + '"]').click();
    var chips = els.mapPanel.querySelectorAll('.map-chip').length === h.words.length && mapSel === h.node;
    h.words.forEach(function (x) { delete st[x.zh]; });
    st[w.zh] = 'known';
    renderMapPanel();
    var counted = els.mapPanel.textContent.indexOf('1 of ' + h.words.length + ' known') !== -1 && els.mapPanel.textContent.indexOf((h.words.length - 1) + ' not known yet') !== -1;
    h.words.forEach(function (x) { st[x.zh] = 'known'; });
    renderMapPanel(); renderMapStats();
    var complete = mapComplete(h) && !!els.mapPanel.querySelector('.map-done') && els.mapPanel.textContent.indexOf('all ' + h.words.length) !== -1;
    els.mapPanel.querySelector('[data-w="' + w.zh + '"]').click();
    var toWord = mapSel === w;
    els.mapPanel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    var esc = mapSel === null && els.mapPanel.hidden && !els.mapView.hidden;
    add(this.title, chips && counted && complete && toWord && esc,
      h.ch + ': ' + h.words.length + ' chips: ' + chips + ', counts: ' + counted + ', complete with every word known: ' + complete + ', chip opens the word: ' + toWord + ', Esc lets go first: ' + esc);
  } });

  MAP_TESTS.push({ title: 'Character map: Study opens the words not known yet as a deck', run: function (add) {
    var h = mapTestHub(), skill = 'listen', st = mapTestMarks(skill);
    h.words.forEach(function (x) { delete st[x.zh]; });
    st[h.words[0].zh] = 'known';
    openMap(h.ch);
    els.mapSkill.value = skill; els.mapSkill.dispatchEvent(new Event('change'));
    var onSeal = mapSel === h.node;
    els.mapPanel.querySelector('[data-study]').click();
    var zhs = state.deck.map(function (i) { return cards[i].zh; }).sort().join(' ');
    var want = h.words.slice(1).map(function (x) { return x.zh; }).sort().join(' ');
    var ok = els.mapView.hidden && state.deckType === 'words' && state.skill === skill && skillOf(state.practice) === skill && zhs === want && state.pos === 0;
    add(this.title, onSeal && ok, 'opened on the seal: ' + onSeal + ', deck: ' + zhs + ' (want ' + want + '), skill ' + state.skill + ', practice ' + state.practice);
  } });

  MAP_TESTS.push({ title: 'Character map: find, traces and the list of characters', run: function (add) {
    var h = mapTestHub(), w = h.members[0];
    openMap();
    var byChar = mapFind(h.ch)[0] === h.node;
    var byPy = mapFind(compact(fold(w.c.py))).indexOf(w) !== -1;
    var none = mapFind('').length === 0 && mapFind('zzzzqqq').length === 0;
    els.mapSearch.value = w.zh; els.mapSearch.dispatchEvent(new Event('input'));
    els.mapSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    var chose = mapSel === w && els.mapResults.hidden;
    var t = buildMapData().topics[0].t;
    els.mapTrace.value = 't:' + t.id; els.mapTrace.dispatchEvent(new Event('change'));
    var tw = mapTraceWords(), topic = !!tw.length && tw.every(function (x) { return x.c.tp === t.id; }) && !mapSel && !els.mapPanel.hidden &&
      els.mapPanel.querySelectorAll('.map-chip').length === tw.length && !mapDrifting();
    var ladder = true;
    if (EXTRA.ladder.length) {
      var r = EXTRA.ladder[0];
      setMapTrace('l:' + r.id);
      ladder = mapTraceWords().length === r.words.length && els.mapPanel.textContent.indexOf('reading and listening') !== -1;
    }
    var story = true;
    if (storyEpisodes().length) {
      setMapTrace('so');
      var open = storyAvailable(), sw = mapTraceWords();
      var locked = storyEpisodes().length > open ? els.mapTrace.querySelector('option[value="s:' + (open + 1) + '"]').disabled : true;
      setMapTrace('s:1');
      story = !!sw.length && mapTraceWords().length <= sw.length && locked;
    }
    setMapTrace('');
    els.btnMapList.click();
    var list = els.mapPanel.querySelectorAll('[data-hub]').length === buildMapData().hubs.length;
    els.mapPanel.querySelector('[data-hub="' + h.ch + '"]').click();
    var fromList = mapSel === h.node;
    els.btnMapHome.click();
    var home = mapSel === null && mapGoal.s === 1;
    add(this.title, byChar && byPy && none && chose && topic && ladder && story && list && fromList && home,
      'find by character: ' + byChar + ', by pinyin: ' + byPy + ', Enter picks: ' + chose + ', topic trace: ' + topic + ', ladder: ' + ladder + ', story: ' + story +
      ', list of ' + buildMapData().hubs.length + ': ' + list + ', home: ' + home);
  } });

  MAP_TESTS.push({ title: 'Character map: the word popup and the word list open it', run: function (add) {
    var w = mapTestHub().members[0], b = wordButton(w.c);
    b.textContent = w.zh;
    els.card.appendChild(b);
    openWordPop(b);
    var shown = !els.btnWordPopMap.hidden;
    els.btnWordPopMap.click();
    var opened = !els.mapView.hidden && mapSel === buildMapData().wordOf[w.zh] && els.wordPop.hidden;
    b.parentNode.removeChild(b);
    closeMap();
    openOverlay(els.listView);
    els.btnListMap.click();
    var fromList = els.listView.hidden && !els.mapView.hidden;
    add(this.title, shown && opened && fromList, 'Map in the word popup: ' + shown + ', opens on ' + w.zh + ': ' + opened + ', from the word list: ' + fromList);
  } });

  MAP_TESTS.push({ title: 'Character map: the halo turns green with the words known', run: function (add) {
    var st = mapTestMarks('read');
    openMap();
    els.mapSkill.value = 'read'; els.mapSkill.dispatchEvent(new Event('change'));
    els.mapLevel.value = 'all'; els.mapLevel.dispatchEvent(new Event('change'));
    var D = buildMapData();
    D.words.forEach(function (w) { delete st[w.zh]; });
    mapMarks = marksOf('read').status;
    var none = mapKnownShare(), h0 = mapHalo(none);
    D.words.slice(0, Math.floor(D.words.length / 2)).forEach(function (w) { st[w.zh] = 'known'; });
    mapMarks = marksOf('read').status;
    var half = mapKnownShare(), hh = mapHalo(half);
    D.words.forEach(function (w) { st[w.zh] = 'known'; });
    mapMarks = marksOf('read').status;
    var all = mapKnownShare(), h1 = mapHalo(all);
    var ends = none === 0 && all === 1 && h0.inner === mapPal.pinyin && h1.inner === mapPal.known && h1.outer === mapPal.known && h1.a > h0.a;
    var between = Math.abs(half - 0.5) < 0.01 && hh.inner !== h0.inner && hh.inner !== h1.inner;
    var drawn = true;
    try { setMapDim(3); mapFrame(0); setMapDim(2); } catch (e) { drawn = false; }
    add(this.title, ends && between && drawn, 'known share 0 → ' + h0.inner + ', ' + half.toFixed(2) + ' → ' + hh.inner + ', 1 → ' + h1.inner + ' (the theme\'s known colour ' + mapPal.known + '), drawn: ' + drawn);
  } });

  MAP_TESTS.push({ title: 'Character map: hidden without map data', run: function (add) {
    EXTRA.charmap = null; mapData = null;
    var none = !mapAvailable() && !openMap() && els.mapView.hidden;
    add(this.title, none, 'without positions the map does not open');
  } });
