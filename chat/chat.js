/* Om & Sky Limited — 24/7 chat widget (no dependencies). Talks to the serverless chat endpoint set in window.OMSKY_CHAT.endpoint. */
(function () {
  'use strict';
  var CFG = window.OMSKY_CHAT || {};
  var ENDPOINT = CFG.endpoint || '';
  var PHONE = '07453 278554';
  var state = { step: 'menu', lead: {} };
  var history = [];
  var started = false, busy = false, lastFocus = null, view = 'chat';

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  var ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 5v2h10V9H7zm0 4v2h7v-2H7z"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z"/></svg>';

  // launcher (desktop floating button)
  var launcher = el('button', { type: 'button', 'class': 'oc-launcher', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'oc-panel', 'aria-label': 'Open chat with Om & Sky Limited' });
  launcher.innerHTML = ICON_CHAT + '<span>Chat</span>';

  // mobile bottom bar: add Chat without covering Call / WhatsApp / Get a quote
  var bar = document.querySelector('.mobile-bar');
  var barBtn = null;
  if (bar) {
    barBtn = el('button', { type: 'button', 'class': 'oc-bar-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'oc-panel' });
    barBtn.innerHTML = ICON_CHAT + '<span>Chat</span>';
    bar.appendChild(barBtn);
    bar.classList.add('oc-has-chat');
  }

  var panel = el('div', { id: 'oc-panel', 'class': 'oc-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'oc-title', hidden: '' });
  panel.innerHTML =
    '<div class="oc-head">' +
      '<img src="assets/img/omsky-mark.svg" alt="" width="34" height="34">' +
      '<div class="oc-head-text"><div id="oc-title" class="oc-title">Om &amp; Sky Limited</div><div class="oc-sub"><span class="oc-dot" aria-hidden="true"></span>Online 24/7</div></div>' +
      '<button type="button" class="oc-callback-top">Request a callback</button>' +
      '<button type="button" class="oc-close" aria-label="Close chat">' + ICON_CLOSE + '</button>' +
    '</div>' +
    '<div class="oc-body" id="oc-body">' +
      '<div class="oc-log" role="log" aria-live="polite" aria-relevant="additions"></div>' +
      '<div class="oc-chips" aria-label="Quick replies"></div>' +
      '<div class="oc-extra"></div>' +
    '</div>' +
    '<form class="oc-callback" hidden novalidate>' +
      '<h3>Request a human callback</h3>' +
      '<p class="oc-note">Leave your details and the team will call you back.</p>' +
      '<label>Name *<input name="name" autocomplete="name" required maxlength="120"></label>' +
      '<label>Phone *<input name="phone" type="tel" autocomplete="tel" required maxlength="40"></label>' +
      '<label>Best time to call<input name="bestTime" maxlength="120" placeholder="e.g. weekday evenings"></label>' +
      '<label>Short note<textarea name="notes" rows="2" maxlength="500" placeholder="What is it about?"></textarea></label>' +
      '<label class="oc-consent"><input type="checkbox" name="consent"> <span>I agree that Om &amp; Sky Limited may use these details to contact me about my enquiry. See the <a href="privacy.html#chat" target="_blank" rel="noopener">privacy notice</a>.</span></label>' +
      '<p class="oc-error" role="alert" hidden></p>' +
      '<div class="oc-row"><button type="submit" class="oc-btn oc-btn-gold">Request callback</button><button type="button" class="oc-btn oc-back">Back to chat</button></div>' +
    '</form>' +
    '<form class="oc-input" novalidate>' +
      '<label class="oc-sr" for="oc-text">Your message</label>' +
      '<input id="oc-text" name="message" autocomplete="off" maxlength="800" placeholder="Type your message…">' +
      '<input class="oc-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<button type="submit" class="oc-send" aria-label="Send message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20.5 21.5 12 3 3.5 3 10l12 2-12 2z"/></svg></button>' +
    '</form>' +
    '<div class="oc-foot">AI assistant · answers from our website info · <a href="privacy.html#chat" target="_blank" rel="noopener">Privacy</a> · <a href="tel:07453278554">Call ' + PHONE + '</a></div>';

  document.body.appendChild(launcher);
  document.body.appendChild(panel);

  var log = panel.querySelector('.oc-log');
  var chipsBox = panel.querySelector('.oc-chips');
  var extra = panel.querySelector('.oc-extra');
  var inputForm = panel.querySelector('.oc-input');
  var input = panel.querySelector('#oc-text');
  var hp = panel.querySelector('.oc-hp');
  var cbForm = panel.querySelector('.oc-callback');
  var body = panel.querySelector('.oc-body');
  var closeBtn = panel.querySelector('.oc-close');

  function scrollDown() { body.scrollTop = body.scrollHeight; }
  function bubble(text, who) {
    var b = el('div', { 'class': 'oc-msg oc-' + who });
    b.textContent = text;
    log.appendChild(b);
    scrollDown();
    return b;
  }
  function setChips(list) {
    chipsBox.innerHTML = '';
    (list || []).forEach(function (c) {
      var b = el('button', { type: 'button', 'class': 'oc-chip', text: c });
      b.addEventListener('click', function () { handleChip(c); });
      chipsBox.appendChild(b);
    });
    scrollDown();
  }
  function clearExtra() { extra.innerHTML = ''; }

  function api(payload) {
    payload.website = hp.value || '';
    return fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
  }
  function fail(msg) {
    bubble(msg || 'Sorry, the chat is unavailable right now. Please call ' + PHONE + ' or use WhatsApp.', 'bot');
  }

  function start() {
    if (started) return;
    started = true;
    var typing = bubble('…', 'bot typing');
    api({ action: 'start', state: state }).then(function (j) {
      typing.remove();
      if (j.error) return fail(j.error);
      state = j.state || state;
      bubble(j.reply, 'bot'); history.push({ role: 'assistant', content: j.reply });
      setChips(j.chips);
    }).catch(function () { typing.remove(); started = false; fail(); });
  }

  function handleChip(c) {
    if (/request a callback/i.test(c)) { showCallback(); return; }
    send(c);
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true;
    clearExtra();
    setChips([]);
    bubble(text, 'user');
    history.push({ role: 'user', content: text });
    input.value = '';
    var typing = bubble('…', 'bot typing');
    api({ action: 'message', message: text, state: state, history: history.slice(-16) }).then(function (j) {
      typing.remove(); busy = false;
      if (j.error) { bubble(j.error, 'bot'); return; }
      state = j.state || state;
      bubble(j.reply, 'bot'); history.push({ role: 'assistant', content: j.reply });
      if (j.openCallback) showCallback();
      if (j.showConsent) showConsent(j.summary, state.lead || {});
      else setChips(j.chips);
      input.focus({ preventScroll: true });
    }).catch(function () { typing.remove(); busy = false; fail(); });
  }

  function summaryList(rows) {
    var ul = el('ul', { 'class': 'oc-summary' });
    (rows || []).forEach(function (r) {
      var li = el('li');
      if (Array.isArray(r)) { li.appendChild(el('strong', { text: r[0] + ': ' })); li.appendChild(document.createTextNode(r[1])); }
      else {
        var s = String(r), i = s.indexOf(':');
        if (i > 0) { li.appendChild(el('strong', { text: s.slice(0, i + 1) + ' ' })); li.appendChild(document.createTextNode(s.slice(i + 1).trim())); }
        else li.textContent = s;
      }
      ul.appendChild(li);
    });
    return ul;
  }

  function showConsent(summary, lead) {
    clearExtra();
    var box = el('form', { 'class': 'oc-consent-box', novalidate: '' });
    box.appendChild(el('div', { 'class': 'oc-summary-title', text: 'Your request summary' }));
    box.appendChild(summaryList(summary));
    var lab = el('label', { 'class': 'oc-consent' });
    var cb = el('input', { type: 'checkbox', name: 'consent' });
    var sp = el('span');
    sp.innerHTML = 'I agree that Om &amp; Sky Limited may use these details to contact me about my enquiry. See the <a href="privacy.html#chat" target="_blank" rel="noopener">privacy notice</a>.';
    lab.appendChild(cb); lab.appendChild(sp);
    box.appendChild(lab);
    var err = el('p', { 'class': 'oc-error', role: 'alert', hidden: '' });
    box.appendChild(err);
    var row = el('div', { 'class': 'oc-row' });
    row.appendChild(el('button', { type: 'submit', 'class': 'oc-btn oc-btn-gold', text: 'Send my request' }));
    var edit = el('button', { type: 'button', 'class': 'oc-btn', text: 'Change details' });
    edit.addEventListener('click', function () { clearExtra(); bubble('No problem — tell me what you’d like to change, or type “start over”.', 'bot'); input.focus(); });
    row.appendChild(edit);
    box.appendChild(row);
    box.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!cb.checked) { err.textContent = 'Please tick the consent box so the team can contact you.'; err.hidden = false; cb.focus(); return; }
      var btn = box.querySelector('[type=submit]'); btn.disabled = true;
      api({ action: 'submit_lead', consent: true, lead: lead, state: state }).then(function (j) {
        if (j.error) { err.textContent = j.error; err.hidden = false; btn.disabled = false; return; }
        clearExtra();
        state = j.state || { step: 'done', lead: {} };
        bubble(j.reply, 'bot');
        showResult(j);
      }).catch(function () { btn.disabled = false; fail(); });
    });
    extra.appendChild(box);
    box.scrollIntoView({ block: 'start' });
  }

  function showResult(j) {
    clearExtra();
    var box = el('div', { 'class': 'oc-result' });
    if (j.summary) box.appendChild(summaryList(j.summary));
    var row = el('div', { 'class': 'oc-row' });
    if (j.whatsappUrl) {
      var a = el('a', { 'class': 'oc-btn oc-btn-wa', href: j.whatsappUrl, target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' });
      row.appendChild(a);
    }
    var again = el('button', { type: 'button', 'class': 'oc-btn', text: 'Back to chat' });
    again.addEventListener('click', function () { clearExtra(); setChips(['Get a quote', 'Services', 'Areas we cover', 'Request a callback']); });
    row.appendChild(again);
    box.appendChild(row);
    if (j.emailStatus && j.emailStatus !== 'sent') box.appendChild(el('p', { 'class': 'oc-note', text: 'Email status: ' + (j.emailStatus === 'not_configured' ? 'email not configured (test version)' : 'email could not be sent') }));
    extra.appendChild(box);
    box.scrollIntoView({ block: 'start' });
  }

  function showCallback() {
    view = 'callback';
    body.hidden = true; inputForm.hidden = true;
    cbForm.hidden = false;
    cbForm.querySelector('[name=name]').focus({ preventScroll: true });
  }
  function hideCallback() {
    view = 'chat';
    cbForm.hidden = true;
    body.hidden = false; inputForm.hidden = false;
    input.focus({ preventScroll: true });
  }
  cbForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = cbForm.querySelector('.oc-error');
    var lead = { name: cbForm.name.value.trim(), phone: cbForm.phone.value.trim(), bestTime: cbForm.bestTime.value.trim(), notes: cbForm.notes.value.trim() };
    if (!lead.name || !lead.phone) { err.textContent = 'Please add your name and phone number.'; err.hidden = false; return; }
    if (!cbForm.consent.checked) { err.textContent = 'Please tick the consent box so the team can contact you.'; err.hidden = false; return; }
    err.hidden = true;
    var btn = cbForm.querySelector('[type=submit]'); btn.disabled = true;
    api({ action: 'submit_callback', consent: true, lead: lead, state: state }).then(function (j) {
      btn.disabled = false;
      if (j.error) { err.textContent = j.error; err.hidden = false; return; }
      cbForm.reset();
      hideCallback();
      bubble(j.reply, 'bot');
      setChips([]);
      showResult(j);
    }).catch(function () { btn.disabled = false; err.textContent = 'Sorry, something went wrong. Please call ' + PHONE + '.'; err.hidden = false; });
  });
  cbForm.querySelector('.oc-back').addEventListener('click', hideCallback);
  panel.querySelector('.oc-callback-top').addEventListener('click', showCallback);

  inputForm.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });

  function open() {
    lastFocus = document.activeElement;
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    if (barBtn) barBtn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('oc-open');
    start();
    setTimeout(function () { (view === 'callback' ? cbForm.querySelector('[name=name]') : input).focus({ preventScroll: true }); }, 50);
  }
  function close() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    if (barBtn) barBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('oc-open');
    var back = lastFocus && lastFocus.focus ? lastFocus : launcher;
    if (back.offsetParent === null && barBtn) back = barBtn;
    back.focus({ preventScroll: true });
  }
  function toggle() { if (panel.hidden) open(); else close(); }
  launcher.addEventListener('click', toggle);
  if (barBtn) barBtn.addEventListener('click', toggle);
  closeBtn.addEventListener('click', close);
  panel.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.stopPropagation(); if (view === 'callback') hideCallback(); else close(); }
  });
  // open from links marked data-open-chat
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-open-chat]');
    if (t) { e.preventDefault(); open(); }
  });
})();
