/* LMS Admin - question editor for all 9 types (used by the quiz builder, the question bank and the AI importer).
   The object being edited is a plain "draft" question; ADM.qClean() turns it into a canonical one and ADM.qIssues() validates it. */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  ADM.qClean = function (q) { return QE.norm(q); };
  ADM.qIssues = function (q) { return QE.validate(QE.norm(q)); };
  ADM.qBlank = function (t, from) {
    var q = { t: t, q: from && from.q || '', m: from && from.m || 1, e: from && from.e || '', d: from && from.d || '', ch: from && from.ch || '', tp: from && from.tp || '', sc: from && from.sc || '', g: from && from.g || '' };
    if (t === 'mcq' || t === 'msq') { q.o = ['', '', '', '']; q.a = t === 'msq' ? [] : undefined; }
    else if (t === 'tf') { q.o = ['True', 'False']; }
    else if (t === 'short') { q.a = []; }
    else if (t === 'fib') { q.a = []; if (!q.q) q.q = 'The ___ is ___.'; }
    else if (t === 'match') { q.o = ['', '', '']; q.p = ['', '', '']; }
    else if (t === 'order') { q.o = ['', '', '']; }
    else if (t === 'ar') { q.s = ''; q.r = ''; q.o = QE.AR_OPTS.slice(); }
    else if (t === 'num') { q.a = ''; q.tol = 0; }
    return q;
  };
  var DIFF_OPTS = [['', 'Not set'], ['easy', 'Easy'], ['medium', 'Moderate'], ['hard', 'Difficult'], ['vhard', 'Very difficult']];
  function fld(label, el, hint) { return h('div', { class: 'field' }, label ? h('label', null, label) : null, el, hint ? h('small', { class: 'muted' }, hint) : null); }
  function inp(q, k, ph, type) { return h('input', { class: 'input', type: type || 'text', placeholder: ph || '', value: q[k] === undefined || q[k] === null ? '' : q[k], oninput: function (e) { q[k] = type === 'number' ? e.target.value : e.target.value; q._chg && q._chg(); } }); }
  function area(q, k, ph, rows) { return h('textarea', { class: 'input', rows: rows || 2, placeholder: ph || '', value: q[k] || '', oninput: function (e) { q[k] = e.target.value; q._chg && q._chg(); } }); }
  function sel(q, k, opts, after) { var s = h('select', { class: 'input', onchange: function (e) { q[k] = e.target.value; after && after(); q._chg && q._chg(); } }); opts.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (String(q[k] || '') === String(o[0])) op.selected = true; s.appendChild(op); }); return s; }

  /* returns { el, refresh } ; opts.onType(newType) is called after a type change so the caller can redraw */
  ADM.qEditor = function (q, opts) {
    opts = opts || {};
    var box = h('div', { class: 'qed' }), body = h('div'), issuesEl = h('div', { class: 'qissues' });
    function changed() { showIssues(); if (opts.onChange) opts.onChange(q); }
    q._chg = changed;
    function showIssues() {
      LMS.clear(issuesEl); var is = ADM.qIssues(q);
      is.forEach(function (x) { issuesEl.appendChild(h('div', { class: 'qi ' + (x.l === 'e' ? 'bad' : 'warn') }, (x.l === 'e' ? '\u26D4 ' : '\u26A0 ') + x.m)); });
      if (!is.length) issuesEl.appendChild(h('div', { class: 'qi ok' }, '\u2705 Looks good'));
    }
    function optList(key, label, multi) {
      var wrap = h('div');
      function draw() {
        LMS.clear(wrap);
        q[key].forEach(function (text, i) {
          var on = multi ? (q.a || []).indexOf(i) >= 0 : q.a === i;
          var pick = h('input', { type: multi ? 'checkbox' : 'radio', name: 'c' + (opts.uid || 'x'), checked: on, 'aria-label': 'Mark option ' + LET.charAt(i) + ' as correct',
            onchange: function (e) { if (multi) { var a = (q.a || []).slice(), p = a.indexOf(i); if (e.target.checked && p < 0) a.push(i); if (!e.target.checked && p >= 0) a.splice(p, 1); q.a = a.sort(function (x, y) { return x - y; }); } else q.a = i; changed(); } });
          wrap.appendChild(h('div', { class: 'qopt' }, pick, h('input', { class: 'input', placeholder: 'Option ' + LET.charAt(i), value: text, oninput: function (e) { q[key][i] = e.target.value; changed(); } }),
            q[key].length > 2 ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove option', onclick: function () { q[key].splice(i, 1); if (multi) q.a = (q.a || []).filter(function (x) { return x !== i; }).map(function (x) { return x > i ? x - 1 : x; }); else if (q.a === i) q.a = undefined; else if (q.a > i) q.a--; draw(); changed(); } }, '\u2715') : null));
        });
        if (q[key].length < 8) wrap.appendChild(h('button', { class: 'link-btn', type: 'button', onclick: function () { q[key].push(''); draw(); } }, '+ Add option'));
      }
      draw(); return wrap;
    }
    function build() {
      LMS.clear(body);
      var t = q.t, typeSel = h('select', { class: 'input', onchange: function (e) { var nt = e.target.value, n = ADM.qBlank(nt, q); for (var k in q) if (k !== '_chg' && n[k] === undefined && ['t', 'o', 'a', 'p', 's', 'r', 'q'].indexOf(k) < 0) n[k] = q[k]; Object.keys(q).forEach(function (k) { delete q[k]; }); Object.keys(n).forEach(function (k) { q[k] = n[k]; }); q._chg = changed; build(); if (opts.onType) opts.onType(nt); changed(); } });
      QE.TYPES.forEach(function (k) { var o = h('option', { value: k }, QE.TYPE_LABEL[k]); if (k === t) o.selected = true; typeSel.appendChild(o); });
      body.appendChild(fld('Question type', typeSel));
      if (t === 'ar') { body.appendChild(fld('Assertion (A)', area(q, 's', 'Write the assertion'))); body.appendChild(fld('Reason (R)', area(q, 'r', 'Write the reason'))); }
      else {
        var qa = area(q, 'q', t === 'fib' ? 'Write the sentence and put ___ where each blank goes' : 'Type the question', 3);
        if (t === 'fib') qa.addEventListener('input', function () { drawBlanks(); });
        body.appendChild(fld('Question', qa));
      }
      var spec = h('div');
      if (t === 'mcq') { spec.appendChild(h('div', { class: 'muted small' }, 'Options - tap the circle next to the correct one')); spec.appendChild(optList('o', 'Options', false)); }
      else if (t === 'msq') { spec.appendChild(h('div', { class: 'muted small' }, 'Options - tick every correct one')); spec.appendChild(optList('o', 'Options', true)); spec.appendChild(h('label', { class: 'row', style: 'margin-top:6px' }, h('input', { type: 'checkbox', checked: !!q.pm, onchange: function (e) { q.pm = e.target.checked; changed(); } }), h('span', { style: 'margin-left:8px' }, 'Give part marks when some (but not all) correct options are chosen and none wrong'))); }
      else if (t === 'tf') {
        spec.appendChild(h('div', { class: 'seg' }, [['True', 0], ['False', 1]].map(function (x) { return h('button', { type: 'button', class: q.a === x[1] ? 'on' : '', onclick: function (e) { q.a = x[1]; [].forEach.call(e.currentTarget.parentNode.children, function (c) { c.classList.remove('on'); }); e.currentTarget.classList.add('on'); changed(); } }, 'Correct answer: ' + x[0]); })));
      }
      else if (t === 'short') {
        var sa = h('textarea', { class: 'input', rows: 3, placeholder: 'One accepted answer per line', value: (q.a || []).join('\n'), oninput: function (e) { q.a = e.target.value.split('\n'); changed(); } });
        spec.appendChild(fld('Accepted answers', sa, 'Capital letters do not matter unless you tick "case sensitive". Any listed answer is correct.'));
        spec.appendChild(h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!q.man, onchange: function (e) { q.man = e.target.checked; changed(); } }), h('span', { style: 'margin-left:8px' }, 'I will mark this myself (written answer)')));
        spec.appendChild(h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!q.cs, onchange: function (e) { q.cs = e.target.checked; changed(); } }), h('span', { style: 'margin-left:8px' }, 'Case sensitive')));
      }
      else if (t === 'fib') { spec.appendChild(h('div', { id: 'blanks' })); }
      else if (t === 'match') {
        spec.appendChild(h('div', { class: 'muted small' }, 'Write each correct pair on one row. Students see the right-hand items shuffled.'));
        var mw = h('div');
        (function dm() {
          LMS.clear(mw);
          q.o.forEach(function (l, i) { mw.appendChild(h('div', { class: 'qopt' }, h('input', { class: 'input', placeholder: 'Left ' + (i + 1), value: l, oninput: function (e) { q.o[i] = e.target.value; changed(); } }), h('span', { style: 'padding:0 6px' }, '\u2194'), h('input', { class: 'input', placeholder: 'Matches', value: q.p[i] || '', oninput: function (e) { q.p[i] = e.target.value; changed(); } }),
            q.o.length > 2 ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove pair', onclick: function () { q.o.splice(i, 1); q.p.splice(i, 1); dm(); changed(); } }, '\u2715') : null)); });
          if (q.o.length < 8) mw.appendChild(h('button', { class: 'link-btn', type: 'button', onclick: function () { q.o.push(''); q.p.push(''); dm(); } }, '+ Add pair'));
        })();
        spec.appendChild(mw);
      }
      else if (t === 'order') {
        spec.appendChild(h('div', { class: 'muted small' }, 'Write the items in the CORRECT order (first to last). Students see them shuffled.'));
        var ow = h('div');
        (function dd() {
          LMS.clear(ow);
          q.o.forEach(function (l, i) { ow.appendChild(h('div', { class: 'qopt' }, h('b', { style: 'width:22px' }, i + 1), h('input', { class: 'input', placeholder: 'Step ' + (i + 1), value: l, oninput: function (e) { q.o[i] = e.target.value; changed(); } }), q.o.length > 2 ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove item', onclick: function () { q.o.splice(i, 1); dd(); changed(); } }, '\u2715') : null)); });
          if (q.o.length < 10) ow.appendChild(h('button', { class: 'link-btn', type: 'button', onclick: function () { q.o.push(''); dd(); } }, '+ Add item'));
        })();
        spec.appendChild(ow);
      }
      else if (t === 'ar') {
        spec.appendChild(h('div', { class: 'muted small' }, 'The four standard options are used. Choose the correct one:'));
        QE.AR_OPTS.forEach(function (x, i) { spec.appendChild(h('label', { class: 'qopt' }, h('input', { type: 'radio', name: 'ar' + (opts.uid || 'x'), checked: q.a === i, onchange: function () { q.a = i; changed(); } }), h('span', { style: 'margin-left:8px' }, x))); });
      }
      else if (t === 'num') {
        spec.appendChild(h('div', { class: 'qmini' }, fld('Correct answer', inp(q, 'a', 'e.g. 144', 'number')), fld('Allowed error (+/-)', inp(q, 'tol', '0', 'number')), fld('Unit (optional)', inp(q, 'unit', 'cm'))));
        spec.appendChild(h('div', { class: 'qmini' }, fld('Or accept a range: from', inp(q, 'min', '', 'number')), fld('to', inp(q, 'max', '', 'number'))));
      }
      body.appendChild(spec);
      function drawBlanks() {
        var w = body.querySelector('#blanks'); if (!w) return; var n = QE.blankCount(q.q); LMS.clear(w);
        if (!n) { w.appendChild(h('div', { class: 'notice' }, 'Put ___ (three underscores) in the sentence for every blank.')); return; }
        q.a = q.a || []; while (q.a.length < n) q.a.push([]); q.a.length = n;
        for (var i = 0; i < n; i++) (function (bi) { w.appendChild(fld('Blank ' + (bi + 1) + ' - accepted answers', h('input', { class: 'input', placeholder: 'Separate alternatives with |', value: (q.a[bi] || []).join(' | '), oninput: function (e) { q.a[bi] = e.target.value.split('|').map(function (s) { return s.trim(); }).filter(Boolean); changed(); } }))); })(i);
        changed();
      }
      if (t === 'fib') drawBlanks();
      var more = h('div', { class: 'qmini mt-s' }, fld('Marks', inp(q, 'm', '1', 'number')), fld('Marks lost for a wrong answer', inp(q, 'n', '0', 'number')), fld('Difficulty', sel(q, 'd', DIFF_OPTS)));
      body.appendChild(more);
      body.appendChild(h('div', { class: 'qmini' }, fld('Chapter', inp(q, 'ch', 'Chapter')), fld('Topic', inp(q, 'tp', 'Topic'))));
      body.appendChild(fld('Explanation (shown to students when answers are released)', area(q, 'e', 'Why is this the answer?', 2)));
      var adv = h('details', { class: 'mt-s' }, h('summary', { class: 'bold small' }, 'More: picture, hint, tags, source'));
      adv.appendChild(fld('Picture link (https://...)', inp(q, 'img', 'https://...'))); adv.appendChild(fld('Picture caption', inp(q, 'cap')));
      adv.appendChild(fld('Hint (practice only)', inp(q, 'h'))); adv.appendChild(fld('Tags (comma separated)', h('input', { class: 'input', value: (q.tg || []).join(', '), oninput: function (e) { q.tg = e.target.value.split(','); changed(); } })));
      adv.appendChild(fld('Learning outcome', inp(q, 'lo'))); adv.appendChild(fld('Thinking level', sel(q, 'cl', [['', 'Not set']].concat(QPR.COG.map(function (c) { return [c, c]; })))));
      adv.appendChild(fld('Syllabus check', sel(q, 'ver', [['', 'Not checked'], ['teacher', 'Teacher checked'], ['official', 'Official source checked']]), 'Only tick "Official source checked" after you compared it with the textbook or board document yourself.'));
      adv.appendChild(fld('Does the material support this question?', sel(q, 'sp', [['', 'Not set'], ['direct', 'Directly in the material'], ['inference', 'Needs inference'], ['unsupported', 'Not in the material']])));
      body.appendChild(adv);
      showIssues();
    }
    box.appendChild(body); box.appendChild(issuesEl); build();
    return { el: box, refresh: build };
  };

  /* read-only picture of how a question looks to a student (preview) */
  ADM.qPreview = function (q, hide) {
    q = QE.norm(q); var box = h('div', { class: 'qprev' });
    box.appendChild(h('div', { class: 'small muted' }, QE.TYPE_LABEL[q.t] + '  \u00B7  ' + q.m + ' mark' + (q.m === 1 ? '' : 's') + (q.n ? '  \u00B7  -' + q.n + ' for wrong' : '')));
    if (q.t === 'ar') { box.appendChild(h('p', null, h('b', null, 'A: '), q.s)); box.appendChild(h('p', null, h('b', null, 'R: '), q.r)); } else box.appendChild(h('p', { class: 'bold' }, q.q));
    if (q.img) box.appendChild(h('img', { src: q.img, alt: '', style: 'max-width:100%;border-radius:10px', referrerpolicy: 'no-referrer' }));
    if (q.o && (q.t === 'mcq' || q.t === 'msq' || q.t === 'ar' || q.t === 'tf')) q.o.forEach(function (o, i) { var right = !hide && (q.t === 'msq' ? (q.a || []).indexOf(i) >= 0 : q.a === i); box.appendChild(h('div', { class: 'popt' + (right ? ' right' : '') }, LET.charAt(i) + '.  ' + o + (right ? '  \u2713' : ''))); });
    else if (q.t === 'match') q.o.forEach(function (l, i) { box.appendChild(h('div', { class: 'popt' }, l + '  \u2192  ' + (q.p[i] || ''))); });
    else if (q.t === 'order') q.o.forEach(function (l, i) { box.appendChild(h('div', { class: 'popt' }, (i + 1) + '.  ' + l)); });
    else box.appendChild(h('div', { class: 'popt' + (hide ? '' : ' right') }, hide ? '(student types the answer)' : 'Answer: ' + QE.answerText(q)));
    if (q.e && !hide) box.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px' }, 'Explanation: ' + q.e));
    return box;
  };
  ADM.qSummary = function (q) { q = QE.norm(q); return (q.t === 'ar' ? 'A: ' + q.s : q.q).slice(0, 110); };
})();
