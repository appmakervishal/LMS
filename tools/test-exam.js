/* v4: exam engine - end to end against the mock Apps Script runtime */
const assert = require('assert');
const { create } = require('./gas-mock');
const m = create();
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n       ', (e.message || '').split('\n').slice(0,4).join(' | ')); } }
const ok = (r) => { assert.ok(r.ok, 'expected ok, got: ' + JSON.stringify(r).slice(0, 300)); return r.data; };
const bad = (r, code) => { assert.ok(!r.ok, 'expected failure but got ok: ' + JSON.stringify(r).slice(0, 200)); if (code) assert.strictEqual(r.code, code, r.error); return r; };
const api = (a, tok, extra) => m.call(Object.assign({ action: a, token: tok }, extra || {}));

m.run('setup');
const pw0 = m.logs.join('\n').match(/password: (\S+)/)[1];
let A = ok(m.call({ action: 'login', username: 'admin', password: pw0 })).token;
A = ok(m.call({ action: 'changePassword', token: A, oldPassword: pw0, newPassword: 'Admin@12345' })).token;
const login = (u, p) => ok(m.call({ action: 'login', username: u, password: p })).token;
const mk = (user) => ok(api('users.save', A, { user: Object.assign({ password: 'pass12345' }, user) })).user;
['Maths', 'Science'].forEach(n => ok(api('subjects.save', A, { item: { cls: '10', name: n } })));
mk({ role: 'teacher1', name: 'T One', username: 'teach1', homeroom: '10-A', teaches: '10:Maths;10:Science' });
mk({ role: 'teacher1', name: 'T Other', username: 'teach9', homeroom: '', teaches: '9:Maths' });
mk({ role: 'teacher2', name: 'T Two', username: 'teach2', homeroom: '10-A', teaches: '10:Maths' });
mk({ role: 'tester', name: 'Tester', username: 'tst1' });
mk({ role: 'developer', name: 'Dev', username: 'dev1' });
const T1 = login('teach1', 'pass12345'), T9 = login('teach9', 'pass12345'), T2 = login('teach2', 'pass12345'), TST = login('tst1', 'pass12345'), DEV = login('dev1', 'pass12345');
const names = ['Tom', 'Tia', 'Uma', 'Vik', 'Wes', 'Xan'];
const created = ok(api('users.bulk', A, { rows: names.map((n, i) => ({ name: n, cls: '10', section: 'A', roll: String(i + 1) })).concat([{ name: 'Nine', cls: '9', section: 'A', roll: '1' }]) })).created;
const stu = {}; created.forEach(c => { const l = ok(m.call({ action: 'login', username: c.username, password: c.password })); stu[c.name] = { id: l.user.id, tok: ok(m.call({ action: 'changePassword', token: l.token, oldPassword: c.password, newPassword: 'student123' })).token, username: c.username }; });
const S = (n) => stu[n].tok;

/* ---- one question of every type ---- */
const QS = [
  { t: 'mcq', q: 'Capital of India?', o: ['Mumbai', 'New Delhi', 'Chennai', 'Kolkata'], a: 1, m: 2, n: 0.5, e: 'It is New Delhi.', d: 'easy', tp: 'Capitals', ch: 'Geography', h: 'Starts with N', sc: 'Section A' },
  { t: 'msq', q: 'Select the primes', o: ['2', '4', '5', '9'], a: [0, 2], m: 4, pm: true, n: 1, d: 'medium', tp: 'Primes', ch: 'Numbers', sc: 'Section A' },
  { t: 'tf', q: 'Water boils at 100C at sea level', a: 0, m: 1, d: 'easy', tp: 'Heat', ch: 'Science', sc: 'Section A' },
  { t: 'short', q: 'Name the largest planet', a: ['Jupiter'], m: 1, d: 'easy', tp: 'Space', ch: 'Science', sc: 'Section B' },
  { t: 'fib', q: 'H2O is ___ and CO2 is ___', a: [['water'], ['carbon dioxide', 'co2']], m: 2, pm: true, d: 'medium', tp: 'Formulae', ch: 'Chemistry', sc: 'Section B' },
  { t: 'match', q: 'Match country to capital', o: ['India', 'France', 'Japan'], p: ['Delhi', 'Paris', 'Tokyo'], m: 3, pm: true, d: 'medium', tp: 'Capitals', ch: 'Geography', sc: 'Section B' },
  { t: 'order', q: 'Arrange from smallest', o: ['1', '10', '100', '1000'], m: 2, d: 'hard', tp: 'Numbers', ch: 'Numbers', sc: 'Section B' },
  { t: 'ar', q: '', s: 'The sun rises in the east', r: 'The Earth rotates west to east', a: 0, m: 1, d: 'hard', tp: 'Earth', ch: 'Science', sc: 'Section C' },
  { t: 'num', q: 'Value of pi to 2 decimals?', a: 3.14, tol: 0.005, dec: 2, m: 2, d: 'medium', tp: 'Constants', ch: 'Numbers', sc: 'Section C' },
  { t: 'short', q: 'Explain photosynthesis in one line', a: [], man: true, m: 4, d: 'hard', tp: 'Plants', ch: 'Science', sc: 'Section C' },
  { t: 'mcq', q: 'According to the passage, who wrote the letter?', o: ['Ravi', 'Meena', 'Anil'], a: 1, m: 1, g: 'P1', d: 'medium', tp: 'Comprehension', ch: 'English', sc: 'Section D' },
  { t: 'tf', q: 'The passage is about a letter', a: 0, m: 1, g: 'P1', d: 'easy', tp: 'Comprehension', ch: 'English', sc: 'Section D' }
];
const GROUPS = [{ id: 'P1', title: 'Passage', text: 'Meena wrote a long letter to her friend about the festival.' }];
const total = 2 + 4 + 1 + 1 + 2 + 3 + 2 + 1 + 2 + 4 + 1 + 1;   // 24
const future = (h) => { const d = new Date(Date.now() + h * 3600e3); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const mkQuiz = (over, cfg) => ok(api('quizzes.save', T1, { item: Object.assign({ cls: '10', subject: 'Maths', title: 'Exam ' + Math.random().toString(36).slice(2, 6), minutes: 30, maxAttempts: 2, published: true, questions: QS, cfg: Object.assign({ mode: 'exam', groups: GROUPS, result: 'instant', review: 'afterSubmit', ro: true, rq: true, sec: { lvl: 'standard' } }, cfg || {}) }, over || {}) }));
const j = (x) => JSON.stringify(x);

console.log('\n== quiz builder ==');
let Q1;
t('teacher saves a quiz with all 9 types, sections and a passage', () => { Q1 = mkQuiz(); assert.strictEqual(Q1.questionCount, 12); assert.strictEqual(Q1.totalMarks, total); assert.strictEqual(Q1.cfg.mode, 'exam'); });
t('invalid questions are rejected with the question number', () => {
  const r = bad(api('quizzes.save', T1, { item: { cls: '10', subject: 'Maths', title: 'x', questions: [QS[0], { t: 'fib', q: 'no blanks', a: [['x']], m: 1 }] } }), 'bad'); assert.ok(/Question 2/.test(r.error), r.error);
  bad(api('quizzes.save', T1, { item: { cls: '10', subject: 'Maths', title: 'x', questions: [Object.assign({}, QS[10], { g: 'NOPE' })] } }), 'bad');
});
t('a teacher cannot save quizzes for another subject/class', () => { bad(api('quizzes.save', T9, { item: { cls: '10', subject: 'Maths', title: 'x', questions: [QS[0]] } }), 'forbidden'); });
t('closing time must be after opening time', () => { bad(api('quizzes.save', T1, { item: { cls: '10', subject: 'Maths', title: 'x', questions: [QS[0]], openFrom: '2030-01-02T10:00', openTill: '2030-01-01T10:00' } }), 'bad'); });
t('teacher2 (limited) cannot create quizzes', () => { bad(api('quizzes.save', T2, { item: { cls: '10', subject: 'Maths', title: 'x', questions: [QS[0]] } }), 'forbidden'); });

console.log('\n== exam: start, answer key protection, shuffle ==');
let P, ses;
t('student must accept instructions before starting', () => { bad(api('x.start', S('Tom'), { quizId: Q1.id }), 'bad'); });
t('start returns shuffled questions with no answers, explanations or hints', () => {
  P = ok(api('x.start', S('Tom'), { quizId: Q1.id, ack: true, dev: 'D1', tab: 'T1' }));
  const s = j(P);
  assert.strictEqual(P.questions.length, 12);
  assert.ok(!/"a":|"e":|It is New Delhi|Starts with N/.test(s), 'answer key leaked: ' + s.slice(0, 200));
  assert.ok(P.questions.every(q => !('a' in q) && !('e' in q) && !('h' in q)));
  assert.ok(P.questions.filter(q => q.hn).length === 1, 'hint flag only');
  assert.strictEqual(P.sections.length, 4); assert.strictEqual(P.groups.length, 1); assert.strictEqual(P.total, total);
  assert.ok(P.endsAt > P.serverNow && P.endsAt - P.serverNow <= 30 * 60000);
});
t('sections stay in order; passage questions stay together', () => {
  const secs = P.questions.map(q => q.sc), seen = []; secs.forEach(s => { if (seen[seen.length - 1] !== s) seen.push(s); });
  assert.deepStrictEqual(seen, ['Section A', 'Section B', 'Section C', 'Section D']);
  const g = P.questions.map((q, i) => q.g ? i : -1).filter(i => i >= 0); assert.strictEqual(g[1] - g[0], 1);
});
t('different students get different orders; same student gets the same on resume', () => {
  const P2 = ok(api('x.start', S('Tia'), { quizId: Q1.id, ack: true }));
  const sig = (p) => p.questions.map(q => q.id + ':' + (q.o || []).join('|')).join(',');
  assert.notStrictEqual(sig(P), sig(P2));
  const P1b = ok(api('x.start', S('Tom'), { quizId: Q1.id, ack: true, dev: 'D1', tab: 'T1' })); assert.strictEqual(P1b.attemptId, P.attemptId); assert.strictEqual(sig(P1b), sig(P)); assert.ok(P1b.resumed);
  P = P1b;
});
t('a student of another class cannot start it', () => { bad(api('x.start', S('Nine'), { quizId: Q1.id, ack: true }), 'bad'); });
t('another student cannot read or save into my attempt', () => {
  bad(api('x.sync', S('Tia'), { attemptId: P.attemptId, sess: P.session, ans: { 0: 1 } }));
  bad(api('x.submit', S('Tia'), { attemptId: P.attemptId, sess: P.session }));
});

console.log('\n== autosave, recovery, session handling ==');
// display-space correct answers for Tom's attempt
const show = (q) => q;
function answerAll(P, quizQs, opts) {         // build correct display-space answers from the (test-only) key
  const ans = {};
  P.questions.forEach(q => {
    const x = quizQs[q.id]; let v;
    if (x.t === 'mcq') v = q.o.indexOf(x.o[x.a]);
    else if (x.t === 'msq') v = x.a.map(i => q.o.indexOf(x.o[i]));
    else if (x.t === 'tf') v = x.a;
    else if (x.t === 'ar') v = x.a;
    else if (x.t === 'short') v = x.man ? 'Plants make food using sunlight' : x.a[0];
    else if (x.t === 'fib') v = x.a.map(b => b[0]);
    else if (x.t === 'match') v = x.o.map((_, i) => q.p.indexOf(x.p[i]));
    else if (x.t === 'order') v = x.o.map(it => q.o.indexOf(it));
    else if (x.t === 'num') v = String(x.a);
    ans[q.id] = v;
  });
  return ans;
}
let full;
t('autosave stores answers; reply carries server time and counters', () => {
  full = answerAll(P, QS);
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 1, ans: { 0: full[0], 1: full[1] }, rv: [1], cur: 1 }));
  assert.ok(r.ok && r.t && r.end === P.endsAt && r.n === 2);
});
t('refresh recovery: resume returns saved answers and review marks', () => {
  const R = ok(api('x.start', S('Tom'), { quizId: Q1.id, ack: true, dev: 'D1', tab: 'T1' }));
  assert.ok(R.resumed); assert.strictEqual(Object.keys(R.saved.ans).length, 2); assert.deepStrictEqual(R.saved.rv, [1]); assert.strictEqual(R.saved.cur, 1);
  assert.notStrictEqual(R.session, P.session); P.old = P.session; P = Object.assign(P, { session: R.session });
});
t('the earlier session is now superseded (second device)', () => {
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.old, seq: 5, ans: { 0: 0 } })); assert.ok(r.superseded);
  const st = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 2, ans: { 0: full[0] } })); assert.ok(!st.superseded);
});
t('old session cannot submit', () => { bad(api('x.submit', S('Tom'), { attemptId: P.attemptId, sess: P.old }), 'session'); });
t('cache loss does not lose answers: state rebuilds from the checkpoint + the client re-sends', () => {
  Object.keys(m.cache).forEach(k => { if (/^A_/.test(k)) delete m.cache[k]; });
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 3, ans: Object.assign({}, full) }));
  assert.ok(!r.superseded && r.n === 12, 'n=' + r.n);
});
t('garbage answers are ignored (bad ids, oversize, wrong shapes)', () => {
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 4, ans: { 99: 1, '-1': 2, abc: 3, 0: { evil: 1 } } })); assert.strictEqual(r.n, 12);
});

console.log('\n== security events and the sneak counter ==');
let base;
t('events are counted by the standard rules (a page reload also counts, tab+blur within 2.5 s count once)', () => {
  base = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 5 })).sn; assert.strictEqual(base, 2, 'two reloads so far');
  const r1 = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 6, ev: [{ type: 'tab_hidden', cid: 'e1', ts: Date.now() - 20000 }] })); assert.strictEqual(r1.sn, base + 1);
  const now = Date.now(); const r2 = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 7, ev: [{ type: 'tab_hidden', cid: 'e3', ts: now }, { type: 'blur', cid: 'e4', ts: now + 300 }] })); assert.strictEqual(r2.sn, base + 2);
});
t('thresholds: first warning, repeated warning, review flag; wording never accuses', () => {
  const q = mkQuiz({ title: 'thr' }); const a = ok(api('x.start', S('Tia'), { quizId: q.id, ack: true, dev: 'a', tab: 'b' })); let r, lv = [];
  for (let i = 0; i < 6; i++) { r = ok(api('x.sync', S('Tia'), { attemptId: a.attemptId, sess: a.session, seq: i + 1, ev: [{ type: 'fs_exit', cid: 'f' + i, ts: Date.now() + i * 5000 }] })); lv.push(r.warn && !r.warn.repeat ? r.warn.level : 0); if (r.warn) assert.ok(!/cheat|misconduct|guilty/i.test(r.warn.msg)); }
  assert.deepStrictEqual(lv, [0, 1, 0, 2, 0, 3]);
});
t('the same event id is counted once (duplicate protection)', () => {
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 8, ev: [{ type: 'tab_hidden', cid: 'e1', ts: Date.now() }] })); assert.strictEqual(r.sn, base + 2);
});
t('students cannot invent server-only or unknown events', () => {
  const r = ok(api('x.sync', S('Tom'), { attemptId: P.attemptId, sess: P.session, seq: 9, ev: [{ type: 'multi_session', cid: 'x1' }, { type: 'sec_submit', cid: 'x2' }, { type: 'bogus', cid: 'x3' }, { type: 'blur', cid: 'bad id!' }] })); assert.strictEqual(r.sn, base + 2);
});
t('staff can see the event history; it is marked as records, not proof', () => {
  const r = ok(api('mon.events', T1, { attemptId: P.attemptId })); assert.ok(r.events.length >= 4); assert.ok(/not proof/.test(r.note)); assert.strictEqual(r.attempt.sneak, base + 2);
});
t('students cannot read monitoring or event data', () => { bad(api('mon.events', S('Tom'), { attemptId: P.attemptId }), 'forbidden'); bad(api('mon.live', S('Tom'), { quizId: Q1.id }), 'forbidden'); });
t('tester and unrelated teacher cannot see monitoring', () => { bad(api('mon.live', TST, { quizId: Q1.id }), 'forbidden'); bad(api('mon.live', T9, { quizId: Q1.id }), 'forbidden'); });
t('live monitor lists every student with status, progress, sneak count, connection', () => {
  const r = ok(api('mon.live', T1, { quizId: Q1.id })); const tom = r.rows.find(x => x.name === 'Tom'), uma = r.rows.find(x => x.name === 'Uma');
  assert.strictEqual(tom.status, 'active'); assert.strictEqual(tom.sn, base + 2); assert.ok(tom.wn >= 1); assert.strictEqual(tom.answered, 12); assert.strictEqual(tom.conn, 'online'); assert.ok(tom.left > 0 && tom.lastEv);
  assert.strictEqual(uma.status, 'notstarted'); assert.ok(r.summary.active >= 1 && r.rows.length === 6);
  assert.ok(!r.rows.some(x => x.name === 'Nine'));
});
t('teacher2 (invigilator) can open the monitor for her class', () => { ok(api('mon.live', T2, { quizId: Q1.id })); });

console.log('\n== submit, scoring, results ==');
let R1;
t('submit scores every type on the server; the client cannot send marks', () => {
  R1 = ok(api('x.submit', S('Tom'), { attemptId: P.attemptId, sess: P.session, ans: Object.assign({}, full), score: 999, total: 999 }));
  // all correct except the manual-marked short answer (4 marks pending)
  assert.strictEqual(R1.score, total - 4); assert.strictEqual(R1.total, total); assert.strictEqual(R1.pending, 1); assert.ok(R1.provisional); assert.strictEqual(R1.status, 'pending');
});
t('submitting twice is safe and returns the same result', () => {
  const r = ok(api('x.submit', S('Tom'), { attemptId: P.attemptId, sess: P.session, ans: {} })); assert.strictEqual(r.score, R1.score); assert.ok(r.dup);
  assert.strictEqual(ok(api('x.list', S('Tom'))).find(q => q.id === Q1.id).used, 1);
});
t('sneak count never changed the marks', () => { assert.strictEqual(R1.score, total - 4); });
t('manual evaluation: teacher sees the written answer, marks it, attempt completes', () => {
  const l = ok(api('eval.list', T1, { quizId: Q1.id })); assert.strictEqual(l.pending, 1); assert.strictEqual(l.list[0].items[0].max, 4);
  bad(api('eval.grade', T1, { attemptId: R1.attemptId, grades: { 9: 5 } }), 'bad');                // over the maximum
  bad(api('eval.grade', T1, { attemptId: R1.attemptId, grades: { 0: 1 } }), 'bad');                 // not a manual question
  const r = ok(api('eval.grade', T1, { attemptId: R1.attemptId, grades: { 9: 3.5 } })); assert.strictEqual(r.score, total - 4 + 3.5); assert.strictEqual(r.status, 'done');
  bad(api('eval.grade', T9, { attemptId: R1.attemptId, grades: { 9: 1 } }), 'forbidden');
  assert.strictEqual(ok(api('x.result', S('Tom'), { attemptId: R1.attemptId })).score, total - 0.5);
});
t('review shows answers in the original order with the student\'s own response', () => {
  const rv = ok(api('x.review', S('Tom'), { attemptId: R1.attemptId })); assert.strictEqual(rv.questions.length, 12);
  const first = rv.questions.find(q => q.q === 'Capital of India?'); assert.strictEqual(first.correct, 'New Delhi'); assert.strictEqual(first.yours, 'New Delhi'); assert.strictEqual(first.st, 'c'); assert.strictEqual(first.e, 'It is New Delhi.');
  assert.ok(rv.groups.length === 1);
});
t('attempt limit is enforced; a second attempt scores independently', () => {
  const P2 = ok(api('x.start', S('Tom'), { quizId: Q1.id, ack: true })); assert.notStrictEqual(P2.attemptId, P.attemptId);
  const r = ok(api('x.submit', S('Tom'), { attemptId: P2.attemptId, sess: P2.session, ans: {} })); assert.strictEqual(r.score, 0);
  bad(api('x.start', S('Tom'), { quizId: Q1.id, ack: true }), 'bad');
});
t('wrong answers, negative marking and partial marking', () => {
  const Pw = ok(api('x.start', S('Tia'), { quizId: Q1.id, ack: true })), ans = {};
  Pw.questions.forEach(q => { if (q.t === 'mcq' && q.q.startsWith('Capital')) ans[q.id] = q.o.indexOf('Mumbai'); if (q.t === 'msq') ans[q.id] = [q.o.indexOf('2')]; });
  const r = ok(api('x.submit', S('Tia'), { attemptId: Pw.attemptId, sess: Pw.session, ans }));
  assert.strictEqual(r.score, 1.5);       // -0.5 (wrong single choice) + 2 (half of 4 for one of two primes)
});
t('negative marking cannot take the total below zero', () => {
  const q = mkQuiz({ title: 'neg' }, { ro: false }); const Pn = ok(api('x.start', S('Uma'), { quizId: q.id, ack: true })); const ans = {};
  Pn.questions.forEach(x => { if (x.t === 'mcq') ans[x.id] = 0; });
  const r = ok(api('x.submit', S('Uma'), { attemptId: Pn.attemptId, sess: Pn.session, ans })); assert.ok(r.score >= 0);
});

console.log('\n== timer and automatic submission ==');
function ageAttempt(id, sec) { const k = 'A_' + id; const st = JSON.parse(m.cache[k]); st.end = Date.now() - sec * 1000; st.t0 -= 3600e3; m.cache[k] = JSON.stringify(st); }
t('after the time ends, sync stops accepting new answers and says so', () => {
  const q = mkQuiz({ title: 'timer', minutes: 5 }); const Pt = ok(api('x.start', S('Vik'), { quizId: q.id, ack: true }));
  ok(api('x.sync', S('Vik'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 1, ans: { 0: 0 } }));
  ageAttempt(Pt.attemptId, 10);
  const r = ok(api('x.sync', S('Vik'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 2, ans: { 0: 1, 1: [0] } })); assert.ok(r.ended);
  const s = ok(api('x.submit', S('Vik'), { attemptId: Pt.attemptId, sess: Pt.session, ans: { 0: 2 } }));      // within grace: counted, flagged late
  assert.ok(s.late);
});
t('long after the time ends the server submits whatever was saved (client answers ignored)', () => {
  const q = mkQuiz({ title: 'timer2', minutes: 5 }, { ro: false, rq: false }); const Pt = ok(api('x.start', S('Wes'), { quizId: q.id, ack: true }));
  const right = Pt.questions[0].o.indexOf('New Delhi');
  ok(api('x.sync', S('Wes'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 1, ans: { 0: right } }));
  ageAttempt(Pt.attemptId, 400);
  const s = ok(api('x.submit', S('Wes'), { attemptId: Pt.attemptId, sess: Pt.session, ans: { 2: 0, 3: 'Jupiter' } }));
  assert.ok(s.late && s.score === 2, 'score ' + s.score);
});
t('abandoned expired attempt is closed on the next visit and a new attempt may begin', () => {
  const q = mkQuiz({ title: 'timer3', minutes: 5, maxAttempts: 2 }); const Pt = ok(api('x.start', S('Xan'), { quizId: q.id, ack: true }));
  ageAttempt(Pt.attemptId, 500);
  const n = ok(api('x.start', S('Xan'), { quizId: q.id, ack: true })); assert.notStrictEqual(n.attemptId, Pt.attemptId);
  assert.strictEqual(ok(api('x.list', S('Xan'))).find(x => x.id === q.id).used, 1);
});
t('sync after the grace period auto-submits', () => {
  const q = mkQuiz({ title: 'timer4', minutes: 5 }); const Pt = ok(api('x.start', S('Uma'), { quizId: q.id, ack: true }));
  ageAttempt(Pt.attemptId, 500); const r = ok(api('x.sync', S('Uma'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 1 })); assert.ok(r.done && r.timeout);
});

console.log('\n== security policy: escalation and automatic submission ==');
t('"submit" policy ends the attempt at the maximum; "flag" only flags it', () => {
  const q = mkQuiz({ title: 'strict' }, { sec: { lvl: 'standard', w1: 1, w2: 2, max: 3, act: 'submit' } }); const Pt = ok(api('x.start', S('Tia'), { quizId: q.id, ack: true }));
  let last; for (let i = 0; i < 3; i++) last = ok(api('x.sync', S('Tia'), { attemptId: Pt.attemptId, sess: Pt.session, seq: i + 1, ev: [{ type: 'nav_away', cid: 'n' + i }] }));
  assert.ok(last.done && /automatically/.test(last.msg));
  const q2 = mkQuiz({ title: 'flag' }, { sec: { lvl: 'standard', w1: 1, w2: 2, max: 3, act: 'flag' } }); const P2 = ok(api('x.start', S('Tia'), { quizId: q2.id, ack: true }));
  for (let i = 0; i < 4; i++) last = ok(api('x.sync', S('Tia'), { attemptId: P2.attemptId, sess: P2.session, seq: i + 1, ev: [{ type: 'nav_away', cid: 'm' + i }] }));
  assert.ok(!last.done && last.wn === 3);
  const mon = ok(api('mon.live', T1, { quizId: q2.id })).rows.find(r => r.name === 'Tia'); assert.ok(mon.review, 'flagged for review');
});
t('low security counts only navigation and second sessions', () => {
  const q = mkQuiz({ title: 'low' }, { sec: { lvl: 'low' } }); const Pt = ok(api('x.start', S('Vik'), { quizId: q.id, ack: true }));
  const r = ok(api('x.sync', S('Vik'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 1, ev: [{ type: 'tab_hidden', cid: 'l1' }, { type: 'blur', cid: 'l2' }] })); assert.strictEqual(r.sn, 0);
});
t('practice quizzes are never monitored', () => {
  const q = mkQuiz({ title: 'prac', maxAttempts: 0 }, { mode: 'practice', sec: { lvl: 'high' } }); const Pt = ok(api('x.start', S('Vik'), { quizId: q.id, ack: true }));
  const r = ok(api('x.sync', S('Vik'), { attemptId: Pt.attemptId, sess: Pt.session, seq: 1, ev: [{ type: 'tab_hidden', cid: 'p1' }] })); assert.strictEqual(r.sn, 0);
});
t('a second device opening a running exam is recorded as a multiple-session event', () => {
  const q = mkQuiz({ title: 'multi' }); const a = ok(api('x.start', S('Wes'), { quizId: q.id, ack: true }));
  ok(api('x.sync', S('Wes'), { attemptId: a.attemptId, sess: a.session, seq: 1 })); const b = ok(api('x.start', S('Wes'), { quizId: q.id, ack: true }));
  const ev = ok(api('mon.events', T1, { attemptId: a.attemptId })); assert.ok(ev.events.some(e => e.type === 'multi_session'), j(ev.events.map(e => e.type)));
  assert.strictEqual(ok(api('x.sync', S('Wes'), { attemptId: b.attemptId, sess: b.session, seq: 1 })).sn, 1);
});

console.log('\n== result and answer release ==');
t('"after close" results stay hidden; no score leaks in any reply', () => {
  const q = mkQuiz({ title: 'closed-later', openTill: future(5) }, { result: 'afterClose', review: 'afterClose' }); const a = ok(api('x.start', S('Tom'), { quizId: q.id, ack: true }));
  const r = ok(api('x.submit', S('Tom'), { attemptId: a.attemptId, sess: a.session, ans: answerAll(a, QS) }));
  assert.ok(r.hidden && r.score === undefined && r.pct === undefined && r.correct === undefined);
  bad(api('x.review', S('Tom'), { attemptId: a.attemptId })); assert.strictEqual(ok(api('x.result', S('Tom'), { attemptId: a.attemptId })).hidden, true);
  const l = ok(api('x.list', S('Tom'))).find(x => x.id === q.id); assert.strictEqual(l.best, null);
  assert.ok(!/"score"/.test(j(ok(api('x.stats', S('Tom'))).exams.filter(e => e.title === q.title))));
});
t('teacher publishes results, then answers, separately; students see each only after that', () => {
  const q = mkQuiz({ title: 'manual-release' }, { result: 'manual', review: 'manual' }); const a = ok(api('x.start', S('Tom'), { quizId: q.id, ack: true }));
  const r = ok(api('x.submit', S('Tom'), { attemptId: a.attemptId, sess: a.session, ans: answerAll(a, QS) })); assert.ok(r.hidden);
  bad(api('quiz.release', S('Tom'), { id: q.id, results: true }), 'forbidden'); bad(api('quiz.release', T9, { id: q.id, results: true }), 'forbidden'); bad(api('quiz.release', T2, { id: q.id, results: true }), 'forbidden');
  ok(api('quiz.release', T1, { id: q.id, results: true }));
  const r2 = ok(api('x.result', S('Tom'), { attemptId: a.attemptId })); assert.ok(r2.score > 0 && !r2.canReview); bad(api('x.review', S('Tom'), { attemptId: a.attemptId }));
  ok(api('quiz.release', T1, { id: q.id, answers: true })); assert.ok(ok(api('x.review', S('Tom'), { attemptId: a.attemptId })).questions.length === 12);
});
t('changing questions is blocked once students have attempts; "make a copy" works', () => {
  const r = bad(api('quizzes.save', T1, { item: { id: Q1.id, cls: '10', subject: 'Maths', title: Q1.title, questions: [QS[0]] } }), 'locked'); assert.ok(/copy/.test(r.error));
  ok(api('quizzes.save', T1, { item: { id: Q1.id, cls: '10', subject: 'Maths', title: Q1.title + ' v', questions: QS, cfg: Q1.cfg } }));          // metadata only: allowed
  const c = ok(api('quiz.copy', T1, { id: Q1.id })); assert.ok(c.id && c.id !== Q1.id);
});
t('students never see unpublished or other-class quizzes', () => {
  const d = mkQuiz({ title: 'draft one', published: false }); assert.ok(!ok(api('x.list', S('Tom'))).some(x => x.id === d.id)); bad(api('x.info', S('Tom'), { quizId: d.id }), 'bad');
  const nine = ok(api('quizzes.save', T9, { item: { cls: '9', subject: 'Maths', title: 'nine only', published: true, questions: [QS[0]] } })); assert.ok(!ok(api('x.list', S('Tom'))).some(x => x.id === nine.id));
});
t('closed and not-yet-open quizzes cannot be started', () => {
  const c = mkQuiz({ title: 'old', openTill: '2020-01-01T00:00' }), u = mkQuiz({ title: 'later', openFrom: future(48) });
  bad(api('x.start', S('Tom'), { quizId: c.id, ack: true }), 'bad'); bad(api('x.start', S('Tom'), { quizId: u.id, ack: true }), 'bad');
});

console.log(`\n${pass} passed, ${fail} failed`);
module.exports = { m, api, ok, bad, t, S, A, T1, T2, T9, TST, DEV, QS, GROUPS, mkQuiz, stu, answerAll, future, j, counts: () => ({ pass, fail }) };
if (require.main === module) process.exit(fail ? 1 : 0);
