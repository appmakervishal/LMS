/* LMS Admin - module 2: content (lessons, homework, quizzes, notices), grading, quiz editor */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;

  var KINDS = [['note', 'Notes (typed text)'], ['pdf', 'PDF / document'], ['video', 'Video link'], ['link', 'Web link'], ['file', 'Other file']];
  var KIND_LABEL = { note: 'Notes', pdf: 'PDF', video: 'Video', link: 'Link', file: 'File' };

  function clsLabel(c) { return c === 'ALL' ? 'All classes' : 'Class ' + c; }
  function del(table, id, label, then) {
    LMS.confirm('Delete "' + label + '"? This cannot be undone.', 'Delete', true).then(function (ok) {
      if (ok) LMS.call(table + '.del', { id: id }).then(function () { LMS.toast('Deleted', 'ok'); if (then) then(); else ADM.reload(); }, LMS.fail);
    });
  }
  function save(table) { return function (v) { return LMS.call(table + '.save', { item: v }); }; }

  /* ================= content screen ================= */
  VIEWS.content = function (box) {
    var tab = S.tab.content, cls = S.tab.cls;
    var adders = { materials: ['Add lesson', function () { openMaterial(); }], assignments: ['New homework', function () { openAssignment(); }], quizzes: ['New quiz', function () { ADM.openQuiz(); }], announcements: ['New notice', function () { openNotice(); }] };
    box.appendChild(ADM.head('Content', ADM.addBtn(adders[tab][0], adders[tab][1], tab === 'announcements' ? 'notice' : 'content')));
    var seg = h('div', { class: 'seg' });
    [['materials', 'Lessons'], ['assignments', 'Homework'], ['quizzes', 'Quizzes'], ['announcements', 'Notices']].forEach(function (t) {
      seg.appendChild(h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { S.tab.content = t[0]; ADM.route(); } }, t[1]));
    });
    box.appendChild(seg);
    box.appendChild(ADM.compChips(function () { ADM.route(); }));
    var chips = h('div', { class: 'chips' });
    [''].concat(ADM.classesFor()).forEach(function (c) { chips.appendChild(h('button', { class: 'chip' + (cls === c ? ' on' : ''), onclick: function () { S.tab.cls = c; ADM.route(); } }, c ? 'Class ' + c : 'All classes')); });
    box.appendChild(chips);
    var list = h('div', null, LMS.spinner()); box.appendChild(list);
    ADM.loadSubjects().then(function () {}, function () {});
    LMS.call(tab + '.list', { cls: cls }).then(function (rows) {
      rows = rows.filter(function (r) { return ADM.inComp(r.cls); });
      LMS.clear(list);
      if (!rows.length) return list.appendChild(LMS.empty('Nothing here yet', ADM.can(tab === 'announcements' ? 'notice' : 'content') ? 'Tap the button above to add one.' : (ADM.isTeacher() && !ADM.classes().length ? 'No classes assigned to you yet.' : 'Your HM or Grade 1 teacher adds content here.'), tab === 'quizzes' ? 'quiz' : tab === 'assignments' ? 'task' : tab === 'announcements' ? 'bell' : 'book'));
      rows.forEach(function (r) { list.appendChild(ITEMS[tab](r)); });
    }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, ADM.route)); });
  };

  var ITEMS = {
    materials: function (m) {
      return h('div', { class: 'item', onclick: function () { materialSheet(m); } }, h('div', { class: 'ic' }, LMS.icon(LMS.kindIcon(m.kind))),
        h('div', { class: 'body' }, h('div', { class: 't' }, m.title), h('div', { class: 's' }, [clsLabel(m.cls), m.subject, LMS.fmtDate(m.createdAt)].filter(Boolean).join(' - '))), h('div', { class: 'end' }, LMS.badge(KIND_LABEL[m.kind] || 'Link')));
    },
    assignments: function (a) {
      var due = LMS.dueText(a.due), todo = a.submitted - a.graded;
      return h('div', { class: 'item', onclick: function () { assignmentSheet(a); } }, h('div', { class: 'ic ' + (todo ? 'warn' : '') }, LMS.icon('task')),
        h('div', { class: 'body' }, h('div', { class: 't' }, a.title), h('div', { class: 's' }, [clsLabel(a.cls), a.subject, a.due ? 'Due ' + LMS.fmtDT(a.due) : 'No deadline'].filter(Boolean).join(' - '))),
        h('div', { class: 'end' }, todo ? LMS.badge(todo + ' to grade', 'warn') : LMS.badge(a.submitted + ' submitted', a.submitted ? 'ok' : '')));
    },
    quizzes: function (q) {
      var kind = { draft: 'warn', open: 'ok', upcoming: 'info', closed: 'bad' }[q.status] || '';
      return h('div', { class: 'item', onclick: function () { (ADM.quizSheet || quizSheet)(q); } }, h('div', { class: 'ic' }, LMS.icon('quiz')),
        h('div', { class: 'body' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, [clsLabel(q.cls), q.subject, q.questionCount + ' questions', q.minutes ? q.minutes + ' min' : 'untimed', q.attempts + ' taken'].filter(Boolean).join(' - '))),
        h('div', { class: 'end' }, LMS.badge(q.status === 'draft' ? 'Draft' : q.status.charAt(0).toUpperCase() + q.status.slice(1), kind)));
    },
    announcements: function (n) {
      return h('div', { class: 'item', onclick: function () { noticeSheet(n); } }, h('div', { class: 'ic ' + (n.pinned ? 'warn' : '') }, LMS.icon('bell')),
        h('div', { class: 'body' }, h('div', { class: 't' }, n.title), h('div', { class: 's' }, clsLabel(n.cls) + ' - ' + LMS.fmtDate(n.createdAt))), n.pinned ? h('div', { class: 'end' }, LMS.badge('Pinned', 'warn')) : null);
    }
  };

  /* ================= lessons ================= */
  function openMaterial(m) {
    ADM.loadSubjects().then(function () {
      ADM.formSheet({ title: m ? 'Edit lesson' : 'Add lesson', values: m || { cls: ADM.defCls(), kind: 'note' }, onSave: function (v) { if (m) v.id = m.id; return save('materials')(v); },
        done: function () { LMS.toast('Saved', 'ok'); ADM.reload(); },
        fields: [{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), max: 60 },
          { k: 'title', label: 'Title', req: true, max: 120 }, { k: 'kind', label: 'Type', type: 'select', options: KINDS },
          { k: 'url', label: 'File or link', type: 'upload', placeholder: 'https://...', hint: 'Upload a PDF/image, or paste a YouTube / Drive / website link.', maxMB: 12 },
          { k: 'body', label: 'Notes / description (optional)', type: 'textarea', rows: 5 }] });
    });
  }
  ADM.openMaterial = function () { openMaterial(); };
  function materialSheet(m) {
    ADM.actionSheet(m.title, h('div', null, h('div', { class: 'muted small mb' }, [clsLabel(m.cls), m.subject, KIND_LABEL[m.kind]].filter(Boolean).join(' - ')), m.body ? h('div', { class: 'sub-box pre' }, LMS.linkify(m.body)) : null,
      m.url ? h('a', { class: 'btn block', href: m.url, target: '_blank', rel: 'noopener', onclick: function (e) { LMS.openUrl(m.url, e); } }, LMS.icon('link', 18), 'Open file / link') : null),
      [{ label: 'Edit', icon: 'edit', hide: !m.canEdit, fn: function () { openMaterial(m); } }, { label: 'Delete', icon: 'trash', cls: 'danger', hide: !m.canEdit, fn: function () { del('materials', m.id, m.title); } }]);
  }

  /* ================= homework ================= */
  function openAssignment(a) {
    ADM.loadSubjects().then(function () {
      var vals = a ? JSON.parse(JSON.stringify(a)) : { cls: ADM.defCls(), maxMarks: 10 };
      vals.rubricText = (a && a.rubric ? a.rubric : []).map(function (r) { return r.c + ', ' + r.m; }).join('\n');
      ADM.formSheet({ title: a ? 'Edit homework' : 'New homework', values: vals, onSave: function (v) {
          if (a) v.id = a.id;
          v.rubric = (v.rubricText || '').split(/\r?\n/).map(function (l) { var i = l.lastIndexOf(','); return i > 0 ? { c: l.slice(0, i).trim(), m: Number(l.slice(i + 1)) } : null; }).filter(function (r) { return r && r.c && r.m > 0; });
          delete v.rubricText; return save('assignments')(v); },
        done: function () { LMS.toast('Saved', 'ok'); ADM.reload(); },
        fields: [{ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), max: 60 }, { k: 'title', label: 'Title', req: true, max: 120 },
          { k: 'body', label: 'Instructions', type: 'textarea', rows: 4 }, { k: 'due', label: 'Deadline', type: 'datetime', hint: 'Leave empty for no deadline' }, { k: 'maxMarks', label: 'Maximum marks', type: 'number', min: 1, req: true },
          { k: 'rubricText', label: 'Marking scheme (optional)', type: 'textarea', rows: 4, hint: 'One part per line:  Name, marks   e.g.  Content, 5  /  Grammar, 3.  Maximum marks then becomes the total.', placeholder: 'Content, 5\nGrammar, 3\nNeatness, 2' },
          { k: 'url', label: 'Attachment (optional)', type: 'upload', placeholder: 'https://...', maxMB: 12 }] });
    });
  }
  ADM.openAssignment = function () { openAssignment(); };
  function assignmentSheet(a) {
    ADM.actionSheet(a.title, h('div', null, h('div', { class: 'muted small mb' }, [clsLabel(a.cls), a.subject, a.due ? 'Due ' + LMS.fmtDT(a.due) : 'No deadline', 'Max ' + a.maxMarks].filter(Boolean).join(' - ')), a.body ? h('div', { class: 'sub-box pre' }, LMS.linkify(a.body)) : null,
      h('div', { class: 'tcount' }, h('div', { class: 'stat' }, h('div', { class: 'n' }, a.submitted), h('div', { class: 'l' }, 'Submitted')), h('div', { class: 'stat' }, h('div', { class: 'n' }, a.graded), h('div', { class: 'l' }, 'Graded')))),
      [{ label: 'View submissions and grade', icon: 'check', cls: 'primary', fn: function () { openSubmissions(a.id); } }, { label: 'Edit', icon: 'edit', hide: !a.canEdit, fn: function () { openAssignment(a); } }, { label: 'Delete', icon: 'trash', cls: 'danger', fn: function () { del('assignments', a.id, a.title); } }]);
  }

  function openSubmissions(assignmentId) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Submissions', body: body, wide: true }), mode = 'all', data;
    function load() {
      LMS.call('submissions.list', { assignmentId: assignmentId }).then(function (d) { data = d; draw(); }, function (e) { LMS.clear(body).appendChild(LMS.errorBox(e, load)); });
    }
    function draw() {
      LMS.clear(body);
      var a = data.assignment, st = data.students;
      var cnt = { all: st.length, sub: st.filter(function (s) { return s.sub; }).length, todo: st.filter(function (s) { return s.sub && s.sub.marks === null; }).length, miss: st.filter(function (s) { return !s.sub; }).length };
      body.appendChild(h('div', { class: 'muted small mb' }, a.title + ' - Class ' + a.cls + ' - Max ' + a.maxMarks));
      var seg = h('div', { class: 'seg' });
      [['all', 'All ' + cnt.all], ['todo', 'To grade ' + cnt.todo], ['miss', 'Missing ' + cnt.miss]].forEach(function (s) { seg.appendChild(h('button', { class: mode === s[0] ? 'on' : '', onclick: function () { mode = s[0]; draw(); } }, s[1])); });
      body.appendChild(seg);
      var rows = st.filter(function (s) { return mode === 'all' || (mode === 'todo' && s.sub && s.sub.marks === null) || (mode === 'miss' && !s.sub); });
      if (!rows.length) body.appendChild(LMS.empty(mode === 'miss' ? 'Everyone has submitted' : 'Nothing here', '', 'check'));
      rows.forEach(function (s) {
        var badge = !s.sub ? LMS.badge('Not submitted', 'bad') : s.sub.marks !== null ? LMS.badge(s.sub.marks + ' / ' + a.maxMarks, 'ok') : LMS.badge(s.sub.late ? 'Late - grade' : 'Grade', 'warn');
        body.appendChild(h('div', { class: 'item', onclick: function () { if (s.sub) gradeSheet(a, s, load); else LMS.toast('Not submitted yet'); } }, LMS.avatar(s.name), h('div', { class: 'body', style: 'margin-left:12px' }, h('div', { class: 't' }, s.name),
          h('div', { class: 's' }, [s.section ? 'Sec ' + s.section : '', s.roll ? 'Roll ' + s.roll : '', s.sub ? 'Submitted ' + LMS.ago(s.sub.submittedAt) : ''].filter(Boolean).join(' - '))), h('div', { class: 'end' }, badge)));
      });
    }
    load();
  }
  ADM.openSubmissions = function (id) { if (id) openSubmissions(id); };
  function gradeSheet(a, s, after) {
    var sub = s.sub, rb = a.rubric && a.rubric.length ? a.rubric : null, inputs = [], total = h('b', null, '0');
    var f = rb ? null : LMS.form([{ k: 'marks', label: 'Marks (out of ' + a.maxMarks + ')', type: 'number', min: 0, step: '0.5', req: true }, { k: 'feedback', label: 'Feedback for the student', type: 'textarea', rows: 3, max: 1000 }], { marks: sub.marks === null ? '' : sub.marks, feedback: sub.feedback || '' });
    var ff = rb ? LMS.form([{ k: 'feedback', label: 'Feedback for the student', type: 'textarea', rows: 3, max: 1000 }], { feedback: sub.feedback || '' }) : null;
    var rubBox = null;
    if (rb) {
      var recalc = function () { var t = 0; inputs.forEach(function (i) { t += Number(i.value) || 0; }); total.textContent = (Math.round(t * 100) / 100) + ' / ' + a.maxMarks; };
      rubBox = h('div', { class: 'card flat' }, h('div', { class: 'muted small bold' }, 'Marks by part'));
      rb.forEach(function (r, i) {
        var inp = h('input', { class: 'input', type: 'number', min: 0, max: r.m, step: '0.5', inputmode: 'decimal', style: 'width:90px;text-align:right', value: sub.scores && sub.scores[i] !== null && sub.scores[i] !== undefined ? sub.scores[i] : '', oninput: recalc });
        inputs.push(inp); rubBox.appendChild(h('div', { class: 'kv', style: 'align-items:center' }, h('span', null, r.c + '  (max ' + r.m + ')'), inp));
      });
      rubBox.appendChild(h('div', { class: 'kv' }, h('span', null, 'Total'), total)); recalc();
    }
    var body = h('div', null, h('div', { class: 'muted small' }, s.name + (s.roll ? ' - Roll ' + s.roll : '')), sub.late ? h('div', { class: 'notice mt-s' }, 'Submitted late') : null,
      sub.text ? h('div', { class: 'sub-box pre' }, LMS.linkify(sub.text)) : null,
      sub.url ? h('a', { class: 'btn block', href: sub.url, target: '_blank', rel: 'noopener', onclick: function (e) { LMS.openUrl(sub.url, e); } }, LMS.icon('file', 18), sub.fileName ? 'Open ' + sub.fileName : 'Open attached work') : null,
      h('div', { class: 'hr' }), rubBox, (f || ff).el);
    var ro = a.canGrade === false;
    var btn = h('button', { class: 'btn primary' }, 'Save marks'), m;
    btn.addEventListener('click', function () {
      var v = (f || ff).get(true); if (!v) return;
      var req = { id: sub.id, feedback: v.feedback };
      if (rb) {
        req.scores = inputs.map(function (i) { return i.value === '' ? null : Number(i.value); });
        if (req.scores.every(function (x) { return x === null; })) return LMS.toast('Enter marks for at least one part', 'bad');
      } else req.marks = v.marks;
      LMS.busy(btn, LMS.call('submissions.grade', req)).then(function () { LMS.toast('Saved', 'ok'); m.close(); after(); }, LMS.fail);
    });
    if (ro) { body = h('div', null, h('div', { class: 'muted small' }, s.name + (s.roll ? ' - Roll ' + s.roll : '')), sub.text ? h('div', { class: 'sub-box pre' }, LMS.linkify(sub.text)) : null, sub.url ? h('a', { class: 'btn block', href: sub.url, target: '_blank', rel: 'noopener', onclick: function (e) { LMS.openUrl(sub.url, e); } }, LMS.icon('file', 18), 'Open attached work') : null, h('div', { class: 'notice info mt' }, 'Only the teacher of this subject can give marks.' + (sub.marks !== null ? ' Marks given: ' + sub.marks + ' / ' + a.maxMarks : ''))); }
    m = LMS.sheet({ title: ro ? 'Student work' : 'Grade work', body: body, footer: ro ? [] : [btn] });
  }

  /* ================= notices ================= */
  function openNotice(n) {
    ADM.formSheet({ title: n ? 'Edit notice' : 'New notice', values: n || { cls: (ADM.isAdmin() || (S.user.role === 'hm' && ADM.sc().comps.length === 2)) ? 'ALL' : ADM.defCls() }, onSave: function (v) { if (n) v.id = n.id; return save('announcements')(v); }, done: function () { LMS.toast('Posted', 'ok'); ADM.reload(); },
      fields: [{ k: 'cls', label: 'Send to', type: 'select', options: ((ADM.isAdmin() || (S.user.role === 'hm' && ADM.sc().comps.length === 2)) ? [['ALL', 'All classes']] : []).concat(ADM.classes().map(function (c) { return [c, 'Class ' + c]; })), req: true }, { k: 'title', label: 'Title', req: true, max: 120 },
        { k: 'body', label: 'Message', type: 'textarea', rows: 5 }, { k: 'pinned', label: 'Pin to the top', type: 'checkbox' }] });
  }
  ADM.openNotice = function () { openNotice(); };
  function noticeSheet(n) {
    ADM.actionSheet(n.title, h('div', null, h('div', { class: 'muted small mb' }, clsLabel(n.cls) + ' - ' + LMS.fmtDT(n.createdAt)), n.body ? h('div', { class: 'sub-box pre' }, LMS.linkify(n.body)) : null),
      [{ label: 'Edit', icon: 'edit', hide: !n.canEdit, fn: function () { openNotice(n); } }, { label: 'Delete', icon: 'trash', cls: 'danger', hide: !n.canEdit, fn: function () { del('announcements', n.id, n.title); } }]);
  }

  /* ================= quizzes ================= */
  function quizSheet(q) {
    ADM.actionSheet(q.title, h('div', null, h('div', { class: 'muted small mb' }, [clsLabel(q.cls), q.subject, q.questionCount + ' questions', q.minutes ? q.minutes + ' min' : 'untimed', q.published ? 'Published' : 'Draft'].filter(Boolean).join(' - ')),
      h('div', { class: 'tcount' }, h('div', { class: 'stat' }, h('div', { class: 'n' }, q.attempts), h('div', { class: 'l' }, 'Attempts')))),
      [{ label: 'View results', icon: 'chart', cls: 'primary', fn: function () { quizResults(q.id); } }, { label: 'Edit questions and settings', icon: 'edit', hide: !q.canEdit, fn: function () { openQuiz(q); } },
        { label: q.published ? 'Unpublish (hide from students)' : 'Publish to students', icon: q.published ? 'x' : 'check', hide: !q.canEdit, fn: function () { LMS.call('quizzes.save', { item: { id: q.id, published: !q.published } }).then(function () { LMS.toast(q.published ? 'Hidden from students' : 'Published', 'ok'); ADM.reload(); }, LMS.fail); } },
        { label: 'Delete (and all results)', icon: 'trash', cls: 'danger', hide: !q.canEdit, fn: function () { del('quizzes', q.id, q.title); } }]);
  }

  function quizResults(quizId) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Quiz results', body: body, wide: true });
    LMS.call('quizzes.results', { quizId: quizId }).then(function (r) {
      LMS.clear(body);
      body.appendChild(h('div', { class: 'bold' }, r.quiz.title));
      body.appendChild(h('div', { class: 'tcount mt-s' }, h('div', { class: 'stat' }, h('div', { class: 'n' }, r.attempts.length), h('div', { class: 'l' }, 'Attempts')), h('div', { class: 'stat' }, h('div', { class: 'n' }, r.average === null ? '-' : r.average + '/' + r.total), h('div', { class: 'l' }, 'Average')),
        h('div', { class: 'stat' }, h('div', { class: 'n' }, Math.max(0, r.notAttempted)), h('div', { class: 'l' }, 'Not taken'))));
      if (!r.attempts.length) return body.appendChild(LMS.empty('No attempts yet', '', 'quiz'));
      var tbl = h('table', { class: 'tbl' }, h('tr', null, h('th', null, '#'), h('th', null, 'Student'), h('th', null, 'Score'), h('th', null, '')));
      r.attempts.forEach(function (a, i) { tbl.appendChild(h('tr', null, h('td', null, i + 1), h('td', null, a.name + (a.section ? ' (' + a.cls + a.section + ')' : '')), h('td', { class: 'bold nowrap' }, a.score + ' / ' + a.total), h('td', null, a.status === 'late' ? LMS.badge('Late', 'warn') : ''))); });
      body.appendChild(h('div', { class: 'tbl-wrap' }, tbl));
      body.appendChild(h('button', { class: 'btn block mt', onclick: function () {
        LMS.saveFile('quiz-results.csv', ADM.toCSV([['Rank', 'Name', 'Class', 'Section', 'Roll', 'Score', 'Total', 'Status']].concat(r.attempts.map(function (a, i) { return [i + 1, a.name, a.cls, a.section, a.roll, a.score, a.total, a.status]; }))), 'text/csv');
      } }, LMS.icon('share', 18), 'Export CSV'));
    }, function (e) { m.close(); LMS.fail(e); });
  }

  /* ---- quiz editor ---- */
  function blankQ(t) { return t === 'short' ? { t: 'short', q: '', a: '', m: 1, e: '', img: '' } : { t: 'mcq', q: '', o: ['', '', '', ''], a: null, m: 1, e: '', img: '' }; }

  function openQuiz(q) {
    ADM.loadSubjects().then(function () {
      var qs = q ? JSON.parse(JSON.stringify(q.questions || [])) : [blankQ('mcq')];
      qs.forEach(function (x) { if (x.t !== 'short') { x.o = x.o || []; while (x.o.length < 4) x.o.push(''); } });
      var meta = LMS.form([
        { k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(), req: true }, { k: 'subject', label: 'Subject', list: ADM.subjectNames(), max: 60 }, { k: 'title', label: 'Quiz title', req: true, max: 120 },
        { k: 'minutes', label: 'Time limit in minutes (0 = no limit)', type: 'number', min: 0 }, { k: 'maxAttempts', label: 'Attempts allowed per student', type: 'number', min: 1 },
        { k: 'openFrom', label: 'Opens at (optional)', type: 'datetime' }, { k: 'openTill', label: 'Closes at (optional)', type: 'datetime' },
        { k: 'shuffle', label: 'Shuffle questions and answer options for each student', type: 'checkbox' }, { k: 'showAnswers', label: 'Let students review correct answers after submitting', type: 'checkbox' }, { k: 'published', label: 'Published (visible to students)', type: 'checkbox' }],
        q || { cls: ADM.defCls(), minutes: 10, maxAttempts: 1, showAnswers: true, published: false });
      var qBox = h('div'), count = h('b');
      function draw() {
        LMS.clear(qBox); count.textContent = qs.length + ' question' + (qs.length === 1 ? '' : 's');
        qs.forEach(function (x, i) { qBox.appendChild(qCard(x, i)); });
      }
      function qCard(x, i) {
        var card = h('div', { class: 'qcard' });
        function move(d) { var j = i + d; if (j < 0 || j >= qs.length) return; var t = qs[i]; qs[i] = qs[j]; qs[j] = t; draw(); }
        card.appendChild(h('div', { class: 'qhead' }, h('b', null, 'Question ' + (i + 1)),
          h('button', { class: 'icon-btn', 'aria-label': 'Move up', onclick: function () { move(-1); } }, '\u25B2'), h('button', { class: 'icon-btn', 'aria-label': 'Move down', onclick: function () { move(1); } }, '\u25BC'),
          h('button', { class: 'icon-btn', 'aria-label': 'Delete question', onclick: function () { qs.splice(i, 1); draw(); } }, LMS.icon('trash', 20))));
        var seg = h('div', { class: 'seg' }); [['mcq', 'Multiple choice'], ['short', 'Short answer']].forEach(function (t) {
          seg.appendChild(h('button', { class: x.t === t[0] ? 'on' : '', onclick: function () { if (x.t === t[0]) return; var nq = blankQ(t[0]); nq.q = x.q; nq.m = x.m; nq.e = x.e; qs[i] = nq; draw(); } }, t[1]));
        });
        card.appendChild(seg);
        card.appendChild(h('div', { class: 'field' }, h('textarea', { class: 'input', rows: 2, placeholder: 'Type the question', value: x.q, oninput: function (e) { x.q = e.target.value; } })));
        card.appendChild(h('div', { class: 'field' }, h('input', { class: 'input', placeholder: 'Picture link (optional, https://...)', value: x.img || '', oninput: function (e) { x.img = e.target.value.trim(); } })));
        if (x.t === 'short') {
          card.appendChild(h('div', { class: 'field' }, h('label', null, 'Accepted answer(s)'), h('input', { class: 'input', placeholder: 'e.g. photosynthesis|Photosynthesis', value: x.a, oninput: function (e) { x.a = e.target.value; } }), h('small', { class: 'muted' }, 'Separate alternatives with |  (capital letters do not matter)')));
        } else {
          card.appendChild(h('div', { class: 'muted small', style: 'margin-bottom:6px' }, 'Options - tap the circle to mark the correct one'));
          x.o.forEach(function (text, oi) {
            card.appendChild(h('div', { class: 'qopt' }, h('input', { type: 'radio', name: 'c' + i + '_' + Math.random(), checked: x.a === oi, onchange: function () { x.a = oi; } }),
              h('input', { class: 'input', placeholder: 'Option ' + String.fromCharCode(65 + oi), value: text, oninput: function (e) { x.o[oi] = e.target.value; } })));
          });
          if (x.o.length < 6) card.appendChild(h('button', { class: 'link-btn', onclick: function () { x.o.push(''); draw(); } }, '+ Add option'));
        }
        card.appendChild(h('div', { class: 'qmini mt-s' }, h('div', { class: 'field' }, h('label', null, 'Marks'), h('input', { class: 'input', type: 'number', min: 0.5, step: 0.5, value: x.m, oninput: function (e) { x.m = Number(e.target.value) || 1; } })),
          h('div', { class: 'field', style: 'flex:3' }, h('label', null, 'Explanation (optional)'), h('input', { class: 'input', value: x.e || '', oninput: function (e) { x.e = e.target.value; } }))));
        return card;
      }
      function serialize() {
        if (!qs.length) throw LMS.mkErr('Add at least one question');
        return qs.map(function (x, i) {
          var n = 'Question ' + (i + 1);
          if (!x.q.trim()) throw LMS.mkErr(n + ' has no text');
          if (x.t === 'short') { if (!String(x.a).trim()) throw LMS.mkErr(n + ' needs an accepted answer'); return { t: 'short', q: x.q.trim(), a: String(x.a).trim(), m: x.m || 1, e: (x.e || '').trim(), img: (x.img || '').trim() }; }
          var map = [], opts = [];
          x.o.forEach(function (t, oi) { if (t.trim()) { map[oi] = opts.length; opts.push(t.trim()); } });
          if (opts.length < 2) throw LMS.mkErr(n + ' needs at least 2 options');
          if (x.a === null || map[x.a] === undefined) throw LMS.mkErr(n + ': choose the correct option');
          return { t: 'mcq', q: x.q.trim(), o: opts, a: map[x.a], m: x.m || 1, e: (x.e || '').trim(), img: (x.img || '').trim() };
        });
      }
      var addBar = h('div', { class: 'row wrap sp mt-s' },
        h('button', { class: 'btn sm', onclick: function () { qs.push(blankQ('mcq')); draw(); } }, LMS.icon('plus', 16), 'Add question'),
        h('button', { class: 'btn sm', onclick: function () { var cv = meta.get(false) || {}; ADM.pickFromBank(cv.cls || ADM.defCls(), cv.subject || '', function (list) { qs = qs.filter(function (x) { return x.q.trim(); }).concat(list.map(function (b) { var n = blankQ(b.t); n.q = b.q; n.a = b.a; n.m = b.m || 1; n.e = b.e || ''; n.img = b.img || ''; if (b.t === 'mcq') { n.o = b.o.slice(); while (n.o.length < 4) n.o.push(''); } return n; })); draw(); }); } }, LMS.icon('book', 16), 'Add from question bank'),
        h('button', { class: 'btn sm', onclick: function () { importSheet(function (list) { qs = qs.filter(function (x) { return x.q.trim(); }).concat(list); draw(); }); } }, LMS.icon('upload', 16), 'Import from text'));
      var body = h('div', null, meta.el, h('div', { class: 'section-title', style: 'margin-top:6px' }, h('h2', null, 'Questions'), count), addBar, h('div', { class: 'mt-s' }, qBox));
      var btn = h('button', { class: 'btn primary' }, 'Save quiz'), m;
      btn.addEventListener('click', function () {
        var v = meta.get(true); if (!v) return;
        var cleaned; try { cleaned = serialize(); } catch (e) { return LMS.fail(e); }
        v.questions = cleaned; if (q) v.id = q.id;
        LMS.busy(btn, LMS.call('quizzes.save', { item: v })).then(function () { LMS.toast('Quiz saved', 'ok'); m.close(); ADM.reload(); }, LMS.fail);
      });
      m = LMS.sheet({ title: q ? 'Edit quiz' : 'New quiz', body: body, footer: [btn], wide: true, modal: true });
      draw();
    });
  }
  ADM.openQuiz = function () { openQuiz(); };

  /* ---- import from questions.txt / answers.txt style text ---- */
  function parseQuestions(qText, aText) {
    var qs = [], cur = null, warnings = [];
    String(qText || '').split(/\r?\n/).forEach(function (line) {
      var t = line.trim(); if (!t) return;
      var mo = /^\(?([A-Fa-f])[.)]\s*(.*)$/.exec(t), mq = /^(?:Q(?:uestion)?\s*)?(\d+)\s*[.):-]\s*(.*)$/i.exec(t), ma = /^(?:answer|ans)\s*[:=-]\s*\(?([A-Fa-f])\)?/i.exec(t);
      if (ma && cur) { cur.ans = ma[1].toLowerCase().charCodeAt(0) - 97; return; }
      if (mo && cur && (cur.o.length || mo[1].toLowerCase() === 'a')) { cur.o.push(mo[2]); return; }
      if (mq) { cur = { n: +mq[1], q: mq[2], o: [], ans: null }; qs.push(cur); return; }
      if (cur) { if (cur.o.length) cur.o[cur.o.length - 1] += ' ' + t; else cur.q += '\n' + t; }
    });
    var key = {};
    String(aText || '').split(/\r?\n/).forEach(function (line) {
      var m = /^\s*(?:Q\s*)?(\d+)\s*(?:=>|->|[-:.)=])\s*\(?([A-Fa-f])\)?/i.exec(line);
      if (m) key[+m[1]] = m[2].toLowerCase().charCodeAt(0) - 97;
    });
    var out = [];
    qs.forEach(function (x, i) {
      var a = key[x.n] !== undefined ? key[x.n] : x.ans;
      if (x.o.length < 2) { warnings.push('Q' + x.n + ': fewer than 2 options - skipped'); return; }
      if (a === null || a === undefined || a >= x.o.length) { warnings.push('Q' + x.n + ': no valid answer found - skipped'); return; }
      out.push({ t: 'mcq', q: x.q.trim(), o: x.o.map(function (s) { return s.trim(); }), a: a, m: 1, e: '' });
    });
    return { list: out, warnings: warnings, total: qs.length };
  }
  function importSheet(cb) {
    var intro = h('div', { class: 'notice info' }, 'Paste your questions and answers.  Questions: "Q1. text" then options "a) ... b) ... c) ... d) ...".  Answers: one per line like "1 => c" (or put "Answer: c" under each question and leave the second box empty).');
    var f = LMS.form([{ k: 'q', label: 'Questions (questions.txt)', type: 'textarea', rows: 8, req: true, placeholder: 'Q1. What is 2 + 2?\na) 3\nb) 4\nc) 5\nd) 6' }, { k: 'a', label: 'Answers (answers.txt)', type: 'textarea', rows: 4, placeholder: '1 => b' }]);
    var info = h('div', { class: 'muted small' }), m;
    var btn = h('button', { class: 'btn primary' }, 'Add to quiz');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return;
      var r = parseQuestions(v.q, v.a);
      if (!r.list.length) { info.textContent = r.warnings.join('  ') || 'No questions found.'; return LMS.toast('No usable questions found', 'bad'); }
      var go = function () { cb(r.list); m.close(); LMS.toast(r.list.length + ' questions added', 'ok'); };
      if (r.warnings.length) LMS.confirm(r.list.length + ' of ' + r.total + ' questions can be imported.\n' + r.warnings.join('\n'), 'Import ' + r.list.length).then(function (ok) { if (ok) go(); }); else go();
    });
    m = LMS.sheet({ title: 'Import questions', body: h('div', null, intro, f.el, info), footer: [btn], wide: true });
  }
  ADM.parseQuestions = parseQuestions;
})();
