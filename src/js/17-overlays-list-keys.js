  /* ---------- overlays ---------- */
  // Settings shows one group at a time. The Sync tab exists only where sync does (the Pages build); the tab picked
  // last stays picked while the app runs. Panels hide with the .set-off class, because #syncGroup's hidden attribute
  // belongs to the sync code.
  var setTab = 'cards';
  function showSetTab(t, focus) {
    els.setTabSync.hidden = els.syncGroup.hidden;
    var tabs = Array.prototype.filter.call(els.setTabs.querySelectorAll('[data-settab]'), function (b) { return !b.hidden; });
    if (!tabs.some(function (b) { return b.getAttribute('data-settab') === t; })) t = 'cards';
    setTab = t;
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-settab') === t;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    Array.prototype.forEach.call(els.settingsView.querySelectorAll('[data-setpane]'), function (p) { p.classList.toggle('set-off', p.getAttribute('data-setpane') !== t); });
    els.settingsView.querySelector('.settings-body').scrollTop = 0;
  }
  function openSettings() {
    showSetTab(setTab);
    openOverlay(els.settingsView, els.btnCloseSettings);
  }
  var OVERLAYS = ['practiceView', 'newsView', 'petView', 'quizView', 'topicView', 'listView', 'progressView', 'settingsView', 'helpView', 'transferView', 'summaryView', 'quickView', 'storyView', 'mapView', 'noteView', 'tourView', 'diagView', 'confirmDialog'];
  var overlayStack = [];
  function anyOverlayOpen() {
    return OVERLAYS.some(function (id) { return !els[id].hidden; });
  }
  // While any panel is open the page behind it is locked for pointer, keyboard and screen readers.
  function syncOverlayState() {
    var open = anyOverlayOpen();
    document.body.classList.toggle('modal-open', open);
    els.app.inert = open;
  }
  function openOverlay(node, focusEl) {
    closeWordPop(false);
    if (!anyOverlayOpen()) lastFocus = document.activeElement;
    stopSpeech();
    node.hidden = false;
    overlayStack = overlayStack.filter(function (n) { return n !== node; }).concat(node);
    syncOverlayState();
    if (focusEl && !testing) { try { focusEl.focus({ preventScroll: true }); } catch (e) { focusEl.focus(); } }
  }
  function closeOverlay(node) {
    if (node.hidden) return;
    if (node === els.quizView) stopQuiz();
    if (node === els.storyView) stopSpeech();
    node.hidden = true;
    overlayStack = overlayStack.filter(function (n) { return n !== node; });
    syncOverlayState();
    if (!anyOverlayOpen() && lastFocus && lastFocus.focus && !testing && document.contains(lastFocus)) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }
  // Closing a panel by Esc or a backdrop click; the confirm dialog drops its pending action, the tour is marked as seen.
  function dismissOverlay(node) {
    if (node === els.confirmDialog) confirmCallback = null;
    if (node === els.tourView) closeTour(); else closeOverlay(node);
  }
  function topOverlay() {
    var open = overlayStack.filter(function (n) { return !n.hidden; });
    if (open.length) return open[open.length - 1];
    var ids = OVERLAYS.filter(function (id) { return !els[id].hidden; });
    return ids.length ? els[ids[ids.length - 1]] : null;
  }
  // altLabel/altCb add a second action, for choices like “keep this copy or that one”.
  // extra (optional): { compare: [{ label, when, ago, counts, newer }], tone: 'primary' } shows side-by-side copies
  // and makes the main button the normal (not red) action.
  function askConfirm(title, text, okLabel, cb, altLabel, altCb, extra) {
    extra = extra || {};
    els.confirmTitle.textContent = title;
    els.confirmText.textContent = text;
    els.confirmOk.textContent = okLabel;
    els.confirmOk.classList.toggle('danger', extra.tone !== 'primary');
    els.confirmOk.classList.toggle('primary', extra.tone === 'primary');
    // Three choices stack full width, main action first and Cancel last, so nothing wraps unevenly.
    els.confirmActions.classList.toggle('stack', !!altLabel);
    els.confirmCompare.textContent = '';
    els.confirmCompare.hidden = !extra.compare;
    (extra.compare || []).forEach(function (x) {
      var card = el('div', 'cmp' + (x.newer ? ' newer' : ''));
      var head = el('p', 'cmp-label', x.label);
      if (x.newer) head.appendChild(el('span', 'cmp-badge', 'newer'));
      card.appendChild(head);
      card.appendChild(el('p', 'cmp-when', x.when));
      if (x.ago) card.appendChild(el('p', 'cmp-ago', x.ago));
      card.appendChild(el('p', 'cmp-counts', x.counts));
      els.confirmCompare.appendChild(card);
    });
    confirmCallback = cb;
    confirmAltCallback = altLabel ? altCb : null;
    els.confirmAlt.hidden = !altLabel;
    els.confirmAlt.textContent = altLabel || 'Other choice';
    openOverlay(els.confirmDialog, els.confirmCancel);
  }

  /* ---------- list view ---------- */
  function openList() {
    setLabel(els.listTitle, deck().listTitle, true);
    openOverlay(els.listView, els.searchInput);
    renderList();
    var cur = els.wordList.querySelector('.word-row.current');
    if (cur && cur.scrollIntoView && !testing) cur.scrollIntoView({ block: 'center' });
  }
  function renderList() {
    var raw = els.searchInput.value.trim();
    var q = fold(raw);
    var qc = compact(q);
    var qv = qc.replace(/v/g, 'u');
    var cur = currentIndex();
    var frag = document.createDocumentFragment();
    var shown = 0;
    var maps = skillMaps();
    cards.forEach(function (c, i) {
      var s = statusOf(c);
      if (listFilter === 'trouble' ? !isTrouble(c) : listFilter !== 'all' && s !== listFilter) return;
      if (listLevel !== 'all' && String(c.lv) !== listLevel) return;
      if (q && c.search.indexOf(q) === -1 && (!qc || c.searchCompact.indexOf(qc) === -1) && (!qv || c.searchCompact.indexOf(qv) === -1)) return;
      shown++;
      var li = el('li');
      var b = el('button', 'word-row' + (i === cur ? ' current' : ''));
      b.type = 'button';
      b.setAttribute('data-index', String(i));
      b.setAttribute('aria-label', 'Study card ' + c.n + ': ' + c.zh + ', ' + c.py + ', ' + c.en + '. Status: ' + STATUS_NAMES[s]);
      b.appendChild(el('span', 'wr-num', String(c.n)));
      var zh = el('span', 'wr-zh', c.zh);
      zh.setAttribute('lang', 'zh-CN');
      b.appendChild(zh);
      var txt = el('span', 'wr-text');
      var wpy = el('span', 'wr-py');
      wpy.setAttribute('lang', 'zh-Latn-pinyin');
      renderPinyin(wpy, c.py);
      txt.appendChild(wpy);
      txt.appendChild(el('span', 'wr-mean', langsOn().map(function (k) { return mean(c, k); }).join(' · ')));
      // The trouble list is where notes get written, so it shows them, and how often each word was missed.
      if (listFilter === 'trouble' && noteOf(c.zh)) txt.appendChild(el('span', 'wr-note', '✎ ' + noteOf(c.zh)));
      b.appendChild(txt);
      var badges = el('span', 'wr-badges');
      badges.appendChild(el('span', 'badge lv', lvName(c.lv)));
      if (listFilter === 'trouble') badges.appendChild(el('span', 'badge learning', 'missed ' + state.misses[c.zh] + '×'));
      badges.appendChild(el('span', 'badge' + (s === 'unmarked' ? '' : ' ' + s), STATUS_NAMES[s]));
      badges.appendChild(skillMarks(c, maps));
      b.appendChild(badges);
      li.appendChild(b);
      frag.appendChild(li);
    });
    els.wordList.textContent = '';
    if (!shown) {
      els.wordList.appendChild(el('li', 'empty-row', 'No words match your search.'));
    } else {
      els.wordList.appendChild(frag);
    }
    var label = shown + ' of ' + cards.length + ' words';
    if (listFilter !== 'all') label += ' · ' + (listFilter === 'trouble' ? 'Trouble' : STATUS_NAMES[listFilter]);
    if (listLevel !== 'all') label += ' · ' + lvName(listLevel);
    var lvc = els.lvChips.querySelectorAll('.chip');
    for (var q = 0; q < lvc.length; q++) lvc[q].setAttribute('aria-pressed', lvc[q].getAttribute('data-lv') === listLevel ? 'true' : 'false');
    if (raw) label += ' · matching “' + raw + '”';
    els.listSummary.textContent = label + ' · tap a word to study it';
    var chips = els.listView.querySelectorAll('.chip[data-filter]');
    // Counted like the rows: every card of the list's own level, whatever level and topic you study.
    var n = { known: 0, learning: 0, unmarked: 0, all: 0, trouble: 0 };
    cards.forEach(function (c) {
      if (listLevel !== 'all' && String(c.lv) !== listLevel) return;
      n.all++; n[statusOf(c)]++;
      if (isTrouble(c)) n.trouble++;
    });
    for (var k = 0; k < chips.length; k++) {
      var f = chips[k].getAttribute('data-filter');
      chips[k].setAttribute('aria-pressed', f === listFilter ? 'true' : 'false');
      chips[k].textContent = (f === 'all' ? 'All' : f === 'trouble' ? 'Trouble' : STATUS_NAMES[f]) + ' (' + n[f] + ')';
    }
    // The Trouble chip takes a row of its own on phones, so it shows only when there is something behind it.
    els.listView.querySelector('.chip[data-filter="trouble"]').hidden = listFilter !== 'trouble' && !troubleCount();
    els.btnListTrouble.hidden = listFilter !== 'trouble' || !troubleCount();
    els.btnListTrouble.textContent = 'Study these ' + troubleCount() + ' as a deck';
  }
  // Opens a word from anywhere (progress view, word of the day), switching to the words deck if needed.
  function studyWord(zh) {
    var i = -1;
    wordCards.forEach(function (w, k) { if (w.zh === zh) i = k; });
    if (i === -1) return;
    OVERLAYS.forEach(function (id) { if (id !== 'listView') closeOverlay(els[id]); });
    // The sentence deck's numbers mean nothing among the words: take the remembered word deck, or let studyCard() build one.
    if (isSent()) { rememberDeck(); useDeckType('words'); syncPracticeSelect(); if (!recallDeck()) state.deck = []; }
    studyCard(i);
  }
  function wordsIn(topic) { return wordCards.filter(function (w) { return topic === 'all' || w.tp === topic; }); }
  function topicKnown(topic) {
    var n = 0;
    wordsIn(topic).forEach(function (w) { if (state.status[w.zh] === 'known') n++; });
    return n;
  }
  function updateTopicBtn() {
    var t = topicById(state.topic);
    syncPracticeButton();
    els.btnTopic.hidden = !EXTRA.topics.length;
    els.topicBtnZh.textContent = t ? t.zh : '全';
    els.topicBtnName.textContent = t ? t.en : 'All topics';
    els.btnTopic.title = t ? t.en : 'All topics';
    els.btnTopic.classList.toggle('active', !!t);
    els.btnTopic.setAttribute('aria-label', 'Topic: ' + (t ? t.en : 'all topics') + '. Choose a topic');
  }
  function setTopic(id) {
    state.topic = topicById(id) ? id : 'all';
    closeOverlay(els.topicView);
    updateTopicBtn();
    setMode(state.mode);
    var t = topicById(state.topic);
    if (t && !testing) toast('Studying ' + t.en + ': ' + wordsIn(t.id).length + ' words. Choose “All topics” to go back.', 4000);
  }
  function topicTile(t, cls) {
    var id = t ? t.id : 'all', list = wordsIn(id), known = topicKnown(id);
    var b = el('button', cls);
    b.type = 'button';
    b.setAttribute('data-topic', id);
    b.setAttribute('aria-pressed', state.topic === id ? 'true' : 'false');
    var seal = el('span', 'tp-seal' + (list.length && known === list.length ? ' done' : ''), t ? t.zh : '全');
    seal.setAttribute('lang', 'zh-CN');
    seal.setAttribute('aria-hidden', 'true');
    b.appendChild(seal);
    var tx = el('span', 'tp-text');
    tx.appendChild(el('span', 'tp-name', t ? t.en : 'All topics'));
    var hu = el('span', 'tp-hu', t ? t.hu : 'Minden téma');
    hu.setAttribute('lang', 'hu');
    tx.appendChild(hu);
    var bar = el('span', 'tp-bar');
    var fill = el('span', 'tp-fill');
    fill.style.width = pct(known, list.length) + '%';
    bar.appendChild(fill);
    tx.appendChild(bar);
    tx.appendChild(el('span', 'tp-count', known + ' / ' + list.length + ' known' + (list.length && known === list.length ? ' · complete' : '')));
    b.appendChild(tx);
    return b;
  }
  function renderTopics() {
    els.topicGrid.textContent = '';
    els.topicGrid.appendChild(topicTile(null, 'tp-tile'));
    EXTRA.topics.forEach(function (t) { els.topicGrid.appendChild(topicTile(t, 'tp-tile')); });
  }
  function openTopics() {
    renderTopics();
    openOverlay(els.topicView, els.btnCloseTopic);
  }

  function studyCard(i) {
    rehearseCard = null;
    var p = state.deck.indexOf(i);
    // A word from outside the five of “Just 5 cards” ends that round.
    if (p === -1 && inQuickRound() && leaveQuickRound()) p = state.deck.indexOf(i);
    if (p === -1) {
      if (!inLevel(cards[i])) {
        state.level = 'all'; state.topic = 'all'; updateTopicBtn();
        if (!inPractice(cards[i])) { state.practice = isRehearseStyle(state.practice) ? 'zh' : 'choice'; useSkill(skillOf(state.practice)); syncPracticeSelect(); }
      }
      state.mode = 'all';
      state.deck = buildDeck('all');
      state.shuffled = false;
      p = state.deck.indexOf(i);
      toast('Switched to “All cards” to show this word.');
      undoStack = [];
    }
    stopSpeech();
    state.pos = p;
    state.revealed = startsRevealed();
    undoStack = [];
    closeOverlay(els.listView);
    render(true);
    save();
    if (!testing) { try { els.revealHint.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  /* ---------- keyboard ---------- */
  function onKeyDown(e) {
    var t = e.target;
    var tag = t && t.tagName;
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
    // Undo: Z, or Ctrl+Z / ⌘Z (outside text fields, which keep their own undo).
    if (!e.defaultPrevented && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && !typing && !anyOverlayOpen()) {
      e.preventDefault();
      undo();
      return;
    }
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!els.wordPop.hidden && (e.key === 'Escape' || e.key === 'Esc')) {
      e.preventDefault();
      closeWordPop(true);
      return;
    }
    if (anyOverlayOpen()) {
      if (topOverlay() === els.quizView && /^[1-4]$/.test(e.key)) { e.preventDefault(); quizPick(Number(e.key) - 1); return; }
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        var top = topOverlay();
        if (top) dismissOverlay(top);
      }
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    // A control reached with the keyboard keeps Space and the arrow keys; after a mouse or touch click they stay shortcuts.
    var control = t && t.closest ? t.closest('button, a, summary, [role="radio"]') : null;
    if (control) {
      var keyboard = focusedByKeyboard(control);
      if (e.key === 'Enter' || (keyboard && (e.key === ' ' || e.key === 'Spacebar'))) return;
      if (keyboard && control.getAttribute('role') === 'radio' && /^Arrow/.test(e.key)) {
        e.preventDefault();
        moveRadio(control, e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
        return;
      }
    }
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); act('known'); break;
      case 'ArrowLeft': e.preventDefault(); act('learning'); break;
      case ' ': case 'Spacebar': e.preventDefault(); act('skip'); break;
      case 's': case 'S': e.preventDefault(); speakCurrent(); break;
      case 'f': case 'F': e.preventDefault(); toggleFocus(); break;
      case 'Escape': case 'Esc': if (state.focus) { e.preventDefault(); setFocus(false); } break;
      case 't': case 'T': {
        var typeBox = els.cardPrompt.hidden ? null : els.cardPrompt.querySelector('.type-input');
        if (typedQ) typeBox = els.typedInput;
        if (typeBox) { e.preventDefault(); typeBox.focus(); }
        break;
      }
      case 'h': case 'H': case 'e': case 'E':
        if (!els.gradeRow.hidden) { e.preventDefault(); act('known', /h/i.test(e.key) ? 'hard' : 'easy'); }
        break;
      case 'ArrowUp': case 'ArrowDown': e.preventDefault(); toggleReveal(); break;
      case '1': case '2': case '3': case '4':
        if (CHOICE_STYLES[state.practice]) { e.preventDefault(); pickChoice(Number(e.key) - 1); }
        break;
      case 'Backspace':
        if (buildQ && buildQ.order.length && !buildQ.done) { e.preventDefault(); moveTile(buildQ.order[buildQ.order.length - 1], 'line'); }
        break;
      case 'Enter':
        if (t === els.card) { e.preventDefault(); toggleReveal(); }
        break;
      default: break;
    }
  }
  // The control the last mouse or touch press landed on; Tab clears it, so it only covers pointer focus.
  var pointerFocus = null;
  function focusedByKeyboard(node) {
    return node === document.activeElement && node !== pointerFocus;
  }
  function onKeyUp(e) {
    // Buttons act on Space key-up; after a mouse or touch click, Space was already used as “skip”.
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if ((e.key === ' ' || e.key === 'Spacebar') && b && !focusedByKeyboard(b) && !anyOverlayOpen()) e.preventDefault();
  }

