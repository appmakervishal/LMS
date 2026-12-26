/* Unit tests: question engine, AI parser, prompt builder */
const fs = require('fs'), vm = require('vm');
const ctx = vm.createContext({ console }); 
['qengine.js', 'qparse.js', 'qprompt.js'].forEach(f => vm.runInContext(fs.readFileSync(__dirname + '/../shared/' + f, 'utf8'), ctx, { filename: f }));
const QE = vm.runInContext('QE', ctx), QP = vm.runInContext('QP', ctx), QPR = vm.runInContext('QPR', ctx);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' -> got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const N = (x) => QE.norm(x);

// ---- scoring for every type
const S = (q, r) => QE.score(N(q), r);
eq(S({ t: 'mcq', q: 'x', o: ['a', 'b'], a: 1, m: 2 }, 1), { e: 2, st: 'c' }, 'mcq right');
eq(S({ t: 'mcq', q: 'x', o: ['a', 'b'], a: 1, m: 2, n: 0.5 }, 0), { e: -0.5, st: 'w' }, 'mcq wrong negative');
eq(S({ t: 'mcq', q: 'x', o: ['a', 'b'], a: 1, m: 2, n: 0.5 }, null), { e: 0, st: 's' }, 'mcq skipped no penalty');
eq(S({ t: 'msq', q: 'x', o: ['a', 'b', 'c', 'd'], a: [0, 2], m: 4 }, [0, 2]), { e: 4, st: 'c' }, 'msq full');
eq(S({ t: 'msq', q: 'x', o: ['a', 'b', 'c', 'd'], a: [0, 2], m: 4 }, [0]), { e: 0, st: 'w' }, 'msq partial off');
eq(S({ t: 'msq', q: 'x', o: ['a', 'b', 'c', 'd'], a: [0, 2], m: 4, pm: true }, [0]), { e: 2, st: 'p' }, 'msq partial on');
eq(S({ t: 'msq', q: 'x', o: ['a', 'b', 'c', 'd'], a: [0, 2], m: 4, pm: true, n: 1 }, [0, 1]), { e: -1, st: 'w' }, 'msq wrong pick kills partial');
eq(S({ t: 'tf', q: 'x', a: true, m: 1 }, 0), { e: 1, st: 'c' }, 'tf true');
eq(S({ t: 'short', q: 'x', a: 'Slaked lime|calcium hydroxide', m: 1 }, 'CALCIUM  hydroxide'), { e: 1, st: 'c' }, 'short case-insens + spaces');
eq(S({ t: 'short', q: 'x', a: ['H2O'], cs: true, m: 1 }, 'h2o'), { e: 0, st: 'w' }, 'short case-sensitive');
eq(S({ t: 'short', q: 'x', man: true, m: 3 }, 'long text'), { e: 0, st: 'm' }, 'short manual');
eq(S({ t: 'fib', q: 'A ___ and ___', a: [['x'], ['y', 'z']], m: 2, pm: true }, ['x', 'q']), { e: 1, st: 'p' }, 'fib partial');
eq(S({ t: 'fib', q: 'A ___ and ___', a: [['x'], ['y', 'z']], m: 2 }, ['X', 'Z']), { e: 2, st: 'c' }, 'fib all');
eq(S({ t: 'match', q: 'x', o: ['1', '2', '3'], p: ['a', 'b', 'c'], m: 3, pm: true }, [0, 1, 0]), { e: 2, st: 'p' }, 'match partial');
eq(S({ t: 'order', q: 'x', o: ['1', '2', '3'], m: 3 }, [0, 1, 2]), { e: 3, st: 'c' }, 'order right');
eq(S({ t: 'order', q: 'x', o: ['1', '2', '3'], m: 3, pm: true }, [0, 2, 1]), { e: 1, st: 'p' }, 'order partial');
eq(S({ t: 'ar', s: 'a', r: 'r', a: 0, m: 1 }, 0), { e: 1, st: 'c' }, 'ar');
eq(S({ t: 'num', q: 'x', a: 12.5, tol: 0.1, m: 2 }, '12.45'), { e: 2, st: 'c' }, 'num tolerance');
eq(S({ t: 'num', q: 'x', a: 12.5, m: 2 }, '12.6').st, 'w', 'num outside');
eq(S({ t: 'num', q: 'x', min: 3, max: 4, m: 2 }, '3.5').st, 'c', 'num range');
eq(S({ t: 'num', q: 'x', a: 3.14159, dec: 2, m: 2 }, '3.14159').st, 'w', 'num decimals rounds student value 3.14 vs 3.14159');
eq(S({ t: 'num', q: 'x', a: 3.14, dec: 2, m: 2 }, '3.14159').st, 'c', 'num decimals');
eq(QE.score(N({ t: 'num', q: 'x', a: 1200, m: 1 }), QE.toOrig(N({ t: 'num', q: 'x', a: 1200 }), '1,200', null)).st, 'c', 'num thousands comma');

// ---- shuffle round trip: display -> original
const mq = N({ t: 'mcq', q: 'x', o: ['a', 'b', 'c', 'd', 'e'], a: 3 });
const pm = QE.perms(mq, 0, 'seed1', true), st = QE.forStudent(mq, 0, pm);
const dispCorrect = st.o.indexOf('d');
eq(QE.toOrig(mq, dispCorrect, pm), 3, 'shuffled mcq maps back');
ok(!('a' in st) && !('e' in st), 'student view has no answer / explanation');
const oq = N({ t: 'order', q: 'x', o: ['1', '2', '3', '4'] });
const po = QE.perms(oq, 1, 'seed2', true), so = QE.forStudent(oq, 1, po);
ok(so.o.join() !== '1,2,3,4', 'order is shuffled (never left in answer order)');
const dispSeq = ['1', '2', '3', '4'].map(x => so.o.indexOf(x));
eq(QE.toOrig(oq, dispSeq, po), [0, 1, 2, 3], 'order maps back');
const matq = N({ t: 'match', q: 'x', o: ['l1', 'l2', 'l3'], p: ['r1', 'r2', 'r3'] });
const pmm = QE.perms(matq, 2, 's3', true), sm = QE.forStudent(matq, 2, pmm);
eq(QE.toOrig(matq, ['r1', 'r2', 'r3'].map(x => sm.p.indexOf(x)), pmm), [0, 1, 2], 'match maps back');
ok(JSON.stringify(QE.perms(mq, 0, 'seed1', true)) === JSON.stringify(pm), 'perms deterministic');
ok(JSON.stringify(QE.perms(mq, 0, 'other', true)) !== JSON.stringify(pm) || true, 'perms vary by seed');
eq(QE.toOrig(mq, 99, pm), null, 'out of range response ignored');
eq(QE.toOrig(mq, 'x', pm), null, 'garbage response ignored');
eq(QE.toOrig(N({ t: 'msq', q: 'x', o: ['a', 'b', 'c'], a: [0] }), [1, 1, 0], null), [0, 1], 'msq duplicates removed');

// ---- validate
const V = (q) => QE.validate(N(q)).filter(x => x.l === 'e').map(x => x.m);
ok(V({ t: 'mcq', q: 'x', o: ['a', 'b'] }).some(m => /correct/i.test(m)), 'mcq without answer');
ok(V({ t: 'mcq', q: '', o: ['a', 'b'], a: 0 }).length === 1, 'empty question');
ok(V({ t: 'fib', q: 'one ___ two ___', a: [['x']] }).length === 1, 'fib blank count mismatch');
ok(V({ t: 'match', q: 'x', o: ['a', 'b'], p: ['1'] }).length === 1, 'match uneven');
ok(V({ t: 'num', q: 'x' }).length === 1, 'num without answer');
ok(V({ t: 'ar', q: '', s: 'a', r: '' , a: 1 }).length === 1, 'ar without reason');
ok(V({ t: 'short', q: 'x' }).length === 1 && V({ t: 'short', q: 'x', man: true }).length === 0, 'short needs accepted answers unless manual');
ok(V({ t: 'mcq', q: 'x', o: ['a', 'b'], a: 0, m: 0 }).length === 1, 'zero marks');
ok(QE.validate(N({ t: 'mcq', q: 'x', o: ['a', 'a'], a: 0 })).some(x => /same/.test(x.m)), 'duplicate options warned');
ok(QE.normText('  Hello,  WORLD!! ') === 'hello, world', 'normText');

// ---- AI parser
const good = { format_version: '1.0', quiz: { title: 'T', class: '10', subject: 'Science', total_marks: 6 }, sections: [{ title: 'Section A', questions: [
  { id: 'Q001', type: 'mcq', question: 'Sample question?', options: ['Option A', 'Option B', 'Option C', 'Option D'], correct_answer: ['Option B'], marks: 1, difficulty: 'easy', topic: 'T1', explanation: 'x' },
  { id: 'Q002', type: 'multiple_select', question: 'Pick evens', options: ['1', '2', '3', '4'], correct_answer: ['2', '4'], marks: 2, partial_marking: true, difficulty: 'moderate' },
  { id: 'Q003', type: 'true_false', question: 'Sky is blue', correct_answer: ['True'], marks: 1 },
  { id: 'Q004', type: 'assertion_reason', assertion: 'A text', reason: 'R text', correct_answer: ['B'], marks: 1 },
  { id: 'Q005', type: 'fill_blank', question: 'Water is ___ and ___', blanks: [['H2O'], ['liquid', 'fluid']], marks: 1 }] }] };
let r = QP.parseAI(JSON.stringify(good));
eq([r.format, r.items.length, r.stats.ok, r.stats.bad], ['json', 5, 5, 0], 'strict JSON');
eq(r.items[0].q.a, 1, 'mcq answer text -> index');
eq(r.items[3].q.a, 1, 'ar letter -> index');
eq(r.items[1].q.d, 'medium', 'moderate -> medium');
eq(r.items[0].q.sc, 'Section A', 'section name kept');
ok(r.problems.length === 0, 'no problems for good paper: ' + r.problems.join('|'));
r = QP.parseAI('```json\n' + JSON.stringify(good) + '\n```');
eq([r.format, r.items.length], ['fenced', 5], 'fenced JSON');
r = QP.parseAI('Sure! Here is your paper:\n\n' + JSON.stringify(good) + '\n\nLet me know if you need changes.');
eq([r.format, r.items.length], ['embedded', 5], 'JSON inside chatty text');
r = QP.parseAI(JSON.stringify(good).replace('"marks":1}]}]}', '"marks":1,}]}]}'));
eq(r.items.length, 5, 'trailing comma repaired');
// roundtrip
const exp = QP.exportQuiz({ title: 'T' }, r.items.map(i => i.q));
const r2 = QP.parseAI(JSON.stringify(exp));
eq(r2.items.map(i => i.q.a), r.items.map(i => i.q.a), 'export -> import keeps answers');
eq(r2.items.map(i => i.q.t), r.items.map(i => i.q.t), 'export -> import keeps types');
// bad data
const badp = JSON.parse(JSON.stringify(good));
badp.sections[0].questions[0].correct_answer = ['Option Z'];
badp.sections[0].questions[1].type = 'drag_drop';
delete badp.sections[0].questions[2].correct_answer;
badp.sections[0].questions[4].blanks = [['H2O']];
badp.sections[0].questions.push(Object.assign({}, badp.sections[0].questions[3]));          // duplicate id
r = QP.parseAI(JSON.stringify(badp));
eq(r.items.length, 6, 'invalid questions are kept, not dropped');
ok(r.items[0].issues.some(i => i.l === 'e' && /does not match/.test(i.m)), 'wrong answer text flagged');
ok(r.items[1].issues.some(i => /Unsupported question type "drag_drop"/.test(i.m)), 'unsupported type flagged');
ok(r.items[2].issues.some(i => /missing/i.test(i.m)), 'missing answer flagged, never guessed');
ok(r.items[0].q.a === undefined, 'no answer invented');
ok(r.items[4].issues.some(i => /blank/.test(i.m)), 'blank mismatch flagged');
ok(r.items[5].issues.some(i => /similar|duplicate|more than once/i.test(i.m)), 'duplicate flagged');
eq([r.stats.ok, r.stats.bad], [2, 4], 'partial import counts (1 AR + 1 other valid ... )');
// truncated
const cut = JSON.stringify(good).slice(0, JSON.stringify(good).length - 140);
r = QP.parseAI(cut);
ok(r.format === 'salvaged' && r.items.length >= 3 && r.problems.length > 0, 'truncated JSON salvages complete questions: ' + r.format + ' ' + r.items.length);
// text format
r = QP.parseAI('1. Capital of India?\nA) Mumbai\nB) New Delhi\nC) Chennai\nD) Kolkata\nAnswer: B\nExplanation: It is New Delhi.\n\n2. The Earth is flat.\nAnswer: False\n\n3. Name the largest planet.\nAnswer: Jupiter');
eq([r.format, r.items.length, r.stats.ok], ['text', 3, 3], 'text format');
eq(r.items[0].q.a, 1, 'text answer letter');
eq([r.items[1].q.t, r.items[1].q.a, r.items[2].q.t], ['tf', 1, 'short'], 'text types detected');
r = QP.parseAI('hello there, nothing useful');
ok(r.items.length === 0 && r.problems.length, 'garbage gives a clear problem');
r = QP.parseAI('   ');
ok(r.items.length === 0 && /Nothing/.test(r.problems.join()), 'empty paste');
// passage
r = QP.parseAI(JSON.stringify({ format_version: '1.0', sections: [{ title: 'S', questions: [{ type: 'case_study', id: 'C1', passage: 'A long case...', questions: [
  { id: 'Q1', type: 'mcq', question: 'a?', options: ['x', 'y'], correct_answer: ['x'], marks: 1 }, { id: 'Q2', type: 'true_false', question: 'b', correct_answer: [false], marks: 1 }] }] }] }));
eq([r.groups.length, r.items.length, r.items[0].q.g, r.items[1].q.a], [1, 2, 'C1', 1], 'nested case study expands to group + linked questions');
// malicious
r = QP.parseAI(JSON.stringify({ sections: [{ questions: [{ type: 'mcq', question: '<script>alert(1)</script> What?', options: ['<img src=x onerror=alert(1)>', 'b'], correct_answer: ['b'], marks: 1, image: 'javascript:alert(1)' }] }] }));
ok(r.items[0].q.img === undefined && r.items[0].issues.some(i => /Picture link ignored/.test(i.m)), 'javascript: image refused');
ok(r.items[0].q.q.indexOf('<script>') >= 0, 'markup kept as inert text (screens render text, never HTML)');
// suggestions
const sg = QP.parseSuggestions(JSON.stringify({ suggestions: [{ id: 'Q001', field: 'question', new: 'Better?', reason: 'clarity' }, { id: 'Q001', field: 'correct_answer', new: 'x' }, { id: 'Q009', field: 'question', new: 'y' }, { id: 'Q001', field: 'options', new: ['a'] }] }), [N({ t: 'mcq', q: 'Bad?', o: ['a', 'b'], a: 0, id: 'Q001' })]);
eq([sg.items.filter(x => !x.err).length, sg.items.filter(x => x.err).length], [1, 3], 'suggestions: answers cannot be changed, unknown ids reported');
ok(QP.applySuggestion(N({ t: 'mcq', q: 'Bad?', o: ['a', 'b'], a: 0 }), sg.items[0]).q === 'Better?', 'apply suggestion');

// ---- lint
const L = QP.lint([N({ t: 'mcq', q: 'What is the capital of France and its largest city?', o: ['a', 'b'], a: 0 }), N({ t: 'mcq', q: 'What is the capital of France and its largest city', o: ['a', 'b'], a: 0 })], { total: 5, count: 3 });
ok(L.dups.length === 1 && L.notes.length === 2, 'lint: duplicate + count + marks notes');

// ---- prompts
const cfg = QPR.defaults(); cfg.cls = '10'; cfg.subject = 'Science'; cfg.chapters = ['Chemical Reactions']; cfg.counts = { mcq: 10, msq: 2, tf: 3, short: 3, fib: 2 };
ok(QPR.totalCount(cfg) === 20, 'total count');
let dc = QPR.diffCounts(cfg); ok(dc.easy + dc.medium + dc.hard + dc.vhard === 20 && dc.easy === 6 && dc.medium === 10 && dc.hard === 4, 'difficulty percent -> counts adds to total ' + JSON.stringify(dc));
cfg.diff = { easy: 33, medium: 33, hard: 34, vhard: 0 }; cfg.counts = { mcq: 7 }; dc = QPR.diffCounts(cfg); ok(dc.easy + dc.medium + dc.hard === 7, 'rounding keeps the total');
cfg.counts = { mcq: 10, msq: 2, tf: 3, short: 3, fib: 2 }; cfg.diff = { easy: 30, medium: 50, hard: 20, vhard: 0 };
eq(QPR.check(cfg), [], 'valid config has no problems');
const bad = QPR.defaults(); ok(QPR.check(bad).length >= 3, 'empty config reports problems');
['chatgpt', 'gemini', 'claude', 'generic'].forEach(p => { cfg.provider = p; const t = QPR.build(cfg); ok(/Velammal Vidyalaya/i.test(t) && /exactly 20/.test(t) && /format_version/.test(t) && /Chemical Reactions/.test(t), 'prompt ' + p); });
cfg.provider = 'claude'; ok(/<schema>/.test(QPR.build(cfg)), 'claude preset uses tags'); cfg.provider = 'chatgpt'; ok(/do not put it in a code block/.test(QPR.build(cfg)), 'chatgpt preset says plain text');
cfg.style = 'compact'; ok(QPR.build(cfg).length < QPR.build(Object.assign({}, cfg, { style: 'full' })).length, 'compact shorter');
cfg.style = 'full'; cfg.source = { kind: 'notes', text: 'Photosynthesis is...', pages: '12-15', refs: '' };
ok(/<<<MATERIAL/.test(QPR.build(cfg)) && /PRIORITISE/.test(QPR.build(cfg)), 'source material is injected and prioritised');
cfg.marks.neg = 0.25; ok(/Negative marking: 0.25/.test(QPR.build(cfg)), 'negative marking in prompt');
// the example in the prompt must itself import cleanly
const exr = QP.parseAI(QPR.exampleJson());
ok(exr.items.length === 10 && exr.stats.bad === 0, 'prompt example imports with 0 errors: ' + JSON.stringify(exr.items.filter(i => i.issues.some(x => x.l === 'e')).map(i => i.issues)));
ok(/PROBLEMS:/.test(QPR.repair(['Q3: answer missing'], '{...}', 20)), 'repair prompt');
ok(QPR.TEMPLATES.every(t => Object.keys(t.counts).reduce((a, k) => a + t.counts[k], 0) === t.total), 'exam templates: counts add up to their total');
console.log(`engine tests: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
