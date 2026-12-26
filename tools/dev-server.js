/* Dev/test server: seeded mock GAS API (:8787) + student site (:8788) + admin UI in browser mode (:8789)
   node dev-server.js  -> writes creds to tools/.creds.json */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { create } = require('./gas-mock');

const root = path.join(__dirname, '..');
const m = create();
m.run('setup');
const setupPw = m.logs.join('\n').match(/password: (\S+)/)[1];
const call = (a, tok, p) => { const r = m.call(Object.assign({ action: a, token: tok }, p || {})); if (!r.ok) throw new Error(a + ': ' + r.error); return r.data; };

// ---- seed ----
let adm = m.call({ action: 'login', username: 'admin', password: setupPw }).data;
adm.token = call('changePassword', adm.token, { oldPassword: setupPw, newPassword: 'Admin@12345' }).token;
const A = adm.token;
const names = ['Arun Kumar', 'Bala Murugan', 'Chitra Devi', 'Divya Bharathi', 'Elango R', 'Fathima Banu', 'Gokul Raj', 'Harini S', 'Imran Khan', 'Janani M'];
const stu = call('users.bulk', A, { rows: names.map((n, i) => ({ name: n, cls: '10', section: 'A', roll: String(i + 1) })).concat([{ name: 'Kavin P', cls: '9', section: 'B', roll: '1' }]) });
const teacher = call('users.save', A, { user: { role: 'teacher1', name: 'Mrs. Revathi', username: 'revathi', password: 'Temp@12345',
  homeroom: '10;3', teaches: ['Maths', 'Science', 'English', 'Social Science', 'Tamil'].map(x => '10:' + x).concat(['3:EVS', '3:Maths', '3:Art', '3:English']).join(';') } });
call('users.save', A, { user: { role: 'hm', name: 'Mr. Selvam (HM)', username: 'hmsec', password: 'Temp@12345', scope: 'secondary', desig: 'HM' } });
call('users.save', A, { user: { role: 'hm', name: 'Mrs. Latha (AHM)', username: 'ahm', password: 'Temp@12345', scope: 'both', desig: 'AHM' } });
call('users.save', A, { user: { role: 'teacher2', name: 'Mr. Kumar', username: 'kumar', password: 'Temp@12345', homeroom: '', teaches: '10:Maths;10:Science' } });
call('users.save', A, { user: { role: 'developer', name: 'Dev Anand', username: 'devanand', password: 'Temp@12345' } });
call('users.save', A, { user: { role: 'tester', name: 'Tester Priya', username: 'tester1', password: 'Temp@12345' } });
['Maths', 'Science', 'English', 'Social Science', 'Tamil'].forEach(n => call('subjects.save', A, { item: { cls: '10', name: n } }));
[['revathi', 'teacher123'], ['hmsec', 'hmpass1234'], ['ahm', 'ahmpass1234'], ['kumar', 'kumar12345'], ['devanand', 'dev123456'], ['tester1', 'tester1234']].forEach(([u, pw]) => {
  const l = m.call({ action: 'login', username: u, password: 'Temp@12345' }).data; call('changePassword', l.token, { oldPassword: 'Temp@12345', newPassword: pw });
});
const T = m.call({ action: 'login', username: 'revathi', password: 'teacher123' }).data.token;
call('materials.save', T, { item: { cls: '10', subject: 'Maths', title: 'Real Numbers - Euclid division lemma', kind: 'note', body: 'Euclid\'s division lemma: a = bq + r, 0 <= r < b.\nVideo: https://www.youtube.com/watch?v=abc123' } });
call('materials.save', T, { item: { cls: '10', subject: 'Science', title: 'Chemical Reactions - worksheet', kind: 'pdf', url: 'https://drive.google.com/file/d/example/view' } });
call('materials.save', T, { item: { cls: '10', subject: 'English', title: 'A Letter to God - summary video', kind: 'video', url: 'https://youtu.be/example' } });
const soon = new Date(Date.now() + 20 * 3600e3), past = new Date(Date.now() - 30 * 3600e3);
const f = (d) => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const a1 = call('assignments.save', T, { item: { cls: '10', subject: 'Maths', title: 'Exercise 1.1 - problems 1 to 5', body: 'Solve in your notebook and upload a photo.', due: f(soon), maxMarks: 10 } });
const a2 = call('assignments.save', T, { item: { cls: '10', subject: 'Science', title: 'Balance the equations', body: 'Worksheet attached.', due: f(past), maxMarks: 20 } });
call('assignments.save', T, { item: { cls: '10', subject: 'English', title: 'Write a diary entry', due: f(new Date(Date.now() + 5 * 86400e3)), maxMarks: 15 } });
const Q = [
  { t: 'mcq', q: 'What is the HCF of 12 and 18?', o: ['2', '3', '6', '9'], a: 2, e: 'The largest number dividing both is 6.' },
  { t: 'mcq', q: 'Which of these is an irrational number?', o: ['0.5', 'sqrt(2)', '22/7', '3'], a: 1 },
  { t: 'mcq', q: 'sqrt(49) equals', o: ['6', '7', '8', '9'], a: 1 },
  { t: 'short', q: 'Write the next prime after 7', a: '11' },
  { t: 'mcq', q: 'Every composite number can be expressed as a product of', o: ['Primes', 'Evens', 'Odds', 'Squares'], a: 0 }];
call('quizzes.save', T, { item: { cls: '10', subject: 'Maths', title: 'Real Numbers - Quick Check', minutes: 10, questions: Q, maxAttempts: 2, showAnswers: true, shuffle: true, published: true } });
call('quizzes.save', T, { item: { cls: '10', subject: 'Science', title: 'Old quiz (closed)', openTill: '2020-01-01T00:00', questions: Q, published: true } });
call('announcements.save', A, { item: { cls: 'ALL', title: 'Half-yearly exam timetable released', body: 'Exams begin on 5 January. Details: https://example.com/timetable', pinned: true } });
call('announcements.save', T, { item: { cls: '10', title: 'Maths extra class', body: 'Saturday 9 AM in Room 10A.' } });
const dayN = new Date().toLocaleDateString('en-US', { weekday: 'short' });
['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach((d, di) => ['Maths', 'Science', 'English', 'Tamil'].forEach((s, i) => { call('timetable.save', A, { item: { cls: '10', section: 'A', day: d, period: i + 1, start: String(9 + i).padStart(2, '0') + ':00', end: String(9 + i).padStart(2, '0') + ':45', subject: s, teacher: 'Mrs. Revathi' } }); }));
const g = call('attendance.get', T, { date: '2026-12-01', cls: '10', section: 'A' });
for (let d = 1; d <= 18; d++) {
  const date = '2026-12-' + String(d).padStart(2, '0');
  call('attendance.save', T, { date, records: g.students.map((s, i) => ({ studentId: s.id, status: (i === 0 && d % 5 === 0) ? 'A' : (i === 0 && d % 7 === 0) ? 'L' : 'P' })) });
}
const sh = call('marks.sheet', T, { cls: '10', section: 'A', exam: 'Unit Test 1', subject: 'Maths' });
['Maths', 'Science', 'English'].forEach((s, si) => call('marks.save', T, { cls: '10', exam: 'Unit Test 1', subject: s, max: 50, date: '2026-11-20', records: sh.students.map((x, i) => ({ studentId: x.id, marks: 30 + ((i * 7 + si * 3) % 20) })) }));
// first student: a graded submission
const first = stu.created[0];
const S1 = m.call({ action: 'login', username: first.username, password: first.password }).data;
const stoken = call('changePassword', S1.token, { oldPassword: first.password, newPassword: 'student123' }).token;
call('s.submit', stoken, { assignmentId: a2.id, text: 'Balanced all 8 equations.', url: 'https://drive.google.com/file/d/mine/view', fileName: 'sheet.pdf' });
const sub = call('submissions.list', T, { assignmentId: a2.id }).students.find(s => s.sub).sub;
call('submissions.grade', T, { id: sub.id, marks: 18, feedback: 'Well done. Check equation 6 again.' });
const others = stu.created.slice(1, 5).map(c => { const l = m.call({ action: 'login', username: c.username, password: c.password }).data; const tk = call('changePassword', l.token, { oldPassword: c.password, newPassword: 'student123' }).token; call('s.submit', tk, { assignmentId: a1.id, text: 'My answers for ' + c.name }); return c; });

const creds = { admin: { username: 'admin', password: 'Admin@12345' }, teacher: { username: 'revathi', password: 'teacher123' }, hm: { username: 'hmsec', password: 'hmpass1234' }, ahm: { username: 'ahm', password: 'ahmpass1234' }, teacher2: { username: 'kumar', password: 'kumar12345' }, developer: { username: 'devanand', password: 'dev123456' }, tester: { username: 'tester1', password: 'tester1234' }, student: { username: first.username, password: 'student123', name: first.name }, fresh: stu.created[9], all: stu.created.map(c => c.username) };
// ---- primary (junior) seed + v2 features ----
const jr = call('users.bulk', A, { rows: [{ name: 'Meena S', cls: '3', section: 'A', roll: '1', guardian: 'Mr Suresh', phone: '9000000001' }, { name: 'Kavin T', cls: '3', section: 'A', roll: '2' }] }).created;
['Maths', 'English', 'EVS', 'Art'].forEach(n => call('subjects.save', A, { item: { cls: '3', name: n } }));
call('materials.save', T, { item: { cls: '3', subject: 'EVS', title: 'Parts of a plant - story', kind: 'note', body: 'Roots, stem, leaves and flowers. Leaves make food for the plant.' } });
call('materials.save', T, { item: { cls: '3', subject: 'Maths', title: 'Counting rhyme video', kind: 'video', url: 'https://youtu.be/example' } });
call('assignments.save', T, { item: { cls: '3', subject: 'Art', title: 'Draw your favourite fruit', body: 'Colour it and upload a photo.', due: f(new Date(Date.now() + 3 * 86400e3)), maxMarks: 10 } });
call('quizzes.save', T, { item: { cls: '3', subject: 'EVS', title: 'Plants - fun quiz', minutes: 0, published: true, showAnswers: true, shuffle: true, maxAttempts: 3, questions: [
  { t: 'mcq', q: 'Which part of a plant makes food?', o: ['Root', 'Leaf', 'Stem', 'Seed'], a: 1, e: 'Leaves make food using sunlight.' },
  { t: 'short', q: 'What do plants need to grow? (one word: water, air, ...)', a: 'water|sunlight|air' }] } });
call('announcements.save', T, { item: { cls: '3', title: 'Bring crayons tomorrow', body: 'Art period - please bring crayons.' } });
call('assignments.save', T, { item: { cls: '10', subject: 'English', title: 'Essay: My school', body: 'Write 200 words.', due: f(new Date(Date.now() + 6 * 86400e3)), rubric: [{ c: 'Content', m: 5 }, { c: 'Grammar', m: 3 }, { c: 'Neatness', m: 2 }] } });
const bankQs = []; for (let i = 1; i <= 8; i++) bankQs.push({ cls: '10', subject: 'Maths', chapter: i <= 4 ? 'Real Numbers' : 'Polynomials', level: i % 2 ? 'easy' : 'medium', t: 'mcq', q: 'Bank question ' + i + ': what is ' + i + ' + ' + i + '?', o: [String(i), String(2 * i), String(3 * i), String(4 * i)], a: 1 });
call('qbank.save', T, { items: bankQs });
// ---- v4 exam content ----
call('quizzes.save', T, { item: { cls: '10', subject: 'Maths', title: 'Unit Test - all question types', minutes: 30, maxAttempts: 2, published: true,
  questions: [
    { t: 'mcq', q: 'Capital of India?', o: ['Mumbai', 'New Delhi', 'Chennai', 'Kolkata'], a: 1, m: 1, sc: 'Section A', e: 'New Delhi is the capital.', ch: 'Civics', d: 'easy' },
    { t: 'msq', q: 'Select the prime numbers', o: ['2', '4', '5', '9'], a: [0, 2], m: 2, n: 0.5, pm: true, sc: 'Section A', ch: 'Real Numbers' },
    { t: 'tf', q: 'The sun rises in the west.', a: 1, m: 1, sc: 'Section A' },
    { t: 'fib', q: 'The HCF of 12 and 18 is ___ and the LCM is ___.', a: [['6'], ['36']], m: 2, sc: 'Section A', ch: 'Real Numbers' },
    { t: 'match', q: 'Match the shape with its sides', o: ['Triangle', 'Square', 'Pentagon'], p: ['3', '4', '5'], a: [0, 1, 2], m: 3, sc: 'Section B' },
    { t: 'order', q: 'Arrange in ascending order', o: ['1', '3', '5', '7'], a: [0, 1, 2, 3], m: 2, sc: 'Section B' },
    { t: 'ar', s: 'Water boils at 100 C at sea level.', r: 'Pressure affects the boiling point.', a: 0, m: 1, sc: 'Section B' },
    { t: 'num', q: 'What is 12 x 12?', a: '144', m: 1, sc: 'Section B' },
    { t: 'short', q: 'Name the process by which plants make food', a: 'photosynthesis', m: 2, sc: 'Section B', man: true },
    { t: 'mcq', q: 'Why did Meena write the letter?', o: ['To her friend', 'To her teacher'], a: 0, m: 1, g: 'P1', sc: 'Section B' }
  ], cfg: { mode: 'exam', ro: true, rq: false, result: 'instant', review: 'afterSubmit', sec: { lvl: 'standard' }, groups: [{ id: 'P1', title: 'Passage', text: 'Meena wrote a long letter to her friend about the festival.' }] } } });
call('quizzes.save', T, { item: { cls: '10', subject: 'Maths', title: 'Practice - Real Numbers (teacher)', minutes: 0, maxAttempts: 0, published: true,
  questions: [{ t: 'mcq', q: 'sqrt(81) = ?', o: ['7', '8', '9', '10'], a: 2, m: 1, h: 'Think 9 x 9', e: '9 x 9 = 81' }, { t: 'tf', q: '0 is a natural number.', a: 1, m: 1 }], cfg: { mode: 'practice', fb: 'immediate', hints: true, result: 'instant', review: 'afterSubmit', sec: { lvl: 'low' } } } });
const jrTok = (() => { const l = m.call({ action: 'login', username: jr[0].username, password: jr[0].password }).data; return call('changePassword', l.token, { oldPassword: jr[0].password, newPassword: 'student123' }).token; })();
call('s.doubtAsk', stoken, { subject: 'Maths', title: 'How do I find the HCF quickly?', body: 'I always get confused with prime factorisation.' });
const d1 = call('doubts.list', T, {})[0]; call('doubts.answer', T, { id: d1.id, answer: 'List the prime factors of both numbers and multiply the common ones.' });
call('s.doubtAsk', stoken, { subject: 'English', title: 'What is a diary entry format?' });
creds.junior = { username: jr[0].username, password: 'student123', name: jr[0].name };
fs.writeFileSync(path.join(__dirname, '.creds.json'), JSON.stringify(creds, null, 1));

// ---- servers ----
function api() {
  return http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Content-Type': 'application/json' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => setTimeout(() => { const out = req.method === 'POST' ? m.ctx.doPost({ postData: { contents: body } }) : m.ctx.doGet({}); res.writeHead(200, cors); res.end(out.getContent()); }, 40));
  }).listen(8787);
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function statics(dir, port, extra) {
  return http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    if (p === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("window.LMS_CONFIG={API_URL:'http://localhost:8787',SCHOOL_NAME:'Test School'};"); }
    const f = path.join(dir, p);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res);
  }).listen(port);
}
api(); statics(path.join(root, 'student-site'), 8788);
const adminDir = path.join(root, 'admin-app', 'assets', 'www');
if (fs.existsSync(adminDir)) statics(adminDir, 8789);
console.log('dev servers up: api 8787, student 8788, admin 8789');
