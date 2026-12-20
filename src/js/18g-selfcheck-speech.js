  /* ---------- self-check: read-aloud failures, the speech log, the iPhone silent switch ---------- */
  // Runs speakParts() against a fake speech engine that starts and ends, refuses, is cut off or never starts, then puts
  // the real one back. These join HABIT_TESTS.
  HABIT_TESTS.push({ title: 'Read-aloud: failures shown and logged, the iPhone hint', run: function (add) {
    var keep = { synth: synth, Utt: Utterance, sup: speechSupported, ios: isIOS, hint: state.silentHint, missing: startEventsMissing, log: speechLog,
      warned: warnedNoVoice, notice: lastSpeechNotice };
    var mode = 'ok', spoken = [];
    var fake = { speaking: false, paused: false, pending: false, getVoices: function () { return []; }, resume: function () {}, cancel: function () {},
      speak: function (u) {
        spoken.push(u);
        if (mode === 'ok') { if (u.onstart) u.onstart(); if (u.onend) u.onend(); }
        else if (mode !== 'silent' && u.onerror) u.onerror({ error: mode });
      } };
    var FakeUtterance = function (t) { this.text = t; };
    var say = function (m, ios) { mode = m; isIOS = !!ios; lastSpeechNotice = ''; speakParts(['你好'], null); return spoken[spoken.length - 1]; };
    var logged = function (ev, note) { return speechLog.some(function (x) { return x.ev === ev && x.text === '你好' && (!note || x.note.indexOf(note) !== -1); }); };
    synth = fake; Utterance = FakeUtterance; speechSupported = true; startEventsMissing = false; speechLog = []; state.silentHint = true;
    var r = {};
    try {
      var u = say('ok');
      r.ok = logged('speak') && logged('start') && logged('end') && u.lang === 'zh-CN' && lastSpeechNotice === '' && /speaking no, paused no, pending no/.test(speechLog[0].state);
      stopSpeech();
      say('not-allowed');
      r.blocked = /blocked read-aloud \(not-allowed\)/.test(lastSpeechNotice) && logged('error', 'not-allowed');
      say('interrupted');
      r.cut = /cut off \(interrupted\)/.test(lastSpeechNotice) && logged('error', 'interrupted');
      // The app stops speech on every answer: an error after that is logged, not shown.
      u = say('silent');
      stopSpeech();
      u.onerror({ error: 'interrupted' });
      r.ours = lastSpeechNotice === '' && logged('error', 'after the app stopped it');
      // Given the text, but no start within SPEECH_START_MS (the timer calls speechNoStart).
      u = say('silent');
      speechNoStart(u);
      var plain = /did not start\. Check the volume/.test(lastSpeechNotice) && logged('no start');
      stopSpeech();
      u = say('silent', true);
      speechNoStart(u);
      var iosText = /silent switch/.test(lastSpeechNotice);
      lastSpeechNotice = '';
      fake.speaking = true;
      speechNoStart(u);
      fake.speaking = false;
      r.noStart = plain && iosText && lastSpeechNotice === '' && logged('no start event', 'but speaking');
      stopSpeech();
      // The silent-switch hint: once, on iPhone only.
      state.silentHint = false;
      say('ok', false);
      var notOnPc = lastSpeechNotice === '' && state.silentHint === false;
      say('ok', true);
      var first = lastSpeechNotice === SILENT_HINT && state.silentHint === true;
      say('ok', true);
      r.hint = notOnPc && first && lastSpeechNotice === '' && DEVICE_ONLY.indexOf('silentHint') !== -1;
      stopSpeech();
      // Playback mode: navigator.audioSession where it exists, and a silent clip made in the file.
      var session = { type: 'auto' };
      var wav = atob(silentWavUri().split(',')[1]);
      r.audio = playbackSession({ audioSession: session }) && session.type === 'playback' && !playbackSession({}) &&
        wav.slice(0, 4) === 'RIFF' && wav.slice(8, 12) === 'WAVE' && wav.length === 844 && wav.charCodeAt(843) === 128 && /^data:audio\/wav;base64,/.test(silentWavUri());
      var was = audioUnlocked;
      unlockAudio();
      r.audio = r.audio && audioUnlocked === was;
      // The log in Settings → Voice, newest first, and Clear.
      renderSpeechLog();
      var text = els.speechLog.textContent, lines = text.split('\n');
      var shows = lines.length === speechLog.length && /你好/.test(lines[0]) && /zh-CN/.test(text) && /\[speaking (yes|no), paused (yes|no), pending (yes|no)\]/.test(text);
      els.btnSpeechLogClear.click();
      r.log = shows && speechLog.length === 0 && /Nothing yet/.test(els.speechLog.textContent);
    } finally {
      stopSpeech();
      synth = keep.synth; Utterance = keep.Utt; speechSupported = keep.sup; isIOS = keep.ios; state.silentHint = keep.hint;
      startEventsMissing = keep.missing; speechLog = keep.log; warnedNoVoice = keep.warned; lastSpeechNotice = keep.notice;
      voiceListKey = '';
      if (speechSupported) pickVoice();
      renderSpeechLog();
    }
    add('Read-aloud: failures shown and logged, the iPhone hint', r.ok && r.blocked && r.cut && r.ours && r.noStart && r.hint && r.audio && r.log,
      'start and end logged with text, language and engine state: ' + r.ok + ', not-allowed shown: ' + r.blocked + ', cut off from outside shown: ' + r.cut +
      ', cut off by the app only logged: ' + r.ours + ', no start within ' + SPEECH_START_MS / 1000 + ' s shown (iPhone: the silent switch), not while speaking: ' + r.noStart +
      ', silent-switch hint once and only on iPhone, a setting of this device: ' + r.hint + ', playback mode and the silent clip: ' + r.audio + ', log drawn and cleared: ' + r.log);
  } });
