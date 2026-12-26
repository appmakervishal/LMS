/* ====================================================================
   VVM LMS - Exam engine (v4).  Add this file to the same Apps Script project as Code.gs and Qengine.gs.
   Quizzes, practice, exams: setup, attempts, autosave, server timer, security events, results.
   Design rules: the server owns time, answers, marks and attempt status; answers never leave the
   server before release; a security event never changes marks; autosave is cache-first so 100+ students
   can save every few seconds without touching the spreadsheet (a checkpoint row is written every ~90 s).
   ==================================================================== */

var SYNC_CP_MS = 90000;
var EV_DEF = {
  tab_hidden: ['Left the exam tab or app', 'med', 1], blur: ['The exam window lost focus', 'low', 1], fs_exit: ['Left full-screen mode', 'med', 1],
  nav_away: ['Tried to leave the exam page', 'med', 1], reload: ['The page was reloaded', 'med', 1], disconnect: ['Internet connection was lost', 'low', 1], reconnect: ['Connection came back', 'info', 1],
  multi_session: ['Exam opened on another device or tab', 'high', 0], resume: ['Resumed the exam', 'info', 0], timeout: ['Time ended - submitted by the server', 'info', 0], sec_submit: ['Submitted automatically by the security rule', 'high', 0]
};
var SEC_LV = {
  low:      { counted: ['nav_away', 'multi_session'], w1: 3, w2: 6, max: 0, act: 'flag', hb: 60 },
  standard: { counted: ['tab_hidden', 'blur', 'fs_exit', 'nav_away', 'reload', 'multi_session'], w1: 2, w2: 4, max: 6, act: 'flag', hb: 45 },
  high:     { counted: ['tab_hidden', 'blur', 'fs_exit', 'nav_away', 'reload', 'multi_session', 'disconnect'], w1: 1, w2: 3, max: 5, act: 'flag', hb: 30 }
};
var _ql = {};
function examReset_() { _ql = {}; }
function bad(m) { return new ApiError(m, 'bad'); }
function r2(x) { return Math.round(x * 100) / 100; }
function istMs(s) { s = S(s); if (!s) return 0; var t = Date.parse(s.length === 16 ? s + ':00+05:30' : s + '+05:30'); return isFinite(t) ? t : 0; }

/* ---- quiz helpers ------------------------------------------------------ */
function qcfg(q) {
  var c = q.cfg && typeof q.cfg === 'object' ? q.cfg : null, o = {};
  var legacy = !c;
  c = c || {};
  o.mode = ['practice', 'exam', 'competition'].indexOf(c.mode) >= 0 ? c.mode : 'exam';
  o.rq = c.rq !== undefined ? !!c.rq : !!q.shuffle;
  o.ro = c.ro !== undefined ? !!c.ro : !!q.shuffle;
  o.pool = Math.max(0, Math.round(num(c.pool, 0)));
  o.hard = !!c.hard;
  o.pass = Math.max(0, num(c.pass, 0));
  o.result = ['instant', 'afterClose', 'manual'].indexOf(c.result) >= 0 ? c.result : 'instant';
  o.review = ['never', 'afterSubmit', 'afterClose', 'manual'].indexOf(c.review) >= 0 ? c.review : (q.showAnswers ? 'afterSubmit' : 'never');
  o.resultsOut = !!c.resultsOut; o.answersOut = !!c.answersOut;
  o.fb = c.fb === 'afterSubmit' ? 'afterSubmit' : 'immediate';
  o.hints = c.hints !== false;
  o.timer = c.timer !== false;
  o.inst = clip(c.inst, 1200);
  o.tpl = clip(c.tpl, 20);
  var sc = c.sec || {}, lv = SEC_LV[sc.lvl] ? sc.lvl : (legacy ? 'low' : 'standard'), d = SEC_LV[lv];
  o.sec = { lvl: lv, fs: !!sc.fs, w1: Math.max(1, Math.round(num(sc.w1, d.w1))), w2: Math.max(1, Math.round(num(sc.w2, d.w2))), max: Math.max(0, Math.round(num(sc.max, d.max))), act: sc.act === 'submit' ? 'submit' : 'flag',
            counted: Array.isArray(sc.counted) ? sc.counted.filter(function (x) { return EV_DEF[x] && EV_DEF[x][1] !== 'info'; }) : d.counted.slice(), hb: d.hb, show: sc.show !== false, keep: Math.max(30, Math.round(num(sc.keep, 365))) };
  if (o.mode === 'practice') { o.sec.counted = []; o.sec.max = 0; o.sec.fs = false; }
  var cp = c.comp || {};
  o.comp = { perQ: Math.min(300, Math.max(5, Math.round(num(cp.perQ, 20)))), speed: cp.speed !== false, base: Math.max(10, Math.round(num(cp.base, 100))), teams: (Array.isArray(cp.teams) ? cp.teams : []).map(function (x) { return clip(x, 20); }).filter(Boolean).slice(0, 8), top: Math.min(50, Math.max(3, Math.round(num(cp.top, 5)))) };
  return o;
}
function qlist(q) {
  var k = q.id; if (_ql[k]) return _ql[k];
  return (_ql[k] = (q.questions || []).map(function (x) { return QE.norm(x); }));
}
function quizGroups(q) { var g = q.cfg && Array.isArray(q.cfg.groups) ? q.cfg.groups : []; return g; }
function openState(q) {
  var st = quizStatus(q);
  return st;
}
/* the original (v1-v3) student screens can still run quizzes that use only single-choice / short answers in plain exam mode */
function legacyOK(q) {
  var c = qcfg(q);
  return c.mode === 'exam' && !c.pool && c.sec.lvl === 'low' && !c.sec.fs && qlist(q).every(function (x) { return (x.t === 'mcq' || x.t === 'short') && !x.man && !x.n && !x.g; });
}
function isFormal(a) { return a.quizId !== 'practice' && a.mode !== 'practice'; }
function quizById(id) { return id === 'practice' ? null : find('Quizzes', id); }
function quizOfState(st) { return st.qz === 'practice' ? practiceQuiz(st) : quizById(st.qz); }
/* may this attempt's result be shown to the student? */
function resultVisible(q, a) {
  var c = qcfg(q);
  if (c.mode === 'practice') return true;
  if (c.result === 'instant') return true;
  if (c.result === 'afterClose') return quizStatus(q) === 'closed';
  return !!c.resultsOut;
}
function reviewVisible(q, a) {
  var c = qcfg(q);
  if (c.mode === 'practice') return true;
  if (!resultVisible(q, a)) return false;
  if (c.review === 'never') return false;
  if (c.review === 'afterSubmit') return true;
  if (c.review === 'afterClose') return quizStatus(q) === 'closed';
  return !!c.answersOut;
}
function shownTo(a) {                                  // reports for a student never show results that are still hidden
  if (!_viewer || _viewer.role !== 'student') return true;
  var q = quizById(a.quizId); if (!q) return true;
  return resultVisible(q, a);
}
function attemptsOf(studentId, quizId) { return where('Attempts', function (a) { return a.studentId === studentId && a.quizId === quizId; }); }

/* ---- quiz save / delete hooks (called from Code.gs content CRUD) ------------------ */
function checkQuestions2(qs, groups) {
  if (!Array.isArray(qs) || !qs.length) throw bad('Add at least one question');
  if (qs.length > 150) throw bad('Maximum 150 questions per quiz');
  var gid = {}; (groups || []).forEach(function (g) { gid[g.id] = 1; });
  var out = qs.map(function (x, i) {
    var c = QE.norm(x), is = QE.validate(c).filter(function (v) { return v.l === 'e'; });
    if (is.length) throw bad('Question ' + (i + 1) + ': ' + is[0].m);
    if (c.g && !gid[c.g]) throw bad('Question ' + (i + 1) + ' refers to a passage that does not exist');
    if (x.img && !c.img) throw bad('Question ' + (i + 1) + ': picture link must start with https://');
    return c;
  });
  return out;
}
function prepQuiz(o, existing, u, d) {
  var cfgIn = d.cfg !== undefined ? d.cfg : (existing ? existing.cfg : null);
  var c = qcfg({ cfg: cfgIn && typeof cfgIn === 'object' ? cfgIn : null, shuffle: o.shuffle, showAnswers: o.showAnswers });
  var raw = cfgIn && typeof cfgIn === 'object' ? cfgIn : {};
  var groups = (Array.isArray(raw.groups) ? raw.groups : []).slice(0, 30).map(function (g) { return { id: clip(g.id, 20), title: clip(g.title, 100), text: clip(g.text, 6000), img: QE.safeUrl(g.img) }; }).filter(function (g) { return g.id; });
  var cfgOut = { mode: c.mode, rq: c.rq, ro: c.ro, pool: c.pool, hard: c.hard, pass: c.pass, result: c.result, review: c.review, resultsOut: c.resultsOut, answersOut: c.answersOut, fb: c.fb, hints: c.hints, timer: c.timer, inst: c.inst, tpl: c.tpl, groups: groups,
    sec: { lvl: c.sec.lvl, fs: c.sec.fs, w1: c.sec.w1, w2: c.sec.w2, max: c.sec.max, act: c.sec.act, counted: c.sec.counted, show: c.sec.show, keep: c.sec.keep }, comp: c.comp };
  if (existing && raw.resultsOut === undefined) cfgOut.resultsOut = qcfg(existing).resultsOut;
  if (existing && raw.answersOut === undefined) cfgOut.answersOut = qcfg(existing).answersOut;
  o.cfg = cfgOut;
  var changedQs = !existing || (d.questions !== undefined && JSON.stringify(checkQuestions2(d.questions, groups)) !== JSON.stringify((existing.questions || []).map(function (x) { return QE.norm(x); })));
  if (existing && changedQs) {
    var started = where('Attempts', function (a) { return a.quizId === o.id; });
    var live = started.filter(function (a) { return a.status === 'started'; }).length;
    if (live) throw bad(live + ' student(s) are taking this quiz right now. Change the questions after they finish.');
    if (started.length) throw new ApiError('This quiz already has ' + started.length + ' attempt(s), so its questions are locked to keep every result fair. Use "Make a copy" to create a changed version.', 'locked');
  }
  o.questions = checkQuestions2(d.questions !== undefined ? d.questions : o.questions, groups);
  o.minutes = Math.max(0, Math.round(num(o.minutes, 0)));
  var ma = Math.round(num(o.maxAttempts, 1));
  o.maxAttempts = c.mode === 'practice' ? Math.max(0, ma) : Math.max(1, ma);
  if (o.openFrom && o.openTill && o.openFrom >= o.openTill) throw bad('The closing time must be after the opening time');
  if (c.mode === 'exam' && !o.minutes && o.published) { /* untimed exams are allowed */ }
  if (c.mode === 'competition' && o.questions.some(function (q) { return q.t === 'short' && q.man; })) throw bad('Competition questions must be marked automatically');
  if (c.pass && c.pass > QE.totalMarks(o.questions)) throw bad('Passing marks are more than the total marks');
  o.shuffle = !!(c.rq || c.ro); o.showAnswers = c.review !== 'never';
  o.updatedAt = now(); o.updatedBy = u.id;
}
function quizOut(q, u, light) {
  var o = clean(q), qs = qlist(q);
  o.cfg = qcfg(q); o.cfg.groups = quizGroups(q);
  o.questionCount = qs.length; o.totalMarks = QE.totalMarks(qs); o.status = quizStatus(q);
  o.legacy = !q.cfg;
  if (light) delete o.questions; else o.questions = qs;
  return o;
}
function quizSaved(o, ex, u) {
  var what = !ex ? 'quiz.create' : (ex.published !== o.published ? (o.published ? 'quiz.publish' : 'quiz.unpublish') : ((ex.openFrom !== o.openFrom || ex.openTill !== o.openTill) ? 'quiz.schedule' : 'quiz.update'));
  logEvent(u, what, o.title + ' (' + o.cls + ' ' + (o.subject || '') + ', ' + qcfg(o).mode + ')', o.id);
  if (ex && (JSON.stringify(qcfg(ex).sec) !== JSON.stringify(qcfg(o).sec))) logEvent(u, 'quiz.security', o.title + ': ' + qcfg(o).sec.lvl + ', warn ' + qcfg(o).sec.w1 + '/' + qcfg(o).sec.w2 + ', max ' + qcfg(o).sec.max + ' (' + qcfg(o).sec.act + ')', o.id);
}
function quizDeleted(x, u) {
  removeRows('Attempts', where('Attempts', function (a) { return a.quizId === x.id; }));
  removeRows('SecEvents', where('SecEvents', function (e) { return e.quizId === x.id; }));
  removeRows('CompPlayers', where('CompPlayers', function (e) { return e.quizId === x.id; }));
  removeRows('CompAns', where('CompAns', function (e) { return e.quizId === x.id; }));
  var lv = find('Live', x.id); if (lv) removeRows('Live', [lv]);
  logEvent(u, 'quiz.delete', x.title, x.id);
}

/* ---- attempt state (cache first) --------------------------------------------- */
function cacheC() { return CacheService.getScriptCache(); }
function stateGet(id) {
  try { var v = cacheC().get('A_' + id); if (v) return JSON.parse(v); } catch (e) {}
  var a = find('Attempts', id);
  return a ? stateFromRow(a) : null;
}
function statePut(st) { try { cacheC().put('A_' + st.id, JSON.stringify(st), 21600); } catch (e) {} }
function stateFromRow(a) {
  var f = a.flags || {};
  return { id: a.id, qz: a.quizId, sid: a.studentId, sess: a.sess || '', t0: a.startedAt, end: a.endsAt || 0, state: a.status, mode: a.mode || 'exam', ans: a.answers || {}, rv: f.rv || [], cur: f.cur || 0,
           ls: a.lastSeen || a.startedAt || 0, evs: [], seen: f.seen || [], sn: a.sneak || 0, wn: a.warns || 0, chg: f.chg || 0, evn: f.evn || 0, cp: Date.now(), ro: !!f.ro, rq: !!f.rq, pl: f.pl || 0, dev: f.dev || '', tab: f.tab || '', seq: 0, how: f.how || '', n: f.n || 0, ck: f.ck || {}, qset: a.qset || null };
}
function indexAdd(quizId, attemptId) {
  var c = cacheC(), k = 'R_' + quizId, list = [];
  try { var v = c.get(k); list = v ? JSON.parse(v) : null; } catch (e) { list = null; }
  if (!list) list = where('Attempts', function (a) { return a.quizId === quizId; }).map(function (a) { return a.id; });
  if (list.indexOf(attemptId) < 0) list.push(attemptId);
  try { c.put(k, JSON.stringify(list), 21600); } catch (e) {}
}
function indexGet(quizId) {
  try { var v = cacheC().get('R_' + quizId); if (v) return JSON.parse(v); } catch (e) {}
  var list = where('Attempts', function (a) { return a.quizId === quizId; }).map(function (a) { return a.id; });
  try { cacheC().put('R_' + quizId, JSON.stringify(list), 21600); } catch (e) {}
  return list;
}
function flagsOf(st) { return { dev: st.dev, tab: st.tab, rv: st.rv, cur: st.cur, chg: st.chg, evn: st.evn, seen: st.seen.slice(-60), ro: st.ro, rq: st.rq, pl: st.pl, how: st.how, n: st.n, ck: st.ck }; }
/* write the attempt to the sheet (events too). Called every ~90 s, on start and on finish */
function checkpoint(st, force) {
  var row = find('Attempts', st.id); if (!row) return false;
  var run = function () {
    row = find('Attempts', st.id);
    row.answers = st.ans; row.sess = st.sess; row.lastSeen = st.ls; row.sneak = st.sn; row.warns = st.wn; row.flags = flagsOf(st); row.endsAt = st.end || null;
    update('Attempts', row);
    if (st.evs.length) {
      var have = {}; where('SecEvents', function (e) { return e.attemptId === st.id; }).forEach(function (e) { have[e.cid] = 1; });
      var recs = [];
      st.evs.forEach(function (e) { if (!have[e.cid]) recs.push({ quizId: st.qz, attemptId: st.id, studentId: st.sid, type: e.type, ts: e.ts, sev: e.sev, desc: e.desc, sess: e.sess, warn: !!e.warn, cid: e.cid }); });
      insertMany('SecEvents', recs);
      st.evs = [];
    }
    st.cp = Date.now();
  };
  var done = force ? (withLock(30000, run), true) : tryLocked(4000, run);
  if (done) statePut(st);
  return done;
}

/* ---- ordering, scoring -------------------------------------------------------- */
function orderFor(qs, seed, rq, pool) {
  var units = [], cur = null;
  qs.forEach(function (q, i) {
    if (cur && q.g && cur.g === q.g && cur.sc === (q.sc || '')) cur.idx.push(i);
    else { cur = { g: q.g || '', sc: q.sc || '', idx: [i] }; units.push(cur); }
  });
  var secs = [], by = {};
  units.forEach(function (u) { if (!by[u.sc]) { by[u.sc] = []; secs.push(u.sc); } by[u.sc].push(u); });
  var out = [];
  secs.forEach(function (sc, si) {
    var list = by[sc];
    if (rq) { var ord = QE.seeded(list.length, true, seed + ':u' + si); list = ord.map(function (k) { return list[k]; }); }
    list.forEach(function (u) { u.idx.forEach(function (i) { out.push(i); }); });
  });
  if (pool && pool < out.length) {                       // random subset: pick whole passage groups, keep the original order of the picked set
    var pick = QE.seeded(units.length, true, seed + ':pool'), chosen = {}, n = 0;
    for (var k = 0; k < pick.length && n < pool; k++) { var un = units[pick[k]]; if (n + un.idx.length > pool && n > 0) continue; chosen[pick[k]] = 1; n += un.idx.length; }
    var keep = {}; units.forEach(function (u, ui) { if (chosen[ui]) u.idx.forEach(function (i) { keep[i] = 1; }); });
    out = out.filter(function (i) { return keep[i]; });
  }
  return out;
}
function attemptOrder(qz, qs, st) { return orderFor(qs, st.id, st.rq, st.pl); }
function scoreAttempt(qz, qs, st) {
  var order = attemptOrder(qz, qs, st), detail = {}, earned = 0, total = 0, pend = 0;
  order.forEach(function (i) {
    var q = qs[i], perms = QE.perms(q, i, st.id, st.ro), o = QE.toOrig(q, (st.ans || {})[i], perms), s = QE.score(q, o);
    var keep = st.ck && st.ck[i] !== undefined ? st.ck[i] : null;                   // marks given by the teacher for written answers
    if (s.st === 'm') { if (keep !== null) { s = { e: keep, st: keep >= q.m ? 'c' : keep > 0 ? 'p' : 'w' }; } else pend++; }
    detail[i] = [r2(s.e), s.st]; earned += s.e; total += q.m;
  });
  return { score: Math.max(0, r2(earned)), total: r2(total), detail: detail, pending: pend, order: order };
}
function finalize(st, qz, how, late) {
  if (st.state !== 'started') return st;
  var qs = qlist(qz), r = scoreAttempt(qz, qs, st), nowMs = Date.now();
  st.state = r.pending ? 'pending' : 'done'; st.how = how; st.late = !!late; st.sub = nowMs; st.score = r.score; st.total = r.total; st.pending = r.pending; st.ls = nowMs;
  var run = function () {
    var row = find('Attempts', st.id);
    if (!row) return;
    row.answers = st.ans; row.score = r.score; row.total = r.total; row.submittedAt = nowMs; row.status = st.state; row.detail = r.detail; row.pending = r.pending; row.late = !!late;
    row.sess = st.sess; row.lastSeen = nowMs; row.sneak = st.sn; row.warns = st.wn; row.flags = flagsOf(st); row.endsAt = st.end || null;
    update('Attempts', row);
    if (st.evs.length) {
      var have = {}; where('SecEvents', function (e) { return e.attemptId === st.id; }).forEach(function (e) { have[e.cid] = 1; });
      insertMany('SecEvents', st.evs.filter(function (e) { return !have[e.cid]; }).map(function (e) { return { quizId: st.qz, attemptId: st.id, studentId: st.sid, type: e.type, ts: e.ts, sev: e.sev, desc: e.desc, sess: e.sess, warn: !!e.warn, cid: e.cid }; }));
      st.evs = [];
    }
  };
  withLock(30000, run);
  statePut(st);
  return st;
}

/* ---- security events -------------------------------------------------------- */
var CLIENT_EV = { tab_hidden: 1, blur: 1, fs_exit: 1, nav_away: 1, reload: 1, disconnect: 1, reconnect: 1 };
var WARN_TXT = ['', 'Please stay on the exam screen. Leaving it is recorded and your teacher can see this record.',
  'This is a repeated warning. Please stay on the exam screen until you submit.', 'Your teacher will review this attempt. You can continue your exam.'];
function warnLevel(sec, n) { return sec.max && n >= sec.max ? 3 : n >= sec.w2 ? 2 : n >= sec.w1 ? 1 : 0; }
/* adds events to the state; returns { warn, submit } */
function addEvents(st, sec, list, nowMs, serverMade) {
  var out = { warn: null, submit: false };
  (list || []).slice(0, 20).forEach(function (e) {
    var type = S(e && e.type); if (!EV_DEF[type] || (!serverMade && !CLIENT_EV[type])) return;
    var cid = clip(e.cid || ('s' + nowMs + type), 40); if (!/^[\w\-:.]+$/.test(cid)) return;
    if (st.seen.indexOf(cid) >= 0) return;
    if (st.evn >= 300) return;
    var ts = num(e.ts, nowMs); if (Math.abs(ts - nowMs) > 600000) ts = nowMs;
    var d = EV_DEF[type], rec = { cid: cid, type: type, ts: ts, sev: d[1], desc: d[0], sess: st.sess, warn: false };
    var counted = sec.counted.indexOf(type) >= 0;
    if (counted && (type === 'tab_hidden' || type === 'blur') && st.lastHB && Math.abs(ts - st.lastHB) < 2500) { counted = false; rec.desc += ' (same action, counted once)'; }
    if (counted && (type === 'tab_hidden' || type === 'blur')) st.lastHB = ts;
    st.seen.push(cid); if (st.seen.length > 150) st.seen = st.seen.slice(-100);
    st.evn++;
    if (counted) {
      st.sn++;
      var lv = warnLevel(sec, st.sn);
      if (lv > st.wn) { st.wn = lv; rec.warn = true; out.warn = { level: lv, msg: WARN_TXT[lv] }; }
      else if (lv > 0 && !out.warn) out.warn = { level: lv, msg: WARN_TXT[lv], repeat: true };
      if (sec.max && st.sn >= sec.max && sec.act === 'submit') out.submit = true;
    }
    if (st.evs.length < 80) st.evs.push(rec);
    st.lastEv = [type, ts];
  });
  return out;
}

/* ---- student payloads ------------------------------------------------------- */
function studentCfg(q) {
  var c = qcfg(q);
  return { mode: c.mode, hints: c.hints, fb: c.fb, timer: c.timer, inst: c.inst, sec: { lvl: c.sec.lvl, fs: c.sec.fs, w1: c.sec.w1, w2: c.sec.w2, max: c.sec.max, act: c.sec.act, show: c.sec.show, counted: c.sec.counted }, pass: c.pass };
}
function startPayload(st, q, u, resumed) {
  var qs = qlist(q), order = attemptOrder(q, qs, st), secs = [], seen = {}, gs = {};
  var list = order.map(function (i) { var x = qs[i]; if (x.sc && !seen[x.sc]) { seen[x.sc] = 1; secs.push(x.sc); } if (x.g) gs[x.g] = 1; return QE.forStudent(x, i, QE.perms(x, i, st.id, st.ro)); });
  var groups = quizGroups(q).filter(function (g) { return gs[g.id]; });
  var total = 0; order.forEach(function (i) { total += qs[i].m; });
  return { attemptId: st.id, session: st.sess, mode: qcfg(q).mode, quizId: q.id, title: q.title, subject: q.subject, cls: q.cls, serverNow: Date.now(), endsAt: st.end, startedAt: st.t0, minutes: q.minutes,
    cfg: studentCfg(q), questions: list, groups: groups, sections: secs, total: r2(total), sn: st.sn, wn: st.wn, resumed: !!resumed,
    saved: { ans: st.ans || {}, rv: st.rv || [], cur: st.cur || 0 }, student: { name: u.name, roll: u.roll, cls: u.cls, section: u.section, id: u.username } };
}
function cleanResp(v) {
  if (typeof v === 'string') return v.slice(0, 300);
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.slice(0, 12).map(function (x) { return typeof x === 'number' ? (isFinite(x) ? x : '') : String(x == null ? '' : x).slice(0, 200); });
  return null;
}
function mergeAnswers(st, ans, maxId) {
  if (!ans || typeof ans !== 'object') return;
  Object.keys(ans).forEach(function (k) {
    if (!/^\d+$/.test(k) || Number(k) > maxId) return;
    var v = cleanResp(ans[k]);
    if (v === null) return;                                   // unreadable value: ignore, never wipe a saved answer
    if (v === '' || (Array.isArray(v) && !v.length)) { if (st.ans[k] !== undefined) { delete st.ans[k]; st.chg++; } return; }
    if (JSON.stringify(st.ans[k]) !== JSON.stringify(v)) { if (st.ans[k] !== undefined) st.chg++; st.ans[k] = v; }
  });
  Object.keys(st.ans).forEach(function (k) { if (ans[k] === undefined && ans.__full) delete st.ans[k]; });
}
function sessId() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function hbGap(c) { return c.sec.hb * 2000; }

function registerExam_() {
  var STAFFR = STAFF;
  function A(name, cap) { if (cap) ACTION_CAP[name] = cap; }

  /* ================= student: list / info / start / sync / submit ================= */
  def('x.list', STUDENT, false, function (p, u) {
    var att = {}; where('Attempts', function (a) { return a.studentId === u.id && a.quizId !== 'practice'; }).forEach(function (a) { (att[a.quizId] = att[a.quizId] || []).push(a); });
    return where('Quizzes', function (q) { return q.cls === u.cls && q.published; }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).map(function (q) {
      var c = qcfg(q), qs = qlist(q), mine = att[q.id] || [], done = mine.filter(function (a) { return a.status !== 'started'; }), run = mine.filter(function (a) { return a.status === 'started'; })[0];
      var vis = done.filter(function (a) { return resultVisible(q, a); }), best = null;
      vis.forEach(function (a) { if (best === null || (a.score || 0) > (best.score || 0)) best = a; });
      var last = done.slice().sort(function (a, b) { return (b.submittedAt || 0) - (a.submittedAt || 0); })[0];
      return { id: q.id, title: q.title, subject: q.subject, mode: c.mode, status: quizStatus(q), openFrom: q.openFrom, openTill: q.openTill, minutes: q.minutes, questions: c.pool ? Math.min(c.pool, qs.length) : qs.length, total: QE.totalMarks(qs),
        maxAttempts: q.maxAttempts, used: done.length, inProgress: !!run, pass: c.pass, best: best ? { id: best.id, score: best.score, total: best.total } : null,
        last: last ? { id: last.id, status: last.status, visible: resultVisible(q, last), reviewable: reviewVisible(q, last), at: last.submittedAt, late: !!last.late } : null, createdAt: q.createdAt };
    });
  });
  def('x.info', STUDENT, false, function (p, u) {
    var q = find('Quizzes', S(p.quizId));
    if (!q || q.cls !== u.cls || !q.published) throw bad('Quiz not found');
    var c = qcfg(q), qs = qlist(q), secs = []; qs.forEach(function (x) { if (x.sc && secs.indexOf(x.sc) < 0) secs.push(x.sc); });
    var mine = attemptsOf(u.id, q.id).filter(function (a) { return a.status !== 'started'; });
    var types = {}; qs.forEach(function (x) { types[x.t] = 1; });
    return { id: q.id, title: q.title, subject: q.subject, cls: q.cls, mode: c.mode, minutes: q.minutes, questions: c.pool ? Math.min(c.pool, qs.length) : qs.length, total: QE.totalMarks(qs), sections: secs, types: Object.keys(types),
      negative: qs.some(function (x) { return x.n > 0; }), partial: qs.some(function (x) { return x.pm; }), maxAttempts: q.maxAttempts, used: mine.length, openFrom: q.openFrom, openTill: q.openTill, status: quizStatus(q), pass: c.pass,
      cfg: studentCfg(q), student: { name: u.name, roll: u.roll, cls: u.cls, section: u.section }, hard: c.hard, shuffle: { q: c.rq, o: c.ro },
      resultNote: c.mode === 'practice' ? 'You will see your result at once.' : c.result === 'instant' ? 'Your score is shown as soon as you submit.' : c.result === 'afterClose' ? 'Your score will be shown after the exam closes.' : 'Your teacher will publish the results.',
      reviewNote: c.mode === 'practice' ? '' : c.review === 'never' ? 'Correct answers will not be shown.' : c.review === 'afterSubmit' ? 'You can review correct answers after you submit.' : c.review === 'afterClose' ? 'You can review answers after the exam closes.' : 'Your teacher decides when answers can be reviewed.' };
  });

  def('x.start', STUDENT, true, function (p, u) {
    var q = find('Quizzes', S(p.quizId));
    if (!q || q.cls !== u.cls || !q.published) throw bad('Quiz not found');
    var c = qcfg(q);
    if (c.mode === 'competition') throw bad('This is a live competition. Open it from the Competitions page.');
    if (!qlist(q).length) throw bad('This quiz has no questions');
    var nowMs = Date.now(), mine = attemptsOf(u.id, q.id), run = mine.filter(function (a) { return a.status === 'started'; })[0], st = null, resumed = false;
    if (run) {
      st = stateGet(run.id) || stateFromRow(run);
      if (st.state !== 'started') { st = null; }
      else if (st.end && nowMs > st.end + QUIZ_GRACE_SEC * 1000) { finalize(st, q, 'timeout', true); logEvent(u, 'exam.timeout', q.title, q.id); st = null; run = null; }
    }
    if (st) {
      resumed = true;
      var gap = nowMs - (st.ls || 0), sameTab = !!(p.dev && p.tab && p.dev === st.dev && p.tab === st.tab);
      st.sess = sessId(); st.dev = clip(p.dev, 40); st.tab = clip(p.tab, 40);
      var evs;
      if (sameTab) evs = [{ type: 'reload', cid: 'rl' + nowMs, ts: nowMs }];                 // same browser tab came back: a page reload
      else evs = [{ type: gap < hbGap(c) ? 'multi_session' : 'resume', cid: 'srv' + nowMs, ts: nowMs }];   // another tab/device while the old one was alive: second session
      addEvents(st, c.sec, evs, nowMs, true);
      st.ls = nowMs; st.seq = 0;
      checkpoint(st, true); logEvent(u, 'exam.recover', q.title + (gap < hbGap(c) ? ' (another session was active)' : ''), q.id);
    } else {
      var stt = quizStatus(q);
      if (stt !== 'open') throw bad(stt === 'upcoming' ? 'This quiz has not opened yet' : 'This quiz is closed');
      var finished = mine.filter(function (a) { return a.status !== 'started'; }).length;
      if (!(c.mode === 'practice' && q.maxAttempts === 0) && finished >= Math.max(1, q.maxAttempts || 1)) throw bad('You have used all your attempts');
      if (!p.ack) throw bad('Please accept the instructions first');
      var end = 0;
      if (q.minutes > 0) end = nowMs + q.minutes * 60000;
      if (c.hard && q.openTill) { var till = istMs(q.openTill); if (till && (!end || till < end)) end = till; if (end && end <= nowMs + 20000) throw bad('This exam is about to close'); }
      var row = insert('Attempts', { quizId: q.id, studentId: u.id, answers: {}, score: null, total: null, startedAt: nowMs, submittedAt: null, status: 'started', mode: c.mode, sess: sessId(), endsAt: end || null, lastSeen: nowMs, sneak: 0, warns: 0, detail: null, flags: { ro: c.ro, rq: c.rq, pl: c.pool, rv: [], cur: 0, dev: clip(p.dev, 40), tab: clip(p.tab, 40) }, pending: 0, late: false, qset: null });
      st = stateFromRow(row); st.cp = nowMs; st.ls = nowMs;
      st.dev = clip(p.dev, 40); st.tab = clip(p.tab, 40);
      indexAdd(q.id, st.id); statePut(st);
    }
    return startPayload(st, q, u, resumed);
  });

  def('x.sync', STUDENT, false, function (p, u) {
    var st = stateGet(S(p.attemptId));
    if (!st || st.sid !== u.id) throw bad('Attempt not found');
    var nowMs = Date.now();
    if (st.state !== 'started') return { done: true, status: st.state, t: nowMs };
    var q = quizOfState(st), c = qcfg(q);
    if (S(p.sess) !== st.sess) return { superseded: true, t: nowMs };
    if (st.end && nowMs > st.end + QUIZ_GRACE_SEC * 1000) { finalize(st, q, 'timeout', true); return { done: true, status: st.state, t: nowMs, timeout: true }; }
    var qs = qlist(q), ended = st.end && nowMs > st.end, out = { t: nowMs, end: st.end, ok: true };
    var seq = Math.round(num(p.seq, 0));
    if (!ended && seq >= st.seq) {
      mergeAnswers(st, p.ans, qs.length - 1);
      if (Array.isArray(p.rv)) st.rv = p.rv.filter(function (x) { return isFinite(x) && x >= 0 && x < qs.length; }).slice(0, 150).map(Number);
      st.cur = Math.max(0, Math.min(qs.length, Math.round(num(p.cur, st.cur))));
      st.seq = seq;
    } else if (ended) out.ended = true;
    // connection gaps (high level counts them)
    var gap = nowMs - (st.ls || nowMs);
    var evs = Array.isArray(p.ev) ? p.ev.slice() : [];
    if (c.sec.lvl === 'high' && gap > hbGap(c) && gap < 600000 && !evs.some(function (e) { return e && e.type === 'disconnect'; })) evs.push({ type: 'disconnect', cid: 'gap' + st.ls, ts: st.ls });
    var r = addEvents(st, c.sec, evs, nowMs, false);
    st.ls = nowMs;
    out.ack = evs.map(function (e) { return e && e.cid; }).filter(Boolean);
    if (r.submit) { finalize(st, q, 'security', false); logEvent(u, 'exam.security_submit', q.title, q.id); out.done = true; out.status = st.state; out.msg = 'Your exam was submitted automatically because of the security setting chosen by your teacher.'; return out; }
    if (r.warn) out.warn = r.warn;
    out.sn = st.sn; out.wn = st.wn; out.n = Object.keys(st.ans).length;
    statePut(st);
    if (nowMs - st.cp > SYNC_CP_MS) checkpoint(st, false);
    return out;
  });

  def('x.submit', STUDENT, true, function (p, u) {
    var st = stateGet(S(p.attemptId));
    if (!st || st.sid !== u.id) throw bad('Attempt not found');
    var q = quizOfState(st); if (!q) throw bad('Quiz not found');
    if (st.state !== 'started') return resultOut(find('Attempts', st.id), q, u, true);          // idempotent: a second submit just returns the result
    if (S(p.sess) !== st.sess) throw new ApiError('This exam is open on another device. Use that device to submit.', 'session');
    var nowMs = Date.now(), qs = qlist(q), how = 'manual', late = false, c = qcfg(q);
    if (st.end && nowMs > st.end + QUIZ_GRACE_SEC * 1000) { how = 'timeout'; late = true; }          // too late: only what was already saved counts
    else {
      if (st.end && nowMs > st.end) { late = true; how = 'late'; }
      if (p.ans) { p.ans.__full = false; mergeAnswers(st, p.ans, qs.length - 1); }
      if (Array.isArray(p.rv)) st.rv = p.rv.filter(function (x) { return isFinite(x); }).slice(0, 150).map(Number);
    }
    if (Array.isArray(p.ev)) addEvents(st, c.sec, p.ev, nowMs, false);
    finalize(st, q, how, late);
    return resultOut(find('Attempts', st.id), q, u, false);
  });

  /* practice: instant feedback for one question (never reveals the answer of an exam) */
  def('x.check', STUDENT, false, function (p, u) {
    var st = stateGet(S(p.attemptId));
    if (!st || st.sid !== u.id || st.state !== 'started') throw bad('Attempt not found');
    if (S(p.sess) !== st.sess) return { superseded: true };
    if (st.mode !== 'practice') throw forbid('Instant answers are only available in practice');
    var qz = quizOfState(st);
    if (st.qz !== 'practice' && qcfg(qz).fb !== 'immediate') throw bad('The teacher set this practice to show answers after you finish');
    var qs = qlist(qz), i = Math.round(num(p.qid, -1)); if (!(i >= 0 && i < qs.length) || attemptOrder(qz, qs, st).indexOf(i) < 0) throw bad('Question not found');
    var resp = cleanResp(p.resp); st.ans[i] = resp; st.ck = st.ck || {}; var q = qs[i];
    var o = QE.toOrig(q, resp, QE.perms(q, i, st.id, st.ro)), s = QE.score(q, o);
    var out = { qid: i, st: s.st, e: s.e, m: q.m, answer: QE.answerText(q), explain: q.e || '' };
    if (q.t === 'mcq' || q.t === 'msq' || q.t === 'ar' || q.t === 'tf') {
      var perms = QE.perms(q, i, st.id, st.ro), good = q.t === 'mcq' || q.t === 'ar' || q.t === 'tf' ? [q.a] : q.a;
      out.good = good.map(function (k) { return perms && perms.o ? perms.o.indexOf(k) : k; });
    }
    st.ck = st.ck || {}; st.chk = st.chk || {}; st.chk[i] = s.st;
    statePut(st); return out;
  });
  def('x.hint', STUDENT, false, function (p, u) {
    var st = stateGet(S(p.attemptId)); if (!st || st.sid !== u.id || st.state !== 'started') throw bad('Attempt not found');
    var q = quizOfState(st); if (!q || (qcfg(q).mode !== 'practice') || !qcfg(q).hints) throw forbid('Hints are not available here');
    var qq = qlist(q)[Math.round(num(p.qid, -1))]; if (!qq) throw bad('Question not found');
    return { hint: qq.h || 'No hint for this question.' };
  });

  /* ================= results ================= */
  def('x.result', STUDENT, false, function (p, u) {
    var a = find('Attempts', S(p.attemptId));
    if (!a || a.studentId !== u.id || a.status === 'started') throw bad('Attempt not found');
    var q = a.quizId === 'practice' ? practiceQuiz(stateFromRow(a)) : quizById(a.quizId);
    return resultOut(a, q, u, false);
  });
  def('x.review', STUDENT, false, function (p, u) {
    var a = find('Attempts', S(p.attemptId));
    if (!a || a.studentId !== u.id || a.status === 'started') throw bad('Attempt not found');
    var q = a.quizId === 'practice' ? practiceQuiz(stateFromRow(a)) : quizById(a.quizId);
    if (!q) throw bad('Quiz not found');
    if (a.quizId !== 'practice' && !reviewVisible(q, a)) throw new ApiError(resultVisible(q, a) ? 'Your teacher has not released the answers yet' : 'Results have not been published yet', 'bad');
    return reviewOut(a, q);
  });

  /* ================= staff: quiz tools ================= */
  A('quizzes.get', 'view'); A('quiz.release', 'content'); A('quiz.copy', 'content'); A('mon.live', 'monitor'); A('mon.events', 'monitor'); A('eval.list', 'grade'); A('eval.grade', 'grade'); A('audit.list', 'monitor|log');
  def('quizzes.get', STAFFR, false, function (p, u) {
    var q = find('Quizzes', S(p.id)); if (!q) throw bad('Quiz not found');
    if (!classAllowed(u, q.cls)) throw forbid('This quiz is not in your classes');
    var o = quizOut(q, u, false); o.canEdit = can(u, 'content') && gateOK('quizzes', u, q.cls, q.subject);
    o.attempts = where('Attempts', function (a) { return a.quizId === q.id; }).length;
    return o;
  });
  def('quiz.release', STAFFR, true, function (p, u) {
    var q = find('Quizzes', S(p.id)); if (!q) throw bad('Quiz not found');
    gateContent('quizzes', u, q.cls, q.subject);
    var cfg = q.cfg && typeof q.cfg === 'object' ? q.cfg : qcfg(q);
    if (p.results !== undefined) cfg.resultsOut = !!p.results;
    if (p.answers !== undefined) cfg.answersOut = !!p.answers;
    q.cfg = cfg; q.updatedAt = now(); update('Quizzes', q);
    logEvent(u, 'quiz.release', q.title + ': results ' + (cfg.resultsOut ? 'published' : 'hidden') + ', answers ' + (cfg.answersOut ? 'released' : 'hidden'), q.id);
    return { resultsOut: !!cfg.resultsOut, answersOut: !!cfg.answersOut };
  });
  def('quiz.copy', STAFFR, true, function (p, u) {
    var q = find('Quizzes', S(p.id)); if (!q) throw bad('Quiz not found');
    gateContent('quizzes', u, q.cls, q.subject);
    var o = clean(q); o.id = newId(); o.title = clip((p.title || q.title + ' (copy)'), 120); o.published = false; o.createdBy = u.id; o.createdAt = now(); o.updatedAt = now(); o.updatedBy = u.id; o.openFrom = ''; o.openTill = '';
    if (o.cfg) { o.cfg = JSON.parse(JSON.stringify(o.cfg)); o.cfg.resultsOut = false; o.cfg.answersOut = false; }
    insert('Quizzes', o); logEvent(u, 'quiz.create', o.title + ' (copy of ' + q.title + ')', o.id);
    return { id: o.id };
  });

  /* ---- live monitoring ---- */
  def('mon.live', STAFFR, false, function (p, u) {
    var q = find('Quizzes', S(p.quizId)); if (!q) throw bad('Quiz not found');
    if (!classAllowed(u, q.cls)) throw forbid('This quiz is not in your classes');
    var c = qcfg(q), nowMs = Date.now(), ids = indexGet(q.id), keys = ids.map(function (i) { return 'A_' + i; }), live = {};
    try { var got = cacheC().getAll(keys); Object.keys(got).forEach(function (k) { try { live[k.slice(2)] = JSON.parse(got[k]); } catch (e) {} }); } catch (e) {}
    var rowsA = {}; where('Attempts', function (a) { return a.quizId === q.id; }).forEach(function (a) { rowsA[a.id] = a; });
    var byStu = {}, nm = nameMap(), qs = qlist(q);
    ids.forEach(function (id) {
      var st = live[id] || (rowsA[id] ? stateFromRow(rowsA[id]) : null); if (!st) return;
      var row = rowsA[id] || {}, k = (byStu[st.sid] = byStu[st.sid] || []); k.push({ st: st, row: row });
    });
    var secLeft = c.sec, list = [];
    studentsOf(q.cls, '', true).filter(function (s) { return viewStudent(u, s); }).forEach(function (s) {
      var runs = byStu[s.id] || [], cur = runs.filter(function (r) { return r.st.state === 'started'; })[0] || runs.sort(function (a, b) { return (b.st.t0 || 0) - (a.st.t0 || 0); })[0];
      var o = { id: s.id, name: s.name, roll: s.roll, section: s.section, username: s.username, attempts: runs.length };
      if (!cur) { o.status = 'notstarted'; list.push(o); return; }
      var st = cur.st;
      o.attemptId = st.id; o.status = st.state === 'started' ? 'active' : 'submitted'; o.pendingEval = st.state === 'pending';
      o.left = st.state === 'started' && st.end ? Math.max(0, Math.round((st.end - nowMs) / 1000)) : null;
      o.sn = st.sn || 0; o.wn = st.wn || 0; o.answered = Object.keys(st.ans || {}).length; o.of = qs.length;
      var age = Math.round((nowMs - (st.ls || 0)) / 1000); o.seen = age;
      o.conn = st.state !== 'started' ? 'done' : age <= c.sec.hb ? 'online' : age <= c.sec.hb * 3 ? 'unstable' : 'offline';
      o.lastEv = st.lastEv ? { type: st.lastEv[0], desc: (EV_DEF[st.lastEv[0]] || [''])[0], ts: st.lastEv[1] } : null;
      o.late = !!(cur.row && cur.row.late); o.how = st.how || '';
      o.review = !!(st.wn >= 3 || (st.sn >= c.sec.w2) || o.conn === 'offline' && st.state === 'started' && age > 180);
      o.chg = st.chg || 0; o.hints = [];
      if (st.state === 'started' && o.answered > 5 && (st.chg / Math.max(1, o.answered)) > 2) o.hints.push('Many answer changes');
      if (st.state !== 'started' && st.sub && st.t0 && q.minutes && (st.sub - st.t0) < Math.max(30000, q.minutes * 6000) && o.answered > qs.length * 0.7) o.hints.push('Very fast submission');
      if (st.evn > 0 && c.sec.lvl === 'high' && st.evn > 10) o.hints.push('Many interruptions');
      if (st.state !== 'started') { o.score = st.score; o.total = st.total; }
      list.push(o);
    });
    var sum = { total: list.length, active: 0, submitted: 0, notstarted: 0, warned: 0, offline: 0, review: 0 };
    list.forEach(function (r) { if (r.status === 'active') sum.active++; else if (r.status === 'submitted') sum.submitted++; else sum.notstarted++; if (r.wn > 0) sum.warned++; if (r.conn === 'offline') sum.offline++; if (r.review) sum.review++; });
    return { quiz: { id: q.id, title: q.title, cls: q.cls, subject: q.subject, mode: c.mode, minutes: q.minutes, status: quizStatus(q), sec: { lvl: c.sec.lvl, w1: c.sec.w1, w2: c.sec.w2, max: c.sec.max, act: c.sec.act, fs: c.sec.fs } }, rows: list, summary: sum, serverNow: nowMs, note: 'Security events are records, not proof of misconduct. They never change marks.' };
  });
  def('mon.events', STAFFR, false, function (p, u) {
    var a = find('Attempts', S(p.attemptId)); if (!a) throw bad('Attempt not found');
    var q = quizById(a.quizId); if (!q || !classAllowed(u, q.cls)) throw forbid('This attempt is not in your classes');
    var stu = find('Users', a.studentId); if (!stu || !viewStudent(u, stu)) throw forbid('This student is not in your classes');
    var st = stateGet(a.id), evs = where('SecEvents', function (e) { return e.attemptId === a.id; }).map(clean);
    var have = {}; evs.forEach(function (e) { have[e.cid] = 1; });
    if (st) st.evs.forEach(function (e) { if (!have[e.cid]) evs.push({ type: e.type, ts: e.ts, sev: e.sev, desc: e.desc, sess: e.sess, warn: e.warn, cid: e.cid }); });
    evs.sort(function (x, y) { return x.ts - y.ts; });
    var cat = {}; evs.forEach(function (e) { cat[e.type] = (cat[e.type] || 0) + 1; });
    return { attempt: { id: a.id, name: stu.name, status: a.status, started: a.startedAt, submitted: a.submittedAt, sneak: st ? st.sn : a.sneak, warns: st ? st.wn : a.warns, late: a.late, how: (a.flags || {}).how || '' },
             events: evs, categories: cat, note: 'These are recorded events. They are not proof of misconduct and have not changed the marks.' };
  });

  /* ---- manual evaluation ---- */
  def('eval.list', STAFFR, false, function (p, u) {
    var q = find('Quizzes', S(p.quizId)); if (!q) throw bad('Quiz not found');
    if (!classAllowed(u, q.cls) || !canTeach(u, q.cls, q.subject) && !(u.role === 'admin' || u.role === 'hm')) throw forbid('This quiz is not in your subjects');
    var qs = qlist(q), nm = nameMap(), out = [];
    where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started'; }).forEach(function (a) {
      var s = nm[a.studentId]; if (!s || !viewStudent(u, s)) return;
      var st = stateFromRow(a), items = [];
      Object.keys(a.detail || {}).forEach(function (i) {
        var d = a.detail[i], x = qs[i]; if (!x || x.t !== 'short' || !x.man) return;
        var given = (st.ck || {})[i];
        items.push({ qid: Number(i), q: x.q, max: x.m, resp: (a.answers || {})[i] || '', given: given === undefined ? null : given, hint: x.e || '', model: (x.a || []).join(' / ') });
      });
      if (items.length) out.push({ attemptId: a.id, name: s.name, roll: s.roll, section: s.section, status: a.status, items: items });
    });
    return { quiz: { id: q.id, title: q.title }, list: out, pending: out.filter(function (r) { return r.status === 'pending'; }).length };
  });
  def('eval.grade', STAFFR, true, function (p, u) {
    var a = find('Attempts', S(p.attemptId)); if (!a || a.status === 'started') throw bad('Attempt not found');
    var q = quizById(a.quizId); if (!q) throw bad('Quiz not found');
    var stu = find('Users', a.studentId); if (!stu || !viewStudent(u, stu)) throw forbid('This student is not in your classes');
    if (!canTeach(u, q.cls, q.subject) && !(u.role === 'admin' || u.role === 'hm')) throw forbid('You can mark only your own subjects');
    var qs = qlist(q), st = stateFromRow(a), g = p.grades || {};
    Object.keys(g).forEach(function (i) {
      var x = qs[i]; if (!x || x.t !== 'short' || !x.man) throw bad('Question ' + (Number(i) + 1) + ' is not marked by the teacher');
      var m = g[i] === null || g[i] === '' ? null : Number(g[i]);
      if (m !== null && (!isFinite(m) || m < 0 || m > x.m)) throw bad('Marks for question ' + (Number(i) + 1) + ' must be between 0 and ' + x.m);
      st.ck = st.ck || {}; if (m === null) delete st.ck[i]; else st.ck[i] = r2(m);
    });
    var r = scoreAttempt(q, qs, st);
    a.score = r.score; a.total = r.total; a.detail = r.detail; a.pending = r.pending; a.status = r.pending ? 'pending' : 'done';
    var f = a.flags || {}; f.ck = st.ck; a.flags = f; update('Attempts', a);
    logEvent(u, 'quiz.evaluate', stu.name + ' - ' + q.title + ' (' + r.score + '/' + r.total + ')', q.id);
    return { score: r.score, total: r.total, pending: r.pending, status: a.status };
  });

  /* ---- audit history ---- */
  def('audit.list', STAFFR, false, function (p, u) {
    var sh = sheet('Log'), last = sh.getLastRow(), n = Math.min(3000, Math.max(0, last - 1)), out = [];
    if (n > 0) {
      var vals = sh.getRange(last - n + 1, 1, n, COLS.Log.length).getValues();
      vals.forEach(function (r) { var o = {}; COLS.Log.forEach(function (c, j) { o[c.k] = String(r[j] == null ? '' : r[j]); }); out.push(o); });
    }
    var quizzes = {}; rows('Quizzes').forEach(function (q) { quizzes[q.id] = q; });
    var allowedRef = function (ref) { if (can(u, 'log')) return true; var q = quizzes[ref]; return !!q && classAllowed(u, q.cls); };
    var text = S(p.q).toLowerCase(), act = S(p.kind), qid = S(p.quizId);
    var res = out.filter(function (r) {
      if (!/^(quiz|exam|qbank|bank|ai|comp)/.test(r.action)) return false;
      if (r.ref ? !allowedRef(r.ref) : !can(u, 'log')) return false;
      if (qid && r.ref !== qid) return false;
      if (act && r.action.indexOf(act) !== 0) return false;
      if (text && (r.action + ' ' + r.detail + ' ' + r.user).toLowerCase().indexOf(text) < 0) return false;
      return true;
    }).reverse();
    // start / submission entries come from the attempts table (cheaper than a log row for every student)
    if (!act || act === 'exam') {
      var nmm = nameMap();
      where('Attempts', function (a) { return a.quizId !== 'practice' && (!qid || a.quizId === qid) && quizzes[a.quizId] && allowedRef(a.quizId) && a.mode !== 'practice'; }).forEach(function (a) {
        var s = nmm[a.studentId], tl = quizzes[a.quizId].title, nmx = s ? s.name : '?';
        if (text && (nmx + ' ' + tl).toLowerCase().indexOf(text) < 0) return;
        res.push({ ts: Utilities.formatDate(new Date(a.startedAt), tz(), "yyyy-MM-dd'T'HH:mm:ss"), user: nmx, action: 'exam.start', detail: tl, ref: a.quizId });
        if (a.submittedAt) res.push({ ts: Utilities.formatDate(new Date(a.submittedAt), tz(), "yyyy-MM-dd'T'HH:mm:ss"), user: nmx, action: 'exam.submit', detail: tl + ' (' + (a.status) + (a.late ? ', late' : '') + ')', ref: a.quizId });
      });
      res.sort(function (x, y) { return x.ts < y.ts ? 1 : -1; });
    }
    return { items: res.slice(0, Math.min(300, num(p.limit, 150))) };
  });
}

/* ---- result / review payloads ------------------------------------------------ */
function resultOut(a, q, u, dup) {
  var c = q ? qcfg(q) : { mode: 'practice', pass: 0 };
  var vis = a.quizId === 'practice' || resultVisible(q, a), out = { attemptId: a.id, quizId: a.quizId, title: q ? q.title : 'Practice', mode: c.mode, status: a.status, late: !!a.late, dup: !!dup, pending: a.pending || 0,
    timeSec: a.submittedAt && a.startedAt ? Math.round((a.submittedAt - a.startedAt) / 1000) : 0, how: (a.flags || {}).how || '' };
  var d = a.detail || {}, ks = Object.keys(d);
  out.answered = ks.filter(function (k) { return d[k][1] !== 's'; }).length; out.count = ks.length;
  if (!vis) { out.hidden = true; out.msg = 'Your answers are saved. Your teacher will publish the results.'; if (c.result === 'afterClose') out.msg = 'Your answers are saved. Results will be shown after the exam closes.'; return out; }
  out.score = a.score; out.total = a.total; out.pct = a.total ? Math.round(a.score * 1000 / a.total) / 10 : 0;
  out.pass = c.pass ? a.score >= c.pass : null; out.passMarks = c.pass || 0;
  out.correct = ks.filter(function (k) { return d[k][1] === 'c'; }).length; out.wrong = ks.filter(function (k) { return d[k][1] === 'w'; }).length; out.skipped = ks.filter(function (k) { return d[k][1] === 's'; }).length; out.partial = ks.filter(function (k) { return d[k][1] === 'p'; }).length;
  out.provisional = (a.pending || 0) > 0;
  out.canReview = a.quizId === 'practice' ? true : reviewVisible(q, a);
  out.canRetry = a.mode === 'practice' && out.wrong + out.partial > 0;
  return out;
}
function reviewOut(a, q) {
  var qs = qlist(q), st = stateFromRow(a), d = a.detail || {}, legacy = !a.sess;
  var order = legacy ? qs.map(function (_, i) { return i; }) : attemptOrder(q, qs, st), groups = {}; quizGroups(q).forEach(function (g) { groups[g.id] = g; });
  var items = order.map(function (i) {
    var x = qs[i], perms = legacy ? null : QE.perms(x, i, st.id, st.ro), o = QE.toOrig(x, (a.answers || {})[i], perms), sc = d[i] || [0, 's'];
    var it = { id: i, t: x.t, q: x.q, o: x.o || [], p: x.p || null, s: x.s, r: x.r, img: x.img || '', cap: x.cap || '', m: x.m, e: x.e || '', earned: sc[0], st: sc[1], correct: QE.answerText(x), yours: QE.respText(x, o), g: x.g || '', sc: x.sc || '', tp: x.tp || '', ch: x.ch || '', d: x.d || '' };
    if (x.t === 'mcq' || x.t === 'ar') { it.ai = x.a; it.yi = o; } else if (x.t === 'tf') { it.ai = x.a; it.yi = o; } else if (x.t === 'msq') { it.ai = x.a; it.yi = o || []; }
    if (x.t === 'fib') it.q = x.q;
    return it;
  });
  var gs = {}; items.forEach(function (i) { if (i.g && groups[i.g]) gs[i.g] = groups[i.g]; });
  return { title: q.title, score: a.score, total: a.total, status: a.status, groups: Object.keys(gs).map(function (k) { return gs[k]; }), questions: items };
}
/* practice drawn from the question bank has no quiz row: its questions live in the attempt (qset) */
function practiceQuiz(st) {
  var a = st.qset ? { qset: st.qset } : (st.row || find('Attempts', st.id)), qs = a && a.qset ? a.qset.qs || [] : [];
  return { id: 'practice', title: a && a.qset ? a.qset.title || 'Practice' : 'Practice', cls: '', subject: a && a.qset ? a.qset.subject || '' : '', questions: qs, cfg: { mode: 'practice', fb: 'immediate', hints: true, groups: [] }, minutes: 0, published: true, shuffle: true, maxAttempts: 0 };
}
