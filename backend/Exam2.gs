/* ====================================================================
   VVM LMS - Exam engine part 2 (v4): practice from the question bank, bookmarks, student statistics and
   notifications, live competitions, the question repository, teacher analytics / reports, AI templates
   and the optional server-side AI link (keys stay in Script Properties and never reach a browser).
   ==================================================================== */

/* ---- question bank rows <-> canonical questions ----------------------------- */
function bankStatus(x) { return x.status || 'approved'; }          // rows made before v4 count as approved
function bankQ(x) {
  var c = x.d ? QE.norm(x.d) : QE.norm({ t: x.t || 'mcq', q: x.q, o: x.o, a: x.a, e: x.e, m: x.m, img: x.img });
  if (x.chapter) c.ch = x.chapter; if (x.topic) c.tp = x.topic;
  var dd = QE.normDiff(x.level); if (dd && !c.d) c.d = dd;
  if (x.tags) c.tg = String(x.tags).split(',').filter(Boolean);
  if (x.ver) c.ver = x.ver === 'none' ? undefined : x.ver; if (x.src === 'ai') c.src = 'ai';
  return c;
}
function bankOut(x, nm) {
  var o = bankQ(x); o.bid = x.id; o.cls = x.cls; o.subject = x.subject; o.status = bankStatus(x); o.uses = x.uses || 0; o.lastUsed = x.lastUsed || ''; o.by = nm && nm[x.createdBy] ? nm[x.createdBy].name : ''; o.createdAt = x.createdAt; o.updatedAt = x.updatedAt || '';
  o.vers = (x.hist || []).length; o.ver = x.ver && x.ver !== 'none' ? x.ver : 'none';
  return o;
}
function bankRec(c, d, u, ex) {
  var rec = { cls: S(d.cls), subject: clip(d.subject, 60), chapter: c.ch || '', level: c.d || 'medium', t: c.t, q: c.t === 'ar' ? (c.q || c.s) : c.q, o: c.o || null, a: typeof c.a === 'number' ? String(c.a) : JSON.stringify(c.a === undefined ? '' : c.a), e: c.e || '', m: c.m, img: c.img || '',
    d: c, topic: c.tp || '', tags: (c.tg || []).join(','), src: c.src === 'ai' ? 'ai' : 'manual', ver: c.ver || 'none', updatedAt: now(), updatedBy: u.id };
  rec.status = ['draft', 'approved'].indexOf(d.status) >= 0 ? d.status : (ex ? bankStatus(ex) : (c.src === 'ai' ? 'draft' : 'approved'));
  return rec;
}
function bankFilter2(p, u) {
  var cls = S(p.cls), subject = S(p.subject).toLowerCase(), text = S(p.q).toLowerCase(), t = S(p.t), d = S(p.d), st = S(p.status), tag = S(p.tag).toLowerCase(), tp = S(p.tp);
  var chapters = Array.isArray(p.chapters) ? p.chapters.map(S) : (S(p.chapter) ? [S(p.chapter)] : []);
  return where('QBank', function (x) {
    if (!classAllowed(u, x.cls)) return false;
    if (cls && x.cls !== cls) return false;
    if (subject && x.subject.toLowerCase() !== subject) return false;
    if (chapters.length && chapters.indexOf(x.chapter) < 0) return false;
    if (tp && x.topic !== tp) return false;
    if (t && (x.t || 'mcq') !== t) return false;
    if (d && QE.normDiff(x.level) !== d) return false;
    if (st && bankStatus(x) !== st) return false;
    if (tag && String(x.tags || '').toLowerCase().split(',').indexOf(tag) < 0) return false;
    if (text && (x.q + ' ' + x.chapter + ' ' + x.topic + ' ' + (x.tags || '')).toLowerCase().indexOf(text) < 0) return false;
    return true;
  });
}

/* ---- statistics helpers ------------------------------------------------------ */
function qMetaFor(a) {                                  // question objects of an attempt (quiz rows or practice set)
  if (a.quizId === 'practice') return (a.qset && a.qset.qs ? a.qset.qs : []).map(function (x) { return QE.norm(x); });
  var q = find('Quizzes', a.quizId); return q ? qlist(q) : [];
}
function perfOf(attempts) {                              // accuracy by chapter / topic / difficulty from attempt details
  var ch = {}, tp = {}, df = {};
  function add(map, k, c, w) { if (!k) return; var m = map[k] = map[k] || { n: 0, ok: 0, e: 0, m: 0 }; m.n++; if (c) m.ok++; m.e += w[0]; m.m += w[1]; }
  attempts.forEach(function (a) {
    var qs = qMetaFor(a), d = a.detail || {};
    Object.keys(d).forEach(function (i) {
      var x = qs[i]; if (!x) return; var good = d[i][1] === 'c' || d[i][1] === 'p' && d[i][0] >= x.m * 0.5, w = [Math.max(0, d[i][0]), x.m];
      if (d[i][1] === 'm') return;
      add(ch, x.ch, good, w); add(tp, x.tp, good, w); add(df, x.d, good, w);
    });
  });
  function fin(map) { return Object.keys(map).map(function (k) { var m = map[k]; return { k: k, n: m.n, acc: Math.round(m.ok * 1000 / m.n) / 10, pct: m.m ? Math.round(m.e * 1000 / m.m) / 10 : 0 }; }).sort(function (a, b) { return a.acc - b.acc; }); }
  return { chapters: fin(ch), topics: fin(tp), difficulty: fin(df) };
}
function myDone(u) { return where('Attempts', function (a) { return a.studentId === u.id && a.status !== 'started'; }); }
var _qzMap = null;
function quizMap() { var m = {}; rows('Quizzes').forEach(function (q) { m[q.id] = q; }); return m; }

function registerExam2_() {
  function A(name, cap) { if (cap) ACTION_CAP[name] = cap; }

  /* ================= practice from the bank ================= */
  def('x.practiceMenu', STUDENT, false, function (p, u) {
    var subs = {};
    where('QBank', function (x) { return x.cls === u.cls && bankStatus(x) === 'approved'; }).forEach(function (x) {
      var s = subs[x.subject] = subs[x.subject] || { subject: x.subject, n: 0, ch: {} };
      s.n++; var c = s.ch[x.chapter || 'General'] = s.ch[x.chapter || 'General'] || { name: x.chapter || 'General', n: 0, tp: {}, d: { easy: 0, medium: 0, hard: 0, vhard: 0 } };
      c.n++; if (x.topic) c.tp[x.topic] = (c.tp[x.topic] || 0) + 1; var dd = QE.normDiff(x.level) || 'medium'; c.d[dd]++;
    });
    var out = Object.keys(subs).sort().map(function (k) { var s = subs[k]; return { subject: s.subject, n: s.n, chapters: Object.keys(s.ch).sort().map(function (c) { var x = s.ch[c]; return { name: x.name, n: x.n, topics: Object.keys(x.tp).sort().map(function (t) { return { name: t, n: x.tp[t] }; }), d: x.d }; }) }; });
    var bm = where('Bookmarks', function (b) { return b.studentId === u.id; }).length;
    return { subjects: out, bookmarks: bm };
  });

  function pickBank(u, p) {
    var chapters = (Array.isArray(p.chapters) ? p.chapters : []).map(S), tp = S(p.topic), d = S(p.d), subj = S(p.subject);
    return where('QBank', function (x) {
      if (x.cls !== u.cls || bankStatus(x) !== 'approved') return false;
      if (subj && x.subject !== subj) return false;
      if (chapters.length && chapters.indexOf(x.chapter || 'General') < 0) return false;
      if (tp && x.topic !== tp) return false;
      if (d && (QE.normDiff(x.level) || 'medium') !== d) return false;
      return true;
    });
  }
  function shuffled(list) { var a = list.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function resolveRef(u, ref) {                           // bookmark ref -> canonical question (with bid)
    var m = /^b:(.+)$/.exec(ref), q;
    if (m) { var x = find('QBank', m[1]); if (!x || x.cls !== u.cls) return null; q = bankQ(x); q.bid = x.id; return q; }
    m = /^q:([^:]+):(\d+)$/.exec(ref);
    if (m) { var z = find('Quizzes', m[1]); if (!z || z.cls !== u.cls || !z.published) return null; var qq = qlist(z)[Number(m[2])]; if (!qq) return null; q = JSON.parse(JSON.stringify(qq)); q.bid = ref; return q; }
    return null;
  }
  def('x.practiceStart', STUDENT, true, function (p, u) {
    var n = Math.min(30, Math.max(3, Math.round(num(p.n, 10)))), list = [], title = 'Practice', subject = S(p.subject);
    if (p.retry) {
      var prev = find('Attempts', S(p.retry));
      if (!prev || prev.studentId !== u.id || prev.status === 'started') throw bad('Attempt not found');
      var qs = qMetaFor(prev), d = prev.detail || {};
      Object.keys(d).forEach(function (i) { if (d[i][1] === 'w' || d[i][1] === 's' || d[i][1] === 'p') { var q = JSON.parse(JSON.stringify(qs[i])); q.bid = (prev.quizId === 'practice' ? (qs[i].bid || '') : 'q:' + prev.quizId + ':' + i); list.push(q); } });
      if (!list.length) throw bad('There were no wrong answers to retry. Well done!');
      title = 'Retry: wrong answers';
      var pq = prev.quizId === 'practice' ? (prev.qset || {}) : find('Quizzes', prev.quizId); subject = pq ? pq.subject || '' : '';
    } else if (p.bookmarks) {
      where('Bookmarks', function (b) { return b.studentId === u.id; }).forEach(function (b) { var q = resolveRef(u, b.ref); if (q) list.push(q); });
      if (!list.length) throw bad('You have not saved any questions yet');
      title = 'My saved questions';
    } else {
      var rows_ = pickBank(u, p);
      if (!rows_.length) throw bad('There are no questions for this choice yet. Try another chapter.');
      list = shuffled(rows_).slice(0, n).map(function (x) { var q = bankQ(x); q.bid = 'b:' + x.id; return q; });
      var chs = (Array.isArray(p.chapters) ? p.chapters : []).filter(Boolean);
      title = (subject || 'Practice') + (chs.length ? ' - ' + chs.slice(0, 2).join(', ') + (chs.length > 2 ? '...' : '') : '') + (p.topic ? ' - ' + p.topic : '');
    }
    list = list.slice(0, 30).map(function (q) { var c = QE.norm(q); c.bid = q.bid; return c; });
    var qset = { title: clip(title, 100), subject: subject, qs: list }, nowMs = Date.now(), mins = Math.max(0, Math.min(180, Math.round(num(p.timer, 0))));
    var row = insert('Attempts', { quizId: 'practice', studentId: u.id, answers: {}, score: null, total: null, startedAt: nowMs, submittedAt: null, status: 'started', mode: 'practice', sess: sessId(), endsAt: mins ? nowMs + mins * 60000 : null, lastSeen: nowMs, sneak: 0, warns: 0, detail: null, flags: { ro: true, rq: false, pl: 0, rv: [], cur: 0 }, pending: 0, late: false, qset: qset });
    var st = stateFromRow(row); statePut(st);
    var pz = practiceQuiz(st), pay = startPayload(st, pz, u, false); pay.quizId = 'practice'; pay.title = qset.title; pay.subject = subject; pay.cfg.timer = mins > 0;
    return pay;
  });
  def('x.bookmark', STUDENT, true, function (p, u) {
    var a = find('Attempts', S(p.attemptId)); if (!a || a.studentId !== u.id) throw bad('Attempt not found');
    if (a.mode !== 'practice' && a.status === 'started') throw forbid('Questions of a running exam cannot be saved');
    var i = Math.round(num(p.qid, -1)), qs = qMetaFor(a); if (!qs[i]) throw bad('Question not found');
    var ref = a.quizId === 'practice' ? (qs[i].bid || '') : 'q:' + a.quizId + ':' + i; if (!ref) throw bad('This question cannot be saved');
    var ex = where('Bookmarks', function (b) { return b.studentId === u.id && b.ref === ref; })[0];
    if (p.on === false || (p.on === undefined && ex)) { if (ex) removeRows('Bookmarks', [ex]); return { on: false, ref: ref }; }
    if (!ex) { if (where('Bookmarks', function (b) { return b.studentId === u.id; }).length >= 100) throw bad('You can save up to 100 questions'); insert('Bookmarks', { studentId: u.id, ref: ref, at: Date.now() }); }
    return { on: true, ref: ref };
  });
  def('x.bookmarks', STUDENT, false, function (p, u) {
    var out = []; where('Bookmarks', function (b) { return b.studentId === u.id; }).forEach(function (b) { var q = resolveRef(u, b.ref); if (q) out.push({ ref: b.ref, q: q.q || q.s, t: q.t, ch: q.ch || '', tp: q.tp || '' }); });
    return out;
  });

  /* ================= student statistics ================= */
  def('x.stats', STUDENT, false, function (p, u) {
    var qm = quizMap(), done = myDone(u), formal = done.filter(function (a) { return isFormal(a) && qm[a.quizId] && resultVisible(qm[a.quizId], a); }), prac = done.filter(function (a) { return !isFormal(a); });
    function row(a) { var q = qm[a.quizId]; return { id: a.id, title: a.quizId === 'practice' ? (a.qset ? a.qset.title : 'Practice') : (q ? q.title : '(deleted)'), subject: q ? q.subject : (a.qset ? a.qset.subject : ''), at: a.submittedAt, score: a.score, total: a.total, pct: a.total ? Math.round(a.score * 1000 / a.total) / 10 : 0, secs: a.submittedAt && a.startedAt ? Math.round((a.submittedAt - a.startedAt) / 1000) : 0, mode: a.mode || 'exam', provisional: (a.pending || 0) > 0 }; }
    var fr = formal.map(row).sort(function (a, b) { return a.at - b.at; }), pr = prac.map(row).sort(function (a, b) { return a.at - b.at; });
    var tot = 0, cor = 0, ans = 0;
    done.forEach(function (a) { if (a.quizId !== 'practice' && qm[a.quizId] && !resultVisible(qm[a.quizId], a)) return; Object.keys(a.detail || {}).forEach(function (i) { var s = a.detail[i][1]; if (s === 'm') return; tot++; if (s !== 's') ans++; if (s === 'c') cor++; }); });
    var open = where('Quizzes', function (q) { return q.cls === u.cls && q.published && qcfg(q).mode === 'exam' && quizStatus(q) === 'open'; });
    var tried = {}; done.forEach(function (a) { tried[a.quizId] = 1; });
    var shownDone = done.filter(function (a) { return a.quizId === 'practice' || !qm[a.quizId] || resultVisible(qm[a.quizId], a); });
    var best = null; fr.forEach(function (r) { if (!best || r.pct > best.pct) best = r; });
    var pbs = {}; fr.concat(pr).forEach(function (r) { if (!pbs[r.title] || r.pct > pbs[r.title].pct) pbs[r.title] = r; });
    var avg = fr.length ? Math.round(fr.reduce(function (t, r) { return t + r.pct; }, 0) * 10 / fr.length) / 10 : null;
    return { summary: { attempted: Object.keys(tried).filter(function (k) { return k !== 'practice'; }).length, completedExams: fr.length, pendingExams: open.filter(function (q) { return !tried[q.id]; }).length, practiceSessions: pr.length, avgPct: avg, accuracy: ans ? Math.round(cor * 1000 / ans) / 10 : null, avgSecs: fr.length ? Math.round(fr.reduce(function (t, r) { return t + r.secs; }, 0) / fr.length) : 0, best: best },
             exams: fr.slice(-30).reverse(), practice: pr.slice(-30).reverse(), series: fr.slice(-12).map(function (r) { return { t: r.title, pct: r.pct }; }), practiceSeries: pr.slice(-12).map(function (r) { return { t: r.title, pct: r.pct }; }),
             perf: perfOf(shownDone), personalBests: Object.keys(pbs).slice(0, 12).map(function (k) { return { title: k, pct: pbs[k].pct }; }) };
  });
  def('x.recommend', STUDENT, false, function (p, u) {
    var qm = quizMap(), agg = {};
    myDone(u).forEach(function (a) {
      if (a.quizId !== 'practice' && qm[a.quizId] && !resultVisible(qm[a.quizId], a)) return;
      var qs = qMetaFor(a), subj = a.quizId === 'practice' ? (a.qset ? a.qset.subject : '') : (qm[a.quizId] ? qm[a.quizId].subject : '');
      Object.keys(a.detail || {}).forEach(function (i) {
        var x = qs[i], s = a.detail[i][1]; if (!x || s === 'm' || !x.ch) return;
        var k = subj + '||' + x.ch, m = agg[k] = agg[k] || { subject: subj, chapter: x.ch, n: 0, ok: 0 }; m.n++; if (s === 'c') m.ok++;
      });
    });
    var avail = {}; where('QBank', function (x) { return x.cls === u.cls && bankStatus(x) === 'approved'; }).forEach(function (x) { var k = x.subject + '||' + (x.chapter || 'General'); avail[k] = (avail[k] || 0) + 1; });
    var out = Object.keys(agg).map(function (k) { var m = agg[k]; return { subject: m.subject, chapter: m.chapter, n: m.n, acc: Math.round(m.ok * 1000 / m.n) / 10, avail: avail[k] || 0 }; })
      .filter(function (m) { return m.n >= 3 && m.acc < 75 && m.avail > 0; }).sort(function (a, b) { return a.acc - b.acc; }).slice(0, 5);
    return { items: out };
  });
  def('x.notifs', STUDENT, false, function (p, u) {
    var qm = quizMap(), out = [], t = Date.now(), done = myDone(u), tried = {}, nmin = nowMin();
    done.forEach(function (a) { tried[a.quizId] = 1; });
    where('Quizzes', function (q) { return q.cls === u.cls && q.published; }).forEach(function (q) {
      var c = qcfg(q), st = quizStatus(q), when = q.updatedAt || q.createdAt || '';
      var label = c.mode === 'practice' ? 'Practice' : c.mode === 'competition' ? 'Competition' : 'Exam';
      if (st === 'open' && !tried[q.id]) out.push({ id: 'open:' + q.id, kind: 'open', title: label + ' open: ' + q.title, text: q.subject + (q.openTill ? ' - closes ' + q.openTill.replace('T', ' ') : ''), at: when, link: '#/quiz' });
      if (st === 'upcoming' && q.openFrom && istMs(q.openFrom) - t < 86400000) out.push({ id: 'soon:' + q.id, kind: 'soon', title: label + ' opens soon: ' + q.title, text: 'Opens ' + q.openFrom.replace('T', ' '), at: when, link: '#/quiz' });
      if (st === 'open' && !tried[q.id] && q.openTill && istMs(q.openTill) - t < 86400000 && istMs(q.openTill) > t) out.push({ id: 'closing:' + q.id, kind: 'closing', title: 'Closing soon: ' + q.title, text: 'Closes ' + q.openTill.replace('T', ' '), at: when, link: '#/quiz' });
      if (st === 'open' && when && Date.parse(when + '+05:30') > t - 7 * 86400000 && tried[q.id]) { /* already attempted: no "new" notice */ }
    });
    done.forEach(function (a) {
      var q = qm[a.quizId]; if (!q || !isFormal(a) || !a.submittedAt || a.submittedAt < t - 14 * 86400000) return;
      if (resultVisible(q, a) && qcfg(q).mode !== 'practice') out.push({ id: 'res:' + a.id, kind: 'result', title: 'Result ready: ' + q.title, text: (a.pending ? 'Provisional - ' : '') + a.score + ' / ' + a.total, at: Utilities.formatDate(new Date(a.submittedAt), tz(), "yyyy-MM-dd'T'HH:mm:ss"), link: '#/quiz' });
      if (a.status === 'done' && a.flags && a.flags.ck && Object.keys(a.flags.ck).length) out.push({ id: 'eval:' + a.id, kind: 'eval', title: 'Your written answers were marked: ' + q.title, text: a.score + ' / ' + a.total, at: Utilities.formatDate(new Date(a.submittedAt), tz(), "yyyy-MM-dd'T'HH:mm:ss"), link: '#/quiz' });
    });
    out.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return { items: out.slice(0, 20) };
  });

  /* ================= competitions ================= */
  function liveGet(quizId) {
    try { var v = cacheC().get('L_' + quizId); if (v) return JSON.parse(v); } catch (e) {}
    var r = find('Live', quizId), lv = r ? { state: r.state, qi: r.qi, qAt: r.qAt, qSec: r.qSec } : { state: 'idle', qi: -1, qAt: 0, qSec: 0 };
    try { cacheC().put('L_' + quizId, JSON.stringify(lv), 21600); } catch (e) {}
    return lv;
  }
  function livePut(quizId, lv) {
    var r = find('Live', quizId), rec = { id: quizId, state: lv.state, qi: lv.qi, qAt: lv.qAt, qSec: lv.qSec, updated: Date.now() };
    if (r) { Object.keys(rec).forEach(function (k) { r[k] = rec[k]; }); update('Live', r); } else insert('Live', rec);
    try { cacheC().put('L_' + quizId, JSON.stringify({ state: lv.state, qi: lv.qi, qAt: lv.qAt, qSec: lv.qSec }), 21600); } catch (e) {}
  }
  function compQuiz(id, u) {
    var q = find('Quizzes', S(id)); if (!q) throw bad('Competition not found');
    if (qcfg(q).mode !== 'competition') throw bad('This is not a competition');
    if (u && u.role === 'student') { if (q.cls !== u.cls || !q.published) throw bad('Competition not found'); }
    return q;
  }
  function board(q) {                                       // individual + team standings from CompAns (server computed)
    var ans = where('CompAns', function (a) { return a.quizId === q.id; }), pl = where('CompPlayers', function (a) { return a.quizId === q.id; }), by = {}, qs = qlist(q);
    pl.forEach(function (x) { by[x.studentId] = { id: x.studentId, name: x.name, team: x.team || '', pts: 0, ok: 0, n: 0, ms: 0 }; });
    var perQ = {};
    ans.forEach(function (a) { var b = by[a.studentId]; if (!b) return; b.pts += a.pts; b.n++; if (a.ok) { b.ok++; b.ms += a.ms; } var s = perQ[a.qi] = perQ[a.qi] || { n: 0, ok: 0 }; s.n++; if (a.ok) s.ok++; });
    var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return (b.pts - a.pts) || (a.ms - b.ms) || a.name.localeCompare(b.name); });
    var rank = 0, prev = null; list.forEach(function (x, i) { if (!prev || x.pts !== prev.pts || x.ms !== prev.ms) rank = i + 1; x.rank = rank; prev = x; });
    var teams = {}; list.forEach(function (x) { if (!x.team) return; var t = teams[x.team] = teams[x.team] || { name: x.team, pts: 0, members: 0, ok: 0 }; t.pts += x.pts; t.members++; t.ok += x.ok; });
    var tl = Object.keys(teams).map(function (k) { var t = teams[k]; t.avg = Math.round(t.pts / t.members); return t; }).sort(function (a, b) { return b.pts - a.pts; });
    return { players: list, teams: tl, perQ: perQ, joined: pl.length, answered: ans.length, questions: qs.length };
  }
  function qView(q, i, u, lv, withAnswer) {
    var x = qlist(q)[i]; if (!x) return null;
    var perms = QE.perms(x, i, q.id + ':' + u.id, qcfg(q).ro), v = QE.forStudent(x, i, perms);
    if (x.g) { var g = quizGroups(q).filter(function (gg) { return gg.id === x.g; })[0]; if (g) v.group = g; }
    if (withAnswer) { v.answer = QE.answerText(x); v.explain = x.e || ''; }
    return v;
  }
  A('comp.control', 'content'); A('comp.state', 'view'); A('comp.board', 'view');
  def('comp.control', STAFF, true, function (p, u) {
    var q = compQuiz(p.quizId); gateContent('quizzes', u, q.cls, q.subject);
    var lv = liveGet(q.id), c = qcfg(q), op = S(p.op), n = qlist(q).length, nowMs = Date.now();
    if (!q.published) throw bad('Publish the competition first');
    if (op === 'open') { if (lv.state !== 'idle') throw bad('Reset the competition first'); lv = { state: 'lobby', qi: -1, qAt: 0, qSec: 0 }; }
    else if (op === 'start') { if (lv.state !== 'lobby') throw bad('Open the lobby first'); lv = { state: 'q', qi: 0, qAt: nowMs, qSec: c.comp.perQ }; }
    else if (op === 'reveal') { if (lv.state !== 'q') throw bad('No question is running'); lv.state = 'reveal'; }
    else if (op === 'next') {
      if (lv.state !== 'q' && lv.state !== 'reveal') throw bad('Start the competition first');
      if (lv.qi + 1 >= n) lv = { state: 'end', qi: lv.qi, qAt: lv.qAt, qSec: lv.qSec }; else lv = { state: 'q', qi: lv.qi + 1, qAt: nowMs, qSec: c.comp.perQ };
    }
    else if (op === 'end') { lv.state = 'end'; }
    else if (op === 'reset') {
      removeRows('CompPlayers', where('CompPlayers', function (a) { return a.quizId === q.id; })); removeRows('CompAns', where('CompAns', function (a) { return a.quizId === q.id; }));
      lv = { state: 'idle', qi: -1, qAt: 0, qSec: 0 };
    } else throw bad('Unknown control');
    livePut(q.id, lv); logEvent(u, 'comp.' + op, q.title + (lv.qi >= 0 ? ' (question ' + (lv.qi + 1) + ')' : ''), q.id);
    return lv;
  });
  def('comp.state', STAFF, false, function (p, u) {
    var q = compQuiz(p.quizId); if (!classAllowed(u, q.cls)) throw forbid('Not in your classes');
    var lv = liveGet(q.id), b = board(q), c = qcfg(q), nowMs = Date.now(), qs = qlist(q);
    var cur = lv.qi >= 0 ? qs[lv.qi] : null;
    var stu = studentsOf(q.cls, '', true).filter(function (s) { return viewStudent(u, s); }).length;
    return { quiz: { id: q.id, title: q.title, subject: q.subject, cls: q.cls, questions: qs.length, perQ: c.comp.perQ, teams: c.comp.teams, speed: c.comp.speed }, live: lv, left: lv.state === 'q' ? Math.max(0, Math.round((lv.qAt + lv.qSec * 1000 - nowMs) / 1000)) : 0,
      current: cur ? { n: lv.qi + 1, q: cur.q || cur.s, t: cur.t, answer: QE.answerText(cur), stats: b.perQ[lv.qi] || { n: 0, ok: 0 } } : null,
      joined: b.joined, classSize: stu, players: b.players.slice(0, 100), teams: b.teams, answeredNow: (b.perQ[lv.qi] || { n: 0 }).n, perQ: qs.map(function (x, i) { var s = b.perQ[i] || { n: 0, ok: 0 }; return { n: i + 1, q: (x.q || x.s || '').slice(0, 80), answered: s.n, ok: s.ok }; }) };
  });
  def('comp.board', STAFF, false, function (p, u) {
    var q = compQuiz(p.quizId); if (!classAllowed(u, q.cls)) throw forbid('Not in your classes');
    var b = board(q), qs = qlist(q);
    return { quiz: { id: q.id, title: q.title, cls: q.cls, subject: q.subject }, state: liveGet(q.id).state, players: b.players, teams: b.teams, joined: b.joined, perQ: qs.map(function (x, i) { var s = b.perQ[i] || { n: 0, ok: 0 }; return { n: i + 1, q: (x.q || x.s || '').slice(0, 100), answered: s.n, ok: s.ok, pct: s.n ? Math.round(s.ok * 100 / s.n) : 0 }; }) };
  });

  def('c.state', STUDENT, false, function (p, u) {
    var q = compQuiz(p.quizId, u), lv = liveGet(q.id), c = qcfg(q), nowMs = Date.now();
    var me = where('CompPlayers', function (x) { return x.quizId === q.id && x.studentId === u.id; })[0];
    var out = { id: q.id, title: q.title, subject: q.subject, state: lv.state, qi: lv.qi, total: qlist(q).length, serverNow: nowMs, joined: !!me, team: me ? me.team : '', teams: c.comp.teams, perQ: lv.qSec, speed: c.comp.speed };
    if (lv.state === 'q') {
      out.left = Math.max(0, Math.round((lv.qAt + lv.qSec * 1000 - nowMs) / 100) / 10); out.endsAt = lv.qAt + lv.qSec * 1000;
      var did = false; try { did = !!cacheC().get('CA_' + q.id + '_' + lv.qi + '_' + u.id); } catch (e) {}
      if (!did && me) did = where('CompAns', function (a) { return a.quizId === q.id && a.studentId === u.id && a.qi === lv.qi; }).length > 0;
      out.answered = did;
      if (me && Number(p.have) !== lv.qi) out.question = qView(q, lv.qi, u, lv, false);
    }
    if (lv.state === 'reveal' || lv.state === 'end') {
      var b = board(q), mine = b.players.filter(function (x) { return x.id === u.id; })[0];
      out.top = b.players.slice(0, c.comp.top).map(function (x) { return { name: x.name, pts: x.pts, rank: x.rank, team: x.team }; });
      out.teamsBoard = b.teams; out.me = mine ? { rank: mine.rank, pts: mine.pts, ok: mine.ok, n: mine.n } : null; out.joinedCount = b.joined;
      if (lv.state === 'reveal') {
        var cx = qlist(q)[lv.qi], my = where('CompAns', function (a) { return a.quizId === q.id && a.studentId === u.id && a.qi === lv.qi; })[0];
        out.reveal = { answer: QE.answerText(cx), explain: cx.e || '', mine: my ? { ok: my.ok, pts: my.pts } : null, stats: b.perQ[lv.qi] || { n: 0, ok: 0 } };
        if (Number(p.have) !== lv.qi) out.question = qView(q, lv.qi, u, lv, false);
      }
      if (lv.state === 'end') out.winners = b.players.slice(0, 3).map(function (x) { return { name: x.name, pts: x.pts, rank: x.rank, team: x.team }; });
    }
    if (lv.state === 'lobby') out.joinedCount = where('CompPlayers', function (x) { return x.quizId === q.id; }).length;
    return out;
  });
  def('c.join', STUDENT, true, function (p, u) {
    var q = compQuiz(p.quizId, u), lv = liveGet(q.id), c = qcfg(q);
    if (lv.state === 'idle') throw bad('The teacher has not opened this competition yet');
    if (lv.state === 'end') throw bad('This competition has ended');
    var ex = where('CompPlayers', function (x) { return x.quizId === q.id && x.studentId === u.id; })[0];
    if (ex) return { joined: true, team: ex.team };
    var team = '';
    if (c.comp.teams.length) {
      team = S(p.team);
      if (c.comp.teams.indexOf(team) < 0) {                  // not chosen: put the student in the smallest team
        var cnt = {}; c.comp.teams.forEach(function (t) { cnt[t] = 0; }); where('CompPlayers', function (x) { return x.quizId === q.id; }).forEach(function (x) { if (cnt[x.team] !== undefined) cnt[x.team]++; });
        team = c.comp.teams.slice().sort(function (a, b) { return cnt[a] - cnt[b]; })[0];
      }
    }
    insert('CompPlayers', { quizId: q.id, studentId: u.id, name: u.name, team: team, joinedAt: Date.now() });
    return { joined: true, team: team };
  });
  def('c.answer', STUDENT, true, function (p, u) {
    var q = compQuiz(p.quizId, u), lv = liveGet(q.id), c = qcfg(q), nowMs = Date.now(), qi = Math.round(num(p.qi, -1));
    var me = where('CompPlayers', function (x) { return x.quizId === q.id && x.studentId === u.id; })[0];
    if (!me) throw bad('Join the competition first');
    if (lv.state !== 'q' || lv.qi !== qi) return { late: true, msg: 'This question is closed' };
    var ms = nowMs - lv.qAt; if (ms > lv.qSec * 1000 + 1500) return { late: true, msg: 'Time is up' };
    if (where('CompAns', function (a) { return a.quizId === q.id && a.studentId === u.id && a.qi === qi; }).length) return { dup: true };
    var x = qlist(q)[qi], perms = QE.perms(x, qi, q.id + ':' + u.id, c.ro), o = QE.toOrig(x, cleanResp(p.resp), perms), s = QE.score(x, o);
    var ratio = x.m ? Math.max(0, s.e) / x.m : 0, speed = c.comp.speed ? 0.5 + 0.5 * (1 - Math.min(1, Math.max(0, ms) / (lv.qSec * 1000))) : 1;
    var pts = Math.round(c.comp.base * x.m * ratio * speed), ok = s.st === 'c';
    insert('CompAns', { quizId: q.id, studentId: u.id, qi: qi, resp: cleanResp(p.resp), at: nowMs, ms: Math.min(ms, lv.qSec * 1000), pts: pts, ok: ok, team: me.team });
    try { cacheC().put('CA_' + q.id + '_' + qi + '_' + u.id, '1', 3600); } catch (e) {}
    return { saved: true };
  });
  def('c.history', STUDENT, false, function (p, u) {
    var out = [];
    where('CompPlayers', function (x) { return x.studentId === u.id; }).forEach(function (pl) {
      var q = find('Quizzes', pl.quizId); if (!q || liveGet(q.id).state !== 'end') return;
      var b = board(q), me = b.players.filter(function (x) { return x.id === u.id; })[0];
      out.push({ quizId: q.id, title: q.title, subject: q.subject, rank: me ? me.rank : null, pts: me ? me.pts : 0, of: b.joined, win: me && me.rank <= 3 });
    });
    return out;
  });
  def('c.cert', STUDENT, false, function (p, u) {
    var q = compQuiz(p.quizId, u); if (liveGet(q.id).state !== 'end') throw bad('The competition has not finished');
    var b = board(q), me = b.players.filter(function (x) { return x.id === u.id; })[0]; if (!me || !me.n) throw bad('You did not take part in this competition');
    return { name: u.name, cls: u.cls, section: u.section, title: q.title, subject: q.subject, kind: me.rank <= 3 ? 'winner' : 'participation', rank: me.rank, pts: me.pts, of: b.joined, date: today(), school: settings().schoolName };
  });

  /* ================= question repository (bank2) ================= */
  A('bank2.list', 'view'); A('bank2.save', 'qbank'); A('bank2.bulk', 'qbank'); A('bank2.status', 'qbank'); A('bank2.del', 'qbank'); A('bank2.dup', 'qbank'); A('bank2.pick', 'content'); A('bank2.use', 'content'); A('bank2.export', 'qbank|export'); A('bank2.history', 'view');
  def('bank2.list', STAFF, false, function (p, u) {
    var list = bankFilter2(p, u).sort(function (a, b) { return (b.updatedAt || b.createdAt) < (a.updatedAt || a.createdAt) ? -1 : 1; });
    var all = bankFilter2({ cls: p.cls, subject: p.subject }, u), chs = {}, tps = {}, tags = {}, st = { draft: 0, approved: 0 };
    all.forEach(function (x) { if (x.chapter) chs[x.chapter] = (chs[x.chapter] || 0) + 1; if (x.topic) tps[x.topic] = (tps[x.topic] || 0) + 1; String(x.tags || '').split(',').filter(Boolean).forEach(function (t) { tags[t] = (tags[t] || 0) + 1; }); st[bankStatus(x)]++; });
    var off = Math.max(0, num(p.offset, 0)), lim = Math.min(100, Math.max(1, num(p.limit, 40))), nm = nameMap();
    return { items: list.slice(off, off + lim).map(function (x) { return bankOut(x, nm); }), total: list.length, chapters: chs, topics: tps, tags: tags, counts: st };
  });
  def('bank2.history', STAFF, false, function (p, u) {
    var x = find('QBank', S(p.id)); if (!x || !classAllowed(u, x.cls)) throw bad('Question not found');
    return { versions: (x.hist || []).map(function (h) { return { at: h.at, by: h.by, q: h.q }; }) };
  });
  function saveBankItem(d, u, ex, rest) {
    var cls = S(d.cls), subject = clip(d.subject, 60);
    if (!cls) throw bad('Class is required'); if (!subject) throw bad('Subject is required');
    if (!canTeach(u, cls, subject)) throw forbid('You can add questions only for your own classes and subjects');
    var c = QE.norm(d), is = QE.validate(c).filter(function (v) { return v.l === 'e'; });
    if (is.length) throw bad(is[0].m);
    if (ex && !canTeach(u, ex.cls, ex.subject)) throw forbid('You can change only your own subjects\' questions');
    var rec = bankRec(c, d, u, ex);
    if (ex) {
      var h = ex.hist || []; h.unshift({ at: now(), by: u.id, q: bankQ(ex) }); rec.hist = h.slice(0, 5);
      Object.keys(rec).forEach(function (k) { ex[k] = rec[k]; }); rest.upd.push(ex);
    } else { rec.id = newId() + rest.n++; rec.createdBy = u.id; rec.createdAt = now(); rec.uses = 0; rec.hist = []; rest.add.push(rec); }
    return rec;
  }
  def('bank2.save', STAFF, true, function (p, u) {
    var d = p.item || {}, ex = d.id ? find('QBank', S(d.id)) : null; if (d.id && !ex) throw bad('Question not found');
    var rest = { add: [], upd: [], n: 0 }, rec = saveBankItem(d, u, ex, rest);
    var sim = []; var cq = rec.d;
    where('QBank', function (x) { return x.cls === rec.cls && x.subject === rec.subject && (!ex || x.id !== ex.id); }).forEach(function (x) { var s = QE.similar((cq.q || cq.s || ''), (x.q || '')); if (s >= 0.8) sim.push({ id: x.id, q: x.q, sim: Math.round(s * 100) / 100 }); });
    updateMany('QBank', rest.upd); insertMany('QBank', rest.add);
    logEvent(u, 'bank.save', (ex ? 'updated ' : 'added ') + (rec.q || '').slice(0, 60));
    return { id: ex ? ex.id : rest.add[0].id, similar: sim.slice(0, 3) };
  });
  def('bank2.bulk', STAFF, true, function (p, u) {
    var items = Array.isArray(p.items) ? p.items : []; if (!items.length) throw bad('Nothing to save'); if (items.length > 60) throw bad('Maximum 60 questions per import');
    var rest = { add: [], upd: [], n: 0 }, skipped = [];
    var base = { cls: S(p.cls), subject: clip(p.subject, 60), status: p.status };
    items.forEach(function (it, i) {
      try { var d = JSON.parse(JSON.stringify(it)); d.cls = base.cls || d.cls; d.subject = base.subject || d.subject; d.status = base.status || d.status; d.src = p.ai ? 'ai' : d.src; delete d.id; saveBankItem(d, u, null, rest); }
      catch (e) { skipped.push({ i: i, error: e instanceof ApiError ? e.message : 'invalid' }); }
    });
    insertMany('QBank', rest.add);
    logEvent(u, p.ai ? 'ai.import' : 'bank.import', rest.add.length + ' question(s) added to the bank' + (skipped.length ? ', ' + skipped.length + ' skipped' : '') + (p.ai ? ' (AI generated, teacher approved)' : ''));
    return { added: rest.add.length, skipped: skipped };
  });
  def('bank2.status', STAFF, true, function (p, u) {
    var ids = {}; (Array.isArray(p.ids) ? p.ids : []).forEach(function (x) { ids[S(x)] = 1; });
    var st = p.status === 'draft' ? 'draft' : 'approved', ver = ['none', 'teacher', 'official'].indexOf(p.ver) >= 0 ? p.ver : null;
    var list = where('QBank', function (x) { return ids[x.id]; });
    list.forEach(function (x) { if (!canTeach(u, x.cls, x.subject)) throw forbid('You can change only your own subjects\' questions'); if (p.status) x.status = st; if (ver) { x.ver = ver; if (x.d) x.d.ver = ver === 'none' ? undefined : ver; } x.updatedAt = now(); x.updatedBy = u.id; });
    updateMany('QBank', list); logEvent(u, 'bank.status', list.length + ' question(s) -> ' + (p.status ? st : 'verification ' + ver));
    return { changed: list.length };
  });
  def('bank2.del', STAFF, true, function (p, u) {
    var ids = {}; (Array.isArray(p.ids) ? p.ids : [p.id]).forEach(function (x) { ids[S(x)] = 1; });
    var gone = where('QBank', function (x) { return ids[x.id]; });
    gone.forEach(function (x) { if (!canTeach(u, x.cls, x.subject)) throw forbid('You can delete only your own subjects\' questions'); });
    removeRows('QBank', gone); logEvent(u, 'bank.delete', gone.length + ' question(s)');
    return { deleted: gone.length };
  });
  def('bank2.dup', STAFF, true, function (p, u) {
    var x = find('QBank', S(p.id)); if (!x) throw bad('Question not found');
    if (!canTeach(u, x.cls, x.subject)) throw forbid('You can copy only your own subjects\' questions');
    var rec = clean(x); rec.id = newId(); rec.createdBy = u.id; rec.createdAt = now(); rec.status = 'draft'; rec.uses = 0; rec.lastUsed = ''; rec.hist = [];
    insert('QBank', rec); return { id: rec.id };
  });
  def('bank2.pick', STAFF, false, function (p, u) {
    var n = Math.min(60, Math.max(1, Math.round(num(p.n, 10)))), ex = {}; (Array.isArray(p.exclude) ? p.exclude : []).forEach(function (x) { ex[S(x)] = 1; });
    var pool = bankFilter2(p, u).filter(function (x) { return !ex[x.id] && (p.draft || bankStatus(x) === 'approved'); });
    var out = shuffled(pool).slice(0, n).map(function (x) { var q = bankQ(x); q.bid = x.id; return q; });
    return { items: out, available: pool.length };
  });
  def('bank2.use', STAFF, true, function (p, u) {
    var ids = {}; (Array.isArray(p.ids) ? p.ids : []).forEach(function (x) { ids[S(x)] = 1; });
    var list = where('QBank', function (x) { return ids[x.id]; }); list.forEach(function (x) { x.uses = (x.uses || 0) + 1; x.lastUsed = now(); }); updateMany('QBank', list); return { used: list.length };
  });
  def('bank2.export', STAFF, false, function (p, u) {
    var list = bankFilter2(p, u).slice(0, 300), qs = list.map(function (x) { return bankQ(x); });
    return { filename: 'question-bank-' + today() + '.json', json: JSON.stringify(QP.exportQuiz({ title: 'Question bank export', class: S(p.cls), subject: S(p.subject) }, qs, [])) };
  });

  /* ================= teacher analytics, results, security reports ================= */
  A('quiz.analytics', 'reports'); A('quiz.security', 'monitor'); A('exam.csv', 'export|monitor'); A('quiz.attempt', 'reports');
  function quizFor(p, u) { var q = find('Quizzes', S(p.quizId)); if (!q) throw bad('Quiz not found'); if (!classAllowed(u, q.cls)) throw forbid('This quiz is not in your classes'); return q; }
  def('quiz.analytics', STAFF, false, function (p, u) {
    var q = quizFor(p, u), qs = qlist(q), nm = nameMap(), c = qcfg(q);
    var at = where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started' && nm[a.studentId] && viewStudent(u, nm[a.studentId]); });
    var roster = studentsOf(q.cls, '', true).filter(function (s) { return viewStudent(u, s); });
    var by = {}; at.forEach(function (a) { (by[a.studentId] = by[a.studentId] || []).push(a); });
    var students = Object.keys(by).map(function (sid) {
      var list = by[sid].sort(function (a, b) { return a.startedAt - b.startedAt; }), best = list.reduce(function (m, a) { return !m || a.score > m.score ? a : m; }, null), s = nm[sid];
      var first = list[0], last = list[list.length - 1];
      return { id: sid, name: s.name, roll: s.roll, section: s.section, attempts: list.length, best: best.score, total: best.total, pct: best.total ? Math.round(best.score * 1000 / best.total) / 10 : 0, first: first.score, last: last.score, secs: Math.round((best.submittedAt - best.startedAt) / 1000), status: best.status, late: !!best.late, sneak: Math.max.apply(null, list.map(function (a) { return a.sneak || 0; })), warns: Math.max.apply(null, list.map(function (a) { return a.warns || 0; })), attemptId: best.id, pending: best.pending || 0 };
    }).sort(function (a, b) { return b.pct - a.pct; });
    var pcts = students.map(function (s) { return s.pct; }), sum = pcts.reduce(function (t, x) { return t + x; }, 0);
    var dist = []; for (var i = 0; i < 10; i++) dist.push(0); pcts.forEach(function (x) { dist[Math.min(9, Math.floor(x / 10))]++; });
    var qa = qs.map(function (x, i) { return { n: i + 1, id: i, q: (x.q || x.s || '').slice(0, 120), t: x.t, ch: x.ch || '', tp: x.tp || '', d: x.d || '', m: x.m, seen: 0, ok: 0, partial: 0, skip: 0, wrong: 0, picks: {} }; });
    at.forEach(function (a) {
      var d = a.detail || {}, st = stateFromRow(a), legacy = !a.sess;
      Object.keys(d).forEach(function (i) {
        var r = qa[i]; if (!r) return; var s = d[i][1]; r.seen++;
        if (s === 'c') r.ok++; else if (s === 'p') r.partial++; else if (s === 's') r.skip++; else if (s === 'w') r.wrong++;
        var x = qs[i];
        if (s === 'w' && (x.t === 'mcq' || x.t === 'ar' || x.t === 'tf' || x.t === 'msq')) {
          var o = QE.toOrig(x, (a.answers || {})[i], legacy ? null : QE.perms(x, i, a.id, st.ro)); if (o === null) return;
          var key = x.t === 'msq' ? o.join(',') : String(o); r.picks[key] = (r.picks[key] || 0) + 1;
        }
      });
    });
    qa.forEach(function (r) {
      var x = qs[r.id], best = null; Object.keys(r.picks).forEach(function (k) { if (!best || r.picks[k] > r.picks[best]) best = k; });
      r.acc = r.seen ? Math.round(r.ok * 1000 / r.seen) / 10 : null;
      r.common = best !== null ? { text: x.t === 'msq' ? best.split(',').map(function (j) { return x.o[j]; }).join('; ') : x.t === 'tf' ? (best === '0' ? 'True' : 'False') : x.t === 'ar' ? 'Option ' + 'ABCD'.charAt(Number(best)) : x.o[best], n: r.picks[best] } : null; delete r.picks;
    });
    var hard = qa.filter(function (r) { return r.seen >= 3 && r.acc !== null && r.acc < 50; }).sort(function (a, b) { return a.acc - b.acc; }).slice(0, 8);
    var rel = qcfg(q);
    return { quiz: { id: q.id, title: q.title, cls: q.cls, subject: q.subject, mode: c.mode, status: quizStatus(q), total: QE.totalMarks(qs), pass: c.pass, resultsOut: c.resultsOut, answersOut: c.answersOut, result: c.result, review: c.review, canEdit: can(u, 'content') && gateOK('quizzes', u, q.cls, q.subject) },
      stats: { participants: students.length, attempts: at.length, roster: roster.length, completion: roster.length ? Math.round(students.length * 1000 / roster.length) / 10 : 0, avg: students.length ? Math.round(sum * 10 / students.length) / 10 : null, high: pcts.length ? Math.max.apply(null, pcts) : null, low: pcts.length ? Math.min.apply(null, pcts) : null, pass: c.pass ? students.filter(function (s) { return s.best >= c.pass; }).length : null, pending: at.filter(function (a) { return a.status === 'pending'; }).length, late: at.filter(function (a) { return a.late; }).length },
      dist: dist, students: students, questions: qa, hard: hard, perf: perfOf(at), absent: roster.filter(function (s) { return !by[s.id]; }).map(function (s) { return { name: s.name, roll: s.roll, section: s.section }; }) };
  });
  def('quiz.attempt', STAFF, false, function (p, u) {
    var a = find('Attempts', S(p.attemptId)); if (!a) throw bad('Attempt not found');
    var q = quizById(a.quizId); if (!q || !classAllowed(u, q.cls)) throw forbid('This attempt is not in your classes');
    var s = find('Users', a.studentId); if (!s || !viewStudent(u, s)) throw forbid('This student is not in your classes');
    var r = reviewOut(a, q); r.student = { name: s.name, roll: s.roll, section: s.section }; r.late = !!a.late; r.secs = Math.round(((a.submittedAt || 0) - a.startedAt) / 1000);
    return r;
  });
  def('quiz.security', STAFF, false, function (p, u) {
    var q = quizFor(p, u), nm = nameMap(), c = qcfg(q);
    var at = where('Attempts', function (a) { return a.quizId === q.id && nm[a.studentId] && viewStudent(u, nm[a.studentId]); });
    var ids = {}; at.forEach(function (a) { ids[a.id] = a; });
    var evs = where('SecEvents', function (e) { return e.quizId === q.id && ids[e.attemptId]; }), cat = {}, per = {};
    at.forEach(function (a) { var st = a.status === 'started' ? (stateGet(a.id) || stateFromRow(a)) : null; (st ? st.evs : []).forEach(function (e) { evs.push({ attemptId: a.id, type: e.type, ts: e.ts, warn: e.warn }); }); });
    evs.forEach(function (e) { cat[e.type] = (cat[e.type] || 0) + 1; var r = per[e.attemptId] = per[e.attemptId] || { fs: 0, ms: 0, rc: 0 }; if (e.type === 'fs_exit') r.fs++; if (e.type === 'multi_session') r.ms++; if (e.type === 'reconnect' || e.type === 'disconnect' || e.type === 'resume') r.rc++; });
    var rowsR = at.map(function (a) {
      var st = a.status === 'started' ? (stateGet(a.id) || stateFromRow(a)) : null, s = nm[a.studentId], x = per[a.id] || { fs: 0, ms: 0, rc: 0 }, sn = st ? st.sn : a.sneak || 0, wn = st ? st.wn : a.warns || 0;
      return { attemptId: a.id, name: s.name, roll: s.roll, section: s.section, status: a.status, sneak: sn, warns: wn, fsExits: x.fs, multi: x.ms, interruptions: x.rc, late: !!a.late, how: (a.flags || {}).how || '', review: wn >= 3 || x.ms > 0 && sn >= c.sec.w1 };
    }).sort(function (a, b) { return b.sneak - a.sneak; });
    return { quiz: { id: q.id, title: q.title, sec: c.sec }, rows: rowsR, categories: cat, total: evs.filter(function (e) { return (c.sec.counted || []).indexOf(e.type) >= 0; }).length, needReview: rowsR.filter(function (r) { return r.review; }).length,
             note: 'These are recorded events, not verified misconduct. They never change marks. Please talk to the student before drawing any conclusion.' };
  });
  def('exam.csv', STAFF, false, function (p, u) {
    var q = quizFor(p, u), kind = S(p.kind) || 'results', stamp = today(), nm = nameMap();
    var at = where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started' && nm[a.studentId] && viewStudent(u, nm[a.studentId]); });
    if (kind === 'security') {
      if (!can(u, 'monitor')) throw forbid('Not allowed');
      var ids = {}; at.forEach(function (a) { ids[a.id] = a; });
      var ev = where('SecEvents', function (e) { return e.quizId === q.id && ids[e.attemptId]; });
      return { filename: 'security-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Time', 'Event', 'Counted warning', 'Note'], ev.map(function (e) { var s = nm[e.studentId]; return [s.cls, s.section, s.roll, s.name, Utilities.formatDate(new Date(e.ts), tz(), "yyyy-MM-dd HH:mm:ss"), e.desc, e.warn ? 'yes' : '', 'Recorded event - not proof of misconduct']; })) };
    }
    if (!can(u, 'export')) throw forbid('Your role cannot download files');
    return { filename: 'results-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Score', 'Out of', 'Percent', 'Status', 'Late', 'Minutes', 'Sneak count', 'Warnings'], at.sort(function (a, b) { return (nm[a.studentId].section + nm[a.studentId].roll) < (nm[b.studentId].section + nm[b.studentId].roll) ? -1 : 1; }).map(function (a) { var s = nm[a.studentId]; return [s.cls, s.section, s.roll, s.name, a.score, a.total, a.total ? Math.round(a.score * 1000 / a.total) / 10 : '', a.status, a.late ? 'late' : '', Math.round(((a.submittedAt || 0) - a.startedAt) / 6000) / 10, a.sneak || 0, a.warns || 0]; })) };
  });

  /* ================= AI templates, history and the optional server-side AI link ================= */
  A('aitpl.list', 'content|qbank'); A('aitpl.save', 'content|qbank'); A('aitpl.del', 'content|qbank'); A('ai.config', 'content|qbank'); A('ai.generate', 'content');
  def('aitpl.list', STAFF, false, function (p, u) {
    var kind = S(p.kind) === 'history' ? 'history' : 'template';
    return where('AiTpl', function (t) { return t.kind === kind && (t.owner === u.id || u.role === 'admin'); }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 60).map(function (t) { var o = clean(t); o.mine = t.owner === u.id; return o; });
  });
  def('aitpl.save', STAFF, true, function (p, u) {
    var kind = S(p.kind) === 'history' ? 'history' : 'template', d = p.item || {}, ex = d.id ? find('AiTpl', S(d.id)) : null;
    if (ex && ex.owner !== u.id && u.role !== 'admin') throw forbid('This template belongs to another teacher');
    var cfg = d.cfg && typeof d.cfg === 'object' ? d.cfg : null; if (!cfg) throw bad('Nothing to save');
    if (JSON.stringify(cfg).length > 30000) throw bad('This configuration is too large to save (shorten the pasted study material)');
    var o = ex || { id: newId(), owner: u.id, kind: kind, createdAt: now() };
    o.name = clip(d.name || (cfg.subject ? 'Class ' + cfg.cls + ' ' + cfg.subject : 'Template'), 80); o.cfg = cfg; o.prompt = clip(d.prompt, 12000); o.usedAt = now();
    if (kind === 'template' && !ex && where('AiTpl', function (t) { return t.owner === u.id && t.kind === 'template'; }).length >= 40) throw bad('You can keep up to 40 templates');
    if (ex) update('AiTpl', o); else insert('AiTpl', o);
    if (kind === 'history') { var old = where('AiTpl', function (t) { return t.owner === u.id && t.kind === 'history'; }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }); if (old.length > 30) removeRows('AiTpl', old.slice(30)); }
    return { id: o.id };
  });
  def('aitpl.del', STAFF, true, function (p, u) {
    var x = find('AiTpl', S(p.id)); if (!x) throw bad('Not found'); if (x.owner !== u.id && u.role !== 'admin') throw forbid('This belongs to another teacher');
    removeRows('AiTpl', [x]); return { ok: true };
  });
  var PROVIDERS = { openai: 'OpenAI', gemini: 'Google Gemini', claude: 'Anthropic Claude', custom: 'Other (OpenAI-compatible)' };
  function prop(k) { try { return PropertiesService.getScriptProperties().getProperty(k) || ''; } catch (e) { return ''; } }
  def('ai.config', STAFF, false, function (p, u) {
    return { providers: Object.keys(PROVIDERS).map(function (k) { var K = k.toUpperCase(); return { id: k, name: PROVIDERS[k], ready: !!(prop('AI_' + K + '_KEY') && prop('AI_' + K + '_MODEL') && (k !== 'custom' || prop('AI_CUSTOM_URL'))) }; }),
             help: 'Optional. In Apps Script: Project Settings > Script properties, add AI_<PROVIDER>_KEY and AI_<PROVIDER>_MODEL (for example AI_GEMINI_KEY). The key stays on the server. The copy-and-paste method always works without this.' };
  });
  function aiCall(provider, prompt) {
    var K = provider.toUpperCase(), key = prop('AI_' + K + '_KEY'), model = prop('AI_' + K + '_MODEL');
    if (!key || !model) throw bad('This AI provider is not set up. Ask the administrator (Script properties AI_' + K + '_KEY and AI_' + K + '_MODEL).');
    var url, headers = {}, body;
    if (provider === 'openai' || provider === 'custom') {
      url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : prop('AI_CUSTOM_URL'); if (!/^https:\/\//.test(url)) throw bad('Set AI_CUSTOM_URL to an https address');
      headers = { Authorization: 'Bearer ' + key }; body = { model: model, messages: [{ role: 'user', content: prompt }] };
    } else if (provider === 'gemini') {
      url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent'; headers = { 'x-goog-api-key': key };
      body = { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } };
    } else if (provider === 'claude') {
      url = 'https://api.anthropic.com/v1/messages'; headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' }; body = { model: model, max_tokens: 16000, messages: [{ role: 'user', content: prompt }] };
    } else throw bad('Unknown provider');
    var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(body), muteHttpExceptions: true });
    var code = res.getResponseCode(), txt = res.getContentText();
    if (code < 200 || code >= 300) throw new ApiError('The AI service refused the request (' + code + '). Check the key, model name and quota.', 'bad');
    var j; try { j = JSON.parse(txt); } catch (e) { throw bad('The AI service sent an unreadable reply'); }
    var out = provider === 'gemini' ? (((j.candidates || [])[0] || {}).content || {}).parts : provider === 'claude' ? j.content : null, text = '';
    if (provider === 'gemini' || provider === 'claude') (out || []).forEach(function (x) { text += x.text || ''; });
    else text = (((j.choices || [])[0] || {}).message || {}).content || '';
    if (!text) throw bad('The AI service returned no text');
    return text;
  }
  def('ai.generate', STAFF, false, function (p, u) {
    var provider = S(p.provider), prompt = S(p.prompt);
    if (!PROVIDERS[provider]) throw bad('Choose a provider'); if (prompt.length < 200) throw bad('The prompt is too short'); if (prompt.length > 60000) throw bad('The prompt is too long');
    var c = cacheC(), k = 'AIR_' + u.id, n = Number(c.get(k) || 0); if (n >= 12) throw bad('You can use direct AI up to 12 times an hour. Please use the copy-and-paste method or try later.');
    c.put(k, String(n + 1), 3600);
    var text = aiCall(provider, prompt);
    logEvent(u, 'ai.generate', PROVIDERS[provider] + ', ' + text.length + ' characters');
    return { text: text };
  });
}
