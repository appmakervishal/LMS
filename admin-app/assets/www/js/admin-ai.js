/* LMS Admin - AI Question Generator (prompt builder + paste importer + repair + quality review).
   Works with ANY chat AI by copy and paste. The optional direct link (server-side keys) is only a shortcut. Nothing here is published automatically. */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM;
  var STAGES = ['Configure', 'Prompt', 'Copy', 'External AI', 'Paste', 'Validate', 'Preview', 'Approve', 'Save draft', 'Publish'];
  function stageBar(i) {
    var bar = h('div', { class: 'stages', role: 'list', 'aria-label': 'Progress' });
    STAGES.forEach(function (s, k) { bar.appendChild(h('span', { role: 'listitem', class: 'stg' + (k < i ? ' done' : k === i ? ' now' : '') }, h('i', null, k < i ? '\u2713' : k + 1), h('em', null, s))); });
    return bar;
  }
  ADM.copyText = function (text, area) {
    function manual() { if (area) { area.focus(); area.select(); } LMS.toast('Select the text and copy it (long-press > Copy)', 'bad'); return false; }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { LMS.toast('Copied', 'ok'); }, function () { legacy(); }); return true; }
    } catch (e) {}
    function legacy() { var ta = area || h('textarea', { style: 'position:fixed;left:-999px;top:0' }, text); if (!area) { ta.value = text; document.body.appendChild(ta); } ta.focus(); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} if (!area && ta.parentNode) ta.parentNode.removeChild(ta); if (ok) LMS.toast('Copied', 'ok'); else manual(); return ok; }
    return legacy();
  };
  /* a small text-entry sheet (window.prompt does not work inside the Android WebView) */
  ADM.ask = function (title, label, value, cb) {
    var inp = h('input', { class: 'input', value: value || '', 'aria-label': label }), ok = h('button', { class: 'btn primary', type: 'button' }, 'OK'), m;
    function go() { var v = inp.value; m.close(); cb(v); }
    ok.addEventListener('click', go); inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    m = LMS.sheet({ title: title, body: h('div', { class: 'field' }, h('label', null, label), inp), footer: [ok] }); setTimeout(function () { inp.focus(); }, 250);
  };
  var VER = { '': 'Not checked', teacher: 'Teacher checked', official: 'Official source checked' };

  /* =========================================================================================
     Paste AI response / import file
     opts: { cls, subject, forQuiz, ai (mark as AI generated), wanted (expected count), raw, onDone(items, groups, meta) }  */
  ADM.pasteImporter = function (opts) {
    opts = opts || {};
    var m, body = h('div'), items = [], groups = [], meta = {}, problems = [], rawText = '', stat = h('div');
    var ta = h('textarea', { class: 'input', rows: 9, placeholder: 'Paste the AI reply here (JSON, JSON inside a code block, or plain text like "1. Question ... a) ... Answer: b"). You can also choose a file.', value: opts.raw || '' });
    var file = h('input', { type: 'file', accept: '.json,.csv,.txt,.md,text/*,application/json', style: 'display:none', onchange: function (e) { var f = e.target.files && e.target.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { ta.value = String(r.result || ''); read(); }; r.readAsText(f); e.target.value = ''; } });
    var list = h('div'), tools = h('div');
    function chosen() { return items.filter(function (x) { return x.on; }); }
    function okItem(x) { return !ADM.qIssues(x.q).some(function (k) { return k.l === 'e'; }); }
    function read() {
      rawText = ta.value; if (!rawText.trim()) return LMS.toast('Paste something first', 'bad');
      var res;
      if (/^\s*type\s*,\s*question/i.test(rawText)) { var c = ADM.csvToQuestions(rawText); res = { format: 'csv', items: c.items.map(function (q, i) { return { src: '#' + (i + 1), q: QE.norm(q), issues: QE.validate(QE.norm(q)) }; }), problems: c.problems, groups: [], meta: {}, lint: { notes: [] } }; res.stats = { total: res.items.length }; }
      else res = QP.parseAI(rawText, { defMarks: 1, count: opts.wanted });
      items = res.items.map(function (x) { return { src: x.src, q: opts.ai ? Object.assign({}, x.q, { src: 'ai' }) : x.q, on: false, sec: x.q.sc }; });
      items.forEach(function (x) { x.on = okItem(x); });
      groups = res.groups || []; meta = res.meta || {}; problems = (res.problems || []).slice();
      if (opts.wanted && res.items.length !== opts.wanted && !problems.some(function (x) { return /expected|asked for/i.test(x); })) problems.unshift('You asked for ' + opts.wanted + ' questions and ' + res.items.length + ' were found.');
      draw();
    }
    function summary() {
      LMS.clear(stat); if (!items.length) return;
      var okN = items.filter(okItem).length, bad = items.length - okN;
      stat.appendChild(h('div', { class: 'tcount' }, h('div', { class: 'stat' }, h('div', { class: 'n' }, items.length), h('div', { class: 'l' }, 'Found')), h('div', { class: 'stat' }, h('div', { class: 'n' }, okN), h('div', { class: 'l' }, 'Ready')), h('div', { class: 'stat' }, h('div', { class: 'n' }, bad), h('div', { class: 'l' }, 'Need fixing')), h('div', { class: 'stat' }, h('div', { class: 'n' }, chosen().length), h('div', { class: 'l' }, 'Selected'))));
      if (problems.length) stat.appendChild(h('div', { class: 'notice mt-s' }, problems.map(function (p) { return h('div', null, '\u2022 ' + p); })));
      if (meta && meta.title) stat.appendChild(h('div', { class: 'small muted mt-s' }, 'The reply calls this "' + meta.title + '"' + (meta.total_marks ? ' (' + meta.total_marks + ' marks)' : '')));
    }
    function draw() {
      summary(); LMS.clear(tools); LMS.clear(list);
      if (items.length) {
        tools.appendChild(h('div', { class: 'row wrap sp mt-s' },
          h('button', { class: 'btn sm', type: 'button', onclick: function () { items.forEach(function (x) { x.on = okItem(x); }); draw(); } }, 'Select all ready'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { items.forEach(function (x) { x.on = false; }); draw(); } }, 'Select none'),
          h('button', { class: 'btn sm', type: 'button', onclick: function () { chosen().forEach(function (x) { x.q.ver = 'teacher'; }); LMS.toast('Marked as Teacher checked', 'ok'); draw(); } }, 'Mark selected "Teacher checked"'),
          h('button', { class: 'btn sm', type: 'button', onclick: quality }, 'Quality review'),
          problems.length || items.some(function (x) { return !okItem(x); }) ? h('button', { class: 'btn sm', type: 'button', onclick: repair }, 'Fix with AI (repair prompt)') : null));
        tools.appendChild(h('div', { class: 'small muted mt-s' }, 'Nothing is imported until you tick it. Open a question to edit it. Questions with errors cannot be ticked until fixed. "Teacher checked" means YOU compared it with your syllabus or textbook.'));
      }
      items.forEach(function (x, i) {
        var is = ADM.qIssues(x.q), err = is.some(function (k) { return k.l === 'e'; }), card = h('div', { class: 'qcard' + (err ? ' qerr' : '') });
        var cb = h('input', { type: 'checkbox', checked: x.on, disabled: err, 'aria-label': 'Select question ' + (i + 1), onchange: function (e) { x.on = e.target.checked; summary(); updBtn(); } });
        var head = h('div', { class: 'qhead' }, cb, h('b', null, (i + 1) + '.'), h('span', { class: 'badge' }, QE.TYPE_LABEL[x.q.t] || x.q.t), h('span', { class: 'grow qsum', role: 'button', tabindex: 0, onclick: function () { x.open = !x.open; draw(); } }, ADM.qSummary(x.q) || '(empty)'),
          h('span', { class: 'small bold' }, (Number(x.q.m) || 0) + 'm'), err ? h('span', { class: 'badge bad' }, 'fix') : null);
        card.appendChild(head);
        var tagRow = h('div', { class: 'row wrap small', style: 'margin:2px 0 4px 28px' }, h('span', { class: 'badge ' + (x.q.ver === 'official' ? 'ok' : x.q.ver === 'teacher' ? 'info' : '') }, VER[x.q.ver || '']), x.q.sp === 'unsupported' ? h('span', { class: 'badge warn', style: 'margin-left:6px' }, 'Not in the material') : x.q.sp === 'inference' ? h('span', { class: 'badge', style: 'margin-left:6px' }, 'Needs inference') : null, x.q.d ? h('span', { class: 'badge', style: 'margin-left:6px' }, QE.DIFF_LABEL[x.q.d]) : null, x.sec ? h('span', { class: 'badge', style: 'margin-left:6px' }, x.sec) : null);
        card.appendChild(tagRow);
        is.forEach(function (k) { if (k.l === 'e' || x.open) card.appendChild(h('div', { class: 'qi ' + (k.l === 'e' ? 'bad' : 'warn'), style: 'margin-left:28px' }, (k.l === 'e' ? '\u26D4 ' : '\u26A0 ') + k.m)); });
        if (x.open) {
          var ed = ADM.qEditor(x.q, { uid: 'imp' + i, onType: function () { draw(); }, onChange: function () { if (!okItem(x)) x.on = false; var s2 = head.querySelector('.qsum'); if (s2) s2.textContent = ADM.qSummary(x.q); } });
          card.appendChild(h('div', { class: 'row wrap sp', style: 'margin:6px 0' },
            h('button', { class: 'btn sm', type: 'button', onclick: function () { if (i) { var t = items[i]; items[i] = items[i - 1]; items[i - 1] = t; draw(); } } }, '\u25B2'), h('button', { class: 'btn sm', type: 'button', onclick: function () { if (i < items.length - 1) { var t = items[i]; items[i] = items[i + 1]; items[i + 1] = t; draw(); } } }, '\u25BC'),
            h('button', { class: 'btn sm danger', type: 'button', onclick: function () { x.on = false; x.open = false; draw(); } }, 'Reject (do not import)')));
          card.appendChild(ed.el);
        }
        list.appendChild(card);
      });
    }
    var go = h('button', { class: 'btn primary', type: 'button', onclick: function () {
      var ch = chosen(); if (!ch.length) return LMS.toast('Tick at least one question', 'bad');
      var out = ch.map(function (x) { var c = ADM.qClean(x.q); if (x.sec && !c.sc) c.sc = x.sec; return c; });
      var used = {}; out.forEach(function (c) { if (c.g) used[c.g] = 1; });
      var run = function () { m.close(); opts.onDone(out, groups.filter(function (g) { return used[g.id]; }), meta); };
      if (ch.length < items.length) LMS.confirm(ch.length + ' of ' + items.length + ' questions will be imported. The other ' + (items.length - ch.length) + ' will be left out.', 'Import ' + ch.length).then(function (ok) { if (ok) run(); }); else run();
    } }, 'Import');
    function updBtn() { go.textContent = 'Import ' + chosen().length + ' selected'; go.disabled = !chosen().length; }
    var _draw = draw; draw = function () { _draw(); updBtn(); };
    function repair() {
      var pr = problems.slice(); items.forEach(function (x, i) { ADM.qIssues(x.q).forEach(function (k) { if (k.l === 'e') pr.push('Question ' + (i + 1) + ' (' + x.src + '): ' + k.m); }); });
      var txt = QPR.repair(pr, rawText, opts.wanted), t2 = h('textarea', { class: 'input', rows: 12, readonly: true, value: txt }), mm;
      mm = LMS.sheet({ title: 'Ask the AI to fix its reply', body: h('div', null, h('div', { class: 'notice info' }, 'Copy this message, send it to the same chat where you got the questions, then paste the new reply here.'), t2), footer: [h('button', { class: 'btn primary', onclick: function () { ADM.copyText(txt, t2); } }, 'Copy')], wide: true });
    }
    function quality() {
      var ch = chosen(); if (!ch.length) return LMS.toast('Tick the questions to review first', 'bad');
      ADM.reviewFlow(ch.map(function (x, i) { var q = QE.norm(x.q); q.id = 'Q' + ('00' + (i + 1)).slice(-3); return q; }), { cls: opts.cls, subject: opts.subject }, function (nq) { ch.forEach(function (x, i) { if (nq[i]) { var keepV = x.q.ver; x.q = Object.assign({}, nq[i]); if (keepV) x.q.ver = keepV; } }); draw(); });
    }
    body.appendChild(h('div', { class: 'row wrap sp' }, h('button', { class: 'btn', type: 'button', onclick: function () { file.click(); } }, LMS.icon('upload', 16), 'Choose file (JSON, CSV, TXT)'), h('button', { class: 'btn primary', type: 'button', onclick: read }, 'Read the reply'), file));
    body.appendChild(h('div', { class: 'mt-s' }, ta)); body.appendChild(stat); body.appendChild(tools); body.appendChild(list);
    m = LMS.sheet({ title: 'Paste AI response', body: h('div', null, opts.ai ? stageBar(5) : null, body), footer: [go], wide: true, modal: true });
    updBtn(); if (opts.raw) read();
    return m;
  };

  /* =========================================================================================
     Quality review: build a prompt, paste the AI's suggestions, approve each one.
     onApply receives a list the same length as qs (changed questions replaced). Answers are never changed this way. */
  ADM.reviewFlow = function (qs, ctx, onApply) {
    if (!qs.length) return LMS.toast('No questions to review', 'bad');
    var CH = ['Clarity of wording', 'Grammar and spelling', 'Difficulty level', 'Option quality', 'Explanations', 'Syllabus alignment', 'Duplicates', 'Answer-position bias'], on = {};
    CH.forEach(function (c, i) { on[c] = i < 6; });
    var body = h('div'), m;
    function ask() {
      LMS.clear(body);
      body.appendChild(h('div', { class: 'notice info' }, 'The AI can only SUGGEST edits. Nothing changes until you approve each suggestion, and correct answers can never be changed here.'));
      var chips = h('div', { class: 'mt-s' }); CH.forEach(function (c) { chips.appendChild(h('button', { type: 'button', class: 'chip' + (on[c] ? ' on' : ''), onclick: function (e) { on[c] = !on[c]; e.currentTarget.classList.toggle('on'); } }, c)); }); body.appendChild(chips);
      var pt = h('textarea', { class: 'input', rows: 6, readonly: true }); function mk() { pt.value = QPR.review(qs, CH.filter(function (c) { return on[c]; }), { cls: ctx.cls, subject: ctx.subject }); } mk();
      body.appendChild(h('div', { class: 'row wrap sp' }, h('button', { class: 'btn', type: 'button', onclick: mk }, 'Refresh prompt'), h('button', { class: 'btn primary', type: 'button', onclick: function () { mk(); ADM.copyText(pt.value, pt); } }, 'Copy prompt')));
      body.appendChild(pt);
      var resp = h('textarea', { class: 'input', rows: 6, placeholder: 'Paste the AI\'s reply here' });
      body.appendChild(h('div', { class: 'field mt-s' }, h('label', null, 'AI reply'), resp));
      body.appendChild(h('button', { class: 'btn primary', type: 'button', onclick: function () { var r = QP.parseSuggestions(resp.value, qs); if (r.error) return LMS.toast('Could not read the reply: ' + r.error, 'bad'); show(r.items); } }, 'Read suggestions'));
    }
    function show(sugs) {
      LMS.clear(body); var good = sugs.filter(function (s) { return !s.err; }); sugs.forEach(function (s) { s.on = false; });
      body.appendChild(h('div', { class: 'notice info' }, good.length + ' suggestion(s). Tick the ones you accept.'));
      sugs.forEach(function (s) {
        if (s.err) return body.appendChild(h('div', { class: 'qi warn' }, '\u26A0 ' + s.err));
        var fmt = function (v) { return Array.isArray(v) ? v.join(' | ') : String(v); };
        body.appendChild(h('div', { class: 'card' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: function (e) { s.on = e.target.checked; } }), h('span', null, h('b', null, 'Question ' + (s.i + 1) + ' - ' + s.field))),
          h('div', { class: 'small muted' }, 'Before:'), h('div', { class: 'popt' }, fmt(s.old)), h('div', { class: 'small muted' }, 'After:'), h('div', { class: 'popt right' }, fmt(s.nv)), s.why ? h('div', { class: 'small muted mt-s' }, 'Why: ' + s.why) : null));
      });
      var apply = h('button', { class: 'btn primary', type: 'button', onclick: function () {
        var out = qs.map(function (q) { return JSON.parse(JSON.stringify(q)); }), n = 0, failed = 0;
        good.filter(function (s) { return s.on; }).forEach(function (s) { var r = QP.applySuggestion(out[s.i], s); if (r) { out[s.i] = r; n++; } else failed++; });
        if (!n) return LMS.toast(failed ? 'Those suggestions would break the questions, so none were applied' : 'Nothing ticked', 'bad');
        m.close(); onApply(out); LMS.toast(n + ' change(s) applied' + (failed ? ', ' + failed + ' skipped' : ''), 'ok');
      } }, 'Apply ticked changes');
      body.appendChild(apply);
    }
    ask(); m = LMS.sheet({ title: 'Quality review', body: body, wide: true, modal: true });
  };

  /* =========================================================================================
     The generator wizard */
  ADM.aiGenerator = function (opts) {
    opts = opts || {};
    ADM.loadSubjects().then(function () { return Promise.all([LMS.call('aitpl.list', {}).catch(function () { return []; }), LMS.call('aitpl.list', { kind: 'history' }).catch(function () { return []; }), LMS.call('ai.config').catch(function () { return { providers: [] }; })]); }).then(function (rs) { wizard(opts, rs[0].concat(rs[1]), rs[2]); }, LMS.fail);
  };
  function wizard(opts, tpls, aiCfg) {
    var c = QPR.defaults(); c.cls = opts.cls || ADM.defCls(); c.subject = opts.subject || '';
    if (opts.cfg) Object.keys(opts.cfg).forEach(function (k) { c[k] = opts.cfg[k]; });
    var step = 0, STEPS = ['Academic details', 'Source material', 'Question types', 'Difficulty', 'Marks and pattern', 'Thinking levels', 'Answers and explanations', 'Role, AI and extras'], stage = 0;
    var body = h('div'), m, prompt = '', original = '', edited = false, copied = false;
    function f(label, el, hint) { return h('div', { class: 'field' }, label ? h('label', null, label) : null, el, hint ? h('small', { class: 'muted' }, hint) : null); }
    function text(o, k, ph, type) { return h('input', { class: 'input', type: type || 'text', placeholder: ph || '', value: o[k] === undefined ? '' : o[k], oninput: function (e) { o[k] = type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value; } }); }
    function csv(arr, set) { return h('input', { class: 'input', value: (arr || []).join(', '), placeholder: 'comma separated', oninput: function (e) { set(e.target.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean)); } }); }
    function seg(o, k, opts2, after) { return h('div', { class: 'seg' }, opts2.map(function (x) { return h('button', { type: 'button', class: String(o[k]) === String(x[0]) ? 'on' : '', onclick: function (e) { o[k] = x[0]; [].forEach.call(e.currentTarget.parentNode.children, function (b) { b.classList.remove('on'); }); e.currentTarget.classList.add('on'); if (after) after(); } }, x[1]); })); }
    function cbx(o, k, label) { return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!o[k], onchange: function (e) { o[k] = e.target.checked; } }), h('span', null, label)); }
    function chipSet(list, picked, onToggle) { var w = h('div'); list.forEach(function (x) { var on = picked.indexOf(x[0]) >= 0; w.appendChild(h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), onclick: function (e) { onToggle(x[0]); e.currentTarget.classList.toggle('on'); } }, x[1])); }); return w; }

    var screens = [
      function () {
        var w = h('div');
        w.appendChild(h('div', { class: 'qmini' }, f('Class', (function () { var s = h('select', { class: 'input', onchange: function (e) { c.cls = e.target.value; } }, ADM.classes().map(function (x) { var o = h('option', { value: x }, 'Class ' + x); if (String(c.cls) === String(x)) o.selected = true; return o; })); return s; })()), f('Subject', h('input', { class: 'input', list: 'ai-subj', value: c.subject, oninput: function (e) { c.subject = e.target.value; } }), null)));
        w.appendChild(h('datalist', { id: 'ai-subj' }, ADM.subjectNames().map(function (s) { return h('option', { value: s }); })));
        w.appendChild(h('div', { class: 'qmini' }, f('Board / curriculum', text(c, 'board')), f('Academic year', text(c, 'year'))));
        w.appendChild(f('Chapter(s)', csv(c.chapters, function (v) { c.chapters = v; }), 'e.g. Real Numbers, Polynomials'));
        w.appendChild(f('Topic(s)', csv(c.topics, function (v) { c.topics = v; }))); w.appendChild(f('Sub-topic (optional)', text(c, 'subtopic')));
        w.appendChild(f('Language of the questions', seg(c, 'language', [['English', 'English'], ['Tamil', 'Tamil'], ['English and Tamil', 'Both']]))); return w;
      },
      function () {
        var w = h('div'), ta = h('textarea', { class: 'input', rows: 8, maxlength: 12000, placeholder: 'Paste the textbook paragraphs, your notes or the syllabus here. The AI is told to prefer this material.', value: c.source.text, oninput: function (e) { c.source.text = e.target.value; lenEl.textContent = e.target.value.length + ' / 12000'; } }), lenEl = h('small', { class: 'muted' }, c.source.text.length + ' / 12000');
        w.appendChild(f('What should the questions be based on?', seg(c.source, 'kind', [['syllabus', 'Syllabus'], ['textbook', 'Textbook'], ['notes', 'My notes'], ['pasted', 'Pasted text']])));
        w.appendChild(f('Study material (optional)', ta)); w.appendChild(lenEl);
        w.appendChild(h('div', { class: 'qmini' }, f('Pages / sections', text(c.source, 'pages', 'e.g. pages 12-20')), f('References', text(c.source, 'refs', 'book name, edition'))));
        w.appendChild(h('div', { class: 'notice info' }, 'The AI may still make mistakes or go outside the syllabus. You will check every question before it is saved. Questions are marked "Not checked" until you mark them yourself.')); return w;
      },
      function () {
        var w = h('div'), tot = h('b'), tp = h('select', { class: 'input', onchange: function (e) { var t = QPR.TEMPLATES.filter(function (x) { return x.k === e.target.value; })[0]; if (!t) return; c.counts = JSON.parse(JSON.stringify(t.counts)); c.marks.total = t.marks; c.marks.mins = t.mins; c.title = c.title || t.name; draw(); } }, h('option', { value: '' }, 'Start from a template (optional)'));
        QPR.TEMPLATES.forEach(function (t) { tp.appendChild(h('option', { value: t.k }, t.name + ' - ' + t.total + ' questions')); });
        w.appendChild(f('Template', tp)); var box = h('div'); w.appendChild(box); w.appendChild(h('div', { class: 'row between mt-s' }, h('span', null, 'Total questions'), tot));
        function draw() {
          LMS.clear(box); Object.keys(QPR.TYPE_NAME).forEach(function (k) {
            var inp = h('input', { class: 'input', type: 'number', min: 0, max: 60, style: 'width:80px;text-align:center', value: c.counts[k] || 0, oninput: function (e) { c.counts[k] = Math.max(0, Math.min(60, Number(e.target.value) || 0)); tot.textContent = QPR.totalCount(c); } });
            box.appendChild(h('div', { class: 'row between', style: 'margin:6px 0' }, h('span', null, QPR.TYPE_NAME[k]), inp));
          }); tot.textContent = QPR.totalCount(c);
        } draw(); return w;
      },
      function () {
        var w = h('div'), out = h('div', { class: 'notice info' });
        function calc() { var d = QPR.diffCounts(c); out.textContent = 'Easy ' + d.easy + ', Moderate ' + d.medium + ', Difficult ' + d.hard + ', Very difficult ' + d.vhard + '  (total ' + QPR.totalCount(c) + ')'; }
        w.appendChild(f('Give the split as', seg(c, 'diffMode', [['percent', 'Percentages'], ['count', 'Number of questions']], function () { calc(); })));
        [['easy', 'Easy'], ['medium', 'Moderate'], ['hard', 'Difficult'], ['vhard', 'Very difficult']].forEach(function (x) { w.appendChild(h('div', { class: 'row between', style: 'margin:6px 0' }, h('span', null, x[1]), h('input', { class: 'input', type: 'number', min: 0, style: 'width:90px;text-align:center', value: c.diff[x[0]], oninput: function (e) { c.diff[x[0]] = Number(e.target.value) || 0; calc(); } }))); });
        w.appendChild(out); calc(); return w;
      },
      function () {
        var w = h('div'), tot = h('b'); function upd() { tot.textContent = QPR.marksTotal(c); }
        Object.keys(c.counts).filter(function (k) { return c.counts[k] > 0; }).forEach(function (k) { w.appendChild(h('div', { class: 'row between', style: 'margin:6px 0' }, h('span', null, 'Marks for each ' + QPR.TYPE_NAME[k]), h('input', { class: 'input', type: 'number', min: 0.5, step: 0.5, style: 'width:90px;text-align:center', value: c.marks.per[k] || 1, oninput: function (e) { c.marks.per[k] = Number(e.target.value) || 1; upd(); } }))); });
        w.appendChild(h('div', { class: 'row between', style: 'margin:10px 0' }, h('b', null, 'Total marks'), tot)); upd();
        w.appendChild(h('div', { class: 'qmini' }, f('Minutes allowed', text(c.marks, 'mins', '', 'number')), f('Marks lost per wrong answer', text(c.marks, 'neg', '', 'number')), f('Pass marks', text(c.marks, 'pass', '', 'number'))));
        w.appendChild(cbx(c.marks, 'partial', 'Part marks for partly correct answers')); w.appendChild(f('Sections (optional)', text(c.marks, 'sections', 'e.g. Section A - 10 objective, Section B - 5 short'))); return w;
      },
      function () {
        var w = h('div'); w.appendChild(f('Thinking levels to cover', chipSet(QPR.COG.map(function (x) { return [x, x]; }), c.cog, function (v) { var i = c.cog.indexOf(v); if (i >= 0) c.cog.splice(i, 1); else c.cog.push(v); })));
        [['competency', 'Competency-based questions'], ['hots', 'Higher-order thinking (HOTS)'], ['real', 'Real-life situations'], ['concept', 'Concept-focused, not memory only'], ['board', 'Board-examination style']].forEach(function (x) { w.appendChild(cbx(c.flags, x[0], x[1])); }); return w;
      },
      function () {
        var w = h('div'); w.appendChild(cbx(c.ans, 'key', 'Include the correct answer for every question'));
        w.appendChild(f('Explanations', seg(c.ans, 'expl', [['none', 'None'], ['short', 'Short'], ['detailed', 'Detailed']])));
        [['scheme', 'Marking scheme for written answers'], ['alt', 'Alternative acceptable answers'], ['criteria', 'Evaluation criteria'], ['hints', 'A hint for each question (practice)']].forEach(function (x) { w.appendChild(cbx(c.ans, x[0], x[1])); }); return w;
      },
      function () {
        var w = h('div'); w.appendChild(f('Who should the AI act as? (pick one or more)', chipSet(Object.keys(QPR.ROLES).map(function (k) { return [k, QPR.ROLES[k][0]]; }), c.roles, function (v) { var i = c.roles.indexOf(v); if (i >= 0) c.roles.splice(i, 1); else c.roles.push(v); })));
        w.appendChild(f('Which AI will you use?', seg(c, 'provider', Object.keys(QPR.PROVIDERS).map(function (k) { return [k, QPR.PROVIDERS[k]]; })))); var ss = h('select', { class: 'input', onchange: function (e) { c.style = e.target.value; } }); Object.keys(QPR.STYLES).forEach(function (k) { var o = h('option', { value: k }, QPR.STYLES[k]); if (c.style === k) o.selected = true; ss.appendChild(o); });
        w.appendChild(f('Prompt style', ss)); w.appendChild(f('Title for the question set (optional)', text(c, 'title'))); w.appendChild(f('Anything else the AI should know', h('textarea', { class: 'input', rows: 3, value: c.extra, oninput: function (e) { c.extra = e.target.value; } }))); return w;
      }];

    function header() {
      var tools = h('div', { class: 'row wrap sp' }, h('button', { class: 'btn sm', type: 'button', onclick: tplSheet }, 'Saved templates (' + tpls.filter(function (t) { return t.kind !== 'history'; }).length + ')'), h('button', { class: 'btn sm', type: 'button', onclick: function () { tplSheet('history'); } }, 'History'));
      return h('div', null, stageBar(stage), tools);
    }
    function render() {
      LMS.clear(body); body.appendChild(header());
      if (step < STEPS.length) {
        body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Step ' + (step + 1) + ' of ' + STEPS.length + ': ' + STEPS[step])));
        body.appendChild(screens[step]());
        var nav = h('div', { class: 'row between mt' });
        nav.appendChild(h('button', { class: 'btn', type: 'button', disabled: step === 0, onclick: function () { step--; render(); } }, 'Back'));
        nav.appendChild(h('button', { class: 'btn primary', type: 'button', onclick: function () { if (step < STEPS.length - 1) { step++; render(); } else makePrompt(); } }, step < STEPS.length - 1 ? 'Next' : 'Create the prompt'));
        body.appendChild(nav);
      } else promptScreen();
    }
    function makePrompt() {
      var pr = QPR.check(c); if (pr.length) { LMS.toast(pr[0], 'bad'); body.appendChild(h('div', { class: 'notice', style: 'margin-top:8px' }, pr.map(function (p) { return h('div', null, '\u2022 ' + p); }))); return; }
      prompt = original = QPR.build(c); edited = false; stage = 1; step = STEPS.length; render();
    }
    function promptScreen() {
      var ta = h('textarea', { class: 'input', rows: 14, value: prompt, oninput: function (e) { prompt = e.target.value; edited = true; rb.disabled = false; stat.textContent = prompt.length + ' characters' + ' (edited)'; } }), rb = h('button', { class: 'btn sm', type: 'button', disabled: !edited, onclick: function () { prompt = original; edited = false; render(); } }, 'Restore original'), stat = h('small', { class: 'muted' }, prompt.length + ' characters');
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Your prompt')));
      body.appendChild(h('div', { class: 'notice info' }, 'This works in any chat AI. You can read and edit it before copying. ' + QPR.totalCount(c) + ' questions, ' + QPR.marksTotal(c) + ' marks.'));
      var sty = h('select', { class: 'input', style: 'width:auto', onchange: function (e) { c.style = e.target.value; prompt = original = QPR.build(c); render(); } }); Object.keys(QPR.STYLES).forEach(function (k) { var o = h('option', { value: k }, QPR.STYLES[k]); if (c.style === k) o.selected = true; sty.appendChild(o); });
      var prov = h('select', { class: 'input', style: 'width:auto', onchange: function (e) { c.provider = e.target.value; prompt = original = QPR.build(c); render(); } }); Object.keys(QPR.PROVIDERS).forEach(function (k) { var o = h('option', { value: k }, QPR.PROVIDERS[k]); if (c.provider === k) o.selected = true; prov.appendChild(o); });
      body.appendChild(h('div', { class: 'row wrap sp' }, sty, prov));
      body.appendChild(ta); body.appendChild(stat);
      body.appendChild(h('div', { class: 'row wrap sp mt-s' },
        h('button', { class: 'btn sm', type: 'button', onclick: function () { prompt = original = QPR.build(c); render(); } }, 'Regenerate'),
        rb,
        h('button', { class: 'btn sm', type: 'button', onclick: function () { var nm = h('input', { class: 'input', value: c.title || (c.subject ? 'Class ' + c.cls + ' ' + c.subject : '') }), sv = h('button', { class: 'btn primary', type: 'button' }, 'Save'), mm; sv.addEventListener('click', function () { var n = nm.value.trim(); if (!n) return LMS.toast('Give it a name', 'bad'); LMS.busy(sv, LMS.call('aitpl.save', { item: { name: n, cfg: c, prompt: prompt } })).then(function (r) { tpls.push({ id: r.id, name: n, kind: 'template', cfg: JSON.parse(JSON.stringify(c)), prompt: prompt }); mm.close(); LMS.toast('Template saved', 'ok'); }, LMS.fail); }); mm = LMS.sheet({ title: 'Save as template', body: h('div', { class: 'field' }, h('label', null, 'Template name'), nm), footer: [sv] }); } }, 'Save as template'),
        h('button', { class: 'btn sm', type: 'button', onclick: function () { step = STEPS.length - 1; stage = 0; render(); } }, 'Change settings')));
      var cp = h('button', { class: 'btn primary block mt', type: 'button', onclick: function () { ADM.copyText(prompt, ta); copied = true; stage = 3; LMS.call('aitpl.save', { kind: 'history', item: { name: (c.title || 'Class ' + c.cls + ' ' + c.subject) + ' (' + new Date().toLocaleDateString() + ')', cfg: c, prompt: prompt } }).catch(function () {}); externalScreen(); } }, LMS.icon('check', 18), 'Copy the prompt');
      body.appendChild(cp);
      var ready = (aiCfg.providers || []).filter(function (p) { return p.ready; });
      if (ready.length) {
        body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Or let the app ask the AI for you')));
        var ps = h('select', { class: 'input', style: 'width:auto' }); ready.forEach(function (p) { ps.appendChild(h('option', { value: p.id }, p.name)); });
        body.appendChild(h('div', { class: 'row wrap sp' }, ps, h('button', { class: 'btn', type: 'button', onclick: function (e) { LMS.busy(e.currentTarget, LMS.call('ai.generate', { provider: ps.value, prompt: prompt })).then(function (r) { stage = 4; ADM.pasteImporter(imp(r.text)); }, LMS.fail); } }, 'Ask ' + 'the AI now')));
        body.appendChild(h('div', { class: 'small muted' }, 'The key stays on the server. You still review everything before it is saved. Limit: 12 requests an hour.'));
      } else body.appendChild(h('div', { class: 'small muted mt-s' }, 'Direct AI is off. That is fine - copy and paste works with any AI. (The administrator can switch it on in the Apps Script settings; see the setup guide.)'));
    }
    function externalScreen() {
      LMS.clear(body); body.appendChild(stageBar(3));
      var links = { chatgpt: ['ChatGPT', 'https://chatgpt.com/'], gemini: ['Gemini', 'https://gemini.google.com/'], claude: ['Claude', 'https://claude.ai/'] };
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Now use your AI')));
      body.appendChild(h('ol', { class: 'steps' }, h('li', null, 'The prompt is copied. Open your AI chat:'), h('li', null, 'Paste the prompt and send it. Wait for the complete reply.'), h('li', null, 'Copy the AI\'s whole reply (use its Copy button).'), h('li', null, 'Come back here and press "I have the reply".')));
      var lk = h('div', { class: 'row wrap sp' }); Object.keys(links).forEach(function (k) { lk.appendChild(h('a', { class: 'btn', href: links[k][1], target: '_blank', rel: 'noopener', onclick: function (e) { LMS.openUrl(links[k][1], e); } }, 'Open ' + links[k][0])); }); body.appendChild(lk);
      body.appendChild(h('div', { class: 'notice info mt-s' }, 'If the reply is cut off, ask the AI to "continue" and paste both parts together. If the reply has mistakes in its format, the next screen can build a message that asks the AI to fix it.'));
      body.appendChild(h('div', { class: 'row between mt' }, h('button', { class: 'btn', type: 'button', onclick: function () { stage = 1; render(); } }, 'Back to the prompt'), h('button', { class: 'btn primary', type: 'button', onclick: function () { stage = 4; ADM.pasteImporter(imp('')); } }, 'I have the reply')));
    }
    function imp(raw) { return { cls: c.cls, subject: c.subject, ai: true, wanted: QPR.totalCount(c), raw: raw, forQuiz: !!opts.forQuiz, onDone: saved }; }
    function saved(items, groups, meta) {
      LMS.clear(body); body.appendChild(stageBar(8));
      var toBank = { on: !opts.onQuestions, approved: false }, mkQuiz = { on: !opts.onQuestions };
      body.appendChild(h('div', { class: 'section-title' }, h('h2', null, items.length + ' questions ready to save')));
      body.appendChild(h('div', { class: 'notice info' }, 'You approved these questions. Nothing is published to students: they are saved as drafts, and you decide when to publish.'));
      if (opts.onQuestions) body.appendChild(h('div', { class: 'card flat' }, 'These will be added to the quiz you are editing.'));
      body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: toBank.on, onchange: function (e) { toBank.on = e.target.checked; } }), h('span', null, 'Save to the question bank'), h('small', { class: 'muted' }, 'Kept as drafts until you approve them in the bank (so students cannot practise them yet).')));
      body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: function (e) { toBank.approved = e.target.checked; } }), h('span', null, 'Mark them approved in the bank right away'), h('small', { class: 'muted' }, 'Approved bank questions can appear in student practice.')));
      if (!opts.onQuestions) body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: mkQuiz.on, onchange: function (e) { mkQuiz.on = e.target.checked; } }), h('span', null, 'Create a draft quiz from them'), h('small', { class: 'muted' }, 'Opens the quiz editor where you can set the time, security and schedule, then publish.')));
      body.appendChild(h('button', { class: 'btn primary block mt', type: 'button', onclick: function (e) {
        var btn = e.currentTarget, jobs = [];
        if (toBank.on) jobs.push(LMS.call('bank2.bulk', { cls: c.cls, subject: c.subject, ai: true, status: toBank.approved ? 'approved' : 'draft', items: items.slice(0, 60) }).then(function (r) { if (r.skipped && r.skipped.length) LMS.toast(r.skipped.length + ' question(s) were not saved to the bank', 'bad'); return r; }));
        LMS.busy(btn, Promise.all(jobs)).then(function () {
          if (opts.onQuestions) { opts.onQuestions(items, groups); m.close(); return; }
          stage = 9; if (mkQuiz.on) { m.close(); ADM.openQuizBuilder(null, { cls: c.cls, subject: c.subject, title: c.title || meta.title || ('Class ' + c.cls + ' ' + c.subject), questions: items, mode: c.marks.mins === 0 && /practice|comp/.test(c.title || '') ? 'practice' : 'exam', groups: groups }); } else { LMS.toast('Saved to the question bank', 'ok'); m.close(); }
        }, LMS.fail);
      } }, opts.onQuestions ? 'Add to quiz' : 'Save'));
    }
    function tplSheet(kind) {
      var body2 = h('div'), mm, rows = tpls.filter(function (t) { return (kind === 'history') === (t.kind === 'history'); });
      if (!rows.length) body2.appendChild(LMS.empty(kind === 'history' ? 'No history yet' : 'No templates yet', kind === 'history' ? 'Prompts you copy appear here.' : 'Use "Save as template" on the prompt screen.', 'quiz'));
      rows.forEach(function (t) { body2.appendChild(h('div', { class: 'item' }, h('div', { class: 'body', role: 'button', tabindex: 0, onclick: function () { Object.keys(t.cfg).forEach(function (k) { c[k] = JSON.parse(JSON.stringify(t.cfg[k])); }); mm.close(); step = 0; stage = 0; render(); } }, h('div', { class: 't' }, t.name), h('div', { class: 's' }, 'Class ' + (t.cfg.cls || '') + ' ' + (t.cfg.subject || '') + '  \u00B7  ' + QPR.totalCount(t.cfg) + ' questions')), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: function (e) { LMS.call('aitpl.del', { id: t.id }).then(function () { tpls.splice(tpls.indexOf(t), 1); var it = e.currentTarget.closest('.item'); if (it) it.parentNode.removeChild(it); }, LMS.fail); } }, LMS.icon('trash', 18)))); });
      mm = LMS.sheet({ title: kind === 'history' ? 'Previous prompts' : 'Saved templates', body: body2 });
    }
    m = LMS.sheet({ title: 'AI Question Generator', body: body, wide: true, modal: true }); render();
  }
})();
