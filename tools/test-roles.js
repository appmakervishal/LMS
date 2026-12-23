/* v3: six staff roles - privileges and scopes */
const assert = require('assert');
const { create } = require('./gas-mock');
const m = create();
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message); } }
const ok = (r) => { assert.ok(r.ok, 'expected ok, got: ' + JSON.stringify(r).slice(0, 300)); return r.data; };
const bad = (r, code) => { assert.ok(!r.ok, 'expected failure but got ok: ' + JSON.stringify(r).slice(0, 200)); if (code) assert.strictEqual(r.code, code, r.error); };
const api = (a, tok, extra) => m.call(Object.assign({ action: a, token: tok }, extra || {}));

m.run('setup');
const pw0 = m.logs.join('\n').match(/password: (\S+)/)[1];
let A = ok(m.call({ action: 'login', username: 'admin', password: pw0 })).token;
A = ok(m.call({ action: 'changePassword', token: A, oldPassword: pw0, newPassword: 'Admin@12345' })).token;
const login = (u, p) => ok(m.call({ action: 'login', username: u, password: p })).token;
const mk = (user) => { const r = ok(api('users.save', A, { user: Object.assign({ password: 'pass12345' }, user) })); return r.user; };

console.log('\n== set-up ==');
let K = {};   // tokens
t('create one account of every role', () => {
  mk({ role: 'hm', name: 'Mr HM', username: 'hm1', scope: 'secondary', desig: 'HM' });
  mk({ role: 'hm', name: 'Mrs AHM', username: 'ahm1', scope: 'both', desig: 'AHM' });
  mk({ role: 'hm', name: 'Primary HM', username: 'hmp', scope: 'primary', desig: 'HM' });
  mk({ role: 'teacher1', name: 'T One', username: 'teach1', homeroom: '10-A', teaches: '10:Maths;9:Maths' });
  mk({ role: 'teacher2', name: 'T Two', username: 'teach2', homeroom: '', teaches: '10:Science' });
  mk({ role: 'teacher2', name: 'T Three', username: 'teach3', homeroom: '10-A', teaches: '' });
  mk({ role: 'developer', name: 'Dev', username: 'dev1' });
  mk({ role: 'tester', name: 'Tester', username: 'tst1' });
  [['hm1', 'hm1'], ['ahm1', 'ahm1'], ['hmp', 'hmp'], ['t1', 'teach1'], ['t2', 'teach2'], ['t3', 'teach3'], ['dev1', 'dev1'], ['tst1', 'tst1']].forEach(([k, u]) => { K[k] = login(u, 'pass12345'); });
});
let ST = {};
t('admin creates students in both compartments', () => {
  const r = ok(api('users.bulk', A, { rows: [
    { name: 'Tom', cls: '10', section: 'A', roll: '1', phone: '9111111111', guardian: 'Mr Tom' },
    { name: 'Tia', cls: '10', section: 'B', roll: '1', phone: '9222222222' },
    { name: 'Nine', cls: '9', section: 'A', roll: '1' },
    { name: 'Little', cls: '2', section: 'A', roll: '1' }] }));
  r.created.forEach(c => { ST[c.name] = c; });
  ['10', '9', '2'].forEach(c => ['Maths', 'Science'].forEach(n => ok(api('subjects.save', A, { item: { cls: c, name: n } }))));
});
t('login returns caps, label and scope', () => {
  const u = ok(m.call({ action: 'login', username: 'teach1', password: 'pass12345' })).user;
  assert.strictEqual(u.label, 'Teacher (Grade 1)'); assert.ok(u.caps.indexOf('content') >= 0 && u.caps.indexOf('users') < 0);
  assert.deepStrictEqual(u.sc.home, ['10-A']); assert.strictEqual(u.sc.teaches.length, 2);
  const h = ok(m.call({ action: 'login', username: 'hm1', password: 'pass12345' })).user; assert.deepStrictEqual(h.sc.comps, ['secondary']);
  assert.ok(h.creatable.indexOf('teacher1') >= 0 && h.creatable.indexOf('hm') < 0);
});

console.log('\n== creating accounts ==');
t('HM needs a compartment', () => { bad(api('users.save', A, { user: { role: 'hm', name: 'X', username: 'hmx', password: 'pass12345' } }), 'bad'); });
t('only admin can create HM / developer / tester / admin', () => {
  ['hm', 'developer', 'tester', 'admin'].forEach(r => bad(api('users.save', K.hm1, { user: { role: r, name: 'Z', username: 'z' + r, password: 'pass12345', scope: 'both' } }), 'forbidden'));
  ['teacher1', 'teacher2'].forEach(r => bad(api('users.save', K.t1, { user: { role: r, name: 'Z', username: 'zz' + r, password: 'pass12345' } }), 'forbidden'));
});
t('HM creates teachers and students of own compartment only', () => {
  ok(api('users.save', K.hm1, { user: { role: 'teacher2', name: 'New Teacher', username: 'newt', password: 'pass12345', homeroom: '8-A', teaches: '8:Maths' } }));
  bad(api('users.save', K.hm1, { user: { role: 'teacher2', name: 'Prim', username: 'primt', password: 'pass12345', teaches: '2:Maths' } }), 'forbidden');
  bad(api('users.save', K.hm1, { user: { role: 'teacher1', name: 'Star', username: 'startt', password: 'pass12345', teaches: '*' } }), 'forbidden');
  ok(api('users.save', K.hm1, { user: { role: 'student', name: 'Eight', cls: '8', section: 'A', roll: '5' } }));
  bad(api('users.save', K.hm1, { user: { role: 'student', name: 'Two', cls: '2', section: 'A', roll: '5' } }), 'forbidden');
  const r = ok(api('users.bulk', K.hm1, { rows: [{ name: 'B8', cls: '8', section: 'A', roll: '6' }, { name: 'B2', cls: '2', section: 'A', roll: '6' }] }));
  assert.strictEqual(r.created.length, 1); assert.strictEqual(r.skipped.length, 1);
  ok(api('users.save', K.ahm1, { user: { role: 'student', name: 'Two', cls: '2', section: 'A', roll: '5' } }));
});
t('role strings are validated', () => { bad(api('users.save', A, { user: { role: 'teacher', name: 'Old', username: 'oldrole', password: 'pass12345' } }), 'bad'); });
t('a bad assignment is rejected', () => { bad(api('users.save', A, { user: { role: 'teacher1', name: 'Bad', username: 'badas', password: 'pass12345', teaches: 'Maths' } }), 'bad'); });

console.log('\n== managing accounts ==');
t('HM cannot edit HM / admin / dev / tester, or the other compartment', () => {
  const l = ok(api('users.list', A, { role: 'staff' }));
  const id = (u) => l.find(x => x.username === u).id;
  ['hm1', 'ahm1', 'dev1', 'tst1', 'admin'].forEach(u => { bad(api('users.save', K.hm1, { user: { id: id(u), name: 'Hacked' } }), 'forbidden'); bad(api('users.reset', K.hm1, { id: id(u) }), 'forbidden'); if (u !== 'hm1') bad(api('users.delete', K.hm1, { id: id(u) }), 'forbidden'); });
  const primKid = ok(api('users.list', A, { q: 'Little' }))[0];
  bad(api('users.reset', K.hm1, { id: primKid.id }), 'forbidden'); bad(api('users.save', K.hm1, { user: { id: primKid.id, name: 'x' } }), 'forbidden');
  ok(api('users.reset', K.ahm1, { id: primKid.id }));
});
t('HM can switch a teacher between Grade 1 and 2 and edit assignments', () => {
  const l = ok(api('users.list', K.hm1, { role: 'staff' })); const nt = l.find(x => x.username === 'newt');
  const r = ok(api('users.save', K.hm1, { user: { id: nt.id, role: 'teacher1', teaches: '8:Maths;8:Science' } }));
  assert.strictEqual(r.user.role, 'teacher1'); assert.strictEqual(r.user.teaches, '8:Maths;8:Science');
  bad(api('users.save', K.hm1, { user: { id: nt.id, role: 'hm' } }), 'forbidden');
  bad(api('users.save', K.hm1, { user: { id: nt.id, teaches: '2:Maths' } }), 'forbidden');
});
t('HM sees teachers but not other staff; teacher sees students only', () => {
  const l = ok(api('users.list', K.hm1, { role: 'staff' })); assert.ok(l.length >= 4 && l.every(x => x.role === 'teacher1' || x.role === 'teacher2'));
  const t1 = ok(api('users.list', K.t1, { role: 'staff' })); assert.ok(t1.every(x => x.role === 'student'));
  const adm = ok(api('users.list', A, { role: 'staff' })); assert.ok(adm.some(x => x.role === 'admin') && adm.some(x => x.role === 'tester'));
});
t('HM list is limited to own compartment students', () => {
  const l = ok(api('users.list', K.hm1, { role: 'student' })); assert.ok(l.length >= 3 && l.every(x => x.comp === 'secondary'));
  const a = ok(api('users.list', K.ahm1, { role: 'student' })); assert.ok(a.some(x => x.comp === 'primary') && a.some(x => x.comp === 'secondary'));
  const p = ok(api('users.list', K.hmp, { role: 'student' })); assert.ok(p.every(x => x.comp === 'primary'));
});
t('nobody can change their own role; last admin is protected', () => {
  const me = ok(api('me', A)).user;
  bad(api('users.save', A, { user: { id: me.id, role: 'tester' } }), 'bad');
  bad(api('users.delete', A, { id: me.id }), 'bad');
  bad(api('users.save', A, { user: { id: me.id, active: false } }), 'bad');
});
t('student cannot become staff', () => { bad(api('users.save', A, { user: { id: ST.Tom ? ok(api('users.list', A, { q: 'Tom' }))[0].id : '', role: 'teacher1' } }), 'bad'); });
t('teachers cannot create, delete or reset outside their class', () => {
  const tom = ok(api('users.list', K.t1, { q: 'Tom' }))[0], tia = ok(api('users.list', K.t1, { q: 'Tia' }));
  ok(api('users.reset', K.t1, { id: tom.id }));                      // Tom is in 10-A: t1 is the class teacher
  bad(api('users.delete', K.t1, { id: tom.id }), 'forbidden');
  bad(api('users.save', K.t1, { user: { id: tom.id, name: 'x' } }), 'forbidden');
  const tiaRow = ok(api('users.list', A, { q: 'Tia' }))[0];
  bad(api('users.reset', K.t1, { id: tiaRow.id }), 'forbidden');     // Tia is in 10-B
  bad(api('users.reset', K.t3, { id: tom.id }), 'forbidden');        // Grade 2 cannot reset passwords
});

console.log('\n== content: own classes and subjects only ==');
let mat, asg, qz;
t('teacher 1 creates content in own subject, not in others', () => {
  mat = ok(api('materials.save', K.t1, { item: { cls: '10', subject: 'Maths', title: 'Notes', kind: 'note', body: 'x' } }));
  asg = ok(api('assignments.save', K.t1, { item: { cls: '10', subject: 'Maths', title: 'HW1', maxMarks: 10 } }));
  qz = ok(api('quizzes.save', K.t1, { item: { cls: '10', subject: 'Maths', title: 'Q1', published: true, questions: [{ t: 'mcq', q: '1+1', o: ['1', '2'], a: 1 }] } }));
  bad(api('materials.save', K.t1, { item: { cls: '10', subject: 'Science', title: 'No', kind: 'note', body: 'x' } }), 'forbidden');   // not his subject
  bad(api('materials.save', K.t1, { item: { cls: '8', subject: 'Maths', title: 'No', kind: 'note', body: 'x' } }), 'forbidden');        // not his class
  ok(api('materials.save', K.t1, { item: { cls: '9', subject: 'Maths', title: 'Nine', kind: 'note', body: 'x' } }));
});
t('teacher cannot move his item into someone else\'s subject, nor edit theirs', () => {
  bad(api('materials.save', K.t1, { item: { id: mat.id, subject: 'Science' } }), 'forbidden');
  const sci = ok(api('materials.save', A, { item: { cls: '10', subject: 'Science', title: 'Sci', kind: 'note', body: 'x' } }));
  bad(api('materials.save', K.t1, { item: { id: sci.id, title: 'Hijack' } }), 'forbidden');
  bad(api('materials.del', K.t1, { id: sci.id }), 'forbidden');
});
t('teacher 2 can read but not create, edit or delete content', () => {
  const l = ok(api('materials.list', K.t2, { cls: '10' })); assert.ok(l.length >= 1 && l.every(x => x.canEdit === false));
  bad(api('materials.save', K.t2, { item: { cls: '10', subject: 'Science', title: 'No', kind: 'note', body: 'x' } }), 'forbidden');
  bad(api('materials.del', K.t2, { id: mat.id }), 'forbidden');
  bad(api('quizzes.save', K.t2, { item: { cls: '10', subject: 'Science', title: 'No', questions: [] } }), 'forbidden');
  bad(api('announcements.save', K.t2, { item: { cls: '10', title: 'No' } }), 'forbidden');
  bad(api('qbank.save', K.t2, { item: { cls: '10', subject: 'Science', q: 'x', t: 'short', a: 'y' } }), 'forbidden');
  bad(api('upload', K.t2, { name: 'a.pdf', mime: 'application/pdf', data: 'QQ==' }), 'forbidden');
});
t('lists only show own classes; canEdit follows the subject', () => {
  const l = ok(api('materials.list', K.t1, {})); assert.ok(l.every(x => x.cls === '10' || x.cls === '9' || x.cls === 'ALL'));
  assert.strictEqual(l.find(x => x.id === mat.id).canEdit, true);
  const t2 = ok(api('materials.list', K.t2, {})); assert.ok(t2.every(x => x.cls === '10' || x.cls === 'ALL'));
});
t('notices: teacher for own class, school-wide only HM covering both / admin', () => {
  ok(api('announcements.save', K.t1, { item: { cls: '10', title: 'Class 10 notice' } }));
  bad(api('announcements.save', K.t1, { item: { cls: '7', title: 'Other class' } }), 'forbidden');
  bad(api('announcements.save', K.t1, { item: { cls: 'ALL', title: 'School' } }), 'forbidden');
  bad(api('announcements.save', K.hm1, { item: { cls: 'ALL', title: 'School' } }), 'forbidden');
  ok(api('announcements.save', K.ahm1, { item: { cls: 'ALL', title: 'School' } }));
  ok(api('announcements.save', K.hm1, { item: { cls: '7', title: 'Class 7' } }));
  bad(api('announcements.save', K.hm1, { item: { cls: '3', title: 'Primary' } }), 'forbidden');
});
t('HM manages timetable and subjects in own compartment only', () => {
  ok(api('timetable.save', K.hm1, { item: { cls: '10', section: 'A', day: 'Mon', period: 1, subject: 'Maths' } }));
  bad(api('timetable.save', K.hm1, { item: { cls: '2', section: 'A', day: 'Mon', period: 1, subject: 'Maths' } }), 'forbidden');
  bad(api('timetable.save', K.t1, { item: { cls: '10', section: 'A', day: 'Mon', period: 2, subject: 'Maths' } }), 'forbidden');
  ok(api('subjects.save', K.hm1, { item: { cls: '8', name: 'Maths' } }));
  bad(api('subjects.save', K.hm1, { item: { cls: '2', name: 'Art' } }), 'forbidden');
});
t('HM controls all content of the compartment, nothing outside', () => {
  ok(api('materials.save', K.hm1, { item: { cls: '10', subject: 'Science', title: 'HM note', kind: 'note', body: 'x' } }));
  bad(api('materials.save', K.hm1, { item: { cls: '2', subject: 'Maths', title: 'No', kind: 'note', body: 'x' } }), 'forbidden');
  ok(api('materials.del', K.hm1, { id: mat.id }));
  mat = null;
});
t('question bank follows subject scope', () => {
  ok(api('qbank.save', K.t1, { item: { cls: '10', subject: 'Maths', t: 'short', q: 'x?', a: 'y' } }));
  bad(api('qbank.save', K.t1, { item: { cls: '10', subject: 'Science', t: 'short', q: 'x?', a: 'y' } }), 'forbidden');
  ok(api('qbank.save', A, { item: { cls: '10', subject: 'Science', t: 'short', q: 'sci?', a: 'y' } }));
  const l = ok(api('qbank.list', K.t1, {})); assert.ok(l.items.every(x => x.cls === '10' || x.cls === '9'));
  assert.strictEqual(ok(api('qbank.list', K.hmp, {})).items.length, 0);          // primary HM sees nothing of class 10
  const sc = ok(api('qbank.list', K.t1, { subject: 'Science' })); assert.strictEqual(sc.items.length, 1);
  const id = ok(api('qbank.list', A, { subject: 'Science' })).items[0].id;
  bad(api('qbank.del', K.t1, { id }), 'forbidden');
});

console.log('\n== grading, marks, attendance, student questions ==');
let sub;
t('student submits; subject teachers (grade 1 and 2) can grade only own subject', () => {
  ok(api('users.reset', A, { id: ok(api('users.list', A, { q: 'Tom' }))[0].id, password: 'tompass1' })); ST.Tom.password = 'tompass1';
  const tom = login(ST.Tom.username, ST.Tom.password); const st = ok(m.call({ action: 'changePassword', token: tom, oldPassword: ST.Tom.password, newPassword: 'student123' })).token; ST.Tom.tok = st;
  ok(api('s.submit', st, { assignmentId: asg.id, text: 'done' }));
  const l = ok(api('submissions.list', K.t1, { assignmentId: asg.id })); assert.strictEqual(l.assignment.canGrade, true);
  sub = l.students.find(s => s.sub).sub;
  bad(api('submissions.grade', K.t2, { id: sub.id, marks: 5 }), 'forbidden');            // t2 teaches Science only
  ok(api('submissions.grade', K.t1, { id: sub.id, marks: 7 }));
  const sciA = ok(api('assignments.save', A, { item: { cls: '10', subject: 'Science', title: 'SciHW', maxMarks: 10 } }));
  ok(api('s.submit', st, { assignmentId: sciA.id, text: 'sci' }));
  const s2 = ok(api('submissions.list', K.t2, { assignmentId: sciA.id })).students.find(s => s.sub).sub;
  ok(api('submissions.grade', K.t2, { id: s2.id, marks: 8 }));                           // grade 2 may grade own subject
  bad(api('submissions.grade', K.t1, { id: s2.id, marks: 1 }), 'forbidden');
  bad(api('submissions.list', K.t1, { assignmentId: ok(api('assignments.save', A, { item: { cls: '7', subject: 'Maths', title: 'x' } })).id }), 'forbidden');
});
t('marks: own subject only; class teacher can view the sheet but not edit other subjects', () => {
  const recs = (sh) => sh.students.map(s => ({ studentId: s.id, marks: 20 }));
  const sh = ok(api('marks.sheet', K.t1, { cls: '10', exam: 'UT1', subject: 'Maths' })); assert.strictEqual(sh.canEdit, true);
  ok(api('marks.save', K.t1, { cls: '10', exam: 'UT1', subject: 'Maths', max: 25, records: recs(sh) }));
  bad(api('marks.save', K.t1, { cls: '10', exam: 'UT1', subject: 'Science', max: 25, records: recs(sh) }), 'forbidden');
  bad(api('marks.sheet', K.t2, { cls: '10', exam: 'UT1', subject: 'Maths' }), 'forbidden');
  ok(api('marks.save', K.t2, { cls: '10', exam: 'UT1', subject: 'Science', max: 25, records: recs(sh) }));
  const view = ok(api('marks.sheet', K.t1, { cls: '10', exam: 'UT1', subject: 'Science' })); assert.strictEqual(view.canEdit, false);      // class teacher of 10-A may look
  bad(api('marks.save', K.tst1, { cls: '10', exam: 'UT1', subject: 'Maths', max: 25, records: [] }), 'forbidden');
  bad(api('marks.save', K.hm1, { cls: '2', exam: 'UT1', subject: 'Maths', max: 25, records: [] }), 'forbidden');
});
t('attendance: class teacher only', () => {
  const g = ok(api('attendance.get', K.t1, { cls: '10', section: 'A', date: '2026-12-01' })); assert.strictEqual(g.students.length, 1);
  ok(api('attendance.save', K.t1, { date: '2026-12-01', records: g.students.map(s => ({ studentId: s.id, status: 'P' })) }));
  ok(api('attendance.save', K.t3, { date: '2026-12-02', records: g.students.map(s => ({ studentId: s.id, status: 'A' })) }));     // grade 2 class teacher may mark
  bad(api('attendance.get', K.t1, { cls: '10', section: 'B' }), 'forbidden');                     // 10-B belongs to someone else
  bad(api('attendance.get', K.t2, { cls: '10', section: 'A' }), 'forbidden');                     // subject teacher only
  const tia = ok(api('users.list', A, { q: 'Tia' }))[0];
  bad(api('attendance.save', K.t1, { date: '2026-12-03', records: [{ studentId: tia.id, status: 'P' }] }), 'forbidden');
  bad(api('attendance.save', K.tst1, { date: '2026-12-03', records: [] }), 'forbidden');
  bad(api('attendance.save', K.dev1, { date: '2026-12-03', records: [] }), 'forbidden');
  const all = ok(api('attendance.get', K.hm1, { cls: '10', section: 'B' })); assert.strictEqual(all.students.length, 1);
  ok(api('attendance.get', K.tst1, { cls: '10', section: 'B' }));                                 // testers may look
});
t('student questions go to the right teacher', () => {
  const stok = ST.Tom.tok;
  ok(api('s.doubtAsk', stok, { subject: 'Maths', title: 'Help in maths' })); ok(api('s.doubtAsk', stok, { subject: 'Science', title: 'Help in science' }));
  const d1 = ok(api('doubts.list', K.t1, {})); assert.ok(d1.every(d => d.subject === 'Maths' || d.cls === '10'));
  const d2 = ok(api('doubts.list', K.t2, {})); assert.deepStrictEqual(d2.map(d => d.subject), ['Science']);
  const sci = d2[0], mth = d1.find(d => d.subject === 'Maths');
  bad(api('doubts.answer', K.t2, { id: mth.id, answer: 'hi' }), 'forbidden');
  ok(api('doubts.answer', K.t2, { id: sci.id, answer: 'answer' }));
  bad(api('doubts.answer', K.tst1, { id: mth.id, answer: 'hi' }), 'forbidden');
  assert.strictEqual(ok(api('doubts.list', K.hmp, {})).length, 0);                                // primary HM sees nothing of class 10
});

console.log('\n== reports, insights, exports ==');
t('reports: class teacher only for own class; HM for compartment', () => {
  const tom = ok(api('users.list', A, { q: 'Tom' }))[0], tia = ok(api('users.list', A, { q: 'Tia' }))[0];
  ok(api('report.student', K.t1, { id: tom.id })); bad(api('report.student', K.t1, { id: tia.id }), 'forbidden');
  bad(api('report.student', K.t2, { id: tom.id }), 'forbidden');
  ok(api('report.student', K.t3, { id: tom.id })); ok(api('report.student', K.hm1, { id: tia.id })); bad(api('report.student', K.hmp, { id: tia.id }), 'forbidden');
  ok(api('report.student', K.tst1, { id: tia.id })); ok(api('report.student', K.dev1, { id: tia.id }));
});
t('class report / insights are scoped', () => {
  const t1 = ok(api('report.class', K.t1, {})); assert.deepStrictEqual(t1.rows.map(r => r.name), ['Tom']);
  const hm = ok(api('report.class', K.hm1, {})); assert.ok(hm.rows.every(r => r.cls !== '2'));
  const an = ok(api('analytics.overview', K.t1, {})); assert.strictEqual(an.students, 1);
  const a2 = ok(api('analytics.overview', K.hmp, {})); assert.ok(a2.students >= 1);
  bad(api('analytics.overview', K.t2, {}), 'forbidden');
});
t('CSV export: teacher 1 and HM only, scoped; tester/developer/grade 2 denied', () => {
  const c = ok(api('export.csv', K.t1, { kind: 'students' })); assert.ok(c.csv.indexOf('Tom') >= 0 && c.csv.indexOf('Tia') < 0);
  assert.ok(ok(api('export.csv', K.hm1, { kind: 'students' })).csv.indexOf('Tia') >= 0);
  ['t2', 'tst1', 'dev1'].forEach(u => bad(api('export.csv', K[u], { kind: 'students' }), 'forbidden'));
  bad(api('export.csv', K.t1, { kind: 'assignment', assignmentId: ok(api('assignments.list', A, { cls: '7' }))[0].id }), 'forbidden');
});
t('dashboard numbers are scoped', () => {
  const s1 = ok(api('stats', K.t1, {})); assert.ok(s1.students >= 1 && s1.students <= 3); assert.strictEqual(s1.teachers, 0);
  const sh = ok(api('stats', K.hmp, {})); assert.ok(sh.students >= 1 && sh.byComp.secondary === 0);
  const sa = ok(api('stats', A, {})); assert.ok(sa.staff && sa.staff.teacher1 >= 1 && sa.staff.hm === 3);
});

console.log('\n== tester: read-only, no contact details ==');
t('tester can read everywhere but cannot write anything', () => {
  ok(api('stats', K.tst1)); ok(api('users.list', K.tst1, { role: 'student' })); ok(api('materials.list', K.tst1, {})); ok(api('analytics.overview', K.tst1, {}));
  const writes = [['users.save', { user: { role: 'student', name: 'x', cls: '9', roll: '9' } }], ['users.reset', { id: 'x' }], ['materials.save', { item: { cls: '10', title: 'x', kind: 'note', body: 'x' } }],
    ['marks.save', {}], ['settings.save', { settings: {} }], ['raw.update', { table: 'Subjects', id: 'x', fields: {} }], ['cache.flush', {}], ['upload', { name: 'a.pdf', mime: 'application/pdf', data: 'QQ==' }], ['qbank.del', { id: 'x' }]];
  writes.forEach(([a, e]) => bad(api(a, K.tst1, e), 'forbidden'));
});
t('tester sees no phone numbers or guardian names', () => {
  const l = ok(api('users.list', K.tst1, { q: 'Tom' }))[0]; assert.strictEqual(l.phone, ''); assert.strictEqual(l.guardian, '');
  const a = ok(api('users.list', A, { q: 'Tom' }))[0]; assert.strictEqual(a.phone, '9111111111');
  const hm = ok(api('users.list', K.hm1, { q: 'Tom' }))[0]; assert.strictEqual(hm.phone, '9111111111');
  const cr = ok(api('report.class', K.tst1, { cls: '10' })); assert.ok(cr.rows.every(r => r.phone === '' && r.guardian === ''));
});
t('tester files a bug report and tracks it; others can only add', () => {
  ok(api('issues.add', K.tst1, { title: 'Quiz timer shows wrong time', body: 'steps...', area: 'Quiz', severity: 'high' }));
  ok(api('issues.add', K.t2, { title: 'Typo on marks screen' }));
  assert.strictEqual(ok(api('issues.list', K.tst1, {})).length, 2); assert.strictEqual(ok(api('issues.list', K.dev1, {})).length, 2);
  bad(api('issues.list', K.t2, {}), 'forbidden'); bad(api('issues.list', K.hm1, {}), 'forbidden');
  bad(api('issues.update', K.tst1, { id: ok(api('issues.list', K.dev1, {}))[0].id, status: 'fixed' }), 'forbidden');
  bad(api('issues.add', ST.Tom.tok, { title: 'student' }), 'forbidden');
});

console.log('\n== developer: raw tools, settings, log ==');
t('developer has settings, log, health, cache and raw tables', () => {
  assert.ok(ok(api('raw.tables', K.dev1)).length >= 15); ok(api('health', K.dev1)); ok(api('cache.flush', K.dev1)); ok(api('log.list', K.dev1)); ok(api('settings.get', K.dev1));
  ok(api('settings.save', K.dev1, { settings: { loginHelp: 'Ask your class teacher.' } }));
  ['t1', 'hm1', 'tst1'].forEach(u => { bad(api('raw.tables', K[u]), 'forbidden'); bad(api('settings.get', K[u]), 'forbidden'); bad(api('log.list', K[u]), 'forbidden'); });
});
t('raw rows hide password hashes; sign-in fields are protected', () => {
  const r = ok(api('raw.rows', K.dev1, { table: 'Users', limit: 100 })); assert.ok(r.items.length > 5 && r.items.every(x => x.pass === undefined && x.salt === undefined));
  const stu = r.items.find(x => x.name === 'Little');
  ['role', 'username', 'pass', 'salt'].forEach(f => bad(api('raw.update', K.dev1, { table: 'Users', id: stu.id, fields: { [f]: 'x' } }), 'forbidden'));
  ok(api('raw.update', K.dev1, { table: 'Users', id: stu.id, fields: { roll: '77' } }));
  const adm = r.items.find(x => x.role === 'admin'); bad(api('raw.update', K.dev1, { table: 'Users', id: adm.id, fields: { name: 'X' } }), 'forbidden');
  const dv = r.items.find(x => x.role === 'developer'); bad(api('raw.update', K.dev1, { table: 'Users', id: dv.id, fields: { name: 'X' } }), 'forbidden');
  bad(api('raw.delete', K.dev1, { table: 'Users', id: stu.id, confirm: true }), 'forbidden'); bad(api('raw.insert', K.dev1, { table: 'Users', fields: {} }), 'forbidden');
});
t('raw edit / insert / delete on content tables are logged', () => {
  const row = ok(api('raw.insert', K.dev1, { table: 'Subjects', fields: { cls: '10', name: 'Raw Subject' } }));
  ok(api('raw.update', K.dev1, { table: 'Subjects', id: row.id, fields: { name: 'Raw Subject 2' } }));
  bad(api('raw.delete', K.dev1, { table: 'Subjects', id: row.id }), 'bad');                      // needs confirm
  ok(api('raw.delete', K.dev1, { table: 'Subjects', id: row.id, confirm: true }));
  const lg = ok(api('log.list', A)).map(x => x.action); ['raw.insert', 'raw.update', 'raw.delete'].forEach(a => assert.ok(lg.indexOf(a) >= 0, a));
  bad(api('raw.update', K.dev1, { table: 'Log', id: 'x', fields: {} }), 'forbidden'); bad(api('raw.update', K.dev1, { table: 'Nope', id: 'x', fields: {} }), 'bad');
});
t('developer cannot use normal write screens', () => {
  bad(api('users.save', K.dev1, { user: { role: 'student', name: 'x', cls: '9', roll: '9' } }), 'forbidden');
  bad(api('materials.save', K.dev1, { item: { cls: '10', subject: 'Maths', title: 'x', kind: 'note', body: 'x' } }), 'forbidden');
  bad(api('attendance.save', K.dev1, { date: '2026-12-01', records: [] }), 'forbidden');
});

console.log('\n== roles guide, migration, live role changes ==');
t('roles.info lists six staff roles', () => { const r = ok(api('roles.info', K.t2)); assert.strictEqual(r.length, 6); assert.ok(r.every(x => x.can.length && x.label)); });
t('demoting a teacher takes effect on the next request (no re-login)', () => {
  const t1 = ok(api('users.list', A, { role: 'staff' })).find(x => x.username === 'teach1');
  ok(api('materials.save', K.t1, { item: { cls: '10', subject: 'Maths', title: 'Before', kind: 'note', body: 'x' } }));
  ok(api('users.save', A, { user: { id: t1.id, role: 'teacher2' } }));
  bad(api('materials.save', K.t1, { item: { cls: '10', subject: 'Maths', title: 'After', kind: 'note', body: 'x' } }), 'forbidden');
  ok(api('submissions.list', K.t1, { assignmentId: asg.id }));
  ok(api('users.save', A, { user: { id: t1.id, active: false } })); bad(api('stats', K.t1), 'auth');
});
t('students cannot use any staff action', () => { ['stats', 'users.list', 'raw.tables', 'issues.add', 'roles.info'].forEach(a => bad(api(a, ST.Tom.tok), 'forbidden')); });
t('setup() upgrades old "teacher" accounts to Grade 1 with full access', () => {
  const vm = require('vm');
  vm.runInContext("_cache = {}; _ss = null; insert('Users', { id: 'old1', role: 'teacher', username: 'oldt', name: 'Old Teacher', cls: '', section: '', roll: '', phone: '', pass: 'x', salt: 'y', active: true, mustChange: false, createdAt: 'x', lastLogin: '', guardian: '' })", m.ctx);
  m.run('setup');
  const u = ok(api('users.list', A, { role: 'staff' })).find(x => x.username === 'oldt');
  assert.strictEqual(u.role, 'teacher1'); assert.strictEqual(u.homeroom, '*'); assert.strictEqual(u.teaches, '*');
  assert.ok(m.logs.join('\n').indexOf('upgraded to Teacher (Grade 1)') >= 0);
});
t('a brand-new teacher with no assignment sees nothing and can change nothing', () => {
  ok(api('users.save', A, { user: { role: 'teacher1', name: 'Blank', username: 'blank', password: 'pass12345' } }));
  const k = login('blank', 'pass12345');
  assert.strictEqual(ok(api('stats', k)).students, 0); assert.strictEqual(ok(api('materials.list', k, {})).length === 0 || ok(api('materials.list', k, {})).every(x => x.cls === 'ALL'), true);
  bad(api('materials.save', k, { item: { cls: '10', subject: 'Maths', title: 'x', kind: 'note', body: 'x' } }), 'forbidden');
  bad(api('attendance.get', k, { cls: '10', section: 'A' }), 'forbidden');
  assert.strictEqual(ok(api('users.list', k, {})).length, 0);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
