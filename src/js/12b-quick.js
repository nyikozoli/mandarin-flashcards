  /* ---------- the two-minute session: just 5 cards ---------- */
  // On a day with no answers yet, #btnQuick (under the Today row) starts a round of QUICK_SIZE cards: due reviews
  // first, then new cards, then Learning ones, in the current deck, level, topic and practice style. It is a round
  // like the rehearse round (roundReturn, with quick: true): the deck is remembered, any change of mode, deck or
  // skill ends it, and at its end showEnd() calls endQuickRound(). Answers go through act(), so they count as usual.
  var QUICK_SIZE = 5;
  function inQuickRound() { return !!(roundReturn && roundReturn.quick); }
  function quickPool() {
    var seen = {}, out = [];
    ['due', 'unmarked', 'learning', 'all'].forEach(function (m) {
      if (out.length >= QUICK_SIZE) return;
      buildDeck(m).forEach(function (i) { if (!seen[i] && out.length < QUICK_SIZE) { seen[i] = true; out.push(i); } });
    });
    return out;
  }
  // The button shows until the day's first answer, and not during the round itself.
  function renderQuick() {
    var show = cards.length > 0 && dayAnswers(dayKey()) === 0 && !inQuickRound();
    els.btnQuick.hidden = !show;
    if (!show) return;
    // With no answer today, streak() is the run that ended yesterday: the one today's goal keeps.
    var s = streak(), keeps = QUICK_SIZE >= state.goal;
    els.quickSub.textContent = 'About 2 minutes' + (s > 0 ? (keeps ? ' · keeps your 🔥 ' + s + '-day streak' : ' · a start on keeping your 🔥 ' + s + '-day streak')
      : keeps ? ' · starts a streak' : ' · a start on today\u2019s goal');
  }
  function startQuickRound() {
    if (roundReturn && !roundReturn.quick) endRehearseRound();
    var pool = quickPool();
    if (!pool.length) { toast('No cards here. Choose another level or topic.'); return false; }
    OVERLAYS.forEach(function (o) { closeOverlay(els[o]); });
    closeSuggest();
    stopSpeech();
    rememberDeck();
    rehearseCard = null;
    state.mode = 'all';
    state.deck = pool;
    state.pos = 0;
    state.shuffled = false;
    state.revealed = startsRevealed();
    undoStack = [];
    // Set last: changing deck, mode or skill ends a round (see setMode, useDeckType, useSkill).
    // done: the cards answered in the round, { headword: kind } (act(), undo()), for afterRound().
    roundReturn = { quick: true, done: {} };
    render(true);
    save();
    // In the typed styles the field takes the focus (inside the tap, so a phone opens its keyboard).
    if (!testing) { try { (typedQ ? els.typedInput : els.revealHint).focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return true;
  }
  // The deck from before the round (a deckMemory entry), with the cards the round answered put behind the place in it, so
  // they do not come up a second time. One that was missed comes back at the end of a Due or Trouble deck, as always.
  function afterRound(m) {
    var done = (roundReturn && roundReturn.done) || {}, ahead = m.deck.slice(m.pos);
    var hit = ahead.filter(function (z) { return done[z]; }), rest = ahead.filter(function (z) { return !done[z]; });
    var again = m.mode === 'due' || m.mode === 'trouble' ? hit.filter(function (z, i) { return done[z] === 'learning' && hit.indexOf(z) === i; }) : [];
    return { mode: m.mode, deck: m.deck.slice(0, m.pos).concat(hit, rest, again), pos: m.pos + hit.length, shuffled: m.shuffled, skill: m.skill };
  }
  // Leaves the round for the deck from before it; false when that deck no longer fits.
  function leaveQuickRound() {
    var m = state.deckMemory[state.deckType];
    if (m) state.deckMemory[state.deckType] = afterRound(m);
    roundReturn = null;
    return recallDeck();
  }
  // Called when the round's deck ends: back to the deck from before it, then the finish.
  function endQuickRound() {
    if (!inQuickRound()) return false;
    var home = state.deckMemory[state.deckType];
    if (leaveQuickRound()) { render(true); save(); } else setMode(home ? home.mode : 'all');
    showQuickDone();
    return true;
  }
  // A short finish: the streak, today's count, and a free choice between five more and stopping.
  function showQuickDone() {
    var n = dayAnswers(dayKey()), s = streak();
    // A round of skips answered nothing: no finish to show.
    if (!n && !testing) { toast('Round done. Back to your deck.', 3000); return; }
    var met = dayActive(dayKey());
    els.quickTitle.textContent = met ? (s > 1 ? '🔥 ' + s + '-day streak kept' : '🔥 Today counts') : '✓ A good start';
    // The round can end on the answer that reaches the goal: the story's episode opens here, and this dialog offers it.
    checkStoryUnlock();
    var ep = storyFreshToday();
    els.btnQuickStory.hidden = !ep;
    els.quickText.textContent = n + (n === 1 ? ' card' : ' cards') + ' answered today' + (n >= state.goal ? ', daily goal reached' : '') +
      (n < state.goal ? ' (' + (state.goal - n) + ' more keep' + (state.goal - n === 1 ? 's' : '') + ' your streak)' : '') +
      '.' + (ep ? ' Episode ' + ep + ' of the story is open.' : '') + ' Five more, or stop here: both are fine.';
    openOverlay(els.quickView, els.btnQuickMore);
  }
  function wireQuick() {
    on('btnQuick', 'click', startQuickRound);
    on('btnQuickMore', 'click', function () { closeOverlay(els.quickView); startQuickRound(); });
    on('btnQuickDone', 'click', function () {
      closeOverlay(els.quickView);
      if (!testing) toast('See you tomorrow. 明天见!', 3000);
    });
  }
