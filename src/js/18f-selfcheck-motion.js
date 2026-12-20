  /* ---------- self-check: tone contours, today's dot, the next review under the XP ---------- */
  // These join HABIT_TESTS, so each runs on empty marks in the word deck and habitTests() puts everything back.
  function motionTestShow(z) {
    var w = wordCards.filter(function (x) { return x.zh === z; })[0];
    state.mode = 'all'; state.deck = [wordCards.indexOf(w)]; state.pos = 0; state.revealed = false; undoStack = [];
    render(false);
    return w;
  }

  HABIT_TESTS.push({ title: 'Tone contours: each syllable as it is said', run: function (add) {
    // [tones as written, contours as said]
    var cases = [[[3, 3], 't3s t3'], [[3, 5], 't3h n4'], [[3, 1], 't3h t1'], [[2, 5], 't2 n3'], [[1, 4, 4, 1], 't1 t4 t4 t1'], [[3, 3, 3], 't3s t3s t3'],
      [[4, 5], 't4 n1'], [[1, 5, 5], 't1 n2 n2'], [[5], 'n3'], [[3], 't3'], [[3, 3, 5], 't3s t3h n4']];
    var wrong = cases.filter(function (k) { return contourShapes(k[0]).join(' ') !== k[1]; })
      .map(function (k) { return k[0].join('') + ' gave ' + contourShapes(k[0]).join(' '); });
    add('Tone contours: 3rd-tone changes and neutral heights', !wrong.length, wrong.length ? wrong.join('; ') : cases.length + ' tone patterns: a 3rd before a 3rd rises, before another tone stays low, only a last 3rd dips and rises; a neutral tone sits where the tone before it leaves it.');

    var keepOn = state.contours, keepColors = state.toneColors;
    state.contours = true; state.toneColors = true;
    typedTestStyle('zh');
    var w = motionTestShow('你好'), py = els.cardPinyin, syls = py.querySelectorAll('.syl');
    var shapes = Array.prototype.map.call(py.querySelectorAll('.contour'), function (s) { return s.getAttribute('data-shape'); }).join(' ');
    var drawn = py.classList.contains('contours') && syls.length === 2 && shapes === 't3s t3' && py.textContent === w.py &&
      py.querySelectorAll('.t3').length === 2 && contourWord === '你好' && py.querySelectorAll('.contour path[pathLength="1"]').length === 2;
    // Each line sits over its own syllable, under the characters.
    var above = Array.prototype.every.call(syls, function (s) {
      var a = s.getBoundingClientRect(), b = s.querySelector('.contour').getBoundingClientRect(), h = els.cardHanzi.getBoundingClientRect();
      return b.width > 4 && b.height > 4 && b.bottom <= a.top + a.height * 0.35 && b.top >= h.bottom - 2 && b.left >= a.left - 2 && b.right <= a.right + 2;
    });
    var traced = traceContours(), tracing = py.classList.contains('tracing'), second = syls[1].style.getPropertyValue('--trace-at');
    var traceOk = reduceMotion ? !traced : traced && tracing && second === Math.round(CONTOUR_STEP / (state.rate || 1)) + 'ms';
    clearTimeout(contourTimer);
    py.classList.remove('tracing');
    state.toneColors = false;
    render(false);
    var plain = py.querySelectorAll('.contour').length === 2 && !py.querySelector('.t1,.t2,.t3,.t4,.t5') && py.textContent === w.py;
    state.contours = false;
    render(false);
    var off = !py.querySelector('.contour') && !py.classList.contains('contours') && contourWord === '';
    state.contours = true;
    useDeckType('sentences');
    state.mode = 'all'; state.deck = [0]; state.pos = 0; render(false);
    var sentence = !els.cardPinyin.querySelector('.contour') && contourWord === '';
    useDeckType('words');
    var device = DEVICE_ONLY.indexOf('contours') !== -1 && progressSnapshot().contours === true;
    state.contours = keepOn; state.toneColors = keepColors;
    render(false);
    add('Tone contours: over the word card\u2019s pinyin, traced with the voice', drawn && above && traceOk && plain && off && sentence && device,
      '你好 drawn as rising, then dip and rise: ' + drawn + ', each line over its syllable and under the characters: ' + above +
      ', traced one syllable after another: ' + traceOk + (reduceMotion ? ' (motion reduced: no trace)' : '') + ', also without tone colours: ' + plain +
      ', the setting turns them off: ' + off + ', none on sentence cards: ' + sentence + ', a setting of this device only: ' + device);
  } });

  HABIT_TESTS.push({ title: 'Week strip: today\u2019s dot fills toward the goal', run: function (add) {
    var keepGoal = state.goal, key = dayKey();
    state.goal = 10;
    state.activity[key] = { k: 2, l: 1 };
    updateToday();
    var dot = function () { return els.weekDays.querySelector('.ws-day.today'); };
    var part = dot().classList.contains('some') && dot().querySelector('b').style.getPropertyValue('--p') === '30' && !dot().classList.contains('just-met');
    state.activity[key] = { k: 9, l: 1 };
    updateToday();
    var met = dot().classList.contains('goal') && dot().classList.contains('just-met') && dot().querySelector('b').style.getPropertyValue('--p') === '100';
    updateToday();
    var once = !dot().classList.contains('just-met');
    delete state.activity[key];
    updateToday();
    var empty = dot().classList.contains('open') && dot().querySelector('b').style.getPropertyValue('--p') === '0';
    state.goal = keepGoal;
    updateToday();
    add('Week strip: today\u2019s dot fills toward the goal', part && met && once && empty,
      '3 of 10 fills 30%: ' + part + ', the goal met fills it and glows: ' + met + ', the glow plays once: ' + once + ', a day without answers is empty: ' + empty);
  } });

  HABIT_TESTS.push({ title: 'The next review under the XP', run: function (add) {
    var cases = [[0, 'again today'], [1, 'next: tomorrow'], [3, 'next in 3 days'], [14, 'next in 14 days'], [30, 'next in 1 month'], [60, 'next in 2 months'], [120, 'next in 4 months'], [-1, '']];
    var wrong = cases.filter(function (k) { return waitLabel(k[0]) !== k[1]; }).map(function (k) { return k[0] + ' days gave “' + waitLabel(k[0]) + '”'; });
    var known = xpFloatNode(12, 'known', 7, '你好'), miss = xpFloatNode(3, 'learning', -1, '你好'), long = xpFloatNode(10, 'known', 1, '我们一起去中国学习汉语');
    // The word just answered leads the line (the next card is already showing); a sentence is left out.
    var nodes = known.classList.contains('with-wait') && known.querySelector('.xp-wait').textContent === '你好next in 7 days' &&
      known.querySelector('.xp-word[lang="zh-CN"]').textContent === '你好' && known.firstChild.textContent === '+12 XP' &&
      !long.querySelector('.xp-word') && long.querySelector('.xp-wait').textContent === 'next: tomorrow' &&
      !miss.classList.contains('with-wait') && !miss.querySelector('.xp-wait') && miss.classList.contains('miss');
    // Every wait a Known answer can give has a label.
    var all = SRS_DAYS.every(function (d) { return !!waitLabel(d); });
    add('The next review under the XP', !wrong.length && nodes && all, wrong.length ? wrong.join('; ') :
      'Labels for ' + cases.length + ' waits, every box of the schedule has one: ' + all + ', a Known answer shows the word and its next review, a sentence only the review, a miss neither: ' + nodes);
  } });
