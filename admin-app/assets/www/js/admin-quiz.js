/* LMS Admin - quiz builder (all 9 question types, sections, passages, settings, security, release, import/export) */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  var PRESETS = {
    weekly: { n: 'Weekly test', mode: 'exam', min: 15, att: 1, lvl: 'standard', result: 'instant', review: 'afterSubmit' },
    unit: { n: 'Unit test', mode: 'exam', min: 40, att: 1, lvl: 'standard', result: 'instant', review: 'afterClose' },
    monthly: { n: 'Monthly test', mode: 'exam', min: 45, att: 1, lvl: 'standard', result: 'afterClose', review: 'afterClose' },
    quarterly: { n: 'Quarterly examination', mode: 'exam', min: 90, att: 1, lvl: 'high', result: 'manual', review: 'manual', fs: true },
    half: { n: 'Half-yearly examination', mode: 'exam', min: 120, att: 1, lvl: 'high', result: 'manual', review: 'manual', fs: true },
    annual: { n: 'Annual examination', mode: 'exam', min: 150, att: 1, lvl: 'high', result: 'manual', review: 'manual', fs: true },
    practice: { n: 'Practice examination', mode: 'practice', min: 0, att: 0, lvl: 'low', result: 'instant', review: 'afterSubmit' },
    revision: { n: 'Revision test', mode: 'exam', min: 45, att: 2, lvl: 'low', result: 'instant', review: 'afterSubmit' },
    comp: { n: 'Competition quiz', mode: 'competition', min: 0, att: 1, lvl: 'low', result: 'instant', review: 'afterSubmit' },
    mock: { n: 'Board-style mock examination', mode: 'exam', min: 90, att: 1, lvl: 'high', result: 'afterClose', review: 'afterClose', fs: true }
  };
  ADM.EXAM_PRESETS = PRESETS;
  function dt(v) { return v ? String(v).slice(0, 16) : ''; }  // the server keeps school-time text like 2026-12-25T10:00
  function row(label, el, hint) { return h('div', { class: 'field' }, label ? h('label', null, label) : null, el, hint ? h('small', { class: 'muted' }, hint) : null); }
  function chk(obj, k, label, hint) { return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!obj[k], onchange: function (e) { obj[k] = e.target.checked; } }), h('span', null, label), hint ? h('small', { class: 'muted' }, hint) : null); }
  function num(obj, k, min, step) { return h('input', { class: 'input', type: 'number', min: min, step: step || 1, value: obj[k] === undefined ? '' : obj[k], oninput: function (e) { obj[k] = e.target.value === '' ? '' : Number(e.target.value); } }); }
  function sel(obj, k, opts) { var s = h('select', { class: 'input', onchange: function (e) { obj[k] = e.target.value; } }); opts.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (String(obj[k]) === String(o[0])) op.selected = true; s.appendChild(op); }); return s; }

  /* ------------------------------ CSV (single/multiple choice, true/false, short, fill, numerical) ------------------------------ */
  var CSV_HEAD = ['Type', 'Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Option E', 'Option F', 'Answer', 'Marks', 'Negative', 'Difficulty', 'Chapter', 'Topic', 'Explanation', 'Section'];
  ADM.csvParse = function (text) {
    var rows = [], row2 = [], cur = '', q = false, i, c;
    text = String(text || '').replace(/^\uFEFF/, '');
    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (q) { if (c === '"') { if (text.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { row2.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text.charAt(i + 1) === '\n') i++; row2.push(cur); cur = ''; if (row2.some(function (x) { return x !== ''; })) rows.push(row2); row2 = []; }
      else cur += c;
    }
    row2.push(cur); if (row2.some(function (x) { return x !== ''; })) rows.push(row2);
    return rows;
  };
  ADM.csvToQuestions = function (text) {
    var rows = ADM.csvParse(text), out = [], problems = [];
    if (!rows.length) return { items: out, problems: ['The file is empty'] };
    var head = rows[0].map(function (x) { return x.trim().toLowerCase(); }), ix = {}; head.forEach(function (x, i) { ix[x] = i; });
    function g(r, k) { return ix[k] === undefined ? '' : String(r[ix[k]] || '').trim(); }
    rows.slice(1).forEach(function (r, n) {
      var t = QE.typeOf(g(r, 'type')) || 'mcq', o = { t: t, q: g(r, 'question'), m: g(r, 'marks') || 1, n: g(r, 'negative'), d: g(r, 'difficulty'), ch: g(r, 'chapter'), tp: g(r, 'topic'), e: g(r, 'explanation'), sc: g(r, 'section') }, ans = g(r, 'answer'), opts = [];
      for (var k = 0; k < 6; k++) { var v = g(r, 'option ' + LET.charAt(k).toLowerCase()); if (v) opts.push(v); }
      function L(s) { var i2 = LET.indexOf(String(s).trim().toUpperCase()); return i2; }
      if (t === 'mcq') { o.o = opts; o.a = L(ans); } else if (t === 'msq') { o.o = opts; o.a = ans.split(/[,; ]+/).filter(Boolean).map(L); }
      else if (t === 'tf') { o.a = /^(t|true|yes)$/i.test(ans) ? 0 : /^(f|false|no)$/i.test(ans) ? 1 : undefined; }
      else if (t === 'short') { o.a = ans.split('|'); } else if (t === 'fib') { o.a = ans.split('||').map(function (b) { return b.split('|'); }); } else if (t === 'num') { o.a = ans; }
      else { problems.push('Row ' + (n + 2) + ': type "' + t + '" is not supported in CSV - use JSON for it'); return; }
      out.push(o);
    });
    return { items: out, problems: problems };
  };
  ADM.questionsToCSV = function (qs) {
    var rows = [CSV_HEAD];
    qs.forEach(function (x) {
      var q = QE.norm(x), ans = '';
      if (q.t === 'mcq' || q.t === 'ar') ans = LET.charAt(q.a); else if (q.t === 'msq') ans = (q.a || []).map(function (i) { return LET.charAt(i); }).join(','); else if (q.t === 'tf') ans = q.a === 0 ? 'True' : 'False';
      else if (q.t === 'short') ans = (q.a || []).join('|'); else if (q.t === 'fib') ans = (q.a || []).map(function (b) { return b.join('|'); }).join('||'); else if (q.t === 'num') ans = q.a === undefined ? '' : q.a; else return;
      var os = q.t === 'mcq' || q.t === 'msq' ? q.o : []; var r = [q.t, q.q];
      for (var k = 0; k < 6; k++) r.push(os[k] || '');
      rows.push(r.concat([ans, q.m, q.n || '', q.d || '', q.ch || '', q.tp || '', q.e || '', q.sc || '']));
    });
    return ADM.toCSV(rows);
  };
  ADM.questionsToText = function (qs) {
    return qs.map(function (x, i) { var q = QE.norm(x), s = (i + 1) + '. ' + (q.t === 'ar' ? 'Assertion: ' + q.s + ' Reason: ' + q.r : q.q) + '\n'; (q.o || []).forEach(function (o, k) { s += LET.charAt(k).toLowerCase() + ') ' + o + '\n'; }); return s + 'Answer: ' + QE.answerText(q) + '\n'; }).join('\n');
  };

  /* ------------------------------ builder ------------------------------ */
  function loadFull(q) { return q ? LMS.call('quizzes.get', { id: q.id }) : Promise.resolve(null); }
  ADM.openQuizBuilder = function (q0, seed) {
    ADM.loadSubjects().then(function () { return loadFull(q0); }).then(function (q) { build(q, seed); }, LMS.fail);
  };
  ADM.openQuiz = function () { ADM.openQuizBuilder(); };

  function build(q, seed) {
    seed = seed || {};
    var cfgIn = q && q.cfg ? JSON.parse(JSON.stringify(q.cfg)) : null;
    var cfg = cfgIn || { mode: seed.mode || 'exam', rq: false, ro: false, pool: 0, hard: false, pass: 0, result: 'instant', review: 'afterSubmit', fb: 'immediate', hints: true, inst: '', sec: { lvl: 'standard', fs: false, show: true, act: 'flag' }, comp: { perQ: 20, speed: true, base: 100, teams: [], top: 3 } };
    cfg.sec = cfg.sec || {}; cfg.comp = cfg.comp || {}; var groups = (cfg.groups || seed.groups || []).map(function (g) { return JSON.parse(JSON.stringify(g)); });
    var qs = (q ? q.questions : (seed.questions || [])).map(function (x) { return JSON.parse(JSON.stringify(x)); });
    if (!q && !qs.length) qs = [ADM.qBlank('mcq')];
    qs.forEach(function (x) { if (x.o) { x.o = x.o.slice(); } });
    var secNames = []; qs.forEach(function (x) { if (x.sc && secNames.indexOf(x.sc) < 0) secNames.push(x.sc); });
    var locked = q && q.attempts > 0, open = -1, tab = 'basics', m, tabs = h('div', { class: 'seg' }), holder = h('div');
    var meta = LMS.form([
      { k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), max: 60 }, { k: 'title', label: 'Title', req: true, max: 120 },
      { k: 'minutes', label: 'Time limit in minutes (0 = no limit)', type: 'number', min: 0 }, { k: 'maxAttempts', label: 'Attempts per student (0 = unlimited, practice only)', type: 'number', min: 0 },
      { k: 'openFrom', label: 'Opens at (optional)', type: 'datetime' }, { k: 'openTill', label: 'Closes at (optional)', type: 'datetime' }],
      q ? Object.assign({}, q, { openFrom: dt(q.openFrom), openTill: dt(q.openTill) }) : { cls: seed.cls || ADM.defCls(), subject: seed.subject || '', title: seed.title || '', minutes: 30, maxAttempts: 1 });
    var pub = { published: q ? !!q.published : false };

    /* ---- basics ---- */
    function basics() {
      var w = h('div'), tp = h('select', { class: 'input', onchange: function (e) { applyPreset(e.target.value); } }, h('option', { value: '' }, 'Choose a template (optional)'));
      Object.keys(PRESETS).forEach(function (k) { tp.appendChild(h('option', { value: k }, PRESETS[k].n)); });
      w.appendChild(row('Exam template', tp, 'Fills in sensible time, attempts, security and result settings. You can change everything afterwards.'));
      w.appendChild(row('Type of activity', h('div', { class: 'seg' }, [['exam', 'Examination'], ['practice', 'Practice'], ['competition', 'Competition']].map(function (x) { return h('button', { type: 'button', class: cfg.mode === x[0] ? 'on' : '', onclick: function () { cfg.mode = x[0]; if (cfg.mode === 'practice') { cfg.sec.lvl = 'low'; } show(); } }, x[1]); }))));
      w.appendChild(meta.el);
      w.appendChild(row('Instructions shown to students (optional)', h('textarea', { class: 'input', rows: 3, maxlength: 1200, value: cfg.inst || '', oninput: function (e) { cfg.inst = e.target.value; } })));
      w.appendChild(row('Pass marks (optional)', num(cfg, 'pass', 0, 0.5)));
      w.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: pub.published, onchange: function (e) { pub.published = e.target.checked; } }), h('span', null, 'Published (students can see it)'), h('small', { class: 'muted' }, 'Leave this off while you are still checking the questions.')));
      return w;
    }
    function applyPreset(k) {
      var p = PRESETS[k]; if (!p) return; cfg.mode = p.mode; cfg.tpl = k; cfg.sec.lvl = p.lvl; cfg.sec.fs = !!p.fs; cfg.result = p.result; cfg.review = p.review;
      var v = meta.get(false) || {}; v.minutes = p.min; v.maxAttempts = p.att; if (!v.title) v.title = p.n; meta = rebuildMeta(v); show();
    }
    function rebuildMeta(v) {
      return LMS.form([{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), max: 60 }, { k: 'title', label: 'Title', req: true, max: 120 }, { k: 'minutes', label: 'Time limit in minutes (0 = no limit)', type: 'number', min: 0 }, { k: 'maxAttempts', label: 'Attempts per student (0 = unlimited, practice only)', type: 'number', min: 0 }, { k: 'openFrom', label: 'Opens at (optional)', type: 'datetime' }, { k: 'openTill', label: 'Closes at (optional)', type: 'datetime' }], v);
    }

    /* ---- questions ---- */
    function marksTotal() { return QE.totalMarks(qs.map(function (x) { return QE.norm(x); })); }
    function questions() {
      var w = h('div'), list = h('div');
      if (locked) w.appendChild(h('div', { class: 'notice' }, 'Students have already attempted this ' + (cfg.mode === 'practice' ? 'activity' : 'exam') + ', so its questions are locked to keep results fair. Use "Make a copy" to change questions.'));
      w.appendChild(h('div', { class: 'row between' }, h('b', null, qs.length + ' questions  \u00B7  ' + marksTotal() + ' marks'), h('span', { class: 'muted small' }, secNames.length ? secNames.length + ' sections' : '')));
      var bar = h('div', { class: 'row wrap sp mt-s' });
      function tbtn(label, icon, fn, cls) { bar.appendChild(h('button', { class: 'btn sm ' + (cls || ''), type: 'button', disabled: locked && fn !== 'x', onclick: fn }, icon ? LMS.icon(icon, 16) : null, label)); }
      var addSel = h('select', { class: 'input', style: 'width:auto', onchange: function (e) { if (!e.target.value) return; qs.push(ADM.qBlank(e.target.value)); open = qs.length - 1; e.target.value = ''; show(); } }, h('option', { value: '' }, '+ Add question...'));
      QE.TYPES.forEach(function (t) { addSel.appendChild(h('option', { value: t }, QE.TYPE_LABEL[t])); }); addSel.disabled = !!locked; bar.appendChild(addSel);
      tbtn('From bank', 'quiz', function () { var cv = meta.get(false) || {}; ADM.bankPicker(cv.cls || ADM.defCls(), cv.subject || '', function (list2) { qs = qs.filter(function (x) { return (x.q || x.s || '').trim(); }).concat(list2); show(); }); });
      tbtn('AI generator', 'gear', function () { var cv = meta.get(false) || {}; ADM.aiGenerator({ cls: cv.cls, subject: cv.subject, forQuiz: true, onQuestions: function (items, grp) { qs = qs.filter(function (x) { return (x.q || x.s || '').trim(); }).concat(items); grp.forEach(function (g) { if (!groups.some(function (x) { return x.id === g.id; })) groups.push(g); }); show(); } }); });
      tbtn('Paste / import', 'upload', function () { var cv = meta.get(false) || {}; ADM.pasteImporter({ cls: cv.cls, subject: cv.subject, forQuiz: true, onDone: function (items, grp) { qs = qs.filter(function (x) { return (x.q || x.s || '').trim(); }).concat(items); grp.forEach(function (g) { if (!groups.some(function (x) { return x.id === g.id; })) groups.push(g); }); show(); } }); });
      tbtn('Quality review', 'check', function () { var cv = meta.get(false) || {}; ADM.reviewFlow(qs.map(function (x) { return QE.norm(x); }), { cls: cv.cls, subject: cv.subject }, function (nq) { nq.forEach(function (x, i) { var k = qs[i]; if (k) { ['q', 'o', 'e', 'h', 'd', 'tp', 'm'].forEach(function (f) { if (x[f] !== undefined) k[f] = x[f]; }); } }); show(); }); });
      tbtn('Passages', 'book', function () { passages(); });
      tbtn('Export', 'share', function () { exportMenu(); });
      w.appendChild(bar);
      if (secNames.length || true) {
        var sc = h('div', { class: 'row wrap mt-s' }, h('span', { class: 'small bold', style: 'margin-right:8px' }, 'Sections:'));
        secNames.forEach(function (s, i) { sc.appendChild(h('span', { class: 'chip on' }, s, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove section', onclick: function () { LMS.confirm('Remove section "' + s + '"? Its questions stay but lose the section name.', 'Remove', true).then(function (ok) { if (!ok) return; secNames.splice(i, 1); qs.forEach(function (x) { if (x.sc === s) x.sc = ''; }); show(); }); } }, '\u2715'))); });
        sc.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { ADM.ask('New section', 'Section name (e.g. Section A - Objective)', '', function (n) { if (n && n.trim() && secNames.indexOf(n.trim()) < 0) { secNames.push(n.trim()); show(); } }); } }, '+ Section'));
        w.appendChild(sc);
      }
      qs.forEach(function (x, i) {
        var is = ADM.qIssues(x), err = is.some(function (k) { return k.l === 'e'; }), card = h('div', { class: 'qcard' + (err ? ' qerr' : '') });
        var head = h('div', { class: 'qhead', role: 'button', tabindex: 0, onclick: function () { open = open === i ? -1 : i; show(); } },
          h('b', null, (i + 1) + '.'), h('span', { class: 'badge' }, QE.TYPE_LABEL[QE.typeOf(x.t) || 'mcq']), h('span', { class: 'grow qsum' }, ADM.qSummary(x) || '(empty)'), h('span', { class: 'small bold' }, (Number(x.m) || 0) + 'm'), err ? h('span', { class: 'badge bad' }, 'fix') : null);
        card.appendChild(head);
        if (open === i) {
          var ed = ADM.qEditor(x, { uid: 'q' + i, onType: function () { show(); }, onChange: function () { var s2 = head.querySelector('.qsum'); if (s2) s2.textContent = ADM.qSummary(x) || '(empty)'; } });
          var acts = h('div', { class: 'row wrap sp', style: 'margin-bottom:8px' });
          var secSel = h('select', { class: 'input', style: 'width:auto', onchange: function (e) { x.sc = e.target.value; } }, h('option', { value: '' }, 'No section')); secNames.forEach(function (s) { var o = h('option', { value: s }, s); if (x.sc === s) o.selected = true; secSel.appendChild(o); });
          var gSel = h('select', { class: 'input', style: 'width:auto', onchange: function (e) { x.g = e.target.value; } }, h('option', { value: '' }, 'No passage')); groups.forEach(function (g) { var o = h('option', { value: g.id }, g.title || g.id); if (x.g === g.id) o.selected = true; gSel.appendChild(o); });
          acts.appendChild(secSel); acts.appendChild(gSel);
          acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { if (i > 0) { var t = qs[i]; qs[i] = qs[i - 1]; qs[i - 1] = t; open = i - 1; show(); } } }, '\u25B2'));
          acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { if (i < qs.length - 1) { var t = qs[i]; qs[i] = qs[i + 1]; qs[i + 1] = t; open = i + 1; show(); } } }, '\u25BC'));
          acts.appendChild(h('button', { class: 'btn sm', type: 'button', onclick: function () { var c = JSON.parse(JSON.stringify(ADM.qClean(x))); qs.splice(i + 1, 0, c); open = i + 1; show(); } }, 'Duplicate'));
          acts.appendChild(h('button', { class: 'btn sm danger', type: 'button', onclick: function () { qs.splice(i, 1); open = -1; show(); } }, 'Delete'));
          card.appendChild(acts); card.appendChild(ed.el);
        }
        list.appendChild(card);
      });
      w.appendChild(list); return w;
    }
    function passages() {
      var body = h('div'), mm;
      function draw() {
        LMS.clear(body);
        body.appendChild(h('div', { class: 'muted small' }, 'A passage, case study or picture can be shared by several questions. Students see it above each of those questions.'));
        groups.forEach(function (g, i) {
          body.appendChild(h('div', { class: 'card' }, h('div', { class: 'field' }, h('label', null, 'Title'), h('input', { class: 'input', value: g.title || '', oninput: function (e) { g.title = e.target.value; } })),
            h('div', { class: 'field' }, h('label', null, 'Text'), h('textarea', { class: 'input', rows: 5, value: g.text || '', oninput: function (e) { g.text = e.target.value; } })),
            h('div', { class: 'field' }, h('label', null, 'Picture link (optional)'), h('input', { class: 'input', value: g.img || '', oninput: function (e) { g.img = e.target.value; } })),
            h('button', { class: 'btn sm danger', type: 'button', onclick: function () { groups.splice(i, 1); qs.forEach(function (x) { if (x.g === g.id) x.g = ''; }); draw(); } }, 'Remove')));
        });
        body.appendChild(h('button', { class: 'btn', type: 'button', onclick: function () { var n = 1; while (groups.some(function (g) { return g.id === 'P' + n; })) n++; groups.push({ id: 'P' + n, title: 'Passage ' + n, text: '' }); draw(); } }, '+ Add passage'));
      }
      draw(); mm = LMS.sheet({ title: 'Passages and case studies', body: body, wide: true, footer: [h('button', { class: 'btn primary', onclick: function () { mm.close(); show(); } }, 'Done')] });
    }
    function exportMenu() {
      var clean = qs.map(function (x) { return QE.norm(x); }), v = meta.get(false) || {};
      ADM.actionSheet('Export questions', h('div', { class: 'muted small' }, clean.length + ' questions'), [
        { label: 'JSON (all question types, re-importable)', icon: 'share', fn: function () { LMS.saveFile((v.title || 'quiz') + '.json', JSON.stringify(QP.exportQuiz({ title: v.title, class: v.cls, subject: v.subject }, clean, groups), null, 1), 'application/json'); } },
        { label: 'CSV (choice, true/false, short, fill, numerical)', icon: 'share', fn: function () { LMS.saveFile((v.title || 'quiz') + '.csv', ADM.questionsToCSV(clean), 'text/csv'); } },
        { label: 'Plain text', icon: 'share', fn: function () { LMS.saveFile((v.title || 'quiz') + '.txt', ADM.questionsToText(clean), 'text/plain'); } },
        { label: 'Download CSV template', icon: 'share', fn: function () { LMS.saveFile('questions-template.csv', ADM.toCSV([CSV_HEAD, ['mcq', 'What is 2 + 2?', '3', '4', '5', '6', '', '', 'B', '1', '0', 'easy', 'Number sense', 'Addition', '2 + 2 = 4', 'Section A'], ['fib', 'The capital of India is ___.', '', '', '', '', '', '', 'New Delhi|Delhi', '1', '0', 'easy', '', '', '', '']]), 'text/csv'); } }]);
    }

    /* ---- settings ---- */
    function settings() {
      var w = h('div'), sec = cfg.sec, lvl = { low: 'Low', standard: 'Standard', high: 'High' };
      var LV = { low: { w1: 3, w2: 6, max: 0 }, standard: { w1: 2, w2: 4, max: 6 }, high: { w1: 1, w2: 3, max: 5 } };
      w.appendChild(h('h3', null, 'Order'));
      w.appendChild(chk(cfg, 'rq', 'Shuffle the order of questions for each student')); w.appendChild(chk(cfg, 'ro', 'Shuffle answer options (choice, matching and ordering questions)'));
      w.appendChild(row('Random pool: give each student this many questions out of all (0 = all)', num(cfg, 'pool', 0)));
      w.appendChild(h('h3', { style: 'margin-top:14px' }, 'Marks'));
      w.appendChild(h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', type: 'button', disabled: !!locked, onclick: function () { ADM.ask('Negative marking', 'Marks lost for a wrong answer: a number, or a fraction of the marks (0.25 = quarter). Applies to every choice question.', '0.25', function (n) { n = Number(n); if (!(n >= 0)) return LMS.toast('Enter a number', 'bad'); qs.forEach(function (x) { var t = QE.typeOf(x.t); if (t === 'mcq' || t === 'msq' || t === 'tf' || t === 'ar') x.n = n < 1 && n > 0 ? Math.round((Number(x.m) || 1) * n * 100) / 100 : n; }); LMS.toast('Negative marking set on choice questions', 'ok'); show(); }); } }, 'Set negative marking for all choice questions'),
        h('button', { class: 'btn sm', type: 'button', disabled: !!locked, onclick: function () { qs.forEach(function (x) { delete x.n; }); LMS.toast('Negative marking removed', 'ok'); } }, 'Remove negative marking')));
      w.appendChild(h('div', { class: 'muted small mt-s' }, 'Negative marks are set per question (open a question to see "Marks lost for a wrong answer"). Leaving a question blank never loses marks.'));
      if (cfg.mode !== 'competition') {
        w.appendChild(h('h3', { style: 'margin-top:14px' }, 'Time'));
        w.appendChild(chk(cfg, 'hard', 'The closing time ends everyone\'s exam, even if they started late', 'Otherwise each student gets the full time from when they start.'));
        w.appendChild(h('h3', { style: 'margin-top:14px' }, cfg.mode === 'practice' ? 'Feedback' : 'Results and answers'));
        if (cfg.mode === 'practice') { w.appendChild(row('Feedback', sel(cfg, 'fb', [['immediate', 'Show the answer right after each question'], ['afterSubmit', 'Show answers after finishing']]))); w.appendChild(chk(cfg, 'hints', 'Allow hints')); }
        w.appendChild(row('Students see their result', sel(cfg, 'result', [['instant', 'Immediately after submitting'], ['afterClose', 'After the closing time'], ['manual', 'When I release it']])));
        w.appendChild(row('Students can review correct answers', sel(cfg, 'review', [['never', 'Never'], ['afterSubmit', 'After submitting'], ['afterClose', 'After the closing time'], ['manual', 'When I release them']])));
        if (q) w.appendChild(h('div', { class: 'row wrap sp' }, h('button', { class: 'btn sm', type: 'button', onclick: function () { LMS.call('quiz.release', { id: q.id, results: !cfg.resultsOut }).then(function (r) { cfg.resultsOut = !cfg.resultsOut; LMS.toast(cfg.resultsOut ? 'Results released' : 'Results hidden again', 'ok'); }, LMS.fail); } }, 'Release / hide results now'), h('button', { class: 'btn sm', type: 'button', onclick: function () { LMS.call('quiz.release', { id: q.id, answers: !cfg.answersOut }).then(function () { cfg.answersOut = !cfg.answersOut; LMS.toast(cfg.answersOut ? 'Answers released' : 'Answers hidden again', 'ok'); }, LMS.fail); } }, 'Release / hide answers now')));
      }
      if (cfg.mode === 'exam') {
        w.appendChild(h('h3', { style: 'margin-top:14px' }, 'Security monitoring'));
        w.appendChild(h('div', { class: 'notice info' }, 'The portal records when a student leaves the exam page, exits full screen, reloads or goes offline, and shows you the record. A browser cannot prove cheating, and these records never change marks. Use them as a reason to look, not as proof.'));
        w.appendChild(row('Level', h('div', { class: 'seg' }, ['low', 'standard', 'high'].map(function (k) { return h('button', { type: 'button', class: sec.lvl === k ? 'on' : '', onclick: function () { sec.lvl = k; sec.w1 = LV[k].w1; sec.w2 = LV[k].w2; sec.max = LV[k].max; show(); } }, lvl[k]); })),
          { low: 'Records only leaving the page for good and a second login. Gentle.', standard: 'Records tab switches, losing focus, leaving full screen, reloads and second logins.', high: 'Everything in Standard plus connection drops. Stricter warnings.' }[sec.lvl]));
        if (sec.w1 === undefined) { sec.w1 = LV[sec.lvl].w1; sec.w2 = LV[sec.lvl].w2; sec.max = LV[sec.lvl].max; }
        w.appendChild(h('div', { class: 'qmini' }, row('First reminder after', num(sec, 'w1', 1)), row('Stronger reminder after', num(sec, 'w2', 1)), row('Limit (0 = none)', num(sec, 'max', 0))));
        w.appendChild(row('When the limit is reached', sel(sec, 'act', [['flag', 'Flag it for me to review (student keeps going)'], ['submit', 'Submit the exam automatically']])));
        w.appendChild(chk(sec, 'fs', 'Ask students to use full screen (not available on every phone)')); w.appendChild(chk(sec, 'show', 'Show students gentle reminders'));
        w.appendChild(row('Keep security records for (days)', num(sec, 'keep', 30)));
      }
      if (cfg.mode === 'competition') {
        var cp = cfg.comp;
        w.appendChild(h('h3', null, 'Competition'));
        w.appendChild(h('div', { class: 'qmini' }, row('Seconds per question', num(cp, 'perQ', 5)), row('Base points per mark', num(cp, 'base', 10)), row('Winners shown', num(cp, 'top', 1))));
        w.appendChild(chk(cp, 'speed', 'Faster correct answers earn more points (up to 2x)'));
        w.appendChild(row('Teams (optional, comma separated)', h('input', { class: 'input', value: (cp.teams || []).join(', '), placeholder: 'Red, Blue, Green', oninput: function (e) { cp.teams = e.target.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean); } })));
        w.appendChild(h('div', { class: 'muted small' }, 'You run a competition from its page: open the lobby, start, reveal and move to the next question. About 60 students at a time works well.'));
      }
      return w;
    }

    /* ---- preview ---- */
    function preview() {
      var w = h('div'), stu = false, list = h('div');
      function draw() { LMS.clear(list); qs.forEach(function (x, i) { var c = h('div', { class: 'card' }, h('b', null, 'Question ' + (i + 1)), ADM.qPreview(x, stu)); list.appendChild(c); }); }
      w.appendChild(h('div', { class: 'seg' }, [['Teacher view (answers shown)', false], ['Student view', true]].map(function (x) { return h('button', { type: 'button', onclick: function (e) { stu = x[1]; [].forEach.call(e.currentTarget.parentNode.children, function (c) { c.classList.remove('on'); }); e.currentTarget.classList.add('on'); draw(); }, class: x[1] === stu ? 'on' : '' }, x[0]); })));
      var all = qs.map(function (x) { return ADM.qIssues(x); }), errs = all.filter(function (is) { return is.some(function (k) { return k.l === 'e'; }); }).length, warns = all.reduce(function (s, is) { return s + is.filter(function (k) { return k.l === 'w'; }).length; }, 0);
      w.appendChild(h('div', { class: 'notice ' + (errs ? '' : 'info'), style: 'margin:10px 0' }, qs.length + ' questions, ' + marksTotal() + ' marks. ' + (errs ? errs + ' question(s) need fixing before you can save.' : 'No errors.') + (warns ? ' ' + warns + ' suggestion(s).' : '')));
      w.appendChild(list); draw(); return w;
    }

    function show() {
      LMS.clear(tabs); [['basics', 'Basics'], ['questions', 'Questions'], ['settings', 'Settings'], ['preview', 'Preview']].forEach(function (t) { tabs.appendChild(h('button', { type: 'button', class: tab === t[0] ? 'on' : '', onclick: function () { if (tab === 'basics') keep = meta.get(false) || keep; tab = t[0]; show(); } }, t[1])); });
      LMS.clear(holder); holder.appendChild(tab === 'basics' ? basics() : tab === 'questions' ? questions() : tab === 'settings' ? settings() : preview());
    }
    var keep = {};
    var saveBtn = h('button', { class: 'btn primary', type: 'button' }, q ? 'Save changes' : 'Save'), actions = [saveBtn];
    if (q && locked) actions.unshift(h('button', { class: 'btn', type: 'button', onclick: function () { LMS.call('quiz.copy', { id: q.id }).then(function (r) { LMS.toast('Copy created', 'ok'); m.close(); ADM.reload(); LMS.call('quizzes.get', { id: r.id }).then(function (nq) { build(nq); }); }, LMS.fail); } }, 'Make a copy'));
    saveBtn.addEventListener('click', function () {
      var v = meta.get(true); if (!v) { tab = 'basics'; show(); return; }
      var bad = -1; qs.forEach(function (x, i) { if (bad < 0 && ADM.qIssues(x).some(function (k) { return k.l === 'e'; })) bad = i; });
      if (bad >= 0) { tab = 'questions'; open = bad; show(); return LMS.toast('Question ' + (bad + 1) + ' needs fixing', 'bad'); }
      if (!qs.length) return LMS.toast('Add at least one question', 'bad');
      var cleaned = qs.map(function (x) { return ADM.qClean(x); });
      var item = { cls: v.cls, subject: v.subject, title: v.title, minutes: Number(v.minutes) || 0, maxAttempts: cfg.mode === 'practice' ? Number(v.maxAttempts) || 0 : Math.max(1, Number(v.maxAttempts) || 1), openFrom: v.openFrom ? String(v.openFrom).slice(0, 16) : '', openTill: v.openTill ? String(v.openTill).slice(0, 16) : '', published: pub.published, questions: cleaned };
      var c2 = JSON.parse(JSON.stringify(cfg)); c2.groups = groups.filter(function (g) { return cleaned.some(function (x) { return x.g === g.id; }); }); item.cfg = c2; if (q) item.id = q.id;
      LMS.busy(saveBtn, LMS.call('quizzes.save', { item: item })).then(function (r) { LMS.toast('Saved', 'ok'); m.close(); ADM.reload(); if (seed.after) seed.after(r); }, function (e) {
        if (e.code === 'locked') return LMS.alert ? LMS.alert(e.message) : LMS.toast(e.message, 'bad'); LMS.fail(e);
      });
    });
    m = LMS.sheet({ title: q ? 'Edit: ' + q.title : 'New ' + (seed.mode === 'practice' ? 'practice' : seed.mode === 'competition' ? 'competition' : 'exam / quiz'), body: h('div', null, tabs, holder), footer: actions, wide: true, modal: true });
    show();
  }
})();
