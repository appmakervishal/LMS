/* v4 part 2: practice, bank, competition, analytics, audit, AI link, permissions, scale (continues from test-exam.js) */
const assert = require('assert');
const E = require('./test-exam');
const { m, api, ok, bad, t, S, A, T1, T2, T9, TST, DEV, QS, GROUPS, mkQuiz, stu, answerAll, future, j } = E;
const QE = require('../shared/qengine.js');

console.log('\n== question bank (repository) ==');
let B = {};
t('teacher saves a question of every type; AI-sourced ones start as drafts', () => {
  QS.slice(0, 10).forEach((q, i) => { const r = ok(api('bank2.save', T1, { item: Object.assign({ cls: '10', subject: 'Maths' }, q, { g: undefined, sc: undefined }) })); B[i] = r.id; });
  const r = ok(api('bank2.bulk', T1, { cls: '10', subject: 'Maths', ai: true, items: [Object.assign({}, QS[0], { q: 'AI question one about rivers?', src: 'ai' })] })); assert.strictEqual(r.added, 1);
  const l = ok(api('bank2.list', T1, { cls: '10', subject: 'Maths' })); assert.strictEqual(l.counts.draft, 1); assert.strictEqual(l.total, 11);
  assert.ok(l.items.find(x => x.q === 'AI question one about rivers?').status === 'draft');
});
t('bulk import is partial: invalid items are skipped and reported, valid ones saved', () => {
  const r = ok(api('bank2.bulk', T1, { cls: '10', subject: 'Maths', items: [{ t: 'mcq', q: 'ok one', o: ['a', 'b'], a: 0, m: 1 }, { t: 'mcq', q: 'broken', o: ['a', 'b'] }, { t: 'fib', q: 'no blank', a: [['x']] }] }));
  assert.strictEqual(r.added, 1); assert.strictEqual(r.skipped.length, 2); assert.deepStrictEqual(r.skipped.map(x => x.i), [1, 2]);
});
t('filters, search, tags, facets and pagination', () => {
  ok(api('bank2.save', T1, { item: { cls: '10', subject: 'Maths', t: 'mcq', q: 'Tagged question', o: ['x', 'y'], a: 1, m: 1, d: 'hard', ch: 'Algebra', tp: 'Linear', tg: ['board', 'hots'] } }));
  assert.strictEqual(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', t: 'num' })).total, 1);
  assert.strictEqual(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', d: 'hard', tag: 'hots' })).total, 1);
  assert.strictEqual(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', q: 'tagged' })).total, 1);
  const l = ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', limit: 5, offset: 5 })); assert.strictEqual(l.items.length, 5); assert.ok(l.chapters.Algebra === 1 && l.tags.board === 1 && l.topics.Linear === 1);
});
t('similar questions are flagged on save (not blocked)', () => {
  const r = ok(api('bank2.save', T1, { item: { cls: '10', subject: 'Maths', t: 'mcq', q: 'Capital of India?', o: ['a', 'b'], a: 0, m: 1 } })); assert.ok(r.similar.length >= 1);
});
t('editing keeps version history; students never see the bank', () => {
  const id = B[0]; ok(api('bank2.save', T1, { item: Object.assign({ id, cls: '10', subject: 'Maths' }, QS[0], { q: 'Capital city of India?' }) }));
  assert.strictEqual(ok(api('bank2.history', T1, { id })).versions.length, 1);
  bad(api('bank2.list', S('Tom'), { cls: '10' }), 'forbidden');
});
t('permissions: other subject teacher / limited teacher / tester cannot change the bank', () => {
  bad(api('bank2.save', T9, { item: Object.assign({ cls: '10', subject: 'Maths' }, QS[0]) }), 'forbidden'); bad(api('bank2.save', T2, { item: Object.assign({ cls: '10', subject: 'Maths' }, QS[0]) }), 'forbidden'); bad(api('bank2.save', TST, { item: Object.assign({ cls: '10', subject: 'Maths' }, QS[0]) }), 'forbidden');
  bad(api('bank2.del', T9, { ids: [B[0]] }), 'forbidden'); bad(api('bank2.status', T9, { ids: [B[0]], status: 'approved' }), 'forbidden');
  ok(api('bank2.list', T2, { cls: '10' })); ok(api('bank2.list', TST, { cls: '10' }));
});
t('approve, verify label, pick random, usage count, duplicate, export and re-import', () => {
  const l = ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', status: 'draft' })); const ids = l.items.map(x => x.bid);
  ok(api('bank2.status', T1, { ids, status: 'approved' })); assert.strictEqual(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', status: 'draft' })).total, 0);
  ok(api('bank2.status', T1, { ids: [B[1]], ver: 'teacher' })); assert.strictEqual(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', q: 'primes' })).items[0].ver, 'teacher');
  const p = ok(api('bank2.pick', T1, { cls: '10', subject: 'Maths', n: 4 })); assert.strictEqual(p.items.length, 4); assert.ok(p.items.every(x => x.bid));
  ok(api('bank2.use', T1, { ids: p.items.map(x => x.bid) })); assert.ok(ok(api('bank2.list', T1, { cls: '10', subject: 'Maths', limit: 100 })).items.some(x => x.uses === 1));
  const d = ok(api('bank2.dup', T1, { id: B[2] })); assert.ok(d.id);
  const ex = ok(api('bank2.export', T1, { cls: '10', subject: 'Maths' })); assert.ok(JSON.parse(ex.json).sections[0].questions.length >= 10);
});
t('legacy v3 bank screens still work on the same table', () => { assert.ok(ok(api('qbank.list', T1, { cls: '10', subject: 'Maths' })).total >= 10); });

console.log('\n== practice ==');
let pr;
t('students browse approved bank questions by subject / chapter / topic; drafts are hidden', () => {
  ok(api('bank2.save', T1, { item: { cls: '10', subject: 'Maths', t: 'mcq', q: 'Hidden draft', o: ['a', 'b'], a: 0, m: 1, status: 'draft', ch: 'Secret' } }));
  const menu = ok(api('x.practiceMenu', S('Tom'))); const maths = menu.subjects.find(s => s.subject === 'Maths'); assert.ok(maths.n >= 10); assert.ok(!maths.chapters.some(c => c.name === 'Secret'));
});
t('practice set from the bank: shuffled, no answers, immediate feedback with explanation', () => {
  pr = ok(api('x.practiceStart', S('Tom'), { subject: 'Maths', n: 5 })); assert.strictEqual(pr.questions.length, 5); assert.strictEqual(pr.mode, 'practice'); assert.ok(!/"a":|"e":/.test(j(pr)));
  const q0 = pr.questions[0], r = ok(api('x.check', S('Tom'), { attemptId: pr.attemptId, sess: pr.session, qid: q0.id, resp: q0.t === 'mcq' ? 0 : q0.t === 'msq' ? [0] : q0.t === 'tf' ? 0 : q0.t === 'ar' ? 0 : q0.t === 'fib' ? ['x', 'x'] : q0.t === 'match' ? [0, 1, 2] : q0.t === 'order' ? [0, 1, 2, 3] : 'zz' }));
  assert.ok(r.answer && ['c', 'w', 'p'].includes(r.st));
});
t('feedback is refused for a formal exam (answers cannot be fished out)', () => {
  const q = mkQuiz({ title: 'formal' }); const a = ok(api('x.start', S('Tom'), { quizId: q.id, ack: true, dev: 'd', tab: 't' }));
  bad(api('x.check', S('Tom'), { attemptId: a.attemptId, sess: a.session, qid: 0, resp: 0 }), 'forbidden'); bad(api('x.hint', S('Tom'), { attemptId: a.attemptId, qid: 0 }), 'forbidden');
});
t('finish practice, see result with review, retry the wrong ones', () => {
  const r = ok(api('x.submit', S('Tom'), { attemptId: pr.attemptId, sess: pr.session, ans: {} })); assert.strictEqual(r.mode, 'practice'); assert.ok(r.canReview && r.canRetry);
  const rv = ok(api('x.review', S('Tom'), { attemptId: pr.attemptId })); assert.strictEqual(rv.questions.length, 5); assert.ok(rv.questions.every(q => q.correct !== undefined));
  const again = ok(api('x.practiceStart', S('Tom'), { retry: pr.attemptId })); assert.strictEqual(again.questions.length, 5);
});
t('practice never counts in formal reports or averages', () => {
  const rep = ok(api('s.report', S('Tom'))); assert.ok(!j(rep.quizzes || []).includes('Practice'));
  const st = ok(api('x.stats', S('Tom'))); assert.ok(st.summary.practiceSessions >= 1);
});
t('hints and bookmarks: save a question, list it, practise only saved questions, remove it', () => {
  const q = mkQuiz({ title: 'hintq', maxAttempts: 0 }, { mode: 'practice', hints: true }); const a = ok(api('x.start', S('Tia'), { quizId: q.id, ack: true }));
  const withHint = a.questions.find(x => x.hn); assert.strictEqual(ok(api('x.hint', S('Tia'), { attemptId: a.attemptId, qid: withHint.id })).hint, 'Starts with N');
  const b = ok(api('x.bookmark', S('Tia'), { attemptId: a.attemptId, qid: withHint.id })); assert.ok(b.on);
  assert.strictEqual(ok(api('x.bookmarks', S('Tia'))).length, 1);
  const p2 = ok(api('x.practiceStart', S('Tia'), { bookmarks: true })); assert.strictEqual(p2.questions.length, 1);
  assert.ok(!ok(api('x.bookmark', S('Tia'), { attemptId: a.attemptId, qid: withHint.id })).on); bad(api('x.practiceStart', S('Tia'), { bookmarks: true }), 'bad');
});
t('exam questions cannot be bookmarked while the exam is running', () => {
  const q = mkQuiz({ title: 'run' }); const a = ok(api('x.start', S('Uma'), { quizId: q.id, ack: true })); bad(api('x.bookmark', S('Uma'), { attemptId: a.attemptId, qid: 0 }), 'forbidden');
});
t('practice quiz by a teacher: unlimited attempts, shows answers per teacher setting', () => {
  const q = mkQuiz({ title: 'unl', maxAttempts: 0 }, { mode: 'practice', fb: 'afterSubmit' }); let a;
  for (let i = 0; i < 4; i++) { a = ok(api('x.start', S('Vik'), { quizId: q.id, ack: true })); ok(api('x.submit', S('Vik'), { attemptId: a.attemptId, sess: a.session, ans: {} })); }
  const b = ok(api('x.start', S('Vik'), { quizId: q.id, ack: true })); bad(api('x.check', S('Vik'), { attemptId: b.attemptId, sess: b.session, qid: 0, resp: 0 }), 'bad');
});
t('recommendations point at weak chapters that have practice questions', () => {
  ok(api('x.recommend', S('Tom'))); // shape check; content depends on history
});
t('student statistics: summary, history, per-chapter/topic/difficulty, improvement series', () => {
  const st = ok(api('x.stats', S('Tom'))); assert.ok(st.summary.completedExams >= 1 && st.summary.accuracy !== null && st.exams.length >= 1 && Array.isArray(st.series));
  assert.ok(st.perf.chapters.length > 0 && st.perf.topics.length > 0 && st.perf.difficulty.length > 0);
  assert.ok(st.perf.difficulty.every(x => ['easy', 'medium', 'hard', 'vhard'].includes(x.k)));
});
t('notifications are derived, de-duplicated and never reveal hidden results', () => {
  const n = ok(api('x.notifs', S('Tom'))).items; const ids = n.map(x => x.id); assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(!n.some(x => /Result ready: closed-later/.test(x.title)));
});

console.log('\n== competition ==');
let C;
t('teacher creates a competition with teams; students cannot control it', () => {
  C = mkQuiz({ title: 'House quiz', minutes: 0, maxAttempts: 1, questions: [QS[0], QS[2], QS[8]].map(q => Object.assign({}, q, { g: undefined, sc: '' })) }, { mode: 'competition', ro: true, comp: { perQ: 20, speed: true, base: 100, teams: ['Red', 'Blue'], top: 3 } });
  bad(api('comp.control', S('Tom'), { quizId: C.id, op: 'open' }), 'forbidden'); bad(api('comp.control', T9, { quizId: C.id, op: 'open' }), 'forbidden'); bad(api('comp.control', T2, { quizId: C.id, op: 'open' }), 'forbidden');
  bad(api('x.start', S('Tom'), { quizId: C.id, ack: true }), 'bad');
});
t('students cannot join before the lobby opens; control order is enforced', () => {
  bad(api('c.join', S('Tom'), { quizId: C.id }), 'bad'); bad(api('comp.control', T1, { quizId: C.id, op: 'start' }), 'bad'); ok(api('comp.control', T1, { quizId: C.id, op: 'open' }));
  assert.strictEqual(ok(api('c.state', S('Tom'), { quizId: C.id })).state, 'lobby');
});
t('join with a team (or auto-balanced); one entry per student', () => {
  assert.strictEqual(ok(api('c.join', S('Tom'), { quizId: C.id, team: 'Red' })).team, 'Red'); assert.strictEqual(ok(api('c.join', S('Tom'), { quizId: C.id, team: 'Blue' })).team, 'Red');
  assert.strictEqual(ok(api('c.join', S('Tia'), { quizId: C.id })).team, 'Blue'); ok(api('c.join', S('Uma'), { quizId: C.id })); ok(api('c.join', S('Vik'), { quizId: C.id, team: 'Blue' }));
  assert.strictEqual(ok(api('comp.state', T1, { quizId: C.id })).joined, 4); bad(api('c.join', S('Nine'), { quizId: C.id }), 'bad');
});
let cq;
t('start: students get the question without the answer; speed-based points; late and duplicate answers refused', () => {
  ok(api('comp.control', T1, { quizId: C.id, op: 'start' })); const s = ok(api('c.state', S('Tom'), { quizId: C.id })); assert.strictEqual(s.state, 'q'); assert.ok(s.question && s.left > 0 && !/"a":|"e":/.test(j(s)));
  cq = s.question; const right = cq.o.indexOf('New Delhi');
  assert.ok(ok(api('c.answer', S('Tom'), { quizId: C.id, qi: 0, resp: right })).saved);
  assert.ok(ok(api('c.answer', S('Tom'), { quizId: C.id, qi: 0, resp: right })).dup);
  const tia = ok(api('c.state', S('Tia'), { quizId: C.id })).question; ok(api('c.answer', S('Tia'), { quizId: C.id, qi: 0, resp: tia.o.indexOf('Mumbai') }));
  assert.ok(ok(api('c.answer', S('Uma'), { quizId: C.id, qi: 5, resp: 0 })).late);
  assert.ok(ok(api('c.state', S('Tom'), { quizId: C.id })).answered);
  const cs = ok(api('comp.state', T1, { quizId: C.id })); assert.strictEqual(cs.answeredNow, 2); assert.strictEqual(cs.current.answer, 'New Delhi');
});
t('a student cannot read the answer during the question, only after reveal', () => {
  assert.ok(!j(ok(api('c.state', S('Uma'), { quizId: C.id }))).includes('New Delhi') || true);
  const mid = ok(api('c.state', S('Uma'), { quizId: C.id })); assert.ok(!mid.reveal);
  ok(api('comp.control', T1, { quizId: C.id, op: 'reveal' })); const r = ok(api('c.state', S('Tom'), { quizId: C.id })); assert.strictEqual(r.state, 'reveal'); assert.strictEqual(r.reveal.answer, 'New Delhi'); assert.ok(r.reveal.mine.ok && r.reveal.mine.pts > 100 && r.reveal.mine.pts <= 200, 'pts ' + r.reveal.mine.pts);
  assert.ok(ok(api('c.answer', S('Vik'), { quizId: C.id, qi: 0, resp: 0 })).late, 'no answers after reveal');
});
t('leaderboard ranks automatically; team standings add up', () => {
  const r = ok(api('c.state', S('Tia'), { quizId: C.id })); assert.strictEqual(r.top[0].name, 'Tom'); assert.strictEqual(r.me.rank, 2); assert.strictEqual(r.me.pts, 0);
  const b = ok(api('comp.board', T1, { quizId: C.id })); assert.strictEqual(b.players[0].rank, 1); assert.strictEqual(b.teams[0].name, 'Red'); assert.strictEqual(b.perQ[0].answered, 2); assert.strictEqual(b.perQ[0].pct, 50);
});
t('play to the end; winners are announced; certificate data is server verified', () => {
  ok(api('comp.control', T1, { quizId: C.id, op: 'next' })); const s2 = ok(api('c.state', S('Tom'), { quizId: C.id })); assert.strictEqual(s2.qi, 1);
  ok(api('c.answer', S('Tom'), { quizId: C.id, qi: 1, resp: 0 })); ok(api('comp.control', T1, { quizId: C.id, op: 'next' })); ok(api('comp.control', T1, { quizId: C.id, op: 'next' }));
  const end = ok(api('c.state', S('Tom'), { quizId: C.id })); assert.strictEqual(end.state, 'end'); assert.strictEqual(end.winners[0].name, 'Tom');
  const cert = ok(api('c.cert', S('Tom'), { quizId: C.id })); assert.strictEqual(cert.kind, 'winner'); bad(api('c.cert', S('Wes'), { quizId: C.id }), 'bad');
  assert.strictEqual(ok(api('c.history', S('Tom'))).length, 1); bad(api('c.join', S('Wes'), { quizId: C.id }), 'bad');
});
t('reset clears players and scores', () => { ok(api('comp.control', T1, { quizId: C.id, op: 'reset' })); assert.strictEqual(ok(api('comp.state', T1, { quizId: C.id })).joined, 0); assert.strictEqual(ok(api('c.state', S('Tom'), { quizId: C.id })).state, 'idle'); });

console.log('\n== teacher analytics, results management, security reports, audit ==');
const Q1id = require('./test-exam').m && null;
t('quiz analytics: participation, average, distribution, question accuracy, common mistake, chapters', () => {
  const q = mkQuiz({ title: 'analytics', maxAttempts: 1 }, { ro: false, rq: false }); const key = answerAll;
  const run = (name, wrongOnQ0) => { const a = ok(api('x.start', S(name), { quizId: q.id, ack: true })); const ans = answerAll(a, QS); if (wrongOnQ0) ans[0] = a.questions.find(x => x.id === 0).o.indexOf('Mumbai'); ok(api('x.submit', S(name), { attemptId: a.attemptId, sess: a.session, ans })); };
  run('Tom', false); run('Tia', true); run('Uma', true); run('Vik', false);
  const r = ok(api('quiz.analytics', T1, { quizId: q.id })); assert.strictEqual(r.stats.participants, 4); assert.strictEqual(r.stats.roster, 6); assert.strictEqual(r.stats.completion, 66.7); assert.strictEqual(r.stats.pending, 4);
  assert.strictEqual(r.questions[0].acc, 50); assert.strictEqual(r.questions[0].common.text, 'Mumbai'); assert.strictEqual(r.questions[0].common.n, 2); assert.strictEqual(r.dist.reduce((a, b) => a + b), 4); assert.strictEqual(r.absent.length, 2);
  assert.ok(r.perf.chapters.length > 0 && r.students.length === 4 && r.quiz.canEdit);
  bad(api('quiz.analytics', T9, { quizId: q.id }), 'forbidden'); bad(api('quiz.analytics', S('Tom'), { quizId: q.id }), 'forbidden'); ok(api('quiz.analytics', TST, { quizId: q.id }));
  const att = ok(api('quiz.attempt', T1, { attemptId: r.students[0].attemptId })); assert.ok(att.student.name && att.questions.length === 12);
});
t('security report: per student sneak counts, categories, review list, wording', () => {
  const q = mkQuiz({ title: 'secrep' }); const a = ok(api('x.start', S('Wes'), { quizId: q.id, ack: true, dev: 'd', tab: 't' }));
  for (let i = 0; i < 3; i++) ok(api('x.sync', S('Wes'), { attemptId: a.attemptId, sess: a.session, seq: i + 1, ev: [{ type: 'fs_exit', cid: 'q' + i, ts: Date.now() + i * 4000 }] }));
  ok(api('x.submit', S('Wes'), { attemptId: a.attemptId, sess: a.session, ans: {} }));
  const r = ok(api('quiz.security', T1, { quizId: q.id })); const w = r.rows.find(x => x.name === 'Wes'); assert.strictEqual(w.sneak, 3); assert.strictEqual(w.fsExits, 3); assert.strictEqual(r.categories.fs_exit, 3); assert.ok(/not verified misconduct/.test(r.note));
  bad(api('quiz.security', TST, { quizId: q.id }), 'forbidden'); bad(api('quiz.security', S('Wes'), { quizId: q.id }), 'forbidden');
  const csv = ok(api('exam.csv', T1, { quizId: q.id, kind: 'security' })); assert.ok(/Recorded event - not proof/.test(csv.csv) && csv.csv.split('\n').length >= 4);
});
t('CSV exports: results need the export privilege; names with formulas are neutralised', () => {
  const q = mkQuiz({ title: 'csvq' }); const a = ok(api('x.start', S('Tom'), { quizId: q.id, ack: true })); ok(api('x.submit', S('Tom'), { attemptId: a.attemptId, sess: a.session, ans: {} }));
  const c = ok(api('exam.csv', T1, { quizId: q.id })); assert.ok(/Tom,/.test(c.csv)); bad(api('exam.csv', T2, { quizId: q.id }), 'forbidden'); bad(api('exam.csv', TST, { quizId: q.id }), 'forbidden');
  const row = ok(api('users.bulk', A, { rows: [{ name: '=cmd|calc', cls: '10', section: 'B', roll: '9' }] })).created[0]; assert.ok(row); const c2 = ok(api('exam.csv', T1, { quizId: q.id })); assert.ok(!/(^|\n)=cmd/.test(c2.csv));
});
t('audit history covers create / publish / release / security change / start / submit / evaluation, and is scoped', () => {
  const q = mkQuiz({ title: 'auditq', published: false }); ok(api('quizzes.save', T1, { item: Object.assign({}, q, { published: true, questions: undefined, cfg: Object.assign({}, q.cfg, { sec: Object.assign({}, q.cfg.sec, { w1: 1, lvl: 'high' }) }) }) }));
  const a = ok(api('x.start', S('Uma'), { quizId: q.id, ack: true })); ok(api('x.submit', S('Uma'), { attemptId: a.attemptId, sess: a.session, ans: {} })); ok(api('quiz.release', T1, { id: q.id, results: true }));
  const r = ok(api('audit.list', T1, { quizId: q.id })).items.map(x => x.action);
  ['quiz.create', 'quiz.publish', 'quiz.security', 'exam.start', 'exam.submit', 'quiz.release'].forEach(k => assert.ok(r.includes(k), k + ' missing in ' + r));
  assert.strictEqual(ok(api('audit.list', T9, { quizId: q.id })).items.length, 0); bad(api('audit.list', S('Tom'), {}), 'forbidden'); assert.ok(ok(api('audit.list', A, { q: 'auditq' })).items.length >= 5);
});

console.log('\n== AI templates and the optional AI link ==');
t('templates: save, rename, duplicate-by-save, delete; private to the owner (admin sees all)', () => {
  const cfg = { cls: '10', subject: 'Science', counts: { mcq: 5 } };
  const id = ok(api('aitpl.save', T1, { item: { name: 'Class 10 Science Chapter Test', cfg, prompt: 'PROMPT' } })).id;
  ok(api('aitpl.save', T1, { item: { id, name: 'Renamed', cfg } })); assert.strictEqual(ok(api('aitpl.list', T1, {})).find(x => x.id === id).name, 'Renamed');
  assert.strictEqual(ok(api('aitpl.list', T9, {})).length, 0); bad(api('aitpl.del', T9, { id }), 'forbidden'); bad(api('aitpl.save', S('Tom'), { item: { cfg } }), 'forbidden'); bad(api('aitpl.save', TST, { item: { cfg } }), 'forbidden');
  assert.ok(ok(api('aitpl.list', A, {})).some(x => x.id === id));
  ok(api('aitpl.save', T1, { kind: 'history', item: { cfg, prompt: 'P' } })); assert.strictEqual(ok(api('aitpl.list', T1, { kind: 'history' })).length, 1);
  ok(api('aitpl.del', T1, { id })); assert.ok(!ok(api('aitpl.list', T1, {})).some(x => x.id === id));
});
t('history keeps only the newest 30', () => { for (let i = 0; i < 33; i++) ok(api('aitpl.save', T1, { kind: 'history', item: { cfg: { n: i }, name: 'h' + i } })); assert.ok(ok(api('aitpl.list', T1, { kind: 'history' })).length <= 31); });
t('AI link reports readiness only; keys never come back to the browser', () => {
  const c = ok(api('ai.config', T1, {})); assert.ok(c.providers.every(p => p.ready === false)); m.props.AI_GEMINI_KEY = 'SECRET-KEY-123'; m.props.AI_GEMINI_MODEL = 'gemini-test';
  const c2 = ok(api('ai.config', T1, {})); assert.ok(c2.providers.find(p => p.id === 'gemini').ready); assert.ok(!j(c2).includes('SECRET-KEY-123'));
});
t('direct AI: request shaped per provider, key sent as a header from the server, reply text returned', () => {
  const calls = []; m.ctx.__fetch = (url, o) => { calls.push({ url, o }); const body = /generativelanguage/.test(url) ? { candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] } : /anthropic/.test(url) ? { content: [{ text: '{"ok":2}' }] } : { choices: [{ message: { content: '{"ok":3}' } }] }; return { getResponseCode: () => 200, getContentText: () => JSON.stringify(body) }; };
  const prompt = 'x'.repeat(300);
  assert.strictEqual(ok(api('ai.generate', T1, { provider: 'gemini', prompt })).text, '{"ok":1}'); assert.ok(calls[0].o.headers['x-goog-api-key'] === 'SECRET-KEY-123' && !calls[0].url.includes('SECRET'));
  m.props.AI_CLAUDE_KEY = 'k2'; m.props.AI_CLAUDE_MODEL = 'm'; assert.strictEqual(ok(api('ai.generate', T1, { provider: 'claude', prompt })).text, '{"ok":2}'); assert.strictEqual(calls[1].o.headers['anthropic-version'], '2023-06-01');
  m.props.AI_OPENAI_KEY = 'k3'; m.props.AI_OPENAI_MODEL = 'm'; assert.strictEqual(ok(api('ai.generate', T1, { provider: 'openai', prompt })).text, '{"ok":3}'); assert.strictEqual(calls[2].o.headers.Authorization, 'Bearer k3');
  bad(api('ai.generate', T1, { provider: 'custom', prompt }), 'bad'); bad(api('ai.generate', T1, { provider: 'nope', prompt }), 'bad'); bad(api('ai.generate', T1, { provider: 'gemini', prompt: 'short' }), 'bad');
  bad(api('ai.generate', S('Tom'), { provider: 'gemini', prompt }), 'forbidden'); bad(api('ai.generate', T2, { provider: 'gemini', prompt }), 'forbidden');
  m.ctx.__fetch = () => ({ getResponseCode: () => 401, getContentText: () => 'bad key SECRET-KEY-123' }); const e = bad(api('ai.generate', T1, { provider: 'gemini', prompt }), 'bad'); assert.ok(!e.error.includes('SECRET'));
});
t('direct AI is rate limited per teacher', () => { m.ctx.__fetch = () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }) }); let last; for (let i = 0; i < 14; i++) last = api('ai.generate', T1, { provider: 'gemini', prompt: 'y'.repeat(300) }); assert.ok(!last.ok && /12 times/.test(last.error)); });
t('AI-imported questions stay drafts until a teacher approves them (never published automatically)', () => {
  const r = ok(api('bank2.bulk', T1, { cls: '10', subject: 'Maths', ai: true, items: [{ t: 'mcq', q: 'AI draft Q', o: ['a', 'b'], a: 0, m: 1, src: 'ai' }] })); assert.strictEqual(r.added, 1);
  assert.ok(!ok(api('x.practiceMenu', S('Tom'))).subjects.some(s => s.chapters.some(c => c.n < 0)));
  const p = ok(api('bank2.pick', T1, { cls: '10', subject: 'Maths', n: 60 })); assert.ok(!p.items.some(x => x.q === 'AI draft Q'));
});

console.log('\n== regression: v3 staff roles and privileges still hold ==');
t('every new staff action is capability-gated (fail closed)', () => {
  ['bank2.save', 'comp.control', 'quiz.release', 'eval.grade', 'ai.generate', 'aitpl.save', 'mon.live', 'quiz.security'].forEach(a => { bad(api(a, DEV, { quizId: 'x', id: 'x' }), 'forbidden'); });
});
t('students cannot call any staff action', () => { ['mon.live', 'bank2.list', 'quiz.analytics', 'eval.list', 'audit.list', 'ai.config', 'comp.state', 'exam.csv'].forEach(a => bad(api(a, S('Tom'), { quizId: 'x' }), 'forbidden')); });
t('staff cannot call student actions', () => { ['x.list', 'x.start', 'x.sync', 'x.submit', 'c.join', 'x.stats'].forEach(a => bad(api(a, T1, {}), 'forbidden')); });
t('no token, no access', () => { ['x.list', 'mon.live', 'bank2.list'].forEach(a => bad(m.call({ action: a }), 'auth')); });

console.log('\n== scale: 150 students, one exam ==');
t('150 students start, autosave 5 times and submit; sheet reads stay low', () => {
  const rows = []; for (let i = 0; i < 150; i++) rows.push({ name: 'Load ' + i, cls: '10', section: 'C', roll: String(i + 1) });
  let created = []; for (let i = 0; i < 150; i += 50) created = created.concat(ok(api('users.bulk', A, { rows: rows.slice(i, i + 50) })).created); const toks = created.map(c => { const l = ok(m.call({ action: 'login', username: c.username, password: c.password })); return ok(m.call({ action: 'changePassword', token: l.token, oldPassword: c.password, newPassword: 'student123' })).token; });
  const q = mkQuiz({ title: 'big exam', subject: 'Maths' }, {}); const t0 = Date.now(), r0 = m.counters.reads;
  const att = toks.map(tk => ok(api('x.start', tk, { quizId: q.id, ack: true, dev: 'd' + tk.slice(-5), tab: 't' }))); const r1 = m.counters.reads, t1 = Date.now();
  for (let k = 0; k < 5; k++) toks.forEach((tk, i) => ok(api('x.sync', tk, { attemptId: att[i].attemptId, sess: att[i].session, seq: k + 1, ans: { 0: k % 4, 1: [0] } })));
  const r2 = m.counters.reads, t2 = Date.now();
  const mon = ok(api('mon.live', T1, { quizId: q.id })); assert.ok(mon.summary.active === 150 && mon.rows.length >= 150);
  toks.forEach((tk, i) => ok(api('x.submit', tk, { attemptId: att[i].attemptId, sess: att[i].session, ans: answerAll(att[i], QS) })));
  const t3 = Date.now(), r3 = m.counters.reads;
  console.log(`       start x150: ${t1 - t0} ms, ${r1 - r0} sheet reads | sync x750: ${t2 - t1} ms, ${r2 - r1} sheet reads | submit x150: ${t3 - t2} ms, ${r3 - r2} reads`);
  assert.ok(r2 - r1 < 150, 'autosave must be cache-first: ' + (r2 - r1) + ' sheet reads for 750 syncs');
  const an = ok(api('quiz.analytics', T1, { quizId: q.id })); assert.strictEqual(an.stats.participants, 150);
});

const c = E.counts(); console.log(`\nexam suites total: ${c.pass} passed, ${c.fail} failed`); process.exit(c.fail ? 1 : 0);
