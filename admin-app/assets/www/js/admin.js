/* LMS Admin - module 1: state, boot, login, shell, home, people, more/settings */
(function () {
  'use strict';
  var h = LMS.h, root = document.getElementById('app');
  var ADM = window.ADM = { VIEWS: {}, S: { user: null, config: null, subjects: null, tab: { people: 'students', content: 'materials', records: 'attendance', cls: '' }, sel: LMS.store.json('adm_sel') || { cls: '', section: '' } } };
  var S = ADM.S, VIEWS = ADM.VIEWS;
  ADM.MORE = ['timetable', 'subjects', 'settings', 'log', 'account', 'analytics', 'bank', 'doubts', 'raw', 'health', 'issues', 'roles', 'audit'];

  /* ---------- shared helpers ---------- */
  var ROLE_LABELS = { admin: 'Super Admin', hm: 'HM / AHM', teacher1: 'Teacher (Grade 1)', teacher2: 'Teacher (Grade 2)', developer: 'Developer', tester: 'Tester', student: 'Student' };
  ADM.isAdmin = function () { return S.user && S.user.role === 'admin'; };
  ADM.roleLabel = function (r) { return ROLE_LABELS[r] || r; };
  ADM.isTeacher = function (u) { u = u || S.user; return !!u && (u.role === 'teacher1' || u.role === 'teacher2'); };
  ADM.can = function (cap) { return !!(S.user && S.user.caps && S.user.caps.indexOf(cap) >= 0); };
  ADM.sc = function () { return (S.user && S.user.sc) || { all: true, comps: [], home: [], teaches: [] }; };
  ADM.allClasses = function () { return (S.config && S.config.classes) || []; };
  ADM.classes = function () {          // only the classes this person may work with
    var all = ADM.allClasses(), sc = ADM.sc();
    if (!S.user || sc.all) return all;
    if (S.user.role === 'hm') return all.filter(function (c) { return sc.comps.indexOf(ADM.compOf(c)) >= 0; });
    if (sc.homeAll || sc.teachAll) return all;
    var mine = {}; sc.home.forEach(function (x) { mine[x.split('-')[0]] = 1; }); sc.teaches.forEach(function (t) { mine[t.cls] = 1; });
    return all.filter(function (c) { return mine[c]; });
  };
  ADM.canTeachSubj = function (cls, subject) {      // can this person change content of this class + subject?
    var sc = ADM.sc(); if (!S.user) return false; if (sc.all) return true; if (S.user.role === 'hm') return sc.comps.indexOf(ADM.compOf(cls)) >= 0;
    if (sc.teachAll) return true; var sj = String(subject || '').toLowerCase();
    return sc.teaches.some(function (t) { return t.cls === cls && t.subject.toLowerCase() === sj; });
  };
  ADM.multiComp = function () { var seen = {}; ADM.classes().forEach(function (c) { seen[ADM.compOf(c)] = 1; }); return Object.keys(seen).length > 1; };
  ADM.homeMatch = function (u) {       // is this student in a class the teacher looks after?
    var sc = ADM.sc(); if (sc.all) return true; if (sc.homeAll) return true;
    return sc.home.some(function (x) { var p = x.split('-'); return p[0] === u.cls && (!p[1] || p[1] === u.section); });
  };
  ADM.canManage = function (u) {       // mirrors the server rule; the server always has the last word
    if (!S.user || !ADM.can('users')) return false;
    if (S.user.role === 'admin') return true;
    var sc = ADM.sc();
    if (u.role === 'student') return sc.comps.indexOf(ADM.compOf(u.cls)) >= 0;
    if (u.role === 'teacher1' || u.role === 'teacher2') {
      var cl = []; (u.homeroom || '').split(/[;,]/).concat((u.teaches || '').split(/[;,]/)).forEach(function (t) { t = t.trim(); if (t) cl.push(t === '*' ? '*' : t.split(/[-:]/)[0]); });
      return cl.indexOf('*') < 0 && cl.every(function (c) { return sc.comps.indexOf(ADM.compOf(c)) >= 0; });
    }
    return false;
  };
  ADM.sections = function () { return (S.config && S.config.sections) || []; };
  ADM.opts = function (arr, blank) { var o = blank !== undefined ? [['', blank]] : []; arr.forEach(function (x) { o.push([x, x]); }); return o; };
  ADM.compOf = function (cls) { return cls === 'ALL' ? 'ALL' : (((S.config && S.config.primaryClasses) || []).indexOf(String(cls)) >= 0 ? 'primary' : 'secondary'); };
  ADM.inComp = function (cls) { var c = S.sel.comp || ''; return !c || cls === 'ALL' || ADM.compOf(cls) === c; };
  ADM.classesFor = function () { return ADM.classes().filter(ADM.inComp); };
  ADM.compChips = function (onChange) {
    var row = h('div', { class: 'chips' });
    if (!ADM.multiComp()) { S.sel.comp = ''; return h('div'); }
    [['', 'All classes'], ['primary', 'Primary (1-5)'], ['secondary', 'Secondary (6-10)']].forEach(function (c) {
      row.appendChild(h('button', { class: 'chip' + ((S.sel.comp || '') === c[0] ? ' on' : ''), onclick: function () { S.sel.comp = c[0]; if (S.sel.cls && !ADM.inComp(S.sel.cls)) S.sel.cls = ''; if (S.tab.cls && !ADM.inComp(S.tab.cls)) S.tab.cls = ''; LMS.store.setJson('adm_sel', S.sel); onChange(); } }, c[1]));
    });
    return row;
  };
  ADM.clsOpts = function (blank) { return ADM.opts(ADM.classes(), blank); };
  ADM.secOpts = function (blank) { return ADM.opts(ADM.sections(), blank); };
  ADM.defCls = function () { return S.tab.cls || S.sel.cls || ADM.classes()[0] || ''; };
  ADM.remember = function (cls, section) { if (cls !== undefined) S.sel.cls = cls; if (section !== undefined) S.sel.section = section; LMS.store.setJson('adm_sel', S.sel); };
  ADM.loadSubjects = function (force) {
    if (S.subjects && !force) return Promise.resolve(S.subjects);
    return LMS.call('subjects.list', {}).then(function (l) { S.subjects = l; return l; });
  };
  ADM.subjectNames = function (cls) {
    var seen = {}, out = [], sc = ADM.sc();
    if (ADM.isTeacher() && !sc.teachAll) {       // a teacher may only use the subjects given to them
      sc.teaches.forEach(function (t) { if ((!cls || t.cls === cls) && !seen[t.subject]) { seen[t.subject] = 1; out.push(t.subject); } });
      return out;
    }
    (S.subjects || []).forEach(function (s) { if ((!cls || s.cls === cls) && !seen[s.name]) { seen[s.name] = 1; out.push(s.name); } });
    return out;
  };
  ADM.csvCell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  ADM.toCSV = function (rows) { return rows.map(function (r) { return r.map(ADM.csvCell).join(','); }).join('\n'); };
  ADM.head = function (title, action, back) {
    return h('div', { class: 'pagehead' }, back ? h('a', { class: 'icon-btn', href: back, 'aria-label': 'Back' }, LMS.icon('back', 24)) : null, h('h1', null, title), action || null);
  };
  ADM.addBtn = function (label, fn, cap) { if (cap && !ADM.can(cap)) return null; return h('button', { class: 'btn primary sm', onclick: fn }, LMS.icon('plus', 16), label); };
  ADM.formSheet = function (o) {
    var f = LMS.form(o.fields, o.values), m;
    var btn = h('button', { class: 'btn primary' }, o.saveLabel || 'Save');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return;
      LMS.busy(btn, Promise.resolve(o.onSave(v, m))).then(function (r) { m.close(); if (o.done) o.done(r); }, LMS.fail);
    });
    m = LMS.sheet({ title: o.title, body: o.intro ? h('div', null, o.intro, f.el) : f.el, footer: [btn], wide: o.wide });
    return { m: m, f: f };
  };
  ADM.actionSheet = function (title, info, actions) {
    var m, body = h('div', null, info);
    actions.forEach(function (a) {
      if (!a || a.hide || (a.needs && !ADM.can(a.needs))) return;
      body.appendChild(h('button', { class: 'btn block mt-s ' + (a.cls || ''), onclick: function () { m.close(); setTimeout(a.fn, 220); } }, a.icon ? LMS.icon(a.icon, 18) : null, a.label));
    });
    m = LMS.sheet({ title: title, body: body });
    return m;
  };
  ADM.reload = function () { if (ADM.refresh) ADM.refresh(); };
  ADM.credentials = function (title, list, skipped) {
    var text = list.map(function (c) { return c.name + (c.cls ? ' (' + c.cls + (c.section || '') + ')' : '') + ' - username: ' + c.username + '  password: ' + c.password; }).join('\n');
    var csv = ADM.toCSV([['Name', 'Class', 'Section', 'Roll', 'Username', 'Password']].concat(list.map(function (c) { return [c.name, c.cls || '', c.section || '', c.roll || '', c.username, c.password]; })));
    var tbl = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl cred-table' }, h('tr', null, h('th', null, 'Name'), h('th', null, 'Username'), h('th', null, 'Password')),
      list.map(function (c) { return h('tr', null, h('td', { style: 'font-family:var(--sans)' }, c.name), h('td', null, c.username), h('td', null, c.password)); })));
    var body = h('div', null, h('div', { class: 'notice' }, 'Passwords are shown only once. Copy or share them now - students must change them at first login.'), tbl,
      skipped && skipped.length ? h('div', { class: 'notice bad mt' }, 'Skipped ' + skipped.length + ': ' + skipped.map(function (s) { return 'row ' + s.row + (s.name ? ' (' + s.name + ')' : '') + ' - ' + s.reason; }).join('; ')) : null);
    LMS.sheet({ title: title, body: body, wide: true, modal: true, footer: [
      h('button', { class: 'btn', onclick: function () { LMS.copy(text); } }, 'Copy'),
      h('button', { class: 'btn', onclick: function () { LMS.saveFile('student-logins.csv', csv, 'text/csv'); } }, 'Save CSV'),
      h('button', { class: 'btn primary', onclick: function () { LMS.share(text, title); } }, 'Share')] });
  };

  /* ---------- boot ---------- */
  LMS.onAuthLost = function (e) { S.user = null; showLogin(e && e.message ? e.message : ''); };
  window.__back = function () {
    if (LMS.closeTopModal()) return true;
    var r = (location.hash.replace(/^#\/?/, '') || 'home');
    if (ADM.MORE.indexOf(r) >= 0) { location.hash = '#/more'; return true; }
    if (r !== 'home' && S.user) { location.hash = '#/home'; return true; }
    return false;
  };

  function boot() {
    if (!LMS.apiUrl()) return showServerSetup(false);
    if (!LMS.token()) return showLogin();
    LMS.call('me').then(function (d) {
      if (d.user.role === 'student') { LMS.store.del('lms_token'); return showLogin('This app is for teachers and admins. Students: please use the student website.'); }
      S.user = d.user; S.config = d.config; enter();
    }).catch(function (e) {
      if (e.code === 'auth') return;
      LMS.clear(root);
      root.appendChild(h('div', { class: 'login' }, LMS.errorBox(e, boot), LMS.isNative ? h('button', { class: 'btn block mt', onclick: function () { showServerSetup(true); } }, 'Change server address') : null));
    });
  }
  function enter() { if (S.user.mustChange) return forceChange(); ADM.loadSubjects().then(function () {}, function () {}); buildShell(); route(); }

  function brand(title, sub, icon) {
    return h('div', { class: 'brand' }, h('div', { class: 'logo' }, LMS.icon(icon || 'book', 34)), h('h1', null, title), sub ? h('div', { class: 'sub' }, sub) : null);
  }
  function showServerSetup(cancelable) {
    LMS.clear(root);
    if (!LMS.isNative) {
      root.appendChild(h('div', { class: 'login' }, brand('Connect the server', 'Not configured'), h('div', { class: 'card' }, h('p', null, 'Set API_URL in js/config.js to your Google Apps Script Web App URL.'))));
      return;
    }
    var inp = h('input', { class: 'input', type: 'url', placeholder: 'https://script.google.com/macros/s/.../exec', value: LMS.store.get('apiUrl') || '', autocapitalize: 'none', autocomplete: 'off' });
    var err = h('div', { class: 'err' });
    var btn = h('button', { class: 'btn primary block' }, 'Test and save');
    btn.addEventListener('click', function () {
      var v = inp.value.trim(); err.textContent = '';
      if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/i.test(v)) { err.textContent = 'This does not look like a Google Apps Script Web App URL (it should start with https://script.google.com/macros/s/ and end with /exec).'; return; }
      var old = LMS.store.get('apiUrl'); LMS.store.set('apiUrl', v);
      LMS.busy(btn, LMS.call('config')).then(function (c) { S.config = c; LMS.toast('Connected to ' + c.schoolName, 'ok'); boot(); },
        function (e) { LMS.store.set('apiUrl', old || ''); err.textContent = 'Could not connect: ' + e.message + ' (check the URL and that the deployment access is "Anyone").'; });
    });
    root.appendChild(h('div', { class: 'login' }, brand('Connect to your school', 'Paste the Web App URL from Google Apps Script', 'link'),
      h('div', { class: 'card' }, h('div', { class: 'field' }, h('label', null, 'Web App URL'), inp), err, btn, cancelable ? h('button', { class: 'btn ghost block mt-s', onclick: boot }, 'Cancel') : null)));
  }
  function showLogin(msg) {
    LMS.clear(root);
    var cfg = S.config || LMS.store.json('adm_config') || {};
    var err = h('div', { class: 'err' }, msg || '');
    var u = h('input', { class: 'input', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'Username', value: LMS.store.get('adm_lastuser') || '' });
    var p = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', placeholder: 'Password' });
    var tog = h('button', { type: 'button', onclick: function () { var s = p.type === 'password'; p.type = s ? 'text' : 'password'; tog.textContent = s ? 'Hide' : 'Show'; } }, 'Show');
    var btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); err.textContent = '';
      if (!u.value.trim() || !p.value) { err.textContent = 'Enter username and password'; return; }
      LMS.busy(btn, LMS.call('login', { username: u.value.trim(), password: p.value })).then(function (d) {
        if (d.user.role === 'student') { err.textContent = 'Students: please use the student website, not this app.'; return; }
        LMS.store.set('lms_token', d.token); LMS.store.set('adm_lastuser', u.value.trim().toLowerCase());
        S.user = d.user; S.config = d.config; LMS.store.setJson('adm_config', d.config); enter();
      }, function (er) { err.textContent = er.message; });
    } }, h('div', { class: 'field' }, h('label', null, 'Username'), u), h('div', { class: 'field' }, h('label', null, 'Password'), h('div', { class: 'pw-wrap' }, p, tog)), err, btn);
    root.appendChild(h('div', { class: 'login' }, brand('LMS Admin', cfg.schoolName || LMS.cfg.SCHOOL_NAME || 'Teachers and administrators'), h('div', { class: 'card' }, form),
      LMS.isNative ? h('div', { class: 'center mt' }, h('button', { class: 'link-btn', onclick: function () { showServerSetup(true); } }, 'Change server address')) : null));
  }
  function forceChange() {
    LMS.clear(root);
    var f = LMS.form([{ k: 'old', label: 'Current password', type: 'password', req: true }, { k: 'n1', label: 'New password (at least 8 characters)', type: 'password', req: true }, { k: 'n2', label: 'New password again', type: 'password', req: true }]);
    var btn = h('button', { class: 'btn primary block' }, 'Save and continue');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return; if (v.n1 !== v.n2) return LMS.toast('The new passwords do not match', 'bad');
      LMS.busy(btn, LMS.call('changePassword', { oldPassword: v.old, newPassword: v.n1 })).then(function (r) { LMS.store.set('lms_token', r.token); S.user = r.user; LMS.toast('Password updated', 'ok'); enter(); }, LMS.fail);
    });
    root.appendChild(h('div', { class: 'login' }, brand('Set your own password', 'Hello ' + S.user.name + '. Please replace the temporary password.', 'key'), h('div', { class: 'card' }, f.el, btn),
      h('div', { class: 'center mt' }, h('button', { class: 'link-btn', onclick: logout }, 'Sign out'))));
  }
  function logout() { LMS.store.del('lms_token'); S.user = null; S.subjects = null; location.hash = ''; showLogin(); }
  ADM.logout = logout;

  /* ---------- shell & router ---------- */
  var mainEl, tabbar, titleEl;
  var TABS = [['home', 'Home', 'home'], ['people', 'People', 'users'], ['content', 'Content', 'book'], ['records', 'Records', 'clipboard'], ['more', 'More', 'more']];
  function buildShell() {
    LMS.clear(root);
    titleEl = h('div', { class: 'title' });
    mainEl = h('main', { class: 'page wide', id: 'main' });
    tabbar = h('nav', { class: 'tabbar' }, TABS.map(function (t) { return h('a', { class: 'tab', href: '#/' + t[0], 'data-r': t[0] }, LMS.icon(t[2], 23), t[1]); }));
    root.appendChild(h('header', { class: 'appbar' }, titleEl)); root.appendChild(mainEl); root.appendChild(tabbar);
  }
  window.addEventListener('hashchange', function () { if (S.user && !S.user.mustChange && mainEl) route(); });
  function route() {
    var name = location.hash.replace(/^#\/?/, '').split('?')[0] || 'home';
    if (!VIEWS[name]) name = 'home';
    var tabName = ADM.MORE.indexOf(name) >= 0 ? 'more' : name;
    [].forEach.call(tabbar.querySelectorAll('.tab'), function (a) { a.classList.toggle('on', a.getAttribute('data-r') === tabName); });
    LMS.clear(mainEl); window.scrollTo(0, 0);
    LMS.clear(titleEl); titleEl.appendChild(document.createTextNode((S.config && S.config.schoolName) || 'LMS Admin'));
    titleEl.appendChild(h('span', { class: 'sub' }, ADM.roleLabel(S.user.role) + ' - ' + S.user.name));
    ADM.refresh = route;
    VIEWS[name](mainEl);
  }
  ADM.route = route;

  /* ---------- HOME ---------- */
  VIEWS.home = function (box) {
    var first = S.user.name.split(' ')[0];
    box.appendChild(h('div', { class: 'hero' }, h('h1', null, 'Welcome, ' + first), h('p', null, new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))));
    var holder = h('div'); box.appendChild(holder); holder.appendChild(LMS.spinner());
    box.insertBefore(ADM.compChips(function () { ADM.route(); }), holder);
    LMS.call('stats', { comp: S.sel.comp || '' }).then(function (d) {
      LMS.clear(holder);
      var stats = h('div', { class: 'stats mt' },
        h('div', { class: 'stat' }, h('div', { class: 'n' }, d.students), h('div', { class: 'l' }, 'Students')),
        d.pendingGrading ? h('div', { class: 'stat hl', onclick: function () { go('content'); S.tab.content = 'assignments'; } }, h('div', { class: 'n' }, d.pendingGrading), h('div', { class: 'l' }, 'To grade')) : h('div', { class: 'stat' }, h('div', { class: 'n' }, 0), h('div', { class: 'l' }, 'To grade')),
        h('div', { class: 'stat' }, h('div', { class: 'n' }, d.openQuizzes), h('div', { class: 'l' }, 'Quizzes open')),
        d.teachers ? h('div', { class: 'stat' }, h('div', { class: 'n' }, d.teachers), h('div', { class: 'l' }, 'Teachers')) : h('div', { class: 'stat' }, h('div', { class: 'n' }, d.activeAssignments), h('div', { class: 'l' }, 'Active homework')));
      holder.appendChild(stats);
      if (ADM.isTeacher() && !ADM.classes().length) holder.appendChild(h('div', { class: 'notice warn mt' }, 'No classes or subjects have been given to you yet. Ask your HM or the Super Admin to set them up (People > your name > Edit).'));
      if (d.staff) holder.appendChild(h('div', { class: 'card mt' }, h('div', { class: 'muted small bold' }, 'Staff accounts'), h('div', { class: 'pill-row mt-s' }, ['admin', 'hm', 'teacher1', 'teacher2', 'developer', 'tester'].filter(function (r) { return d.staff[r]; }).map(function (r) { return LMS.badge(ADM.roleLabel(r) + ': ' + d.staff[r]); }))));
      if (d.openDoubts) holder.appendChild(h('a', { class: 'item mt', href: '#/doubts', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'ic warn' }, LMS.icon('quiz')), h('div', { class: 'body' }, h('div', { class: 't' }, d.openDoubts + ' student question' + (d.openDoubts === 1 ? '' : 's') + ' waiting'), h('div', { class: 's' }, 'Tap to reply')), h('div', { class: 'end' }, LMS.badge('Reply', 'warn'))));
      holder.appendChild(h('div', { class: 'card mt row between' }, h('div', null, h('div', { class: 'bold' }, 'Primary: ' + d.byComp.primary + '  -  Secondary: ' + d.byComp.secondary), h('div', { class: 'small muted' }, 'Active students')), ADM.can('analytics') ? h('a', { class: 'btn sm', href: '#/analytics' }, LMS.icon('chart', 16), 'Insights') : null));
      var cls = Object.keys(d.byClass).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10) || (a < b ? -1 : 1); });
      if (cls.length) holder.appendChild(h('div', { class: 'card mt' }, h('div', { class: 'muted small bold' }, 'Students by class'), h('div', { class: 'pill-row mt-s' }, cls.map(function (k) { return LMS.badge('Class ' + k + ': ' + d.byClass[k]); }))));
      var at = d.attendanceToday;
      holder.appendChild(h('div', { class: 'card mt row between' }, h('div', null, h('div', { class: 'bold' }, 'Today\'s attendance'), h('div', { class: 'small muted' }, at.marked ? at.present + ' present of ' + at.marked + ' marked' : 'Not marked yet')),
        h('button', { class: 'btn sm primary', onclick: function () { S.tab.records = 'attendance'; go('records'); } }, ADM.can('attendance') ? 'Mark' : 'View')));
      holder.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Quick actions')));
      var q = h('div', { class: 'quick' });
      [ADM.can('notice') ? ['New notice', 'bell', function () { ADM.openNotice && ADM.openNotice(); }] : null, ADM.can('content') ? ['New homework', 'task', function () { ADM.openAssignment && ADM.openAssignment(); }] : null,
        ADM.can('content') ? ['Add lesson', 'book', function () { ADM.openMaterial && ADM.openMaterial(); }] : null, ADM.can('content') ? ['New quiz', 'quiz', function () { ADM.openQuiz && ADM.openQuiz(); }] : null,
        ADM.can('marks') ? ['Enter marks', 'chart', function () { S.tab.records = 'marks'; go('records'); }] : null, ADM.can('users') ? ['Add students', 'users', function () { bulkStudents(); }] : ['Timetable', 'clock', function () { go('timetable'); }],
        ADM.can('raw') ? ['Raw data', 'gear', function () { go('raw'); }] : null, ADM.can('issue.add') ? ['Report a problem', 'clipboard', function () { ADM.openIssueForm(); }] : null].filter(Boolean).forEach(function (a) {
        q.appendChild(h('button', { onclick: a[2] }, h('span', { class: 'ic' }, LMS.icon(a[1], 20)), a[0]));
      });
      holder.appendChild(q);
      holder.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Recent submissions')));
      if (!d.recent.length) holder.appendChild(h('div', { class: 'card flat muted center' }, 'No submissions yet'));
      d.recent.forEach(function (r) {
        holder.appendChild(h('div', { class: 'item', onclick: function () { ADM.openSubmissions && ADM.openSubmissions(r.assignmentId); } }, h('div', { class: 'ic ' + (r.graded ? 'ok' : '') }, LMS.icon(r.graded ? 'check' : 'task')),
          h('div', { class: 'body' }, h('div', { class: 't' }, r.student + (r.cls ? ' (' + r.cls + ')' : '')), h('div', { class: 's' }, r.assignment)), h('div', { class: 'end small muted' }, LMS.ago(r.at))));
      });
    }, function (e) { LMS.clear(holder); holder.appendChild(LMS.errorBox(e, route)); });
  };
  function go(r) { location.hash = '#/' + r; }
  ADM.go = go;

  /* ---------- PEOPLE ---------- */
  function assignText(u) {
    if (u.role === 'hm') return ({ primary: 'Primary', secondary: 'Secondary', both: 'Primary + Secondary' }[u.scope] || '') + (u.desig ? ' - ' + u.desig : '');
    if (!ADM.isTeacher(u)) return '';
    var bits = [];
    if (u.homeroom === '*' || u.teaches === '*') return 'All classes and subjects';
    if (u.homeroom) bits.push('Class teacher: ' + u.homeroom.split(';').join(', '));
    if (u.teaches) bits.push(u.teaches.split(';').length + ' subject' + (u.teaches.split(';').length === 1 ? '' : 's'));
    return bits.join(' - ') || 'No classes assigned yet';
  }
  ADM.assignText = assignText;
  VIEWS.people = function (box) {
    var canStaff = ['admin', 'hm', 'developer', 'tester'].indexOf(S.user.role) >= 0;
    var mode = canStaff ? S.tab.people : 'students';
    var add = ADM.can('users') ? h('button', { class: 'btn primary sm', onclick: addMenu }, LMS.icon('plus', 16), 'Add') : null;
    box.appendChild(ADM.head('People', add));
    if (canStaff) {
      var seg = h('div', { class: 'seg' }); [['students', 'Students'], ['staff', S.user.role === 'hm' ? 'Teachers' : 'Staff']].forEach(function (s) { seg.appendChild(h('button', { class: mode === s[0] ? 'on' : '', onclick: function () { S.tab.people = s[0]; route(); } }, s[1])); });
      box.appendChild(seg);
    }
    var st = { cls: mode === 'students' ? S.sel.cls : '', section: mode === 'students' ? S.sel.section : '', q: '' };
    if (st.cls && ADM.classes().indexOf(st.cls) < 0) st.cls = '';
    var list = h('div'), PAGE = 100;
    if (mode === 'students') box.appendChild(ADM.compChips(function () { ADM.route(); }));
    function row(u) {
      var sub = u.role === 'student' ? ['Class ' + u.cls + u.section, u.roll ? 'Roll ' + u.roll : '', u.username].filter(Boolean).join(' - ') : [ADM.roleLabel(u.role), assignText(u)].filter(Boolean).join(' - ');
      return h('div', { class: 'item', onclick: function () { openPerson(u); } }, LMS.avatar(u.name), h('div', { class: 'body', style: 'margin-left:12px' }, h('div', { class: 't' }, u.name), h('div', { class: 's' }, sub)),
        h('div', { class: 'end' }, u.active ? (u.lastLogin ? null : LMS.badge('Not logged in', 'warn')) : LMS.badge('Disabled', 'bad')));
    }
    function load(offset, more) {
      offset = offset || 0;
      if (!more) LMS.clear(list).appendChild(LMS.spinner());
      var p = mode === 'students' ? { role: 'student', cls: st.cls, section: st.section, q: st.q, comp: S.sel.comp || '', limit: PAGE, offset: offset } : { role: 'staff', q: st.q };
      LMS.call('users.list', p).then(function (res) {
        var rows = Array.isArray(res) ? res : res.items, total = Array.isArray(res) ? res.length : res.total;
        if (more) { var mb = list.querySelector('.moreBtn'); if (mb) list.removeChild(mb); } else LMS.clear(list);
        if (!rows.length && !more) {
          if (mode === 'students' && ADM.isTeacher() && !ADM.classes().length) return list.appendChild(LMS.empty('No classes assigned yet', 'Ask your HM or the Super Admin to give you your class and subjects.', 'users'));
          return list.appendChild(LMS.empty('No one found', mode === 'students' ? 'Try another class' + (ADM.can('users') ? ' or add students.' : '.') : '', 'users'));
        }
        if (!more) list.appendChild(h('div', { class: 'muted small', style: 'margin:0 2px 8px' }, total + (mode === 'students' ? ' students' : ' people')));
        rows.forEach(function (u) { list.appendChild(row(u)); });
        if (offset + rows.length < total) list.appendChild(h('button', { class: 'btn block moreBtn mt-s', onclick: function () { load(offset + PAGE, true); } }, 'Show more (' + (total - offset - rows.length) + ' left)'));
      }, function (e) { LMS.clear(list).appendChild(LMS.errorBox(e, function () { load(); })); });
    }
    var filters = h('div', { class: 'filters' });
    if (mode === 'students') {
      var cs = h('select', { class: 'input', onchange: function () { st.cls = cs.value; ADM.remember(st.cls); load(); } }, ADM.opts(ADM.classesFor(), 'All classes').map(function (o) { return h('option', { value: o[0], selected: o[0] === st.cls }, o[0] ? 'Class ' + o[1] : o[1]); }));
      var ss = h('select', { class: 'input', onchange: function () { st.section = ss.value; ADM.remember(undefined, st.section); load(); } }, ADM.secOpts('All sections').map(function (o) { return h('option', { value: o[0], selected: o[0] === st.section }, o[0] ? 'Section ' + o[1] : o[1]); }));
      filters.appendChild(cs); filters.appendChild(ss);
    }
    box.appendChild(filters);
    box.appendChild(h('div', { class: 'search' }, LMS.icon('search', 20), h('input', { class: 'input', placeholder: 'Search name, roll or username', oninput: LMS.debounce(function (e) { st.q = e.target.value.trim(); load(); }, 300) })));
    box.appendChild(list); load();
  };

  function addMenu() {
    var cr = S.user.creatable || [];
    ADM.actionSheet('Add people', null, [
      { label: 'Add one student', icon: 'user', fn: function () { editUser(null, 'student'); } },
      { label: 'Add many students (paste list)', icon: 'users', fn: bulkStudents },
      cr.indexOf('teacher1') >= 0 ? { label: 'Add a teacher', icon: 'key', fn: function () { editUser(null, 'teacher'); } } : null,
      cr.indexOf('hm') >= 0 ? { label: 'Add HM / AHM', icon: 'key', fn: function () { editUser(null, 'hm'); } } : null,
      cr.indexOf('developer') >= 0 ? { label: 'Add Super Admin / Developer / Tester', icon: 'key', fn: function () { editUser(null, 'other'); } } : null]);
  }
  function teachesToText(t) { return (t && t !== '*' ? t.split(';') : []).map(function (x) { return x.replace(':', ' '); }).join('\n'); }
  function teachesFromText(txt) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      var m = /^([A-Za-z0-9]+)\s*[:\s]\s*(.+)$/.exec(l); if (!m) throw LMS.mkErr('"' + l + '" - write the class, then the subject, like: 10 Maths');
      return m[1] + ':' + m[2].trim();
    }).join(';');
  }
  function kindOf(u) { return u.role === 'student' ? 'student' : (u.role === 'teacher1' || u.role === 'teacher2') ? 'teacher' : u.role === 'hm' ? 'hm' : 'other'; }
  function editUser(u, kind) {
    kind = u ? kindOf(u) : kind;
    var student = kind === 'student', self = u && u.id === S.user.id;
    var fields = [{ k: 'name', label: 'Full name', req: true, max: 80, caps: 'words' }];
    if (!u && kind === 'other') fields.push({ k: 'role', label: 'Role', type: 'select', options: [['admin', 'Super Admin'], ['developer', 'Developer'], ['tester', 'Tester']], def: 'tester' });
    if (kind === 'teacher') {
      if (!u) fields.push({ k: 'role', label: 'Teacher grade', type: 'select', options: [['teacher1', 'Grade 1 - full tools'], ['teacher2', 'Grade 2 - limited tools']], def: 'teacher2', hint: 'Grade 1: manages own lessons, homework and quizzes. Grade 2: attendance, marks, grading and replies only. Changeable later.' });
      fields.push({ k: 'homeroom', label: 'Class teacher of', hint: 'Classes where this teacher takes attendance. Example: 10-A, 9  (leave blank if none)', max: 80 },
        { k: 'teachesText', label: 'Subjects taught', type: 'textarea', rows: 4, hint: 'One per line: class, then subject (like "10 Maths"). Press Enter for the next one.' });
      if (ADM.isAdmin()) fields.push({ k: 'allAccess', label: 'Unrestricted: all classes and subjects (not recommended)', type: 'checkbox' });
    }
    if (kind === 'hm') fields.push({ k: 'desig', label: 'Designation', type: 'select', options: [['HM', 'HM (Headmaster / Headmistress)'], ['AHM', 'AHM (Assistant HM)']], def: 'HM' },
      { k: 'scope', label: 'Compartment in charge', type: 'select', options: [['secondary', 'Secondary (6-10)'], ['primary', 'Primary (1-5)'], ['both', 'Both compartments']], def: 'secondary', req: true });
    if (student) fields.push({ k: 'cls', label: 'Class', type: 'select', options: ADM.clsOpts(''), req: true, def: ADM.defCls() }, { k: 'section', label: 'Section', type: 'select', options: ADM.secOpts(''), def: S.sel.section }, { k: 'roll', label: 'Roll number', max: 10 });
    if (student) fields.push({ k: 'guardian', label: 'Parent / guardian name (optional)', max: 80, caps: 'words' });
    fields.push({ k: 'phone', label: student ? 'Parent phone (optional)' : 'Phone (optional)', max: 20, type: 'text' });
    if (!u) fields.push({ k: 'username', label: student ? 'Username (leave blank to auto-create)' : 'Username', req: !student, hint: student ? 'Auto username = class + section + roll, e.g. 10a05' : 'Letters and digits, at least 3 characters', caps: 'none', max: 40 },
      { k: 'password', label: 'Password (leave blank to auto-create)', type: 'text', max: 40 });
    var vals = u ? JSON.parse(JSON.stringify(u)) : {};
    if (u && kind === 'teacher') { vals.homeroom = u.homeroom === '*' ? '' : (u.homeroom || '').split(';').join(', '); vals.teachesText = teachesToText(u.teaches); vals.allAccess = u.homeroom === '*' || u.teaches === '*'; }
    var titles = { student: 'student', teacher: 'teacher', hm: 'HM / AHM', other: 'staff account' };
    ADM.formSheet({ title: u ? 'Edit ' + u.name : 'Add ' + titles[kind], fields: fields, values: vals, saveLabel: u ? 'Save' : 'Create',
      onSave: function (v) {
        var user = u ? { id: u.id, name: v.name, phone: v.phone } : { role: student ? 'student' : v.role, name: v.name, phone: v.phone, username: v.username, password: v.password };
        if (student) { user.cls = v.cls; user.section = v.section; user.roll = v.roll; user.guardian = v.guardian; }
        if (kind === 'teacher' && !self) {
          user.homeroom = v.allAccess ? '*' : v.homeroom; user.teaches = v.allAccess ? '*' : teachesFromText(v.teachesText);
          if (!u) user.role = v.role;
        }
        if (kind === 'hm') { if (!u) user.role = 'hm'; user.desig = v.desig; if (ADM.isAdmin()) user.scope = v.scope; }
        return LMS.call('users.save', { user: user });
      },
      done: function (r) { if (r.password) ADM.credentials('Login created', [{ name: r.user.name, cls: r.user.cls, section: r.user.section, roll: r.user.roll, username: r.user.username, password: r.password }]); else LMS.toast('Saved', 'ok'); route(); } });
  }
  function changeRole(u) {
    var opts = S.user.role === 'hm' ? [['teacher1', 'Teacher (Grade 1)'], ['teacher2', 'Teacher (Grade 2)']] : ['admin', 'hm', 'teacher1', 'teacher2', 'developer', 'tester'].map(function (r) { return [r, ADM.roleLabel(r)]; });
    var fields = [{ k: 'role', label: 'New role', type: 'select', options: opts, def: u.role, hint: 'The change applies at once, on their next tap.' }];
    if (ADM.isAdmin()) fields.push({ k: 'scope', label: 'Compartment (only used for HM / AHM)', type: 'select', options: [['secondary', 'Secondary (6-10)'], ['primary', 'Primary (1-5)'], ['both', 'Both']], def: u.scope || 'secondary' });
    ADM.formSheet({ title: 'Change role of ' + u.name, fields: fields, values: { role: u.role, scope: u.scope || 'secondary' }, saveLabel: 'Change role',
      onSave: function (v) { var user = { id: u.id, role: v.role }; if (v.role === 'hm' && ADM.isAdmin()) user.scope = v.scope; return LMS.call('users.save', { user: user }); },
      done: function () { LMS.toast('Role changed', 'ok'); route(); } });
  }
  function bulkStudents() {
    var intro = h('div', { class: 'notice info' }, 'Paste one student per line:  Name, Class, Section, Roll, Parent phone, Parent name (last two optional).  You can copy rows straight from Excel / Google Sheets. Blank class or section uses the defaults below.');
    var f = ADM.formSheet({ title: 'Add many students', wide: true, saveLabel: 'Create logins', intro: intro,
      fields: [{ k: 'cls', label: 'Default class', type: 'select', options: ADM.clsOpts(''), def: ADM.defCls() }, { k: 'section', label: 'Default section', type: 'select', options: ADM.secOpts(''), def: S.sel.section },
        { k: 'text', label: 'Students', type: 'textarea', rows: 9, req: true, placeholder: 'Arun Kumar, 10, A, 1\nBala Murugan, 10, A, 2\nChitra Devi, 10, A, 3' }],
      onSave: function (v) {
        var rows = [];
        v.text.split(/\r?\n/).forEach(function (line, i) {
          if (!line.trim()) return;
          var c = line.indexOf('\t') >= 0 ? line.split('\t') : line.split(',');
          c = c.map(function (x) { return x.trim(); });
          if (i === 0 && /^name$/i.test(c[0])) return;
          rows.push({ name: c[0], cls: c[1] || v.cls, section: c[2] || v.section, roll: c[3] || '', phone: c[4] || '', guardian: c[5] || '' });
        });
        if (!rows.length) throw LMS.mkErr('Nothing to add');
        var all = { created: [], skipped: [] }, chain = Promise.resolve();
        for (var i = 0; i < rows.length; i += 25) (function (off) {      // batches keep each server call fast
          chain = chain.then(function () {
            return LMS.call('users.bulk', { rows: rows.slice(off, off + 25) }).then(function (r) {
              all.created = all.created.concat(r.created);
              r.skipped.forEach(function (s) { s.row += off; all.skipped.push(s); });
            });
          });
        })(i);
        return chain.then(function () { return all; });
      },
      done: function (r) { ADM.credentials(r.created.length + ' logins created', r.created, r.skipped); if (!r.created.length) LMS.toast('No students were created', 'bad'); route(); } });
  }
  ADM.bulkStudents = bulkStudents;

  function openPerson(u) {
    var self = u.id === S.user.id, student = u.role === 'student';
    var kv = function (k, v) { return v ? h('div', { class: 'kv' }, h('span', null, k), h('b', null, v)) : null; };
    var rows = [kv('Username', u.username), kv('Role', ADM.roleLabel(u.role)), u.role === 'hm' ? kv('In charge of', assignText(u)) : null,
      ADM.isTeacher(u) ? kv('Class teacher of', u.homeroom === '*' ? 'All classes' : (u.homeroom || '').split(';').join(', ') || 'None') : null,
      ADM.isTeacher(u) ? kv('Teaches', u.teaches === '*' ? 'All subjects' : (u.teaches || '').split(';').map(function (x) { return x.replace(':', ' '); }).join(', ') || 'Nothing yet') : null,
      kv('Parent / guardian', u.guardian), kv('Phone', u.phone), kv('Last login', u.lastLogin ? LMS.fmtDT(u.lastLogin) : 'Never'), kv('Status', u.active ? 'Active' : 'Disabled')];
    var info = h('div', null, h('div', { class: 'row mb' }, LMS.avatar(u.name), h('div', { class: 'grow', style: 'margin-left:12px' }, h('h3', null, u.name), h('div', { class: 'small muted' }, student ? 'Class ' + u.cls + u.section + (u.roll ? ' - Roll ' + u.roll : '') : ADM.roleLabel(u.role)))),
      h('div', { class: 'card flat' }, rows));
    var prof = h('div'); info.appendChild(prof);
    if (student) {
      prof.appendChild(LMS.spinner());
      LMS.call('users.profile', { id: u.id }).then(function (p) {
        LMS.clear(prof);
        prof.appendChild(h('div', { class: 'tcount mt' },
          h('div', { class: 'stat' }, h('div', { class: 'n' }, p.attendance.pct === null ? '-' : Math.round(p.attendance.pct) + '%'), h('div', { class: 'l' }, 'Attendance')),
          h('div', { class: 'stat' }, h('div', { class: 'n' }, p.assignments.submitted + '/' + p.assignments.total), h('div', { class: 'l' }, 'Homework')),
          h('div', { class: 'stat' }, h('div', { class: 'n' }, p.marksPct === null ? '-' : Math.round(p.marksPct) + '%'), h('div', { class: 'l' }, 'Marks'))));
        if (p.quizzes.length) prof.appendChild(h('div', { class: 'card flat' }, h('div', { class: 'muted small bold' }, 'Quizzes taken'), p.quizzes.map(function (q) { return h('div', { class: 'kv' }, h('span', null, q.title), h('b', null, q.score + ' / ' + q.total)); })));
      }, function () { LMS.clear(prof); });
    }
    var mgr = ADM.canManage(u), canReset = (mgr || (S.user.role === 'teacher1' && student && ADM.homeMatch(u)) || ADM.isAdmin());
    var roleChange = ADM.can('users') && !student && !self && (ADM.isAdmin() || (S.user.role === 'hm' && ADM.isTeacher(u)) ) && mgr;
    var acts = [
      student && ADM.can('reports') ? { label: 'Progress report', icon: 'file', cls: 'primary', fn: function () { ADM.openReport(u.id); } } : null,
      mgr ? { label: 'Edit details' + (ADM.isTeacher(u) ? ' and classes' : ''), icon: 'edit', fn: function () { editUser(u); } } : null,
      roleChange ? { label: 'Change role / grade', icon: 'key', fn: function () { changeRole(u); } } : null,
      canReset && ADM.can('pwreset') ? { label: 'Reset password', icon: 'key', fn: function () { LMS.confirm('Create a new password for ' + u.name + '? The old one will stop working.', 'Reset').then(function (ok) { if (ok) LMS.call('users.reset', { id: u.id }).then(function (r) { ADM.credentials('New password', [{ name: u.name, username: r.username, password: r.password }]); }, LMS.fail); }); } } : null,
      mgr && !self ? { label: u.active ? 'Disable account' : 'Enable account', icon: u.active ? 'x' : 'check', fn: function () { LMS.call('users.save', { user: { id: u.id, active: !u.active } }).then(function () { LMS.toast(u.active ? 'Account disabled' : 'Account enabled', 'ok'); route(); }, LMS.fail); } } : null,
      mgr && !self ? { label: 'Delete permanently', icon: 'trash', cls: 'danger', fn: function () { LMS.confirm('Delete ' + u.name + ' for good? Consider disabling instead - disabled accounts keep their history.', 'Delete', true).then(function (ok) { if (ok) LMS.call('users.delete', { id: u.id }).then(function () { LMS.toast('Deleted', 'ok'); route(); }, LMS.fail); }); } } : null];
    var m = LMS.sheet({ title: 'Profile', body: h('div', null, info), wide: true });
    acts.forEach(function (a) { if (a) m.body.appendChild(h('button', { class: 'btn block mt-s ' + (a.cls || ''), onclick: function () { m.close(); setTimeout(a.fn, 220); } }, LMS.icon(a.icon, 18), a.label)); });
  }

  /* ---------- MORE + settings pages ---------- */
  VIEWS.more = function (box) {
    box.appendChild(h('div', { class: 'card row' }, LMS.avatar(S.user.name), h('div', { class: 'grow', style: 'margin-left:12px' }, h('h3', null, S.user.name), h('div', { class: 'small muted' }, ADM.roleLabel(S.user.role) + (S.user.desig ? ' (' + S.user.desig + ')' : '') + ' - ' + S.user.username))));
    box.appendChild(h('div', { style: 'height:14px' }));
    var c = ADM.can;
    var items = [c('analytics') ? ['analytics', 'Insights and exports', 'chart', 'Charts, students needing attention' + (c('export') ? ', CSV downloads' : '')] : null,
      ['bank', 'Question bank', 'quiz', c('qbank') ? 'Reusable questions for quizzes' : 'Look at the questions saved for your classes'],
      (c('monitor') || c('log') || c('reports')) ? ['audit', 'Exam history', 'clock', 'Who made, changed, started, submitted or marked exams'] : null,
      ['doubts', 'Student questions', 'clipboard', c('doubts') ? 'Doubts students asked - reply here' : 'Doubts students asked'],
      ['timetable', 'Timetable', 'clock', 'Weekly periods for each class'],
      c('subjects') ? ['subjects', 'Subjects', 'book', 'Subjects offered in each class'] : null,
      c('settings') ? ['settings', 'School settings', 'gear', 'Name, classes, sections, login message'] : null,
      c('log') ? ['log', 'Activity log', 'clipboard', 'Who changed what'] : null,
      c('raw') ? ['raw', 'Raw data', 'gear', 'View and correct any table (every change is logged)'] : null,
      c('raw') ? ['health', 'System health', 'chart', 'Tables, cache, version; refresh the cache'] : null,
      c('issue.view') ? ['issues', 'Bug reports', 'clipboard', c('issue.manage') ? 'Reported problems - update their status' : 'Report problems and follow them'] : null,
      ['roles', 'Roles and privileges', 'users', 'What each role can and cannot do'],
      ['account', 'My account', 'user', 'Password, server, sign out']];
    items.forEach(function (r) {
      if (!r) return;
      box.appendChild(h('a', { class: 'item', href: '#/' + r[0], style: 'text-decoration:none;color:inherit' }, h('div', { class: 'ic' }, LMS.icon(r[2])), h('div', { class: 'body' }, h('div', { class: 't' }, r[1]), h('div', { class: 's' }, r[3]))));
    });
    if (c('content') || c('qbank')) box.appendChild(h('button', { class: 'item', style: 'width:100%;text-align:left;border:0;background:var(--card, #fff)', onclick: function () { ADM.aiGenerator({}); } }, h('div', { class: 'ic' }, LMS.icon('gear')), h('div', { class: 'body' }, h('div', { class: 't' }, 'AI question generator'), h('div', { class: 's' }, 'Build a prompt, paste the AI reply, check, save'))));
    if (c('issue.add')) box.appendChild(h('button', { class: 'item', style: 'width:100%;text-align:left;border:0;background:var(--card, #fff)', onclick: function () { ADM.openIssueForm(); } }, h('div', { class: 'ic warn' }, LMS.icon('clipboard')), h('div', { class: 'body' }, h('div', { class: 't' }, 'Report a problem'), h('div', { class: 's' }, 'Something wrong or confusing? Tell the developer'))));
  };

  VIEWS.settings = function (box) {
    box.appendChild(ADM.head('School settings', null, '#/more'));
    var holder = h('div', null, LMS.spinner()); box.appendChild(holder);
    LMS.call('settings.get').then(function (s) {
      LMS.clear(holder);
      var f = LMS.form([{ k: 'schoolName', label: 'School name', req: true }, { k: 'academicYear', label: 'Academic year' },
        { k: 'classes', label: 'All classes', hint: 'Comma separated, e.g. 1,2,3,4,5,6,7,8,9,10', req: true }, { k: 'primaryClasses', label: 'Primary compartment classes', hint: 'Classes that get the Primary (junior) look in the student website, e.g. 1,2,3,4,5' }, { k: 'sections', label: 'Sections', hint: 'Comma separated, e.g. A,B,C,D' },
        { k: 'loginHelp', label: 'Message on the login page', type: 'textarea', rows: 2, hint: 'Shown to students under the sign-in box' }], s);
      var btn = h('button', { class: 'btn primary block' }, 'Save settings');
      btn.addEventListener('click', function () {
        var v = f.get(true); if (!v) return;
        LMS.busy(btn, LMS.call('settings.save', { settings: v })).then(function () { return LMS.call('config'); }).then(function (c) { S.config = c; LMS.toast('Settings saved', 'ok'); }, LMS.fail);
      });
      holder.appendChild(h('div', { class: 'card' }, f.el, btn));
      holder.appendChild(h('div', { class: 'notice info mt' }, 'Tip: the student website address and the Google Sheet are not changed here. Your data lives in the "VVM LMS Data" Google Sheet in the Drive of the account that deployed the script.'));
    }, function (e) { LMS.clear(holder).appendChild(LMS.errorBox(e, route)); });
  };

  VIEWS.log = function (box) {
    box.appendChild(ADM.head('Activity log', null, '#/more'));
    var holder = h('div', null, LMS.spinner()); box.appendChild(holder);
    LMS.call('log.list').then(function (rows) {
      LMS.clear(holder);
      if (!rows.length) return holder.appendChild(LMS.empty('Nothing yet', '', 'clipboard'));
      rows.forEach(function (r) { holder.appendChild(h('div', { class: 'item', style: 'cursor:default' }, h('div', { class: 'body' }, h('div', { class: 't' }, r.action + (r.detail ? ' - ' + r.detail : '')), h('div', { class: 's' }, r.user + ' - ' + LMS.fmtDT(r.ts))))); });
    }, function (e) { LMS.clear(holder).appendChild(LMS.errorBox(e, route)); });
  };

  VIEWS.account = function (box) {
    box.appendChild(ADM.head('My account', null, '#/more'));
    box.appendChild(h('div', { class: 'card' }, h('div', { class: 'kv' }, h('span', null, 'Name'), h('b', null, S.user.name)), h('div', { class: 'kv' }, h('span', null, 'Username'), h('b', null, S.user.username)), h('div', { class: 'kv' }, h('span', null, 'Role'), h('b', null, ADM.roleLabel(S.user.role))), S.user.role === 'hm' ? h('div', { class: 'kv' }, h('span', null, 'In charge of'), h('b', null, assignText(S.user))) : null, ADM.isTeacher() ? h('div', { class: 'kv' }, h('span', null, 'Your classes'), h('b', null, assignText(S.user))) : null));
    var f = LMS.form([{ k: 'old', label: 'Current password', type: 'password', req: true }, { k: 'n1', label: 'New password (min 8 characters)', type: 'password', req: true }, { k: 'n2', label: 'New password again', type: 'password', req: true }]);
    var btn = h('button', { class: 'btn primary block' }, 'Change password');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return; if (v.n1 !== v.n2) return LMS.toast('The new passwords do not match', 'bad');
      LMS.busy(btn, LMS.call('changePassword', { oldPassword: v.old, newPassword: v.n1 })).then(function (r) { LMS.store.set('lms_token', r.token); ['old', 'n1', 'n2'].forEach(function (k) { f.set(k, ''); }); LMS.toast('Password changed', 'ok'); }, LMS.fail);
    });
    box.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Change password'))); box.appendChild(h('div', { class: 'card' }, f.el, btn));
    if (LMS.isNative) box.appendChild(h('button', { class: 'btn block mt', onclick: function () { showServerSetup(true); } }, LMS.icon('link', 18), 'Change server address'));
    box.appendChild(h('button', { class: 'btn block mt', onclick: function () { LMS.confirm('Sign out of the admin app?', 'Sign out').then(function (ok) { if (ok) logout(); }); } }, LMS.icon('logout', 18), 'Sign out'));
    box.appendChild(h('p', { class: 'muted small center mt' }, 'LMS Admin v4.0.0'));
  };

  ADM.boot = boot;
  window.addEventListener('load', function () { setTimeout(boot, 0); });
})();
