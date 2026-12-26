/* LMS Admin - exam operations (v4): live monitoring, manual evaluation, results + analytics, security report,
   release controls, competition console, audit history, and the quiz action sheet. */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;
  function clsLabel(c) { return c === 'ALL' ? 'All classes' : 'Class ' + c; }
  function modeOf(q) { return (q.cfg && q.cfg.mode) || 'exam'; }
  function tile(n, l, kind) { return h('div', { class: 'stat' + (kind ? ' ' + kind : '') }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l)); }
  function fmtSec(s) { s = Math.max(0, Math.round(s || 0)); var m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }
  function pct(x) { return x === null || x === undefined ? '-' : x + '%'; }
  function tbl(head, rows, cls) {
    var t = h('table', { class: 'tbl ' + (cls || '') }, h('thead', null, h('tr', null, head.map(function (x) { return h('th', null, x); }))));
    var tb = h('tbody'); rows.forEach(function (r) { tb.appendChild(r); }); t.appendChild(tb); return h('div', { class: 'tbl-wrap' }, t);
  }
  function tr(cells, onclick) { var r = h('tr', onclick ? { class: 'click', onclick: onclick } : null); cells.forEach(function (c) { r.appendChild(h('td', null, c)); }); return r; }

  /* ---------- printable / saved report (logo, school name, honest notes) ---------- */
  function logoData() {
    try {
      var im = document.querySelector('.logo-mark img, .sb-logo img, .logo img'); if (!im || !im.naturalWidth) return '';
      var c = document.createElement('canvas'); c.width = Math.min(240, im.naturalWidth); c.height = Math.round(c.width * im.naturalHeight / im.naturalWidth); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/png');
    } catch (e) { return ''; }
  }
  var PCSS = 'body{margin:0;padding:14px;background:#f4f5f9;font:14px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1c2333}.doc{max-width:900px;margin:0 auto;background:#fff;padding:22px 26px;border:1px solid #e3e6ee;border-radius:12px}' +
    '.hd{display:flex;align-items:center;gap:14px;border-bottom:3px solid #1b2a6b;padding-bottom:10px;margin-bottom:12px}.hd img{height:56px}.hd h1{font:700 20px Georgia,serif;margin:0;color:#1b2a6b}.hd div{font-size:12px;color:#667}' +
    'h2{font:700 15px Georgia,serif;color:#1b2a6b;margin:18px 0 6px;border-bottom:1px solid #d9dcea}table{width:100%;border-collapse:collapse;margin:4px 0}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #e3e6ee;font-size:13px}th{background:#f1f3fa}' +
    '.note{background:#fff7e0;border:1px solid #f0d98a;border-radius:8px;padding:8px 10px;font-size:12px;margin:10px 0}.kv{display:flex;flex-wrap:wrap;gap:8px}.kv div{flex:1 1 120px;background:#f6f7fb;border-radius:8px;padding:6px 10px}.kv b{display:block;font-size:18px}.sig{display:flex;justify-content:space-between;margin-top:44px;font-size:12px}' +
    '@media print{body{background:#fff;padding:0}.doc{border:0;padding:0}}';
  ADM.saveReport = function (fileName, title, sub, innerHtml) {
    var esc = function (s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }, lg = logoData();
    var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>' + PCSS + '</style></head><body><div class="doc"><div class="hd">' + (lg ? '<img alt="School logo" src="' + lg + '">' : '') +
      '<div><h1>Velammal Vidyalaya, Mangadu</h1><div>' + esc(title) + (sub ? ' - ' + esc(sub) : '') + '</div><div>Printed ' + esc(new Date().toLocaleString()) + '</div></div></div>' + innerHtml + '<div class="sig"><span>Teacher signature</span><span>Headmaster / Principal</span></div></div></body></html>';
    LMS.saveFile(fileName, html, 'text/html'); LMS.toast('Saved - open the file and use Print (or Save as PDF)', 'ok');
  };
  function htmlTable(head, rows) { var e = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[<>&]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]; }); }; return '<table><tr>' + head.map(function (x) { return '<th>' + e(x) + '</th>'; }).join('') + '</tr>' + rows.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + e(x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; }

  /* ---------- results + analytics ---------- */
  ADM.openAnalytics = function (q) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Results and analysis', body: body, wide: true });
    LMS.call('quiz.analytics', { quizId: q.id }).then(function (r) {
      LMS.clear(body); var s = r.stats, z = r.quiz;
      body.appendChild(h('div', { class: 'bold' }, z.title)); body.appendChild(h('div', { class: 'small muted' }, [clsLabel(z.cls), z.subject, 'Out of ' + z.total, z.status].filter(Boolean).join('  \u00B7  ')));
      body.appendChild(h('div', { class: 'tcount mt-s' }, tile(s.participants + '/' + s.roster, 'Took part'), tile(pct(s.avg), 'Average'), tile(pct(s.high), 'Highest'), tile(pct(s.low), 'Lowest'), tile(s.attempts, 'Attempts')));
      if (z.pass) body.appendChild(h('div', { class: 'small muted mt-s' }, 'Pass marks: ' + z.pass + '.  Passed: ' + (s.pass === null ? '-' : s.pass)));
      // distribution
      var mx = Math.max.apply(null, r.dist.concat([1])), chart = h('div', { class: 'bars', role: 'img', 'aria-label': 'Score distribution' });
      r.dist.forEach(function (n, i) { chart.appendChild(h('div', { class: 'barcol' }, h('div', { class: 'bar', style: 'height:' + Math.round(n * 100 / mx) + '%' }, n ? h('span', null, n) : null), h('div', { class: 'bl' }, (i * 10) + (i === 9 ? '+' : '')))); });
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'How scores are spread (percent)'))); body.appendChild(chart);
      if (r.hard && r.hard.length) { body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Questions many students got wrong'))); r.hard.forEach(function (x) { body.appendChild(h('div', { class: 'item' }, h('div', { class: 'body' }, h('div', { class: 't' }, 'Q' + x.n + '. ' + x.q), h('div', { class: 's' }, 'Correct: ' + x.acc + '%' + (x.ch ? '  \u00B7  ' + x.ch : '') + (x.common ? '  \u00B7  Most common wrong answer: ' + x.common.text : ''))))); }); }
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Students')));
      body.appendChild(tbl(['#', 'Student', 'Best', '%', 'Tries', 'Time'], r.students.map(function (x, i) { return tr([i + 1, x.name + (x.section ? ' (' + z.cls + x.section + ')' : ''), x.best + '/' + x.total, x.pct, x.attempts, fmtSec(x.secs)], function () { ADM.openAttempt(x.attemptId || null, q, x); }); })));
      body.appendChild(h('div', { class: 'small muted' }, 'Tap a student with a completed attempt to read their answers.'));
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Question by question')));
      body.appendChild(tbl(['Q', 'Question', 'Correct', 'Wrong', 'Skipped'], r.questions.map(function (x) { return tr([x.n, (x.q || '').slice(0, 70), x.acc === null ? '-' : x.acc + '%', x.wrong, x.skip]); })));
      if (r.absent && r.absent.length) { body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Did not attempt (' + r.absent.length + ')'))); body.appendChild(h('div', { class: 'small' }, r.absent.map(function (a) { return a.name; }).join(', '))); }
      var row = h('div', { class: 'row wrap sp mt' });
      if (ADM.can('export') || ADM.can('monitor')) row.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { LMS.call('exam.csv', { quizId: q.id, kind: 'results' }).then(LMS.saveCsv, LMS.fail); } }, LMS.icon('share', 16), 'Results CSV'));
      row.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () {
        ADM.saveReport('results-' + z.title.replace(/[^\w]+/g, '-') + '.html', 'Exam results', z.title + ', ' + clsLabel(z.cls) + ' ' + z.subject,
          '<div class="kv"><div><b>' + s.participants + '/' + s.roster + '</b>Took part</div><div><b>' + pct(s.avg) + '</b>Average</div><div><b>' + pct(s.high) + '</b>Highest</div><div><b>' + pct(s.low) + '</b>Lowest</div></div><h2>Students</h2>' + htmlTable(['#', 'Student', 'Best', '%', 'Attempts'], r.students.map(function (x, i) { return [i + 1, x.name, x.best + '/' + x.total, x.pct, x.attempts]; })) +
          '<h2>Question analysis</h2>' + htmlTable(['Q', 'Question', 'Correct %', 'Wrong', 'Skipped'], r.questions.map(function (x) { return [x.n, x.q, x.acc === null ? '-' : x.acc, x.wrong, x.skip]; })));
      } }, LMS.icon('file', 16), 'Printable report'));
      body.appendChild(row);
    }, function (e) { m.close(); LMS.fail(e); });
  };
  ADM.openAttempt = function (attemptId, q, x) {
    if (!attemptId) return LMS.toast('Open it from the live monitor or evaluation list', 'bad');
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Answers', body: body, wide: true });
    LMS.call('quiz.attempt', { attemptId: attemptId }).then(function (r) {
      LMS.clear(body); body.appendChild(h('div', { class: 'bold' }, r.student.name + '  -  ' + (r.score !== undefined ? r.score + ' / ' + r.total : ''))); body.appendChild(h('div', { class: 'small muted' }, 'Time taken ' + fmtSec(r.secs) + (r.late ? ', submitted late' : '')));
      (r.items || r.questions || []).forEach(function (it, i) { body.appendChild(h('div', { class: 'card' }, h('div', { class: 'bold' }, (i + 1) + '. ' + (it.q || it.s || '')), h('div', { class: 'small' }, 'Student: ' + (it.given !== undefined ? it.given : it.yours !== undefined ? it.yours : '-')), h('div', { class: 'small' }, 'Correct: ' + (it.correct !== undefined ? it.correct : it.answer !== undefined ? it.answer : '-')), h('div', { class: 'small muted' }, 'Marks: ' + (it.earned !== undefined ? it.earned : '') + (it.m ? ' / ' + it.m : '')))); });
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ---------- live monitor ---------- */
  var CONN = { online: ['Online', 'ok'], unstable: ['Unstable', 'warn'], offline: ['Offline', 'bad'], done: ['Finished', ''] };
  ADM.openMonitor = function (q) {
    var body = h('div'), m, timer = null, st = { f: 'all', q: '' }, data = null, list = h('div'), sum = h('div'), note = h('div', { class: 'small muted mt-s' }), stamp = h('span', { class: 'small muted' }), busy = false;
    function stop() { if (timer) clearInterval(timer); timer = null; }
    function load() {
      if (busy) return; busy = true;
      LMS.call('mon.live', { quizId: q.id }).then(function (d) { busy = false; data = d; draw(); stamp.textContent = 'Updated ' + new Date().toLocaleTimeString(); }, function (e) { busy = false; stamp.textContent = 'Could not refresh: ' + (e && e.message || ''); });
    }
    function draw() {
      LMS.clear(sum); var s = data.summary;
      sum.appendChild(h('div', { class: 'tcount' }, tile(s.active, 'Writing now'), tile(s.submitted, 'Submitted'), tile(s.notstarted, 'Not started'), tile(s.warned, 'Warned'), tile(s.offline, 'Offline'), tile(s.review, 'Need a look', s.review ? 'warn' : '')));
      LMS.clear(list);
      var rows = data.rows.filter(function (r) { return (st.f === 'all' || (st.f === 'active' && r.status === 'active') || (st.f === 'review' && r.review) || (st.f === 'warned' && r.wn > 0) || (st.f === 'offline' && r.conn === 'offline') || (st.f === 'notstarted' && r.status === 'notstarted') || (st.f === 'submitted' && r.status === 'submitted')) && (!st.q || (r.name + ' ' + r.roll).toLowerCase().indexOf(st.q) >= 0); });
      if (!rows.length) return list.appendChild(LMS.empty('Nobody matches', null, 'users'));
      list.appendChild(tbl(['Roll', 'Student', 'Status', 'Time left', 'Answered', 'Sneak', 'Warn', 'Connection'], rows.map(function (r) {
        var cn = CONN[r.conn] || ['', ''];
        return tr([r.roll, r.name + (r.section ? ' (' + r.section + ')' : ''), r.status === 'active' ? 'Writing' : r.status === 'submitted' ? (r.pendingEval ? 'Submitted (to mark)' : 'Submitted' + (r.late ? ' late' : '')) : 'Not started',
          r.left === null || r.left === undefined ? '-' : fmtSec(r.left), r.status === 'notstarted' ? '-' : r.answered + '/' + r.of, r.status === 'notstarted' ? '-' : r.sn, r.status === 'notstarted' ? '-' : r.wn, r.conn ? h('span', { class: 'badge ' + cn[1] }, cn[0] + (r.conn === 'offline' ? ' ' + Math.round(r.seen / 60) + 'm' : '')) : '-'],
          r.attemptId ? function () { ADM.openEvents(r); } : null);
      })));
    }
    var seg = h('div', { class: 'chips' }); [['all', 'All'], ['active', 'Writing'], ['review', 'Need a look'], ['warned', 'Warned'], ['offline', 'Offline'], ['submitted', 'Submitted'], ['notstarted', 'Not started']].forEach(function (x) { seg.appendChild(h('button', { type: 'button', class: 'chip' + (st.f === x[0] ? ' on' : ''), onclick: function (e) { st.f = x[0]; [].forEach.call(seg.children, function (b) { b.classList.remove('on'); }); e.currentTarget.classList.add('on'); if (data) draw(); } }, x[1])); });
    body.appendChild(h('div', { class: 'notice info' }, 'These are recorded events only. They are not proof of misconduct and they never change marks. Speak to the student before drawing any conclusion. Browsers cannot see other apps or other devices.'));
    body.appendChild(sum); body.appendChild(seg);
    body.appendChild(h('div', { class: 'row between' }, h('input', { class: 'input', placeholder: 'Find a student', style: 'max-width:220px', oninput: function (e) { st.q = e.target.value.trim().toLowerCase(); if (data) draw(); } }), h('span', null, stamp, ' ', h('button', { class: 'btn sm', type: 'button', onclick: load }, 'Refresh'))));
    body.appendChild(list); body.appendChild(note);
    m = LMS.sheet({ title: 'Live: ' + q.title, body: body, wide: true, modal: true, onClose: stop });
    load(); timer = setInterval(function () { if (!document.body.contains(body)) return stop(); if (document.hidden) return; load(); }, 10000);
  };
  ADM.openEvents = function (r) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: r.name + ' - recorded events', body: body, wide: true });
    LMS.call('mon.events', { attemptId: r.attemptId }).then(function (d) {
      LMS.clear(body); body.appendChild(h('div', { class: 'notice info' }, d.note));
      var a = d.attempt; body.appendChild(h('div', { class: 'tcount' }, tile(a.sneak, 'Sneak count'), tile(a.warns, 'Warnings'), tile(d.events.length, 'Events'), tile(a.status, 'Status')));
      var cats = Object.keys(d.categories); if (cats.length) body.appendChild(h('div', { class: 'row wrap small mt-s' }, cats.map(function (c) { return h('span', { class: 'badge', style: 'margin:2px' }, c.replace(/_/g, ' ') + ' \u00D7 ' + d.categories[c]); })));
      if (!d.events.length) return body.appendChild(LMS.empty('No events recorded', null, 'check'));
      body.appendChild(tbl(['Time', 'Event', 'Counted'], d.events.map(function (e) { return tr([new Date(e.ts).toLocaleTimeString(), e.desc || e.type, e.warn ? 'warning' : e.sev === 'info' ? '' : 'counted']); })));
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ---------- security report ---------- */
  ADM.openSecurity = function (q) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Security report', body: body, wide: true });
    LMS.call('quiz.security', { quizId: q.id }).then(function (r) {
      LMS.clear(body); body.appendChild(h('div', { class: 'notice info' }, r.note));
      body.appendChild(h('div', { class: 'bold' }, r.quiz.title)); body.appendChild(h('div', { class: 'small muted' }, 'Security level: ' + r.quiz.sec.lvl + '.  First warning at ' + r.quiz.sec.w1 + ', second at ' + r.quiz.sec.w2 + ', limit ' + (r.quiz.sec.max || 'none') + '.  Action at the limit: ' + r.quiz.sec.act));
      body.appendChild(h('div', { class: 'tcount mt-s' }, tile(r.rows.length, 'Attempts'), tile(r.total, 'Counted events'), tile(r.needReview, 'Worth a conversation', r.needReview ? 'warn' : '')));
      var cats = Object.keys(r.categories); if (cats.length) body.appendChild(h('div', { class: 'row wrap small mt-s' }, cats.map(function (c) { return h('span', { class: 'badge', style: 'margin:2px' }, c.replace(/_/g, ' ') + ' \u00D7 ' + r.categories[c]); })));
      body.appendChild(tbl(['Student', 'Sneak', 'Warn', 'Full-screen exits', 'Other device', 'Drops', 'Note'], r.rows.map(function (x) { return tr([x.name + (x.section ? ' (' + x.section + ')' : ''), x.sneak, x.warns, x.fsExits, x.multi, x.interruptions, x.review ? 'Worth a conversation' : (x.late ? 'Late' : '') + (x.how && x.how !== 'student' ? ' ' + x.how : '')], function () { ADM.openEvents({ attemptId: x.attemptId, name: x.name }); }); })));
      var row = h('div', { class: 'row wrap sp mt' });
      row.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { LMS.call('exam.csv', { quizId: q.id, kind: 'security' }).then(LMS.saveCsv, LMS.fail); } }, LMS.icon('share', 16), 'Event list (CSV)'));
      row.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () {
        ADM.saveReport('security-' + r.quiz.title.replace(/[^\w]+/g, '-') + '.html', 'Exam security summary', r.quiz.title,
          '<div class="note">' + r.note + ' Browsers cannot detect other apps, other devices or a person helping beside the student. These counts are a starting point for a conversation, not a finding.</div>' + htmlTable(['Student', 'Sneak count', 'Warnings', 'Full-screen exits', 'Other device', 'Connection drops'], r.rows.map(function (x) { return [x.name, x.sneak, x.warns, x.fsExits, x.multi, x.interruptions]; })));
      } }, LMS.icon('file', 16), 'Printable summary'));
      body.appendChild(row);
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ---------- manual evaluation ---------- */
  ADM.openEvaluate = function (q) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Mark written answers', body: body, wide: true });
    function load() {
      LMS.call('eval.list', { quizId: q.id }).then(function (r) {
        LMS.clear(body); body.appendChild(h('div', { class: 'notice info' }, 'Only questions set to "teacher marks this" appear here. Results show as provisional to the student until you finish marking.'));
        if (!r.list.length) return body.appendChild(LMS.empty('Nothing to mark', 'No submitted answers need marking.', 'check'));
        body.appendChild(h('div', { class: 'small muted' }, r.pending + ' student(s) still waiting.'));
        r.list.forEach(function (a) {
          var inputs = {}, card = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', null, a.name + (a.section ? ' (' + a.section + ')' : '')), h('span', { class: 'badge ' + (a.status === 'pending' ? 'warn' : 'ok') }, a.status === 'pending' ? 'To mark' : 'Marked')));
          a.items.forEach(function (it) {
            var inp = h('input', { class: 'input', type: 'number', min: 0, max: it.max, step: 0.5, style: 'width:90px', value: it.given === null ? '' : it.given, 'aria-label': 'Marks' }); inputs[it.qid] = inp;
            card.appendChild(h('div', { style: 'margin-top:8px' }, h('div', { class: 'small bold' }, it.q), h('div', { class: 'sub-box pre' }, it.resp || '(no answer)'), it.model ? h('div', { class: 'small muted' }, 'Model answer: ' + it.model) : null, it.hint ? h('div', { class: 'small muted' }, 'Notes: ' + it.hint) : null, h('div', { class: 'row sp' }, inp, h('span', { class: 'small' }, 'out of ' + it.max))));
          });
          var b = h('button', { class: 'btn primary sm mt-s', type: 'button' }, 'Save marks'); b.addEventListener('click', function () {
            var g = {}; Object.keys(inputs).forEach(function (k) { g[k] = inputs[k].value === '' ? null : Number(inputs[k].value); });
            LMS.busy(b, LMS.call('eval.grade', { attemptId: a.attemptId, grades: g })).then(function (x) { LMS.toast('Saved: ' + x.score + ' / ' + x.total + (x.pending ? ' (' + x.pending + ' still unmarked)' : ''), 'ok'); load(); }, LMS.fail);
          }); card.appendChild(b); body.appendChild(card);
        });
      }, function (e) { m.close(); LMS.fail(e); });
    }
    load();
  };

  /* ---------- result / answer release ---------- */
  ADM.openRelease = function (q, after) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Results and answers', body: body });
    LMS.call('quizzes.get', { id: q.id }).then(function (full) {
      var c = full.cfg || {}, res = !!c.resultsOut, ans = !!c.answersOut;
      LMS.clear(body);
      body.appendChild(h('div', { class: 'notice info' }, 'Your quiz settings decide the default (results ' + (c.result || 'instant') + ', answer review ' + (c.review || 'afterSubmit') + '). These switches publish or hide results and correct answers for the whole quiz at any time.'));
      body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: res, onchange: function (e) { res = e.target.checked; } }), h('span', null, 'Students can see their marks')));
      body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: ans, onchange: function (e) { ans = e.target.checked; } }), h('span', null, 'Students can see correct answers and explanations')));
      var go = h('button', { class: 'btn primary block mt', type: 'button' }, 'Apply'); go.addEventListener('click', function () { LMS.busy(go, LMS.call('quiz.release', { id: q.id, results: res, answers: ans })).then(function () { LMS.toast('Updated', 'ok'); m.close(); if (after) after(); }, LMS.fail); }); body.appendChild(go);
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ---------- competition console ---------- */
  ADM.openCompetition = function (q) {
    var body = h('div'), timer = null, busy = false, data = null, m;
    function stop() { if (timer) clearInterval(timer); timer = null; }
    var ctl = h('div', { class: 'row wrap sp' }), view = h('div');
    function op(o) { LMS.call('comp.control', { quizId: q.id, op: o }).then(function () { load(); }, LMS.fail); }
    function btn(label, o, cls, confirmMsg) { return h('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: function () { if (confirmMsg) LMS.confirm(confirmMsg, label, true).then(function (ok) { if (ok) op(o); }); else op(o); } }, label); }
    function load() {
      if (busy) return; busy = true;
      LMS.call('comp.state', { quizId: q.id }).then(function (d) { busy = false; data = d; draw(); }, function (e) { busy = false; LMS.fail(e); });
    }
    function draw() {
      var d = data, s = d.live.state; LMS.clear(ctl); LMS.clear(view);
      var cn = d.current ? d.current.n : 0, tm = !!(d.quiz.teams && d.quiz.teams.length), label = { idle: 'Not open', lobby: 'Lobby open - students are joining', q: 'Question ' + cn + ' of ' + d.quiz.questions + ' running', reveal: 'Showing the answer', end: 'Finished' }[s] || s;
      view.appendChild(h('div', { class: 'tcount' }, tile(d.joined, 'Joined'), tile(d.classSize, 'In class'), tile(s === 'q' ? d.left + 's' : '-', 'Time left'), tile(s === 'q' || s === 'reveal' ? d.answeredNow : '-', 'Answered')));
      view.appendChild(h('div', { class: 'bold mt-s' }, label));
      if (s === 'idle') ctl.appendChild(btn('Open the lobby', 'open', 'primary'));
      if (s === 'lobby') { ctl.appendChild(btn('Start the competition', 'start', 'primary')); }
      if (s === 'q') { ctl.appendChild(btn('Show answer now', 'reveal', 'primary')); }
      if (s === 'reveal') ctl.appendChild(btn(d.current && d.current.n >= d.quiz.questions ? 'Finish' : 'Next question', 'next', 'primary'));
      if (s === 'q' || s === 'reveal' || s === 'lobby') ctl.appendChild(btn('End now', 'end', '', 'End the competition now? Students will see the final board.'));
      if (s !== 'idle') ctl.appendChild(btn('Reset', 'reset', 'danger', 'Reset removes every player and answer for this competition. This cannot be undone.'));
      if (d.current && (s === 'q' || s === 'reveal')) { view.appendChild(h('div', { class: 'card' }, h('div', { class: 'bold' }, d.current.q), s === 'reveal' ? h('div', { class: 'small mt-s' }, 'Answer: ' + d.current.answer) : h('div', { class: 'small muted' }, 'The answer is hidden from students until you reveal it.'), h('div', { class: 'small muted' }, d.current.stats.ok + ' of ' + d.current.stats.n + ' correct so far'))); }
      view.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Leaderboard')));
      if (!d.players.length) view.appendChild(h('div', { class: 'muted small' }, 'No players yet.'));
      else view.appendChild(tbl(['#', 'Player', tm ? 'Team' : '', 'Score', 'Correct'], d.players.slice(0, 30).map(function (p, i) { return tr([p.rank || i + 1, p.name, tm ? (p.team || '') : '', p.pts, p.ok]); })));
      if (d.teams && d.teams.length) { view.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Teams'))); view.appendChild(tbl(['#', 'Team', 'Score', 'Players'], d.teams.map(function (t, i) { return tr([i + 1, t.name, t.pts, t.members]); }))); }
      if (s === 'end') {
        view.appendChild(h('button', { class: 'btn mt', type: 'button', onclick: function () {
          LMS.call('comp.board', { quizId: q.id }).then(function (b) {
            ADM.saveReport('competition-' + q.title.replace(/[^\w]+/g, '-') + '.html', 'Competition results', q.title + ', ' + clsLabel(b.quiz.cls) + ' ' + b.quiz.subject, '<h2>Leaderboard</h2>' + htmlTable(['#', 'Player', 'Score', 'Correct'], b.players.map(function (p, i) { return [p.rank || i + 1, p.name, p.pts, p.ok]; })) + '<h2>Question by question</h2>' + htmlTable(['Q', 'Question', 'Answered', 'Correct'], b.perQ.map(function (x) { return [x.n, x.q, x.answered, x.ok]; })));
          }, LMS.fail);
        } }, LMS.icon('file', 16), 'Printable results'));
      }
    }
    body.appendChild(h('div', { class: 'notice info' }, 'Students join from the Exams tab on the student site. You control every step from here. Scores reward correct answers and (if switched on) speed.'));
    body.appendChild(ctl); body.appendChild(view);
    m = LMS.sheet({ title: 'Competition: ' + q.title, body: body, wide: true, modal: true, onClose: stop });
    load(); timer = setInterval(function () { if (!document.body.contains(body)) return stop(); if (document.hidden) return; load(); }, 2500);
  };

  /* ---------- history / audit ---------- */
  function auditList(box, quizId) {
    var st = { kind: '', q: '' }, list = h('div');
    var kinds = [['', 'Everything'], ['quiz', 'Quiz changes'], ['exam', 'Starts and submissions'], ['bank', 'Question bank'], ['ai', 'AI imports'], ['comp', 'Competition']];
    box.appendChild(h('div', { class: 'filters' }, h('select', { class: 'input', onchange: function (e) { st.kind = e.target.value; load(); } }, kinds.map(function (k) { return h('option', { value: k[0] }, k[1]); })), h('input', { class: 'input', placeholder: 'Search', oninput: LMS.debounce(function (e) { st.q = e.target.value.trim(); load(); }, 350) })));
    box.appendChild(list);
    function load() {
      LMS.clear(list).appendChild(LMS.spinner());
      LMS.call('audit.list', { kind: st.kind, q: st.q, quizId: quizId || '', limit: 150 }).then(function (d) {
        LMS.clear(list); if (!d.items.length) return list.appendChild(LMS.empty('Nothing recorded', null, 'clipboard'));
        d.items.forEach(function (r) { list.appendChild(h('div', { class: 'item' }, h('div', { class: 'body' }, h('div', { class: 't' }, r.action + (r.detail ? ' - ' + r.detail : '')), h('div', { class: 's' }, String(r.ts).replace('T', ' ').slice(0, 16) + '  \u00B7  ' + (r.user || ''))))); });
      }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, load)); });
    }
    load();
  }
  ADM.openAudit = function (q) { var b = h('div'); LMS.sheet({ title: 'History: ' + q.title, body: b, wide: true }); auditList(b, q.id); };
  VIEWS.audit = function (box) { box.appendChild(ADM.head('Exam history', null, '#/more')); box.appendChild(h('div', { class: 'notice info' }, 'Who created, changed, published, started, submitted or marked exams and bank questions.')); auditList(box, ''); };

  /* ---------- the action sheet for one quiz ---------- */
  ADM.quizSheet = function (q) {
    var mode = modeOf(q), exam = mode !== 'practice', canMon = ADM.can('monitor'), edit = q.canEdit;
    var info = h('div', null, h('div', { class: 'muted small mb' }, [clsLabel(q.cls), q.subject, { exam: 'Exam / quiz', practice: 'Practice', competition: 'Competition' }[mode], q.questionCount + ' questions', q.minutes ? q.minutes + ' min' : 'untimed', q.published ? 'Published' : 'Draft'].filter(Boolean).join('  \u00B7  ')),
      h('div', { class: 'tcount' }, tile(q.attempts, 'Attempts'), tile(q.totalMarks, 'Marks')));
    ADM.actionSheet(q.title, info, [
      { label: 'Results and analysis', icon: 'chart', cls: 'primary', fn: function () { ADM.openAnalytics(q); } },
      { label: 'Live monitor', icon: 'eye', hide: !(exam && mode === 'exam' && canMon), fn: function () { ADM.openMonitor(q); } },
      { label: 'Competition console', icon: 'play', hide: mode !== 'competition', fn: function () { ADM.openCompetition(q); } },
      { label: 'Mark written answers', icon: 'edit', hide: mode !== 'exam' || !ADM.can('grade'), fn: function () { ADM.openEvaluate(q); } },
      { label: 'Security report', icon: 'shield', hide: !(mode === 'exam' && canMon), fn: function () { ADM.openSecurity(q); } },
      { label: 'Publish or hide results and answers', icon: 'check', hide: !edit || mode === 'practice', fn: function () { ADM.openRelease(q); } },
      { label: 'Edit questions and settings', icon: 'edit', hide: !edit, fn: function () { ADM.openQuizBuilder(q); } },
      { label: q.published ? 'Unpublish (hide from students)' : 'Publish to students', icon: q.published ? 'x' : 'check', hide: !edit, fn: function () { LMS.call('quizzes.save', { item: { id: q.id, published: !q.published } }).then(function () { LMS.toast(q.published ? 'Hidden from students' : 'Published', 'ok'); ADM.reload(); }, LMS.fail); } },
      { label: 'Make a copy', icon: 'plus', hide: !edit, fn: function () { LMS.call('quiz.copy', { id: q.id }).then(function () { LMS.toast('Copy created as a draft', 'ok'); ADM.reload(); }, LMS.fail); } },
      { label: 'History', icon: 'clock', hide: !ADM.can('reports') && !canMon, fn: function () { ADM.openAudit(q); } },
      { label: 'Delete (and all results)', icon: 'trash', cls: 'danger', hide: !edit, fn: function () { LMS.confirm('Delete "' + q.title + '" and all its results? This cannot be undone.', 'Delete', true).then(function (ok) { if (ok) LMS.call('quizzes.del', { id: q.id }).then(function () { LMS.toast('Deleted', 'ok'); ADM.reload(); }, LMS.fail); }); } }]);
  };

  /* ---------- entry points on the Content > Quizzes tab ---------- */
  var baseContent = VIEWS.content;
  VIEWS.content = function (box) {
    baseContent(box);
    if (S.tab.content !== 'quizzes') return;
    var seg = box.querySelector('.seg'); if (!seg) return;
    var bar = h('div', { class: 'row wrap sp', style: 'margin:8px 0' });
    if (ADM.can('content')) {
      bar.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { ADM.openQuizBuilder(null, { mode: 'practice' }); } }, 'New practice'));
      bar.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { ADM.openQuizBuilder(null, { mode: 'competition' }); } }, 'New competition'));
      bar.appendChild(h('button', { class: 'btn sm primary', type: 'button', onclick: function () { ADM.aiGenerator({}); } }, LMS.icon('gear', 16), 'AI question generator'));
    }
    seg.parentNode.insertBefore(bar, seg.nextSibling);
  };
})();
