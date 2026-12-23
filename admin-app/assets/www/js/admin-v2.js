/* LMS Admin - module 4 (v2): question bank, insights + exports, student questions, progress reports */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;
  var LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];

  function sel(opts, value, onchange, cls) {
    return h('select', { class: 'input ' + (cls || ''), onchange: function (e) { onchange(e.target.value); } }, opts.map(function (o) { return h('option', { value: o[0], selected: String(o[0]) === String(value) }, o[1]); }));
  }
  function exportCsv(kind, extra) {
    return LMS.call('export.csv', Object.assign({ kind: kind }, extra || {})).then(function (d) { LMS.saveCsv(d); }, LMS.fail);
  }

  /* ================= progress report ================= */
  ADM.openReport = function (studentId) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Progress report', body: body, wide: true });
    LMS.call('report.student', { id: studentId }).then(function (r) {
      LMS.clear(body);
      var name = r.user.name.replace(/[^A-Za-z0-9]+/g, '-');
      body.appendChild(h('div', { class: 'row wrap sp mb' },
        h('button', { class: 'btn primary sm', onclick: function () { LMS.saveFile('report-' + name + '.html', LMS.reportDoc(r), 'text/html'); LMS.toast('Saved - open the file and use Print / Save as PDF', 'ok'); } }, LMS.icon('file', 16), 'Save report file'),
        h('button', { class: 'btn sm', onclick: function () { LMS.share(r.user.name + ' - ' + r.school + '\nAttendance: ' + (r.attendance.pct === null ? '-' : Math.round(r.attendance.pct) + '%') + '\n' + r.subjects.map(function (x) { return x.subject + ': ' + x.pct + '%'; }).join('\n'), 'Progress report'); } }, LMS.icon('share', 16), 'Share summary')));
      body.appendChild(LMS.reportNode(r));
    }, function (e) { m.close(); LMS.fail(e); });
  };

  /* ================= question bank ================= */
  function bankForm(q, done) {
    var v = q ? JSON.parse(JSON.stringify(q)) : { cls: ADM.defCls(), subject: S.sel.bankSubject || '', t: 'mcq', level: 'medium', m: 1 };
    if (q && q.t === 'mcq') { for (var i = 0; i < 4; i++) v['o' + i] = (q.o || [])[i] || ''; v.correct = String(q.a); if ((q.o || []).length > 4) v.o4 = q.o[4]; }
    if (q && q.t === 'short') v.ans = q.a;
    var fields = [
      { k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), req: true, max: 60 },
      { k: 'chapter', label: 'Chapter / topic', max: 80 }, { k: 'level', label: 'Difficulty', type: 'select', options: LEVELS },
      { k: 't', label: 'Type', type: 'select', options: [['mcq', 'Multiple choice'], ['short', 'Short answer']] },
      { k: 'q', label: 'Question', type: 'textarea', rows: 3, req: true, max: 600 },
      { k: 'o0', label: 'Option A', max: 200 }, { k: 'o1', label: 'Option B', max: 200 }, { k: 'o2', label: 'Option C', max: 200 }, { k: 'o3', label: 'Option D', max: 200 },
      { k: 'correct', label: 'Correct option (multiple choice)', type: 'select', options: [['0', 'A'], ['1', 'B'], ['2', 'C'], ['3', 'D']] },
      { k: 'ans', label: 'Accepted answer(s) (short answer)', hint: 'Separate alternatives with |   e.g. leaf|leaves' },
      { k: 'img', label: 'Picture link (optional, https://...)', max: 400 }, { k: 'e', label: 'Explanation (optional)', max: 600 }, { k: 'm', label: 'Marks', type: 'number', min: 0.5, step: 0.5 }];
    ADM.loadSubjects().then(function () {
      ADM.formSheet({ title: q ? 'Edit question' : 'New question', fields: fields, values: v, wide: true, done: done,
        onSave: function (x) {
          var item = { cls: x.cls, subject: x.subject, chapter: x.chapter, level: x.level, t: x.t, q: x.q, e: x.e, img: x.img, m: x.m || 1 };
          if (q) item.id = q.id;
          if (x.t === 'short') { if (!String(x.ans || '').trim()) throw LMS.mkErr('Enter the accepted answer'); item.a = x.ans; }
          else {
            var map = [], opts = []; [x.o0, x.o1, x.o2, x.o3].forEach(function (t, i) { if (String(t || '').trim()) { map[i] = opts.length; opts.push(t.trim()); } });
            if (opts.length < 2) throw LMS.mkErr('Add at least two options');
            if (map[Number(x.correct)] === undefined) throw LMS.mkErr('The correct option is blank');
            item.o = opts; item.a = map[Number(x.correct)];
          }
          S.sel.bankSubject = x.subject; LMS.store.setJson('adm_sel', S.sel);
          return LMS.call('qbank.save', { items: [item] });
        } });
    });
  }
  /* "Question | A | B | C | D | correct letter | explanation"  one per line */
  function parseBankLines(text, base) {
    var items = [], bad = [];
    String(text).split(/\r?\n/).forEach(function (line, n) {
      if (!line.trim()) return;
      var c = line.split('|').map(function (x) { return x.trim(); });
      if (c.length < 2 || !c[0] || !c[1]) return bad.push(n + 1);
      var it = { cls: base.cls, subject: base.subject, chapter: base.chapter, level: base.level };
      if (c.length >= 6 && /^[A-F]$/.test((c[5] || '').toUpperCase())) {
        var opts = c.slice(1, 5).filter(Boolean), idx = c[5].toUpperCase().charCodeAt(0) - 65;
        if (opts.length < 2 || idx >= opts.length) return bad.push(n + 1);
        it.t = 'mcq'; it.q = c[0]; it.o = opts; it.a = idx; it.e = c[6] || '';
      } else { it.t = 'short'; it.q = c[0]; it.a = c[1]; it.e = c[2] || ''; }
      items.push(it);
    });
    return { items: items, bad: bad };
  }
  function bankImport(done) {
    var intro = h('div', { class: 'notice info' }, 'One question per line.  Multiple choice:  Question | A | B | C | D | correct letter | explanation (optional).  Short answer:  Question | answer | explanation (optional).');
    ADM.formSheet({ title: 'Import questions', wide: true, intro: intro, saveLabel: 'Import', done: done,
      fields: [{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true, def: ADM.defCls() }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), req: true }, { k: 'chapter', label: 'Chapter / topic' },
        { k: 'level', label: 'Difficulty', type: 'select', options: LEVELS, def: 'medium' },
        { k: 'text', label: 'Questions', type: 'textarea', rows: 9, req: true, placeholder: 'What is 5 + 7? | 10 | 11 | 12 | 13 | C | 5 + 7 = 12\nName the process plants use to make food | photosynthesis' }],
      onSave: function (v) {
        var r = parseBankLines(v.text, v);
        if (!r.items.length) throw LMS.mkErr('No usable lines found' + (r.bad.length ? ' (check line ' + r.bad[0] + ')' : ''));
        if (r.items.length > 100) throw LMS.mkErr('Import at most 100 questions at a time');
        return LMS.call('qbank.save', { items: r.items }).then(function (x) { if (r.bad.length) LMS.toast(r.bad.length + ' line(s) skipped: ' + r.bad.slice(0, 5).join(', '), 'bad'); return x; });
      } });
  }

  VIEWS.bank = function (box) {
    var st = { cls: S.sel.cls || '', subject: '', chapter: '', level: '', q: '' };
    box.appendChild(ADM.head('Question bank', h('div', { class: 'row' }, ADM.can('qbank') ? h('button', { class: 'btn sm', onclick: function () { bankImport(load); } }, LMS.icon('upload', 16), 'Import') : null, ADM.addBtn('Add', function () { bankForm(null, load); }, 'qbank')), '#/more'));
    box.appendChild(h('div', { class: 'notice info' }, 'Save good questions once, then build quizzes by picking them or adding a random set. Quizzes keep their own copy, so editing the bank never changes a quiz students already took.'));
    var filt = h('div', { class: 'filters' }), chap = h('select', { class: 'input' });
    var cs = sel(ADM.opts(ADM.classes(), 'All classes'), st.cls, function (v) { st.cls = v; ADM.remember(v); st.chapter = ''; load(); });
    var lv = sel([['', 'Any level']].concat(LEVELS), '', function (v) { st.level = v; load(); });
    filt.appendChild(cs); filt.appendChild(lv); box.appendChild(filt);
    var sf = h('div', { class: 'filters' }, h('input', { class: 'input', placeholder: 'Subject', list: 'subjlist', oninput: LMS.debounce(function (e) { st.subject = e.target.value.trim(); st.chapter = ''; load(); }, 350) }), chap);
    sf.appendChild(h('datalist', { id: 'subjlist' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); })));
    box.appendChild(sf);
    chap.addEventListener('change', function () { st.chapter = chap.value; load(true); });
    box.appendChild(h('div', { class: 'search' }, LMS.icon('search', 20), h('input', { class: 'input', placeholder: 'Search question text', oninput: LMS.debounce(function (e) { st.q = e.target.value.trim(); load(true); }, 350) })));
    var list = h('div'); box.appendChild(list);
    ADM.loadSubjects().then(function () {}, function () {});
    function load(keepChapters, offset) {
      offset = offset || 0;
      if (!offset) LMS.clear(list).appendChild(LMS.spinner());
      LMS.call('qbank.list', { cls: st.cls, subject: st.subject, chapter: st.chapter, level: st.level, q: st.q, limit: 40, offset: offset }).then(function (d) {
        if (!keepChapters) {
          LMS.clear(chap); chap.appendChild(h('option', { value: '' }, 'All chapters'));
          Object.keys(d.chapters).sort().forEach(function (c) { chap.appendChild(h('option', { value: c, selected: c === st.chapter }, c + ' (' + d.chapters[c] + ')')); });
        }
        if (offset) { var mb = list.querySelector('.moreBtn'); if (mb) list.removeChild(mb); } else LMS.clear(list);
        if (!d.total) return list.appendChild(LMS.empty('No questions yet', 'Tap Add, or Import a list of questions.', 'quiz'));
        if (!offset) list.appendChild(h('div', { class: 'muted small', style: 'margin:0 2px 8px' }, d.total + ' question' + (d.total === 1 ? '' : 's')));
        d.items.forEach(function (q) {
          list.appendChild(h('div', { class: 'item', onclick: function () { ADM.actionSheet('Question', h('div', null, h('div', { class: 'sub-box pre' }, q.q), q.t === 'mcq' ? q.o.map(function (o, i) { return h('div', { class: 'kv' }, h('span', null, String.fromCharCode(65 + i) + '.'), h('b', null, o + (i === q.a ? '  \u2713' : ''))); }) : h('div', { class: 'kv' }, h('span', null, 'Answer'), h('b', null, q.a))),
            [{ label: 'Edit', icon: 'edit', needs: 'qbank', hide: !ADM.canTeachSubj(q.cls, q.subject), fn: function () { bankForm(q, load); } }, { label: 'Delete', icon: 'trash', cls: 'danger', needs: 'qbank', hide: !ADM.canTeachSubj(q.cls, q.subject), fn: function () { LMS.confirm('Delete this question from the bank?', 'Delete', true).then(function (ok) { if (ok) LMS.call('qbank.del', { ids: [q.id] }).then(function () { LMS.toast('Deleted', 'ok'); load(); }, LMS.fail); }); } }]); } },
            h('div', { class: 'ic' }, LMS.icon('quiz')), h('div', { class: 'body' }, h('div', { class: 't' }, q.q.length > 90 ? q.q.slice(0, 90) + '...' : q.q), h('div', { class: 's' }, ['Class ' + q.cls, q.subject, q.chapter, q.t === 'mcq' ? 'MCQ' : 'Short'].filter(Boolean).join(' - '))),
            h('div', { class: 'end' }, LMS.badge(q.level, q.level === 'hard' ? 'bad' : q.level === 'easy' ? 'ok' : 'warn'))));
        });
        if (offset + d.items.length < d.total) list.appendChild(h('button', { class: 'btn block moreBtn mt-s', onclick: function () { load(true, offset + 40); } }, 'Show more'));
      }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, function () { load(); })); });
    }
    load();
  };

  /* picker used inside the quiz editor */
  ADM.pickFromBank = function (cls, subject, cb) {
    var st = { cls: cls, subject: subject, chapter: '', level: '', picked: {} }, items = [], m;
    var body = h('div'), listEl = h('div'), chap = h('select', { class: 'input' }), count = h('input', { class: 'input', type: 'number', min: 1, max: 100, value: 10, style: 'width:80px' });
    function filters() {
      var sub = h('input', { class: 'input', placeholder: 'Subject', value: st.subject, list: 'subjlist2', oninput: LMS.debounce(function (e) { st.subject = e.target.value.trim(); load(); }, 350) });
      var dl = h('datalist', { id: 'subjlist2' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); }));
      body.appendChild(h('div', { class: 'filters' }, sel(ADM.clsOpts(), st.cls, function (v) { st.cls = v; load(); }), sub, dl));
      body.appendChild(h('div', { class: 'filters' }, chap, sel([['', 'Any level']].concat(LEVELS), '', function (v) { st.level = v; load(true); })));
      chap.addEventListener('change', function () { st.chapter = chap.value; load(true); });
    }
    function load(keep) {
      LMS.clear(listEl).appendChild(LMS.spinner());
      LMS.call('qbank.list', { cls: st.cls, subject: st.subject, chapter: st.chapter, level: st.level, limit: 60 }).then(function (d) {
        items = d.items;
        if (!keep) { LMS.clear(chap); chap.appendChild(h('option', { value: '' }, 'All chapters')); Object.keys(d.chapters).sort().forEach(function (c) { chap.appendChild(h('option', { value: c, selected: c === st.chapter }, c + ' (' + d.chapters[c] + ')')); }); }
        LMS.clear(listEl);
        if (!d.total) return listEl.appendChild(LMS.empty('No questions match', 'Add some in More > Question bank.', 'quiz'));
        listEl.appendChild(h('div', { class: 'muted small mb' }, d.total + ' match' + (d.total > 60 ? ' (showing 60 - narrow the filters or use Random)' : '')));
        items.forEach(function (q) {
          var cb2 = h('input', { type: 'checkbox', checked: !!st.picked[q.id], onchange: function (e) { if (e.target.checked) st.picked[q.id] = q; else delete st.picked[q.id]; upd(); } });
          listEl.appendChild(h('label', { class: 'item', style: 'cursor:pointer' }, cb2, h('div', { class: 'body', style: 'margin-left:12px' }, h('div', { class: 't' }, q.q.length > 100 ? q.q.slice(0, 100) + '...' : q.q), h('div', { class: 's' }, [q.chapter, q.level].filter(Boolean).join(' - ')))));
        });
      }, function (e) { LMS.clear(listEl).appendChild(LMS.errorBox(e, load)); });
    }
    var addSel = h('button', { class: 'btn primary' }, 'Add selected'), addRnd = h('button', { class: 'btn' }, 'Add random');
    function upd() { var n = Object.keys(st.picked).length; addSel.textContent = n ? 'Add selected (' + n + ')' : 'Add selected'; }
    addSel.addEventListener('click', function () { var l = Object.keys(st.picked).map(function (k) { return st.picked[k]; }); if (!l.length) return LMS.toast('Tick some questions first', 'bad'); cb(l); m.close(); LMS.toast(l.length + ' questions added', 'ok'); });
    addRnd.addEventListener('click', function () {
      LMS.busy(addRnd, LMS.call('qbank.pick', { cls: st.cls, subject: st.subject, chapters: st.chapter ? [st.chapter] : [], level: st.level, count: Number(count.value) || 10 })).then(function (l) {
        if (!l.length) return LMS.toast('No questions match these filters', 'bad'); cb(l); m.close(); LMS.toast(l.length + ' random questions added', 'ok');
      }, LMS.fail);
    });
    filters(); body.appendChild(h('div', { class: 'row mb', style: 'align-items:center' }, h('span', { class: 'small muted', style: 'margin-right:8px' }, 'Random:'), count, h('span', { class: 'small muted', style: 'margin-left:8px' }, 'questions from the filters above')));
    body.appendChild(listEl);
    m = LMS.sheet({ title: 'Add from question bank', body: body, footer: [addRnd, addSel], wide: true, modal: true });
    load();
  };

  /* ================= student questions (doubts) ================= */
  VIEWS.doubts = function (box) {
    var st = S.tab.doubtSt = S.tab.doubtSt || { status: 'open', cls: '' };
    box.appendChild(ADM.head('Student questions', null, '#/more'));
    var seg = h('div', { class: 'seg' }); [['open', 'Waiting'], ['answered', 'Answered'], ['', 'All']].forEach(function (t) { seg.appendChild(h('button', { class: st.status === t[0] ? 'on' : '', onclick: function () { st.status = t[0]; ADM.route(); } }, t[1])); });
    box.appendChild(seg);
    box.appendChild(ADM.compChips(function () { ADM.route(); }));
    var list = h('div', null, LMS.spinner()); box.appendChild(list);
    LMS.call('doubts.list', { status: st.status, comp: S.sel.comp || '' }).then(function (rows) {
      LMS.clear(list);
      if (!rows.length) return list.appendChild(LMS.empty(st.status === 'open' ? 'No questions waiting' : 'Nothing here', 'Students can ask from the Ask a teacher page.', 'check'));
      rows.forEach(function (d) {
        list.appendChild(h('div', { class: 'item', onclick: function () { reply(d); } }, LMS.avatar(d.student), h('div', { class: 'body', style: 'margin-left:12px' }, h('div', { class: 't' }, d.title),
          h('div', { class: 's' }, [d.student, 'Class ' + d.cls + (d.section || ''), d.subject, LMS.ago(d.createdAt)].filter(Boolean).join(' - '))), h('div', { class: 'end' }, LMS.badge(d.status === 'answered' ? 'Answered' : 'Reply', d.status === 'answered' ? 'ok' : 'warn'))));
      });
    }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, ADM.route)); });
    function reply(d) {
      if (!ADM.can('doubts')) return LMS.sheet({ title: d.student, body: h('div', null, h('h3', null, d.title), d.body ? h('div', { class: 'sub-box pre' }, d.body) : null, d.answer ? h('div', { class: 'notice mt' }, d.answer) : null) });
      var f = LMS.form([{ k: 'answer', label: 'Your answer', type: 'textarea', rows: 5, req: true, max: 3000 }], { answer: d.answer || '' });
      var btn = h('button', { class: 'btn primary' }, d.status === 'answered' ? 'Update answer' : 'Send answer'), m;
      btn.addEventListener('click', function () { var v = f.get(true); if (!v) return; LMS.busy(btn, LMS.call('doubts.answer', { id: d.id, answer: v.answer })).then(function () { LMS.toast('Sent', 'ok'); m.close(); ADM.route(); }, LMS.fail); });
      var del = h('button', { class: 'btn danger', onclick: function () { LMS.confirm('Delete this question?', 'Delete', true).then(function (ok) { if (ok) LMS.call('doubts.del', { id: d.id }).then(function () { m.close(); ADM.route(); }, LMS.fail); }); } }, 'Delete');
      m = LMS.sheet({ title: d.student + ' - Class ' + d.cls + (d.section || ''), body: h('div', null, h('h3', null, d.title), h('div', { class: 'small muted mb' }, [d.subject, LMS.fmtDT(d.createdAt)].filter(Boolean).join(' - ')), d.body ? h('div', { class: 'sub-box pre' }, d.body) : null, f.el), footer: [del, btn] });
    }
  };

  /* ================= insights + exports ================= */
  function hbars(rows, color) {
    var box = h('div', { class: 'hbars' });
    rows.forEach(function (r) {
      var v = r.pct === null || r.pct === undefined ? 0 : Math.max(0, Math.min(100, r.pct));
      box.appendChild(h('div', { class: 'hb' }, h('div', { class: 'hb-l' }, r.label), h('div', { class: 'hb-t' }, h('div', { class: 'hb-f', style: 'width:' + v + '%;background:' + (r.color || color || 'var(--primary)') })), h('div', { class: 'hb-v' }, r.pct === null || r.pct === undefined ? '-' : (r.text || Math.round(r.pct) + '%'))));
    });
    return box;
  }
  function trend(points) {
    var W = 320, Hh = 110, pad = 22, n = points.length, svgNS = 'http://www.w3.org/2000/svg';
    function el(tag, a) { var e = document.createElementNS(svgNS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + (Hh + 22), width: '100%', role: 'img', 'aria-label': 'Attendance trend' });
    [0, 50, 100].forEach(function (g) { var y = pad / 2 + (Hh - pad) * (1 - g / 100); svg.appendChild(el('line', { x1: 26, x2: W - 6, y1: y, y2: y, stroke: 'currentColor', 'stroke-opacity': '.12' })); var t = el('text', { x: 0, y: y + 3, 'font-size': 9, fill: 'currentColor', 'fill-opacity': '.6' }); t.textContent = g; svg.appendChild(t); });
    var pts = points.map(function (p, i) { return [26 + (n === 1 ? (W - 32) / 2 : i * (W - 32) / (n - 1)), pad / 2 + (Hh - pad) * (1 - (p.pct || 0) / 100), p]; });
    svg.appendChild(el('polyline', { points: pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' '), fill: 'none', stroke: '#232f7a', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    pts.forEach(function (p, i) {
      svg.appendChild(el('circle', { cx: p[0], cy: p[1], r: 3.5, fill: '#232f7a' }));
      if (i === 0 || i === n - 1 || n <= 7) { var t = el('text', { x: p[0], y: Hh + 14, 'font-size': 9, 'text-anchor': 'middle', fill: 'currentColor', 'fill-opacity': '.7' }); t.textContent = p[2].date.slice(8) + '/' + p[2].date.slice(5, 7); svg.appendChild(t); }
    });
    return svg;
  }

  VIEWS.analytics = function (box) {
    var st = { cls: S.sel.cls && ADM.inComp(S.sel.cls) ? S.sel.cls : '', section: '' };
    box.appendChild(ADM.head('Insights', null, '#/more'));
    box.appendChild(ADM.compChips(function () { ADM.route(); }));
    box.appendChild(h('div', { class: 'filters' }, sel(ADM.opts(ADM.classesFor(), 'All classes'), st.cls, function (v) { st.cls = v; ADM.remember(v); load(); }), sel(ADM.opts(ADM.sections(), 'All sections'), '', function (v) { st.section = v; load(); })));
    var out = h('div'); box.appendChild(out);
    function load() {
      LMS.clear(out).appendChild(LMS.spinner());
      LMS.call('analytics.overview', { comp: S.sel.comp || '', cls: st.cls, section: st.section }).then(draw, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, load)); });
    }
    function card(title, node, sub) { return h('div', { class: 'card mt' }, h('div', { class: 'bold' }, title), sub ? h('div', { class: 'small muted mb' }, sub) : null, node); }
    function draw(a) {
      LMS.clear(out);
      if (!a.students) return out.appendChild(LMS.empty('No students here', 'Choose another class or add students.', 'users'));
      out.appendChild(h('div', { class: 'stats mt' },
        h('div', { class: 'stat' }, h('div', { class: 'n' }, a.students), h('div', { class: 'l' }, 'Students')), h('div', { class: 'stat' }, h('div', { class: 'n' }, a.loginsToday), h('div', { class: 'l' }, 'Signed in today')),
        h('div', { class: 'stat' }, h('div', { class: 'n' }, a.logins7d), h('div', { class: 'l' }, 'Active this week')), h('div', { class: 'stat' + (a.neverLoggedIn ? ' hl' : '') }, h('div', { class: 'n' }, a.neverLoggedIn), h('div', { class: 'l' }, 'Never signed in'))));
      out.appendChild(card('Attendance - last school days', a.attendanceTrend.length ? trend(a.attendanceTrend) : h('div', { class: 'muted small' }, 'No attendance marked yet'), 'Percent present each day'));
      out.appendChild(card('Average marks by subject', a.subjectAvg.length ? hbars(a.subjectAvg.map(function (x) { return { label: x.subject, pct: x.pct }; })) : h('div', { class: 'muted small' }, 'No marks entered yet')));
      out.appendChild(card('Homework submitted', a.assignmentRate.length ? hbars(a.assignmentRate.map(function (x) { return { label: x.title, pct: x.pct, text: x.done + '/' + x.total }; }), '#1f9d6b') : h('div', { class: 'muted small' }, 'No homework yet'), 'Latest tasks'));
      out.appendChild(card('Quiz average', a.quizAvg.length ? hbars(a.quizAvg.map(function (x) { return { label: x.title, pct: x.pct, text: x.pct === null ? 'no attempts' : Math.round(x.pct) + '%' }; }), '#d98a00') : h('div', { class: 'muted small' }, 'No quizzes yet'), 'Latest quizzes'));
      var risk = h('div');
      if (!a.atRisk.length) risk.appendChild(h('div', { class: 'muted small' }, 'Nobody needs attention right now.'));
      a.atRisk.forEach(function (r) {
        risk.appendChild(h('div', { class: 'item', onclick: function () { ADM.openReport(r.id); } }, LMS.avatar(r.name), h('div', { class: 'body', style: 'margin-left:12px' }, h('div', { class: 't' }, r.name + '  (' + r.cls + r.section + (r.roll ? ', roll ' + r.roll : '') + ')'), h('div', { class: 's' }, r.risk.join('  -  '))),
          r.phone ? h('div', { class: 'end' }, h('a', { class: 'btn sm', href: 'tel:' + r.phone, onclick: function (e) { e.stopPropagation(); } }, 'Call')) : null));
      });
      out.appendChild(card('Needs attention' + (a.atRiskCount ? ' (' + a.atRiskCount + ')' : ''), risk, 'Attendance under 75%, marks under 40%, or 3+ tasks not submitted. Tap a name for the full report.'));
      if (a.neverList.length) out.appendChild(card('Have not signed in yet', h('div', { class: 'pill-row' }, a.neverList.map(function (s) { return LMS.badge(s.name + ' (' + s.cls + s.section + ')', 'warn'); })), 'Hand them their login card'));
      var dl = h('div', null);
      [['Student list', 'students'], ['Class report', 'classReport'], ['All marks', 'marks'], ['Attendance summary', 'attendance']].forEach(function (b) {
        dl.appendChild(h('button', { class: 'btn block mt-s', onclick: function () {
          if (b[1] === 'attendance' && !st.cls) return LMS.toast('Choose a class first', 'bad');
          exportCsv(b[1], { cls: st.cls, section: st.section, comp: S.sel.comp || '' });
        } }, LMS.icon('share', 18), b[0] + ' (CSV)'));
      });
      if (ADM.can('export')) out.appendChild(card('Download', dl, 'Opens in Excel or Google Sheets' + (st.cls ? ' - Class ' + st.cls + (st.section || '') : ' - whole selection')));
    }
    load();
  };
})();
