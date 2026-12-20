  /* ---------- study mode: the controls above the card fold away ---------- */
  // #btnFocus (and F) hides the header, the week strip, the practice and deck controls and the Today block, so the
  // card starts at the top. The round bar stays, with today's count and the streak in #focusToday; F, Esc or the
  // button bring the controls back. state.focus is device-only, like the theme.
  function applyFocus() {
    var on = !!state.focus;
    els.app.classList.toggle('study-focus', on);
    els.btnFocus.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.btnFocus.setAttribute('aria-label', on ? 'Leave study mode: show the controls again (F)' : 'Study mode: hide the controls above the card (F)');
    els.btnFocus.title = on ? 'Show the controls (F)' : 'Study mode (F)';
    els.focusToday.hidden = !on;
    renderFocusToday();
  }
  function setFocus(on) {
    state.focus = !!on;
    if (on) closeSuggest(false);
    applyFocus();
    save();
    if (on && !testing) window.scrollTo(0, 0);
    if (!testing) announce(on ? 'Study mode: the controls are hidden. Press F to show them.' : 'The controls are back.');
  }
  function toggleFocus() { setFocus(!state.focus); }
  function renderFocusToday() {
    if (!state.focus) return;
    var n = dayAnswers(dayKey()), s = streak();
    els.focusToday.textContent = '';
    els.focusToday.appendChild(el('b', null, n + '/' + state.goal));
    els.focusToday.appendChild(el('span', 'ft-streak' + (dayActive(dayKey()) ? '' : ' risk'), '🔥' + s));
    els.focusToday.setAttribute('aria-label', n + ' of ' + state.goal + ' today, ' + s + '-day streak');
  }
