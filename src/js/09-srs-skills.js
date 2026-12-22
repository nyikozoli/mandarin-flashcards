  /* ---------- spaced repetition, hardest words ---------- */
  // Leitner boxes: a word answered “I know it” (Good) moves up a box and comes back after 1, 3, 7, 14, 30, 60, then 120 days.
  // Easy moves up two boxes; Hard keeps the box, so the word comes back after the same wait (a new word: again today).
  // “Still learning” sends it back to box 0, due again today. A right answer before the card is due leaves its box and
  // date alone (isAhead()): the waits are what make a word stick, so three answers in one sitting are not three reviews.
  var SRS_DAYS = [0, 1, 3, 7, 14, 30, 60, 120];
  function addDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }
  function isDue(c, today) { var r = state.srs[c.zh]; return !!r && r.d <= (today || dayKey()); }
  function dueCount(lv) {
    var today = dayKey();
    return cards.filter(function (c) { return (lv === 'all' || String(c.lv) === lv) && inTopic(c) && isDue(c, today); }).length;
  }
  function hardList() {
    return cards.map(function (c, i) { return i; })
      .filter(function (i) { return inLevel(cards[i]) && (state.misses[cards[i].zh] || 0) > 0; })
      .sort(function (a, b) { return (state.misses[cards[b].zh] || 0) - (state.misses[cards[a].zh] || 0) || a - b; })
      .slice(0, 20);
  }
  function nextBox(c, grade) {
    var r = state.srs[c.zh], cur = r ? r.b : 0;
    if (grade === 'hard') return cur;
    return Math.min(SRS_DAYS.length - 1, cur + (grade === 'easy' ? 2 : 1));
  }
  // Answered ahead of its review: scheduled, and not due yet.
  function isAhead(c) { var r = state.srs[c.zh]; return !!r && r.d > dayKey(); }
  // Where a right answer puts the card: { b: box, d: day of the next review }.
  function nextReview(c, grade) {
    if (isAhead(c)) return state.srs[c.zh];
    var b = nextBox(c, grade);
    return { b: b, d: addDays(SRS_DAYS[b]) };
  }
  function daysUntil(k) { return Math.round((new Date(k + 'T12:00:00') - new Date(dayKey() + 'T12:00:00')) / 864e5); }
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // Cards of the active skill and deck due on each of the next n days; today also counts overdue cards.
  function forecast(n) {
    var days = [];
    for (var i = 0; i < n; i++) {
      var d = new Date();
      d.setDate(d.getDate() + i);
      days.push({ key: dayKey(d), label: i === 0 ? 'Today' : WEEKDAYS[d.getDay()], n: 0 });
    }
    cards.forEach(function (c) {
      var r = state.srs[c.zh];
      if (!r) return;
      if (r.d <= days[0].key) { days[0].n++; return; }
      for (var k = 1; k < n; k++) if (r.d === days[k].key) { days[k].n++; return; }
    });
    return days;
  }
  function fmtWait(days) { return days < 1 ? 'today' : days < 30 ? days + ' d' : Math.round(days / 30) + ' mo'; }
  // A right answer marks a card Known only once its next review is a week or more away (box 3 and up);
  // until then it stays Learning, so a word has to be remembered a few times before it counts as known.
  var KNOWN_AFTER_DAYS = 7;
  function markAfter(c, kind) {
    if (kind !== 'known') return kind;
    var r = state.srs[c.zh];
    return r && SRS_DAYS[r.b] >= KNOWN_AFTER_DAYS ? 'known' : 'learning';
  }
  function applySrs(c, kind, grade) {
    if (kind === 'known') {
      state.srs[c.zh] = nextReview(c, grade);
    } else if (kind === 'learning') {
      state.srs[c.zh] = { b: 0, d: dayKey() };
      state.misses[c.zh] = (state.misses[c.zh] || 0) + 1;
    }
  }
  // One graded answer in the active skill: the schedule, then the mark. An answer ahead of the review never lowers a
  // Known mark (older progress has Known words in lower boxes, see migrateSrs()).
  function gradeCard(c, kind, grade) {
    var stays = kind === 'known' && isAhead(c) && state.status[c.zh] === 'known';
    applySrs(c, kind, grade);
    state.status[c.zh] = stays ? 'known' : markAfter(c, kind);
  }
  // Older progress has marks but no schedule: spread known words over the next days so they do not all fall due at once.
  function migrateSrs() {
    var i = 0, m = marksOf('read');
    Object.keys(m.status).forEach(function (zh) {
      if (m.srs[zh]) return;
      if (m.status[zh] === 'known') m.srs[zh] = { b: 2, d: addDays(3 + (i++ % 5)) };
      else m.srs[zh] = { b: 0, d: dayKey() };
    });
  }

  /* ---------- skills: separate progress per kind of practice ---------- */
  // Reading (Chinese → meaning with the pinyin shown, multiple choice), characters (汉字 only: the pinyin hidden, so Known means
  // the characters are read), recall (meaning → Chinese, type it) and listening (listening,
  // dictation, which tone) each keep their own marks, review schedule and miss counts. state.status / srs / misses always hold the
  // active skill's maps, so the rest of the app needs no skill logic; state.marks holds every skill, and stashSkill()
  // writes the active maps back before anything reads another skill.
  var SKILL_ZH = { read: '读', chars: '字', recall: '说', listen: '听' };
  var BASE_SKILLS = { read: 'Reading', chars: 'Characters', recall: 'Recall', listen: 'Listening' };
  // The four skills plus one per rehearsed language ('say:ro' → 'Romanian'); rebuilt by rebuildSkills().
  var SKILLS = { read: 'Reading', chars: 'Characters', recall: 'Recall', listen: 'Listening' };
  function rehearseSkill(k) { return 'say:' + k; }
  // Rebuilds the rehearse skills and their practice styles (rh-<code>) from the language roles.
  // A skill that goes keeps its marks in state.marks; only the menu entry and the style go.
  function rebuildSkills() {
    SKILLS = {};
    Object.keys(BASE_SKILLS).forEach(function (k) { SKILLS[k] = BASE_SKILLS[k]; });
    Object.keys(SKILL_OF).forEach(function (p) {
      if (p.indexOf('rh-') !== 0) return;
      delete SKILL_OF[p]; delete PRACTICE[p]; delete DECK_ONLY[p]; delete PRACTICE_ASK[p]; delete PRACTICE_ZH[p];
    });
    langsRehearsed().forEach(function (k) {
      var sk = rehearseSkill(k), p = 'rh-' + k;
      SKILLS[sk] = langName(k);
      SKILL_ZH[sk] = k.toUpperCase();
      SKILL_OF[p] = sk;
      PRACTICE[p] = 'Chinese → ' + langName(k);
      PRACTICE_ASK[p] = 'See the word, recall it in ' + langName(k);
      PRACTICE_ZH[p] = '温习';
      DECK_ONLY[p] = ['words', 'zh'];
    });
    if (!PRACTICE[state.practice]) state.practice = 'zh';
    if (!SKILLS[state.skill]) { stashSkill(); state.skill = 'read'; loadSkill(); undoStack = []; }
    if (state.skill !== skillOf(state.practice)) useSkill(skillOf(state.practice));
    syncRehearseOptions();
  }
  // The practice menu's Rehearse group: one option per rehearsed language.
  function syncRehearseOptions() {
    var g = els.optRehearseGroup;
    if (!g) return;
    g.textContent = '';
    langsRehearsed().forEach(function (k) {
      var o = document.createElement('option');
      o.value = 'rh-' + k;
      o.textContent = 'Chinese → ' + MEANING_LANGS.filter(function (l) { return l[0] === k; })[0][1];
      g.appendChild(o);
    });
    g.disabled = g.hidden = !g.children.length;
    syncPracticeSelect();
  }
  // Snapshot format. 2 added `skills`, 5 added `rungs`, 6 turned `langs` into roles and added rehearse skills, 7 added `order`,
  // 8 added `notes` (a personal note per word) and `troubleSeen`; the typed styles (Type it, Dictation) added no field, and
  // `story` (the episodes opened and read) joined 8 before it was published; 9 added the characters skill (`skills.chars`);
  // 10 added the day's goal mark (`activity[day].g`). The server refuses
  // uploads older than the stored format, and this copy refuses to apply progress written by a newer one, so neither side drops
  // what it does not understand.
  var FORMAT = 10;
  var SKILL_OF = { zh: 'read', hanzi: 'chars', choice: 'read', cloze: 'read', pairs: 'read', reverse: 'recall', type: 'recall', build: 'recall', listen: 'listen', dictate: 'listen', tone: 'listen', tonepair: 'listen' };
  function skillOf(p) { return SKILL_OF[p] || 'read'; }
  function emptyMarks() { return { status: {}, srs: {}, misses: {} }; }
  function stashSkill() { state.marks[state.skill] = { status: state.status, srs: state.srs, misses: state.misses }; }
  function loadSkill() {
    var m = state.marks[state.skill] || (state.marks[state.skill] = emptyMarks());
    state.status = m.status;
    state.srs = m.srs;
    state.misses = m.misses;
  }
  function marksOf(k) { stashSkill(); return state.marks[k] || emptyMarks(); }
  function resetMarks() { state.marks = { read: emptyMarks(), chars: emptyMarks(), recall: emptyMarks(), listen: emptyMarks() }; loadSkill(); }
  // Returns true when the skill changed. Undo entries belong to the skill they were made in, so they go.
  function useSkill(k) {
    if (!SKILLS[k]) k = 'read';
    if (k === state.skill) return false;
    roundReturn = null;
    stashSkill();
    state.skill = k;
    loadSkill();
    undoStack = [];
    return true;
  }
  // The card's mark in every skill, as small seals: 读 reading, 字 characters, 说 recall, 听 listening. Green Known, amber
  // Learning, outlined New; the skill you are practising has a ring. maps (optional) saves lookups in long lists.
  function skillMaps() { var m = {}; Object.keys(SKILLS).forEach(function (k) { m[k] = marksOf(k).status; }); return m; }
  function skillMarks(c, maps) {
    maps = maps || skillMaps();
    var w = el('span', 'skill-marks'), parts = [];
    // Rehearse skills are words only, so sentences show just the four skills.
    Object.keys(SKILLS).filter(function (k) { return !c.sentence || k.indexOf('say:') !== 0; }).forEach(function (k) {
      var s = (maps[k] || {})[c.zh] || 'unmarked';
      var m = el('span', 'sm sm-' + s + (k === skillNow() ? ' active' : ''), SKILL_ZH[k]);
      if (k.indexOf('say:') === 0) m.classList.add('sm-code'); else m.setAttribute('lang', 'zh-CN');
      m.setAttribute('aria-hidden', 'true');
      w.appendChild(m);
      parts.push(SKILLS[k] + ': ' + STATUS_NAMES[s]);
    });
    w.setAttribute('role', 'img');
    w.setAttribute('aria-label', parts.join(', '));
    w.title = parts.join(' · ');
    return w;
  }
  function knownIn(k) {
    var st = marksOf(k).status, n = 0;
    cards.forEach(function (c) { if (st[c.zh] === 'known') n++; });
    return n;
  }

  /* ---------- deck memory: words and sentences keep their own place ---------- */
  // `skill`: the skill the deck was built in (the active one, unless the caller has already changed it).
  function rememberDeck(skill) {
    state.deckMemory[state.deckType] = { mode: state.mode, deck: state.deck.map(function (i) { return cards[i].zh; }), pos: state.pos, shuffled: state.shuffled, skill: skill || state.skill };
  }
  // The answer shows at once only in Chinese → meaning; every other style asks a question first.
  function startsRevealed() { return state.autoReveal && state.practice === 'zh'; }
  // A Due deck that no longer holds the reviews waiting: finished while some are due, or some due cards are not in it
  // (it was built on an earlier day).
  function dueDeckStale(deck, pos) {
    var due = buildDeck('due');
    return pos >= deck.length ? due.length > 0 : due.some(function (i) { return deck.indexOf(i) === -1; });
  }
  // Puts back the remembered deck of the active deck type; false when there is none or it no longer fits the level.
  function recallDeck() {
    var m = state.deckMemory[state.deckType];
    if (!m || !MODE_NAMES[m.mode]) return false;
    var byZh = {};
    cards.forEach(function (c, i) { byZh[c.zh] = i; });
    var deck = m.deck.map(function (z) { return byZh[z]; }).filter(function (i) { return i !== undefined; });
    if (!deck.length || !deck.every(function (i) { return inLevel(cards[i]); })) return false;
    if (m.mode === 'all' && deck.length !== buildDeck('all').length) return false;
    // Every other mode picks its cards by one skill's marks, so its deck is worth nothing in another skill.
    if (m.mode !== 'all' && m.skill !== state.skill) return false;
    if (m.mode === 'due' && dueDeckStale(deck, clampInt(m.pos, 0, deck.length))) return false;
    stopSpeech();
    state.mode = m.mode;
    state.deck = deck;
    state.pos = clampInt(m.pos, 0, deck.length);
    state.shuffled = !!m.shuffled;
    state.revealed = startsRevealed();
    undoStack = [];
    return true;
  }
  // builtIn: the skill the deck being left was built in, when the practice menu has already changed the skill.
  function switchDeck(type, builtIn) {
    rememberDeck(builtIn);
    useDeckType(type);
    var m = state.deckMemory[state.deckType];
    if (m && recallDeck()) { render(true); save(); }
    else setMode(m && MODE_NAMES[m.mode] ? m.mode : state.mode);
  }

