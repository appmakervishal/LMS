/* VVM LMS - shared client core (used by the student website AND the admin app)
   Written for old Android WebViews: ES2018 max, no optional chaining / nullish coalescing. */
(function (w) {
  'use strict';
  var LMS = w.LMS = {};
  var CFG = LMS.cfg = w.LMS_CONFIG || {};
  var NB = w.NativeBridge || null;

  /* ---------------- storage (native prefs in the app, localStorage on the web) ---------------- */
  LMS.store = {
    get: function (k) { try { if (NB && NB.getPref) return NB.getPref(k) || null; return w.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { if (NB && NB.setPref) NB.setPref(k, String(v)); else w.localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { if (NB && NB.setPref) NB.setPref(k, ''); else w.localStorage.removeItem(k); } catch (e) {} },
    json: function (k) { try { var s = LMS.store.get(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
    setJson: function (k, v) { LMS.store.set(k, JSON.stringify(v)); }
  };

  /* ---------------- API transport ---------------- */
  var nbCallbacks = {}, nbSeq = 0;
  w.__nbResult = function (id, status, text) {
    var cb = nbCallbacks[id]; if (!cb) return; delete nbCallbacks[id]; cb(status, text);
  };
  LMS.apiUrl = function () { return (NB && LMS.store.get('apiUrl')) || CFG.API_URL || ''; };
  LMS.token = function () { return LMS.store.get('lms_token'); };
  LMS.onAuthLost = function () {};

  function transport(body) {
    var url = LMS.apiUrl();
    if (!url) return Promise.reject(mkErr('The server address is not set up yet.', 'nosetup'));
    return new Promise(function (resolve, reject) {
      if (NB && NB.http) {
        var id = 'r' + (++nbSeq);
        nbCallbacks[id] = function (status, text) {
          if (status === 0) reject(mkErr(text || 'No internet connection', 'net')); else resolve(text);
        };
        NB.http(id, url, body);
        return;
      }
      var ctl = w.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); reject(mkErr('The server took too long. Please try again.', 'net')); }, 90000);
      fetch(url, { method: 'POST', body: body, redirect: 'follow', signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.text(); })
        .then(function (t) { clearTimeout(timer); resolve(t); })
        .catch(function () { clearTimeout(timer); reject(mkErr('No internet connection. Check your network and try again.', 'net')); });
    });
  }
  function mkErr(msg, code) { var e = new Error(msg); e.code = code || 'err'; return e; }
  LMS.mkErr = mkErr;

  // read-only actions are safe to repeat once if Google returns a transient error page
  var SAFE = /^(config|me|stats|x\.(list|info|sync|result|review|stats|recommend|notifs|practiceMenu|bookmarks)|c\.(state|history)|subjects\.list|s\.(dashboard|materials|assignments|announcements|quizzes|attendance|marks|timetable)|[a-z]+\.list|users\.profile|attendance\.(get|report)|marks\.(exams|sheet)|settings\.get|quizzes\.results|submissions\.list)$/;
  LMS.call = function (action, params, _retried) {
    var payload = {}, k;
    for (k in (params || {})) payload[k] = params[k];
    payload.action = action;
    var tk = LMS.token(); if (tk) payload.token = tk;
    return transport(JSON.stringify(payload)).then(function (text) {
      var r;
      try { r = JSON.parse(text); } catch (e) {
        if (!_retried && SAFE.test(action)) return new Promise(function (res) { setTimeout(res, 1500); }).then(function () { return LMS.call(action, params, true); });
        throw mkErr('Unexpected reply from the server. Check the server address / deployment.', 'server');
      }
      if (r && r.ok !== undefined && !r.ok && r.code === 'busy' && !_retried && SAFE.test(action)) return new Promise(function (res) { setTimeout(res, 2000); }).then(function () { return LMS.call(action, params, true); });
      if (!r.ok) {
        var err = mkErr(r.error || 'Something went wrong', r.code);
        if (r.code === 'auth') { LMS.store.del('lms_token'); LMS.onAuthLost(err); }
        throw err;
      }
      return r.data;
    });
  };

  /* ---------------- tiny DOM helper ---------------- */
  var h = LMS.h = function (tag, attrs) {
    var el = document.createElement(tag), i, k;
    if (attrs) for (k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (var s in v) el.style[s] = v[s]; }
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'innerHTML') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    function add(c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { for (var j = 0; j < c.length; j++) add(c[j]); return; }
      el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    for (i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  };
  LMS.$ = function (sel, root) { return (root || document).querySelector(sel); };
  LMS.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  LMS.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  LMS.debounce = function (fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; };
  LMS.icon = function (name, size) {
    var P = {
      home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13', task: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h9',
      quiz: 'M9.5 9a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17h.01M12 3a9 9 0 100 18 9 9 0 000-18z', more: 'M5 12h.01M12 12h.01M19 12h.01', bell: 'M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 20a2 2 0 004 0',
      cal: 'M4 7h16v13H4zM4 11h16M8 3v4M16 3v4', chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2', clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
      users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 3.5a4 4 0 010 7M22 21a7 7 0 00-4-6.3', plus: 'M12 5v14M5 12h14', check: 'M5 13l4 4L19 7', x: 'M6 6l12 12M18 6L6 18',
      back: 'M15 5l-7 7 7 7', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7L12 6.3M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7L12 17.7',
      file: 'M6 3h8l5 5v13H6zM14 3v5h5', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', logout: 'M9 4H5v16h4M16 8l4 4-4 4M20 12H9', gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-1V5h-4v2l-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1v2h4v-2l2-1 2 1 2-4-2-1z',
      search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z', play: 'M7 4l13 8-13 8z', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', share: 'M12 3v12M8 7l4-4 4 4M5 13v7h14v-7', key: 'M14 10a4 4 0 11-2 3.4L4 21v-3l2-2 1-1h2l3-3', upload: 'M12 16V4M7 9l5-5 5 5M5 20h14', clipboard: 'M9 4h6v3H9zM7 5H5v16h14V5h-2'
    };
    var s = size || 22;
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', s); svg.setAttribute('height', s);
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path'); p.setAttribute('d', P[name] || P.more); svg.appendChild(p);
    return svg;
  };

  /* ---------------- dates ---------------- */
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  LMS.nowLocal = function () { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  LMS.todayLocal = function () { return LMS.nowLocal().slice(0, 10); };
  LMS.fmtDate = function (s) { if (!s) return ''; var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] + (m[1] !== String(new Date().getFullYear()) ? ' ' + m[1] : '') : s; };
  LMS.fmtTime = function (s) { var m = /T(\d{2}):(\d{2})/.exec(s || ''); if (!m) return ''; var hh = +m[1], ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12; return hh + ':' + m[2] + ' ' + ap; };
  LMS.fmtDT = function (s) { if (!s) return ''; var t = LMS.fmtTime(s); return LMS.fmtDate(s) + (t ? ', ' + t : ''); };
  LMS.dueText = function (due) {
    if (!due) return { text: 'No deadline', cls: '' };
    var ms = new Date(due.replace('T', ' ').replace(/-/g, '/')).getTime() - Date.now();
    var abs = Math.abs(ms), mins = Math.round(abs / 60000), hrs = Math.round(abs / 3600000), days = Math.round(abs / 86400000);
    var span = mins < 60 ? mins + ' min' : hrs < 36 ? hrs + ' hr' : days + ' day' + (days > 1 ? 's' : '');
    return ms < 0 ? { text: 'Overdue by ' + span, cls: 'bad' } : { text: 'Due in ' + span, cls: ms < 86400000 ? 'warn' : '' };
  };
  LMS.ago = function (iso) {
    if (!iso) return '';
    var ms = Date.now() - new Date(iso.replace('T', ' ').replace(/-/g, '/')).getTime(), m = Math.round(ms / 60000);
    if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' hr ago';
    return LMS.fmtDate(iso);
  };

  /* ---------------- toast / modal / confirm ---------------- */
  var toastBox;
  LMS.toast = function (msg, kind) {
    if (!toastBox) { toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
    var t = h('div', { class: 'toast ' + (kind || '') }, msg);
    toastBox.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 300); }, kind === 'bad' ? 4500 : 2600);
  };
  var modalStack = LMS.modalStack = [];
  LMS.sheet = function (opts) {
    var closed = false;
    var body = h('div', { class: 'sheet-body' }, opts.body);
    var head = h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-title' }, opts.title || ''),
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: function () { api.close(); } }, LMS.icon('x', 20)));
    var panel = h('div', { class: 'sheet' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' }, head, body, opts.footer ? h('div', { class: 'sheet-foot' }, opts.footer) : null);
    var overlay = h('div', { class: 'overlay', onclick: function (e) { if (e.target === overlay && !opts.modal) api.close(); } }, panel);
    document.body.appendChild(overlay);
    document.body.classList.add('noscroll');
    requestAnimationFrame(function () { overlay.classList.add('in'); });
    var api = {
      el: panel, body: body,
      close: function (result) {
        if (closed) return; closed = true;
        var i = modalStack.indexOf(api); if (i >= 0) modalStack.splice(i, 1);
        overlay.classList.remove('in');
        setTimeout(function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); if (!modalStack.length) document.body.classList.remove('noscroll'); }, 200);
        if (opts.onClose) opts.onClose(result);
      }
    };
    modalStack.push(api);
    return api;
  };
  LMS.closeTopModal = function () { var m = modalStack[modalStack.length - 1]; if (m) { m.close(); return true; } return false; };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') LMS.closeTopModal(); });
  LMS.confirm = function (msg, okLabel, danger) {
    return new Promise(function (resolve) {
      var done = false, m;
      function fin(v) { if (done) return; done = true; m.close(); resolve(v); }
      m = LMS.sheet({
        title: 'Please confirm', modal: false, body: h('p', { class: 'confirm-msg' }, msg), onClose: function () { if (!done) { done = true; resolve(false); } },
        footer: [h('button', { class: 'btn ghost', onclick: function () { fin(false); } }, 'Cancel'), h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: function () { fin(true); } }, okLabel || 'OK')]
      });
    });
  };
  LMS.busy = function (btn, promise) {
    var old = btn.textContent; btn.disabled = true; btn.classList.add('loading');
    var done = function () { btn.disabled = false; btn.classList.remove('loading'); btn.textContent = old; };
    return promise.then(function (r) { done(); return r; }, function (e) { done(); throw e; });
  };
  LMS.fail = function (e) { LMS.toast(e && e.message ? e.message : 'Something went wrong', 'bad'); };

  /* ---------------- common blocks ---------------- */
  LMS.spinner = function (label) { return h('div', { class: 'spinner-wrap' }, h('div', { class: 'spinner' }), label ? h('div', { class: 'muted' }, label) : null); };
  LMS.empty = function (title, sub, ic) { return h('div', { class: 'empty' }, h('div', { class: 'empty-ic' }, LMS.icon(ic || 'book', 34)), h('div', { class: 'empty-t' }, title), sub ? h('div', { class: 'muted' }, sub) : null); };
  LMS.errorBox = function (e, retry) {
    return h('div', { class: 'empty' }, h('div', { class: 'empty-t' }, e && e.code === 'net' ? 'You seem to be offline' : 'Could not load'), h('div', { class: 'muted' }, e && e.message ? e.message : ''),
      retry ? h('button', { class: 'btn primary', style: 'margin-top:14px', onclick: retry }, 'Try again') : null);
  };
  LMS.badge = function (text, kind) { return h('span', { class: 'badge ' + (kind || '') }, text); };
  LMS.avatar = function (name) { var ini = String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (x) { return x.charAt(0).toUpperCase(); }).join(''); return h('div', { class: 'avatar' }, ini); };
  LMS.linkify = function (text) {
    var frag = document.createDocumentFragment(), re = /(https?:\/\/[^\s<]+)/g, last = 0, m, s = String(text || '');
    while ((m = re.exec(s))) {
      if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
      frag.appendChild(h('a', { href: m[1], target: '_blank', rel: 'noopener', onclick: function (e) { LMS.openUrl(this.getAttribute('href'), e); } }, m[1]));
      last = m.index + m[1].length;
    }
    if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
    return frag;
  };
  LMS.openUrl = function (url, ev) {
    if (!/^https?:\/\//i.test(url || '')) return;
    if (NB && NB.openExternal) { if (ev) ev.preventDefault(); NB.openExternal(url); }
    else if (!ev) w.open(url, '_blank', 'noopener');
  };

  /* ---------------- file picking / upload ---------------- */
  function readB64(file) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = function () { rej(mkErr('Could not read the file')); }; r.readAsDataURL(file); });
  }
  function shrinkImage(file) {
    return new Promise(function (res) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 1600, sc = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res({ data: c.toDataURL('image/jpeg', 0.82).split(',')[1], mime: 'image/jpeg', name: file.name.replace(/\.\w+$/, '') + '.jpg' });
      };
      img.onerror = function () { URL.revokeObjectURL(url); res(null); };
      img.src = url;
    });
  }
  LMS.uploadFile = function (file, maxMB) {
    var limit = (maxMB || 8) * 1048576;
    var p = /^image\/(jpeg|png|webp)/.test(file.type) ? shrinkImage(file) : Promise.resolve(null);
    return p.then(function (small) {
      if (small) return small;
      if (file.size > limit) throw mkErr('File is too large (max ' + (maxMB || 8) + ' MB)');
      return readB64(file).then(function (d) { return { data: d, mime: file.type || 'application/octet-stream', name: file.name }; });
    }).then(function (f) {
      if (f.data.length * 0.75 > limit) throw mkErr('File is too large (max ' + (maxMB || 8) + ' MB)');
      return LMS.call('upload', f);
    });
  };

  /* ---------------- form builder ---------------- */
  LMS.form = function (fields, values) {
    values = values || {};
    var inputs = {}, wrap = h('div', { class: 'form' }), api = {};
    fields.forEach(function (f) {
      var v = values[f.k] !== undefined && values[f.k] !== null ? values[f.k] : (f.def !== undefined ? f.def : ''), input, extra = null;
      var id = 'f_' + f.k + '_' + Math.random().toString(36).slice(2, 6);
      if (f.type === 'textarea') input = h('textarea', { id: id, class: 'input', rows: f.rows || 4, maxlength: f.max, placeholder: f.placeholder, value: v });
      else if (f.type === 'select') {
        input = h('select', { id: id, class: 'input' }, (f.options || []).map(function (o) { o = Array.isArray(o) ? o : [o, o]; return h('option', { value: o[0], selected: String(o[0]) === String(v) }, o[1]); }));
        input.value = String(v);
      } else if (f.type === 'checkbox') {
        input = h('input', { id: id, type: 'checkbox', checked: !!v });
      } else {
        var type = { number: 'number', datetime: 'datetime-local', date: 'date', url: 'url', password: 'password', time: 'time' }[f.type] || 'text';
        input = h('input', { id: id, class: 'input', type: type, placeholder: f.placeholder, maxlength: f.max, min: f.min, step: f.step, list: f.list ? 'dl_' + id : null, inputmode: f.type === 'number' ? 'decimal' : null, autocapitalize: f.caps || null, autocomplete: f.type === 'password' ? 'new-password' : 'off', value: v });
        if (f.list) extra = h('datalist', { id: 'dl_' + id }, f.list.map(function (x) { return h('option', { value: x }); }));
      }
      if (f.type === 'upload') {
        var status = h('span', { class: 'muted small' });
        var file = h('input', { type: 'file', accept: f.accept || 'image/*,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt', style: 'display:none' });
        file.addEventListener('change', function () {
          var fl = file.files && file.files[0]; if (!fl) return;
          status.textContent = 'Uploading...';
          LMS.uploadFile(fl, f.maxMB).then(function (r) { input.value = r.url; status.textContent = 'Uploaded: ' + r.name; if (f.onUpload) f.onUpload(r, api); }, function (e) { status.textContent = ''; LMS.fail(e); });
          file.value = '';
        });
        extra = h('div', { class: 'upload-row' }, h('button', { type: 'button', class: 'btn sm', onclick: function () { file.click(); } }, LMS.icon('upload', 16), ' Upload file'), status, file);
      }
      inputs[f.k] = { el: input, f: f };
      var field = f.type === 'checkbox'
        ? h('label', { class: 'check' }, input, h('span', null, f.label), f.hint ? h('small', { class: 'muted' }, f.hint) : null)
        : h('div', { class: 'field' + (f.half ? ' half' : '') }, h('label', { for: id }, f.label, f.req ? h('b', { class: 'req' }, ' *') : null), input, extra, f.hint ? h('small', { class: 'muted' }, f.hint) : null);
      wrap.appendChild(field); inputs[f.k].box = field;
    });
    api.el = wrap;
    api.get = function (validate) {
      var out = {}, okAll = true;
      fields.forEach(function (f) {
        var i = inputs[f.k].el, val;
        if (f.type === 'checkbox') val = i.checked;
        else if (f.type === 'number') val = i.value === '' ? '' : Number(i.value);
        else val = typeof i.value === 'string' ? i.value.trim() : i.value;
        if (f.type === 'textarea') val = i.value.replace(/\s+$/, '');
        out[f.k] = val;
        if (validate && f.req && (val === '' || val === null)) { okAll = false; inputs[f.k].box.classList.add('invalid'); }
        else inputs[f.k].box.classList.remove('invalid');
      });
      if (validate && !okAll) { LMS.toast('Please fill the required fields', 'bad'); return null; }
      return out;
    };
    api.set = function (k, v) { if (inputs[k]) { if (inputs[k].f.type === 'checkbox') inputs[k].el.checked = !!v; else inputs[k].el.value = v; } };
    api.field = function (k) { return inputs[k] ? inputs[k].el : null; };
    return api;
  };

  /* ---------------- misc ---------------- */
  LMS.copy = function (text) {
    if (NB && NB.copy) { NB.copy(text); LMS.toast('Copied'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { LMS.toast('Copied'); }, function () { LMS.toast('Copy failed', 'bad'); }); return; }
    var ta = h('textarea', { value: text, style: 'position:fixed;opacity:0' }); document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); LMS.toast('Copied'); } catch (e) { LMS.toast('Copy failed', 'bad'); } document.body.removeChild(ta);
  };
  LMS.share = function (text, title) { if (NB && NB.share) NB.share(text, title || ''); else if (navigator.share) navigator.share({ text: text, title: title }).catch(function () {}); else LMS.copy(text); };
  LMS.saveFile = function (name, text, mime) {
    if (NB && NB.saveText) { NB.saveText(name, text, mime || 'text/plain'); return; }
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' })), download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };
  LMS.pct = function (a, b) { return b ? Math.round(a * 1000 / b) / 10 : null; };
  LMS.cmp = function (a, b) { return a < b ? -1 : a > b ? 1 : 0; };
  LMS.kindIcon = function (k) { return { note: 'clipboard', pdf: 'file', video: 'video', link: 'link', file: 'file' }[k] || 'link'; };

  /* ---------------- progress report (student site + admin app) ---------------- */
  LMS.REPORT_CSS = '.rp{max-width:820px;margin:0 auto;background:#fff;color:#1c2333;font:14px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;padding:22px 24px;border:1px solid #e3e6ee;border-radius:14px}' +
    '.rp h1{font:700 22px Georgia,serif;margin:0 0 2px}.rp h2{font:700 15px Georgia,serif;margin:20px 0 8px;padding-bottom:4px;border-bottom:2px solid #232f7a;color:#232f7a}' +
    '.rp .sub{color:#667;font-size:13px}.rp .head{display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;border-bottom:3px solid #232f7a;padding-bottom:10px}' +
    '.rp table{width:100%;border-collapse:collapse;margin:4px 0}.rp th,.rp td{text-align:left;padding:6px 8px;border-bottom:1px solid #e3e6ee;font-size:13px}.rp th{background:#f1f3fa;font-weight:600}' +
    '.rp td.n,.rp th.n{text-align:right;white-space:nowrap}.rp .kvs{display:flex;flex-wrap:wrap}.rp .kvs div{flex:1 1 130px;margin:4px 8px 4px 0;padding:8px 10px;background:#f6f7fb;border-radius:10px}' +
    '.rp .kvs b{display:block;font-size:20px;font-family:Georgia,serif}.rp .kvs span{font-size:12px;color:#667}.rp .sign{display:flex;justify-content:space-between;margin-top:46px;font-size:12px;color:#667}.rp .sign div{border-top:1px solid #999;padding-top:4px;width:30%;text-align:center}' +
    '.rp .tag{display:inline-block;padding:1px 8px;border-radius:99px;font-size:11px;background:#eef;}.rp .tag.ok{background:#dff5e6;color:#14673a}.rp .tag.bad{background:#fde3e3;color:#9b1c1c}.rp .tag.warn{background:#fff1d6;color:#8a5a00}' +
    '@media print{body{background:#fff!important}.noprint,.appbar,.tabbar,.toasts{display:none!important}#app{padding-left:0!important}.page{padding:0!important;max-width:none!important}.rp{border:0;padding:0;max-width:none}}';
  LMS.reportNode = function (r) {
    if (!document.getElementById('rp-css')) { var st = document.createElement('style'); st.id = 'rp-css'; st.textContent = LMS.REPORT_CSS; document.head.appendChild(st); }
    function tbl(head, rowsArr, numCols) {
      return h('table', null, h('thead', null, h('tr', null, head.map(function (c, i) { return h('th', { class: numCols.indexOf(i) >= 0 ? 'n' : '' }, c); }))),
        h('tbody', null, rowsArr.map(function (row) { return h('tr', null, row.map(function (c, i) { return h('td', { class: numCols.indexOf(i) >= 0 ? 'n' : '' }, c); })); })));
    }
    function kv(v, l) { return h('div', null, h('b', null, v), h('span', null, l)); }
    var u = r.user, at = r.attendance, root = h('div', { class: 'rp' });
    root.appendChild(h('div', { class: 'head' }, h('div', null, h('h1', null, r.school), h('div', { class: 'sub' }, 'Progress report  -  Academic year ' + r.year)), h('div', { class: 'sub' }, 'Generated ' + LMS.fmtDate(r.generated))));
    root.appendChild(h('div', { class: 'kvs', style: 'margin-top:12px' }, kv(u.name, 'Student'), kv(u.cls + (u.section ? ' - ' + u.section : ''), 'Class'), kv(u.roll || '-', 'Roll no.'), kv(u.guardian || '-', 'Parent / guardian')));
    root.appendChild(h('h2', null, 'Attendance'));
    root.appendChild(at.total ? h('div', { class: 'kvs' }, kv(at.pct === null ? '-' : Math.round(at.pct) + '%', 'Attendance'), kv(at.present, 'Days present'), kv(at.absent, 'Days absent'), kv(at.late, 'Late'), kv(at.total, 'Days marked')) : h('div', { class: 'sub' }, 'No attendance recorded yet.'));
    root.appendChild(h('h2', null, 'Exam results'));
    if (!r.exams.length) root.appendChild(h('div', { class: 'sub' }, 'No marks entered yet.'));
    r.exams.forEach(function (e) {
      root.appendChild(h('div', { style: 'margin-top:8px' }, h('b', null, e.exam), h('span', { class: 'sub' }, '   ' + LMS.fmtDate(e.date))));
      root.appendChild(tbl(['Subject', 'Marks', 'Out of'], e.items.map(function (i) { return [i.subject, i.marks === null ? 'Absent' : String(i.marks), String(i.max)]; }).concat([[h('b', null, 'Total'), h('b', null, String(e.got)), h('b', null, e.max + (e.pct !== null ? '  (' + e.pct + '%)' : ''))]]), [1, 2]));
    });
    if (r.subjects.length > 1) { root.appendChild(h('h2', null, 'Subject-wise average')); root.appendChild(tbl(['Subject', 'Average'], r.subjects.map(function (x) { return [x.subject, x.pct === null ? '-' : x.pct + '%']; }), [1])); }
    root.appendChild(h('h2', null, 'Homework and tasks'));
    if (!r.assignments.length) root.appendChild(h('div', { class: 'sub' }, 'No tasks yet.'));
    else {
      var cnt = { graded: 0, submitted: 0, missing: 0, pending: 0 }; r.assignments.forEach(function (a) { cnt[a.status]++; });
      root.appendChild(h('div', { class: 'kvs' }, kv(cnt.graded + cnt.submitted, 'Submitted'), kv(cnt.graded, 'Marked'), kv(cnt.missing, 'Not submitted (past due)'), kv(cnt.pending, 'Still open')));
      root.appendChild(tbl(['Task', 'Status', 'Marks'], r.assignments.map(function (a) {
        var tag = h('span', { class: 'tag ' + (a.status === 'graded' ? 'ok' : a.status === 'missing' ? 'bad' : a.status === 'pending' ? 'warn' : '') }, a.status === 'graded' ? 'Marked' : a.status === 'submitted' ? 'Submitted' : a.status === 'missing' ? 'Not submitted' : 'Open');
        return [(a.subject ? a.subject + ': ' : '') + a.title, tag, a.marks === null || a.marks === undefined ? '-' : a.marks + ' / ' + a.max];
      }), [2]));
    }
    if (r.quizzes.length) { root.appendChild(h('h2', null, 'Quizzes')); root.appendChild(tbl(['Quiz', 'Best score'], r.quizzes.map(function (q) { return [q.title, q.score + ' / ' + q.total]; }), [1])); }
    root.appendChild(h('div', { class: 'sign' }, h('div', null, 'Class teacher'), h('div', null, 'Parent / guardian'), h('div', null, 'Principal')));
    return root;
  };
  LMS.reportDoc = function (r) {
    var node = LMS.reportNode(r), t = (r.user.name || 'Student').replace(/[<>&"]/g, '');
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Progress report - ' + t + '</title><style>body{margin:0;padding:14px;background:#f4f5f9}' + LMS.REPORT_CSS + '</style></head><body>' + node.outerHTML + '</body></html>';
  };
  /* download a CSV the server built (works in the browser and in the Android app) */
  LMS.saveCsv = function (d) { LMS.saveFile(d.filename, '\ufeff' + d.csv, 'text/csv'); LMS.toast('Saved ' + d.filename, 'ok'); };

  /* ---------- school logo ----------
     Order: img/logo.png (put the real file there with tools/set-logo.py) -> the school's website logo -> placeholder icon.
     Nothing is drawn or invented: if neither image loads, the plain placeholder stays. */
  var LOGO_URLS = ['img/logo.png', 'https://velammalnexus.com/wp-content/uploads/2023/10/velammal-vidalaya.png'];
  var logoWait = [], logoDone = false;
  LMS.logoUrl = '';
  function fillLogo(box) {
    if (!LMS.logoUrl || box.classList.contains('has-img')) return;
    var im = new Image(); im.alt = 'School logo'; im.referrerPolicy = 'no-referrer'; im.src = LMS.logoUrl;
    box.classList.add('has-img'); box.textContent = ''; box.appendChild(im);
  }
  LMS.logoEl = function (cls) {
    var box = document.createElement('span'); box.className = 'logo-mark ' + (cls || '');
    box.appendChild(LMS.icon ? LMS.icon('book', 18) : document.createTextNode(''));
    if (LMS.logoUrl) fillLogo(box); else if (!logoDone) logoWait.push(box);
    return box;
  };
  LMS.logoInit = function () {
    var i = 0;
    (function next() {
      if (i >= LOGO_URLS.length) { logoDone = true; return; }
      var probe = new Image(), url = LOGO_URLS[i++]; probe.referrerPolicy = 'no-referrer';
      probe.onload = function () {
        LMS.logoUrl = url; logoDone = true;
        function apply() { [].forEach.call(document.querySelectorAll('.logo:not(.has-img), .sb-logo:not(.has-img), .logo-mark:not(.has-img)'), fillLogo); }
        apply(); logoWait = [];
        try { new MutationObserver(apply).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
      };
      probe.onerror = next; probe.src = url;
    })();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', LMS.logoInit); else LMS.logoInit();
  LMS.isNative = !!NB;
})(window);
