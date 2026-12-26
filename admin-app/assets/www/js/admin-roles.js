/* LMS Admin - module 5 (v3): roles guide, bug reports, developer tools (raw data, system health) */
(function () {
  'use strict';
  var h = LMS.h, ADM = window.ADM, S = ADM.S, VIEWS = ADM.VIEWS;

  /* ================= roles and privileges ================= */
  VIEWS.roles = function (box) {
    box.appendChild(ADM.head('Roles and privileges', null, '#/more'));
    var holder = h('div', null, LMS.spinner()); box.appendChild(holder);
    LMS.call('roles.info').then(function (rows) {
      LMS.clear(holder);
      holder.appendChild(h('div', { class: 'notice info' }, 'Every account has one role. A role decides which screens appear and what can be changed. Teachers can only work with the classes and subjects given to them.'));
      rows.forEach(function (r) {
        var mine = r.role === S.user.role;
        var card = h('div', { class: 'card mt' + (mine ? ' mine' : '') },
          h('div', { class: 'row between' }, h('h3', null, r.label), mine ? LMS.badge('Your role', 'ok') : null),
          h('div', { class: 'small muted mb' }, r.summary));
        r.can.forEach(function (t) { card.appendChild(h('div', { class: 'perm yes' }, h('span', { class: 'pm' }, '\u2713'), h('span', null, t))); });
        r.cannot.forEach(function (t) { card.appendChild(h('div', { class: 'perm no' }, h('span', { class: 'pm' }, '\u2715'), h('span', null, t))); });
        holder.appendChild(card);
      });
    }, function (e) { LMS.clear(holder).appendChild(LMS.errorBox(e, ADM.route)); });
  };

  /* ================= bug reports ================= */
  ADM.openIssueForm = function (done) {
    ADM.formSheet({ title: 'Report a problem', saveLabel: 'Send report',
      intro: h('div', { class: 'notice info' }, 'Describe what you did, what you expected and what happened. The developer will see it.'),
      fields: [{ k: 'title', label: 'Short title', req: true, max: 120 },
        { k: 'area', label: 'Where?', type: 'select', options: ['Login', 'People', 'Content', 'Quiz', 'Homework', 'Attendance', 'Marks', 'Reports', 'Student website', 'Other'].map(function (x) { return [x, x]; }), def: 'Other' },
        { k: 'severity', label: 'How bad?', type: 'select', options: [['low', 'Small - cosmetic'], ['medium', 'Medium - annoying'], ['high', 'Serious - cannot continue']], def: 'medium' },
        { k: 'body', label: 'Details', type: 'textarea', rows: 5, max: 2000 }],
      onSave: function (v) { return LMS.call('issues.add', v); },
      done: function () { LMS.toast('Thank you - report sent', 'ok'); if (done) done(); } });
  };
  var STATUS = [['open', 'Open'], ['inprogress', 'In progress'], ['fixed', 'Fixed'], ['wontfix', "Won't fix"]];
  var SEV = { low: ['Small', ''], medium: ['Medium', 'warn'], high: ['Serious', 'bad'] };
  VIEWS.issues = function (box) {
    var st = S.tab.issueSt = S.tab.issueSt || 'open';
    box.appendChild(ADM.head('Bug reports', ADM.addBtn('Report', function () { ADM.openIssueForm(ADM.route); }, 'issue.add'), '#/more'));
    var seg = h('div', { class: 'seg' });
    [['open', 'Open'], ['inprogress', 'In progress'], ['', 'All']].forEach(function (t) { seg.appendChild(h('button', { class: st === t[0] ? 'on' : '', onclick: function () { S.tab.issueSt = t[0]; ADM.route(); } }, t[1])); });
    box.appendChild(seg);
    var list = h('div', null, LMS.spinner()); box.appendChild(list);
    LMS.call('issues.list', { status: st }).then(function (rows) {
      LMS.clear(list);
      if (!rows.length) return list.appendChild(LMS.empty('No reports here', 'Testers and teachers can report problems from More > Report a problem.', 'check'));
      rows.forEach(function (x) {
        list.appendChild(h('div', { class: 'item', onclick: function () { open(x); } }, h('div', { class: 'ic ' + (x.status === 'fixed' ? 'ok' : 'warn') }, LMS.icon(x.status === 'fixed' ? 'check' : 'clipboard')),
          h('div', { class: 'body' }, h('div', { class: 't' }, x.title), h('div', { class: 's' }, [x.byName, ADM.roleLabel(x.role), x.area, LMS.ago(x.createdAt)].filter(Boolean).join(' - '))),
          h('div', { class: 'end' }, LMS.badge((SEV[x.severity] || SEV.medium)[0], (SEV[x.severity] || SEV.medium)[1]))));
      });
    }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, ADM.route)); });
    function open(x) {
      var info = h('div', null, h('div', { class: 'small muted mb' }, [x.byName + ' (' + ADM.roleLabel(x.role) + ')', x.area, LMS.fmtDT(x.createdAt)].filter(Boolean).join(' - ')), x.body ? h('div', { class: 'sub-box pre' }, x.body) : null);
      if (!ADM.can('issue.manage')) { info.appendChild(h('div', { class: 'kv mt' }, h('span', null, 'Status'), h('b', null, (STATUS.filter(function (s) { return s[0] === x.status; })[0] || [0, x.status])[1]))); if (x.note) info.appendChild(h('div', { class: 'notice mt' }, x.note)); LMS.sheet({ title: x.title, body: info }); return; }
      var f = LMS.form([{ k: 'status', label: 'Status', type: 'select', options: STATUS }, { k: 'note', label: 'Note for the reporter', type: 'textarea', rows: 3, max: 1000 }], { status: x.status, note: x.note || '' });
      var btn = h('button', { class: 'btn primary' }, 'Save'), m;
      btn.addEventListener('click', function () { var v = f.get(true); if (!v) return; LMS.busy(btn, LMS.call('issues.update', { id: x.id, status: v.status, note: v.note })).then(function () { LMS.toast('Updated', 'ok'); m.close(); ADM.route(); }, LMS.fail); });
      info.appendChild(f.el);
      m = LMS.sheet({ title: x.title, body: info, footer: [btn] });
    }
  };

  /* ================= developer: system health ================= */
  VIEWS.health = function (box) {
    box.appendChild(ADM.head('System health', null, '#/more'));
    var holder = h('div', null, LMS.spinner()); box.appendChild(holder);
    LMS.call('health').then(function (d) {
      LMS.clear(holder);
      holder.appendChild(h('div', { class: 'card' }, h('div', { class: 'kv' }, h('span', null, 'Server version'), h('b', null, d.version)), h('div', { class: 'kv' }, h('span', null, 'App version'), h('b', null, '4.0.0')), h('div', { class: 'kv' }, h('span', null, 'Server time'), h('b', null, LMS.fmtDT(d.time)))));
      var card = h('div', { class: 'card mt' }, h('div', { class: 'muted small bold' }, 'Tables'));
      d.tables.forEach(function (t) { card.appendChild(h('div', { class: 'kv' }, h('span', null, t.name), h('b', null, t.rows + ' rows' + (t.cached ? '  (cached)' : '')))); });
      holder.appendChild(card);
      holder.appendChild(h('button', { class: 'btn block mt', onclick: function () { LMS.confirm('Clear the server cache? The next page load for each table will be slower once.', 'Clear cache').then(function (ok) { if (ok) LMS.call('cache.flush').then(function () { LMS.toast('Cache cleared', 'ok'); ADM.route(); }, LMS.fail); }); } }, LMS.icon('gear', 18), 'Clear server cache'));
    }, function (e) { LMS.clear(holder).appendChild(LMS.errorBox(e, ADM.route)); });
  };

  /* ================= developer: raw data ================= */
  VIEWS.raw = function (box) {
    var st = S.tab.raw = S.tab.raw || { table: 'Subjects', q: '' };
    box.appendChild(ADM.head('Raw data', null, '#/more'));
    box.appendChild(h('div', { class: 'notice warn' }, 'Careful: changes here skip the normal checks. Every change is written to the activity log. Passwords, usernames and roles cannot be edited here.'));
    var list = h('div'), tableSel = h('select', { class: 'input' }), meta = {}, PAGE = 30;
    box.appendChild(h('div', { class: 'filters' }, tableSel));
    box.appendChild(h('div', { class: 'search' }, LMS.icon('search', 20), h('input', { class: 'input', placeholder: 'Search in this table', oninput: LMS.debounce(function (e) { st.q = e.target.value.trim(); load(); }, 350) })));
    box.appendChild(list);
    tableSel.addEventListener('change', function () { st.table = tableSel.value; load(); });
    LMS.call('raw.tables').then(function (ts) {
      ts.forEach(function (t) { meta[t.name] = t; tableSel.appendChild(h('option', { value: t.name, selected: t.name === st.table }, t.name + ' (' + t.rows + ')')); });
      load();
    }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, ADM.route)); });
    function summary(r) {
      var keys = Object.keys(r).filter(function (k) { return k !== 'id' && typeof r[k] !== 'object' && r[k] !== '' && r[k] !== null; }).slice(0, 4);
      return keys.map(function (k) { return k + ': ' + String(r[k]).slice(0, 28); }).join('  |  ');
    }
    function load(offset) {
      offset = offset || 0;
      if (!offset) LMS.clear(list).appendChild(LMS.spinner());
      LMS.call('raw.rows', { table: st.table, q: st.q, offset: offset, limit: PAGE }).then(function (d) {
        if (offset) { var mb = list.querySelector('.moreBtn'); if (mb) list.removeChild(mb); } else LMS.clear(list);
        var canAdd = !d.readOnly && st.table !== 'Users';
        if (!offset) list.appendChild(h('div', { class: 'row between', style: 'margin:0 2px 8px' }, h('div', { class: 'muted small' }, d.total + ' row' + (d.total === 1 ? '' : 's') + (d.readOnly ? ' - read only' : '')), canAdd ? h('button', { class: 'btn sm', onclick: function () { edit(null, d); } }, LMS.icon('plus', 16), 'Add row') : null));
        if (!d.items.length && !offset) list.appendChild(LMS.empty('No rows', '', 'clipboard'));
        d.items.forEach(function (r) { list.appendChild(h('div', { class: 'item', onclick: function () { edit(r, d); } }, h('div', { class: 'body' }, h('div', { class: 't' }, String(r.name || r.title || r.username || r.action || r.id || '(row)').slice(0, 60)), h('div', { class: 's mono' }, summary(r))))); });
        if (offset + d.items.length < d.total) list.appendChild(h('button', { class: 'btn block moreBtn mt-s', onclick: function () { load(offset + PAGE); } }, 'Show more'));
      }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, function () { load(); })); });
    }
    var LOCKED = ['id', 'role', 'username', 'pass', 'salt', 'createdAt'];
    function edit(r, d) {
      var cols = (meta[st.table] || { cols: [] }).cols.filter(function (c) { return c.k !== 'id' && !(st.table === 'Users' && LOCKED.indexOf(c.k) >= 0); });
      var ta = h('textarea', { class: 'input mono', rows: 14, spellcheck: 'false', autocapitalize: 'none' });
      var obj = {}; cols.forEach(function (c) { obj[c.k] = r ? r[c.k] : (c.t === 'n' ? 0 : c.t === 'b' ? false : c.t === 'j' ? null : ''); });
      ta.value = JSON.stringify(obj, null, 2); if (d.readOnly) ta.readOnly = true;
      var body = h('div', null, r ? h('div', { class: 'small muted mb' }, 'id: ' + (r.id || '-')) : h('div', { class: 'small muted mb' }, 'New row'), ta, h('div', { class: 'small muted mt-s' }, 'Edit the values and keep the quotes and commas. Columns: ' + cols.map(function (c) { return c.k + '(' + c.t + ')'; }).join(', ')));
      var footer = [], m;
      if (!d.readOnly) {
        var save = h('button', { class: 'btn primary' }, r ? 'Save changes' : 'Add row');
        save.addEventListener('click', function () {
          var nv; try { nv = JSON.parse(ta.value); } catch (e) { return LMS.toast('This is not valid JSON: ' + e.message, 'bad'); }
          var fields = {};
          Object.keys(nv).forEach(function (k) { if (!r || JSON.stringify(nv[k]) !== JSON.stringify(r[k])) fields[k] = nv[k]; });
          if (r && !Object.keys(fields).length) { m.close(); return LMS.toast('Nothing changed'); }
          LMS.busy(save, LMS.call(r ? 'raw.update' : 'raw.insert', { table: st.table, id: r ? r.id : undefined, fields: fields })).then(function () { LMS.toast('Saved and logged', 'ok'); m.close(); load(); }, LMS.fail);
        });
        footer.push(save);
        if (r && st.table !== 'Users') footer.unshift(h('button', { class: 'btn danger', onclick: function () { LMS.confirm('Delete this row from ' + st.table + '? This cannot be undone.', 'Delete', true).then(function (ok) { if (ok) LMS.call('raw.delete', { table: st.table, id: r.id, confirm: true }).then(function () { LMS.toast('Deleted and logged', 'ok'); m.close(); load(); }, LMS.fail); }); } }, 'Delete'));
      }
      m = LMS.sheet({ title: st.table + (r ? ' row' : ' - new row'), body: body, footer: footer, wide: true });
    }
  };
})();
