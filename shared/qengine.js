/* Question engine - shared by the Apps Script backend (as Qengine.gs) and the admin app.
   Pure functions only. ES5 style so it runs in Apps Script, old WebViews and Node.
   Stored question ("canonical") fields - kept compatible with the original LMS quizzes:
     t  type: mcq msq tf short fib match order ar num      q  question text     m  marks    n  negative marks
     o  options / left items / ordered items               a  answer (shape depends on type)
     p  right-hand items (match)     s,r assertion, reason (ar)      pm partial marking
     e  explanation   h hint   img picture (https)   cap caption   d difficulty   tp topic   ch chapter
     lo learning outcome   cl cognitive level   tg tags[]   g passage/case group id   sc section name
     cs case sensitive (short)   man manual marking (short)   tol/dec/min/max/unit (num)
     ver verification none|teacher|official   sp source support direct|inference|unsupported   src manual|ai  */
var QE = (function () {
  var Q = {};
  Q.TYPES = ['mcq', 'msq', 'tf', 'short', 'fib', 'match', 'order', 'ar', 'num'];
  Q.TYPE_LABEL = { mcq: 'Single choice', msq: 'Multiple select', tf: 'True / False', short: 'Short answer', fib: 'Fill in the blanks', match: 'Match the following', order: 'Arrange in order', ar: 'Assertion and Reason', num: 'Numerical' };
  Q.DIFFS = ['easy', 'medium', 'hard', 'vhard'];
  Q.DIFF_LABEL = { easy: 'Easy', medium: 'Moderate', hard: 'Difficult', vhard: 'Very difficult' };
  Q.AR_OPTS = ['Both A and R are true and R is the correct explanation of A.', 'Both A and R are true but R is not the correct explanation of A.', 'A is true but R is false.', 'A is false but R is true.'];
  var ALIAS = { mcq: 'mcq', single: 'mcq', single_choice: 'mcq', multiple_choice: 'mcq', msq: 'msq', multi: 'msq', multiple_select: 'msq', multiple_select_mcq: 'msq', tf: 'tf', true_false: 'tf', truefalse: 'tf',
    short: 'short', short_answer: 'short', fib: 'fib', fill: 'fib', fill_blank: 'fib', fill_blanks: 'fib', fill_in_the_blanks: 'fib', fill_in_the_blank: 'fib', match: 'match', match_the_following: 'match', matching: 'match',
    order: 'order', arrange: 'order', arrange_in_order: 'order', sequence: 'order', ordering: 'order', ar: 'ar', assertion_reason: 'ar', assertion_and_reason: 'ar', numerical: 'num', numeric: 'num', num: 'num' };
  Q.typeOf = function (v) { return ALIAS[String(v == null ? '' : v).toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '')] || null; };

  function S(v) { return String(v == null ? '' : v).trim(); }
  function clip(s, n) { s = S(s); return s.length > n ? s.slice(0, n) : s; }
  function isNum(v) { return v !== '' && v !== null && v !== undefined && isFinite(Number(v)); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function arr(v) { return Array.isArray(v) ? v : (v === undefined || v === null || v === '' ? [] : [v]); }
  function strs(v, n, max) { return arr(v).map(function (x) { return clip(x, n); }).filter(function (x) { return x !== ''; }).slice(0, max || 12); }
  function ints(v) { var seen = {}, out = []; arr(v).forEach(function (x) { if (isNum(x) && Math.floor(Number(x)) === Number(x) && Number(x) >= 0 && !seen[x]) { seen[x] = 1; out.push(Number(x)); } }); return out.sort(function (a, b) { return a - b; }); }
  Q.safeUrl = function (u) { u = S(u); return /^https:\/\/[^\s<>"']+$/i.test(u) && u.length <= 600 ? u : ''; };
  Q.normDiff = function (v) {
    v = S(v).toLowerCase().replace(/[^a-z]+/g, '');
    if (v === 'easy' || v === 'simple' || v === 'basic') return 'easy';
    if (v === 'medium' || v === 'moderate' || v === 'average') return 'medium';
    if (v === 'hard' || v === 'difficult') return 'hard';
    if (v === 'vhard' || v === 'veryhard' || v === 'verydifficult' || v === 'expert') return 'vhard';
    return '';
  };
  Q.blankCount = function (text) { var m = String(text || '').match(/_{3,}/g); return m ? m.length : 0; };
  Q.normText = function (s) { return S(s).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').replace(/[.,;:!?]+$/, ''); };

  /* ---- normalise (tolerant; never invents an answer) ----------------- */
  Q.norm = function (x) {
    x = x || {};
    var t = Q.typeOf(x.t) || 'mcq';
    var o = { t: t, q: clip(x.q, 1500) };
    var m = isNum(x.m) ? Number(x.m) : 1; o.m = m >= 0 && m <= 100 ? r2(m) : 1;
    if (isNum(x.n) && Number(x.n) > 0) o.n = r2(Math.min(Number(x.n), 100));
    if (x.pm) o.pm = true;
    if (x.e) o.e = clip(x.e, 800);
    if (x.h) o.h = clip(x.h, 300);
    var img = Q.safeUrl(x.img); if (img) o.img = img;
    if (x.cap) o.cap = clip(x.cap, 200);
    var d = Q.normDiff(x.d); if (d) o.d = d;
    if (x.tp) o.tp = clip(x.tp, 100);
    if (x.ch) o.ch = clip(x.ch, 100);
    if (x.lo) o.lo = clip(x.lo, 200);
    if (x.cl) o.cl = clip(x.cl, 40);
    if (x.g) o.g = clip(x.g, 20);
    if (x.sc) o.sc = clip(x.sc, 60);
    if (x.tg) o.tg = strs(Array.isArray(x.tg) ? x.tg : String(x.tg).split(','), 30, 8);
    if (x.ver === 'teacher' || x.ver === 'official') o.ver = x.ver;
    if (x.sp === 'direct' || x.sp === 'inference' || x.sp === 'unsupported') o.sp = x.sp;
    if (x.src === 'ai') o.src = 'ai';
    if (x.id) o.id = clip(x.id, 24);
    if (t === 'mcq') { o.o = strs(x.o, 300, 8); if (isNum(x.a)) o.a = Number(x.a); }
    else if (t === 'msq') { o.o = strs(x.o, 300, 8); o.a = ints(x.a); }
    else if (t === 'tf') { o.o = ['True', 'False']; var v = x.a; o.a = (v === 0 || v === '0' || v === true || /^true$/i.test(S(v))) ? 0 : (v === 1 || v === '1' || v === false || /^false$/i.test(S(v))) ? 1 : undefined; if (o.a === undefined) delete o.a; }
    else if (t === 'short') {
      var acc = typeof x.a === 'string' ? x.a.split('|') : arr(x.a);
      o.a = acc.map(function (v) { return clip(v, 300); }).filter(Boolean).slice(0, 12);
      if (x.cs) o.cs = true; if (x.man) o.man = true;
    } else if (t === 'fib') {
      o.a = arr(x.a).map(function (b) { return (typeof b === 'string' ? b.split('|') : arr(b)).map(function (v) { return clip(v, 200); }).filter(Boolean).slice(0, 8); }).slice(0, 10);
      if (x.cs) o.cs = true;
    } else if (t === 'match') { o.o = strs(x.o, 200, 8); o.p = strs(x.p, 200, 8); }
    else if (t === 'order') { o.o = strs(x.o, 250, 10); }
    else if (t === 'ar') { o.s = clip(x.s, 600); o.r = clip(x.r, 600); o.o = Q.AR_OPTS.slice(); if (isNum(x.a)) o.a = Number(x.a); }
    else if (t === 'num') {
      if (isNum(x.a)) o.a = Number(x.a);
      if (isNum(x.tol) && Number(x.tol) >= 0) o.tol = Number(x.tol);
      if (isNum(x.dec) && Number(x.dec) >= 0 && Number(x.dec) <= 8) o.dec = Math.floor(Number(x.dec));
      if (isNum(x.min)) o.min = Number(x.min); if (isNum(x.max)) o.max = Number(x.max);
      if (x.unit) o.unit = clip(x.unit, 20);
    }
    return o;
  };

  /* ---- validate: returns [{l:'e'|'w', m:text}] ----------------------- */
  Q.validate = function (q) {
    var is = [], t = q.t;
    function e(m) { is.push({ l: 'e', m: m }); } function w(m) { is.push({ l: 'w', m: m }); }
    if (Q.TYPES.indexOf(t) < 0) { e('Unsupported question type'); return is; }
    if (t !== 'ar' && !q.q) e('The question text is empty');
    if (!(q.m > 0)) e('Marks must be more than 0');
    if (q.n !== undefined && q.n > q.m) w('Negative marks are more than the marks for the question');
    if (t === 'mcq' || t === 'msq') {
      if ((q.o || []).length < 2) e('Needs at least 2 options');
      var seen = {}; (q.o || []).forEach(function (x) { var k = Q.normText(x); if (seen[k]) w('Two options are the same: "' + x + '"'); seen[k] = 1; });
      if (t === 'mcq') { if (q.a === undefined || q.a < 0 || q.a >= (q.o || []).length || Math.floor(q.a) !== q.a) e('No correct option is selected'); }
      else { if (!(q.a || []).length) e('Select at least one correct option'); else if (q.a.some(function (i) { return i >= (q.o || []).length; })) e('A correct option is outside the list'); else if (q.a.length === (q.o || []).length) w('Every option is marked correct'); }
      if ((q.o || []).some(function (x) { return /^(all|none) of the above$/i.test(S(x)); })) w('Uses "all/none of the above"');
    } else if (t === 'tf') { if (q.a !== 0 && q.a !== 1) e('Choose True or False as the answer'); }
    else if (t === 'short') { if (!q.man && !(q.a || []).length) e('Add at least one accepted answer, or switch to teacher marking'); }
    else if (t === 'fib') {
      var nb = Q.blankCount(q.q);
      if (!nb) e('Write ___ (three underscores) where each blank goes');
      else if (!(q.a || []).length) e('Accepted answers are missing');
      else if (q.a.length !== nb) e('The text has ' + nb + ' blank(s) but ' + q.a.length + ' answer set(s)');
      (q.a || []).forEach(function (b, i) { if (!b.length) e('Blank ' + (i + 1) + ' has no accepted answer'); });
    } else if (t === 'match') {
      if ((q.o || []).length < 2) e('Needs at least 2 pairs');
      else if ((q.o || []).length !== (q.p || []).length) e('Left and right columns must have the same number of items');
    } else if (t === 'order') { if ((q.o || []).length < 2) e('Needs at least 2 items to arrange'); }
    else if (t === 'ar') {
      if (!q.s) e('The Assertion (A) is empty'); if (!q.r) e('The Reason (R) is empty');
      if (q.a === undefined || q.a < 0 || q.a > 3) e('Choose which of the 4 standard options is correct');
    } else if (t === 'num') {
      var hasRange = q.min !== undefined && q.max !== undefined;
      if (q.a === undefined && !hasRange) e('Give the correct number');
      if (hasRange && q.min > q.max) e('Minimum is more than maximum');
    }
    if (t === 'tf' || t === 'mcq' || t === 'msq' || t === 'ar') { if (!q.e) w('No explanation added'); }
    return is;
  };
  Q.hasError = function (is) { return is.some(function (x) { return x.l === 'e'; }); };

  /* ---- seeded shuffling ------------------------------------------------ */
  Q.seeded = function (n, shuffle, seed) {
    var idx = []; for (var i = 0; i < n; i++) idx.push(i);
    if (!shuffle || n < 2) return idx;
    var s = 0; seed = String(seed); for (var k = 0; k < seed.length; k++) s = (s * 31 + seed.charCodeAt(k)) >>> 0;
    for (var j = n - 1; j > 0; j--) { s = (s * 1664525 + 1013904223) >>> 0; var r = s % (j + 1); var t = idx[j]; idx[j] = idx[r]; idx[r] = t; }
    var same = true; for (var z = 0; z < n; z++) if (idx[z] !== z) { same = false; break; }
    if (same) idx.push(idx.shift());            // never leave the order untouched
    return idx;
  };
  /* display position -> original position, per question, from the attempt seed */
  Q.perms = function (q, i, seed, shuffleOpts) {
    if (!shuffleOpts) return null;
    if (q.t === 'mcq' || q.t === 'msq') return { o: Q.seeded(q.o.length, true, seed + ':' + i + 'o') };
    if (q.t === 'order') return { o: Q.seeded(q.o.length, true, seed + ':' + i + 'o') };
    if (q.t === 'match') return { p: Q.seeded(q.p.length, true, seed + ':' + i + 'p') };
    return null;
  };

  /* ---- what a student may see (never the answer) ---------------------- */
  Q.forStudent = function (q, id, perms) {
    var o = { id: id, t: q.t, q: q.q, m: q.m };
    if (q.n) o.n = q.n;
    if (q.img) o.img = q.img; if (q.cap) o.cap = q.cap;
    if (q.h) o.hn = 1;
    if (q.g) o.g = q.g; if (q.sc) o.sc = q.sc;
    if (q.pm) o.pm = 1;
    var pm = perms || {};
    if (q.t === 'mcq' || q.t === 'msq') o.o = (pm.o || q.o.map(function (_, i) { return i; })).map(function (k) { return q.o[k]; });
    else if (q.t === 'tf') o.o = ['True', 'False'];
    else if (q.t === 'ar') { o.s = q.s; o.r = q.r; o.o = Q.AR_OPTS.slice(); }
    else if (q.t === 'match') { o.o = q.o.slice(); o.p = (pm.p || q.p.map(function (_, i) { return i; })).map(function (k) { return q.p[k]; }); }
    else if (q.t === 'order') o.o = (pm.o || q.o.map(function (_, i) { return i; })).map(function (k) { return q.o[k]; });
    else if (q.t === 'fib') o.nb = Q.blankCount(q.q);
    else if (q.t === 'num') { if (q.unit) o.unit = q.unit; if (q.dec !== undefined) o.dec = q.dec; }
    return o;
  };

  /* ---- student response (display space) -> original space -------------- */
  Q.toOrig = function (q, resp, perms) {
    var pm = perms || {};
    function pos(v, list) { if (!isNum(v)) return null; v = Number(v); if (Math.floor(v) !== v || v < 0 || v >= list.length) return null; return list[v]; }
    var ident = function (n) { var l = []; for (var i = 0; i < n; i++) l.push(i); return l; };
    switch (q.t) {
      case 'mcq': { if (resp === '' || resp === null || resp === undefined) return null; var k = pos(resp, pm.o || ident(q.o.length)); return k; }
      case 'msq': { if (!Array.isArray(resp)) return null; var seen = {}, out = []; resp.forEach(function (v) { var k = pos(v, pm.o || ident(q.o.length)); if (k !== null && !seen[k]) { seen[k] = 1; out.push(k); } }); return out.length ? out.sort(function (a, b) { return a - b; }) : null; }
      case 'tf': case 'ar': { if (resp === '' || resp === null || resp === undefined) return null; return pos(resp, ident(q.t === 'tf' ? 2 : 4)); }
      case 'order': { if (!Array.isArray(resp) || resp.length !== q.o.length) return null; var s2 = {}, seq = []; for (var i = 0; i < resp.length; i++) { var kk = pos(resp[i], pm.o || ident(q.o.length)); if (kk === null || s2[kk]) return null; s2[kk] = 1; seq.push(kk); } return seq; }
      case 'match': { if (!Array.isArray(resp)) return null; var any = false, res = []; for (var j = 0; j < q.o.length; j++) { var v = resp[j]; var kp = (v === '' || v === null || v === undefined) ? null : pos(v, pm.p || ident(q.p.length)); if (kp !== null) any = true; res.push(kp === null ? -1 : kp); } return any ? res : null; }
      case 'fib': { if (!Array.isArray(resp)) return null; var f = resp.slice(0, Q.blankCount(q.q)).map(function (x) { return clip(x, 200); }); return f.some(function (x) { return x !== ''; }) ? f : null; }
      case 'short': { var sv = clip(resp, 300); return sv === '' ? null : sv; }
      case 'num': { var nv = S(resp).replace(/,/g, '').replace(/\s+/g, ''); return nv === '' ? null : nv.slice(0, 40); }
    }
    return null;
  };

  /* ---- scoring (original space) ---------------------------------------- */
  function cmp(a, b, cs) { a = S(a).replace(/\s+/g, ' '); b = S(b).replace(/\s+/g, ' '); return cs ? a === b : a.toLowerCase() === b.toLowerCase(); }
  /* returns { e: marks earned, st: 'c' correct | 'p' partly | 'w' wrong | 's' skipped | 'm' needs teacher } */
  Q.score = function (q, r) {
    var m = q.m || 0, neg = q.n || 0;
    if (r === null || r === undefined) return { e: 0, st: 's' };
    function wrong() { return { e: -neg, st: 'w' }; }
    switch (q.t) {
      case 'mcq': case 'tf': case 'ar': return r === q.a ? { e: m, st: 'c' } : wrong();
      case 'msq': {
        var ok = q.a || [], hit = r.filter(function (x) { return ok.indexOf(x) >= 0; }).length, bad = r.length - hit;
        if (bad === 0 && hit === ok.length) return { e: m, st: 'c' };
        if (q.pm && bad === 0 && hit > 0) return { e: r2(m * hit / ok.length), st: 'p' };
        return wrong();
      }
      case 'short': {
        if (q.man) return { e: 0, st: 'm' };
        return (q.a || []).some(function (x) { return cmp(x, r, q.cs); }) ? { e: m, st: 'c' } : wrong();
      }
      case 'fib': {
        var n = q.a.length, k = 0;
        q.a.forEach(function (acc, i) { if (acc.some(function (x) { return cmp(x, r[i] || '', q.cs); })) k++; });
        if (k === n) return { e: m, st: 'c' };
        if (q.pm && k > 0) return { e: r2(m * k / n), st: 'p' };
        return wrong();
      }
      case 'match': {
        var c = 0; q.o.forEach(function (_, i) { if (r[i] === i) c++; });
        if (c === q.o.length) return { e: m, st: 'c' };
        if (q.pm && c > 0) return { e: r2(m * c / q.o.length), st: 'p' };
        return wrong();
      }
      case 'order': {
        var good = 0; r.forEach(function (v, i) { if (v === i) good++; });
        if (good === r.length) return { e: m, st: 'c' };
        if (q.pm && good > 0) return { e: r2(m * good / r.length), st: 'p' };
        return wrong();
      }
      case 'num': {
        var x = Number(r); if (!isFinite(x)) return wrong();
        if (q.dec !== undefined) { var f = Math.pow(10, q.dec); x = Math.round(x * f) / f; }
        var good2;
        if (q.min !== undefined && q.max !== undefined) good2 = x >= q.min && x <= q.max;
        else { var tol = q.tol || 0; good2 = Math.abs(x - q.a) <= tol + 1e-9; }
        return good2 ? { e: m, st: 'c' } : wrong();
      }
    }
    return { e: 0, st: 's' };
  };
  /* total marks of a list of questions */
  Q.totalMarks = function (qs) { var t = 0; qs.forEach(function (q) { t += q.m || 0; }); return r2(t); };

  /* the answer in readable form (teacher / review only) */
  Q.answerText = function (q) {
    switch (q.t) {
      case 'mcq': case 'ar': return q.o[q.a] !== undefined ? q.o[q.a] : '';
      case 'tf': return q.a === 0 ? 'True' : 'False';
      case 'msq': return (q.a || []).map(function (i) { return q.o[i]; }).join('; ');
      case 'short': return q.man ? '(marked by the teacher)' : (q.a || []).join(' / ');
      case 'fib': return (q.a || []).map(function (b) { return b.join(' / '); }).join('; ');
      case 'match': return q.o.map(function (l, i) { return l + ' - ' + q.p[i]; }).join('; ');
      case 'order': return q.o.join(' > ');
      case 'num': return q.min !== undefined && q.max !== undefined ? q.min + ' to ' + q.max : String(q.a) + (q.tol ? ' (+/- ' + q.tol + ')' : '') + (q.unit ? ' ' + q.unit : '');
    }
    return '';
  };
  /* a response in original space -> readable text */
  Q.respText = function (q, r) {
    if (r === null || r === undefined) return '';
    switch (q.t) {
      case 'mcq': case 'ar': return q.o[r] !== undefined ? q.o[r] : '';
      case 'tf': return r === 0 ? 'True' : 'False';
      case 'msq': return r.map(function (i) { return q.o[i]; }).join('; ');
      case 'match': return q.o.map(function (l, i) { return l + ' - ' + (r[i] >= 0 ? q.p[r[i]] : '?'); }).join('; ');
      case 'order': return r.map(function (i) { return q.o[i]; }).join(' > ');
      case 'fib': return r.join('; ');
    }
    return String(r);
  };

  /* similarity helpers (duplicate detection) */
  Q.words = function (s) { var m = {}, a = Q.normText(s).replace(/[^a-z0-9\u0b80-\u0bff ]+/g, ' ').split(' '); a.forEach(function (w) { if (w.length > 2) m[w] = 1; }); return m; };
  Q.similar = function (a, b) {
    var x = Q.words(a), y = Q.words(b), kx = Object.keys(x), ky = Object.keys(y);
    if (!kx.length || !ky.length) return 0;
    var inter = 0; kx.forEach(function (w) { if (y[w]) inter++; });
    return inter / (kx.length + ky.length - inter);
  };
  return Q;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = QE;
