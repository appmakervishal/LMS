/* LMS Admin - Question bank (v4) and the bank picker used by the quiz builder. Replaces the older bank screen. */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;
  var VERL = { none: 'Not checked', teacher: 'Teacher checked', official: 'Official source checked' };
  var DIFFS = [['', 'Any difficulty'], ['easy', 'Easy'], ['medium', 'Moderate'], ['hard', 'Difficult'], ['vhard', 'Very difficult']];
  function sel(opts, value, fn) { var s = h('select', { class: 'input', onchange: function (e) { fn(e.target.value); } }); opts.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (String(o[0]) === String(value)) op.selected = true; s.appendChild(op); }); return s; }
  function typeOpts() { return [['', 'Any type']].concat(QE.TYPES.map(function (t) { return [t, QE.TYPE_LABEL[t]]; })); }
  function strip(q) { var c = Object.assign({}, q); ['bid', 'cls', 'subject', 'status', 'uses', 'lastUsed', 'by', 'createdAt', 'updatedAt', 'vers', 'id'].forEach(function (k) { delete c[k]; }); if (c.ver === 'none') delete c.ver; return QE.norm(c); }
  function badges(q) {
    var w = h('span', { class: 'row wrap', style: 'gap:4px' });
    w.appendChild(h('span', { class: 'badge ' + (q.status === 'approved' ? 'ok' : 'warn') }, q.status === 'approved' ? 'Approved' : 'Draft'));
    if (q.src === 'ai') w.appendChild(h('span', { class: 'badge' }, 'AI'));
    w.appendChild(h('span', { class: 'badge ' + (q.ver === 'official' ? 'ok' : q.ver === 'teacher' ? 'info' : '') }, VERL[q.ver || 'none']));
    return w;
  }

  /* ----- one question in a sheet: edit / add ----- */
  function editSheet(q, ctx, done) {
    var isNew = !q.bid, draft = isNew ? ADM.qBlank(ctx.t || 'mcq') : Object.assign({}, q);
    if (draft.ver === 'none') draft.ver = '';
    var cls = q.bid ? q.cls : (ctx.cls || ADM.defCls()), subject = q.bid ? q.subject : (ctx.subject || '');
    var body = h('div'), edBox = h('div'), m, stat = draft.status || (isNew ? 'approved' : 'draft');
    var clsS = sel(ADM.opts(ADM.classes()), cls, function (v) { cls = v; });
    var subj = h('input', { class: 'input', list: 'bsubj', value: subject, oninput: function (e) { subject = e.target.value.trim(); } });
    if (!isNew) { clsS.disabled = true; subj.disabled = true; }
    body.appendChild(h('div', { class: 'qmini' }, h('div', { class: 'field' }, h('label', null, 'Class'), clsS), h('div', { class: 'field' }, h('label', null, 'Subject'), subj)));
    body.appendChild(h('datalist', { id: 'bsubj' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); })));
    var stS = sel([['approved', 'Approved (can be used by students)'], ['draft', 'Draft (only teachers see it)']], stat, function (v) { stat = v; });
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Status'), stS));
    function draw() { LMS.clear(edBox); edBox.appendChild(ADM.qEditor(draft, { uid: 'bk', onType: draw }).el); }
    draw(); body.appendChild(edBox);
    var save = h('button', { class: 'btn primary', type: 'button' }, isNew ? 'Add to bank' : 'Save changes');
    save.addEventListener('click', function () {
      if (!subject) return LMS.toast('Choose the subject', 'bad');
      var c = ADM.qClean(draft), is = QE.validate(c).filter(function (x) { return x.l === 'e'; });
      if (is.length) return LMS.toast(is[0].m, 'bad');
      var item = Object.assign({}, c, { cls: cls, subject: subject, status: stat }); if (q.bid) item.id = q.bid;
      LMS.busy(save, LMS.call('bank2.save', { item: item })).then(function (r) {
        m.close(); LMS.toast('Saved', 'ok');
        if (r.similar && r.similar.length) ADM.actionSheet('Similar question already exists', h('div', null, h('div', { class: 'notice' }, 'This looks very close to a question already in the bank:'), r.similar.map(function (s) { return h('div', { class: 'sub-box pre' }, s.q + '  (' + Math.round(s.sim * 100) + '% similar)'); })), []);
        if (done) done();
      }, LMS.fail);
    });
    m = LMS.sheet({ title: isNew ? 'New question' : 'Edit question', body: body, footer: [save], wide: true, modal: true });
  }

  /* ----- preview + history ----- */
  function previewSheet(q, hist) {
    var body = h('div'); body.appendChild(h('div', { class: 'row wrap sp' }, badges(q), h('span', { class: 'small muted' }, 'Used ' + (q.uses || 0) + ' time(s)' + (q.lastUsed ? ', last ' + String(q.lastUsed).slice(0, 10) : ''))));
    var mode = 'teacher', box = h('div', { class: 'mt-s' });
    function draw() { LMS.clear(box); box.appendChild(ADM.qPreview(strip(q), mode === 'student')); }
    body.appendChild(h('div', { class: 'seg mt-s' }, [['teacher', 'With answer'], ['student', 'As a student sees it']].map(function (x) { return h('button', { type: 'button', class: mode === x[0] ? 'on' : '', onclick: function (e) { mode = x[0]; [].forEach.call(e.currentTarget.parentNode.children, function (b) { b.classList.remove('on'); }); e.currentTarget.classList.add('on'); draw(); } }, x[1]); })));
    draw(); body.appendChild(box);
    body.appendChild(h('div', { class: 'small muted mt-s' }, 'Added by ' + (q.by || '-') + ', ' + String(q.createdAt || '').slice(0, 10) + (q.updatedAt ? '; changed ' + String(q.updatedAt).slice(0, 10) : '')));
    if (q.vers) body.appendChild(h('button', { class: 'btn sm mt-s', type: 'button', onclick: function () { hist(); } }, 'Earlier versions (' + q.vers + ')'));
    LMS.sheet({ title: 'Question', body: body, wide: true });
  }
  function historySheet(q, reload) {
    LMS.call('bank2.history', { id: q.bid }).then(function (d) {
      var body = h('div'); if (!d.versions.length) body.appendChild(LMS.empty('No earlier versions', null, 'quiz'));
      d.versions.forEach(function (v) {
        var old = QE.norm(v.q || {});
        body.appendChild(h('div', { class: 'card' }, h('div', { class: 'small muted' }, String(v.at).slice(0, 16)), ADM.qPreview(old, false),
          ADM.can('qbank') && ADM.canTeachSubj(q.cls, q.subject) ? h('button', { class: 'btn sm mt-s', type: 'button', onclick: function () { LMS.confirm('Go back to this version? The current one is kept in the history.', 'Restore').then(function (ok) { if (!ok) return; LMS.call('bank2.save', { item: Object.assign({}, old, { id: q.bid, cls: q.cls, subject: q.subject, status: q.status }) }).then(function () { LMS.toast('Restored', 'ok'); reload(); }, LMS.fail); }); } }, 'Restore this version') : null));
      });
      LMS.sheet({ title: 'Earlier versions', body: body, wide: true });
    }, LMS.fail);
  }

  /* ----- bulk import into the bank (files and pasted text) ----- */
  function importBank(st, reload) {
    ADM.pasteImporter({ cls: st.cls, subject: st.subject, ai: false, onDone: function (items) {
      var cls = st.cls || ADM.defCls(), subject = st.subject, m, body = h('div');
      var clsS = sel(ADM.opts(ADM.classes()), cls, function (v) { cls = v; }), subj = h('input', { class: 'input', list: 'bsubj2', value: subject, oninput: function (e) { subject = e.target.value.trim(); } });
      var ap = false;
      body.appendChild(h('div', { class: 'notice info' }, items.length + ' question(s) will be added to the bank.'));
      body.appendChild(h('div', { class: 'qmini' }, h('div', { class: 'field' }, h('label', null, 'Class'), clsS), h('div', { class: 'field' }, h('label', null, 'Subject'), subj)));
      body.appendChild(h('datalist', { id: 'bsubj2' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); })));
      body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: function (e) { ap = e.target.checked; } }), h('span', null, 'Mark all as approved (otherwise they stay drafts)')));
      var go = h('button', { class: 'btn primary', type: 'button' }, 'Add to bank');
      go.addEventListener('click', function () {
        if (!subject) return LMS.toast('Choose the subject', 'bad');
        var chunks = []; for (var i = 0; i < items.length; i += 60) chunks.push(items.slice(i, i + 60));
        var added = 0, skipped = 0;
        LMS.busy(go, chunks.reduce(function (p, ch) { return p.then(function () { return LMS.call('bank2.bulk', { cls: cls, subject: subject, status: ap ? 'approved' : 'draft', items: ch }).then(function (r) { added += r.added; skipped += r.skipped.length; }); }); }, Promise.resolve())).then(function () { m.close(); LMS.toast(added + ' added' + (skipped ? ', ' + skipped + ' not saved' : ''), skipped ? 'bad' : 'ok'); reload(); }, function (e) { LMS.fail(e); if (added) reload(); });
      });
      m = LMS.sheet({ title: 'Add to bank', body: body, footer: [go] });
    } });
  }

  /* ----- the bank screen ----- */
  VIEWS.bank = function (box) {
    var st = { cls: S.sel.cls || '', subject: '', chapter: '', tp: '', t: '', d: '', status: '', tag: '', q: '' }, picked = {}, cur = [], canEdit = ADM.can('qbank');
    box.appendChild(ADM.head('Question bank', h('div', { class: 'row' },
      canEdit ? h('button', { class: 'btn sm', type: 'button', onclick: function () { importBank(st, load); } }, LMS.icon('upload', 16), 'Import') : null,
      canEdit ? h('button', { class: 'btn sm', type: 'button', onclick: function () { ADM.aiGenerator({ cls: st.cls, subject: st.subject }); } }, LMS.icon('gear', 16), 'AI') : null,
      ADM.addBtn('Add', function () { editSheet({}, st, load); }, 'qbank'))));
    box.appendChild(h('div', { class: 'notice info' }, 'Questions made by AI start as drafts. Check them, then approve. Only approved questions reach student practice. Quizzes keep their own copy, so editing the bank never changes a quiz students have already taken.'));
    var chap = h('select', { class: 'input' }), tops = h('select', { class: 'input' }), counts = h('div', { class: 'small muted', style: 'margin:4px 2px' }), tagBox = h('div');
    box.appendChild(h('div', { class: 'filters' }, sel(ADM.opts(ADM.classes(), 'All classes'), st.cls, function (v) { st.cls = v; ADM.remember(v); st.chapter = ''; st.tp = ''; load(); }),
      h('input', { class: 'input', placeholder: 'Subject', list: 'subjlist', value: st.subject, oninput: LMS.debounce(function (e) { st.subject = e.target.value.trim(); st.chapter = ''; st.tp = ''; load(); }, 350) })));
    box.appendChild(h('datalist', { id: 'subjlist' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); })));
    box.appendChild(h('div', { class: 'filters' }, sel(typeOpts(), '', function (v) { st.t = v; load(true); }), sel(DIFFS, '', function (v) { st.d = v; load(true); }), sel([['', 'Any status'], ['draft', 'Drafts'], ['approved', 'Approved']], '', function (v) { st.status = v; load(true); })));
    chap.addEventListener('change', function () { st.chapter = chap.value; load(true); }); tops.addEventListener('change', function () { st.tp = tops.value; load(true); });
    box.appendChild(h('div', { class: 'filters' }, chap, tops));
    box.appendChild(h('div', { class: 'search' }, LMS.icon('search', 20), h('input', { class: 'input', placeholder: 'Search question text, chapter, tag', oninput: LMS.debounce(function (e) { st.q = e.target.value.trim(); load(true); }, 350) })));
    box.appendChild(tagBox); box.appendChild(counts);
    var bulk = h('div'); box.appendChild(bulk); var list = h('div'); box.appendChild(list);
    ADM.loadSubjects().then(function () {}, function () {});
    function ids() { return Object.keys(picked).filter(function (k) { return picked[k]; }); }
    function drawBulk() {
      LMS.clear(bulk); var n = ids().length; if (!n) return;
      var can = canEdit;
      bulk.appendChild(h('div', { class: 'card flat row wrap sp', style: 'position:sticky;top:0;z-index:3' }, h('b', null, n + ' selected'),
        can ? h('button', { class: 'btn sm', type: 'button', onclick: function () { setStatus('approved'); } }, 'Approve') : null,
        can ? h('button', { class: 'btn sm', type: 'button', onclick: function () { setStatus('draft'); } }, 'Make draft') : null,
        can ? h('button', { class: 'btn sm', type: 'button', onclick: label }, 'Label') : null,
        h('button', { class: 'btn sm', type: 'button', onclick: exportSel }, 'Export'),
        can ? h('button', { class: 'btn sm danger', type: 'button', onclick: del }, 'Delete') : null,
        h('button', { class: 'btn sm', type: 'button', onclick: function () { picked = {}; drawList(); drawBulk(); } }, 'Clear')));
    }
    function setStatus(s) { LMS.call('bank2.status', { ids: ids(), status: s }).then(function (r) { LMS.toast(r.changed + ' updated', 'ok'); picked = {}; load(true); }, LMS.fail); }
    function label() {
      ADM.actionSheet('Verification label', h('div', { class: 'small muted' }, 'This records what YOU have checked. It never claims more than that.'), ['none', 'teacher', 'official'].map(function (v) { return { label: VERL[v], fn: function () { LMS.call('bank2.status', { ids: ids(), ver: v }).then(function () { LMS.toast('Updated', 'ok'); picked = {}; load(true); }, LMS.fail); } }; }));
    }
    function del() { LMS.confirm('Delete ' + ids().length + ' question(s) from the bank? Quizzes that already use them are not affected.', 'Delete', true).then(function (ok) { if (ok) LMS.call('bank2.del', { ids: ids() }).then(function () { LMS.toast('Deleted', 'ok'); picked = {}; load(true); }, LMS.fail); }); }
    function exportSel() {
      var qs = cur.filter(function (q) { return picked[q.bid]; }).map(strip);
      ADM.actionSheet('Export ' + qs.length + ' question(s)', null, [
        { label: 'JSON (all types, re-importable)', icon: 'share', fn: function () { LMS.saveFile('question-bank.json', JSON.stringify(QP.exportQuiz({ title: 'Question bank export', class: st.cls, subject: st.subject }, qs, [])), 'application/json'); } },
        { label: 'CSV', icon: 'share', fn: function () { LMS.saveFile('question-bank.csv', ADM.questionsToCSV(qs), 'text/csv'); } },
        { label: 'Plain text', icon: 'share', fn: function () { LMS.saveFile('question-bank.txt', ADM.questionsToText(qs), 'text/plain'); } }]);
    }
    function drawList(more) {
      if (!more) LMS.clear(list);
      cur.slice(more || 0).forEach(function (q) {
        var cb = h('input', { type: 'checkbox', checked: !!picked[q.bid], 'aria-label': 'Select', onclick: function (e) { e.stopPropagation(); }, onchange: function (e) { picked[q.bid] = e.target.checked; drawBulk(); } });
        list.insertBefore(h('div', { class: 'item' }, h('label', { class: 'ic', style: 'cursor:pointer' }, cb),
          h('div', { class: 'body', role: 'button', tabindex: 0, onclick: function () { open(q); } },
            h('div', { class: 't' }, ADM.qSummary(q) || '(empty)'),
            h('div', { class: 's' }, ['Class ' + q.cls, q.subject, q.ch, QE.TYPE_LABEL[q.t], q.d ? QE.DIFF_LABEL[q.d] : '', (q.m || 1) + ' mark(s)'].filter(Boolean).join('  \u00B7  ')), badges(q))), list.querySelector('.moreBtn'));
      });
    }
    function open(q) {
      var own = canEdit && ADM.canTeachSubj(q.cls, q.subject);
      ADM.actionSheet('Question', h('div', null, ADM.qPreview(strip(q), false)), [
        { label: 'Preview', icon: 'eye', fn: function () { previewSheet(q, function () { historySheet(q, load); }); } },
        { label: 'Edit', icon: 'edit', hide: !own, fn: function () { editSheet(q, st, load); } },
        { label: q.status === 'approved' ? 'Make draft' : 'Approve for use', icon: 'check', hide: !own, fn: function () { LMS.call('bank2.status', { ids: [q.bid], status: q.status === 'approved' ? 'draft' : 'approved' }).then(function () { load(true); }, LMS.fail); } },
        { label: 'Make a copy', icon: 'plus', hide: !own, fn: function () { LMS.call('bank2.dup', { id: q.bid }).then(function () { LMS.toast('Copy added as a draft', 'ok'); load(true); }, LMS.fail); } },
        { label: 'Earlier versions' + (q.vers ? ' (' + q.vers + ')' : ''), icon: 'clock', hide: !q.vers, fn: function () { historySheet(q, load); } },
        { label: 'Delete', icon: 'trash', cls: 'danger', hide: !own, fn: function () { LMS.confirm('Delete this question from the bank?', 'Delete', true).then(function (ok) { if (ok) LMS.call('bank2.del', { ids: [q.bid] }).then(function () { load(true); }, LMS.fail); }); } }]);
    }
    function load(keep, offset) {
      offset = offset || 0; var token = (load.t = (load.t || 0) + 1);
      if (!offset) { cur = []; LMS.clear(list).appendChild(LMS.spinner()); }
      LMS.call('bank2.list', { cls: st.cls, subject: st.subject, chapter: st.chapter, tp: st.tp, t: st.t, d: st.d, status: st.status, tag: st.tag, q: st.q, limit: 40, offset: offset }).then(function (d) {
        if (token !== load.t) return;
        if (!keep) {
          LMS.clear(chap); chap.appendChild(h('option', { value: '' }, 'All chapters')); Object.keys(d.chapters).sort().forEach(function (c) { var o = h('option', { value: c }, c + ' (' + d.chapters[c] + ')'); if (c === st.chapter) o.selected = true; chap.appendChild(o); });
          LMS.clear(tops); tops.appendChild(h('option', { value: '' }, 'All topics')); Object.keys(d.topics).sort().forEach(function (c) { var o = h('option', { value: c }, c + ' (' + d.topics[c] + ')'); if (c === st.tp) o.selected = true; tops.appendChild(o); });
          LMS.clear(tagBox); Object.keys(d.tags).sort().slice(0, 14).forEach(function (t) { tagBox.appendChild(h('button', { type: 'button', class: 'chip' + (st.tag === t ? ' on' : ''), onclick: function () { st.tag = st.tag === t ? '' : t; load(); } }, '#' + t + ' ' + d.tags[t])); });
        }
        counts.textContent = d.total + ' question(s) shown.  In the selected class and subject: ' + d.counts.approved + ' approved, ' + d.counts.draft + ' draft.';
        var mb = list.querySelector('.moreBtn'); if (mb) list.removeChild(mb); if (!offset) LMS.clear(list);
        var start = cur.length; cur = cur.concat(d.items);
        if (!d.total) return list.appendChild(LMS.empty('No questions here', 'Tap Add, Import, or use the AI generator.', 'quiz'));
        if (offset + d.items.length < d.total) list.appendChild(h('button', { class: 'btn block moreBtn mt-s', type: 'button', onclick: function () { load(true, offset + 40); } }, 'Show more'));
        drawList(start); drawBulk();
      }, function (e) { if (token === load.t) LMS.clear(list).appendChild(LMS.errorBox(e, function () { load(); })); });
    }
    load();
  };

  /* ----- picker used inside the quiz builder: choose by hand, or add a random set ----- */
  ADM.bankPicker = function (cls, subject, cb) {
    var st = { cls: cls, subject: subject, chapter: '', t: '', d: '', drafts: false }, items = [], picked = {}, m, body = h('div'), listEl = h('div'), chap = h('select', { class: 'input' }), nIn = h('input', { class: 'input', type: 'number', min: 1, max: 60, value: 10, style: 'width:80px' }), info = h('div', { class: 'small muted' });
    body.appendChild(h('div', { class: 'filters' }, sel(ADM.clsOpts(), st.cls, function (v) { st.cls = v; st.chapter = ''; load(); }), h('input', { class: 'input', placeholder: 'Subject', list: 'subjlist3', value: st.subject, oninput: LMS.debounce(function (e) { st.subject = e.target.value.trim(); st.chapter = ''; load(); }, 350) })));
    body.appendChild(h('datalist', { id: 'subjlist3' }, ADM.subjectNames().map(function (n) { return h('option', { value: n }); })));
    chap.addEventListener('change', function () { st.chapter = chap.value; load(true); });
    body.appendChild(h('div', { class: 'filters' }, chap, sel(typeOpts(), '', function (v) { st.t = v; load(true); }), sel(DIFFS, '', function (v) { st.d = v; load(true); })));
    body.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: function (e) { st.drafts = e.target.checked; load(true); } }), h('span', null, 'Include drafts (not yet approved)')));
    body.appendChild(h('div', { class: 'card flat row wrap sp' }, h('span', null, 'Add random'), nIn, h('span', null, 'questions'), h('button', { class: 'btn sm', type: 'button', onclick: randomPick }, 'Add')));
    body.appendChild(info); body.appendChild(listEl);
    function out(qs) { var ids = qs.map(function (q) { return q.bid; }).filter(Boolean); if (!qs.length) return LMS.toast('Nothing chosen', 'bad'); if (ids.length) LMS.call('bank2.use', { ids: ids }).catch(function () {}); m.close(); cb(qs.map(function (q) { var c = strip(q); c.bid = q.bid; return c; })); }
    function randomPick() {
      var n = Math.max(1, Math.min(60, Number(nIn.value) || 10)), ex = Object.keys(picked);
      LMS.call('bank2.pick', { cls: st.cls, subject: st.subject, chapter: st.chapter, t: st.t, d: st.d, draft: st.drafts, n: n, exclude: ex }).then(function (r) { if (!r.items.length) return LMS.toast('No matching questions in the bank', 'bad'); if (r.items.length < n) LMS.toast('Only ' + r.items.length + ' matching question(s) were available', 'bad'); out(r.items); }, LMS.fail);
    }
    var add = h('button', { class: 'btn primary', type: 'button', onclick: function () { out(items.filter(function (q) { return picked[q.bid]; })); } }, 'Add chosen');
    function upd() { var n = Object.keys(picked).filter(function (k) { return picked[k]; }).length; add.textContent = 'Add ' + n + ' chosen'; add.disabled = !n; }
    function load(keep) {
      LMS.clear(listEl).appendChild(LMS.spinner());
      LMS.call('bank2.list', { cls: st.cls, subject: st.subject, chapter: st.chapter, t: st.t, d: st.d, status: st.drafts ? '' : 'approved', limit: 100 }).then(function (d) {
        items = d.items; if (!keep) { LMS.clear(chap); chap.appendChild(h('option', { value: '' }, 'All chapters')); Object.keys(d.chapters).sort().forEach(function (c) { var o = h('option', { value: c }, c + ' (' + d.chapters[c] + ')'); if (c === st.chapter) o.selected = true; chap.appendChild(o); }); }
        LMS.clear(listEl); info.textContent = d.total + ' question(s)' + (d.total > 100 ? ' (first 100 shown; narrow the filters or use Add random)' : '') + (st.drafts ? '' : ', approved only');
        if (!items.length) return listEl.appendChild(LMS.empty('No matching questions', 'Approve some questions in the bank, or tick "Include drafts".', 'quiz'));
        items.forEach(function (q) { listEl.appendChild(h('label', { class: 'item', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: !!picked[q.bid], onchange: function (e) { picked[q.bid] = e.target.checked; upd(); } }), h('div', { class: 'body', style: 'margin-left:10px' }, h('div', { class: 't' }, ADM.qSummary(q)), h('div', { class: 's' }, [q.ch, QE.TYPE_LABEL[q.t], q.d ? QE.DIFF_LABEL[q.d] : '', (q.m || 1) + 'm'].filter(Boolean).join('  \u00B7  ')), badges(q)))); });
        upd();
      }, function (e) { LMS.clear(listEl).appendChild(LMS.errorBox(e, load)); });
    }
    ADM.loadSubjects().then(function () {}, function () {}); load();
    m = LMS.sheet({ title: 'Pick from the question bank', body: body, footer: [add], wide: true, modal: true }); upd();
  };
  ADM.pickFromBank = function (cls, subject, cb) { ADM.bankPicker(cls, subject, cb); };
})();
