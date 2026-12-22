  /* ---------- self-check: early answers, a new day, undo, decks and late timers ---------- */
  // These join HABIT_TESTS, so each runs on empty marks in the word deck and habitTests() puts the marks, the deck and
  // the day's activity back. gameKeep() is for the tests that also touch the game layer.
  function gameKeep() {
    var keys = ['quests', 'questDays', 'freezes', 'frozen', 'xp', 'bestCombo', 'learned', 'seals', 'rungs', 'story', 'milestones', 'goal', 'activity', 'autoReveal'];
    var was = {}, c = combo, s = session, t = toast, f = confetti, x = floatXp, st = stampSeal;
    keys.forEach(function (k) { was[k] = JSON.stringify(state[k]); });
    toast = confetti = floatXp = stampSeal = function () {};
    return function () {
      keys.forEach(function (k) { state[k] = JSON.parse(was[k]); });
      combo = c; session = s; toast = t; confetti = f; floatXp = x; stampSeal = st;
      renderCombo();
    };
  }

  HABIT_TESTS.push({ title: 'Schedule: only a due card moves up', run: function (add) {
    var w = cards[0], today = dayKey(), only = function () { state.deck = [0]; state.pos = 0; state.revealed = true; render(false); };
    var box = function () { return state.srs[w.zh].b + ' ' + state.srs[w.zh].d; };
    only(); act('known');
    var first = box() === '1 ' + addDays(1);
    only();
    var says = Array.prototype.every.call(els.gradeRow.querySelectorAll('.grade small'), function (n) { return n.textContent === fmtWait(1); });
    act('known'); only(); act('known', 'easy');
    var stays = box() === '1 ' + addDays(1) && state.status[w.zh] === 'learning';
    only(); act('learning');
    var miss = box() === '0 ' + today;
    only(); act('known');
    var after = box() === '1 ' + addDays(1);
    // Older progress has Known words in a low box: an early right answer keeps the mark.
    state.srs[w.zh] = { b: 2, d: addDays(3) }; state.status[w.zh] = 'known';
    only(); act('known');
    var known = state.status[w.zh] === 'known' && box() === '2 ' + addDays(3);
    state.srs[w.zh] = { b: 2, d: addDays(-4) };
    only(); act('known');
    var late = box() === '3 ' + addDays(SRS_DAYS[3]) && state.status[w.zh] === 'known';
    add('Schedule: only a due card moves up', first && says && stays && miss && after && known && late,
      'a new card goes to tomorrow: ' + first + ', more right answers the same day leave it there: ' + stays + ', and the grade buttons say so: ' + says +
      ', a miss still brings it back today: ' + miss + ', and then up again: ' + after + ', a Known mark is not lost: ' + known + ', a due card moves up: ' + late);
  } });

  HABIT_TESTS.push({ title: 'A new day in a page left open', run: function (add) {
    var back = gameKeep(), ok = {};
    try {
      state.goal = 10; state.freezes = 2; state.frozen = []; state.activity = {};
      [-4, -3, -2].forEach(function (n) { state.activity[addDays(n)] = { k: 10, l: 0, r: 0, g: 1 }; });
      freezeDay = addDays(-2);
      act('known');
      ok.freeze = state.freezes === 1 && state.frozen.join() === addDays(-1) && streak() === 4;
      act('known');
      ok.once = state.freezes === 1;
      // Yesterday's finished Due deck gives way to the reviews of today.
      setMode('all');
      state.mode = 'due'; state.deck = [0, 1]; state.pos = 2;
      [4, 5, 6].forEach(function (i) { state.status[cards[i].zh] = 'learning'; state.srs[cards[i].zh] = { b: 1, d: dayKey() }; });
      render(false);
      ok.same = refreshDay(true) === false && !els.deckEnd.hidden;
      drawnDay = addDays(-1);
      ok.due = refreshDay(true) === true && state.mode === 'due' && state.deck.join() === '4,5,6' && state.pos === 0 && els.deckEnd.hidden;
      // The same at start-up; a Due deck in progress stays as it was, a card missed in it included.
      var snap = JSON.parse(JSON.stringify(progressSnapshot()));
      snap.deck = [cards[0].zh, cards[1].zh]; snap.pos = 2;
      restore(snap);
      ok.start = state.deck.join() === '4,5,6' && state.pos === 0;
      act('learning');
      restore(JSON.parse(JSON.stringify(progressSnapshot())));
      ok.going = state.deck.join() === '4,5,6,4' && state.pos === 1;
    } finally { back(); freezeDay = drawnDay = dayKey(); }
    add('A new day in a page left open', ok.freeze && ok.once && ok.same && ok.due && ok.start && ok.going,
      'the missed day is covered by a freeze before the first answer: ' + ok.freeze + ', once: ' + ok.once + ', nothing changes within a day: ' + ok.same +
      ', an old Due deck is built again: ' + ok.due + ', also at start-up: ' + ok.start + ', a Due deck in progress is kept: ' + ok.going);
  } });

  HABIT_TESTS.push({ title: 'Undo takes back what the answer earned', run: function (add) {
    var back = gameKeep(), was = testing, ok = {}, w = cards[0], v = cards[1];
    // recordAnswer() and afterAnswer() do nothing under testing, so they run here with it off (toasts are stubbed).
    var answer = function (kind, c) {
      var m = gameMark(c), prev = state.status[c.zh] || null;
      gradeCard(c, kind);
      testing = false;
      try { recordAnswer(kind, c, prev, 1); checkSeals(); checkRungs(); checkStoryUnlock(); } finally { testing = was; }
      return gameGain(m);
    };
    var takeBack = function (g, kind) { var a = state.activity[dayKey()]; if (kind === 'known') a.k--; else a.l--; undoGain(g, dayKey(), kind); };
    var look = function () {
      return JSON.stringify([state.xp, state.quests, state.questDays, state.freezes, state.learned, state.seals, state.rungs, state.story.unlocked, state.story.days, combo, state.bestCombo, !!(state.activity[dayKey()] || {}).g]);
    };
    try {
      state.goal = 2; state.xp = 0; state.freezes = 0; state.questDays = 0; state.learned = {}; state.seals = {}; state.rungs = {}; state.activity = {};
      state.story = { unlocked: 1, days: {}, read: {}, seen: '', py: null };
      combo = 0; state.bestCombo = 0;
      state.quests = { day: dayKey(), rewarded: false, list: [{ id: 'goal', goal: 2, n: 0 }, { id: 'fresh', goal: 1, n: 1 }, { id: 'combo', goal: 1, n: 1 }] };
      answer('learning', v);
      var before = look();
      // The second answer reaches the goal, the last quest, the first Known word and the next episode.
      state.srs[w.zh] = { b: 2, d: dayKey() };
      var g = answer('known', w), story = storyEpisodes().length > 1;
      ok.earned = state.quests.rewarded && state.freezes === 1 && !!state.seals.first && !!state.learned[w.zh] && dayMet(dayKey()) && (!story || state.story.unlocked === 2);
      takeBack(g, 'known');
      ok.undone = look() === before && !dayMet(dayKey());
      // An episode read meanwhile stays open.
      g = answer('known', w);
      state.story.read[2] = dayKey();
      takeBack(g, 'known');
      ok.read = !story || state.story.unlocked === 2;
    } finally { testing = was; back(); }
    add('Undo takes back what the answer earned', ok.earned && ok.undone && ok.read,
      'an answer reached the goal, the quests, a freeze, a seal and an episode: ' + ok.earned + ', undo takes back all of it, XP and combo too: ' + ok.undone + ', an episode already read stays open: ' + ok.read);
  } });

  HABIT_TESTS.push({ title: 'Decks: the right cards after a round, a skill change or a reload', run: function (add) {
    var ok = {}, due = [0, 1, 2, 3, 4, 5, 6, 7], today = dayKey(), auto = state.autoReveal;
    due.forEach(function (i) { state.status[cards[i].zh] = 'learning'; state.srs[cards[i].zh] = { b: 1, d: today }; });
    setMode('due');
    startQuickRound();
    var five = state.deck.slice();
    act('learning');
    // Saved in the middle of a round: the deck from before it, the answered card behind, the missed one at the end.
    var snap = progressSnapshot();
    ok.saved = snap.mode === 'due' && snap.deck.length === 9 && snap.pos === 1 && snap.deck[8] === cards[five[0]].zh && snap.deck[0] === cards[five[0]].zh;
    for (var n = 1; n < QUICK_SIZE; n++) act('known');
    ok.round = state.mode === 'due' && state.pos === 5 && state.deck.length === 9 && state.deck.slice(5, 8).every(function (i) { return five.indexOf(i) === -1; }) && state.deck[8] === five[0];
    closeOverlay(els.quickView);
    // A word from outside the round ends it; a rehearse card on screen gives way.
    setMode('all');
    startQuickRound();
    rehearseCard = { zh: cards[0].zh, code: 'ro' };
    studyCard(300);
    ok.study = !inQuickRound() && !rehearseCard && currentIndex() === 300 && state.deck.length === buildDeck('all').length;
    // Reading's Due deck does not come back as Listening's.
    setMode('due');
    pickPracticeStyle('s-listen');
    pickPracticeStyle('listen');
    ok.skill = state.skill === 'listen' && state.deckType === 'words' && state.mode === 'due' && state.deck.length === 0;
    var title = els.endTitle.textContent;
    pickPracticeStyle('zh');
    ok.back = state.skill === 'read' && state.mode === 'due' && state.deck.length === buildDeck('due').length && state.deck.length > 0;
    // Every empty deck says what is empty.
    resetMarks(); state.skill = 'read'; loadSkill();
    var titles = ['due', 'learning', 'hard', 'trouble'].map(function (m) { setMode(m); return els.endTitle.textContent; });
    ok.empty = title === 'Nothing is due' && titles.join('|') === 'Nothing is due|No learning cards|No hard words|No trouble words' && !els.btnEndUnmarked.disabled;
    // “Always show the meaning” shows no answer in a style that asks for it, on the second card either.
    state.autoReveal = true;
    ok.reveal = ['choice', 'listen', 'reverse', 'cloze', 'tone', 'hanzi'].every(function (p) {
      pickPracticeStyle(p); setMode('all');
      var a = state.revealed;
      act('skip');
      var b = state.revealed;
      undo();
      return !a && !b && !state.revealed;
    });
    pickPracticeStyle('zh'); setMode('all'); act('skip');
    ok.reveal = ok.reveal && state.revealed;
    state.autoReveal = auto;
    add('Decks: the right cards after a round, a skill change or a reload', ok.saved && ok.round && ok.study && ok.skill && ok.back && ok.empty && ok.reveal,
      '“Just 5 cards” does not come round again: ' + ok.round + ', and keeps your place when saved: ' + ok.saved + ', a word from the list ends it: ' + ok.study +
      ', each skill has its own Due deck: ' + ok.skill + ', and it comes back: ' + ok.back + ', empty decks say why: ' + ok.empty + ', “Always show the meaning” only in Chinese → meaning: ' + ok.reveal);
  } });

  HABIT_TESTS.push({ title: 'Calendar, word list counts and late timers', run: function (add) {
    var back = gameKeep(), ok = {}, st = window.setTimeout, was = testing, level = listLevel, y = addDays(-1);
    try {
      // A day keeps its goal when the goal is raised later, as in the week strip.
      state.goal = 50; state.activity = {}; state.activity[y] = { k: 20, l: 0, r: 0, g: 1 };
      ok.goal = /goal met/.test(calDayText(y, {}));
      calMonth = y.slice(0, 7); calPick = null;
      var cell = calendarSection().querySelector('[data-day="' + y + '"]');
      ok.goal = ok.goal && !!cell && cell.classList.contains('goal');
      // The chips count what the list shows.
      state.level = LEVELS[0]; listLevel = 'all'; listFilter = 'all';
      openList();
      var all = els.listView.querySelector('.chip[data-filter="all"]').textContent, rows = els.wordList.querySelectorAll('.word-row').length;
      listLevel = LEVELS[1]; renderList();
      ok.chips = all === 'All (' + cards.length + ')' && rows === cards.length &&
        els.listView.querySelector('.chip[data-filter="all"]').textContent === 'All (' + els.wordList.querySelectorAll('.word-row').length + ')';
      closeOverlay(els.listView);
      state.level = 'all';
      // A multiple-choice answer is recorded a moment later: not on the first card of a deck opened meanwhile.
      pickPracticeStyle('choice');
      var held = [];
      window.setTimeout = function (f) { held.push(f); return 0; };
      setMode('all');
      testing = false; pickChoice(0); testing = was;
      state.level = LEVELS[1]; setMode('all');
      var first = cards[currentIndex()];
      held.forEach(function (f) { f(); });
      ok.late = !state.status[first.zh] && state.pos === 0;
      // A question's timer belongs to its own exam.
      held = [];
      startQuiz('exam', LEVELS[0]);
      testing = false; quizPick(0); testing = was;
      startQuiz('exam', LEVELS[0]);
      held.forEach(function (f) { f(); });
      ok.quiz = quiz.i === 0;
      stopQuiz(); quiz = null;
    } finally { window.setTimeout = st; testing = was; listLevel = level; calMonth = calPick = null; back(); }
    add('Calendar, word list counts and late timers', ok.goal && ok.chips && ok.late && ok.quiz,
      'a met goal stays met in the calendar: ' + ok.goal + ', the chips count the rows: ' + ok.chips + ', a late answer does not mark another card: ' + ok.late + ', a new exam starts at its first question: ' + ok.quiz);
  } });
