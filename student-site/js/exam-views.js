/* VVM LMS - student screens around exams: list, instructions, practice builder, competition, progress, notifications.
   Needs exam-core.js (window.VVMX) and the host helpers passed to VVMX.view(). ES2018 max. */
(function (w) {
  'use strict';
  var h = LMS.h, X = w.VVMX, tr = X.tr, H = null;

  function user() { return H && H.user ? H.user() : null; }
  function reload() { if (H && H.reload) H.reload(); }
  function badgeFor(q) {
    if (q.inProgress) return LMS.badge('In progress', 'warn');
    if (q.status === 'upcoming') return LMS.badge('Opens ' + LMS.fmtDT(q.openFrom), 'info');
    if (q.mode === 'practice') return LMS.badge(q.status === 'closed' ? 'Closed' : 'Practice', q.status === 'closed' ? 'bad' : 'ok');
    if (q.best) return LMS.badge(q.best.score + ' / ' + q.best.total, 'ok');
    if (q.last && !q.last.visible) return LMS.badge('Submitted', 'info');
    if (q.status === 'closed') return LMS.badge('Closed', 'bad');
    return LMS.badge(q.mode === 'competition' ? 'Live quiz' : 'Open', 'ok');
  }
  function item(q, ic) {
    var sub = [q.subject, q.mode === 'competition' ? 'Competition' : q.questions + ' questions', q.minutes ? q.minutes + ' min' : (q.mode === 'exam' ? 'No time limit' : '')].filter(Boolean).join(' - ');
    return h('div', { class: 'item', role: 'button', tabindex: 0, onclick: function () { open(q); } }, h('div', { class: 'ic' }, ic), h('div', { class: 'body' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, sub)), h('div', { class: 'end' }, badgeFor(q)));
  }

  /* ================= main view ================= */
  X.view = function (box, host) {
    H = host; var tab = X.tab || 'exams';
    var head = H.pageHead('Quizzes'); box.appendChild(head);
    var top = h('div', { class: 'row', style: 'margin-bottom:10px' }), holder = h('div');
    var seg = h('div', { class: 'seg', role: 'tablist' });
    [['exams', tr('exams')], ['practice', tr('practice')], ['progress', tr('progress')]].forEach(function (t) { seg.appendChild(h('button', { type: 'button', role: 'tab', class: tab === t[0] ? 'on' : '', onclick: function () { X.tab = t[0]; reload(); } }, t[1])); });
    top.appendChild(h('div', { class: 'grow' }));
    top.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { X.toggleLang(); reload(); } }, tr('lang')));
    top.appendChild(h('button', { class: 'btn sm', type: 'button', style: 'margin-left:8px', 'aria-label': 'Notifications', onclick: notifs }, LMS.icon('bell', 16), unreadDot()));
    box.appendChild(top); box.appendChild(seg); box.appendChild(holder);
    if (tab === 'exams') examsTab(holder); else if (tab === 'practice') practiceTab(holder); else progressTab(holder);
  };
  var unread = 0;
  function unreadDot() { return h('span', { id: 'xn-dot', class: unread ? 'badge bad' : 'hide', style: 'margin-left:6px' }, unread || ''); }

  function examsTab(holder) {
    H.loadInto(holder, 'xlist', 'x.list', {}, function (list, el) {
      var ex = list.filter(function (q) { return q.mode !== 'practice'; });
      el.className = 'list-grid';
      var resume = ex.filter(function (q) { return q.inProgress; });
      resume.forEach(function (q) { el.appendChild(h('div', { class: 'notice', style: 'grid-column:1/-1' }, h('b', null, 'You have an exam in progress: ' + q.title), h('div', { class: 'mt-s' }, h('button', { class: 'btn primary sm', type: 'button', onclick: function () { begin(q.id, false, q); } }, tr('resume'))))); });
      if (!ex.length) { el.appendChild(LMS.empty('No exams yet', 'New exams and quizzes will show up here.', 'quiz')); return; }
      var open2 = ex.filter(function (q) { return (q.status === 'open' || q.inProgress) && !q.last; }), rest = ex.filter(function (q) { return open2.indexOf(q) < 0; });
      if (open2.length) el.appendChild(h('div', { class: 'section-title', style: 'margin-top:4px' }, h('h2', null, 'Open now')));
      open2.forEach(function (q) { el.appendChild(item(q, H.ico(q.subject, q.mode === 'competition' ? 'users' : 'quiz'))); });
      if (rest.length) el.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Other exams')));
      rest.forEach(function (q) { el.appendChild(item(q, H.ico(q.subject, q.mode === 'competition' ? 'users' : 'quiz'))); });
    });
    LMS.call('x.notifs').then(function (r) { var seen = LMS.store.json('xn:seen') || {}; unread = r.items.filter(function (n) { return !seen[n.id]; }).length; var dot = document.getElementById('xn-dot'); if (dot) { dot.className = unread ? 'badge bad' : 'hide'; dot.textContent = unread || ''; } }, function () {});
  }

  /* ================= detail + instructions ================= */
  function open(q) {
    if (q.mode === 'competition') return comp(q);
    var canStart = q.inProgress || (q.status === 'open' && (q.mode === 'practice' || q.maxAttempts - q.used > 0)), m;
    var body = h('div', null,
      h('div', { class: 'card flat' },
        h('div', { class: 'kv' }, h('span', null, 'Questions'), h('b', null, q.questions)),
        h('div', { class: 'kv' }, h('span', null, 'Total marks'), h('b', null, q.total)),
        h('div', { class: 'kv' }, h('span', null, 'Time'), h('b', null, q.minutes ? q.minutes + ' minutes' : 'No limit')),
        h('div', { class: 'kv' }, h('span', null, 'Attempts used'), h('b', null, q.used + (q.maxAttempts ? ' of ' + q.maxAttempts : ''))),
        q.openTill ? h('div', { class: 'kv' }, h('span', null, 'Closes'), h('b', null, LMS.fmtDT(q.openTill))) : null,
        q.best ? h('div', { class: 'kv' }, h('span', null, 'Best score'), h('b', null, q.best.score + ' / ' + q.best.total)) : null),
      q.last && !q.last.visible ? h('div', { class: 'notice mt-s' }, 'You have submitted this. Your result will appear here when your teacher publishes it.') : null,
      !canStart && !q.last ? h('div', { class: 'notice mt-s' }, q.status === 'upcoming' ? 'This has not opened yet.' : 'This is closed.') : null,
      !canStart && q.last && q.maxAttempts - q.used <= 0 ? h('div', { class: 'muted small mt-s' }, 'You have used all your attempts.') : null);
    var foot = [];
    if (q.last && q.last.visible) foot.push(h('button', { class: 'btn', onclick: function () { m.close(); LMS.call('x.result', { attemptId: q.last.id }).then(function (r) { X.showResult(r, { onExit: reload }); }, LMS.fail); } }, 'See result'));
    if (q.last && q.last.reviewable) foot.push(h('button', { class: 'btn', onclick: function () { m.close(); X.review(q.last.id); } }, tr('review')));
    if (canStart) foot.push(h('button', { class: 'btn primary', onclick: function () { m.close(); if (q.inProgress || q.mode === 'practice') begin(q.id, false, q); else instructions(q); } }, q.inProgress ? tr('resume') : tr('start')));
    m = LMS.sheet({ title: q.title, body: body, footer: foot.length ? foot : null });
  }

  function instructions(q) {
    var screen = h('div', { class: 'xr' }, h('div', { class: 'xr-body' }, h('div', { class: 'xr-in' }, LMS.spinner()))), cleanUp = function () { if (screen.parentNode) screen.parentNode.removeChild(screen); document.body.classList.remove('noscroll'); };
    document.body.appendChild(screen); document.body.classList.add('noscroll');
    LMS.call('x.info', { quizId: q.id }).then(function (i) {
      var sec = i.cfg.sec, lvName = { low: 'Low', standard: 'Standard', high: 'High' }[sec.lvl] || 'Standard', chk = h('input', { type: 'checkbox', id: 'xack', style: 'width:22px;height:22px;margin-right:10px' }), go = h('button', { class: 'btn primary', type: 'button', disabled: true, onclick: function () { var fs = sec.fs && document.documentElement.requestFullscreen; if (fs) { try { document.documentElement.requestFullscreen(); } catch (e) {} } cleanUp(); begin(q.id, true, q); } }, tr('start'));
      chk.addEventListener('change', function () { go.disabled = !chk.checked; });
      var TN = { mcq: 'Single choice', msq: 'Multiple choice', tf: 'True / False', short: 'Short answer', fib: 'Fill in the blanks', match: 'Match the following', order: 'Arrange in order', ar: 'Assertion and reason', num: 'Numerical answer' };
      var rules = [];
      rules.push(i.minutes ? 'You have ' + i.minutes + ' minutes. The timer is kept by the server, so it keeps running if you close the page. When time ends, your saved answers are submitted automatically.' : 'There is no time limit.');
      rules.push('Your answers are saved automatically while you work. If your internet drops, keep going - they are kept on this device and sent when you are back online.');
      if (i.negative) rules.push('Some questions lose marks for a wrong answer. Leaving a question blank never loses marks.');
      if (i.partial) rules.push('Some questions give partial marks.');
      if (i.shuffle.q || i.shuffle.o) rules.push('Questions or options may appear in a different order for each student.');
      if (i.sections.length) rules.push('This exam has sections: ' + i.sections.join(', ') + '. You can move between them.');
      rules.push('Use "Mark for review" to remember a question to look at again. Use the question list to jump anywhere.');
      rules.push(i.resultNote + (i.reviewNote ? ' ' + i.reviewNote : ''));
      var mon = [];
      mon.push('To keep the exam fair, the portal records when the exam page is hidden, when you switch to another app or tab, leave full screen, reload the page, or lose your connection. It also records if the same exam is opened on a second device or tab.');
      mon.push('These records are only seen by your teachers. They are never used to change your marks automatically, and they are not proof of anything - a phone call or a notification can cause them too.');
      mon.push('The portal does not use your camera, microphone or screen recording, and records nothing outside the exam page.');
      if (sec.show) mon.push('You may see a gentle reminder if the exam page is left several times.');
      if (sec.max > 0 && sec.act === 'submit') mon.push('Your teacher has chosen that the exam will be submitted automatically if the page is left ' + sec.max + ' times.');
      if (sec.fs) mon.push('This exam asks you to use full screen.');
      LMS.clear(screen);
      screen.appendChild(h('div', { class: 'xr-top' }, h('div', { class: 'row' }, LMS.logoEl ? LMS.logoEl() : null, h('div', { class: 't' }, tr('instructions')), h('button', { class: 'ib', type: 'button', onclick: function () { X.toggleLang(); cleanUp(); instructions(q); } }, tr('lang')))));
      screen.appendChild(h('div', { class: 'xr-body' }, h('div', { class: 'xr-in' },
        h('h2', null, i.title), h('p', { class: 'muted' }, [i.subject, 'Class ' + i.cls].join(' - ')),
        h('div', { class: 'tile-row' }, [[i.questions, 'Questions'], [i.total, 'Marks'], [i.minutes || '-', 'Minutes'], [Math.max(0, i.maxAttempts - i.used) || '-', 'Attempts left']].map(function (t) { return h('div', { class: 'tile' }, h('div', { class: 'n' }, t[0]), h('div', { class: 'l' }, t[1])); })),
        h('div', { class: 'card flat' }, h('div', { class: 'small bold' }, 'Question types'), h('div', { class: 'small muted' }, i.types.map(function (t) { return TN[t] || t; }).join('  \u00B7  '))),
        h('div', { class: 'card' }, h('h3', null, 'Rules'), h('ul', { style: 'padding-left:20px;margin:8px 0 0' }, rules.map(function (r) { return h('li', { style: 'margin-bottom:6px' }, r); }))),
        h('div', { class: 'card' }, h('h3', null, 'About monitoring  \u00B7  ' + lvName + ' level'), h('ul', { style: 'padding-left:20px;margin:8px 0 0' }, mon.map(function (r) { return h('li', { style: 'margin-bottom:6px' }, r); }))),
        h('label', { class: 'row', style: 'margin:14px 0;font-weight:600' }, chk, tr('accept')))));
      screen.appendChild(h('div', { class: 'xr-foot' }, h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: cleanUp }, tr('goBack')), go)));
    }, function (e) { cleanUp(); LMS.fail(e); });
  }

  function begin(quizId, fromInstr, q) {
    var u = user() || {}, ld = h('div', { class: 'xr' }, h('div', { class: 'xr-body' }, h('div', { class: 'boot', style: 'padding-top:30vh' }, LMS.spinner('Preparing...'))));
    document.body.appendChild(ld);
    LMS.call('x.start', { quizId: quizId, ack: true, dev: X.devId(), tab: X.tabId() }).then(function (d) {
      ld.parentNode.removeChild(ld); X.run(d, { uid: u.id, onExit: reload });
    }, function (e) { ld.parentNode.removeChild(ld); LMS.fail(e); reload(); });
  }

  /* ================= practice ================= */
  function practiceTab(holder) {
    LMS.clear(holder); holder.appendChild(LMS.spinner());
    Promise.all([LMS.call('x.practiceMenu'), LMS.call('x.recommend'), LMS.call('x.list')]).then(function (rs) {
      var menu = rs[0], rec = rs[1].items, list = rs[2].filter(function (q) { return q.mode === 'practice'; });
      LMS.clear(holder);
      var sel = { subject: '', chapters: [], topic: '', d: '', n: 10, timer: 0 }, form = h('div');
      function paint() {
        LMS.clear(form);
        if (!menu.subjects.length) { form.appendChild(LMS.empty('No practice questions yet', 'Your teachers are still adding them.', 'book')); return; }
        form.appendChild(h('div', { class: 'small bold', style: 'margin-bottom:6px' }, 'Subject'));
        var sc = h('div'); menu.subjects.forEach(function (s) { sc.appendChild(h('button', { type: 'button', class: 'chip' + (sel.subject === s.subject ? ' on' : ''), onclick: function () { sel.subject = s.subject; sel.chapters = []; sel.topic = ''; paint(); } }, s.subject + ' (' + s.n + ')')); }); form.appendChild(sc);
        var S = menu.subjects.filter(function (s) { return s.subject === sel.subject; })[0];
        if (S) {
          form.appendChild(h('div', { class: 'small bold', style: 'margin:6px 0' }, 'Chapters (choose any, or none for all)'));
          var cc = h('div'); S.chapters.forEach(function (c) { var on = sel.chapters.indexOf(c.name) >= 0; cc.appendChild(h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), onclick: function () { if (on) sel.chapters.splice(sel.chapters.indexOf(c.name), 1); else sel.chapters.push(c.name); sel.topic = ''; paint(); } }, c.name + ' (' + c.n + ')')); }); form.appendChild(cc);
          var tps = []; S.chapters.forEach(function (c) { if (sel.chapters.length && sel.chapters.indexOf(c.name) < 0) return; (c.topics || []).forEach(function (t) { if (tps.indexOf(t.name || t) < 0) tps.push(t.name || t); }); });
          if (tps.length) { var ts = h('select', { class: 'input', onchange: function (e) { sel.topic = e.target.value; } }, h('option', { value: '' }, 'All topics')); tps.forEach(function (t) { var o = h('option', { value: t }, t); if (sel.topic === t) o.selected = true; ts.appendChild(o); }); form.appendChild(h('div', { class: 'small bold', style: 'margin:6px 0' }, 'Topic')); form.appendChild(ts); }
          var ds = h('select', { class: 'input', onchange: function (e) { sel.d = e.target.value; } }); [['', 'Any difficulty'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['vhard', 'Very hard']].forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (sel.d === o[0]) op.selected = true; ds.appendChild(op); });
          var ns = h('select', { class: 'input', onchange: function (e) { sel.n = Number(e.target.value); } }); [5, 10, 15, 20, 30].forEach(function (n) { var op = h('option', { value: n }, n + ' questions'); if (sel.n === n) op.selected = true; ns.appendChild(op); });
          var tm = h('select', { class: 'input', onchange: function (e) { sel.timer = Number(e.target.value); } }); [[0, 'No timer'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes']].forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (sel.timer === o[0]) op.selected = true; tm.appendChild(op); });
          form.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, h('div', { class: 'grow' }, ds), h('div', { style: 'width:8px' }), h('div', { class: 'grow' }, ns))); form.appendChild(h('div', { style: 'margin-top:8px' }, tm));
          form.appendChild(h('button', { class: 'btn primary block mt', type: 'button', onclick: function (e) { startPractice(e.currentTarget, { subject: sel.subject, chapters: sel.chapters, topic: sel.topic, d: sel.d, n: sel.n, timer: sel.timer }); } }, 'Start practice'));
        }
      }
      paint();
      holder.appendChild(h('div', { class: 'card' }, h('h3', null, 'Build your own practice'), h('p', { class: 'muted small' }, 'Practice has no marks in your reports. You see the answer straight after each question and can try as many times as you like.'), form));
      if (menu.bookmarks) holder.appendChild(h('div', { class: 'item', role: 'button', tabindex: 0, onclick: function (e) { startPractice(e.currentTarget, { bookmarks: true }); } }, h('div', { class: 'ic' }, LMS.icon('check')), h('div', { class: 'body' }, h('div', { class: 't' }, 'My saved questions'), h('div', { class: 's' }, menu.bookmarks + ' saved')), h('div', { class: 'end' }, LMS.badge('Practise', 'info'))));
      if (rec.length) {
        holder.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Worth another look')));
        rec.forEach(function (r) { holder.appendChild(h('div', { class: 'item', role: 'button', tabindex: 0, onclick: function (e) { startPractice(e.currentTarget, { subject: r.subject, chapters: [r.chapter], n: 10 }); } }, h('div', { class: 'ic' }, H.ico(r.subject, 'book')), h('div', { class: 'body' }, h('div', { class: 't' }, r.chapter), h('div', { class: 's' }, r.subject + ' - you got ' + r.acc + '% of ' + r.n + ' questions right')), h('div', { class: 'end' }, LMS.badge('Practise', 'info')))); });
      }
      if (list.length) { holder.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Practice from your teachers'))); list.forEach(function (q) { holder.appendChild(item(q, H.ico(q.subject, 'quiz'))); }); }
    }, function (e) { LMS.clear(holder); holder.appendChild(LMS.errorBox(e, function () { practiceTab(holder); })); });
  }
  function startPractice(btn, params) {
    LMS.busy(btn, LMS.call('x.practiceStart', params)).then(function (d) { X.run(d, { uid: (user() || {}).id, onExit: reload }); }, LMS.fail);
  }

  /* ================= progress ================= */
  function progressTab(holder) {
    H.loadInto(holder, 'xstats', 'x.stats', {}, function (s, el) {
      var S = s.summary;
      el.appendChild(h('div', { class: 'tile-row' }, [[S.completedExams, 'Exams done'], [S.avgPct === null ? '-' : S.avgPct + '%', 'Average'], [S.accuracy === null ? '-' : S.accuracy + '%', 'Answers right'], [S.practiceSessions, 'Practice sessions'], [S.pendingExams, 'Waiting for you']].map(function (t) { return h('div', { class: 'tile' }, h('div', { class: 'n' }, t[0]), h('div', { class: 'l' }, t[1])); })));
      if (s.series.length > 1) {
        var sp = h('div', { class: 'spark', role: 'img', 'aria-label': 'Your recent exam scores' }); s.series.forEach(function (p) { sp.appendChild(h('i', { style: 'height:' + Math.max(3, p.pct) + '%', title: p.t + ' ' + p.pct + '%' })); });
        el.appendChild(h('div', { class: 'card' }, h('h3', null, 'Your recent exam scores'), h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Each bar is one exam, oldest on the left.'), sp));
      }
      function bars(title, rows, hint) {
        if (!rows || !rows.length) return;
        var c = h('div', { class: 'card' }, h('h3', null, title), hint ? h('div', { class: 'small muted' }, hint) : null);
        rows.slice(0, 8).forEach(function (r) { c.appendChild(h('div', { class: 'bar-row' }, h('div', { class: 'row between' }, h('span', null, ({ easy: 'Easy', medium: 'Medium', hard: 'Hard', vhard: 'Very hard' })[r.k] || r.k), h('b', null, r.acc + '%  (' + r.n + ')')), h('div', { class: 'b' }, h('i', { style: 'width:' + r.acc + '%' })))); });
        el.appendChild(c);
      }
      bars('By chapter', s.perf.chapters, 'Lowest first - a good place to practise next.'); bars('By topic', s.perf.topics); bars('By difficulty', s.perf.difficulty);
      function hist(title, rows) {
        if (!rows.length) return;
        el.appendChild(h('div', { class: 'section-title' }, h('h2', null, title)));
        rows.forEach(function (r) { el.appendChild(h('div', { class: 'item', role: 'button', tabindex: 0, onclick: function () { LMS.call('x.result', { attemptId: r.id }).then(function (x) { X.showResult(x, { onExit: reload }); }, LMS.fail); } }, h('div', { class: 'ic' }, H.ico(r.subject, 'chart')), h('div', { class: 'body' }, h('div', { class: 't' }, r.title), h('div', { class: 's' }, LMS.ago(new Date(r.at).toISOString().slice(0, 19)) + (r.provisional ? ' - provisional' : ''))), h('div', { class: 'end' }, LMS.badge(r.score + ' / ' + r.total, r.pct >= 50 ? 'ok' : 'warn')))); });
      }
      hist('Exam history', s.exams.slice(0, 10)); hist('Practice history', s.practice.slice(0, 8));
      if (!s.exams.length && !s.practice.length) el.appendChild(LMS.empty('Nothing here yet', 'Take an exam or a practice set and your progress will appear.', 'chart'));
    });
  }

  /* ================= notifications ================= */
  function notifs() {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Notifications', body: body });
    LMS.call('x.notifs').then(function (r) {
      LMS.clear(body); var seen = LMS.store.json('xn:seen') || {};
      if (!r.items.length) body.appendChild(LMS.empty('All caught up', 'Nothing new right now.', 'bell'));
      r.items.forEach(function (n) { body.appendChild(h('div', { class: 'item' + (seen[n.id] ? '' : ' unread'), role: 'button', tabindex: 0, onclick: function () { m.close(); if (n.link) location.hash = n.link; } }, h('div', { class: 'ic' }, LMS.icon('bell')), h('div', { class: 'body' }, h('div', { class: 't' }, n.title), h('div', { class: 's' }, n.text)))); seen[n.id] = 1; });
      var keys = Object.keys(seen); if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(function (k) { delete seen[k]; });
      LMS.store.setJson('xn:seen', seen); unread = 0; var dot = document.getElementById('xn-dot'); if (dot) dot.className = 'hide';
    }, function (e) { m.close(); LMS.fail(e); });
  }

  /* ================= live competition ================= */
  function comp(q) {
    var u = user() || {}, id = q.id, have = -1, cur = null, offset = 0, timer = null, poll = null, stopped = false, lastQ = null, myAns = null, sent = false;
    var screen = h('div', { class: 'xr' }), main = h('div', { class: 'xr-body' }), inner = h('div', { class: 'xr-in' });
    main.appendChild(inner);
    screen.appendChild(h('div', { class: 'xr-top' }, h('div', { class: 'row' }, LMS.logoEl ? LMS.logoEl() : null, h('div', { class: 't' }, q.title), h('button', { class: 'ib', type: 'button', onclick: leave }, '\u2715'))));
    screen.appendChild(main); document.body.appendChild(screen); document.body.classList.add('noscroll');
    function leave() { stopped = true; clearTimeout(poll); clearInterval(timer); if (screen.parentNode) screen.parentNode.removeChild(screen); document.body.classList.remove('noscroll'); reload(); }
    function show() { LMS.clear(inner); for (var i = 0; i < arguments.length; i++) inner.appendChild(arguments[i]); }
    function board(list, me) { var c = h('div'); list.forEach(function (p) { c.appendChild(h('div', { class: 'lb' + (me && me.rank === p.rank && me.pts === p.pts ? ' me' : '') }, h('div', { class: 'r' }, p.rank), h('div', { class: 'nm' }, p.name + (p.team ? '  \u00B7  ' + p.team : '')), h('div', { class: 'p' }, p.pts))); }); return c; }
    function teamBoard(t) { if (!t || !t.length) return null; var c = h('div', { class: 'card flat' }, h('div', { class: 'small bold' }, 'Teams')); t.forEach(function (x) { c.appendChild(h('div', { class: 'kv' }, h('span', null, x.name), h('b', null, x.pts + ' pts'))); }); return c; }
    function render(s) {
      offset = s.serverNow - Date.now(); cur = s;
      if (s.question) { lastQ = s.question; have = s.qi; sent = false; myAns = null; }
      if (s.state === 'idle') return show(h('div', { class: 'center', style: 'padding-top:20vh' }, h('div', { style: 'font-size:46px' }, '\u23F3'), h('h2', null, 'Waiting for your teacher'), h('p', { class: 'muted' }, 'The competition has not opened yet. This screen will update by itself.')));
      if (s.state === 'lobby' || (!s.joined && s.state !== 'end')) {
        if (!s.joined) {
          var teamSel = s.teams && s.teams.length ? h('select', { class: 'input', id: 'cteam' }, h('option', { value: '' }, 'Pick a team for me'), s.teams.map(function (t) { return h('option', { value: t }, t); })) : null;
          return show(h('div', { class: 'center', style: 'padding-top:10vh' }, h('div', { style: 'font-size:46px' }, '\uD83C\uDFC6'), h('h2', null, s.title), h('p', { class: 'muted' }, s.total + ' questions  \u00B7  ' + s.perQ + ' seconds each'), teamSel ? h('div', { style: 'max-width:320px;margin:12px auto' }, teamSel) : null,
            h('button', { class: 'btn primary', type: 'button', onclick: function (e) { LMS.busy(e.currentTarget, LMS.call('c.join', { quizId: id, team: teamSel ? teamSel.value : '' })).then(function () { tickPoll(0); }, LMS.fail); } }, 'Join'), s.joinedCount ? h('p', { class: 'muted small mt' }, s.joinedCount + ' joined') : null));
        }
        return show(h('div', { class: 'center', style: 'padding-top:16vh' }, h('div', { style: 'font-size:46px' }, '\uD83D\uDE4C'), h('h2', null, 'You are in!'), s.team ? h('p', null, 'Team: ', h('b', null, s.team)) : null, h('p', { class: 'muted' }, 'Waiting for the teacher to start. ' + (s.joinedCount || '') + ' joined.')));
      }
      if (s.state === 'q') {
        var qq = lastQ; if (!qq) return show(LMS.spinner());
        var dis = !!s.answered || sent;
        var ctx = { get: function () { return myAns; }, set: function (_q, v) { myAns = v; }, locked: function () { return dis; }, redraw: function () { render(cur); },
          pick: function (_q, oi) { if (dis) return; if (qq.t === 'msq') { var a = Array.isArray(myAns) ? myAns.slice() : [], p = a.indexOf(oi); if (p >= 0) a.splice(p, 1); else a.push(oi); myAns = a.sort(function (x, y) { return x - y; }); render(cur); } else { myAns = oi; submit(); } } };
        var bar = h('i', { style: 'width:100%' }), cd = h('div', { class: 'cdown' }, Math.ceil(s.left));
        var wrap = h('div', null, h('div', { class: 'xr-meta' }, h('span', null, tr('question') + ' ' + (s.qi + 1) + ' / ' + s.total), h('span', null, qq.m + ' ' + tr('marks'))), qq.group ? h('div', { class: 'xr-pass' }, qq.group.title ? h('b', null, qq.group.title) : null, qq.group.text) : null, h('div', { class: 'cbar' }, bar), cd, X.renderQuestion(qq, ctx));
        if (dis) wrap.appendChild(h('div', { class: 'fb ok center' }, '\u2714 Answer locked in. Waiting for the others...'));
        else if (qq.t !== 'mcq' && qq.t !== 'tf' && qq.t !== 'ar') wrap.appendChild(h('button', { class: 'btn primary block mt', type: 'button', onclick: submit }, 'Lock in my answer'));
        show(wrap);
        clearInterval(timer); timer = setInterval(function () { var left = Math.max(0, (cur.endsAt - (Date.now() + offset)) / 1000); cd.textContent = Math.ceil(left); bar.style.width = Math.round(left * 100 / Math.max(1, cur.perQ)) + '%'; }, 200);
        return;
      }
      clearInterval(timer);
      if (s.state === 'reveal') {
        var mine = s.reveal.mine, okk = mine && mine.ok;
        show(h('div', { class: 'fb ' + (okk ? 'ok' : 'no'), style: 'font-size:17px' }, h('b', null, !mine ? 'No answer this time' : okk ? 'Correct! +' + mine.pts + ' points' : 'Not this time'), h('div', null, 'Answer: ' + s.reveal.answer), s.reveal.explain ? h('div', { class: 'e' }, s.reveal.explain) : null),
          s.me ? h('p', { class: 'center bold' }, 'You are #' + s.me.rank + ' with ' + s.me.pts + ' points') : null, h('h3', { style: 'margin:12px 0 6px' }, 'Leaderboard'), board(s.top, s.me), teamBoard(s.teamsBoard));
        return;
      }
      if (s.state === 'end') {
        var w3 = s.winners || [], po = h('div', { class: 'podium' });
        [1, 0, 2].forEach(function (k) { if (w3[k]) po.appendChild(h('div', { class: 'p' + (k + 1) }, h('div', { style: 'font-size:26px' }, ['\uD83E\uDD47', '\uD83E\uDD48', '\uD83E\uDD49'][k]), h('b', null, w3[k].name), h('div', { class: 'small' }, w3[k].pts + ' pts'))); });
        var acts = h('div', { class: 'btns mt' });
        if (s.me) acts.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { LMS.call('c.cert', { quizId: id }).then(certificate, LMS.fail); } }, 'Certificate'));
        acts.appendChild(h('button', { class: 'btn primary', type: 'button', onclick: leave }, tr('done')));
        show(h('div', { class: 'center' }, h('h2', null, 'Competition finished'), s.me ? h('p', { class: 'bold', style: 'font-size:18px' }, 'You finished #' + s.me.rank + ' with ' + s.me.pts + ' points') : null), po, h('h3', { style: 'margin:12px 0 6px' }, 'Leaderboard'), board(s.top, s.me), teamBoard(s.teamsBoard), acts);
      }
    }
    function submit() {
      if (sent || myAns === null || myAns === undefined || myAns === '') return; sent = true; var qi = cur.qi, resp = myAns; render(cur);
      (function tryIt(n) { LMS.call('c.answer', { quizId: id, qi: qi, resp: resp }).then(function (r) { if (r.late) LMS.toast(r.msg || 'Too late', 'bad'); }, function () { if (n < 3 && !stopped && cur && cur.state === 'q' && cur.qi === qi) setTimeout(function () { tryIt(n + 1); }, 700); }); })(0);
    }
    function tickPoll(ms) {
      clearTimeout(poll); if (stopped) return;
      poll = setTimeout(function () {
        LMS.call('c.state', { quizId: id, have: have }).then(function (s) { if (stopped) return; var changed = !cur || s.state !== cur.state || s.qi !== cur.qi || s.joined !== cur.joined || s.answered !== cur.answered || s.joinedCount !== cur.joinedCount || s.question || s.state === 'end' && !cur.winners; if (changed) render(s); else { cur.serverNow = s.serverNow; cur.endsAt = s.endsAt || cur.endsAt; offset = s.serverNow - Date.now(); } tickPoll(document.hidden ? 4000 : (s.state === 'q' ? 1500 : 2500)); },
          function (e) { if (e.code === 'auth') return leave(); if (!stopped) tickPoll(4000); });
      }, ms);
    }
    function certificate(c) {
      var node = h('div', { class: 'cert' }, LMS.logoEl ? LMS.logoEl('big') : null, h('div', { style: 'font-size:15px;letter-spacing:2px;text-transform:uppercase' }, c.school || ''), h('h1', null, c.kind === 'winner' ? 'Certificate of Achievement' : 'Certificate of Participation'), h('div', null, 'This is awarded to'), h('div', { class: 'nm' }, c.name), h('div', { style: 'font-size:17px' }, 'Class ' + c.cls + (c.section ? ' ' + c.section : '')), h('p', { style: 'font-size:17px;margin-top:14px' }, c.kind === 'winner' ? 'for securing position ' + c.rank + ' of ' + c.of + ' participants in' : 'for taking part in'), h('div', { style: 'font:700 22px Georgia,serif' }, c.title + (c.subject ? ' (' + c.subject + ')' : '')), h('p', { style: 'margin-top:26px;color:#555' }, 'Points: ' + c.pts + '   \u00B7   ' + c.date));
      X.printNode(node);
    }
    show(LMS.spinner()); tickPoll(0);
  }

  /* resume an interrupted exam after a refresh / browser restart */
  X.setHost = function (host) { H = host; };
  X.resume = function (a) { begin(a.quizId, false, null); };
  /* is there an exam of this student still running on the server? (checked fresh, never from the cache) */
  X.checkResume = function () {
    var a = LMS.store.json('ex:active'), u = user();
    if (!a || !u || a.uid !== u.id) return Promise.resolve(null);
    return LMS.call('x.list').then(function (list) {
      var q = list.filter(function (x) { return x.id === a.quizId && x.inProgress; })[0];
      if (q) return a; LMS.store.del('ex:active'); LMS.store.del('ex:' + a.attemptId); return null;
    }, function () { return a; });
  };
})(window);
