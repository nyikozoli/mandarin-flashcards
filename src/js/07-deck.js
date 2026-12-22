  /* ---------- deck ---------- */
  function statusOf(c) { return state.status[c.zh] || 'unmarked'; }
  // Card order for the word deck: the HSK lists' order, or the most used words first (wordfreq rank, unranked last).
  // Due keeps its review order and Hardest its miss count; sentences keep their own order.
  var ORDERS = { hsk: 'HSK order', freq: 'Most used first' };
  function byFrequency(idx) {
    return idx.sort(function (a, b) { return (cards[a].rk || 1e9) - (cards[b].rk || 1e9) || cards[a].n - cards[b].n; });
  }
  function buildDeck(mode) {
    if (mode === 'hard') return hardList();
    if (mode === 'trouble') return troubleList();
    var idx = [], today = dayKey();
    cards.forEach(function (c, i) {
      if (!inLevel(c)) return;
      if (mode === 'due') { if (isDue(c, today)) idx.push(i); return; }
      var s = statusOf(c);
      if (mode === 'all' || s === mode) idx.push(i);
    });
    if (mode === 'due') {
      idx.sort(function (a, b) {
        var ra = state.srs[cards[a].zh], rb = state.srs[cards[b].zh];
        return ra.d < rb.d ? -1 : ra.d > rb.d ? 1 : ra.b - rb.b;
      });
    }
    if (mode !== 'due' && state.order === 'freq' && !isSent()) byFrequency(idx);
    var rk = rehearseCode(state.practice);
    if (mode === 'all' && rk) {
      var order = {};
      rehearsePool(rk).forEach(function (c, n) { order[c.zh] = n; });
      idx.sort(function (a, b) { return order[cards[a].zh] - order[cards[b].zh]; });
    }
    return idx;
  }
  function currentIndex() {
    return state.pos < state.deck.length ? state.deck[state.pos] : null;
  }
  function counts() { return countsFor(state.level); }
  function setMode(mode) {
    if (!MODE_NAMES[mode]) mode = 'all';
    stopSpeech();
    rehearseCard = null;
    roundReturn = null;
    state.mode = mode;
    state.deck = buildDeck(mode);
    state.pos = 0;
    state.shuffled = false;
    state.revealed = startsRevealed();
    undoStack = [];
    render(true);
    save();
    if (!state.deck.length) {
      toast({ learning: 'No cards are marked “Still learning” yet.', unmarked: 'No new cards left – great work!',
        due: 'Nothing is due for review right now. 🎉', hard: 'No hard words yet – words you mark “Still learning” collect here.',
        trouble: 'No trouble ' + noun(2) + ' right now.', all: 'No cards here.' }[mode]);
    }
  }
  function shuffleDeck() {
    if (!state.deck.length) { toast('There are no cards to shuffle in this mode.'); return; }
    stopSpeech();
    // A new array, as in every other deck change, so an answer still flying off knows the deck is not its own (act()).
    var d = state.deck = state.deck.slice();
    for (var i = d.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = d[i]; d[i] = d[j]; d[j] = t;
    }
    state.pos = 0;
    state.shuffled = true;
    state.revealed = startsRevealed();
    undoStack = [];
    render(true);
    save();
    toast('Deck shuffled – starting from the first card.');
  }

