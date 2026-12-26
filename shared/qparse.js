/* AI response parser, exporter and quality checks (shared: Apps Script + admin app). Needs qengine.js first.
   Input formats: strict JSON (format_version 1.0), JSON inside ``` fences or inside chatty text, a simple
   text format (Q1. ... A) ... Answer: B), and the JSON this app exports.
   Rules: never guess a missing answer, never drop a question silently, never mark anything "verified". */
var QP = (function () {
  var P = {}, Q = QE;
  function S(v) { return String(v == null ? '' : v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : (v === undefined || v === null || v === '' ? [] : [v]); }
  function isNum(v) { return v !== '' && v !== null && v !== undefined && isFinite(Number(v)); }
  function pick(o) { for (var i = 1; i < arguments.length; i++) { var v = o[arguments[i]]; if (v !== undefined && v !== null && v !== '') return v; } return undefined; }

  /* ---- JSON extraction ------------------------------------------------- */
  function scanEnd(s, start) {                       // index of the bracket that closes s[start]
    var open = s.charAt(start), close = open === '{' ? '}' : ']', depth = 0, inStr = false, esc = false;
    for (var i = start; i < s.length; i++) {
      var c = s.charAt(i);
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') { depth--; if (depth === 0) return c === close ? i : -1; }
    }
    return -1;
  }
  function tryParse(t) {
    try { return { v: JSON.parse(t) }; } catch (e) { }
    var fixed = t.replace(/,\s*([}\]])/g, '$1').replace(/^\uFEFF/, '');
    try { return { v: JSON.parse(fixed) }; } catch (e2) { return { err: String(e2.message || e2) }; }
  }
  /* returns { value, how } or { error } */
  P.extractJson = function (text) {
    var t = S(text).replace(/^\uFEFF/, '');
    if (!t) return { error: 'Nothing was pasted' };
    var r = tryParse(t);
    if (r.v !== undefined && typeof r.v === 'object') return { value: r.v, how: 'json' };
    var fence = /```(?:json|JSON|js)?\s*([\s\S]*?)```/.exec(t);
    if (fence) { r = tryParse(S(fence[1])); if (r.v !== undefined && typeof r.v === 'object') return { value: r.v, how: 'fenced' }; }
    var starts = [t.indexOf('{'), t.indexOf('[')].filter(function (x) { return x >= 0; }).sort(function (a, b) { return a - b; });
    for (var k = 0; k < starts.length; k++) {
      var end = scanEnd(t, starts[k]);
      if (end > starts[k]) { r = tryParse(t.slice(starts[k], end + 1)); if (r.v !== undefined && typeof r.v === 'object') return { value: r.v, how: 'embedded' }; }
    }
    return { error: r.err || 'No JSON found' };
  };
  /* last resort for cut-off or broken JSON: pull every complete {...} that looks like a question */
  P.salvage = function (text) {
    var t = String(text), out = [], i = 0;
    while (i < t.length) {
      var s = t.indexOf('{', i); if (s < 0) break;
      var e = scanEnd(t, s);
      if (e < 0) { i = s + 1; continue; }
      var r = tryParse(t.slice(s, e + 1));
      if (r.v && typeof r.v === 'object' && !Array.isArray(r.v) && (r.v.question || r.v.q) && (r.v.type || r.v.t)) { out.push(r.v); i = e + 1; }
      else i = s + 1;
    }
    return out;
  };

  /* ---- AI schema question -> canonical -------------------------------- */
  function letterIdx(v, n) {
    var m = /^\(?\s*(?:option\s*)?([A-Za-z])\s*[\).:]?$/.exec(S(v));
    if (!m) return -1; var i = m[1].toUpperCase().charCodeAt(0) - 65; return i >= 0 && i < n ? i : -1;
  }
  function optIdx(opts, v) {
    var key = Q.normText(v), hit = -1, cnt = 0;
    opts.forEach(function (o, i) { if (Q.normText(o) === key) { hit = i; cnt++; } });
    if (cnt === 1) return hit;
    if (cnt > 1) return -2;
    return letterIdx(v, opts.length);
  }
  /* returns { q, issues } where q is canonical (maybe incomplete) */
  P.fromAI = function (a, defMarks) {
    var is = [];
    function bad(m) { is.push({ l: 'e', m: m }); } function warn(m) { is.push({ l: 'w', m: m }); }
    var rawType = S(pick(a, 'type', 't')).toLowerCase();
    var t = Q.typeOf(rawType), imgType = /^image/.test(rawType);
    if (imgType) t = Q.typeOf(pick(a, 'base_type', 'answer_type') || 'mcq');
    else if (/^(passage|case)/.test(rawType)) t = Q.typeOf(pick(a, 'base_type', 'answer_type')) || (a.blanks ? 'fib' : arr(pick(a, 'options', 'o', 'choices')).length ? (arr(pick(a, 'correct_answer', 'answer')).length > 1 ? 'msq' : 'mcq') : 'short');
    if (!t) { bad('Unsupported question type "' + (rawType || 'missing') + '"'); t = 'mcq'; }
    var o = { t: t, q: S(pick(a, 'question', 'q', 'text', 'stem')) };
    var mk = pick(a, 'marks', 'm', 'mark');
    if (isNum(mk)) o.m = Number(mk); else { o.m = defMarks || 1; warn('Marks missing - ' + o.m + ' used'); }
    var ng = pick(a, 'negative_marks', 'negative', 'n'); if (isNum(ng) && Number(ng) > 0) o.n = Number(ng);
    if (a.partial_marking === true || a.pm === true) o.pm = true;
    o.id = S(pick(a, 'id')); o.e = S(pick(a, 'explanation', 'e')); o.h = S(pick(a, 'hint', 'h'));
    o.d = Q.normDiff(pick(a, 'difficulty', 'd')); o.tp = S(pick(a, 'topic', 'tp')); o.ch = S(pick(a, 'chapter', 'ch'));
    o.lo = S(pick(a, 'learning_outcome', 'lo')); o.cl = S(pick(a, 'cognitive_level', 'cl'));
    var tg = pick(a, 'tags', 'tg'); if (tg) o.tg = arr(tg);
    var sp = S(pick(a, 'support')).toLowerCase(); if (sp === 'direct' || sp === 'inference' || sp === 'unsupported') o.sp = sp;
    if (!o.d && pick(a, 'difficulty', 'd')) warn('Difficulty "' + pick(a, 'difficulty', 'd') + '" not recognised');
    var im = pick(a, 'image', 'img', 'image_url');
    if (im) { var u = Q.safeUrl(im); if (u) o.img = u; else warn('Picture link ignored (it must start with https://)'); }
    if (imgType && !o.img) warn('This is a picture-based question but no picture link was given - add one in the editor');
    var cap = pick(a, 'image_caption', 'caption', 'cap'); if (cap) o.cap = cap;
    var g = pick(a, 'passage_id', 'group', 'g'); if (g) o.g = S(g);
    var ca = pick(a, 'correct_answer', 'answer', 'a', 'correct_answers');
    var opts = arr(pick(a, 'options', 'o', 'choices')).map(S);

    if (t === 'mcq' || t === 'msq') {
      o.o = opts;
      var vals = arr(ca);
      if (!vals.length) bad('Correct answer is missing');
      else if (t === 'mcq' && vals.length > 1) bad('A single-choice question has more than one correct answer');
      else {
        var idx = [];
        vals.forEach(function (v) { var k = optIdx(opts, v); if (k === -2) bad('The answer "' + v + '" matches more than one option'); else if (k < 0) bad('The correct answer "' + v + '" does not match any option'); else idx.push(k); });
        if (idx.length === vals.length) o.a = t === 'mcq' ? idx[0] : idx;
      }
    } else if (t === 'tf') {
      var tv = arr(ca)[0];
      if (tv === undefined) bad('Correct answer is missing');
      else { var n = Q.norm({ t: 'tf', a: tv }); if (n.a === undefined) bad('True/False answer "' + tv + '" not understood'); else o.a = n.a; }
    } else if (t === 'short') {
      o.a = arr(ca).map(S).filter(Boolean);
      if (a.case_sensitive) o.cs = true;
      if (a.manual === true || /manual/i.test(S(a.evaluation))) o.man = true;
      if (!o.a.length && !o.man) bad('Accepted answers are missing');
    } else if (t === 'fib') {
      var bl = a.blanks !== undefined ? arr(a.blanks) : arr(ca);
      o.a = bl.map(function (b) { return arr(b).map(S).filter(Boolean); });
      if (a.case_sensitive) o.cs = true;
      if (!o.a.length) bad('Answers for the blanks are missing');
    } else if (t === 'match') {
      var pr = arr(a.pairs !== undefined ? a.pairs : ca), L = [], R = [];
      pr.forEach(function (x) { if (Array.isArray(x)) { L.push(S(x[0])); R.push(S(x[1])); } else if (x && typeof x === 'object') { L.push(S(pick(x, 'left', 'l', 'a'))); R.push(S(pick(x, 'right', 'r', 'b'))); } });
      o.o = L; o.p = R;
      if (!L.length) bad('The matching pairs are missing');
    } else if (t === 'order') {
      o.o = arr(a.items !== undefined ? a.items : ca).map(S).filter(Boolean);
      if (!o.o.length) bad('The items in correct order are missing');
    } else if (t === 'ar') {
      o.s = S(pick(a, 'assertion', 's')); o.r = S(pick(a, 'reason', 'r'));
      var av = arr(ca)[0];
      if (av === undefined) bad('Correct answer is missing');
      else {
        var ai = letterIdx(av, 4);
        if (ai < 0) { Q.AR_OPTS.forEach(function (x, i) { if (Q.normText(x) === Q.normText(av)) ai = i; }); }
        if (ai < 0) bad('Assertion-Reason answer "' + av + '" must be A, B, C or D'); else o.a = ai;
      }
      if (!o.q) o.q = 'Assertion (A) and Reason (R):';
    } else if (t === 'num') {
      var nv = arr(ca)[0];
      if (nv !== undefined && isNum(String(nv).replace(/,/g, ''))) o.a = Number(String(nv).replace(/,/g, ''));
      var tl = pick(a, 'tolerance', 'tol'); if (isNum(tl)) o.tol = Number(tl);
      var dc = pick(a, 'decimals', 'dec'); if (isNum(dc)) o.dec = Number(dc);
      if (isNum(a.min) && isNum(a.max)) { o.min = Number(a.min); o.max = Number(a.max); }
      if (a.unit) o.unit = a.unit;
      if (o.a === undefined && o.min === undefined) bad('The numerical answer is missing');
    }
    var c = Q.norm(o); c.src = 'ai'; c.ver = undefined; delete c.ver;
    // norm() may drop fields that were invalid: keep the answer missing instead of inventing one
    if (o.a === undefined && c.a !== undefined && (t === 'mcq' || t === 'ar' || t === 'num')) delete c.a;
    return { q: c, issues: is.concat(Q.validate(c).filter(function (x) { return !is.some(function (y) { return y.m === x.m; }); })) };
  };

  /* canonical -> AI/LMS export schema */
  P.toAI = function (q, id) {
    var o = { id: id || q.id || '', type: { mcq: 'mcq', msq: 'multiple_select', tf: 'true_false', short: 'short_answer', fib: 'fill_blank', match: 'match', order: 'order', ar: 'assertion_reason', num: 'numerical' }[q.t], question: q.q };
    if (q.t === 'mcq' || q.t === 'msq') { o.options = q.o.slice(); o.correct_answer = q.t === 'mcq' ? [q.o[q.a]] : (q.a || []).map(function (i) { return q.o[i]; }); }
    else if (q.t === 'tf') o.correct_answer = [q.a === 0 ? 'True' : 'False'];
    else if (q.t === 'short') { o.correct_answer = (q.a || []).slice(); if (q.cs) o.case_sensitive = true; if (q.man) o.manual = true; }
    else if (q.t === 'fib') { o.blanks = (q.a || []).map(function (b) { return b.slice(); }); if (q.cs) o.case_sensitive = true; }
    else if (q.t === 'match') o.pairs = q.o.map(function (l, i) { return { left: l, right: q.p[i] }; });
    else if (q.t === 'order') o.items = q.o.slice();
    else if (q.t === 'ar') { o.assertion = q.s; o.reason = q.r; o.correct_answer = ['ABCD'.charAt(q.a)]; o.question = q.q || ''; }
    else if (q.t === 'num') { o.correct_answer = [q.a]; if (q.tol !== undefined) o.tolerance = q.tol; if (q.dec !== undefined) o.decimals = q.dec; if (q.min !== undefined) { o.min = q.min; o.max = q.max; } if (q.unit) o.unit = q.unit; }
    o.marks = q.m; o.negative_marks = q.n || 0;
    if (q.pm) o.partial_marking = true;
    if (q.d) o.difficulty = q.d; if (q.tp) o.topic = q.tp; if (q.ch) o.chapter = q.ch; if (q.e) o.explanation = q.e; if (q.h) o.hint = q.h;
    if (q.img) o.image = q.img; if (q.cap) o.image_caption = q.cap; if (q.g) o.passage_id = q.g;
    if (q.lo) o.learning_outcome = q.lo; if (q.cl) o.cognitive_level = q.cl; if (q.tg && q.tg.length) o.tags = q.tg;
    return o;
  };
  /* a whole quiz -> export JSON (can be pasted back into the importer) */
  P.exportQuiz = function (meta, questions, groups) {
    var secs = [], by = {};
    questions.forEach(function (q, i) {
      var name = q.sc || 'Section A';
      if (!by[name]) { by[name] = { title: name, questions: [] }; secs.push(by[name]); }
      by[name].questions.push(P.toAI(q, 'Q' + ('00' + (i + 1)).slice(-3)));
    });
    return { format_version: '1.0', quiz: meta || {}, passages: (groups || []).map(function (g) { return { id: g.id, title: g.title || '', text: g.text || '', image: g.img || '' }; }), sections: secs };
  };

  /* ---- simple text format ------------------------------------------------ */
  P.parseText = function (text) {
    var lines = String(text).replace(/\r/g, '').split('\n'), blocks = [], cur = null;
    lines.forEach(function (ln) {
      var m = /^\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[\.\):]\s*(.+)$/i.exec(ln);
      if (m) { cur = { n: m[1], q: m[2], o: [], extra: {} }; blocks.push(cur); return; }
      if (!cur) return;
      var om = /^\s*\(?([A-Fa-f])[\.\)]\s*(.+)$/.exec(ln);
      if (om) { cur.o.push(om[2]); return; }
      var kv = /^\s*(answer|ans|correct answer|correct|explanation|marks|type|difficulty|topic|chapter|hint)\s*[:\-]\s*(.*)$/i.exec(ln);
      if (kv) { cur.extra[kv[1].toLowerCase()] = kv[2]; return; }
      if (S(ln) && !cur.o.length && !Object.keys(cur.extra).length) cur.q += ' ' + S(ln);
    });
    return blocks.map(function (b) {
      var ans = b.extra.answer || b.extra.ans || b.extra['correct answer'] || b.extra.correct;
      var type = b.extra.type || (b.o.length ? 'mcq' : (/^(true|false)$/i.test(S(ans)) ? 'true_false' : 'short_answer'));
      var o = { id: 'Q' + ('00' + b.n).slice(-3), type: type, question: b.q, options: b.o, marks: b.extra.marks, difficulty: b.extra.difficulty, topic: b.extra.topic, chapter: b.extra.chapter, explanation: b.extra.explanation, hint: b.extra.hint };
      if (ans !== undefined) {
        if (/^msq|multiple/i.test(type)) o.correct_answer = String(ans).split(/[,;&]|\band\b/i).map(S).filter(Boolean);
        else o.correct_answer = [ans];
      }
      return o;
    });
  };

  /* ---- the main entry: text -> preview rows ----------------------------- */
  /* result: { format, meta, groups:[{id,title,text,img}], items:[{src,sec,q,issues}], problems:[string], stats } */
  P.parseAI = function (text, opt) {
    opt = opt || {};
    var res = { format: '', meta: {}, groups: [], items: [], problems: [], raw: 0 };
    var ex = P.extractJson(text), list = [], root = null;
    if (ex.value !== undefined) {
      res.format = ex.how; root = ex.value;
    } else {
      var salv = P.salvage(text);
      if (salv.length) { res.format = 'salvaged'; res.problems.push('The response is not valid JSON (' + ex.error + '). ' + salv.length + ' complete question(s) were recovered; check the rest with the repair prompt.'); list = salv.map(function (x) { return { a: x, sec: '' }; }); }
      else {
        var tx = P.parseText(text);
        if (tx.length) { res.format = 'text'; list = tx.map(function (x) { return { a: x, sec: '' }; }); }
        else { res.problems.push('Could not find any questions. ' + (ex.error || '') ); return finish(res, opt); }
      }
    }
    if (root) {
      if (Array.isArray(root)) root = { questions: root };
      if (root.format_version && String(root.format_version) !== '1.0') res.problems.push('format_version "' + root.format_version + '" is not 1.0 - importing anyway, please check carefully.');
      res.meta = root.quiz && typeof root.quiz === 'object' ? root.quiz : {};
      arr(root.passages).forEach(function (p) { if (p && p.id) res.groups.push({ id: S(p.id), title: S(p.title), text: S(p.text || p.passage), img: Q.safeUrl(p.image || p.img) }); });
      var addQ = function (x, sec) {
        if (!x || typeof x !== 'object') { res.problems.push('An entry in "' + (sec || 'questions') + '" is not a question object'); return; }
        var rt = S(pick(x, 'type', 't')).toLowerCase();
        if (/^(passage|case|case_study|passage_based)/.test(rt) && Array.isArray(x.questions)) {     // nested group
          var gid = S(x.id) || ('G' + (res.groups.length + 1));
          res.groups.push({ id: gid, title: S(x.title || (/case/.test(rt) ? 'Case study' : 'Passage')), text: S(pick(x, 'passage', 'text', 'case', 'content')), img: Q.safeUrl(pick(x, 'image', 'img')) });
          x.questions.forEach(function (c) { if (c && typeof c === 'object') { c = JSON.parse(JSON.stringify(c)); c.passage_id = gid; } addQ(c, sec); });
          return;
        }
        list.push({ a: x, sec: sec });
      };
      if (Array.isArray(root.sections)) root.sections.forEach(function (s, si) { var nm = S(s && (s.title || s.name)) || ('Section ' + String.fromCharCode(65 + si)); arr(s && s.questions).forEach(function (x) { addQ(x, nm); }); });
      arr(root.questions).forEach(function (x) { addQ(x, ''); });
      if (!list.length) res.problems.push('The JSON was read but contains no questions (expected "sections" with "questions").');
    }
    res.raw = list.length;
    list.forEach(function (it, i) {
      var r = P.fromAI(it.a, opt.defMarks), c = r.q;
      if (it.sec) c.sc = it.sec;
      var src = S(it.a && (it.a.id || '')) || ('#' + (i + 1));
      res.items.push({ src: src, q: c, issues: r.issues });
    });
    return finish(res, opt);
  };
  function finish(res, opt) {
    var ids = {};
    res.items.forEach(function (it) {                                    // duplicate ids, missing groups
      if (ids[it.src] && it.src.charAt(0) !== '#') it.issues.push({ l: 'w', m: 'Question ID "' + it.src + '" is used more than once' });
      ids[it.src] = 1;
      if (it.q.g && !res.groups.some(function (g) { return g.id === it.q.g; })) it.issues.push({ l: 'e', m: 'It refers to passage "' + it.q.g + '" which was not supplied' });
    });
    var L = P.lint(res.items.map(function (x) { return x.q; }), { total: res.meta && res.meta.total_marks, count: opt && opt.count });
    L.dups.forEach(function (d) { res.items[d[1]].issues.push({ l: 'w', m: (d[2] >= 0.999 ? 'Exact duplicate of question ' : 'Very similar to question ') + (d[0] + 1) }); });
    res.lint = L; res.problems = res.problems.concat(L.notes);
    res.stats = { total: res.items.length, ok: res.items.filter(function (x) { return !Q.hasError(x.issues); }).length };
    res.stats.bad = res.stats.total - res.stats.ok;
    return res;
  }

  /* ---- quality checks over a list of canonical questions ------------------ */
  P.lint = function (qs, opt) {
    opt = opt || {};
    var L = { dups: [], notes: [], byType: {}, byDiff: {}, byTopic: {}, marks: Q.totalMarks(qs) };
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      L.byType[q.t] = (L.byType[q.t] || 0) + 1; L.byDiff[q.d || '-'] = (L.byDiff[q.d || '-'] || 0) + 1; L.byTopic[q.tp || '-'] = (L.byTopic[q.tp || '-'] || 0) + 1;
      for (var j = 0; j < i; j++) { var s = Q.similar(qs[j].q + ' ' + (qs[j].s || ''), q.q + ' ' + (q.s || '')); if (s >= 0.85) { L.dups.push([j, i, s]); break; } }
    }
    if (opt.count && qs.length !== Number(opt.count)) L.notes.push('Expected ' + opt.count + ' questions but found ' + qs.length + '.');
    if (opt.total && isNum(opt.total) && Math.abs(L.marks - Number(opt.total)) > 0.001) L.notes.push('Marks add up to ' + L.marks + ' but the paper says ' + opt.total + '.');
    var lens = qs.filter(function (q) { return q.t === 'mcq'; });                // longest-option-is-correct bias
    if (lens.length >= 6) {
      var hits = lens.filter(function (q) { var l = q.o.map(function (x) { return x.length; }); return q.o[q.a] && q.o[q.a].length === Math.max.apply(null, l) && Math.max.apply(null, l) > 1.4 * (l.reduce(function (a, b) { return a + b; }, 0) / l.length); }).length;
      if (hits / lens.length > 0.5) L.notes.push('In most single-choice questions the correct option is also the longest - students may guess from length. Consider rebalancing.');
      var pos = [0, 0, 0, 0, 0, 0, 0, 0]; lens.forEach(function (q) { pos[q.a]++; });
      var mx = Math.max.apply(null, pos); if (mx / lens.length > 0.6) L.notes.push('The correct answer is in the same position for most single-choice questions. Turn on option shuffling.');
    }
    return L;
  };

  /* ---- AI review suggestions (teacher approves each one) ------------------- */
  var EDITABLE = { question: 'q', options: 'o', explanation: 'e', hint: 'h', difficulty: 'd', topic: 'tp', marks: 'm' };
  P.parseSuggestions = function (text, qs) {
    var ex = P.extractJson(text); if (ex.value === undefined) return { error: ex.error, items: [] };
    var list = Array.isArray(ex.value) ? ex.value : arr(ex.value.suggestions || ex.value.changes);
    var items = [], byId = {}; qs.forEach(function (q, i) { byId[S(q.id) || ('Q' + ('00' + (i + 1)).slice(-3))] = i; });
    list.forEach(function (s) {
      if (!s || typeof s !== 'object') return;
      var id = S(s.id || s.question_id), i = byId[id], f = S(s.field).toLowerCase();
      if (i === undefined) { items.push({ err: 'Suggestion for unknown question "' + id + '"' }); return; }
      if (!EDITABLE[f]) { items.push({ err: 'Question ' + id + ': field "' + f + '" cannot be changed by a suggestion (answers are never changed this way)' }); return; }
      var key = EDITABLE[f], nv = s.new !== undefined ? s.new : s.suggested;
      if (key === 'm') nv = Number(nv); else if (key === 'o') nv = arr(nv).map(S); else if (key === 'd') nv = Q.normDiff(nv); else nv = S(nv);
      if (key === 'o' && qs[i].o && nv.length !== qs[i].o.length) { items.push({ err: 'Question ' + id + ': the number of options cannot change in a suggestion' }); return; }
      if ((key === 'd' && !nv) || (key === 'm' && !(nv > 0))) { items.push({ err: 'Question ' + id + ': the suggested value is not valid' }); return; }
      items.push({ i: i, id: id, field: f, key: key, old: qs[i][key], nv: nv, why: S(s.reason) });
    });
    return { items: items };
  };
  /* apply one approved suggestion; returns the new canonical question (or null if it would break it) */
  P.applySuggestion = function (q, sg) {
    var c = JSON.parse(JSON.stringify(q)); c[sg.key] = sg.nv;
    if (sg.key === 'o' && (q.t === 'mcq' || q.t === 'msq')) { /* same count -> answer indexes stay valid */ }
    return Q.hasError(Q.validate(Q.norm(c))) ? null : Q.norm(c);
  };
  return P;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = QP;
