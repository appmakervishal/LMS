/* VVM LMS - student portal */
(function () {
  'use strict';
  var h = LMS.h, root = document.getElementById('app');
  var S = { user: null, config: null, badge: { tasks: 0, quiz: 0 } };
  var routeToken = 0, mainEl = null, tabbar = null, titleEl = null, deferredInstall = null;
  var ROUTES = ['home', 'learn', 'tasks', 'quiz', 'more', 'announcements', 'attendance', 'marks', 'timetable', 'account', 'doubts', 'report'];
  var SIDE_ONLY = [['doubts', 'Ask a teacher', 'quiz'], ['announcements', 'Notice board', 'bell'], ['report', 'My report', 'file'], ['attendance', 'Attendance', 'cal'], ['marks', 'Results', 'chart'], ['timetable', 'Timetable', 'clock'], ['account', 'Account', 'user']];
  var TABS = [['home', 'Home', 'home'], ['learn', 'Learn', 'book'], ['tasks', 'Tasks', 'task'], ['quiz', 'Quizzes', 'quiz'], ['more', 'More', 'more']];

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });
  window.addEventListener('offline', function () { setOffline(true); });
  window.addEventListener('online', function () { setOffline(false); });
  function setOffline(on) {
    var bar = document.getElementById('offbar');
    if (on && !bar) document.body.insertBefore(h('div', { id: 'offbar', class: 'offline-bar' }, 'You are offline - showing saved data'), document.body.firstChild);
    if (!on && bar) bar.parentNode.removeChild(bar);
  }

  /* ---------- cached loader ---------- */
  function loadInto(box, key, action, params, render) {
    var ck = 'c:' + S.user.id + ':' + key, cached = LMS.store.json(ck), shown = null, mine = routeToken;
    function draw(d) { LMS.clear(box); render(d, box); }
    if (cached) { draw(cached); shown = JSON.stringify(cached); } else { LMS.clear(box).appendChild(LMS.spinner()); }
    return LMS.call(action, params).then(function (d) {
      if (mine !== routeToken) return;
      var s = JSON.stringify(d);
      LMS.store.set(ck, s);
      if (s !== shown) draw(d);
    }).catch(function (e) {
      if (mine !== routeToken || e.code === 'auth') return;
      if (cached) LMS.toast('Offline - showing saved data');
      else { LMS.clear(box); box.appendChild(LMS.errorBox(e, function () { loadInto(box, key, action, params, render); })); }
    });
  }
  function clearCache() {
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('c:') === 0 || k.indexOf('qa:') === 0) localStorage.removeItem(k); }); } catch (e) {}
  }
  function setBadges() {
    TABS.forEach(function (t) {
      var el = document.getElementById('dot-' + t[0]); if (!el) return;
      var n = t[0] === 'tasks' ? S.badge.tasks : t[0] === 'quiz' ? S.badge.quiz : 0;
      el.textContent = n > 9 ? '9+' : n; el.style.display = n ? 'block' : 'none';
    });
  }

  /* ---------- boot ---------- */
  LMS.onAuthLost = function (e) { S.user = null; showLogin(e && e.message && e.code === 'auth' ? e.message : ''); };

  function boot() {
    if (!LMS.apiUrl()) {
      root.innerHTML = '';
      root.appendChild(h('div', { class: 'login' }, h('div', { class: 'card' }, h('h2', null, 'Almost ready'),
        h('p', { class: 'muted mt-s' }, 'The portal has not been connected to its server yet. The school admin needs to paste the Web App URL into js/config.js.'))));
      return;
    }
    if (!LMS.token()) return showLogin();
    var cu = LMS.store.json('lms_user');
    LMS.call('me').then(function (d) { S.user = d.user; S.config = d.config; LMS.store.setJson('lms_user', d.user); LMS.store.setJson('lms_config', d.config); enter(); })
      .catch(function (e) {
        if (e.code === 'net' && cu) { S.user = cu; S.config = LMS.store.json('lms_config') || {}; enter(); }
        else if (e.code !== 'auth') { root.innerHTML = ''; root.appendChild(h('div', { class: 'login' }, LMS.errorBox(e, boot))); }
      });
  }

  function enter() {
    if (S.user.mustChange) return forceChange();
    buildShell();
    route();
  }

  /* ---------- login ---------- */
  function showLogin(msg) {
    LMS.clear(root); document.title = 'Student Portal';
    var cfg = S.config || LMS.store.json('lms_config') || {};
    var school = cfg.schoolName || LMS.cfg.SCHOOL_NAME || 'Student Portal';
    var err = h('div', { class: 'err' }, msg || '');
    var u = h('input', { class: 'input', id: 'lu', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'e.g. 10a05', value: LMS.store.get('lms_lastuser') || '' });
    var p = h('input', { class: 'input', id: 'lp', type: 'password', autocomplete: 'current-password', placeholder: 'Your password' });
    var tog = h('button', { type: 'button', onclick: function () { var s = p.type === 'password'; p.type = s ? 'text' : 'password'; tog.textContent = s ? 'Hide' : 'Show'; } }, 'Show');
    var btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Sign in');
    var helpEl = h('div', { class: 'help muted' }, cfg.loginHelp || '');
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); err.textContent = '';
      if (!u.value.trim() || !p.value) { err.textContent = 'Enter your username and password'; return; }
      LMS.busy(btn, LMS.call('login', { username: u.value.trim(), password: p.value })).then(function (d) {
        LMS.store.set('lms_token', d.token); LMS.store.set('lms_lastuser', u.value.trim().toLowerCase());
        if (d.user.role !== 'student') { LMS.store.del('lms_token'); err.textContent = 'Teachers and admins please use the Admin app.'; return; }
        S.user = d.user; S.config = d.config; LMS.store.setJson('lms_user', d.user); LMS.store.setJson('lms_config', d.config); clearCache(); enter();
      }, function (er) { err.textContent = er.message; });
    } },
      h('div', { class: 'field' }, h('label', { for: 'lu' }, 'Username'), u),
      h('div', { class: 'field' }, h('label', { for: 'lp' }, 'Password'), h('div', { class: 'pw-wrap' }, p, tog)),
      err, btn);
    var schoolEl = h('div', { class: 'sub' }, school);
    root.appendChild(h('div', { class: 'login' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, LMS.icon('book', 36)), h('h1', null, 'Student Portal'), schoolEl),
      h('div', { class: 'card' }, form), helpEl));
    if (!S.config && !LMS.store.json('lms_config')) {
      LMS.call('config').then(function (c) { S.config = c; LMS.store.setJson('lms_config', c); schoolEl.textContent = c.schoolName; helpEl.textContent = c.loginHelp || ''; }, function () {});
    }
  }

  function forceChange() {
    LMS.clear(root);
    var f = LMS.form([
      { k: 'old', label: 'Current password', type: 'password', req: true },
      { k: 'n1', label: 'New password (at least 6 characters)', type: 'password', req: true },
      { k: 'n2', label: 'Type the new password again', type: 'password', req: true }]);
    var btn = h('button', { class: 'btn primary block' }, 'Save and continue');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return;
      if (v.n1 !== v.n2) return LMS.toast('The two new passwords do not match', 'bad');
      LMS.busy(btn, LMS.call('changePassword', { oldPassword: v.old, newPassword: v.n1 })).then(function (r) {
        LMS.store.set('lms_token', r.token); S.user = r.user; LMS.store.setJson('lms_user', r.user); LMS.toast('Password updated', 'ok'); enter();
      }, LMS.fail);
    });
    root.appendChild(h('div', { class: 'login' }, h('div', { class: 'brand' }, h('div', { class: 'logo' }, LMS.icon('key', 34)), h('h1', null, 'Create your own password'), h('div', { class: 'sub' }, 'Hello ' + S.user.name + '. Your first password was given by school. Please choose a new private one.')),
      h('div', { class: 'card' }, f.el, btn), h('div', { class: 'help' }, h('button', { class: 'link-btn', onclick: logout }, 'Sign out'))));
  }

  function logout() {
    LMS.store.del('lms_token'); LMS.store.del('lms_user'); clearCache(); S.user = null; document.body.classList.remove('junior'); location.hash = ''; showLogin();
  }

  /* ---------- shell & router ---------- */
  function buildShell() {
    LMS.clear(root);
    document.body.classList.toggle('junior', S.user.comp === 'primary');
    titleEl = h('div', { class: 'title' });
    var refresh = h('button', { class: 'icon-btn', 'aria-label': 'Refresh', onclick: function () { route(); } }, LMS.icon('clock', 22));
    refresh.innerHTML = ''; refresh.appendChild(refreshIcon());
    mainEl = h('main', { class: 'page', id: 'main' });
    var links = TABS.map(function (t) {
      return h('a', { class: 'tab' + (t[0] === 'more' ? ' more-tab' : ''), href: '#/' + t[0], 'data-r': t[0] }, LMS.icon(t[2], 23), h('span', { class: 'lbl' }, t[1]), h('span', { class: 'dot', id: 'dot-' + t[0], style: 'display:none' }));
    });
    SIDE_ONLY.forEach(function (t) {
      links.splice(links.length - 1, 0, h('a', { class: 'tab side-only', href: '#/' + t[0], 'data-r': t[0] }, LMS.icon(t[2], 23), h('span', { class: 'lbl' }, t[1])));
    });
    links.unshift(h('div', { class: 'side-brand' }, h('div', { class: 'sb-logo' }, LMS.icon('book', 22)), h('div', null, h('b', null, 'Student Portal'), h('div', { class: 'small' }, 'Class ' + S.user.cls + (S.user.section ? ' ' + S.user.section : '')))));
    tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Main' }, links);
    tabbar.appendChild(h('div', { class: 'side-user' }, LMS.avatar(S.user.name), h('div', { class: 'grow', style: 'margin-left:10px' }, h('div', { class: 'bold nm' }, S.user.name), h('button', { class: 'link-btn', style: 'padding:0', onclick: function () { LMS.confirm('Sign out of this device?', 'Sign out').then(function (ok) { if (ok) logout(); }); } }, 'Sign out'))));
    root.appendChild(h('header', { class: 'appbar' }, titleEl, refresh));
    root.appendChild(mainEl); root.appendChild(tabbar);
    setBadges();
  }
  function refreshIcon() {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', 22); s.setAttribute('height', 22);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7'); s.appendChild(p); return s;
  }
  window.addEventListener('hashchange', function () { if (S.user && !S.user.mustChange && mainEl) route(); });

  var VIEWS = {};
  /* ---------- Junior (Primary) helpers ---------- */
  function junior() { return !!(S.user && S.user.comp === 'primary'); }
  var EMOJI = [[/math|number|sum/i, '\u2795'], [/eng|read|phonic|rhyme|story/i, '\uD83D\uDCD6'], [/tam|hindi|telugu|malay|kannada|sanskrit|french|language/i, '\uD83D\uDDE3\uFE0F'], [/evs|environment|plant|nature/i, '\uD83C\uDF33'],
    [/sci|bio|chem|phys/i, '\uD83D\uDD2C'], [/social|history|geo|civic/i, '\uD83C\uDF0D'], [/comput|it\b|coding|ai\b/i, '\uD83D\uDCBB'], [/art|draw|paint|craft/i, '\uD83C\uDFA8'], [/music|song|dance/i, '\uD83C\uDFB5'],
    [/gk|general|moral|value/i, '\uD83D\uDCA1'], [/sport|pe\b|physical|game|yoga/i, '\u26BD']];
  function ico(subject, fallback, size) {
    if (junior() && subject) {
      for (var i = 0; i < EMOJI.length; i++) if (EMOJI[i][0].test(subject)) return h('span', { class: 'emo' }, EMOJI[i][1]);
    }
    return LMS.icon(fallback, size);
  }
  function speak(text) {
    try {
      if (!window.speechSynthesis) return LMS.toast('Reading aloud is not available on this device');
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text); u.lang = 'en-IN'; u.rate = 0.9; window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  function stars(pct) { var n = pct >= 90 ? 5 : pct >= 75 ? 4 : pct >= 55 ? 3 : pct >= 35 ? 2 : 1, out = ''; for (var i = 0; i < 5; i++) out += i < n ? '\u2B50' : '\u2606'; return out; }
  function route() {
    var name = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'home';
    if (ROUTES.indexOf(name) < 0) name = 'home';
    routeToken++;
    var tabName = ['announcements', 'attendance', 'marks', 'timetable', 'account', 'doubts', 'report'].indexOf(name) >= 0 ? 'more' : name;
    [].forEach.call(tabbar.querySelectorAll('.tab'), function (a) { var r = a.getAttribute('data-r'); a.classList.toggle('on', r === tabName); a.classList.toggle('on-side', r === name); });
    LMS.clear(mainEl); mainEl.className = 'page v-' + name; window.scrollTo(0, 0);
    var cfg = S.config || {};
    titleEl.textContent = '';
    titleEl.appendChild(document.createTextNode(cfg.schoolName || LMS.cfg.SCHOOL_NAME || 'Student Portal'));
    titleEl.appendChild(h('span', { class: 'sub' }, 'Class ' + S.user.cls + (S.user.section ? ' - ' + S.user.section : '')));
    document.title = (VIEW_TITLES[name] || 'Home') + ' - Student Portal';
    VIEWS[name](mainEl);
  }
  var VIEW_TITLES = { home: 'Home', learn: 'Learn', tasks: 'Tasks', quiz: 'Quizzes', more: 'More', announcements: 'Notice board', attendance: 'Attendance', marks: 'Results', doubts: 'Ask a teacher', report: 'My report', timetable: 'Timetable', account: 'Account' };
  function pageHead(title, back) {
    return h('div', { class: 'row mb' }, back ? h('a', { class: 'icon-btn back-btn', href: '#/more', 'aria-label': 'Back' }, LMS.icon('back', 24)) : null, h('h1', { style: 'font-size:24px' }, title));
  }

  /* ---------- HOME ---------- */
  VIEWS.home = function (box) {
    var first = S.user.name.split(' ')[0];
    var hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var holder = h('div');
    box.appendChild(h('div', { class: 'hero' }, h('h1', null, junior() ? 'Hello, ' + first + '! \uD83D\uDC4B' : greet + ', ' + first), h('p', null, (junior() ? 'Let\u2019s learn something new today \u2728  -  ' : '') + new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }))));
    box.appendChild(holder);
    loadInto(holder, 'dash', 's.dashboard', {}, function (d, el) {
      S.badge.tasks = d.pendingCount; S.badge.quiz = d.quizCount; setBadges();
      var pct = d.attendance.pct;
      el.appendChild(h('div', { class: 'mini-stats mt' },
        h('a', { class: 'stat', href: '#/tasks', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'n' }, d.pendingCount), h('div', { class: 'l' }, 'Tasks to do')),
        h('a', { class: 'stat', href: '#/quiz', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'n' }, d.quizCount), h('div', { class: 'l' }, 'Open quizzes')),
        h('a', { class: 'stat', href: '#/attendance', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'n' }, pct === null ? '-' : Math.round(pct) + '%'), h('div', { class: 'l' }, 'Attendance'))));
      var grid = h('div', { class: 'home-grid' }), colA = h('div', { class: 'col' }), colB = h('div', { class: 'col' });
      function blk(order, parent, title, link, nodes) {
        var b = h('div', { class: 'blk', style: 'order:' + order }, h('div', { class: 'section-title' }, h('h2', null, title), link ? h('a', { href: link[0] }, link[1]) : null));
        nodes.forEach(function (n) { b.appendChild(n); }); parent.appendChild(b);
      }
      if (d.timetable.length) {
        var tt = h('div', { class: 'card' });
        d.timetable.forEach(function (t) {
          tt.appendChild(h('div', { class: 'period' }, h('div', { class: 'no' }, t.period), h('div', { class: 'grow' }, h('div', { class: 'bold' }, t.subject), h('div', { class: 'small muted' }, t.teacher || '')), h('div', { class: 'small muted nowrap' }, (t.start || '') + (t.end ? ' - ' + t.end : ''))));
        });
        blk(1, colB, 'Today - ' + d.today, ['#/timetable', 'Full week'], [tt]);
      }
      if (d.quizzes.length) {
        blk(2, colA, 'Quizzes open now', ['#/quiz', 'See all'], d.quizzes.map(function (q) {
          return h('div', { class: 'item', onclick: function () { location.hash = '#/quiz'; } }, h('div', { class: 'ic' }, ico(q.subject, 'quiz')), h('div', { class: 'body' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, [q.subject, q.minutes ? q.minutes + ' min' : 'No time limit'].filter(Boolean).join(' - '))),
            q.openTill ? h('div', { class: 'end small muted' }, 'till ' + LMS.fmtDT(q.openTill)) : null);
        }));
      }
      if (d.pending.length) {
        blk(3, colA, 'To do', ['#/tasks', 'See all'], d.pending.map(function (a) {
          var due = LMS.dueText(a.due);
          return h('div', { class: 'item', onclick: function () { location.hash = '#/tasks'; } }, h('div', { class: 'ic ' + due.cls }, ico(a.subject, 'task')), h('div', { class: 'body' }, h('div', { class: 't' }, a.title), h('div', { class: 's' }, a.subject || '')), h('div', { class: 'end' }, LMS.badge(due.text, due.cls)));
        }));
      }
      var notes = d.announcements.length ? d.announcements.slice(0, 3).map(annCard) : [h('div', { class: 'card flat muted center' }, 'No announcements yet')];
      blk(4, colB, 'Notice board', ['#/announcements', 'See all'], notes);
      if (!colA.firstChild) colA.appendChild(h('div', { class: 'blk' }, h('div', { class: 'section-title' }, h('h2', null, 'To do')), h('div', { class: 'card flat muted center' }, 'Nothing pending - well done!')));
      grid.appendChild(colA); grid.appendChild(colB); el.appendChild(grid);
    });
  };
  function annCard(a) {
    return h('div', { class: 'card ann' + (a.pinned ? ' pin' : '') }, h('div', { class: 'row between' }, h('h3', null, a.title), a.pinned ? LMS.badge('Pinned', 'warn') : null),
      a.body ? h('div', { class: 'pre mt-s' }, LMS.linkify(a.body)) : null, h('div', { class: 'small muted mt-s' }, LMS.fmtDate(a.createdAt) + (a.cls === 'ALL' ? ' - All classes' : '')));
  }

  /* ---------- LEARN ---------- */
  VIEWS.learn = function (box) {
    box.appendChild(pageHead('Learn'));
    var holder = h('div'); box.appendChild(holder);
    var subject = '', q = '';
    loadInto(holder, 'materials', 's.materials', {}, function (list, el) {
      if (!list.length) { el.appendChild(LMS.empty('Nothing here yet', 'Your teachers will add notes, videos and links here.', 'book')); return; }
      var subs = []; list.forEach(function (m) { if (m.subject && subs.indexOf(m.subject) < 0) subs.push(m.subject); });
      var chips = h('div', { class: 'chips' }), out = h('div', { class: 'list-grid' });
      var search = h('div', { class: 'search' }, LMS.icon('search', 20), h('input', { class: 'input', placeholder: 'Search lessons', oninput: LMS.debounce(function (e) { q = e.target.value.trim().toLowerCase(); draw(); }, 150) }));
      function draw() {
        LMS.clear(chips);
        [''].concat(subs).forEach(function (s) { chips.appendChild(h('button', { class: 'chip' + (subject === s ? ' on' : ''), onclick: function () { subject = s; draw(); } }, s || 'All')); });
        LMS.clear(out);
        var shown = list.filter(function (m) { return (!subject || m.subject === subject) && (!q || (m.title + ' ' + m.subject + ' ' + m.body).toLowerCase().indexOf(q) >= 0); });
        if (!shown.length) out.appendChild(LMS.empty('No matches', '', 'search'));
        shown.forEach(function (m) {
          out.appendChild(h('div', { class: 'item', onclick: function () { openMaterial(m); } }, h('div', { class: 'ic' }, ico(m.subject, LMS.kindIcon(m.kind))),
            h('div', { class: 'body' }, h('div', { class: 't' }, m.title), h('div', { class: 's' }, [m.subject, LMS.fmtDate(m.createdAt)].filter(Boolean).join(' - ')))));
        });
      }
      el.appendChild(search); el.appendChild(chips); el.appendChild(out); draw();
    });
  };
  function openMaterial(m) {
    var body = h('div', null, h('div', { class: 'muted small' }, [m.subject, LMS.fmtDate(m.createdAt)].filter(Boolean).join(' - ')),
      m.body ? h('div', { class: 'material-body pre' }, LMS.linkify(m.body)) : null,
      m.url ? h('a', { class: 'btn primary block mt', href: m.url, target: '_blank', rel: 'noopener' }, LMS.icon(LMS.kindIcon(m.kind), 18), m.kind === 'video' ? 'Watch video' : m.kind === 'pdf' || m.kind === 'file' ? 'Open file' : 'Open link') : null);
    LMS.sheet({ title: m.title, body: body });
  }

  /* ---------- TASKS ---------- */
  VIEWS.tasks = function (box) {
    box.appendChild(pageHead('Tasks'));
    var holder = h('div'); box.appendChild(holder);
    var mode = null;
    loadInto(holder, 'assignments', 's.assignments', {}, function (list, el) {
      if (!list.length) { el.appendChild(LMS.empty('No homework right now', 'Enjoy the break!', 'task')); return; }
      var todo = list.filter(function (a) { return !a.sub; }).sort(function (a, b) { return LMS.cmp(a.due || '9', b.due || '9'); });
      var done = list.filter(function (a) { return a.sub; }).sort(function (a, b) { return LMS.cmp(b.sub.submittedAt, a.sub.submittedAt); });
      if (mode === null) mode = todo.length ? 'todo' : 'done';
      var seg = h('div', { class: 'seg' }), out = h('div', { class: 'list-grid' });
      function draw() {
        LMS.clear(seg);
        [['todo', 'To do (' + todo.length + ')'], ['done', 'Submitted (' + done.length + ')']].forEach(function (s) { seg.appendChild(h('button', { class: mode === s[0] ? 'on' : '', onclick: function () { mode = s[0]; draw(); } }, s[1])); });
        LMS.clear(out);
        var items = mode === 'todo' ? todo : done;
        if (!items.length) out.appendChild(LMS.empty(mode === 'todo' ? 'All caught up' : 'Nothing submitted yet', '', 'check'));
        items.forEach(function (a) {
          var due = LMS.dueText(a.due), st;
          if (!a.sub) st = LMS.badge(due.text, due.cls);
          else if (a.sub.marks !== null) st = LMS.badge(a.sub.marks + ' / ' + a.maxMarks, 'ok');
          else st = LMS.badge(a.sub.late ? 'Submitted late' : 'Submitted', a.sub.late ? 'warn' : 'info');
          out.appendChild(h('div', { class: 'item', onclick: function () { openTask(a); } },
            h('div', { class: 'ic ' + (a.sub ? (a.sub.marks !== null ? 'ok' : '') : due.cls) }, a.sub && a.sub.marks !== null ? LMS.icon('check') : ico(a.subject, 'task')),
            h('div', { class: 'body' }, h('div', { class: 't' }, a.title), h('div', { class: 's' }, [a.subject, a.due ? 'Due ' + LMS.fmtDT(a.due) : ''].filter(Boolean).join(' - '))), h('div', { class: 'end' }, st)));
        });
      }
      el.appendChild(seg); el.appendChild(out); draw();
    });
  };
  function openTask(a) {
    var sub = a.sub, graded = sub && sub.marks !== null, due = LMS.dueText(a.due);
    var f = LMS.form([
      { k: 'text', label: 'Your answer', type: 'textarea', rows: 5, max: 5000, placeholder: 'Type your answer here (optional if you attach a file)' },
      { k: 'url', label: 'Attach a photo / PDF, or paste a link', type: 'upload', placeholder: 'https://...', hint: 'Take a clear photo of your notebook page or upload a PDF.', maxMB: 8, onUpload: function (r, api) { api.set('fileName', r.name); } },
      { k: 'fileName', label: 'File name', def: '' }], sub || {});
    f.field('fileName').parentNode.style.display = 'none';
    var info = h('div', null,
      h('div', { class: 'row wrap sp' }, a.subject ? LMS.badge(a.subject) : null, LMS.badge('Max ' + a.maxMarks + ' marks', 'info'), a.due ? LMS.badge(sub ? 'Due ' + LMS.fmtDT(a.due) : due.text, sub ? '' : due.cls) : null),
      a.body ? h('div', { class: 'material-body pre' }, LMS.linkify(a.body)) : null,
      a.rubric && a.rubric.length ? h('div', { class: 'card flat mt-s' }, h('div', { class: 'muted small' }, graded ? 'Your marks by part' : 'How you will be marked'),
        a.rubric.map(function (r, i) { return h('div', { class: 'kv' }, h('span', null, r.c), h('b', null, (graded && sub.scores && sub.scores[i] !== null && sub.scores[i] !== undefined ? sub.scores[i] + ' / ' : '') + r.m + (graded ? '' : ' marks'))); })) : null,
      a.url ? h('a', { class: 'btn block', href: a.url, target: '_blank', rel: 'noopener' }, LMS.icon('file', 18), 'Open attachment') : null);
    var body = h('div', null, info, h('div', { class: 'hr' }));
    var m, foot = null;
    if (graded) {
      body.appendChild(h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Your marks'), h('div', { class: 'score-big', style: 'padding:6px 0 0' }, h('span', { class: 'n', style: 'font-size:40px' }, sub.marks), h('span', { class: 'of' }, ' / ' + a.maxMarks)), sub.feedback ? h('div', { class: 'explain mt-s' }, 'Teacher: ' + sub.feedback) : null));
      if (sub.text) body.appendChild(h('div', { class: 'material-body pre' }, h('div', { class: 'muted small' }, 'You wrote'), sub.text));
      if (sub.url) body.appendChild(h('a', { class: 'btn block', href: sub.url, target: '_blank', rel: 'noopener' }, 'Your file'));
    } else {
      if (sub) body.appendChild(h('div', { class: 'notice info' }, 'Submitted ' + LMS.fmtDT(sub.submittedAt) + (sub.late ? ' (late)' : '') + '. You can still change it until it is graded.'));
      body.appendChild(f.el);
      var btn = h('button', { class: 'btn primary' }, sub ? 'Update submission' : 'Submit');
      btn.addEventListener('click', function () {
        var v = f.get(); if (!v.text && !v.url) return LMS.toast('Write an answer or attach a file', 'bad');
        LMS.busy(btn, LMS.call('s.submit', { assignmentId: a.id, text: v.text, url: v.url, fileName: v.fileName })).then(function () { LMS.toast('Submitted', 'ok'); m.close(); clearCache(); route(); }, LMS.fail);
      });
      foot = [btn];
    }
    m = LMS.sheet({ title: a.title, body: body, footer: foot });
  }

  /* ---------- QUIZZES ---------- */
  VIEWS.quiz = function (box) {
    box.appendChild(pageHead('Quizzes'));
    var holder = h('div'); box.appendChild(holder);
    loadInto(holder, 'quizzes', 's.quizzes', {}, function (list, el) {
      if (!list.length) { el.appendChild(LMS.empty('No quizzes yet', 'New quizzes will show up here.', 'quiz')); return; }
      el.className = 'list-grid';
      var open = list.filter(function (q) { return q.status === 'open' || q.inProgress; }), rest = list.filter(function (q) { return open.indexOf(q) < 0; });
      if (open.length) el.appendChild(h('div', { class: 'section-title', style: 'margin-top:4px' }, h('h2', null, 'Open now')));
      open.forEach(function (q) { el.appendChild(quizItem(q)); });
      if (rest.length) el.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Other quizzes')));
      rest.forEach(function (q) { el.appendChild(quizItem(q)); });
    });
  };
  function quizItem(q) {
    var left = q.maxAttempts - q.used, st;
    if (q.inProgress) st = LMS.badge('In progress', 'warn');
    else if (q.status === 'upcoming') st = LMS.badge('Opens ' + LMS.fmtDT(q.openFrom), 'info');
    else if (q.status === 'closed' && !q.best) st = LMS.badge('Closed', 'bad');
    else if (q.best) st = LMS.badge(q.best.score + ' / ' + q.best.total, 'ok');
    else st = LMS.badge('Open', 'ok');
    return h('div', { class: 'item', onclick: function () { quizDetail(q); } }, h('div', { class: 'ic' }, ico(q.subject, 'quiz')),
      h('div', { class: 'body' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, [q.subject, q.questionCount + ' questions', q.minutes ? q.minutes + ' min' : 'No time limit'].filter(Boolean).join(' - '))), h('div', { class: 'end' }, st));
  }
  function quizDetail(q) {
    var left = q.maxAttempts - q.used, canStart = q.inProgress || (q.status === 'open' && left > 0), m;
    var body = h('div', null,
      h('div', { class: 'card flat' },
        h('div', { class: 'kv' }, h('span', null, 'Questions'), h('b', null, q.questionCount)),
        h('div', { class: 'kv' }, h('span', null, 'Time'), h('b', null, q.minutes ? q.minutes + ' minutes' : 'No limit')),
        h('div', { class: 'kv' }, h('span', null, 'Attempts used'), h('b', null, q.used + ' of ' + q.maxAttempts)),
        q.openTill ? h('div', { class: 'kv' }, h('span', null, 'Closes'), h('b', null, LMS.fmtDT(q.openTill))) : null,
        q.best ? h('div', { class: 'kv' }, h('span', null, 'Best score'), h('b', null, q.best.score + ' / ' + q.best.total)) : null),
      q.minutes && canStart ? h('p', { class: 'muted small mt-s' }, 'The timer starts when you press Start and keeps running even if you close the page.') : null,
      !canStart ? h('div', { class: 'notice mt-s' }, q.status === 'upcoming' ? 'This quiz has not opened yet.' : left <= 0 ? 'You have used all your attempts.' : 'This quiz is closed.') : null);
    var foot = [];
    if (q.best && q.showAnswers) foot.push(h('button', { class: 'btn', onclick: function () { m.close(); reviewQuiz(q.best.id); } }, 'Review answers'));
    if (canStart) foot.push(h('button', { class: 'btn primary', onclick: function () { m.close(); startQuiz(q); } }, q.inProgress ? 'Resume quiz' : 'Start quiz'));
    m = LMS.sheet({ title: q.title, body: body, footer: foot.length ? foot : null });
  }

  function startQuiz(q) {
    var screen = h('div', { class: 'quiz-screen' }, h('div', { class: 'boot', style: 'padding-top:30vh' }, LMS.spinner('Preparing your quiz...')));
    document.body.appendChild(screen); document.body.classList.add('noscroll');
    function exit() { if (screen.parentNode) screen.parentNode.removeChild(screen); document.body.classList.remove('noscroll'); window.onbeforeunload = null; clearCache(); route(); }
    LMS.call('s.quizStart', { quizId: q.id }).then(function (d) { runQuiz(screen, d, exit); }, function (e) { exit(); LMS.fail(e); });
  }

  function runQuiz(screen, d, exit) {
    var Q = d.questions, idx = 0, key = 'qa:' + d.attemptId;
    var ans = {}, k, saved = LMS.store.json(key) || {};
    for (k in d.saved) ans[k] = d.saved[k];
    for (k in saved) ans[k] = saved[k];
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now(), now0 = function () { return (window.performance && performance.now) ? performance.now() : Date.now(); };
    var remaining0 = d.endsAt ? d.endsAt - d.serverNow : 0, submitting = false, ticker = null;
    window.onbeforeunload = function () { return 'Quiz in progress'; };

    var timerEl = h('div', { class: 'timer' }), titleEl2 = h('div', { class: 't' }, d.title), bar = h('i');
    var main = h('div', { class: 'quiz-main' }), palette = h('div', { class: 'palette' });
    var prev = h('button', { class: 'btn', onclick: function () { go(idx - 1); } }, 'Previous');
    var next = h('button', { class: 'btn primary', onclick: function () { if (idx < Q.length - 1) go(idx + 1); else confirmSubmit(); } }, 'Next');
    LMS.clear(screen);
    screen.appendChild(h('div', { class: 'quiz-top' }, h('div', { class: 'row' }, titleEl2, d.endsAt ? timerEl : null), h('div', { class: 'progress' }, bar)));
    screen.appendChild(main);
    screen.appendChild(h('div', { class: 'quiz-bottom' }, palette, h('div', { class: 'btns' }, prev, next)));

    function persist() { LMS.store.setJson(key, ans); }
    function answered(i) { var a = ans[Q[i].id]; return a !== undefined && a !== null && a !== ''; }
    function count() { var n = 0; for (var i = 0; i < Q.length; i++) if (answered(i)) n++; return n; }
    function go(i) { if (i < 0 || i >= Q.length) return; idx = i; draw(); main.scrollTop = 0; }
    function draw() {
      var q = Q[idx];
      LMS.clear(main);
      main.appendChild(h('div', { class: 'q-no' }, 'Question ' + (idx + 1) + ' of ' + Q.length + (q.m > 1 ? '  -  ' + q.m + ' marks' : '')));
      main.appendChild(h('div', { class: 'q-text' }, q.q));
      if (q.img) main.appendChild(h('img', { class: 'q-img', src: q.img, alt: 'Picture for the question', loading: 'lazy', onerror: function (e) { e.target.style.display = 'none'; } }));
      if (window.speechSynthesis) main.appendChild(h('button', { class: 'speak', type: 'button', onclick: function () { speak(q.q + (q.t === 'short' ? '' : '. ' + q.o.map(function (t, i) { return 'Option ' + String.fromCharCode(65 + i) + '. ' + t; }).join('. '))); } }, '\uD83D\uDD0A Read aloud'));
      if (q.t === 'short') {
        main.appendChild(h('input', { class: 'input', placeholder: 'Type your answer', autocomplete: 'off', autocapitalize: 'none', value: ans[q.id] || '', oninput: function (e) { ans[q.id] = e.target.value; persist(); paintPalette(); } }));
      } else {
        q.o.forEach(function (text, oi) {
          main.appendChild(h('button', { class: 'opt' + (ans[q.id] === oi ? ' on' : ''), onclick: function () { ans[q.id] = oi; persist(); draw(); } }, h('span', { class: 'k' }, String.fromCharCode(65 + oi)), h('span', null, text)));
        });
        if (answered(idx)) main.appendChild(h('button', { class: 'link-btn', style: 'margin-top:4px', onclick: function () { delete ans[q.id]; persist(); draw(); } }, 'Clear my answer'));
      }
      bar.style.width = Math.round((idx + 1) * 100 / Q.length) + '%';
      prev.disabled = idx === 0; next.textContent = idx === Q.length - 1 ? 'Finish' : 'Next';
      paintPalette();
    }
    function paintPalette() {
      LMS.clear(palette);
      Q.forEach(function (x, i) { palette.appendChild(h('b', { class: (answered(i) ? 'done ' : '') + (i === idx ? 'cur' : ''), onclick: function () { go(i); } }, i + 1)); });
    }
    function confirmSubmit() {
      var un = Q.length - count();
      LMS.confirm(un ? 'You have ' + un + ' unanswered question' + (un > 1 ? 's' : '') + '. Submit anyway?' : 'Submit your answers now? You cannot change them afterwards.', 'Submit').then(function (ok) { if (ok) submit(false); });
    }
    function submit(auto) {
      if (submitting) return; submitting = true; clearInterval(ticker);
      var overlay = h('div', { class: 'overlay in', style: 'z-index:80' }, h('div', { class: 'card', style: 'padding:26px 30px;margin:auto 20px' }, LMS.spinner(auto ? 'Time is up - submitting...' : 'Submitting...')));
      document.body.appendChild(overlay);
      (function attempt(n) {
        LMS.call('s.quizSubmit', { attemptId: d.attemptId, answers: ans }).then(function (r) {
          document.body.removeChild(overlay); LMS.store.del(key); window.onbeforeunload = null; result(r);
        }, function (e) {
          if ((e.code === 'net' || e.code === 'busy') && n < 3) return setTimeout(function () { attempt(n + 1); }, 2000);
          document.body.removeChild(overlay); submitting = false;
          if (e.code === 'net') { LMS.toast('No internet. Your answers are saved on this phone - tap Finish to retry.', 'bad'); if (d.endsAt) ticker = setInterval(tick, 500); }
          else LMS.fail(e);
        });
      })(0);
    }
    function result(r) {
      LMS.clear(screen);
      var pct = r.total ? Math.round(r.score * 100 / r.total) : 0;
      var msg = pct >= 80 ? 'Excellent work!' : pct >= 50 ? 'Good effort - keep going!' : 'Keep practising, you will improve!';
      if (junior()) msg = stars(pct) + '  ' + (pct >= 80 ? 'Super job!' : pct >= 50 ? 'Well done! Try again to get even better.' : 'Nice try! Practise and try again.');
      var foot = [];
      if (r.canReview) foot.push(h('button', { class: 'btn', onclick: function () { exit(); reviewQuiz(r.attemptId); } }, 'Review answers'));
      foot.push(h('button', { class: 'btn primary', onclick: exit }, 'Done'));
      screen.appendChild(h('div', { class: 'quiz-main' }, h('div', { class: 'score-big' }, h('div', { class: 'muted bold' }, 'Your score'), h('div', null, h('span', { class: 'n' }, r.score), h('span', { class: 'of' }, ' / ' + r.total)),
        h('div', { class: 'bold', style: 'font-size:20px;margin-top:8px' }, pct + '%'), h('p', { class: 'muted mt-s' }, msg), r.late ? h('div', { class: 'notice mt' }, 'Submitted after the time limit. Your teacher can see this.') : null)));
      screen.appendChild(h('div', { class: 'quiz-bottom' }, h('div', { class: 'btns' }, foot)));
    }
    function tick() {
      var left = remaining0 - (now0() - t0);
      if (left <= 0) { timerEl.textContent = '0:00'; return submit(true); }
      var s = Math.ceil(left / 1000), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
      timerEl.textContent = (hh ? hh + ':' + (mm < 10 ? '0' : '') : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
      timerEl.classList.toggle('low', left < 60000);
    }
    if (d.endsAt) { tick(); ticker = setInterval(tick, 500); }
    draw();
  }

  function reviewQuiz(attemptId) {
    var body = h('div', null, LMS.spinner()), m = LMS.sheet({ title: 'Review', body: body, wide: true });
    LMS.call('s.quizReview', { attemptId: attemptId }).then(function (r) {
      LMS.clear(body);
      body.appendChild(h('div', { class: 'card flat center mb' }, h('div', { class: 'muted small' }, r.title), h('b', { style: 'font-size:22px' }, r.score + ' / ' + r.total)));
      r.questions.forEach(function (q, i) {
        var card = h('div', { class: 'card' }, h('div', { class: 'q-no' }, 'Question ' + (i + 1)), h('div', { class: 'q-text', style: 'font-size:17px' }, q.q));
        if (q.t === 'short') {
          card.appendChild(h('div', { class: 'opt ' + (String(q.a).split('|').map(function (x) { return x.trim().toLowerCase(); }).indexOf(String(q.yours || '').trim().toLowerCase()) >= 0 ? 'right' : 'wrong') }, h('span', null, 'Your answer: ' + (q.yours || '(blank)'))));
          card.appendChild(h('div', { class: 'small muted' }, 'Accepted: ' + String(q.a).split('|').join(' / ')));
        } else q.o.forEach(function (text, oi) {
          var cls = oi === q.a ? 'right' : (q.yours === oi ? 'wrong' : '');
          card.appendChild(h('div', { class: 'opt ' + cls }, h('span', { class: 'k' }, String.fromCharCode(65 + oi)), h('span', null, text + (q.yours === oi ? '   (your answer)' : ''))));
        });
        if (q.yours === null) card.appendChild(h('div', { class: 'small muted' }, 'Not answered'));
        if (q.e) card.appendChild(h('div', { class: 'explain' }, q.e));
        body.appendChild(card);
      });
    }, function (e) { m.close(); LMS.fail(e); });
  }

  /* ---------- MORE ---------- */
  /* ---------- ASK A TEACHER ---------- */
  VIEWS.doubts = function (box) {
    box.appendChild(pageHead('Ask a teacher', true));
    var holder = h('div'); box.appendChild(holder);
    function ask() {
      var m, f = LMS.form([
        { k: 'subject', label: 'Subject', type: 'select', options: [['', 'General']] },
        { k: 'title', label: junior() ? 'What do you want to ask?' : 'Your question', req: true, max: 120, placeholder: 'e.g. How do I add fractions?' },
        { k: 'body', label: 'More details (optional)', type: 'textarea', rows: 4, max: 1500 }]);
      LMS.call('subjects.list').then(function (list) {
        var sel = f.field('subject'); list.forEach(function (x) { sel.appendChild(h('option', { value: x.name }, x.name)); });
      }, function () {});
      var btn = h('button', { class: 'btn primary' }, 'Send to teacher');
      btn.addEventListener('click', function () {
        var v = f.get(true); if (!v) return;
        LMS.busy(btn, LMS.call('s.doubtAsk', v)).then(function () { LMS.toast('Sent! Your teacher will reply here.', 'ok'); m.close(); route(); }, LMS.fail);
      });
      m = LMS.sheet({ title: 'Ask your teacher', body: f.el, footer: [btn] });
    }
    box.insertBefore(h('button', { class: 'btn primary block mb', onclick: ask }, LMS.icon('plus', 18), 'Ask a question'), holder);
    LMS.call('s.doubts').then(function (list) {
      LMS.clear(holder);
      if (!list.length) { holder.appendChild(LMS.empty('No questions yet', 'Stuck on something? Tap "Ask a question" and your teacher will reply here.', 'quiz')); return; }
      var grid = h('div', { class: 'list-grid' }); holder.appendChild(grid);
      list.forEach(function (d) {
        grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', null, d.title), LMS.badge(d.status === 'answered' ? 'Answered' : 'Waiting', d.status === 'answered' ? 'ok' : 'warn')),
          h('div', { class: 'small muted' }, [d.subject, LMS.fmtDT(d.createdAt)].filter(Boolean).join(' - ')),
          d.body ? h('div', { class: 'pre mt-s' }, d.body) : null,
          d.answer ? h('div', { class: 'explain mt-s' }, h('b', null, 'Teacher: '), d.answer) : null));
      });
    }, function (e) { LMS.clear(holder); holder.appendChild(LMS.errorBox(e, function () { route(); })); });
  };

  /* ---------- MY REPORT ---------- */
  VIEWS.report = function (box) {
    box.appendChild(pageHead('My progress report', true));
    var holder = h('div'); box.appendChild(holder); holder.appendChild(LMS.spinner());
    LMS.call('s.report').then(function (r) {
      LMS.clear(holder);
      holder.appendChild(h('div', { class: 'row wrap sp noprint mb' }, h('button', { class: 'btn primary', onclick: function () { window.print(); } }, 'Print / Save as PDF')));
      holder.appendChild(LMS.reportNode(r));
    }, function (e) { LMS.clear(holder); holder.appendChild(LMS.errorBox(e, function () { route(); })); });
  };

  VIEWS.more = function (box) {
    box.appendChild(h('div', { class: 'card row' }, LMS.avatar(S.user.name), h('div', { class: 'grow', style: 'margin-left:12px' }, h('h3', null, S.user.name), h('div', { class: 'small muted' }, 'Class ' + S.user.cls + (S.user.section ? ' ' + S.user.section : '') + (S.user.roll ? ' - Roll ' + S.user.roll : '')))));
    box.appendChild(h('div', { style: 'height:14px' }));
    [['doubts', 'Ask a teacher', 'quiz', 'Stuck on something? Ask here'], ['report', 'My report', 'file', 'Progress report you can print'], ['announcements', 'Notice board', 'bell', 'Announcements from school'], ['attendance', 'Attendance', 'cal', 'Your attendance record'], ['marks', 'Results', 'chart', 'Marks from tests and exams'], ['timetable', 'Timetable', 'clock', 'Weekly class schedule'], ['account', 'Account', 'user', 'Change password, sign out']].forEach(function (r) {
      box.appendChild(h('a', { class: 'item', href: '#/' + r[0], style: 'text-decoration:none;color:inherit' }, h('div', { class: 'ic' }, LMS.icon(r[2])), h('div', { class: 'body' }, h('div', { class: 't' }, r[1]), h('div', { class: 's' }, r[3]))));
    });
  };

  VIEWS.announcements = function (box) {
    box.appendChild(pageHead('Notice board', true));
    var holder = h('div'); box.appendChild(holder);
    loadInto(holder, 'ann', 's.announcements', {}, function (list, el) {
      if (!list.length) return el.appendChild(LMS.empty('No announcements', '', 'bell'));
      el.className = 'list-grid'; list.forEach(function (a) { el.appendChild(annCard(a)); });
    });
  };

  VIEWS.attendance = function (box) {
    box.appendChild(pageHead('Attendance', true));
    var holder = h('div'); box.appendChild(holder);
    loadInto(holder, 'att', 's.attendance', {}, function (d, el) {
      var s = d.summary;
      if (!s.total) return el.appendChild(LMS.empty('No attendance recorded yet', 'It will appear here once your teacher marks it.', 'cal'));
      var pct = s.pct, r = 34, c = 2 * Math.PI * r, ns = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('width', 84); svg.setAttribute('height', 84); svg.setAttribute('viewBox', '0 0 84 84');
      [['var(--soft)', c], ['var(--accent)', c * (1 - pct / 100)]].forEach(function (x) {
        var ci = document.createElementNS(ns, 'circle'); ci.setAttribute('cx', 42); ci.setAttribute('cy', 42); ci.setAttribute('r', r); ci.setAttribute('fill', 'none'); ci.setAttribute('stroke-width', 9); ci.setAttribute('stroke', x[0]);
        ci.setAttribute('stroke-dasharray', c); ci.setAttribute('stroke-dashoffset', x[0] === 'var(--soft)' ? 0 : x[1]); ci.setAttribute('stroke-linecap', 'round'); svg.appendChild(ci);
      });
      el.appendChild(h('div', { class: 'card att-card' }, h('div', { class: 'ring' }, svg, h('b', null, Math.round(pct) + '%')),
        h('div', { class: 'info' }, h('div', { class: 'kv' }, h('span', null, 'Present'), h('b', null, s.present)), h('div', { class: 'kv' }, h('span', null, 'Late'), h('b', null, s.late)), h('div', { class: 'kv' }, h('span', null, 'Absent'), h('b', null, s.absent)))));
      if (pct < 75) el.appendChild(h('div', { class: 'notice mt' }, 'Your attendance is below 75%. Please try to attend regularly.'));
      var groups = {}, order = [];
      d.records.forEach(function (rec) { var mk = rec.date.slice(0, 7); if (!groups[mk]) { groups[mk] = []; order.push(mk); } groups[mk].push(rec); });
      order.forEach(function (mk) {
        var label = new Date(mk + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        var grid = h('div', { class: 'att-grid' });
        groups[mk].slice().reverse().forEach(function (rec) { grid.appendChild(h('i', { class: rec.status, title: rec.date }, +rec.date.slice(8))); });
        el.appendChild(h('div', { class: 'section-title' }, h('h2', null, label))); el.appendChild(h('div', { class: 'card' }, grid));
      });
      el.appendChild(h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--ok-bg)' }), 'Present'), h('span', null, h('i', { style: 'background:var(--warn-bg)' }), 'Late'), h('span', null, h('i', { style: 'background:var(--bad-bg)' }), 'Absent')));
    });
  };

  VIEWS.marks = function (box) {
    box.appendChild(pageHead('Results', true));
    var holder = h('div'); box.appendChild(holder);
    loadInto(holder, 'marks', 's.marks', {}, function (list, el) {
      if (!list.length) return el.appendChild(LMS.empty('No results yet', 'Marks will appear after your teachers enter them.', 'chart'));
      el.className = 'list-grid';
      list.forEach(function (e) {
        var card = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', null, e.exam), h('span', { class: 'small muted' }, LMS.fmtDate(e.date))));
        e.items.forEach(function (it) { card.appendChild(h('div', { class: 'marks-row' }, h('span', null, it.subject), h('b', null, it.marks === null ? 'Absent' : it.marks + ' / ' + it.max))); });
        if (e.max) card.appendChild(h('div', { class: 'mt' }, h('div', { class: 'row between small' }, h('span', { class: 'muted' }, 'Total ' + e.got + ' / ' + e.max), h('b', null, e.pct + '%')), h('div', { class: 'progress', style: 'margin-top:6px' }, h('i', { style: 'width:' + Math.min(100, e.pct) + '%' }))));
        el.appendChild(card);
      });
    });
  };

  VIEWS.timetable = function (box) {
    box.appendChild(pageHead('Timetable', true));
    var holder = h('div'); box.appendChild(holder);
    loadInto(holder, 'tt', 's.timetable', {}, function (list, el) {
      if (!list.length) return el.appendChild(LMS.empty('Timetable not published', 'Ask your class teacher.', 'clock'));
      var days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], tdy = new Date().toLocaleDateString('en-US', { weekday: 'short' });
      var sel = days.indexOf(tdy) >= 0 ? tdy : 'Mon', seg = h('div', { class: 'seg' }), out = h('div', { class: 'card' });
      function draw() {
        LMS.clear(seg); days.forEach(function (dd) { seg.appendChild(h('button', { class: sel === dd ? 'on' : '', onclick: function () { sel = dd; draw(); } }, dd)); });
        LMS.clear(out); var rows = list.filter(function (t) { return t.day === sel; });
        if (!rows.length) out.appendChild(h('div', { class: 'muted center', style: 'padding:14px' }, 'No classes'));
        rows.forEach(function (t) { out.appendChild(h('div', { class: 'period' }, h('div', { class: 'no' }, t.period), h('div', { class: 'grow' }, h('div', { class: 'bold' }, t.subject), h('div', { class: 'small muted' }, t.teacher || '')), h('div', { class: 'small muted nowrap' }, (t.start || '') + (t.end ? ' - ' + t.end : '')))); });
      }
      el.appendChild(seg); el.appendChild(out); draw();
    });
  };

  VIEWS.account = function (box) {
    box.appendChild(pageHead('Account', true));
    box.appendChild(h('div', { class: 'card' }, h('div', { class: 'kv' }, h('span', null, 'Name'), h('b', null, S.user.name)), h('div', { class: 'kv' }, h('span', null, 'Username'), h('b', null, S.user.username)),
      h('div', { class: 'kv' }, h('span', null, 'Class'), h('b', null, S.user.cls + (S.user.section ? ' ' + S.user.section : ''))), S.user.roll ? h('div', { class: 'kv' }, h('span', null, 'Roll no.'), h('b', null, S.user.roll)) : null));
    var f = LMS.form([{ k: 'old', label: 'Current password', type: 'password', req: true }, { k: 'n1', label: 'New password (min 6 characters)', type: 'password', req: true }, { k: 'n2', label: 'New password again', type: 'password', req: true }]);
    var btn = h('button', { class: 'btn primary block' }, 'Change password');
    btn.addEventListener('click', function () {
      var v = f.get(true); if (!v) return; if (v.n1 !== v.n2) return LMS.toast('The new passwords do not match', 'bad');
      LMS.busy(btn, LMS.call('changePassword', { oldPassword: v.old, newPassword: v.n1 })).then(function (r) { LMS.store.set('lms_token', r.token); ['old', 'n1', 'n2'].forEach(function (k) { f.set(k, ''); }); LMS.toast('Password changed', 'ok'); }, LMS.fail);
    });
    box.appendChild(h('div', { class: 'section-title' }, h('h2', null, 'Change password')));
    box.appendChild(h('div', { class: 'card' }, f.el, btn));
    if (deferredInstall) box.appendChild(h('button', { class: 'btn block mt', onclick: function () { deferredInstall.prompt(); } }, 'Add to home screen'));
    box.appendChild(h('button', { class: 'btn block mt', onclick: function () { LMS.confirm('Sign out of this device?', 'Sign out').then(function (ok) { if (ok) logout(); }); } }, LMS.icon('logout', 18), 'Sign out'));
    box.appendChild(h('p', { class: 'muted small center mt' }, 'Portal v' + ((S.config && S.config.version) || '1.0.0')));
  };

  /* keyboard: make clickable cards/items work with Enter / Space (laptops) */
  function keyable(root0) {
    [].forEach.call(root0.querySelectorAll('.item:not([tabindex]), .card.tap:not([tabindex])'), function (n) { if (n.tagName !== 'A') { n.setAttribute('tabindex', '0'); n.setAttribute('role', 'button'); } });
  }
  new MutationObserver(function () { keyable(document.body); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && t.tagName !== 'BUTTON') { e.preventDefault(); t.click(); }
  });

  boot();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
