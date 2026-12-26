/* VVM LMS - student exam engine: question renderers, exam runner (autosave, recovery, monitoring), result and review.
   ES2018 max, no optional chaining. Talks to the x.* actions of the backend (Exam.gs). */
(function (w) {
  'use strict';
  var h = LMS.h, X = w.VVMX = {};
  var LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  /* ---------------- English / Tamil ---------------- */
  var TXT = {
    en: { start: 'Start', resume: 'Resume', next: 'Next', prev: 'Previous', finish: 'Finish', submit: 'Submit', clear: 'Clear answer', mark: 'Mark for review', unmark: 'Remove mark', timeLeft: 'Time left', question: 'Question', answered: 'Answered', notAnswered: 'Not answered', marked: 'Marked', notVisited: 'Not visited', palette: 'Questions', instructions: 'Instructions', accept: 'I have read and understood the instructions', saved: 'Saved', saving: 'Saving...', offline: 'No connection - answers are kept on this device', check: 'Check answer', hint: 'Hint', review: 'Review answers', done: 'Done', yourScore: 'Your score', correct: 'Correct', wrong: 'Wrong', skipped: 'Skipped', partial: 'Partly correct', timeTaken: 'Time taken', exams: 'Exams', practice: 'Practice', progress: 'My progress', readAloud: 'Read aloud', fullscreen: 'Full screen', typeAnswer: 'Type your answer', choose: 'Choose...', useOrder: 'Use this order', backToFs: 'Return to full screen', backToFsText: 'This exam asks for full screen. Tap the button to continue.', saveQ: 'Save question', savedQ: 'Saved', retryWrong: 'Practise the wrong ones', goBack: 'Go back', confirmSubmit: 'Submit your answers?', lang: 'தமிழ்', selectAll: 'Select all that apply', arrange: 'Put the items in the right order using the arrow buttons', marks: 'marks', mark1: 'mark', negMark: 'wrong answer: -', section: 'Section' },
    ta: { start: 'தொடங்கு', resume: 'தொடரவும்', next: 'அடுத்து', prev: 'முந்தையது', finish: 'முடி', submit: 'சமர்ப்பி', clear: 'பதிலை அழி', mark: 'மறுபார்வைக்குக் குறி', unmark: 'குறியை நீக்கு', timeLeft: 'மீதமுள்ள நேரம்', question: 'கேள்வி', answered: 'பதிலளித்தவை', notAnswered: 'பதிலளிக்காதவை', marked: 'குறிக்கப்பட்டவை', notVisited: 'பார்க்காதவை', palette: 'கேள்விகள்', instructions: 'அறிவுறுத்தல்கள்', accept: 'அறிவுறுத்தல்களைப் படித்துப் புரிந்துகொண்டேன்', saved: 'சேமிக்கப்பட்டது', saving: 'சேமிக்கிறது...', offline: 'இணைப்பு இல்லை - பதில்கள் இந்தச் சாதனத்தில் சேமிக்கப்படுகின்றன', check: 'விடையைச் சரிபார்', hint: 'குறிப்பு', review: 'விடைகளை மீளாய்வு செய்', done: 'முடிந்தது', yourScore: 'உங்கள் மதிப்பெண்', correct: 'சரி', wrong: 'தவறு', skipped: 'விடுபட்டவை', partial: 'பகுதி சரி', timeTaken: 'எடுத்த நேரம்', exams: 'தேர்வுகள்', practice: 'பயிற்சி', progress: 'என் முன்னேற்றம்', readAloud: 'வாசித்துக் காட்டு', fullscreen: 'முழுத்திரை', typeAnswer: 'உங்கள் பதிலை எழுதுங்கள்', choose: 'தேர்ந்தெடுக்கவும்...', useOrder: 'இந்த வரிசையைப் பயன்படுத்து', backToFs: 'முழுத்திரைக்குத் திரும்பு', backToFsText: 'இந்தத் தேர்வு முழுத்திரையைக் கேட்கிறது. தொடர பொத்தானைத் தொடவும்.', saveQ: 'கேள்வியைச் சேமி', savedQ: 'சேமிக்கப்பட்டது', retryWrong: 'தவறானவற்றைப் பயிற்சி செய்', goBack: 'திரும்பு', confirmSubmit: 'உங்கள் பதில்களைச் சமர்ப்பிக்கவா?', lang: 'English', selectAll: 'பொருந்தும் அனைத்தையும் தேர்ந்தெடுக்கவும்', arrange: 'அம்புக்குறி பொத்தான்களால் சரியான வரிசையில் அமைக்கவும்', marks: 'மதிப்பெண்கள்', mark1: 'மதிப்பெண்', negMark: 'தவறான விடைக்கு: -', section: 'பிரிவு' }
  };
  X.lang = function () { return LMS.store.get('lms_lang') === 'ta' ? 'ta' : 'en'; };
  var tr = X.tr = function (k) { return (TXT[X.lang()] || TXT.en)[k] || TXT.en[k] || k; };
  X.toggleLang = function () { LMS.store.set('lms_lang', X.lang() === 'ta' ? 'en' : 'ta'); };

  /* ---------------- small helpers ---------------- */
  function rnd(n) { var s = '', c = 'abcdefghijklmnopqrstuvwxyz0123456789'; for (var i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length)); return s; }
  var memTab = '';
  X.devId = function () { var d = LMS.store.get('lms_dev'); if (!d) { d = 'd' + rnd(14); LMS.store.set('lms_dev', d); } return d; };
  X.tabId = function () { try { var t = w.sessionStorage.getItem('lms_tab'); if (!t) { t = 't' + rnd(12); w.sessionStorage.setItem('lms_tab', t); } return t; } catch (e) { return memTab || (memTab = 't' + rnd(12)); } };
  function fmtClock(sec) { sec = Math.max(0, Math.ceil(sec)); var hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60; return (hh ? hh + ':' + (mm < 10 ? '0' : '') : '') + mm + ':' + (ss < 10 ? '0' : '') + ss; }
  X.fmtClock = fmtClock;
  function fmtDur(sec) { sec = Math.round(sec || 0); var m = Math.floor(sec / 60), s = sec % 60; return m ? m + ' min ' + s + ' s' : s + ' s'; }
  X.fmtDur = fmtDur;
  function speak(text) { try { if (!w.speechSynthesis) return; w.speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(text); u.lang = X.lang() === 'ta' ? 'ta-IN' : 'en-IN'; w.speechSynthesis.speak(u); } catch (e) {} }
  function isEmpty(v) { return v === undefined || v === null || v === '' || (Array.isArray(v) && (!v.length || v.every(function (x) { return x === '' || x === null; }))); }
  function qText(q) { return q.t === 'ar' ? (q.s || '') + ' ' + (q.r || '') : q.q; }
  function zoomImg(src) {
    var z = h('div', { class: 'zoom', onclick: function () { z.parentNode.removeChild(z); } }, h('img', { src: src, alt: 'Picture, enlarged' }));
    document.body.appendChild(z);
  }
  function imgEl(q) {
    if (!q.img) return null;
    return h('div', null, h('img', { class: 'q-img zoomable', src: q.img, alt: q.cap || 'Picture for the question', loading: 'lazy', referrerpolicy: 'no-referrer', onclick: function () { zoomImg(q.img); }, onerror: function (e) { e.target.style.display = 'none'; } }), q.cap ? h('div', { class: 'small muted center', style: 'margin:-6px 0 12px' }, q.cap) : null);
  }
  function marksTag(q) {
    return h('span', null, h('span', { class: 'mk' }, q.m + ' ' + (q.m === 1 ? tr('mark1') : tr('marks'))), q.n ? h('span', { class: 'mk neg' }, tr('negMark') + q.n) : null);
  }

  /* ---------------- question renderers ----------------
     ctx: { get(q), set(q, value), locked(q), good(q) -> {right:[idx..]} | null, redraw() }  value formats are the "display space" used by the server */
  X.renderQuestion = function (q, ctx) {
    var box = h('div'), v = ctx.get(q), lock = ctx.locked(q), fb = ctx.good ? ctx.good(q) : null, i;
    function optBtn(text, oi, on, multi) {
      var cls = 'opt' + (on ? ' on' : '') + (multi ? ' multi' : '');
      if (fb && fb.right) { if (fb.right.indexOf(oi) >= 0) cls += ' right'; else if (on) cls += ' wrong'; }
      return h('button', { type: 'button', class: cls, disabled: lock, 'aria-pressed': on ? 'true' : 'false', onclick: function () { ctx.pick(q, oi); } }, h('span', { class: 'k' }, multi ? (on ? '\u2713' : '') : LET.charAt(oi)), h('span', null, text));
    }
    if (q.t === 'ar') {
      box.appendChild(h('div', { class: 'q-text', style: 'font-size:17px' }, h('b', null, 'Assertion (A): '), q.s));
      box.appendChild(h('div', { class: 'q-text', style: 'font-size:17px' }, h('b', null, 'Reason (R): '), q.r));
    } else if (q.t !== 'fib') box.appendChild(h('div', { class: 'q-text' }, q.q));
    var im = imgEl(q); if (im) box.appendChild(im);
    switch (q.t) {
      case 'mcq': case 'tf': case 'ar':
        q.o.forEach(function (t, oi) { box.appendChild(optBtn(t, oi, v === oi, false)); }); break;
      case 'msq':
        box.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px' }, tr('selectAll')));
        q.o.forEach(function (t, oi) { box.appendChild(optBtn(t, oi, Array.isArray(v) && v.indexOf(oi) >= 0, true)); }); break;
      case 'fib': {
        var parts = String(q.q).split('___'), vals = Array.isArray(v) ? v.slice() : [], p = h('div', { class: 'q-text', style: 'line-height:2.1' });
        for (i = 0; i < parts.length; i++) {
          p.appendChild(document.createTextNode(parts[i]));
          if (i < parts.length - 1) (function (bi) {
            var inp = h('input', { class: 'fib-in', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', disabled: lock, 'aria-label': 'Blank ' + (bi + 1), value: vals[bi] || '', maxlength: 100,
              oninput: function (e) { vals[bi] = e.target.value; var out = []; for (var k = 0; k < parts.length - 1; k++) out.push(vals[k] || ''); ctx.set(q, out.every(function (x) { return x === ''; }) ? '' : out); } });
            p.appendChild(inp);
          })(i);
        }
        box.appendChild(p); break;
      }
      case 'short':
        box.appendChild(h('textarea', { class: 'xin', rows: 3, maxlength: 300, placeholder: tr('typeAnswer'), disabled: lock, value: v || '', oninput: function (e) { ctx.set(q, e.target.value); } })); break;
      case 'num':
        box.appendChild(h('div', { class: 'row' }, h('input', { class: 'xin', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: tr('typeAnswer'), disabled: lock, value: v === undefined || v === null ? '' : v, oninput: function (e) { ctx.set(q, e.target.value); } }), q.unit ? h('span', { class: 'bold', style: 'margin-left:10px' }, q.unit) : null)); break;
      case 'match': {
        var cur = Array.isArray(v) ? v.slice() : [];
        q.o.forEach(function (left, li) {
          var sel = h('select', { disabled: lock, 'aria-label': left, onchange: function (e) { cur[li] = e.target.value === '' ? '' : Number(e.target.value); var out = []; for (var k = 0; k < q.o.length; k++) out.push(cur[k] === undefined ? '' : cur[k]); ctx.set(q, out.every(function (x) { return x === ''; }) ? '' : out); } }, h('option', { value: '' }, tr('choose')));
          q.p.forEach(function (rt, ri) { var op = h('option', { value: String(ri) }, rt); if (cur[li] === ri) op.selected = true; sel.appendChild(op); });
          box.appendChild(h('div', { class: 'mrow' }, h('div', { class: 'l' }, (li + 1) + '. ' + left), sel));
        });
        break;
      }
      case 'order': {
        var seq = Array.isArray(v) && v.length === q.o.length ? v.slice() : null, list = seq || q.o.map(function (_, k) { return k; });
        box.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px' }, tr('arrange')));
        list.forEach(function (oi, pos) {
          box.appendChild(h('div', { class: 'orow' }, h('span', { class: 'n' }, pos + 1), h('span', { class: 'tx' }, q.o[oi]),
            h('button', { type: 'button', 'aria-label': 'Move up', disabled: lock || pos === 0, onclick: function () { var n = list.slice(); n[pos - 1] = list[pos]; n[pos] = list[pos - 1]; ctx.set(q, n); ctx.redraw(); } }, '\u25B2'),
            h('button', { type: 'button', 'aria-label': 'Move down', disabled: lock || pos === list.length - 1, onclick: function () { var n = list.slice(); n[pos + 1] = list[pos]; n[pos] = list[pos + 1]; ctx.set(q, n); ctx.redraw(); } }, '\u25BC')));
        });
        if (!seq && !lock) box.appendChild(h('button', { type: 'button', class: 'btn', onclick: function () { ctx.set(q, list); ctx.redraw(); } }, tr('useOrder')));
        break;
      }
    }
    return box;
  };

  /* ---------------- the exam / practice runner ---------------- */
  X.run = function (d, opts) {
    opts = opts || {};
    var Q = d.questions, byId = {}, practice = d.mode === 'practice', sec = (d.cfg && d.cfg.sec) || {}, monitored = !practice && d.mode === 'exam';
    Q.forEach(function (q, i) { byId[q.id] = i; });
    var gmap = {}; (d.groups || []).forEach(function (g) { gmap[g.id] = g; });
    var key = 'ex:' + d.attemptId, local = LMS.store.json(key) || {};
    var ans = {}, rv = {}, vis = {}, evq = Array.isArray(local.evq) ? local.evq : [], seq = local.seq || 0, idx = 0, ver = 0, sentVer = 0, k;
    var fb = {}, hints = {}, sessId = d.session, offset = d.serverNow - Date.now(), endsAt = d.endsAt || 0;
    var closed = false, submitting = false, finished = false, syncing = false, failN = 0, syncTimer = null, tickTimer = null, wake = null, cn = 0, cidBase = d.attemptId.slice(-5) + rnd(3), lastSaved = Date.now(), conn = 'ok';
    var fsWanted = !!(sec.fs && monitored && document.documentElement.requestFullscreen), warned = 0;
    for (k in (d.saved && d.saved.ans) || {}) ans[k] = d.saved.ans[k];
    if (local.attemptId === d.attemptId) { for (k in (local.ans || {})) ans[k] = local.ans[k]; }
    ((d.saved && d.saved.rv) || []).concat(local.attemptId === d.attemptId ? (local.rv || []) : []).forEach(function (x) { rv[x] = 1; });
    idx = Math.max(0, Math.min(Q.length - 1, (local.attemptId === d.attemptId && local.cur !== undefined ? local.cur : (d.saved && d.saved.cur)) || 0));
    vis[Q[idx].id] = 1; if (local.vis) for (k in local.vis) vis[k] = 1;
    Object.keys(ans).forEach(function (a) { vis[a] = 1; });
    if (!practice) LMS.store.setJson('ex:active', { attemptId: d.attemptId, quizId: d.quizId, title: d.title, uid: opts.uid || '', at: Date.now() });

    function persist() { LMS.store.setJson(key, { attemptId: d.attemptId, ans: ans, rv: Object.keys(rv).map(Number), vis: vis, cur: idx, evq: evq, seq: seq }); }

    /* ---- screen ---- */
    var timerEl = h('div', { class: 'timer', role: 'timer', 'aria-label': tr('timeLeft') }), connEl = h('div', { class: 'conn' }), bar = h('i'), body = h('div', { class: 'xr-body' }), secBar = h('div', { class: 'xr-secs' });
    var warnEl = h('div', { class: 'warnbar hide', role: 'alert' }), prevB = h('button', { class: 'btn', type: 'button', onclick: function () { go(idx - 1); } }, tr('prev'));
    var markB = h('button', { class: 'btn', type: 'button', onclick: toggleMark }, tr('mark')), clearB = h('button', { class: 'btn', type: 'button', onclick: function () { setAns(Q[idx], ''); draw(); } }, tr('clear'));
    var nextB = h('button', { class: 'btn primary', type: 'button', onclick: function () { if (idx < Q.length - 1) go(idx + 1); else confirmSubmit(); } }, tr('next'));
    var checkB = h('button', { class: 'btn primary', type: 'button', onclick: checkNow }, tr('check'));
    var langB = h('button', { class: 'ib', type: 'button', onclick: function () { X.toggleLang(); redrawAll(); } }, tr('lang'));
    var screen = h('div', { class: 'xr' + (LMS.store.get('lms_big') === '1' ? ' fs-lg' : ''), role: 'main' },
      h('div', { class: 'xr-top' },
        h('div', { class: 'row' }, LMS.logoEl ? LMS.logoEl() : null, h('div', { class: 't' }, d.title), d.endsAt ? timerEl : null,
          h('button', { class: 'ib', type: 'button', 'aria-label': tr('palette'), onclick: openPalette }, '\u2630')),
        h('div', { class: 'row', style: 'margin-top:8px' }, connEl, h('div', { class: 'grow' }),
          w.speechSynthesis ? h('button', { class: 'ib', type: 'button', 'aria-label': tr('readAloud'), onclick: function () { var q = Q[idx]; speak(qText(q) + (q.o && (q.t === 'mcq' || q.t === 'msq') ? '. ' + q.o.map(function (t, i) { return 'Option ' + LET.charAt(i) + '. ' + t; }).join('. ') : '')); } }, '\uD83D\uDD0A') : null,
          h('button', { class: 'ib', type: 'button', 'aria-label': 'Text size', onclick: function () { var on = LMS.store.get('lms_big') === '1'; LMS.store.set('lms_big', on ? '0' : '1'); screen.classList.toggle('fs-lg', !on); } }, 'A\u207A'),
          fsWanted ? h('button', { class: 'ib', type: 'button', 'aria-label': tr('fullscreen'), onclick: enterFs }, '\u26F6') : null,
          langB),
        h('div', { class: 'progress', style: 'margin-top:8px;background:rgba(255,255,255,.22);height:5px' }, bar)),
      secBar, warnEl, body,
      h('div', { class: 'xr-foot' }, h('div', { class: 'btns' }, prevB, practice ? null : markB, practice ? checkB : clearB, nextB)));
    document.body.appendChild(screen); document.body.classList.add('noscroll');

    /* ---- answers ---- */
    function getAns(q) { return ans[q.id]; }
    function lockedQ(q) { return !!fb[q.id] || finished; }
    function setAns(q, v) {
      if (isEmpty(v)) { if (ans[q.id] === undefined) return; delete ans[q.id]; } else ans[q.id] = v;
      ver++; persist(); schedule(); paintMeta();
    }
    function pick(q, oi) {
      var v = ans[q.id];
      if (q.t === 'msq') { var a = Array.isArray(v) ? v.slice() : [], p = a.indexOf(oi); if (p >= 0) a.splice(p, 1); else a.push(oi); a.sort(function (x, y) { return x - y; }); setAns(q, a); }
      else setAns(q, oi);
      draw(true);
    }
    var qctx = { get: getAns, set: function (q, v) { setAns(q, v); if (!practice) return; }, locked: lockedQ, pick: pick, redraw: function () { draw(true); },
      good: function (q) { var f = fb[q.id]; return f && f.good ? { right: f.good } : null; } };

    function toggleMark() { var id = Q[idx].id; if (rv[id]) delete rv[id]; else rv[id] = 1; ver++; persist(); schedule(); draw(true); }

    /* ---- drawing ---- */
    function secOf(i) { return Q[i].sc || ''; }
    function drawSecs() {
      LMS.clear(secBar);
      if (!d.sections || !d.sections.length) { secBar.classList.add('hide'); return; }
      secBar.classList.remove('hide');
      d.sections.forEach(function (s) { secBar.appendChild(h('button', { type: 'button', class: secOf(idx) === s ? 'on' : '', onclick: function () { for (var i = 0; i < Q.length; i++) if (secOf(i) === s) return go(i); } }, s)); });
    }
    function state(i) { var id = Q[i].id; return { ans: !isEmpty(ans[id]), mrk: !!rv[id], vis: !!vis[id] }; }
    function counts() { var a = 0, m = 0, n = 0, by = {}; Q.forEach(function (q, i) { var s = state(i), sc = q.sc || ''; by[sc] = by[sc] || { a: 0, n: 0, m: 0, t: 0 }; by[sc].t++; if (s.ans) { a++; by[sc].a++; } else { n++; by[sc].n++; } if (s.mrk) { m++; by[sc].m++; } }); return { a: a, m: m, n: n, by: by }; }
    function paintMeta() {
      bar.style.width = Math.round(counts().a * 100 / Q.length) + '%';
      var ok = failN === 0;
      connEl.className = 'conn' + (ok ? '' : ' off');
      LMS.clear(connEl); connEl.appendChild(h('i')); connEl.appendChild(document.createTextNode(ok ? (practice ? '' : (ver === sentVer ? tr('saved') : tr('saving'))) : tr('offline')));
    }
    function draw(keepScroll) {
      var q = Q[idx], st = state(idx), g = q.g ? gmap[q.g] : null, sTop = body.scrollTop;
      vis[q.id] = 1; LMS.clear(body);
      var split = h('div', { class: g ? 'xr-split' : '' }), col = h('div', { class: 'xr-qcol' });
      if (g) split.appendChild(h('div', { class: 'xr-pass' }, g.title ? h('b', null, g.title) : null, g.text, g.img ? h('img', { class: 'q-img zoomable', src: g.img, alt: '', style: 'margin-top:8px', referrerpolicy: 'no-referrer', onclick: function () { zoomImg(g.img); } }) : null));
      col.appendChild(h('div', { class: 'xr-meta' }, h('span', null, tr('question') + ' ' + (idx + 1) + ' / ' + Q.length + (q.sc ? '  \u00B7  ' + q.sc : '')), marksTag(q)));
      col.appendChild(X.renderQuestion(q, qctx));
      var f = fb[q.id];
      if (f) col.appendChild(h('div', { class: 'fb ' + (f.st === 'c' ? 'ok' : f.st === 'p' ? 'part' : 'no') }, h('b', null, f.st === 'c' ? tr('correct') + ' (+' + f.e + ')' : f.st === 'p' ? tr('partial') + ' (+' + f.e + ')' : tr('wrong')), f.st !== 'c' ? h('div', null, 'Answer: ' + f.answer) : null, f.explain ? h('div', { class: 'e' }, f.explain) : null));
      if (hints[q.id]) col.appendChild(h('div', { class: 'fb part' }, '\uD83D\uDCA1 ' + hints[q.id]));
      if (practice) {
        var row = h('div', { class: 'row wrap', style: 'margin-top:6px' });
        if (d.cfg && d.cfg.hints && q.hn && !fb[q.id]) row.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { LMS.call('x.hint', { attemptId: d.attemptId, qid: q.id }).then(function (r) { hints[q.id] = r.hint; draw(true); }, LMS.fail); } }, '\uD83D\uDCA1 ' + tr('hint')));
        row.appendChild(h('button', { class: 'btn sm', type: 'button', style: 'margin-left:8px', onclick: function () { LMS.call('x.bookmark', { attemptId: d.attemptId, qid: q.id }).then(function (r) { LMS.toast(r.on ? tr('savedQ') : 'Removed', 'ok'); }, LMS.fail); } }, '\u2606 ' + tr('saveQ')));
        if (!isEmpty(ans[q.id]) && !fb[q.id]) { row.appendChild(h('button', { class: 'btn sm', type: 'button', style: 'margin-left:8px', onclick: function () { setAns(q, ''); draw(true); } }, tr('clear'))); }
        col.appendChild(row);
      }
      split.appendChild(col); body.appendChild(h('div', { class: 'xr-in' + (g ? ' has-pass' : '') }, split));
      markB.textContent = rv[q.id] ? tr('unmark') : tr('mark'); markB.classList.toggle('on', !!rv[q.id]);
      prevB.disabled = idx === 0; nextB.textContent = idx === Q.length - 1 ? tr('finish') : tr('next');
      if (practice) { checkB.classList.toggle('hide', !(d.cfg && d.cfg.fb === 'immediate') || !!fb[q.id] || isEmpty(ans[q.id])); clearB.classList.add('hide'); }
      drawSecs(); paintMeta(); if (keepScroll) body.scrollTop = sTop; else body.scrollTop = 0;
      void st;
    }
    function redrawAll() { langB.textContent = tr('lang'); prevB.textContent = tr('prev'); clearB.textContent = tr('clear'); checkB.textContent = tr('check'); draw(true); }
    function go(i) { if (i < 0 || i >= Q.length) return; idx = i; persist(); schedule(); draw(); }

    function checkNow() {
      var q = Q[idx]; if (isEmpty(ans[q.id]) || fb[q.id]) return;
      LMS.busy(checkB, LMS.call('x.check', { attemptId: d.attemptId, sess: sessId, qid: q.id, resp: ans[q.id] })).then(function (r) {
        if (r.superseded) return supersededWall();
        fb[q.id] = { st: r.st, e: r.e, answer: r.answer, explain: r.explain, good: r.good }; draw(true);
      }, LMS.fail);
    }

    function openPalette() {
      var c = counts(), m;
      var body2 = h('div', null, h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--ok);border-color:var(--ok)' }), tr('answered') + ' ' + c.a), h('span', null, h('i', { style: 'border-color:var(--bad)' }), tr('notAnswered') + ' ' + c.n), practice ? null : h('span', null, h('i', { style: 'background:#6d3fc0;border-color:#6d3fc0' }), tr('marked') + ' ' + c.m)));
      var groups = d.sections && d.sections.length ? d.sections : [''];
      groups.forEach(function (s) {
        var pal = h('div', { class: 'pal' });
        Q.forEach(function (q, i) { if ((q.sc || '') !== s && d.sections && d.sections.length) return; var st = state(i); pal.appendChild(h('b', { class: (st.ans ? 'ans ' : st.vis ? 'vis ' : '') + (st.mrk ? 'mrk ' : '') + (i === idx ? 'cur' : ''), role: 'button', tabindex: 0, onclick: function () { m.close(); go(i); } }, i + 1)); });
        if (s) body2.appendChild(h('div', { class: 'bold', style: 'margin:10px 0 2px' }, s)); body2.appendChild(pal);
      });
      m = LMS.sheet({ title: tr('palette'), body: body2, footer: [h('button', { class: 'btn primary', onclick: function () { m.close(); confirmSubmit(); } }, tr('submit'))] });
    }

    /* ---- clock ---- */
    function nowS() { return Date.now() + offset; }
    function tick() {
      if (!endsAt || finished) return;
      var left = (endsAt - nowS()) / 1000;
      timerEl.textContent = fmtClock(left); timerEl.classList.toggle('low', left < 300);
      if (left <= 0 && !submitting) doSubmit(true);
    }

    /* ---- autosave ---- */
    function fullAns() { var o = { __full: true }, k2; for (k2 in ans) o[k2] = ans[k2]; return o; }
    function schedule() { if (practice) { return; } clearTimeout(syncTimer); syncTimer = setTimeout(function () { sync(); }, 1500); }
    function sync() {
      if (syncing || submitting || finished) return Promise.resolve();
      syncing = true; var sv = ver, sent = evq.slice(0, 25);
      return LMS.call('x.sync', { attemptId: d.attemptId, sess: sessId, seq: ++seq, ans: fullAns(), rv: Object.keys(rv).map(Number), cur: idx, ev: sent }).then(function (r) {
        syncing = false; failN = 0; offset = r.t - Date.now(); if (r.end) endsAt = r.end;
        if (r.superseded) return supersededWall();
        sentVer = Math.max(sentVer, sv);
        if (r.ack && r.ack.length) { evq = evq.filter(function (e) { return r.ack.indexOf(e.cid) < 0; }); }
        persist(); paintMeta();
        if (r.done) { return finish(r); }
        if (r.warn) showWarn(r.warn);
      }, function (e) {
        syncing = false; failN++; seq--; paintMeta();
        if (e.code === 'auth') { LMS.toast('Your login expired. Your answers are saved on this device.', 'bad'); }
      });
    }
    function showWarn(wn) {
      warned++; warnEl.textContent = wn.msg; warnEl.classList.remove('hide'); setTimeout(function () { warnEl.classList.add('hide'); }, 12000);
      if (wn.level >= 2) wall(wn.level >= 3 ? 'Please stay on the exam page' : 'A reminder', wn.msg, tr('done'));
    }
    function wall(title, text, label, fn) {
      var el = h('div', { class: 'xr-wall', role: 'alertdialog' }, h('h2', null, title), h('p', null, text), label ? h('button', { class: 'btn primary mt', onclick: function () { if (el.parentNode) el.parentNode.removeChild(el); if (fn) fn(); } }, label) : null);
      screen.appendChild(el); return el;
    }
    function supersededWall() { finished = true; clearInterval(tickTimer); clearTimeout(syncTimer); wall('Open on another device', 'This exam was opened on another device or tab, so this one has been paused to keep your answers safe. Use the other one, or close that one and reopen the exam here.', 'Close this screen', function () { cleanup(); if (opts.onExit) opts.onExit(); }); }

    /* ---- security monitoring (records only; never changes marks) ---- */
    function ev(type) {
      if (!monitored || finished || submitting) return;
      evq.push({ type: type, cid: cidBase + (++cn).toString(36), ts: nowS() }); if (evq.length > 100) evq.shift(); persist(); schedule();
    }
    var fsWall = null;
    function inFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
    function enterFs() { try { var el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); } catch (e) {} }
    var L = {
      vis: function () { if (document.hidden) ev('tab_hidden'); },
      blur: function () { ev('blur'); },
      fs: function () { if (!fsWanted || finished) return; if (!inFs()) { ev('fs_exit'); if (!fsWall) { fsWall = wall(tr('backToFs'), tr('backToFsText'), tr('backToFs'), function () { fsWall = null; enterFs(); }); } } else if (fsWall) { if (fsWall.parentNode) fsWall.parentNode.removeChild(fsWall); fsWall = null; } },
      hide: function () { ev('nav_away'); persist(); },
      unload: function (e) { if (finished) return; e.preventDefault(); e.returnValue = ''; return ''; },
      off: function () { ev('disconnect'); failN = failN || 1; paintMeta(); },
      on: function () { ev('reconnect'); failN = 0; paintMeta(); sync(); }
    };
    document.addEventListener('visibilitychange', L.vis); w.addEventListener('blur', L.blur); document.addEventListener('fullscreenchange', L.fs); document.addEventListener('webkitfullscreenchange', L.fs);
    w.addEventListener('pagehide', L.hide); w.addEventListener('beforeunload', L.unload); w.addEventListener('offline', L.off); w.addEventListener('online', L.on);
    try { if (navigator.wakeLock && !practice) navigator.wakeLock.request('screen').then(function (s) { wake = s; }, function () {}); } catch (e) {}

    /* ---- submit ---- */
    function confirmSubmit() {
      var c = counts(), m, rows = h('div');
      Object.keys(c.by).forEach(function (s) { var b = c.by[s]; rows.appendChild(h('div', { class: 'kv' }, h('span', null, s || tr('question') + 's'), h('b', null, b.a + ' / ' + b.t + (b.m ? '  \u00B7  ' + b.m + ' ' + tr('marked').toLowerCase() : '')))); });
      var body2 = h('div', null, h('div', { class: 'card flat' }, rows), c.n ? h('div', { class: 'notice mt-s' }, c.n + ' ' + tr('notAnswered').toLowerCase() + (c.m ? ', ' + c.m + ' ' + tr('marked').toLowerCase() : '') + '.') : null, h('p', { class: 'muted small mt-s' }, practice ? '' : 'You cannot change your answers after you submit.'));
      m = LMS.sheet({ title: tr('confirmSubmit'), body: body2, footer: [h('button', { class: 'btn', onclick: function () { m.close(); } }, tr('goBack')), h('button', { class: 'btn primary', onclick: function () { m.close(); doSubmit(false); } }, tr('submit'))] });
    }
    var overlay = null;
    function doSubmit(auto) {
      if (submitting || finished) return; submitting = true; clearTimeout(syncTimer);
      var msg = h('div', { class: 'muted' }, auto ? 'Time is up - submitting your answers...' : 'Submitting...'), retryB = h('button', { class: 'btn primary hide mt', type: 'button', onclick: function () { retryB.classList.add('hide'); attempt(0); } }, 'Try again');
      overlay = h('div', { class: 'xr-wall' }, LMS.spinner(), msg, retryB); screen.appendChild(overlay);
      function attempt(n) {
        var finalSync = LMS.call('x.sync', { attemptId: d.attemptId, sess: sessId, seq: ++seq, ans: fullAns(), rv: Object.keys(rv).map(Number), cur: idx, ev: [] }).then(function (r) { if (r.superseded) throw LMS.mkErr('superseded', 'session'); return r; }, function (e) { if (e.code === 'session') throw e; seq--; return null; });
        finalSync.then(function () {
          return LMS.call('x.submit', { attemptId: d.attemptId, sess: sessId, ans: ans, rv: Object.keys(rv).map(Number), ev: evq.slice(0, 40) });
        }).then(function (r) { finish(r); }, function (e) {
          if (e.code === 'session') { submitting = false; if (overlay.parentNode) overlay.parentNode.removeChild(overlay); return supersededWall(); }
          if (e.code === 'net' || e.code === 'busy' || e.code === 'server') {
            msg.textContent = 'No connection. Your answers are safe on this device. Trying again...';
            if (n < 5 || auto) setTimeout(function () { attempt(n + 1); }, Math.min(15000, 2500 + n * 2500)); else retryB.classList.remove('hide');
            return;
          }
          submitting = false; if (overlay.parentNode) overlay.parentNode.removeChild(overlay); LMS.fail(e);
          if (auto) { setTimeout(function () { doSubmit(true); }, 5000); }
        });
      }
      attempt(0);
    }
    function finish(r) {
      if (closed) return; closed = true;
      finished = true; clearInterval(tickTimer); clearTimeout(syncTimer);
      if (r.done && !r.attemptId) {                                   // ended by timeout / security on the server: fetch the stored result
        LMS.call('x.result', { attemptId: d.attemptId }).then(function (rr) { cleanup(); X.showResult(rr, { onExit: opts.onExit, note: r.msg }); }, function () { cleanup(); LMS.toast('Your exam was submitted.', 'ok'); if (opts.onExit) opts.onExit(); });
        return;
      }
      cleanup(); X.showResult(r, { onExit: opts.onExit });
    }
    function cleanup() {
      clearInterval(tickTimer); clearTimeout(syncTimer);
      document.removeEventListener('visibilitychange', L.vis); w.removeEventListener('blur', L.blur); document.removeEventListener('fullscreenchange', L.fs); document.removeEventListener('webkitfullscreenchange', L.fs);
      w.removeEventListener('pagehide', L.hide); w.removeEventListener('beforeunload', L.unload); w.removeEventListener('offline', L.off); w.removeEventListener('online', L.on);
      try { if (wake) wake.release(); } catch (e) {}
      try { if (inFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {}
      LMS.store.del(key); var act = LMS.store.json('ex:active'); if (act && act.attemptId === d.attemptId) LMS.store.del('ex:active');
      if (screen.parentNode) screen.parentNode.removeChild(screen); document.body.classList.remove('noscroll');
    }

    /* ---- go ---- */
    draw(); tick(); if (endsAt) tickTimer = setInterval(tick, 500);
    if (!practice) { setInterval0(); }
    function setInterval0() { var hb = setInterval(function () { if (finished) return clearInterval(hb); sync(); }, 15000); }
    if (d.resumed) { LMS.toast('Welcome back. Your saved answers are restored.', 'ok'); if (!practice) { ver++; sync(); } }
    if (d.wn && d.cfg && d.cfg.sec && d.cfg.sec.show) { warnEl.textContent = 'Reminder: leaving the exam page is recorded for your teacher.'; warnEl.classList.remove('hide'); setTimeout(function () { warnEl.classList.add('hide'); }, 8000); }
    if (fsWanted && !inFs()) enterFs();
    return { close: cleanup };
  };

  /* ---------------- result ---------------- */
  X.showResult = function (r, opts) {
    opts = opts || {};
    var screen = h('div', { class: 'xr' }), done = function () { if (screen.parentNode) screen.parentNode.removeChild(screen); document.body.classList.remove('noscroll'); if (opts.onExit) opts.onExit(); };
    var inner = h('div', { class: 'xr-in center', style: 'padding-top:20px' });
    inner.appendChild(LMS.logoEl ? LMS.logoEl('big') : null);
    inner.appendChild(h('h2', { style: 'margin:10px 0 4px' }, r.title || 'Result'));
    if (opts.note || r.msg) inner.appendChild(h('div', { class: 'notice mt-s' }, opts.note || r.msg));
    if (r.late) inner.appendChild(h('div', { class: 'notice mt-s' }, 'This was submitted after the time limit. Your teacher can see this.'));
    if (r.hidden) {
      inner.appendChild(h('div', { class: 'card mt' }, h('div', { style: 'font-size:34px' }, '\u2705'), h('p', { class: 'bold' }, 'Submitted'), h('p', { class: 'muted' }, r.msg || 'Your answers are saved.')));
    } else {
      var pct = r.pct;
      inner.appendChild(h('div', { class: 'score-ring mt' }, h('div', { class: 'n' }, r.score), h('div', { class: 'o' }, 'out of ' + r.total + '  \u00B7  ' + pct + '%')));
      if (r.pass !== null && r.pass !== undefined) inner.appendChild(h('div', { class: 'bold', style: 'font-size:17px' }, r.pass ? 'You reached the pass mark (' + r.passMarks + ').' : 'Pass mark is ' + r.passMarks + '. Keep practising - you can improve.'));
      if (r.provisional) inner.appendChild(h('div', { class: 'notice mt-s' }, 'Some written answers are still to be marked by your teacher, so this score may change.'));
      inner.appendChild(h('div', { class: 'tile-row mt' }, [[r.correct, tr('correct')], [r.wrong, tr('wrong')], [r.partial, tr('partial')], [r.skipped, tr('skipped')]].map(function (t) { return h('div', { class: 'tile' }, h('div', { class: 'n' }, t[0] || 0), h('div', { class: 'l' }, t[1])); })));
      if (r.timeSec) inner.appendChild(h('p', { class: 'muted small' }, tr('timeTaken') + ': ' + fmtDur(r.timeSec)));
    }
    var foot = h('div', { class: 'btns' });
    if (r.canReview) foot.appendChild(h('button', { class: 'btn', onclick: function () { X.review(r.attemptId); } }, tr('review')));
    if (r.canRetry) foot.appendChild(h('button', { class: 'btn', onclick: function () { LMS.call('x.practiceStart', { retry: r.attemptId }).then(function (d2) { done(); X.run(d2, opts.runOpts || {}); }, LMS.fail); } }, tr('retryWrong')));
    foot.appendChild(h('button', { class: 'btn primary', onclick: done }, tr('done')));
    screen.appendChild(h('div', { class: 'xr-body' }, inner)); screen.appendChild(h('div', { class: 'xr-foot' }, foot));
    document.body.appendChild(screen); document.body.classList.add('noscroll');
  };

  /* ---------------- review ---------------- */
  X.review = function (attemptId) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: tr('review'), body: body, wide: true });
    LMS.call('x.review', { attemptId: attemptId }).then(function (r) {
      var filter = 'all', list = h('div');
      function draw() {
        LMS.clear(list);
        r.questions.forEach(function (q, i) {
          if (filter === 'wrong' && q.st !== 'w' && q.st !== 'p') return; if (filter === 'skip' && q.st !== 's') return;
          var g = q.g ? (r.groups || []).filter(function (x) { return x.id === q.g; })[0] : null;
          var card = h('div', { class: 'card rev' }, h('div', { class: 'xr-meta' }, h('span', null, tr('question') + ' ' + (i + 1)), h('span', { class: 'badge ' + (q.st === 'c' ? 'ok' : q.st === 'w' ? 'bad' : q.st === 'p' ? 'warn' : '') }, (q.st === 'c' ? tr('correct') : q.st === 'w' ? tr('wrong') : q.st === 'p' ? tr('partial') : q.st === 'm' ? 'Teacher will mark' : tr('skipped')) + '  ' + q.earned + '/' + q.m)));
          if (g) card.appendChild(h('div', { class: 'xr-pass' }, g.title ? h('b', null, g.title) : null, g.text));
          if (q.t === 'ar') { card.appendChild(h('div', { class: 'q-text', style: 'font-size:16px' }, 'A: ' + q.s)); card.appendChild(h('div', { class: 'q-text', style: 'font-size:16px' }, 'R: ' + q.r)); } else card.appendChild(h('div', { class: 'q-text', style: 'font-size:16px' }, q.q));
          if (q.img) card.appendChild(h('img', { class: 'q-img', src: q.img, alt: '', referrerpolicy: 'no-referrer' }));
          var opts2 = q.t === 'tf' ? ['True', 'False'] : q.t === 'ar' ? ['Both A and R are true, and R explains A', 'Both A and R are true, but R does not explain A', 'A is true, but R is false', 'A is false, but R is true'] : q.o;
          if (q.t === 'mcq' || q.t === 'tf' || q.t === 'ar' || q.t === 'msq') {
            var right = q.t === 'msq' ? q.ai : [q.ai], mine = q.t === 'msq' ? (q.yi || []) : (q.yi === null || q.yi === undefined ? [] : [q.yi]);
            (q.t === 'ar' ? opts2 : opts2).forEach(function (t, oi) { var isR = right.indexOf(oi) >= 0, isM = mine.indexOf(oi) >= 0; card.appendChild(h('div', { class: 'opt ' + (isR ? (isM ? 'right' : 'miss') : isM ? 'wrong' : '') }, h('span', { class: 'k' }, LET.charAt(oi)), h('span', null, t + (isM ? '   (' + 'your answer' + ')' : '')))); });
          } else {
            card.appendChild(h('div', { class: 'opt ' + (q.st === 'c' ? 'right' : q.st === 'p' ? '' : q.st === 's' ? '' : 'wrong') }, h('span', null, 'Your answer: ' + (q.yours || '(blank)'))));
            card.appendChild(h('div', { class: 'opt miss' }, h('span', null, 'Correct answer: ' + q.correct)));
          }
          if (q.e) card.appendChild(h('div', { class: 'fb part' }, h('div', { class: 'e' }, q.e)));
          card.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function (e) { var b = e.currentTarget; LMS.call('x.bookmark', { attemptId: attemptId, qid: q.id }).then(function (x) { b.textContent = (x.on ? '\u2605 ' + tr('savedQ') : '\u2606 ' + tr('saveQ')); }, LMS.fail); } }, '\u2606 ' + tr('saveQ')));
          list.appendChild(card);
        });
        if (!list.firstChild) list.appendChild(LMS.empty('Nothing here', 'No questions match this filter.', 'check'));
      }
      LMS.clear(body);
      body.appendChild(h('div', { class: 'card flat center mb' }, h('div', { class: 'muted small' }, r.title), h('b', { style: 'font-size:22px' }, r.score + ' / ' + r.total)));
      var chips = h('div');
      [['all', 'All'], ['wrong', tr('wrong')], ['skip', tr('skipped')]].forEach(function (f) { var c = h('button', { class: 'chip' + (f[0] === filter ? ' on' : ''), type: 'button', onclick: function () { filter = f[0]; [].forEach.call(chips.children, function (x) { x.classList.remove('on'); }); c.classList.add('on'); draw(); } }, f[1]); chips.appendChild(c); });
      body.appendChild(chips); body.appendChild(list); draw();
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ---------------- print helper (certificates etc.) ---------------- */
  X.printNode = function (node) {
    var sheet = h('div', { class: 'printsheet' }, node);
    document.body.appendChild(sheet); document.body.classList.add('printing');
    var clean = function () { document.body.classList.remove('printing'); if (sheet.parentNode) sheet.parentNode.removeChild(sheet); w.removeEventListener('afterprint', clean); };
    w.addEventListener('afterprint', clean); setTimeout(function () { try { w.print(); } catch (e) {} setTimeout(clean, 4000); }, 150);
  };
})(window);
