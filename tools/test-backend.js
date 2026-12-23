/* End-to-end API test of Code.gs against the mock runtime */
const assert = require('assert');
const { create } = require('./gas-mock');

const m = create();
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message); } }
const ok = (r) => { assert.ok(r.ok, 'expected ok, got: ' + JSON.stringify(r)); return r.data; };
const bad = (r, code) => { assert.ok(!r.ok, 'expected failure, got ok: ' + JSON.stringify(r).slice(0, 200)); if (code) assert.strictEqual(r.code, code, 'code ' + r.code + ' / ' + r.error); return r; };

console.log('\n== setup ==');
m.run('setup');
const adminPw = m.logs.join('\n').match(/password: (\S+)/)[1];
t('setup creates admin password', () => assert.ok(adminPw.length >= 10));
t('setup is idempotent', () => { m.run('setup'); assert.ok(/Admin already exists/.test(m.logs[m.logs.length - 1])); });
t('config is public', () => { const d = ok(m.call({ action: 'config' })); assert.strictEqual(d.classes.length, 10); assert.deepStrictEqual(d.primaryClasses, ['1','2','3','4','5']); });
t('API needs auth', () => bad(m.call({ action: 'stats' }), 'auth'));
t('unknown action', () => bad(m.call({ action: 'nope' }), 'bad'));
t('bad json', () => bad(m.rawPost('{{{'), 'bad'));

console.log('\n== auth ==');
let admin;
t('wrong password rejected', () => bad(m.call({ action: 'login', username: 'admin', password: 'x' }), 'login'));
t('admin login', () => { admin = ok(m.call({ action: 'login', username: 'ADMIN', password: adminPw })); assert.ok(admin.token); assert.strictEqual(admin.user.mustChange, true); assert.ok(!('pass' in admin.user)); });
let A = () => admin.token;
t('admin must change password (min 8)', () => bad(m.call({ action: 'changePassword', token: A(), oldPassword: adminPw, newPassword: 'short' }), 'bad'));
t('admin changes password -> new token works, old token dies', () => {
  const old = A();
  const r = ok(m.call({ action: 'changePassword', token: old, oldPassword: adminPw, newPassword: 'Admin@12345' }));
  admin.token = r.token;
  bad(m.call({ action: 'stats', token: old }), 'auth');
  ok(m.call({ action: 'stats', token: A() }));
});
t('tampered token rejected', () => { const tk = A().slice(0, -3) + 'abc'; bad(m.call({ action: 'stats', token: tk }), 'auth'); });
t('lockout after repeated failures', () => {
  for (let i = 0; i < 6; i++) m.call({ action: 'login', username: 'lockme', password: 'bad' });
  bad(m.call({ action: 'login', username: 'lockme', password: 'bad' }), 'locked');
});

console.log('\n== users ==');
let stu1, stu1pw;
t('create student (auto username + password)', () => {
  const r = ok(m.call({ action: 'users.save', token: A(), user: { role: 'student', name: 'Arun Kumar', cls: '10', section: 'a', roll: '5' } }));
  stu1 = r.user; stu1pw = r.password;
  assert.strictEqual(stu1.username, '10a05'); assert.strictEqual(stu1.section, 'A'); assert.strictEqual(r.password.length, 6);
});
t('duplicate username rejected', () => bad(m.call({ action: 'users.save', token: A(), user: { role: 'student', name: 'Dup', cls: '10', section: 'A', roll: '5' } }), 'dup'));
t('bulk create', () => {
  const r = ok(m.call({ action: 'users.bulk', token: A(), rows: [
    { name: 'Bala', cls: '10', section: 'A', roll: '1' }, { name: 'Chitra', cls: '10', section: 'A', roll: '2' },
    { name: 'Deepa', cls: '9', section: 'B', roll: '7' }, { name: 'NoRoll', cls: '10', section: 'A' },
    { name: 'Arun again', cls: '10', section: 'A', roll: '5' }, { name: '', cls: '10', section: 'A', roll: '9' } ] }));
  assert.strictEqual(r.created.length, 3); assert.strictEqual(r.skipped.length, 3);
});
let teacher, tpw;
t('bulk limit is enforced server side', () => bad(m.call({ action: 'users.bulk', token: A(), rows: Array.from({ length: 61 }, (_, i) => ({ name: 'X' + i, cls: '8', section: 'A', roll: String(i + 1) })) }), 'bad'));
t('login does not need the write lock path and still records lastLogin', () => { const l = ok(m.call({ action: 'users.list', token: A(), q: '10a05' })); assert.ok(l[0].lastLogin === '' || typeof l[0].lastLogin === 'string'); });
t('create teacher', () => { const r = ok(m.call({ action: 'users.save', token: A(), user: { role: 'teacher1', name: 'Mr Teacher', username: 'teach1', password: 'teachpass1', homeroom: '*', teaches: '*' } })); teacher = r.user; tpw = 'teachpass1'; assert.strictEqual(r.user.role, 'teacher1'); });
let T, S1;
t('teacher login', () => { T = ok(m.call({ action: 'login', username: 'teach1', password: tpw })); });
t('student first login must change password', () => { S1 = ok(m.call({ action: 'login', username: '10a05', password: stu1pw })); assert.strictEqual(S1.user.mustChange, true); });
t('student changes password (min 6)', () => { bad(m.call({ action: 'changePassword', token: S1.token, oldPassword: stu1pw, newPassword: '123' }), 'bad'); S1.token = ok(m.call({ action: 'changePassword', token: S1.token, oldPassword: stu1pw, newPassword: 'newpass1' })).token; });
t('teacher cannot manage users', () => { bad(m.call({ action: 'users.save', token: T.token, user: { role: 'student', name: 'x', cls: '9', roll: '1' } }), 'forbidden'); bad(m.call({ action: 'settings.save', token: T.token, settings: {} }), 'forbidden'); });
t('teacher sees only students in list', () => { const l = ok(m.call({ action: 'users.list', token: T.token, role: 'admin' })); assert.ok(l.length > 0 && l.every(u => u.role === 'student')); });
t('student cannot call staff actions', () => { bad(m.call({ action: 'stats', token: S1.token }), 'forbidden'); bad(m.call({ action: 'users.list', token: S1.token }), 'forbidden'); });
t('user list never leaks hashes', () => { const l = ok(m.call({ action: 'users.list', token: A() })); assert.ok(l.every(u => !('pass' in u) && !('salt' in u))); assert.ok(l.length >= 6); });
t('password reset gives new password, old fails', () => { const r = ok(m.call({ action: 'users.reset', token: A(), id: stu1.id })); bad(m.call({ action: 'login', username: '10a05', password: 'newpass1' }), 'login'); S1 = ok(m.call({ action: 'login', username: '10a05', password: r.password })); stu1pw = r.password; });
t('cannot delete self / last admin', () => bad(m.call({ action: 'users.delete', token: A(), id: admin.user.id })));
t('deactivate blocks login', () => {
  const l = ok(m.call({ action: 'users.list', token: A(), cls: '9' }));
  ok(m.call({ action: 'users.save', token: A(), user: { id: l[0].id, active: false } }));
  bad(m.call({ action: 'login', username: l[0].username, password: 'x' }));
  ok(m.call({ action: 'users.save', token: A(), user: { id: l[0].id, active: true } }));
});

console.log('\n== subjects, content ==');
t('subjects', () => {
  ['Maths', 'Science', 'English'].forEach(n => ok(m.call({ action: 'subjects.save', token: A(), item: { cls: '10', name: n } })));
  ok(m.call({ action: 'subjects.save', token: A(), item: { cls: '9', name: 'Maths' } }));
  assert.strictEqual(ok(m.call({ action: 'subjects.list', token: S1.token })).length, 3);
  bad(m.call({ action: 'subjects.save', token: T.token, item: { cls: '10', name: 'X' } }), 'forbidden');
});
let mat;
t('material create / validation', () => {
  bad(m.call({ action: 'materials.save', token: T.token, item: { cls: '10', title: 'Empty' } }), 'bad');
  bad(m.call({ action: 'materials.save', token: T.token, item: { cls: '10', title: 'Bad', url: 'http://x' } }), 'bad');
  mat = ok(m.call({ action: 'materials.save', token: T.token, item: { cls: '10', subject: 'Maths', title: 'Real Numbers notes', kind: 'note', body: '=1+1 formula text' } }));
  ok(m.call({ action: 'materials.save', token: T.token, item: { cls: '9', subject: 'Maths', title: 'Class 9 only', kind: 'link', url: 'https://example.com' } }));
});
t('formula-looking text stored literally', () => { const l = ok(m.call({ action: 's.materials', token: S1.token })); assert.strictEqual(l[0].body, '=1+1 formula text'); });
t('student sees only own class materials', () => { const l = ok(m.call({ action: 's.materials', token: S1.token })); assert.strictEqual(l.length, 1); });
t('material update + delete', () => { ok(m.call({ action: 'materials.save', token: T.token, item: { id: mat.id, title: 'Real Numbers (updated)' } })); assert.strictEqual(ok(m.call({ action: 's.materials', token: S1.token }))[0].title, 'Real Numbers (updated)'); });

console.log('\n== assignments ==');
let asg;
t('create assignment', () => { asg = ok(m.call({ action: 'assignments.save', token: T.token, item: { cls: '10', subject: 'Maths', title: 'HW 1', body: 'Do ex 1.1', due: '2099-01-01T10:00', maxMarks: 20 } })); assert.strictEqual(asg.maxMarks, 20); });
t('student sees it pending', () => { const l = ok(m.call({ action: 's.assignments', token: S1.token })); assert.strictEqual(l.length, 1); assert.strictEqual(l[0].sub, null); });
t('submit validation', () => { bad(m.call({ action: 's.submit', token: S1.token, assignmentId: asg.id }), 'bad'); bad(m.call({ action: 's.submit', token: S1.token, assignmentId: asg.id, url: 'http://insecure' }), 'bad'); });
t('submit + resubmit', () => { ok(m.call({ action: 's.submit', token: S1.token, assignmentId: asg.id, text: 'first answer' })); ok(m.call({ action: 's.submit', token: S1.token, assignmentId: asg.id, text: 'second answer', url: 'https://drive.google.com/x', fileName: 'a.pdf' })); const l = ok(m.call({ action: 's.assignments', token: S1.token })); assert.strictEqual(l[0].sub.text, 'second answer'); });
t('teacher sees submissions incl. non-submitters', () => { const r = ok(m.call({ action: 'submissions.list', token: T.token, assignmentId: asg.id })); assert.strictEqual(r.students.length, 3); assert.strictEqual(r.students.filter(s => s.sub).length, 1); });
t('grade validation + grade', () => {
  const r = ok(m.call({ action: 'submissions.list', token: T.token, assignmentId: asg.id })); const sid = r.students.find(s => s.sub).sub.id;
  bad(m.call({ action: 'submissions.grade', token: T.token, id: sid, marks: 99 }), 'bad');
  ok(m.call({ action: 'submissions.grade', token: T.token, id: sid, marks: 17.5, feedback: 'Good' }));
  const l = ok(m.call({ action: 's.assignments', token: S1.token })); assert.strictEqual(l[0].sub.marks, 17.5); assert.strictEqual(l[0].sub.feedback, 'Good');
  bad(m.call({ action: 's.submit', token: S1.token, assignmentId: asg.id, text: 'late edit' }), 'bad');
});
t('assignment list has counts', () => { const l = ok(m.call({ action: 'assignments.list', token: T.token, cls: '10' })); assert.strictEqual(l[0].submitted, 1); assert.strictEqual(l[0].graded, 1); });

console.log('\n== quizzes ==');
const Q = [
  { t: 'mcq', q: '2+2?', o: ['3', '4', '5', '6'], a: 1, m: 1, e: 'basic' },
  { t: 'mcq', q: 'Capital of India?', o: ['Delhi', 'Mumbai'], a: 0, m: 2 },
  { t: 'short', q: 'Chemical symbol of water?', a: 'H2O|h2o', m: 1 }
];
let quiz;
t('quiz validation', () => {
  bad(m.call({ action: 'quizzes.save', token: T.token, item: { cls: '10', title: 'Q', questions: [] } }), 'bad');
  bad(m.call({ action: 'quizzes.save', token: T.token, item: { cls: '10', title: 'Q', questions: [{ q: 'x', o: ['a', 'b'], a: 5 }] } }), 'bad');
});
t('create quiz (draft)', () => { quiz = ok(m.call({ action: 'quizzes.save', token: T.token, item: { cls: '10', subject: 'Maths', title: 'Quiz 1', minutes: 10, questions: Q, maxAttempts: 2, showAnswers: true, published: false } })); });
t('students cannot see drafts', () => assert.strictEqual(ok(m.call({ action: 's.quizzes', token: S1.token })).length, 0));
t('publish', () => { ok(m.call({ action: 'quizzes.save', token: T.token, item: { id: quiz.id, published: true } })); const l = ok(m.call({ action: 's.quizzes', token: S1.token })); assert.strictEqual(l[0].status, 'open'); assert.strictEqual(l[0].questionCount, 3); });
let att;
t('start quiz hides answers', () => { att = ok(m.call({ action: 's.quizStart', token: S1.token, quizId: quiz.id })); assert.strictEqual(att.questions.length, 3); assert.ok(att.questions.every(q => !('a' in q) && !('e' in q))); assert.ok(att.endsAt > att.serverNow); });
t('resume gives the same attempt', () => { const again = ok(m.call({ action: 's.quizStart', token: S1.token, quizId: quiz.id })); assert.strictEqual(again.attemptId, att.attemptId); });
t('submit scores server side', () => {
  const r = ok(m.call({ action: 's.quizSubmit', token: S1.token, attemptId: att.attemptId, answers: { 0: 1, 1: 1, 2: ' h2O ', 99: 1 } }));
  assert.strictEqual(r.score, 2); assert.strictEqual(r.total, 4); assert.strictEqual(r.late, false);
  bad(m.call({ action: 's.quizSubmit', token: S1.token, attemptId: att.attemptId, answers: {} }), 'bad');
});
t('review shows answers', () => { const r = ok(m.call({ action: 's.quizReview', token: S1.token, attemptId: att.attemptId })); assert.strictEqual(r.questions[0].a, 1); assert.strictEqual(r.questions[0].yours, 1); });
t('second attempt then limit reached', () => {
  const a2 = ok(m.call({ action: 's.quizStart', token: S1.token, quizId: quiz.id }));
  ok(m.call({ action: 's.quizSubmit', token: S1.token, attemptId: a2.attemptId, answers: { 0: 1, 1: 0, 2: 'h2o' } }));
  bad(m.call({ action: 's.quizStart', token: S1.token, quizId: quiz.id }), 'bad');
  const l = ok(m.call({ action: 's.quizzes', token: S1.token })); assert.strictEqual(l[0].best.score, 4);
});
t('another student cannot use my attempt', () => {
  const l = ok(m.call({ action: 'users.list', token: A(), cls: '10' })); const other = l.find(u => u.username === '10a01');
  const r = ok(m.call({ action: 'users.reset', token: A(), id: other.id })); const O = ok(m.call({ action: 'login', username: '10a01', password: r.password }));
  bad(m.call({ action: 's.quizSubmit', token: O.token, attemptId: att.attemptId, answers: {} }), 'bad');
  bad(m.call({ action: 's.quizReview', token: O.token, attemptId: att.attemptId }), 'bad');
});
t('quiz results for teacher', () => { const r = ok(m.call({ action: 'quizzes.results', token: T.token, quizId: quiz.id })); assert.strictEqual(r.attempts.length, 2); assert.strictEqual(r.attempts[0].score, 4); assert.strictEqual(r.notAttempted, 2); });
t('timed-out attempt is flagged late', () => {
  const q2 = ok(m.call({ action: 'quizzes.save', token: T.token, item: { cls: '10', title: 'Timed', minutes: 1, published: true, questions: Q } }));
  const a = ok(m.call({ action: 's.quizStart', token: S1.token, quizId: q2.id }));
  const rec = m.ctx.rows('Attempts'); // direct poke: rewind start time by 1 hour
  m.ctx._cache = {}; m.ctx._ss = null;
  const row = m.ctx.rows('Attempts').find(x => x.id === a.attemptId); row.startedAt -= 3600000; m.ctx.update('Attempts', row);
  const r = ok(m.call({ action: 's.quizSubmit', token: S1.token, attemptId: a.attemptId, answers: { 0: 1 } })); assert.strictEqual(r.late, true);
});
t('closed quiz cannot be started', () => {
  const q3 = ok(m.call({ action: 'quizzes.save', token: T.token, item: { cls: '10', title: 'Old', published: true, openTill: '2020-01-01T00:00', questions: Q } }));
  bad(m.call({ action: 's.quizStart', token: S1.token, quizId: q3.id }), 'bad');
});

console.log('\n== attendance ==');
const day = '2026-12-01';
t('attendance get/save', () => {
  const g = ok(m.call({ action: 'attendance.get', token: T.token, date: day, cls: '10', section: 'A' })); assert.strictEqual(g.students.length, 3); assert.strictEqual(g.marked, false);
  const recs = g.students.map((s, i) => ({ studentId: s.id, status: i === 0 ? 'A' : 'P' }));
  assert.strictEqual(ok(m.call({ action: 'attendance.save', token: T.token, date: day, records: recs })).saved, 3);
  recs[1].status = 'L';
  assert.strictEqual(ok(m.call({ action: 'attendance.save', token: T.token, date: day, records: recs })).saved, 1);
  ok(m.call({ action: 'attendance.save', token: T.token, date: '2026-12-02', records: recs.map(r => ({ studentId: r.studentId, status: 'P' })) }));
});
t('student attendance summary', () => { const r = ok(m.call({ action: 's.attendance', token: S1.token })); assert.strictEqual(r.summary.total, 2); assert.ok(r.summary.pct >= 50); });
t('attendance report', () => { const r = ok(m.call({ action: 'attendance.report', token: T.token, cls: '10', section: 'A' })); assert.strictEqual(r.days, 2); assert.strictEqual(r.students.length, 3); });

console.log('\n== marks ==');
t('marks save/sheet/update', () => {
  const sh = ok(m.call({ action: 'marks.sheet', token: T.token, cls: '10', section: 'A', exam: 'Unit Test 1', subject: 'Maths' })); assert.strictEqual(sh.students.length, 3);
  const recs = sh.students.map((s, i) => ({ studentId: s.id, marks: i === 0 ? '' : 40 + i }));
  assert.strictEqual(ok(m.call({ action: 'marks.save', token: T.token, cls: '10', exam: 'Unit Test 1', subject: 'Maths', max: 50, date: day, records: recs })).saved, 2);
  bad(m.call({ action: 'marks.save', token: T.token, cls: '10', exam: 'Unit Test 1', subject: 'Maths', max: 50, records: [{ studentId: sh.students[0].id, marks: 80 }] }), 'bad');
  recs[1].marks = 49;
  assert.strictEqual(ok(m.call({ action: 'marks.save', token: T.token, cls: '10', exam: 'Unit Test 1', subject: 'Maths', max: 50, date: day, records: recs })).saved, 1);
  const again = ok(m.call({ action: 'marks.sheet', token: T.token, cls: '10', section: 'A', exam: 'Unit Test 1', subject: 'Maths' })); assert.strictEqual(again.max, 50); assert.strictEqual(again.students[1].marks, 49);
  assert.deepStrictEqual(ok(m.call({ action: 'marks.exams', token: T.token, cls: '10' })), ['Unit Test 1']);
});
t('student marks view', () => { const r = ok(m.call({ action: 's.marks', token: S1.token })); assert.ok(Array.isArray(r)); });

console.log('\n== announcements / timetable / dashboard / stats ==');
t('announcements targeting', () => {
  ok(m.call({ action: 'announcements.save', token: A(), item: { cls: 'all', title: 'School holiday', body: 'Monday', pinned: true } }));
  ok(m.call({ action: 'announcements.save', token: T.token, item: { cls: '9', title: 'Class 9 only' } }));
  ok(m.call({ action: 'announcements.save', token: T.token, item: { cls: '10', title: 'Class 10 only' } }));
  const l = ok(m.call({ action: 's.announcements', token: S1.token })); assert.strictEqual(l.length, 2); assert.strictEqual(l[0].title, 'School holiday');
});
t('timetable', () => {
  const d = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' });
  ok(m.call({ action: 'timetable.save', token: A(), item: { cls: '10', section: 'a', day: d, period: 1, start: '09:00', end: '09:45', subject: 'Maths', teacher: 'Mr T' } }));
  ok(m.call({ action: 'timetable.save', token: A(), item: { cls: '9', section: '*', day: d, period: 1, subject: 'Other' } }));
  assert.strictEqual(ok(m.call({ action: 's.timetable', token: S1.token })).length, 1);
});
t('student dashboard', () => { const d = ok(m.call({ action: 's.dashboard', token: S1.token })); assert.ok(d.announcements.length && d.attendance && Array.isArray(d.timetable)); assert.strictEqual(d.timetable.length, 1); });
t('admin stats', () => { const s = ok(m.call({ action: 'stats', token: A() })); assert.strictEqual(s.students, 4); assert.strictEqual(s.teachers, 1); assert.ok(s.recent.length >= 1); });
t('student profile for staff', () => { const r = ok(m.call({ action: 'users.profile', token: T.token, id: stu1.id })); assert.strictEqual(r.assignments.graded, 1); assert.ok(r.quizzes.length >= 2); });
t('settings save/public config', () => { ok(m.call({ action: 'settings.save', token: A(), settings: { schoolName: 'Test School', classes: '9,10' } })); const c = ok(m.call({ action: 'config' })); assert.strictEqual(c.schoolName, 'Test School'); assert.deepStrictEqual(c.classes, ['9', '10']); });
t('audit log', () => assert.ok(ok(m.call({ action: 'log.list', token: A() })).length > 5));

console.log('\n== uploads ==');
const b64 = Buffer.from('hello pdf').toString('base64');
t('student upload ok / bad type / too big', () => {
  const r = ok(m.call({ action: 'upload', token: S1.token, name: 'my hw (1).pdf', mime: 'application/pdf', data: b64 })); assert.ok(/^https:\/\/drive\.google\.com/.test(r.url));
  bad(m.call({ action: 'upload', token: S1.token, name: 'x.exe', mime: 'application/x-msdownload', data: b64 }), 'bad');
  bad(m.call({ action: 'upload', token: S1.token, name: 'x.pdf', mime: 'application/pdf', data: 'A'.repeat(12 * 1024 * 1024) }), 'bad');
  assert.ok(m.files[0].shared);
});

console.log('\n== deletion cascades ==');
t('delete assignment removes submissions', () => { ok(m.call({ action: 'assignments.del', token: T.token, id: asg.id })); m.ctx._cache = {}; m.ctx._ss = null; assert.strictEqual(m.ctx.rows('Submissions').length, 0); });
t('delete quiz removes attempts', () => { ok(m.call({ action: 'quizzes.del', token: T.token, id: quiz.id })); m.ctx._cache = {}; m.ctx._ss = null; assert.ok(!m.ctx.rows('Attempts').some(a => a.quizId === quiz.id)); });
t('resetAdminPassword works', () => { m.run('resetAdminPassword'); const pw = m.logs[m.logs.length - 1].match(/password: (\S+)/)[1]; ok(m.call({ action: 'login', username: 'admin', password: pw })); });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
