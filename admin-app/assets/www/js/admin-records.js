/* LMS Admin - module 3: attendance, marks, reports, timetable, subjects */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function select(opts, value, onchange) {
    return h('select', { class: 'input', onchange: function (e) { onchange(e.target.value); } }, opts.map(function (o) { return h('option', { value: o[0], selected: String(o[0]) === String(value) }, o[1]); }));
  }
  function field(label, node) { return h('div', { class: 'field' }, h('label', null, label), node); }
  function clsSelect(value, cb, blank) { return select(ADM.clsOpts(blank).map(function (o) { return [o[0], o[0] ? 'Class ' + o[1] : o[1]]; }), value, cb); }
  function secSelect(value, cb) { return select(ADM.secOpts('All sections').map(function (o) { return [o[0], o[0] ? 'Section ' + o[1] : o[1]]; }), value, cb); }
  function twoCol(a, b) { return h('div', { class: 'filters', style: 'align-items:flex-end' }, a, b); }

  /* ================= records screen ================= */
  VIEWS.records = function (box) {
    var tab = S.tab.records;
    box.appendChild(ADM.head('Records'));
    var seg = h('div', { class: 'seg' });
    [['attendance', 'Attendance'], ['marks', 'Marks'], ['report', 'Report']].forEach(function (t) { seg.appendChild(h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { S.tab.records = t[0]; ADM.route(); } }, t[1])); });
    box.appendChild(seg);
    ADM.loadSubjects().then(function () {}, function () {});
    ({ attendance: attendance, marks: marks, report: report })[tab](box);
  };

  /* ---------- attendance ---------- */
  function attendance(box) {
    var st = { date: LMS.todayLocal(), cls: S.sel.cls || ADM.classes()[0] || '', section: S.sel.section || '' };
    var out = h('div');
    var date = h('input', { class: 'input', type: 'date', value: st.date, max: LMS.todayLocal(), onchange: function (e) { st.date = e.target.value; } });
    box.appendChild(h('div', { class: 'card' }, twoCol(field('Class', clsSelect(st.cls, function (v) { st.cls = v; ADM.remember(v); })), field('Section', secSelect(st.section, function (v) { st.section = v; ADM.remember(undefined, v); }))),
      field('Date', date), h('button', { class: 'btn primary block', onclick: function () { load(); } }, 'Load students')));
    box.appendChild(out);
    function load() {
      if (!st.cls) return LMS.toast('Choose a class', 'bad');
      if (!st.date) return LMS.toast('Choose a date', 'bad');
      LMS.clear(out).appendChild(LMS.spinner());
      LMS.call('attendance.get', { date: st.date, cls: st.cls, section: st.section }).then(function (d) { draw(d); }, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, load)); });
    }
    function draw(d) {
      LMS.clear(out);
      if (!d.students.length) return out.appendChild(LMS.empty('No students in this class', 'Add students from the People tab.', 'users'));
      var status = {}, dirty = false;
      d.students.forEach(function (s) { status[s.id] = s.status; });
      var counts = h('div', { class: 'tcount mt' });
      var info = h('div', { class: 'info muted' });
      function recount() {
        var c = { P: 0, A: 0, L: 0, none: 0 };
        d.students.forEach(function (s) { c[status[s.id] || 'none']++; });
        LMS.clear(counts);
        [['P', 'Present'], ['A', 'Absent'], ['L', 'Late'], ['none', 'Unmarked']].forEach(function (x) { counts.appendChild(h('div', { class: 'stat' }, h('div', { class: 'n' }, c[x[0]]), h('div', { class: 'l' }, x[1]))); });
        info.textContent = dirty ? 'Unsaved changes' : (d.marked ? 'Saved earlier' : 'Not saved yet');
      }
      var card = h('div', { class: 'card' }), rowBtns = {};
      function paint(id) { ['P', 'A', 'L'].forEach(function (z) { rowBtns[id][z].classList.toggle('on', status[id] === z); }); }
      d.students.forEach(function (s) {
        var btns = rowBtns[s.id] = {};
        var pa = h('div', { class: 'pa' }, ['P', 'A', 'L'].map(function (k) {
          btns[k] = h('button', { class: k + (status[s.id] === k ? ' on' : ''), 'aria-label': { P: 'Present', A: 'Absent', L: 'Late' }[k], onclick: function () {
            status[s.id] = status[s.id] === k ? '' : k; dirty = true; paint(s.id); recount();
          } }, k);
          if (d.canEdit === false) btns[k].disabled = true;
          return btns[k];
        }));
        card.appendChild(h('div', { class: 'srow' }, h('div', { class: 'roll' }, s.roll || '-'), h('div', { class: 'nm' }, s.name + (s.section && !st.section ? ' (' + s.section + ')' : '')), pa));
      });
      out.appendChild(h('div', { class: 'row between mt' }, h('div', { class: 'bold' }, LMS.fmtDate(st.date) + ' - Class ' + st.cls + (st.section || '')),
        h('button', { class: 'btn sm', onclick: function () { d.students.forEach(function (s) { status[s.id] = 'P'; paint(s.id); }); dirty = true; recount(); } }, 'All present')));
      out.appendChild(counts); out.appendChild(card);
      var save = h('button', { class: 'btn primary' }, 'Save attendance');
      if (d.canEdit === false) { out.appendChild(h('div', { class: 'notice info mt' }, 'View only - your role cannot change attendance.')); }
      save.addEventListener('click', function () {
        var recs = d.students.filter(function (s) { return status[s.id]; }).map(function (s) { return { studentId: s.id, status: status[s.id] }; });
        if (!recs.length) return LMS.toast('Mark at least one student', 'bad');
        var unmarked = d.students.length - recs.length;
        function go() { LMS.busy(save, LMS.call('attendance.save', { date: st.date, records: recs })).then(function () { dirty = false; d.marked = true; recount(); LMS.toast('Attendance saved', 'ok'); }, LMS.fail); }
        if (unmarked) LMS.confirm(unmarked + ' student(s) are not marked and will be left out. Save anyway?', 'Save').then(function (ok) { if (ok) go(); }); else go();
      });
      if (d.canEdit !== false) out.appendChild(h('div', { class: 'savebar' }, info, save));
      recount();
    }
  }

  /* ---------- marks ---------- */
  function marks(box) {
    var st = { cls: S.sel.cls || ADM.classes()[0] || '', section: S.sel.section || '', exam: '', subject: '', max: 50, date: LMS.todayLocal() };
    var out = h('div'), examList = h('div');
    function inp(k, label, o) {
      o = o || {};
      var el = h('input', { class: 'input', type: o.type || 'text', value: st[k], placeholder: o.ph || '', list: o.list || null, oninput: function (e) { st[k] = o.type === 'number' ? Number(e.target.value) : e.target.value; } });
      return field(label, el);
    }
    var subjDl = h('datalist', { id: 'dl_subj' }), examDl = h('datalist', { id: 'dl_exam' });
    function fillLists() {
      LMS.clear(subjDl); ADM.subjectNames(st.cls).forEach(function (n) { subjDl.appendChild(h('option', { value: n })); });
      LMS.clear(examDl); LMS.call('marks.exams', { cls: st.cls }).then(function (l) { l.forEach(function (n) { examDl.appendChild(h('option', { value: n })); }); }, function () {});
    }
    var form = h('div', { class: 'card' }, twoCol(field('Class', clsSelect(st.cls, function (v) { st.cls = v; ADM.remember(v); fillLists(); })), field('Section', secSelect(st.section, function (v) { st.section = v; ADM.remember(undefined, v); }))),
      inp('exam', 'Exam name', { ph: 'e.g. Unit Test 1', list: 'dl_exam' }), twoCol(inp('subject', 'Subject', { list: 'dl_subj' }), inp('max', 'Maximum marks', { type: 'number' })), inp('date', 'Exam date', { type: 'date' }),
      subjDl, examDl, h('button', { class: 'btn primary block', onclick: function () { load(); } }, 'Load students'));
    box.appendChild(form); box.appendChild(out); fillLists();
    function load() {
      if (!st.cls || !st.exam.trim() || !st.subject.trim()) return LMS.toast('Choose class, exam name and subject', 'bad');
      if (!(st.max > 0)) return LMS.toast('Enter the maximum marks', 'bad');
      LMS.clear(out).appendChild(LMS.spinner());
      LMS.call('marks.sheet', { cls: st.cls, section: st.section, exam: st.exam.trim(), subject: st.subject.trim() }).then(function (d) {
        if (d.max) { st.max = d.max; if (d.date) st.date = d.date; }
        draw(d);
      }, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, load)); });
    }
    function draw(d) {
      LMS.clear(out);
      if (!d.students.length) return out.appendChild(LMS.empty('No students in this class', '', 'users'));
      var inputs = {}, card = h('div', { class: 'card' });
      d.students.forEach(function (s) {
        var i = h('input', { class: 'input mark-in', type: 'number', inputmode: 'decimal', min: 0, max: st.max, step: '0.5', value: s.marks === null ? '' : s.marks, placeholder: '-', 'aria-label': 'Marks for ' + s.name });
        i.addEventListener('input', function () { i.style.borderColor = (i.value !== '' && (Number(i.value) > st.max || Number(i.value) < 0)) ? 'var(--bad)' : ''; });
        inputs[s.id] = i; if (d.canEdit === false) i.readOnly = true;
        card.appendChild(h('div', { class: 'srow' }, h('div', { class: 'roll' }, s.roll || '-'), h('div', { class: 'nm' }, s.name), i, h('div', { class: 'muted small', style: 'width:42px;margin-left:6px' }, '/' + st.max)));
      });
      out.appendChild(h('div', { class: 'bold mt' }, st.exam + ' - ' + st.subject)); out.appendChild(h('div', { class: 'muted small mb' }, 'Leave blank for absent / not written.')); out.appendChild(card);
      var save = h('button', { class: 'btn primary' }, 'Save marks');
      save.addEventListener('click', function () {
        var recs = [];
        for (var i = 0; i < d.students.length; i++) {
          var s = d.students[i], v = inputs[s.id].value;
          if (v !== '' && (Number(v) > st.max || Number(v) < 0)) return LMS.toast(s.name + ': marks must be between 0 and ' + st.max, 'bad');
          recs.push({ studentId: s.id, marks: v });
        }
        LMS.busy(save, LMS.call('marks.save', { cls: st.cls, exam: st.exam.trim(), subject: st.subject.trim(), max: st.max, date: st.date, records: recs })).then(function (r) { LMS.toast(r.saved ? 'Marks saved' : 'No changes', 'ok'); fillLists(); }, LMS.fail);
      });
      if (d.canEdit === false) out.appendChild(h('div', { class: 'notice info mt' }, 'View only - marks can be changed by the teacher of this subject.'));
      else out.appendChild(h('div', { class: 'savebar' }, h('div', { class: 'info muted' }, 'Max ' + st.max), save));
    }
  }

  /* ---------- attendance report ---------- */
  function report(box) {
    var d0 = new Date(); d0.setDate(1);
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var st = { cls: S.sel.cls || ADM.classes()[0] || '', section: S.sel.section || '', from: d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-01', to: LMS.todayLocal() };
    var out = h('div');
    box.appendChild(h('div', { class: 'card' }, twoCol(field('Class', clsSelect(st.cls, function (v) { st.cls = v; ADM.remember(v); })), field('Section', secSelect(st.section, function (v) { st.section = v; ADM.remember(undefined, v); }))),
      twoCol(field('From', h('input', { class: 'input', type: 'date', value: st.from, onchange: function (e) { st.from = e.target.value; } })), field('To', h('input', { class: 'input', type: 'date', value: st.to, onchange: function (e) { st.to = e.target.value; } }))),
      h('button', { class: 'btn primary block', onclick: function () { run(); } }, 'Show report')));
    box.appendChild(out);
    function run() {
      if (!st.cls) return LMS.toast('Choose a class', 'bad');
      LMS.clear(out).appendChild(LMS.spinner());
      LMS.call('attendance.report', { cls: st.cls, section: st.section, from: st.from, to: st.to }).then(function (r) {
        LMS.clear(out);
        if (!r.days) return out.appendChild(LMS.empty('No attendance in this period', 'Mark attendance first.', 'cal'));
        out.appendChild(h('div', { class: 'row between mt mb' }, h('div', { class: 'bold' }, r.days + ' school day' + (r.days > 1 ? 's' : '') + ' recorded'),
          h('button', { class: 'btn sm', onclick: function () { LMS.saveFile('attendance-' + st.cls + (st.section || '') + '.csv', ADM.toCSV([['Roll', 'Name', 'Section', 'Present', 'Late', 'Absent', 'Percent']].concat(r.students.map(function (s) { return [s.roll, s.name, s.section, s.P, s.L, s.A, s.pct === null ? '' : s.pct]; }))), 'text/csv'); } }, LMS.icon('share', 16), 'Export')));
        var tbl = h('table', { class: 'tbl' }, h('tr', null, h('th', null, 'Roll'), h('th', null, 'Name'), h('th', null, 'P'), h('th', null, 'L'), h('th', null, 'A'), h('th', null, '%')));
        r.students.forEach(function (s) {
          tbl.appendChild(h('tr', null, h('td', null, s.roll), h('td', null, s.name), h('td', null, s.P), h('td', null, s.L), h('td', null, s.A), h('td', null, s.pct === null ? '-' : LMS.badge(Math.round(s.pct) + '%', s.pct < 75 ? 'bad' : s.pct < 90 ? 'warn' : 'ok'))));
        });
        out.appendChild(h('div', { class: 'card' }, h('div', { class: 'tbl-wrap' }, tbl)));
      }, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, run)); });
    }
  }

  /* ================= timetable ================= */
  VIEWS.timetable = function (box) {
    var st = { cls: S.sel.cls || ADM.classes()[0] || '', section: S.sel.section || ADM.sections()[0] || '' };
    box.appendChild(ADM.head('Timetable', ADM.addBtn('Add period', function () { editEntry(null); }, 'timetable'), '#/more'));
    var out = h('div');
    box.appendChild(h('div', { class: 'filters' }, clsSelect(st.cls, function (v) { st.cls = v; ADM.remember(v); load(); }), select(ADM.secOpts('').map(function (o) { return [o[0], 'Section ' + o[1]]; }), st.section, function (v) { st.section = v; ADM.remember(undefined, v); load(); })));
    box.appendChild(out);
    ADM.loadSubjects().then(function () {}, function () {});
    function load() {
      LMS.clear(out).appendChild(LMS.spinner());
      LMS.call('timetable.list', { cls: st.cls }).then(function (rows) {
        LMS.clear(out);
        rows = rows.filter(function (r) { return r.cls === st.cls && (r.section === '*' || r.section === st.section); });
        if (!rows.length) return out.appendChild(LMS.empty('No periods yet', 'Tap "Add period" to build the timetable.', 'clock'));
        DAYS.forEach(function (day) {
          var list = rows.filter(function (r) { return r.day === day; }); if (!list.length) return;
          out.appendChild(h('div', { class: 'tt-day' }, { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' }[day]));
          var card = h('div', { class: 'card' });
          list.forEach(function (r) {
            card.appendChild(h('div', { class: 'srow', style: 'cursor:pointer', onclick: function () { if (ADM.can('timetable')) entrySheet(r); } }, h('div', { class: 'roll', style: 'font-size:15px' }, 'P' + r.period), h('div', { class: 'nm' }, r.subject || '(free)', h('span', { class: 'muted small', style: 'font-weight:400' }, r.teacher ? '  ' + r.teacher : '')),
              h('div', { class: 'small muted nowrap' }, (r.start || '') + (r.end ? ' - ' + r.end : '') + (r.section === '*' ? '' : ''))));
          });
          out.appendChild(card);
        });
      }, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, load)); });
    }
    ADM.refresh = load;
    function editEntry(r) {
      ADM.formSheet({ title: r ? 'Edit period' : 'Add period', values: r || { cls: st.cls, section: st.section, day: 'Mon', period: 1 }, onSave: function (v) { if (r) v.id = r.id; return LMS.call('timetable.save', { item: v }); },
        done: function () { LMS.toast('Saved', 'ok'); load(); },
        fields: [{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'section', label: 'Section', type: 'select', options: [['*', 'All sections']].concat(ADM.sections().map(function (x) { return [x, 'Section ' + x]; })) },
          { k: 'day', label: 'Day', type: 'select', options: DAYS.map(function (d) { return [d, d]; }) }, { k: 'period', label: 'Period number', type: 'number', min: 1, req: true },
          { k: 'start', label: 'Starts', type: 'time' }, { k: 'end', label: 'Ends', type: 'time' }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(st.cls) }, { k: 'teacher', label: 'Teacher' }] });
    }
    function entrySheet(r) {
      ADM.actionSheet('Period ' + r.period + ' - ' + r.day, h('div', { class: 'muted' }, [r.subject, r.teacher, (r.start || '') + (r.end ? ' - ' + r.end : '')].filter(Boolean).join(' - ')),
        [{ label: 'Edit', icon: 'edit', fn: function () { editEntry(r); } }, { label: 'Delete', icon: 'trash', cls: 'danger', fn: function () { LMS.call('timetable.del', { id: r.id }).then(function () { LMS.toast('Deleted', 'ok'); load(); }, LMS.fail); } }]);
    }
    load();
  };

  /* ================= subjects ================= */
  VIEWS.subjects = function (box) {
    var cls = ADM.defCls();
    box.appendChild(ADM.head('Subjects', ADM.addBtn('Add', function () { edit(); }, 'subjects'), '#/more'));
    var chips = h('div', { class: 'chips' });
    ADM.classes().forEach(function (c) { chips.appendChild(h('button', { class: 'chip' + (cls === c ? ' on' : ''), onclick: function () { S.tab.cls = c; ADM.route(); } }, 'Class ' + c)); });
    box.appendChild(chips);
    var out = h('div', null, LMS.spinner()); box.appendChild(out);
    ADM.loadSubjects(true).then(function (list) {
      LMS.clear(out);
      var rows = list.filter(function (s) { return s.cls === cls; });
      if (!rows.length) return out.appendChild(LMS.empty('No subjects for Class ' + cls, 'Add the subjects taught in this class. They appear as suggestions when you create content.', 'book'));
      rows.forEach(function (s) {
        out.appendChild(h('div', { class: 'item', onclick: function () { LMS.confirm('Remove "' + s.name + '" from Class ' + cls + '? Existing lessons keep their subject name.', 'Remove', true).then(function (ok) { if (ok) LMS.call('subjects.del', { id: s.id }).then(function () { ADM.route(); }, LMS.fail); }); } },
          h('div', { class: 'ic' }, LMS.icon('book')), h('div', { class: 'body' }, h('div', { class: 't' }, s.name)), h('div', { class: 'end muted' }, LMS.icon('trash', 18))));
      });
    }, function (e) { LMS.clear(out).appendChild(LMS.errorBox(e, ADM.route)); });
    function edit() {
      ADM.formSheet({ title: 'Add subjects', values: { cls: cls }, saveLabel: 'Add', fields: [{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'name', label: 'Subject name(s)', req: true, hint: 'Add several at once, separated by commas: Maths, Science, English' }],
        onSave: function (v) {
          var names = v.name.split(',').map(function (x) { return x.trim(); }).filter(Boolean), chain = Promise.resolve();
          names.forEach(function (n) { chain = chain.then(function () { return LMS.call('subjects.save', { item: { cls: v.cls, name: n } }); }); });
          return chain;
        }, done: function () { LMS.toast('Added', 'ok'); S.subjects = null; ADM.route(); } });
    }
  };
})();
