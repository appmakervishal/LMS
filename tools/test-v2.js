/* v2 features: compartments, cache, bank, shuffle, rubric, doubts, reports, analytics, export, scale */
const assert = require('assert');
const { create } = require('./gas-mock');
const m = create();
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message); } }
const ok = (r) => { assert.ok(r.ok, 'expected ok, got: ' + JSON.stringify(r).slice(0, 300)); return r.data; };
const bad = (r, code) => { assert.ok(!r.ok, 'expected failure'); if (code) assert.strictEqual(r.code, code, r.error); };

m.run('setup');
const pw0 = m.logs.join('\n').match(/password: (\S+)/)[1];
let A = ok(m.call({ action: 'login', username: 'admin', password: pw0 })).token;
A = ok(m.call({ action: 'changePassword', token: A, oldPassword: pw0, newPassword: 'Admin@12345' })).token;
const api = (a, tok, extra) => m.call(Object.assign({ action: a, token: tok }, extra || {}));

console.log('\n== compartments ==');
let tp, ts;
t('create primary + secondary students and a teacher', () => {
  const r = ok(api('users.bulk', A, { rows: [
    { name: 'Meena', cls: '2', section: 'A', roll: '1', guardian: 'Mr Raj', phone: '9000000001' },
    { name: 'Kavi', cls: '2', section: 'A', roll: '2' },
    { name: 'Ravi', cls: '5', section: 'B', roll: '3' },
    { name: 'Sara', cls: '9', section: 'A', roll: '1' },
    { name: 'Tom', cls: '10', section: 'A', roll: '2' }] }));
  assert.strictEqual(r.created.length, 5);
  ok(api('users.save', A, { user: { role: 'teacher1', name: 'Ms T', username: 'mst', password: 'teachpass1', homeroom: '*', teaches: '*' } }));
  tp = ok(m.call({ action: 'login', username: 'mst', password: 'teachpass1' })).token;
  ts = {}; r.created.forEach(c => { ts[c.name] = c; });
});
let S = {};
t('student sign-in carries compartment + guardian saved', () => {
  ['Meena', 'Ravi', 'Sara'].forEach(n => { S[n] = ok(m.call({ action: 'login', username: ts[n].username, password: ts[n].password })); });
  assert.strictEqual(S.Meena.user.comp, 'primary'); assert.strictEqual(S.Ravi.user.comp, 'primary'); assert.strictEqual(S.Sara.user.comp, 'secondary');
  const l = ok(api('users.list', A, { q: 'Meena' })); assert.strictEqual(l[0].guardian, 'Mr Raj');
});
t('users.list filters by compartment and pages', () => {
  assert.strictEqual(ok(api('users.list', A, { comp: 'primary', role: 'student' })).length, 3);
  assert.strictEqual(ok(api('users.list', A, { comp: 'secondary', role: 'student' })).length, 2);
  const p1 = ok(api('users.list', A, { role: 'student', limit: 2, offset: 0 })); assert.strictEqual(p1.items.length, 2); assert.strictEqual(p1.total, 5);
  const p3 = ok(api('users.list', A, { role: 'student', limit: 2, offset: 4 })); assert.strictEqual(p3.items.length, 1);
});
t('stats can be filtered by compartment', () => {
  const all = ok(api('stats', A)), pr = ok(api('stats', A, { comp: 'primary' }));
  assert.strictEqual(all.students, 5); assert.strictEqual(pr.students, 3); assert.strictEqual(all.byComp.primary, 3); assert.strictEqual(all.byComp.secondary, 2);
});
t('lastLogin is visible to staff without flushing the user cache', () => { const l = ok(api('users.list', A, { q: ts.Meena.username })); assert.ok(/^\d{4}-/.test(l[0].lastLogin)); });
t('settings can change which classes are primary', () => {
  ok(api('settings.save', A, { settings: { primaryClasses: '1,2,3,4,5,6' } }));
  assert.strictEqual(ok(m.call({ action: 'config' })).primaryClasses.length, 6);
  ok(api('settings.save', A, { settings: { primaryClasses: '1,2,3,4,5' } }));
});

console.log('\n== cache ==');
t('second identical read is served from cache (no sheet reads)', () => {
  ok(api('s.materials', S.Meena.token)); const r0 = m.counters.reads; ok(api('s.materials', S.Meena.token)); ok(api('s.announcements', S.Meena.token));
  assert.ok(m.counters.reads - r0 <= 1, 'sheet reads: ' + (m.counters.reads - r0));
});
t('a write invalidates only that table and new data is visible at once', () => {
  ok(api('announcements.save', tp, { item: { cls: '2', title: 'Fresh notice', body: 'hello' } }));
  const l = ok(api('s.announcements', S.Meena.token)); assert.strictEqual(l[0].title, 'Fresh notice');
});
t('tables too big for the cache still work', () => {
  const big = 'x'.repeat(40000);
  for (let i = 0; i < 70; i++) ok(api('materials.save', tp, { item: { cls: '2', subject: 'EVS', title: 'M' + i, kind: 'note', body: big } }));
  assert.strictEqual(ok(api('s.materials', S.Meena.token)).length, 70); assert.strictEqual(ok(api('s.materials', S.Meena.token)).length, 70);
});

console.log('\n== attendance index ==');
t('attendance summary is cached per student and refreshed after marking', () => {
  const g = ok(api('attendance.get', tp, { cls: '2', section: 'A', date: '2026-12-01' }));
  ok(api('attendance.save', tp, { date: '2026-12-01', records: g.students.map(s => ({ studentId: s.id, status: s.name === 'Kavi' ? 'A' : 'P' })) }));
  assert.strictEqual(ok(api('s.attendance', S.Meena.token)).summary.pct, 100);
  const r0 = m.counters.reads; ok(api('s.attendance', S.Meena.token)); ok(api('s.dashboard', S.Meena.token));
  const g2 = ok(api('attendance.get', tp, { cls: '2', section: 'A', date: '2026-12-02' }));
  ok(api('attendance.save', tp, { date: '2026-12-02', records: g2.students.map(s => ({ studentId: s.id, status: s.name === 'Meena' ? 'A' : 'P' })) }));
  const s = ok(api('s.attendance', S.Meena.token)); assert.strictEqual(s.summary.pct, 50); assert.strictEqual(s.records[0].date, '2026-12-02');
});

console.log('\n== question bank ==');
let bank;
t('save questions (bulk), validation', () => {
  bad(api('qbank.save', tp, { items: [{ cls: '9', subject: 'Maths', q: 'No options', t: 'mcq', o: ['a'], a: 0 }] }), 'bad');
  bad(api('qbank.save', tp, { items: [{ cls: '9', q: 'No subject', t: 'short', a: 'x' }] }), 'bad');
  bad(api('qbank.save', tp, { items: [{ cls: '9', subject: 'Maths', q: 'pic', t: 'short', a: 'x', img: 'http://insecure/x.png' }] }), 'bad');
  const items = [];
  for (let i = 1; i <= 12; i++) items.push({ cls: '9', subject: 'Maths', chapter: i <= 6 ? 'Polynomials' : 'Triangles', level: i % 3 ? 'easy' : 'hard', t: 'mcq', q: 'Q' + i + ' ' + i + '+1?', o: [String(i), String(i + 1), String(i + 2), String(i + 3)], a: 1, e: 'because' });
  items.push({ cls: '2', subject: 'EVS', chapter: 'Plants', t: 'short', q: 'Which part makes food?', a: 'leaf|leaves', img: 'https://example.com/leaf.png' });
  const r = ok(api('qbank.save', tp, { items })); assert.strictEqual(r.added, 13);
});
t('list + filters + chapters', () => {
  bank = ok(api('qbank.list', tp, { cls: '9', subject: 'Maths', limit: 5 }));
  assert.strictEqual(bank.total, 12); assert.strictEqual(bank.items.length, 5); assert.strictEqual(bank.chapters.Polynomials, 6);
  assert.strictEqual(ok(api('qbank.list', tp, { cls: '9', subject: 'Maths', chapter: 'Triangles', level: 'hard' })).total, 2);
  assert.strictEqual(ok(api('qbank.list', tp, { q: 'makes food' })).total, 1);
  bad(api('qbank.list', S.Sara.token), 'forbidden');
});
t('pick random questions: distinct, filtered, copied', () => {
  const a = ok(api('qbank.pick', tp, { cls: '9', subject: 'Maths', chapters: ['Polynomials'], count: 4 }));
  assert.strictEqual(a.length, 4); assert.strictEqual(new Set(a.map(x => x.q)).size, 4); assert.ok(a.every(x => /^Q[1-6] /.test(x.q)) && a.every(x => !('id' in x)));
  assert.strictEqual(ok(api('qbank.pick', tp, { cls: '9', subject: 'Maths', count: 99 })).length, 12);
});
t('delete from bank', () => { const l = ok(api('qbank.list', tp, { cls: '9', limit: 2 })).items; assert.strictEqual(ok(api('qbank.del', tp, { ids: l.map(x => x.id) })).deleted, 2); assert.strictEqual(ok(api('qbank.list', tp, { cls: '9' })).total, 10); });

console.log('\n== quiz: shuffled options, pictures ==');
let qz;
t('quiz with shuffle scores correctly whatever order the student sees', () => {
  const picked = ok(api('qbank.pick', tp, { cls: '9', subject: 'Maths', count: 8 }));
  qz = ok(api('quizzes.save', tp, { item: { cls: '9', title: 'Shuffle test', minutes: 10, shuffle: true, showAnswers: true, published: true, maxAttempts: 3, questions: picked } }));
  const st = ok(api('s.quizStart', S.Sara.token, { quizId: qz.id }));
  const ans = {}; let moved = 0;
  st.questions.forEach(q => { const text = q.o[0]; const full = picked.find(x => x.q === q.q); const shown = q.o.indexOf(full.o[full.a]); if (shown !== full.a) moved++; ans[q.id] = shown; });
  const res = ok(api('s.quizSubmit', S.Sara.token, { attemptId: st.attemptId, answers: ans }));
  assert.strictEqual(res.score, 8, 'score ' + res.score); assert.ok(moved > 0, 'options were never reordered');
  const rv = ok(api('s.quizReview', S.Sara.token, { attemptId: st.attemptId })); assert.ok(rv.questions.every(q => q.yours === q.a));
});
t('wrong answers are still wrong', () => {
  const st = ok(api('s.quizStart', S.Sara.token, { quizId: qz.id }));
  const res = ok(api('s.quizSubmit', S.Sara.token, { attemptId: st.attemptId, answers: {} })); assert.strictEqual(res.score, 0);
});
t('picture question reaches the student', () => {
  const q = ok(api('quizzes.save', tp, { item: { cls: '2', title: 'Fun quiz', minutes: 0, published: true, questions: [{ t: 'short', q: 'Which part makes food?', a: 'leaf', img: 'https://example.com/leaf.png' }] } }));
  const st = ok(api('s.quizStart', S.Meena.token, { quizId: q.id })); assert.strictEqual(st.questions[0].img, 'https://example.com/leaf.png');
  assert.strictEqual(ok(api('s.quizSubmit', S.Meena.token, { attemptId: st.attemptId, answers: { 0: 'Leaf' } })).score, 1);
});

console.log('\n== rubric grading ==');
t('rubric sets max marks, grading sums criteria, student sees breakdown', () => {
  const a = ok(api('assignments.save', tp, { item: { cls: '9', subject: 'English', title: 'Essay', due: '2099-01-01T10:00', maxMarks: 5, rubric: [{ c: 'Content', m: 5 }, { c: 'Grammar', m: 3 }, { c: '', m: 2 }, { c: 'Neatness', m: 2 }] } }));
  assert.strictEqual(a.maxMarks, 10); assert.strictEqual(a.rubric.length, 3);
  ok(api('s.submit', S.Sara.token, { assignmentId: a.id, text: 'my essay' }));
  const sub = ok(api('submissions.list', tp, { assignmentId: a.id })).students.find(s => s.sub).sub;
  bad(api('submissions.grade', tp, { id: sub.id, scores: [6, 1, 1] }), 'bad');
  ok(api('submissions.grade', tp, { id: sub.id, scores: [4, 2.5, 1], feedback: 'Nice' }));
  const mine = ok(api('s.assignments', S.Sara.token)).find(x => x.id === a.id);
  assert.strictEqual(mine.sub.marks, 7.5); assert.deepStrictEqual(mine.sub.scores, [4, 2.5, 1]); assert.strictEqual(mine.rubric[1].c, 'Grammar');
});
t('assignments without a rubric still grade by total', () => {
  const a = ok(api('assignments.save', tp, { item: { cls: '9', title: 'Plain', maxMarks: 20 } }));
  ok(api('s.submit', S.Sara.token, { assignmentId: a.id, text: 'x' }));
  const sub = ok(api('submissions.list', tp, { assignmentId: a.id })).students.find(s => s.sub).sub;
  ok(api('submissions.grade', tp, { id: sub.id, marks: 15 })); assert.strictEqual(ok(api('s.assignments', S.Sara.token)).find(x => x.id === a.id).sub.marks, 15);
});

console.log('\n== doubts ==');
let dq;
t('student asks, limit of 5 open, teacher answers, student sees answer', () => {
  bad(api('s.doubtAsk', S.Sara.token, { title: '' }), 'bad');
  ok(api('s.doubtAsk', S.Sara.token, { subject: 'Maths', title: 'How to factorise x2-5x+6?', body: 'stuck' }));
  assert.strictEqual(ok(api('stats', tp)).openDoubts, 1);
  dq = ok(api('doubts.list', tp, { status: 'open' }))[0]; assert.strictEqual(dq.student, 'Sara');
  ok(api('doubts.answer', tp, { id: dq.id, answer: 'Split the middle term.' }));
  const mine = ok(api('s.doubts', S.Sara.token)); assert.strictEqual(mine[0].status, 'answered'); assert.strictEqual(mine[0].answer, 'Split the middle term.');
  assert.strictEqual(ok(api('s.dashboard', S.Sara.token)).doubts.answered, 1);
  assert.strictEqual(ok(api('s.doubts', S.Ravi.token)).length, 0, 'doubts are private');
  for (let i = 0; i < 5; i++) ok(api('s.doubtAsk', S.Sara.token, { title: 'q' + i }));
  bad(api('s.doubtAsk', S.Sara.token, { title: 'one too many' }), 'bad');
  bad(api('doubts.answer', S.Sara.token, { id: dq.id, answer: 'x' }), 'forbidden');
});

console.log('\n== reports, analytics, export ==');
t('student + staff progress report', () => {
  const r = ok(api('s.report', S.Sara.token)); assert.strictEqual(r.user.name, 'Sara'); assert.ok(r.assignments.length >= 2); assert.ok(r.quizzes.length >= 1);
  const sid = ok(api('users.list', A, { q: 'Sara' }))[0].id;
  assert.strictEqual(ok(api('report.student', tp, { id: sid })).user.name, 'Sara');
  bad(api('report.student', S.Sara.token, { id: sid }), 'forbidden');
});
t('marks entry feeds reports and subject averages', () => {
  const sh = ok(api('marks.sheet', tp, { cls: '9', exam: 'UT1', subject: 'Maths' }));
  ok(api('marks.save', tp, { cls: '9', exam: 'UT1', subject: 'Maths', max: 50, records: sh.students.map(s => ({ studentId: s.id, marks: 15 })) }));
  const r = ok(api('s.report', S.Sara.token)); assert.strictEqual(r.subjects[0].pct, 30);
});
t('analytics: trend, subject avg, at-risk reasons, engagement', () => {
  const a = ok(api('analytics.overview', A, { cls: '9' }));
  assert.strictEqual(a.subjectAvg[0].subject, 'Maths'); assert.strictEqual(a.subjectAvg[0].pct, 30);
  assert.ok(a.atRisk.some(r => r.name === 'Sara' && r.risk.some(x => /^Marks/.test(x))));
  const all = ok(api('analytics.overview', A, { comp: 'primary' }));
  assert.ok(all.attendanceTrend.length === 2 && all.attendanceTrend[0].date === '2026-12-01');
  assert.strictEqual(all.students, 3); assert.ok(all.loginsToday >= 1); assert.ok(all.neverLoggedIn >= 1);
  assert.ok(all.assignmentRate.length >= 0 && Array.isArray(all.quizAvg));
});
t('class report rows', () => { const r = ok(api('report.class', tp, { cls: '9' })).rows; assert.strictEqual(r.length, 1); assert.strictEqual(r[0].marksPct, 30); });
t('CSV export: header, escaping, formula guard', () => {
  ok(api('users.save', A, { user: { role: 'student', name: '=HYPERLINK("http://x")', cls: '3', section: 'A', roll: '9', guardian: 'A, B' } }));
  const c = ok(api('export.csv', A, { kind: 'students', cls: '3' })); assert.ok(/^Class,Section,Roll,Name/.test(c.csv)); assert.ok(c.csv.indexOf("\"'=HYPERLINK(") >= 0, c.csv); assert.ok(c.csv.indexOf('"A, B"') >= 0); assert.ok(/\.csv$/.test(c.filename));
  assert.ok(/Marks %/.test(ok(api('export.csv', tp, { kind: 'classReport', cls: '9' })).csv));
  assert.ok(/Maths,15,50/.test(ok(api('export.csv', tp, { kind: 'marks', cls: '9' })).csv));
  assert.ok(/Present,Absent/.test(ok(api('export.csv', tp, { kind: 'attendance', cls: '2' })).csv));
  bad(api('export.csv', S.Sara.token, { kind: 'students' }), 'forbidden'); bad(api('export.csv', tp, { kind: 'zzz' }), 'bad');
});

console.log('\n== scale: 500 students ==');
t('500 students: bulk create, login, dashboard cost', () => {
  const rowsAll = []; for (let i = 1; i <= 500; i++) rowsAll.push({ name: 'Stu ' + i, cls: String(1 + (i % 10)), section: 'ABCD'[i % 4], roll: String(i) });
  let made = [];
  for (let i = 0; i < rowsAll.length; i += 60) made = made.concat(ok(api('users.bulk', A, { rows: rowsAll.slice(i, i + 60) })).created);
  assert.strictEqual(made.length, 500);
  const t0 = Date.now(), toks = [];
  for (let i = 0; i < 40; i++) toks.push(ok(m.call({ action: 'login', username: made[i].username, password: made[i].password })).token);
  const r0 = m.counters.reads;
  toks.forEach(k => ok(api('s.dashboard', k)));
  const per = (m.counters.reads - r0) / 40;
  console.log('       sheet reads per student dashboard (warm):', per.toFixed(2), '| 40 logins + 40 dashboards in', Date.now() - t0, 'ms');
  assert.ok(per <= 2, 'too many sheet reads per dashboard: ' + per);
  const page = ok(api('users.list', A, { role: 'student', limit: 100, offset: 400 })); assert.strictEqual(page.items.length, 100);
});
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
