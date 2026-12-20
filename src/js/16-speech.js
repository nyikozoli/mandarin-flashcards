  /* ---------- speech ---------- */
  var synth = ('speechSynthesis' in window) ? window.speechSynthesis : null;
  var Utterance = window.SpeechSynthesisUtterance || null;
  var speechSupported = !!(synth && Utterance);
  var zhVoice = null;
  var speakToken = 0;
  var speakTimers = [];
  var warnedNoVoice = false;
  var lastUtterance = null;
  var LANG_TAGS = { en: 'en-US', hu: 'hu-HU', de: 'de-DE', es: 'es-ES', ro: 'ro-RO' };
  function allVoices() { try { return synth.getVoices() || []; } catch (e) { return []; } }
  // The best voice for a meaning language: the exact locale first, then any of the language; device voices first.
  function voiceFor(k) {
    if (!speechSupported) return null;
    var tag = (LANG_TAGS[k] || k).toLowerCase(), pre = tag.split('-')[0];
    var vs = allVoices().filter(function (v) { var l = langOf(v); return !isBadVoice(v) && (l === tag || l === pre || l.indexOf(pre + '-') === 0); });
    vs.sort(function (a, b) { return ((langOf(b) === tag) - (langOf(a) === tag)) || ((b.localService ? 1 : 0) - (a.localService ? 1 : 0)); });
    return vs[0] || null;
  }
  function canSpeak(k) { return !!voiceFor(k); }
  // True when these parts include Chinese and the device has no Chinese voice.
  function needsChineseVoice(parts) { return !zhVoice && parts.some(function (p) { return typeof p === 'string'; }); }
  function speechErrorText(k, err) {
    return 'Speech could not be played' + (err ? ' (' + err + ')' : '') + '. Your device may need a ' + (k ? langName(k) : 'Chinese') + ' voice installed.';
  }
  // Voices often arrive after start-up (voiceschanged): show or hide the speaker buttons and the voice note again.
  function refreshSpeakButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('.mean-speak'), function (b) { b.hidden = !canSpeak(b.getAttribute('data-lang')); });
    if (els.rehearseVoiceNote) syncSettingsUI();
    syncStorySpeech();
  }
  // A small speaker button for a meaning line; hidden when the device has no voice for the language.
  function speakBtn(k, text) {
    var b = el('button', 'mean-speak', '🔊');
    b.type = 'button';
    b.setAttribute('data-lang', k);
    b.setAttribute('data-text', text);
    b.setAttribute('aria-label', 'Read the ' + langName(k) + ' aloud');
    b.hidden = !canSpeak(k);
    return b;
  }
  // Puts a single speaker button after a fixed meaning line (the card's and the word pop-up's English and Hungarian).
  function setSpeaker(line, k, text) {
    var box = line.parentNode, old = box.querySelector('.mean-speak');
    if (old) box.removeChild(old);
    box.appendChild(speakBtn(k, text));
  }
  // What to say after the Chinese on reveal: the main meaning (or the rehearse card's language), if the setting allows it.
  function meaningSpeech(c) {
    var k = rehearseCode(practiceNow()) || mainLang(c);
    if (state.readMeaning === 'off' || (state.readMeaning === 'rehearse' && langRole(k) !== 'rehearse')) return [];
    if (!canSpeak(k)) return [];
    return [{ text: shortText(mean(c, k)), lang: k }];
  }

  function langOf(v) { return String(v.lang || '').replace('_', '-').toLowerCase(); }
  function chineseVoices() {
    var voices = [];
    try { voices = synth.getVoices() || []; } catch (e) { voices = []; }
    return voices.filter(function (v) { return /^(zh|cmn)/.test(langOf(v)); });
  }
  function isBadVoice(v) { return state.badVoices.indexOf(v.name) !== -1; }
  function pickVoice() {
    if (!speechSupported) return null;
    var all = chineseVoices();
    var zh = all.filter(function (v) { return !isBadVoice(v); });
    var mainland = zh.filter(function (v) { var l = langOf(v); return l === 'zh-cn' || l.indexOf('zh-cn') === 0 || l.indexOf('cmn') === 0 || l === 'zh-hans' || l === 'zh'; });
    var pool = mainland.length ? mainland : zh.filter(function (v) { return !/hk|yue/.test(langOf(v)); });
    if (!pool.length) pool = zh;
    var local = pool.filter(function (v) { return v.localService; });
    var chosen = state.voice ? zh.filter(function (v) { return v.name === state.voice; })[0] : null;
    zhVoice = chosen || local[0] || pool[0] || null;
    fillVoiceSelect(zh, all.length - zh.length);
    return zhVoice;
  }
  function voiceLabel(v) {
    return v.name.replace(/^Microsoft\s+/, '').replace(/\s+-\s+Chinese.*$/, '').replace(/\s+Online \(Natural\)/, '') + ' (' + v.lang + ')';
  }
  // Lists the usable Chinese voices: Windows voices (offline) and Edge "Natural" voices (online).
  // Voices that failed to play, in a test or in normal use, are hidden.
  var voiceListKey = '';
  function fillVoiceSelect(zh, hiddenCount) {
    var sel = els.optVoice;
    if (!sel) return;
    var key = zh.map(function (v) { return v.name; }).join('|') + '#' + state.voice + '#' + hiddenCount;
    if (key === voiceListKey) return;
    voiceListKey = key;
    sel.textContent = '';
    var auto = el('option', null, 'Automatic (offline voice first)');
    auto.value = '';
    sel.appendChild(auto);
    var groups = [
      { label: 'Offline – always available', list: zh.filter(function (v) { return v.localService; }) },
      { label: 'Online – needs internet', list: zh.filter(function (v) { return !v.localService; }) }
    ];
    groups.forEach(function (g) {
      if (!g.list.length) return;
      var og = document.createElement('optgroup');
      og.label = g.label;
      g.list.forEach(function (v) {
        var o = el('option', null, voiceLabel(v));
        o.value = v.name;
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    sel.value = zh.some(function (v) { return v.name === state.voice; }) ? state.voice : '';
    sel.disabled = !zh.length;
    sel.title = hiddenCount ? hiddenCount + ' voice(s) hidden because they could not play on this device' : '';
    els.btnTestVoices.textContent = state.voicesTested ? 'Test voices again' : 'Test voices';
  }
  function markBadVoice(name) {
    if (!name || state.badVoices.indexOf(name) !== -1) return;
    state.badVoices.push(name);
    if (state.voice === name) state.voice = '';
    save();
  }
  // Plays one silent syllable with every Chinese voice and keeps only the ones that finish without an error.
  var testingVoices = false;
  function testVoices() {
    if (!speechSupported) { toast('Speech synthesis is not supported in this browser.'); return; }
    if (testingVoices) return;
    stopSpeech();
    var list = chineseVoices();
    if (!list.length) { toast('This browser offers no Chinese voices.'); return; }
    testingVoices = true;
    var btn = els.btnTestVoices;
    btn.disabled = true;
    var bad = [], i = 0;
    var nextVoice = function () {
      if (i >= list.length) {
        testingVoices = false;
        btn.disabled = false;
        state.badVoices = bad;
        state.voicesTested = true;
        if (state.voice && bad.indexOf(state.voice) !== -1) state.voice = '';
        save();
        voiceListKey = '';
        pickVoice();
        toast((list.length - bad.length) + ' of ' + list.length + ' Chinese voices work on this device' + (bad.length ? '. Hidden ' + bad.length + (bad.length === 1 ? ' voice' : ' voices') + ' that failed.' : '.'), 6000);
        return;
      }
      var v = list[i++];
      btn.textContent = 'Testing ' + i + ' / ' + list.length + '…';
      var settled = false;
      var settle = function (ok) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) bad.push(v.name);
        try { synth.cancel(); } catch (e) { /* ignore */ }
        setTimeout(nextVoice, 120);
      };
      var timer = setTimeout(function () { settle(false); }, 8000);
      var u = new Utterance('好');
      u.voice = v;
      u.lang = v.lang;
      u.volume = 0;
      u.onend = function () { settle(true); };
      u.onerror = function () { settle(false); };
      try { synth.speak(u); } catch (e) { settle(false); }
    };
    nextVoice();
  }
  /* ---------- speech diagnostics and iPhone audio ---------- */
  // iOS treats web speech like a ringtone: the silent switch mutes it, and the page cannot tell. Two attempts to put the
  // page into playback mode, neither known to work for speech: navigator.audioSession.type = 'playback' where it
  // exists (playbackSession(), before each read-aloud), and a silent clip built here, played on the first real tap
  // (unlockAudio()). And a one-time hint the first time the app speaks (state.silentHint, device-only).
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var SILENT_HINT = 'No sound? The silent switch mutes read-aloud on iPhone; headphones still work.';
  var SPEECH_START_MS = 2000;
  var SPEECH_LOG_MAX = 40;
  var speechLog = [];
  var lastSpeechNotice = '';
  var startEventsMissing = false;
  // Failures are shown, not swallowed: a toast (kept in lastSpeechNotice for the self-check) and a line in the log.
  function speechNotice(msg, ms) { lastSpeechNotice = msg; toast(msg, ms || 7000); }
  function synthState() {
    if (!synth) return '';
    try { return 'speaking ' + (synth.speaking ? 'yes' : 'no') + ', paused ' + (synth.paused ? 'yes' : 'no') + ', pending ' + (synth.pending ? 'yes' : 'no'); } catch (e) { return ''; }
  }
  // One line per event: the time, the event, the text, the voice, the language and what the speech engine reports.
  function logSpeech(ev, u, note) {
    var d = new Date();
    speechLog.push({ at: pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + '.' + String(d.getMilliseconds() + 1000).slice(1),
      ev: ev, note: note || '', text: u ? String(u.text || '').slice(0, 40) : '', voice: u ? (u.voice ? u.voice.name : 'default voice') : '',
      lang: u ? u.lang || '' : '', state: synthState() });
    if (speechLog.length > SPEECH_LOG_MAX) speechLog.shift();
    renderSpeechLog();
  }
  function speechLogText() {
    return speechLog.slice().reverse().map(function (x) {
      return x.at + '  ' + x.ev + (x.note ? ' (' + x.note + ')' : '') + (x.text ? '  \u201c' + x.text + '\u201d' : '') + (x.voice ? '  ' + x.voice : '') +
        (x.lang ? '  ' + x.lang : '') + (x.state ? '  [' + x.state + ']' : '');
    }).join('\n');
  }
  // Drawn only while the log is open in Settings → Voice.
  function renderSpeechLog() {
    if (!els.speechLog || (!els.speechLogBox.open && !testing)) return;
    els.speechLog.textContent = speechLog.length ? speechLogText() : 'Nothing yet. Read a card aloud, then look here.';
  }
  function playbackSession(nav) {
    var s = (nav || navigator).audioSession;
    if (!s) return false;
    try { if (s.type !== 'playback') s.type = 'playback'; return s.type === 'playback'; } catch (e) { return false; }
  }
  // 0.1 s of silence: an 8 kHz, 8-bit mono WAV made here, so the file needs no external resource.
  function silentWavUri() {
    var n = 800, bytes = [], i;
    var put = function (s) { for (var k = 0; k < s.length; k++) bytes.push(s.charCodeAt(k)); };
    var u32 = function (v) { bytes.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255); };
    var u16 = function (v) { bytes.push(v & 255, (v >> 8) & 255); };
    put('RIFF'); u32(36 + n); put('WAVE'); put('fmt '); u32(16); u16(1); u16(1); u32(8000); u32(8000); u16(1); u16(8); put('data'); u32(n);
    for (i = 0; i < n; i++) bytes.push(128);
    return 'data:audio/wav;base64,' + btoa(String.fromCharCode.apply(null, bytes));
  }
  var audioUnlocked = false;
  function unlockAudio(e) {
    if (audioUnlocked || !isIOS || testing || (e && e.isTrusted === false)) return;
    audioUnlocked = true;
    logSpeech('audio session', null, playbackSession() ? 'playback' : 'not available');
    try {
      var a = new Audio(silentWavUri());
      a.setAttribute('playsinline', '');
      var p = a.play();
      if (p && p.then) p.then(function () { logSpeech('silent clip', null, 'played'); }, function (err) { logSpeech('silent clip', null, 'failed: ' + ((err && err.name) || err)); });
    } catch (err) { logSpeech('silent clip', null, 'failed: ' + err.message); }
  }
  // The voice was given the text but has neither started nor finished: on iPhone often the silent switch.
  function speechNoStart(u) {
    var busy = false;
    try { busy = synth.speaking; } catch (e) { /* ignore */ }
    if (busy) { logSpeech('no start event', u, 'but speaking'); return; }
    logSpeech('no start', u, 'after ' + SPEECH_START_MS / 1000 + ' s');
    speechNotice('Read-aloud did not start. ' + (isIOS ? 'On iPhone, check the silent switch and the volume.' : 'Check the volume, and the voice in Settings \u2192 Voice.'));
  }
  var activeSpeakBtn = null;
  var lastSpeechEnd = 0;
  function markSpeaking(btn, on) {
    if (!btn) return;
    btn.classList.toggle('speaking', on);
    if (btn === els.btnSpeak) els.speakLabel.textContent = on ? 'Stop' : 'Read aloud';
    else if (btn.classList.contains('ex-speak')) btn.setAttribute('aria-label', on ? 'Stop reading this sentence' : 'Read this sentence aloud');
  }
  function stopSpeech() {
    speakToken++;
    speakTimers.forEach(clearTimeout);
    speakTimers = [];
    if (speechSupported) { try { synth.cancel(); } catch (e) { /* ignore */ } }
    markSpeaking(activeSpeakBtn, false);
    activeSpeakBtn = null;
  }
  // Speaks the texts one after another with a short pause in between; btn shows the speaking state.
  function speakParts(parts, btn) {
    if (!speechSupported) {
      toast('Read aloud is not available: this browser does not support speech synthesis (Web Speech API).', 6000);
      return;
    }
    if (btn && btn === activeSpeakBtn) { stopSpeech(); return; }
    parts = parts.filter(Boolean);
    stopSpeech();
    if (!parts.length) return;
    pickVoice();
    if (needsChineseVoice(parts) && !warnedNoVoice) {
      warnedNoVoice = true;
      toast('No Chinese voice was found on this device, so the browser default voice is used with zh-CN. For correct pronunciation, install a Chinese (Mandarin) voice in your system settings.', 8000);
    }
    if (isIOS && !state.silentHint) { state.silentHint = true; save(); speechNotice(SILENT_HINT, 8000); }
    playbackSession();
    var token = ++speakToken;
    var idx = 0;
    var retries = 0;
    activeSpeakBtn = btn || null;
    markSpeaking(activeSpeakBtn, true);
    var finish = function () {
      if (token !== speakToken) return;
      lastSpeechEnd = Date.now();
      markSpeaking(activeSpeakBtn, false);
      activeSpeakBtn = null;
    };
    var next = function () {
      if (token !== speakToken) return;
      if (idx >= parts.length) { finish(); return; }
      var part = parts[idx], text = typeof part === 'string' ? part : part.text, k = typeof part === 'string' ? '' : part.lang;
      var u = new Utterance(text);
      if (k) { var kv = voiceFor(k); u.lang = LANG_TAGS[k] || k; if (kv) u.voice = kv; }
      else { u.lang = 'zh-CN'; if (zhVoice) u.voice = zhVoice; }
      lastUtterance = u;
      u.rate = state.rate;
      var done = false, started = false;
      // The card's tone contours trace as the voice starts the word.
      var traceIt = idx === 0 && contourWord && text === contourWord;
      u.onstart = function () {
        started = true;
        logSpeech('start', u);
        if (traceIt && token === speakToken) traceContours();
      };
      var advance = function () {
        if (done || token !== speakToken) return;
        done = true;
        idx++;
        speakTimers.push(setTimeout(next, idx === 1 ? 700 : 450)); // short pause after the word, then each sentence
      };
      u.onend = function () {
        logSpeech('end', u, started ? '' : 'without a start event');
        if (!started) startEventsMissing = true;
        lastSpeechEnd = Date.now();
        advance();
      };
      u.onerror = function (ev) {
        var err = ev && ev.error;
        // The app stops speech itself on every answer and card change (stopSpeech moves the token on): only the rest is news.
        logSpeech('error', u, (err || 'unknown') + (token !== speakToken ? ', after the app stopped it' : ''));
        if (done || token !== speakToken) return;
        done = true;
        if (err === 'interrupted' || err === 'canceled') { speechNotice('Read-aloud was cut off (' + err + '). Tap the speaker to play it again.', 5000); finish(); return; }
        if (err === 'not-allowed') { speechNotice('The browser blocked read-aloud (not-allowed). Tap the speaker button to play it.', 6000); finish(); return; }
        if (!k && zhVoice && retries < 2 && err !== 'network' && err !== 'audio-busy') {
          var failed = zhVoice.name;
          markBadVoice(failed);
          pickVoice();
          retries++;
          toast('The voice “' + failed.replace(/^Microsoft\s+/, '').replace(/\s+-\s+Chinese.*$/, '') + '” could not play here, so it was hidden' +
            (zhVoice ? '. Using ' + zhVoice.name.replace(/^Microsoft\s+/, '').replace(/\s+-\s+Chinese.*$/, '') + ' instead.' : '.'), 6000);
          if (zhVoice) { speakTimers.push(setTimeout(next, 80)); return; }
        }
        toast(speechErrorText(k, err), 6000);
        finish();
        speakToken++;
      };
      // Safety net for browsers that never fire onend.
      speakTimers.push(setTimeout(advance, 2500 + charLen(text) * 450 / state.rate));
      try {
        if (synth.paused) synth.resume();
        logSpeech('speak', u);
        synth.speak(u);
        if (!startEventsMissing) speakTimers.push(setTimeout(function () { if (!started && !done && token === speakToken) speechNoStart(u); }, SPEECH_START_MS));
      } catch (e) {
        logSpeech('error', u, 'speak() threw: ' + e.message);
        toast('Speech could not be started: ' + e.message, 6000);
        stopSpeech();
      }
    };
    if (testing) { next(); return; }
    // The audio output (often Bluetooth or USB) can sleep between sounds and swallow the start of a word,
    // and speaking right after cancel() can clip it too. So pause briefly, and when the output has been idle,
    // play a near-silent syllable first to wake it.
    var idle = state.warmup && Date.now() - lastSpeechEnd > 1500;
    speakTimers.push(setTimeout(function () {
      if (token !== speakToken) return;
      if (!idle) { next(); return; }
      var w = new Utterance('嗯');
      w.lang = 'zh-CN';
      if (zhVoice) w.voice = zhVoice;
      w.volume = 0.01;
      w.rate = 1.5;
      var warmed = false;
      var go = function () { if (warmed) return; warmed = true; if (token === speakToken) speakTimers.push(setTimeout(next, 60)); };
      w.onend = go;
      w.onerror = go;
      speakTimers.push(setTimeout(go, 1500));
      try { synth.speak(w); } catch (e) { go(); }
    }, 150));
  }
  function speakCurrent() {
    var c = cardOnScreen();
    if (!c) return;
    speakParts([c.zh].concat(c.ex.map(function (e) { return e.zh; })), els.btnSpeak);
  }
  function speakExample(k, btn) {
    var c = cardOnScreen();
    if (!c || !c.ex[k]) return;
    speakParts([c.ex[k].zh], btn);
  }

