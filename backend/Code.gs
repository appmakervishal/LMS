/**
 * ============================================================
 *  VVM LMS  -  Google Apps Script backend  (v1.0.0)
 *  Secondary compartment learning management system
 * ============================================================
 *  - Storage : one Google Sheet (auto-created by setup())
 *  - API     : Web App  ->  POST  { action, token, ...params }
 *  - Auth    : username + password (salted + iterated SHA-256),
 *              stateless HMAC-signed session tokens
 *  - Roles   : admin  (everything)
 *              teacher (content, attendance, marks, grading)
 *              student (own class content only)
 *
 *  FIRST TIME:  run  setup()  once from the editor, read the
 *  admin password from  View > Logs / Execution log, then
 *  Deploy > New deployment > Web app (Execute as: Me,
 *  Who has access: Anyone).
 * ============================================================
 */

var VERSION = '1.0.0';
var PW_ROUNDS = 200;
var TOKEN_DAYS = 7;
var MAX_FAILS = 6;          // wrong passwords before a temporary lock
var LOCK_SECONDS = 600;     // lock duration
var QUIZ_GRACE_SEC = 180;   // extra seconds allowed for slow networks
var MAX_STUDENT_UPLOAD = 8 * 1024 * 1024;
var MAX_STAFF_UPLOAD = 12 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/*  Schema  (name[:type]   s=text n=number b=boolean j=json)            */
/* ------------------------------------------------------------------ */
var SCHEMA = {
  Users:         'id,role,username,name,cls,section,roll,phone,pass,salt,active:b,mustChange:b,createdAt,lastLogin',
  Subjects:      'id,cls,name',
  Materials:     'id,cls,subject,title,kind,url,body,createdBy,createdAt',
  Assignments:   'id,cls,subject,title,body,due,maxMarks:n,url,createdBy,createdAt',
  Submissions:   'id,assignmentId,studentId,text,url,fileName,submittedAt,marks:n,feedback,gradedAt,gradedBy',
  Quizzes:       'id,cls,subject,title,minutes:n,questions:j,openFrom,openTill,maxAttempts:n,shuffle:b,showAnswers:b,published:b,createdBy,createdAt',
  Attempts:      'id,quizId,studentId,answers:j,score:n,total:n,startedAt:n,submittedAt:n,status',
  Announcements: 'id,cls,title,body,pinned:b,createdBy,createdAt',
  Attendance:    'id,date,studentId,status,cls,section,markedBy',
  Marks:         'id,cls,exam,subject,studentId,marks:n,max:n,date,enteredBy',
  Timetable:     'id,cls,section,day,period:n,start,end,subject,teacher',
  Settings:      'key,value',
  Log:           'ts,user,action,detail'
};
var COLS = {};
Object.keys(SCHEMA).forEach(function (t) {
  COLS[t] = SCHEMA[t].split(',').map(function (c) {
    var p = c.split(':');
    return { k: p[0], t: p[1] || 's' };
  });
});

var DEFAULT_SETTINGS = {
  schoolName: 'Velammal Vidyalaya, Mangadu',
  academicYear: '2026-27',
  classes: '6,7,8,9,10',
  sections: 'A,B,C,D',
  loginHelp: 'Forgot your password? Meet your class teacher.'
};

var STAFF = ['admin', 'teacher'];
var ADMIN = ['admin'];
var STUDENT = ['student'];
var ALLROLES = ['admin', 'teacher', 'student'];

/* ------------------------------------------------------------------ */
/*  Errors & response                                                   */
/* ------------------------------------------------------------------ */
function ApiError(message, code) { this.message = message; this.code = code || 'err'; }

function respond(fn) {
  var out;
  try {
    out = { ok: true, data: fn() };
  } catch (err) {
    if (err instanceof ApiError) out = { ok: false, error: err.message, code: err.code };
    else {
      try { Logger.log('ERROR ' + (err && err.stack ? err.stack : err)); } catch (e2) {}
      out = { ok: false, error: 'Server error: ' + (err && err.message ? err.message : err), code: 'server' };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  return respond(function () { return { service: 'VVM LMS', version: VERSION, time: now() }; });
}

function doPost(e) {
  return respond(function () {
    var p;
    try { p = JSON.parse(e.postData.contents); } catch (x) { throw new ApiError('Bad request', 'bad'); }
    return dispatch(p || {});
  });
}

function dispatch(p) {
  _cache = {}; _ss = null;
  var def = ACTIONS[p.action];
  if (!def) throw new ApiError('Unknown action: ' + p.action, 'bad');
  var user = null;
  if (def.roles) {
    user = authUser(p.token);
    if (def.roles.indexOf(user.role) < 0) throw new ApiError('You are not allowed to do this', 'forbidden');
  }
  if (def.write) {
    var lock = LockService.getScriptLock();
    try { lock.waitLock(45000); } catch (e) { throw new ApiError('The server is busy right now. Please try again in a moment.', 'busy'); }
    try { return def.fn(p, user); } finally { lock.releaseLock(); }
  }
  return def.fn(p, user);
}

/* ------------------------------------------------------------------ */
/*  Small helpers                                                       */
/* ------------------------------------------------------------------ */
function tz() { return 'Asia/Kolkata'; }
function now() { return Utilities.formatDate(new Date(), tz(), "yyyy-MM-dd'T'HH:mm:ss"); }
function nowMin() { return now().slice(0, 16); }
function today() { return Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd'); }
function dayName() { return Utilities.formatDate(new Date(), tz(), 'EEE'); }
function newId() { return Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 5); }
function S(v) { return String(v == null ? '' : v).trim(); }
function need(v, msg) { if (v === undefined || v === null || S(v) === '') throw new ApiError(msg, 'bad'); return v; }
function clip(s, n) { s = S(s); return s.length > n ? s.slice(0, n) : s; }
function num(v, d) { var n = Number(v); return isFinite(n) && v !== '' && v !== null ? n : (d === undefined ? 0 : d); }
function byRoll(a, b) {
  var x = parseInt(a.roll, 10), y = parseInt(b.roll, 10);
  if (isNaN(x)) x = 99999; if (isNaN(y)) y = 99999;
  return x !== y ? x - y : (a.name || '').localeCompare(b.name || '');
}
function randomPassword() {
  var chars = 'abcdefghjkmnpqrstuvwxyz23456789', hex = Utilities.getUuid().replace(/-/g, ''), out = '';
  for (var i = 0; i < 6; i++) out += chars.charAt(parseInt(hex.substr(i * 2, 2), 16) % chars.length);
  return out;
}

/* ------------------------------------------------------------------ */
/*  Sheet database layer                                                */
/* ------------------------------------------------------------------ */
var _ss = null, _cache = {};

function book() {
  if (_ss) return _ss;
  var id = PropertiesService.getScriptProperties().getProperty('SSID');
  if (!id) throw new ApiError('Backend is not set up. Run setup() once in the Apps Script editor.', 'nosetup');
  _ss = SpreadsheetApp.openById(id);
  return _ss;
}
function sheet(t) {
  var s = book().getSheetByName(t);
  if (!s) throw new ApiError('Sheet missing: ' + t + '. Run setup() again.', 'nosetup');
  return s;
}
function dec(v, t) {
  if (t === 'n') return (v === '' || v === null || v === undefined) ? null : Number(v);
  if (t === 'b') return v === true || v === 1 || v === '1' || v === 'TRUE' || v === 'true';
  if (t === 'j') { if (v === '' || v === null || v === undefined) return null; try { return JSON.parse(v); } catch (e) { return null; } }
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Utilities.formatDate(v, tz(), "yyyy-MM-dd'T'HH:mm:ss");
  return String(v);
}
function enc(v, t) {
  if (t === 'n') return (v === null || v === undefined || v === '' || !isFinite(Number(v))) ? '' : Number(v);
  if (t === 'b') return v ? 1 : 0;
  if (t === 'j') { var j = (v === null || v === undefined) ? '' : JSON.stringify(v); if (j.length > 49000) throw new ApiError('Content too large for one cell', 'bad'); return j; }
  var s = (v === null || v === undefined) ? '' : String(v);
  if (s.length > 49000) throw new ApiError('Text too long', 'bad');
  return s;
}
function toRow(t, o) { return COLS[t].map(function (c) { return enc(o[c.k], c.t); }); }

function rows(t) {
  if (_cache[t]) return _cache[t];
  var sh = sheet(t), cols = COLS[t], n = sh.getLastRow(), out = [];
  if (n > 1) {
    var vals = sh.getRange(2, 1, n - 1, cols.length).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (vals[i][0] === '' || vals[i][0] === null) continue;
      var o = { _row: i + 2 };
      for (var j = 0; j < cols.length; j++) o[cols[j].k] = dec(vals[i][j], cols[j].t);
      out.push(o);
    }
  }
  _cache[t] = out;
  return out;
}
function find(t, id) {
  var r = rows(t);
  for (var i = 0; i < r.length; i++) if (r[i].id === id) return r[i];
  return null;
}
function where(t, fn) { return rows(t).filter(fn); }
function writeBlock(t, startRow, list) {
  if (!list.length) return;
  var sh = sheet(t), n = COLS[t].length, last = startRow + list.length - 1;
  if (last > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), Math.max(200, last - sh.getMaxRows()));
  var rg = sh.getRange(startRow, 1, list.length, n);
  rg.setNumberFormat('@');           // keep everything as plain text (no auto date/number/formula)
  rg.setValues(list);
}
function insertMany(t, list) {
  if (!list.length) return;
  list.forEach(function (o) { if (COLS[t][0].k === 'id' && !o.id) o.id = newId(); });
  writeBlock(t, sheet(t).getLastRow() + 1, list.map(function (o) { return toRow(t, o); }));
  delete _cache[t];
}
function insert(t, o) { insertMany(t, [o]); return o; }
function updateMany(t, list) {
  if (!list.length) return;
  list = list.slice().sort(function (a, b) { return a._row - b._row; });
  var run = [list[0]];
  function flush() { writeBlock(t, run[0]._row, run.map(function (o) { return toRow(t, o); })); }
  for (var i = 1; i < list.length; i++) {
    if (list[i]._row === run[run.length - 1]._row + 1) run.push(list[i]);
    else { flush(); run = [list[i]]; }
  }
  flush();
  delete _cache[t];
}
function update(t, o) { updateMany(t, [o]); return o; }
function removeRows(t, list) {
  list.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (o) { sheet(t).deleteRow(o._row); });
  delete _cache[t];
}
function logEvent(u, action, detail) {
  try { insert('Log', { ts: now(), user: u ? u.username : '-', action: action, detail: clip(detail, 500) }); } catch (e) {}
}

/* settings */
function settings() {
  var o = {}, k;
  for (k in DEFAULT_SETTINGS) o[k] = DEFAULT_SETTINGS[k];
  rows('Settings').forEach(function (r) { o[r.key] = r.value; });
  return o;
}
function publicConfig() {
  var s = settings();
  return {
    schoolName: s.schoolName, academicYear: s.academicYear, loginHelp: s.loginHelp,
    classes: S(s.classes).split(',').map(S).filter(Boolean),
    sections: S(s.sections).split(',').map(S).filter(Boolean),
    version: VERSION
  };
}

/* ------------------------------------------------------------------ */
/*  Setup (run once from the editor; safe to run again after updates)   */
/* ------------------------------------------------------------------ */
function ensureSheet(t) {
  var b = book(), sh = b.getSheetByName(t), cols = COLS[t];
  if (!sh) sh = b.insertSheet(t);
  var rg = sh.getRange(1, 1, 1, cols.length);
  rg.setNumberFormat('@');
  rg.setValues([cols.map(function (c) { return c.k; })]);
  sh.setFrozenRows(1);
  return sh;
}

function setup() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SSID');
  if (id) _ss = SpreadsheetApp.openById(id);
  else { _ss = SpreadsheetApp.create('VVM LMS Data'); props.setProperty('SSID', _ss.getId()); }
  _cache = {};
  Object.keys(SCHEMA).forEach(ensureSheet);
  var first = _ss.getSheetByName('Sheet1');
  if (first && _ss.getSheets().length > 1) { try { _ss.deleteSheet(first); } catch (e) {} }
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());

  var have = {};
  rows('Settings').forEach(function (r) { have[r.key] = true; });
  var add = [];
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { if (!have[k]) add.push({ key: k, value: DEFAULT_SETTINGS[k] }); });
  insertMany('Settings', add);

  var msg = 'Sheet: ' + _ss.getUrl();
  var hasAdmin = rows('Users').some(function (u) { return u.role === 'admin'; });
  if (!hasAdmin) {
    var pw = randomPassword() + randomPassword();
    createUserRecord({ role: 'admin', username: 'admin', name: 'Administrator', cls: '', section: '', roll: '', phone: '' }, pw, true);
    msg += '\n\n  ADMIN LOGIN  ->  username: admin   password: ' + pw + '\n  (you will be asked to change it on first login)';
  } else {
    msg += '\n\nAdmin already exists. Use resetAdminPassword() if you forgot the password.';
  }
  Logger.log(msg + '\n\nNext: Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).');
  return msg;
}

function resetAdminPassword() {
  _cache = {}; _ss = null;
  var admin = rows('Users').filter(function (u) { return u.role === 'admin'; })[0];
  var pw = randomPassword() + randomPassword();
  if (!admin) { createUserRecord({ role: 'admin', username: 'admin', name: 'Administrator' }, pw, true); }
  else { setPassword(admin, pw, true); admin.active = true; update('Users', admin); }
  Logger.log('ADMIN LOGIN -> username: ' + (admin ? admin.username : 'admin') + '   password: ' + pw);
  return pw;
}

/* ------------------------------------------------------------------ */
/*  Passwords, tokens                                                   */
/* ------------------------------------------------------------------ */
function hashPw(pw, salt) {
  var h = salt + '|' + pw;
  for (var i = 0; i < PW_ROUNDS; i++) h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  return h;
}
function setPassword(u, pw, mustChange) {
  u.salt = Utilities.getUuid().replace(/-/g, '');
  u.pass = hashPw(pw, u.salt);
  u.mustChange = !!mustChange;
}
function secret() {
  var s = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!s) throw new ApiError('Backend is not set up. Run setup() once.', 'nosetup');
  return s;
}
function b64u(x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); }
function b64uDecode(s) { while (s.length % 4) s += '='; return Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString(); }
function signToken(u) {
  var payload = b64u(JSON.stringify({ u: u.id, p: S(u.pass).slice(0, 8), e: Date.now() + TOKEN_DAYS * 86400000 }));
  var sig = b64u(Utilities.computeHmacSha256Signature(payload, secret()));
  return payload + '.' + sig;
}
function authUser(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) throw new ApiError('Please sign in', 'auth');
  var parts = token.split('.');
  var sig = b64u(Utilities.computeHmacSha256Signature(parts[0], secret()));
  if (sig !== parts[1]) throw new ApiError('Please sign in again', 'auth');
  var p;
  try { p = JSON.parse(b64uDecode(parts[0])); } catch (e) { throw new ApiError('Please sign in again', 'auth'); }
  if (!p.e || p.e < Date.now()) throw new ApiError('Session expired. Please sign in again', 'auth');
  var u = find('Users', p.u);
  if (!u || !u.active) throw new ApiError('Account disabled', 'auth');
  if (S(u.pass).slice(0, 8) !== p.p) throw new ApiError('Password changed. Please sign in again', 'auth');
  return u;
}
function pubUser(u) {
  return { id: u.id, role: u.role, username: u.username, name: u.name, cls: u.cls, section: u.section,
           roll: u.roll, phone: u.phone, active: u.active, mustChange: u.mustChange, lastLogin: u.lastLogin };
}

function createUserRecord(d, password, mustChange) {
  var role = S(d.role);
  if (ALLROLES.indexOf(role) < 0) throw new ApiError('Invalid role', 'bad');
  var name = clip(need(d.name, 'Name is required'), 80);
  var cls = S(d.cls), section = S(d.section).toUpperCase(), roll = S(d.roll);
  if (role === 'student') need(cls, 'Class is required for a student');
  var username = S(d.username).toLowerCase().replace(/\s+/g, '');
  if (!username) {
    if (role === 'student' && roll) username = (cls + section + (roll.length < 2 ? '0' + roll : roll)).toLowerCase().replace(/\s+/g, '');
    else throw new ApiError('Username is required', 'bad');
  }
  if (!/^[a-z0-9._@-]{3,40}$/.test(username)) throw new ApiError('Username: 3-40 letters/digits (. _ - @ allowed)', 'bad');
  if (rows('Users').some(function (x) { return x.username === username; })) throw new ApiError('Username already exists: ' + username, 'dup');
  var u = { id: newId(), role: role, username: username, name: name, cls: role === 'student' ? cls : '', section: role === 'student' ? section : '',
            roll: roll, phone: clip(d.phone, 20), active: true, createdAt: now(), lastLogin: '' };
  setPassword(u, password, mustChange !== false);
  insert('Users', u);
  return u;
}

/* ------------------------------------------------------------------ */
/*  Action registry                                                     */
/* ------------------------------------------------------------------ */
var ACTIONS = {};
function def(name, roles, write, fn) { ACTIONS[name] = { roles: roles, write: write, fn: fn }; }

/* ---- public ------------------------------------------------------ */
def('config', null, false, function () { return publicConfig(); });

def('login', null, false, function (p) {   // no global lock: many students can sign in at the same time
  var username = S(p.username).toLowerCase(), pw = String(p.password || '');
  if (!username || !pw) throw new ApiError('Enter username and password', 'bad');
  var cache = CacheService.getScriptCache(), key = 'fail_' + username.replace(/[^a-z0-9]/g, '_').slice(0, 40);
  var fails = Number(cache.get(key) || 0);
  if (fails >= MAX_FAILS) throw new ApiError('Too many wrong attempts. Try again in ' + Math.round(LOCK_SECONDS / 60) + ' minutes.', 'locked');
  var u = rows('Users').filter(function (x) { return x.username === username; })[0];
  if (!u || hashPw(pw, u.salt) !== u.pass) {
    cache.put(key, String(fails + 1), LOCK_SECONDS);
    throw new ApiError('Wrong username or password', 'login');
  }
  if (!u.active) throw new ApiError('This account is disabled. Contact the school.', 'login');
  cache.remove(key);
  var token = signToken(u), out = pubUser(u);
  var lock = LockService.getScriptLock();            // "last login" is cosmetic: skip it if the server is busy
  if (lock.tryLock(300)) {
    try { delete _cache.Users; var fresh = find('Users', u.id); if (fresh) { fresh.lastLogin = now(); update('Users', fresh); out.lastLogin = fresh.lastLogin; } }
    finally { lock.releaseLock(); }
  }
  return { token: token, user: out, config: publicConfig() };
});

/* ---- every signed-in user --------------------------------------- */
def('me', ALLROLES, false, function (p, u) { return { user: pubUser(u), config: publicConfig() }; });

def('changePassword', ALLROLES, true, function (p, u) {
  var min = u.role === 'student' ? 6 : 8;
  var np = String(p.newPassword || '');
  if (hashPw(String(p.oldPassword || ''), u.salt) !== u.pass) throw new ApiError('Current password is wrong', 'bad');
  if (np.length < min) throw new ApiError('New password must be at least ' + min + ' characters', 'bad');
  if (np === String(p.oldPassword)) throw new ApiError('Choose a different password', 'bad');
  setPassword(u, np, false);
  update('Users', u);
  logEvent(u, 'password.change', u.username);
  return { token: signToken(u), user: pubUser(u) };
});

def('subjects.list', ALLROLES, false, function (p, u) {
  var cls = u.role === 'student' ? u.cls : S(p.cls);
  return where('Subjects', function (s) { return !cls || s.cls === cls; }).sort(function (a, b) { return a.name.localeCompare(b.name); }).map(clean);
});

def('upload', ALLROLES, true, function (p, u) {
  var name = clip(String(p.name || 'file').replace(/[^\w.\- ()]/g, '_'), 80) || 'file';
  var data = String(p.data || '');
  var mime = S(p.mime) || 'application/octet-stream';
  var ok = /^(image\/(jpeg|png|webp|gif)|application\/pdf|text\/plain|application\/(msword|vnd\.openxmlformats-officedocument\.[a-z.]+|vnd\.ms-(excel|powerpoint))|audio\/[\w.+-]+|video\/mp4)$/;
  if (!ok.test(mime)) throw new ApiError('This file type is not allowed', 'bad');
  var limit = u.role === 'student' ? MAX_STUDENT_UPLOAD : MAX_STAFF_UPLOAD;
  if (!data || data.length * 0.75 > limit) throw new ApiError('File too large (max ' + Math.round(limit / 1048576) + ' MB)', 'bad');
  var sub = u.role === 'student' ? 'Submissions' : 'Materials';
  var folder = getFolder(sub);
  var stamp = (u.role === 'student' ? u.username + '_' : '') + Date.now().toString(36) + '_';
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, stamp + name));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return { url: file.getUrl(), id: file.getId(), name: name };
});
function getFolder(sub) {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('FOLDER'), root;
  try { root = rootId ? DriveApp.getFolderById(rootId) : null; } catch (e) { root = null; }
  if (!root) { root = DriveApp.createFolder('VVM LMS Uploads'); props.setProperty('FOLDER', root.getId()); }
  var it = root.getFoldersByName(sub);
  return it.hasNext() ? it.next() : root.createFolder(sub);
}
function clean(o) { var c = {}; Object.keys(o).forEach(function (k) { if (k !== '_row') c[k] = o[k]; }); return c; }

/* ================================================================== */
/*  STUDENT ACTIONS                                                     */
/* ================================================================== */
function annFor(cls) {
  return where('Announcements', function (a) { return a.cls === 'ALL' || a.cls === cls; })
    .sort(function (a, b) { return (b.pinned - a.pinned) || (a.createdAt < b.createdAt ? 1 : -1); }).map(clean);
}
function quizStatus(q) {
  var n = nowMin();
  if (!q.published) return 'draft';
  if (q.openFrom && n < q.openFrom) return 'upcoming';
  if (q.openTill && n > q.openTill) return 'closed';
  return 'open';
}
function attendanceSummary(studentId) {
  var recs = where('Attendance', function (a) { return a.studentId === studentId; });
  var s = { present: 0, absent: 0, late: 0, total: recs.length, pct: null };
  recs.forEach(function (r) { if (r.status === 'P') s.present++; else if (r.status === 'A') s.absent++; else if (r.status === 'L') s.late++; });
  if (s.total) s.pct = Math.round((s.present + s.late) * 1000 / s.total) / 10;
  return s;
}
function mySubs(u) {
  var m = {};
  where('Submissions', function (s) { return s.studentId === u.id; }).forEach(function (s) { m[s.assignmentId] = s; });
  return m;
}
function ttFor(u, day) {
  return where('Timetable', function (t) { return t.cls === u.cls && (t.section === u.section || t.section === '*' || t.section === '') && (!day || t.day === day); })
    .sort(function (a, b) { return a.period - b.period; }).map(clean);
}
function myAttempts(u) {
  var m = {};
  where('Attempts', function (a) { return a.studentId === u.id; }).forEach(function (a) { (m[a.quizId] = m[a.quizId] || []).push(a); });
  return m;
}

def('s.dashboard', STUDENT, false, function (p, u) {
  var subs = mySubs(u), n = nowMin(), att = myAttempts(u);
  var asg = where('Assignments', function (a) { return a.cls === u.cls; });
  var pending = asg.filter(function (a) { return !subs[a.id]; }).sort(function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; });
  var quizzes = where('Quizzes', function (q) { return q.cls === u.cls && quizStatus(q) === 'open'; })
    .filter(function (q) { return (att[q.id] || []).length < (q.maxAttempts || 1) || (att[q.id] || []).some(function (a) { return a.status === 'started'; }); });
  return {
    user: pubUser(u),
    announcements: annFor(u.cls).slice(0, 4),
    pending: pending.slice(0, 6).map(function (a) { a = clean(a); a.overdue = !!(a.due && a.due < n); return a; }),
    pendingCount: pending.length,
    graded: Object.keys(subs).filter(function (k) { return subs[k].marks !== null; }).length,
    quizzes: quizzes.slice(0, 5).map(function (q) { return { id: q.id, title: q.title, subject: q.subject, minutes: q.minutes, openTill: q.openTill }; }),
    quizCount: quizzes.length,
    attendance: attendanceSummary(u.id),
    today: dayName(),
    timetable: ttFor(u, dayName())
  };
});

def('s.materials', STUDENT, false, function (p, u) {
  return where('Materials', function (m) { return m.cls === u.cls; })
    .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).map(clean);
});

def('s.assignments', STUDENT, false, function (p, u) {
  var subs = mySubs(u);
  return where('Assignments', function (a) { return a.cls === u.cls; }).map(function (a) {
    var o = clean(a), s = subs[a.id];
    o.sub = s ? { id: s.id, text: s.text, url: s.url, fileName: s.fileName, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback, late: !!(a.due && s.submittedAt.slice(0, 16) > a.due) } : null;
    return o;
  });
});

def('s.submit', STUDENT, true, function (p, u) {
  var a = find('Assignments', S(p.assignmentId));
  if (!a || a.cls !== u.cls) throw new ApiError('Assignment not found', 'bad');
  var text = clip(p.text, 5000), url = clip(p.url, 500), fileName = clip(p.fileName, 100);
  if (!text && !url) throw new ApiError('Write an answer or attach a file', 'bad');
  if (url && !/^https:\/\//i.test(url)) throw new ApiError('Link must start with https://', 'bad');
  var s = where('Submissions', function (x) { return x.assignmentId === a.id && x.studentId === u.id; })[0];
  if (s && s.marks !== null) throw new ApiError('Already graded - cannot change', 'bad');
  if (s) { s.text = text; s.url = url; s.fileName = fileName; s.submittedAt = now(); update('Submissions', s); }
  else insert('Submissions', { assignmentId: a.id, studentId: u.id, text: text, url: url, fileName: fileName, submittedAt: now(), marks: null, feedback: '', gradedAt: '', gradedBy: '' });
  return { ok: true, submittedAt: now() };
});

def('s.announcements', STUDENT, false, function (p, u) { return annFor(u.cls); });

def('s.quizzes', STUDENT, false, function (p, u) {
  var att = myAttempts(u);
  return where('Quizzes', function (q) { return q.cls === u.cls && q.published; })
    .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; })
    .map(function (q) {
      var mine = att[q.id] || [], done = mine.filter(function (a) { return a.status !== 'started'; });
      var best = null;
      done.forEach(function (a) { if (best === null || a.score > best.score) best = a; });
      return {
        id: q.id, title: q.title, subject: q.subject, minutes: q.minutes, openFrom: q.openFrom, openTill: q.openTill,
        maxAttempts: q.maxAttempts || 1, questionCount: (q.questions || []).length, status: quizStatus(q),
        used: mine.length, inProgress: mine.some(function (a) { return a.status === 'started'; }),
        showAnswers: q.showAnswers,
        best: best ? { id: best.id, score: best.score, total: best.total, submittedAt: best.submittedAt } : null
      };
    });
});

function qForStudent(q, order) {
  return order.map(function (i) { var x = q.questions[i]; return { id: i, t: x.t || 'mcq', q: x.q, o: x.o || [], m: x.m || 1 }; });
}
function seededOrder(n, shuffle, seed) {
  var idx = []; for (var i = 0; i < n; i++) idx.push(i);
  if (!shuffle) return idx;
  var s = 0; for (var k = 0; k < seed.length; k++) s = (s * 31 + seed.charCodeAt(k)) >>> 0;
  for (var j = n - 1; j > 0; j--) { s = (s * 1664525 + 1013904223) >>> 0; var r = s % (j + 1); var t = idx[j]; idx[j] = idx[r]; idx[r] = t; }
  return idx;
}
function scoreQuiz(qs, ans) {
  var score = 0, total = 0;
  qs.forEach(function (q, i) {
    var m = q.m || 1; total += m;
    var a = ans ? ans[i] : null;
    if (a === undefined || a === null || a === '') return;
    if (q.t === 'short') {
      var ok = String(q.a).split('|').map(function (x) { return S(x).toLowerCase(); });
      if (ok.indexOf(S(a).toLowerCase()) >= 0) score += m;
    } else if (Number(a) === Number(q.a)) score += m;
  });
  return { score: Math.round(score * 100) / 100, total: total };
}
function finishAttempt(a, q, ans, late) {
  var r = scoreQuiz(q.questions || [], ans);
  a.answers = ans || {}; a.score = r.score; a.total = r.total; a.submittedAt = Date.now(); a.status = late ? 'late' : 'done';
  update('Attempts', a);
  return r;
}

def('s.quizStart', STUDENT, true, function (p, u) {
  var q = find('Quizzes', S(p.quizId));
  if (!q || q.cls !== u.cls || !q.published) throw new ApiError('Quiz not found', 'bad');
  var mine = where('Attempts', function (a) { return a.quizId === q.id && a.studentId === u.id; });
  var running = mine.filter(function (a) { return a.status === 'started'; })[0];
  var nowMs = Date.now();
  if (running) {
    var endsAt = q.minutes ? running.startedAt + q.minutes * 60000 : 0;
    if (endsAt && nowMs > endsAt + QUIZ_GRACE_SEC * 1000) {   // abandoned and expired: close it
      finishAttempt(running, q, {}, true);
      running = null;
    }
  }
  if (!running) {
    var st = quizStatus(q);
    if (st !== 'open') throw new ApiError(st === 'upcoming' ? 'This quiz has not opened yet' : 'This quiz is closed', 'bad');
    mine = where('Attempts', function (a) { return a.quizId === q.id && a.studentId === u.id; });
    if (mine.length >= (q.maxAttempts || 1)) throw new ApiError('You have used all attempts', 'bad');
    running = insert('Attempts', { quizId: q.id, studentId: u.id, answers: {}, score: null, total: null, startedAt: nowMs, submittedAt: null, status: 'started' });
  }
  var order = seededOrder((q.questions || []).length, q.shuffle, running.id);
  return {
    attemptId: running.id, title: q.title, minutes: q.minutes,
    endsAt: q.minutes ? running.startedAt + q.minutes * 60000 : 0, serverNow: nowMs,
    questions: qForStudent(q, order), saved: running.answers || {}
  };
});

def('s.quizSubmit', STUDENT, true, function (p, u) {
  var a = find('Attempts', S(p.attemptId));
  if (!a || a.studentId !== u.id) throw new ApiError('Attempt not found', 'bad');
  var q = find('Quizzes', a.quizId);
  if (!q) throw new ApiError('Quiz not found', 'bad');
  if (a.status !== 'started') throw new ApiError('This attempt was already submitted', 'bad');
  var late = q.minutes && Date.now() > a.startedAt + q.minutes * 60000 + QUIZ_GRACE_SEC * 1000;
  var ans = (p.answers && typeof p.answers === 'object') ? p.answers : {};
  var clean = {};
  Object.keys(ans).forEach(function (k) { if (/^\d+$/.test(k) && Number(k) < (q.questions || []).length) clean[k] = typeof ans[k] === 'string' ? clip(ans[k], 200) : ans[k]; });
  var r = finishAttempt(a, q, clean, late);
  return { score: r.score, total: r.total, late: !!late, canReview: !!q.showAnswers, attemptId: a.id };
});

def('s.quizReview', STUDENT, false, function (p, u) {
  var a = find('Attempts', S(p.attemptId));
  if (!a || a.studentId !== u.id || a.status === 'started') throw new ApiError('Attempt not found', 'bad');
  var q = find('Quizzes', a.quizId);
  if (!q || !q.showAnswers) throw new ApiError('The teacher has not enabled answer review for this quiz', 'bad');
  return {
    title: q.title, score: a.score, total: a.total,
    questions: (q.questions || []).map(function (x, i) { return { q: x.q, t: x.t || 'mcq', o: x.o || [], a: x.a, e: x.e || '', m: x.m || 1, yours: (a.answers || {})[i] === undefined ? null : a.answers[i] }; })
  };
});

def('s.attendance', STUDENT, false, function (p, u) {
  var recs = where('Attendance', function (a) { return a.studentId === u.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  return { summary: attendanceSummary(u.id), records: recs.slice(0, 120).map(function (r) { return { date: r.date, status: r.status }; }) };
});

def('s.marks', STUDENT, false, function (p, u) {
  var recs = where('Marks', function (m) { return m.studentId === u.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var exams = {}, order = [];
  recs.forEach(function (m) {
    if (!exams[m.exam]) { exams[m.exam] = { exam: m.exam, date: m.date, items: [], got: 0, max: 0 }; order.push(m.exam); }
    var e = exams[m.exam];
    e.items.push({ subject: m.subject, marks: m.marks, max: m.max });
    if (m.marks !== null) { e.got += m.marks; e.max += m.max; }
  });
  return order.map(function (k) { var e = exams[k]; e.pct = e.max ? Math.round(e.got * 1000 / e.max) / 10 : null; return e; });
});

def('s.timetable', STUDENT, false, function (p, u) { return ttFor(u); });

/* ================================================================== */
/*  STAFF ACTIONS                                                       */
/* ================================================================== */
function studentsOf(cls, section, activeOnly) {
  return where('Users', function (x) {
    return x.role === 'student' && (!cls || x.cls === cls) && (!section || x.section === section) && (!activeOnly || x.active);
  }).sort(byRoll);
}
function nameMap() { var m = {}; rows('Users').forEach(function (u) { m[u.id] = u; }); return m; }

/* ---- stats ------------------------------------------------------- */
def('stats', STAFF, false, function (p, u) {
  var users = rows('Users'), students = users.filter(function (x) { return x.role === 'student' && x.active; });
  var byClass = {};
  students.forEach(function (s) { var k = s.cls + (s.section ? '-' + s.section : ''); byClass[k] = (byClass[k] || 0) + 1; });
  var subs = rows('Submissions'), nm = {}, asg = {};
  users.forEach(function (x) { nm[x.id] = x; });
  rows('Assignments').forEach(function (a) { asg[a.id] = a; });
  var pending = subs.filter(function (s) { return s.marks === null; });
  var recent = subs.slice().sort(function (a, b) { return a.submittedAt < b.submittedAt ? 1 : -1; }).slice(0, 8).map(function (s) {
    return { id: s.id, assignmentId: s.assignmentId, student: nm[s.studentId] ? nm[s.studentId].name : '(removed)', cls: nm[s.studentId] ? nm[s.studentId].cls + nm[s.studentId].section : '',
             assignment: asg[s.assignmentId] ? asg[s.assignmentId].title : '(deleted)', at: s.submittedAt, graded: s.marks !== null };
  });
  var t = today(), todays = rows('Attendance').filter(function (a) { return a.date === t; });
  var n = nowMin();
  return {
    students: students.length, teachers: users.filter(function (x) { return x.role === 'teacher' && x.active; }).length,
    byClass: byClass,
    assignments: rows('Assignments').length, activeAssignments: rows('Assignments').filter(function (a) { return !a.due || a.due >= n; }).length,
    pendingGrading: pending.length,
    quizzes: rows('Quizzes').length, openQuizzes: rows('Quizzes').filter(function (q) { return quizStatus(q) === 'open'; }).length,
    materials: rows('Materials').length,
    attendanceToday: { marked: todays.length, present: todays.filter(function (a) { return a.status !== 'A'; }).length },
    recent: recent, today: t
  };
});

/* ---- users ------------------------------------------------------- */
def('users.list', STAFF, false, function (p, u) {
  var q = S(p.q).toLowerCase(), role = S(p.role), cls = S(p.cls), sec = S(p.section);
  if (u.role !== 'admin') role = 'student';             // teachers only see students
  var list = where('Users', function (x) {
    if (role && x.role !== role) return false;
    if (cls && x.cls !== cls) return false;
    if (sec && x.section !== sec) return false;
    if (q && (x.name + ' ' + x.username + ' ' + x.roll).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  list.sort(function (a, b) { return a.role === b.role ? (a.cls === b.cls ? (a.section === b.section ? byRoll(a, b) : a.section.localeCompare(b.section)) : (parseInt(a.cls, 10) || 0) - (parseInt(b.cls, 10) || 0)) : a.role.localeCompare(b.role); });
  return list.map(pubUser);
});

def('users.save', ADMIN, true, function (p, u) {
  var d = p.user || {};
  if (!d.id) {
    var pw = S(d.password) || randomPassword();
    if (pw.length < 6) throw new ApiError('Password must be at least 6 characters', 'bad');
    var nu = createUserRecord(d, pw, true);
    logEvent(u, 'user.create', nu.username + ' (' + nu.role + ')');
    return { user: pubUser(nu), password: pw };
  }
  var x = find('Users', d.id);
  if (!x) throw new ApiError('User not found', 'bad');
  if (d.name !== undefined) x.name = clip(need(d.name, 'Name is required'), 80);
  if (x.role === 'student') {
    if (d.cls !== undefined) x.cls = S(d.cls);
    if (d.section !== undefined) x.section = S(d.section).toUpperCase();
  }
  if (d.roll !== undefined) x.roll = S(d.roll);
  if (d.phone !== undefined) x.phone = clip(d.phone, 20);
  if (d.active !== undefined) {
    if (x.id === u.id && !d.active) throw new ApiError('You cannot disable your own account', 'bad');
    x.active = !!d.active;
  }
  update('Users', x);
  logEvent(u, 'user.update', x.username);
  return { user: pubUser(x) };
});

def('users.bulk', ADMIN, true, function (p, u) {
  var list = p.rows || [], made = [], skipped = [];
  if (!Array.isArray(list) || !list.length) throw new ApiError('No rows', 'bad');
  if (list.length > 60) throw new ApiError('Maximum 60 students per request (the app sends them in batches automatically)', 'bad');
  var taken = {};
  rows('Users').forEach(function (x) { taken[x.username] = true; });
  var records = [];
  list.forEach(function (r, i) {
    try {
      var cls = S(r.cls), sec = S(r.section).toUpperCase(), roll = S(r.roll);
      need(r.name, 'Name missing'); need(cls, 'Class missing');
      var un = S(r.username).toLowerCase().replace(/\s+/g, '') || (cls + sec + (roll.length < 2 ? '0' + roll : roll)).toLowerCase().replace(/\s+/g, '');
      if (!roll && !S(r.username)) throw new ApiError('Roll number missing', 'bad');
      if (!/^[a-z0-9._@-]{3,40}$/.test(un)) throw new ApiError('Bad username ' + un, 'bad');
      if (taken[un]) throw new ApiError('Username exists: ' + un, 'dup');
      taken[un] = true;
      var pw = randomPassword();
      var nu = { id: newId() + i, role: 'student', username: un, name: clip(r.name, 80), cls: cls, section: sec, roll: roll, phone: clip(r.phone, 20), active: true, createdAt: now(), lastLogin: '' };
      setPassword(nu, pw, true);
      records.push(nu);
      made.push({ name: nu.name, cls: cls, section: sec, roll: roll, username: un, password: pw });
    } catch (e) {
      if (e instanceof ApiError) skipped.push({ row: i + 1, name: S(r.name), reason: e.message }); else throw e;
    }
  });
  insertMany('Users', records);
  logEvent(u, 'user.bulk', made.length + ' created, ' + skipped.length + ' skipped');
  return { created: made, skipped: skipped };
});

def('users.reset', ADMIN, true, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x) throw new ApiError('User not found', 'bad');
  var pw = S(p.password) || randomPassword();
  if (pw.length < 6) throw new ApiError('Password must be at least 6 characters', 'bad');
  setPassword(x, pw, true);
  update('Users', x);
  CacheService.getScriptCache().remove('fail_' + x.username.replace(/[^a-z0-9]/g, '_').slice(0, 40));
  logEvent(u, 'user.reset', x.username);
  return { username: x.username, password: pw };
});

def('users.delete', ADMIN, true, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x) throw new ApiError('User not found', 'bad');
  if (x.id === u.id) throw new ApiError('You cannot delete your own account', 'bad');
  if (x.role === 'admin' && rows('Users').filter(function (y) { return y.role === 'admin'; }).length < 2) throw new ApiError('Cannot delete the last admin', 'bad');
  removeRows('Users', [x]);
  logEvent(u, 'user.delete', x.username);
  return { ok: true };
});

def('users.profile', STAFF, false, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x || x.role !== 'student') throw new ApiError('Student not found', 'bad');
  var asg = where('Assignments', function (a) { return a.cls === x.cls; }), subs = {};
  where('Submissions', function (s) { return s.studentId === x.id; }).forEach(function (s) { subs[s.assignmentId] = s; });
  var attempts = where('Attempts', function (a) { return a.studentId === x.id && a.status !== 'started'; });
  var quizzes = {}; rows('Quizzes').forEach(function (q) { quizzes[q.id] = q; });
  var recsMarks = where('Marks', function (m) { return m.studentId === x.id; });
  var got = 0, max = 0; recsMarks.forEach(function (m) { if (m.marks !== null) { got += m.marks; max += m.max; } });
  return {
    user: pubUser(x), attendance: attendanceSummary(x.id),
    assignments: { total: asg.length, submitted: Object.keys(subs).length, graded: Object.keys(subs).filter(function (k) { return subs[k].marks !== null; }).length },
    quizzes: attempts.map(function (a) { return { title: quizzes[a.quizId] ? quizzes[a.quizId].title : '(deleted)', score: a.score, total: a.total, status: a.status }; }),
    marksPct: max ? Math.round(got * 1000 / max) / 10 : null
  };
});

/* ---- generic content tables ------------------------------------- */
function toType(t, k, v) {
  var c = COLS[t].filter(function (x) { return x.k === k; })[0];
  if (!c) return undefined;
  if (c.t === 'n') return v === '' || v === null || v === undefined ? null : Number(v);
  if (c.t === 'b') return !!v;
  if (c.t === 'j') return v;
  return S(v);
}
function checkQuestions(qs) {
  if (!Array.isArray(qs) || !qs.length) throw new ApiError('Add at least one question', 'bad');
  if (qs.length > 150) throw new ApiError('Maximum 150 questions per quiz', 'bad');
  return qs.map(function (q, i) {
    var t = q.t === 'short' ? 'short' : 'mcq';
    var text = clip(q.q, 1000);
    if (!text) throw new ApiError('Question ' + (i + 1) + ' is empty', 'bad');
    var o = { t: t, q: text, m: num(q.m, 1) || 1 };
    if (q.e) o.e = clip(q.e, 600);
    if (t === 'mcq') {
      var opts = (q.o || []).map(function (x) { return clip(x, 300); }).filter(function (x) { return x !== ''; });
      if (opts.length < 2) throw new ApiError('Question ' + (i + 1) + ' needs at least 2 options', 'bad');
      var a = Number(q.a);
      if (!isFinite(a) || a < 0 || a >= opts.length || Math.floor(a) !== a) throw new ApiError('Question ' + (i + 1) + ' has no correct answer selected', 'bad');
      o.o = opts; o.a = a;
    } else {
      o.a = clip(q.a, 300);
      if (!o.a) throw new ApiError('Question ' + (i + 1) + ' needs an accepted answer', 'bad');
    }
    return o;
  });
}
var CONTENT = {
  materials:     { t: 'Materials',     fields: ['cls', 'subject', 'title', 'kind', 'url', 'body'], req: ['cls', 'title'], label: 'Material' },
  assignments:   { t: 'Assignments',   fields: ['cls', 'subject', 'title', 'body', 'due', 'maxMarks', 'url'], req: ['cls', 'title'], label: 'Assignment' },
  quizzes:       { t: 'Quizzes',       fields: ['cls', 'subject', 'title', 'minutes', 'questions', 'openFrom', 'openTill', 'maxAttempts', 'shuffle', 'showAnswers', 'published'], req: ['cls', 'title'], label: 'Quiz' },
  announcements: { t: 'Announcements', fields: ['cls', 'title', 'body', 'pinned'], req: ['cls', 'title'], label: 'Announcement' },
  timetable:     { t: 'Timetable',     fields: ['cls', 'section', 'day', 'period', 'start', 'end', 'subject', 'teacher'], req: ['cls', 'day', 'period'], label: 'Timetable entry' },
  subjects:      { t: 'Subjects',      fields: ['cls', 'name'], req: ['cls', 'name'], label: 'Subject', roles: ADMIN }
};
Object.keys(CONTENT).forEach(function (key) {
  var c = CONTENT[key], roles = c.roles || STAFF;
  if (key !== 'subjects') def(key + '.list', STAFF, false, function (p, u) {
    var cls = S(p.cls);
    var list = where(c.t, function (r) { return !cls || r.cls === cls || r.cls === 'ALL'; });
    if (key === 'assignments') {
      var subs = rows('Submissions');
      list = list.map(function (a) {
        var mine = subs.filter(function (s) { return s.assignmentId === a.id; });
        a = clean(a); a.submitted = mine.length; a.graded = mine.filter(function (s) { return s.marks !== null; }).length; return a;
      });
    } else if (key === 'quizzes') {
      var at = rows('Attempts');
      list = list.map(function (q) { q = clean(q); q.attempts = at.filter(function (a) { return a.quizId === q.id && a.status !== 'started'; }).length; q.status = quizStatus(q); q.questionCount = (q.questions || []).length; return q; });
    } else list = list.map(clean);
    if (key === 'timetable') return list.sort(function (a, b) { return a.period - b.period; });
    return list.sort(function (a, b) { return (a.createdAt || '') < (b.createdAt || '') ? 1 : -1; });
  });
  def(key + '.save', roles, true, function (p, u) {
    var d = p.item || {}, existing = d.id ? find(c.t, d.id) : null;
    if (d.id && !existing) throw new ApiError(c.label + ' not found', 'bad');
    var o = existing || { id: newId(), createdBy: u.id, createdAt: now() };
    c.fields.forEach(function (f) { if (d[f] !== undefined) o[f] = toType(c.t, f, d[f]); });
    c.req.forEach(function (f) { if (!S(o[f]) && o[f] !== 0) throw new ApiError(f + ' is required', 'bad'); });
    if (key === 'quizzes') {
      o.questions = checkQuestions(o.questions);
      o.minutes = Math.max(0, Math.round(num(o.minutes, 0)));
      o.maxAttempts = Math.max(1, Math.round(num(o.maxAttempts, 1)));
    }
    if (key === 'assignments') o.maxMarks = num(o.maxMarks, 10);
    if (key === 'announcements') o.cls = S(o.cls).toUpperCase() === 'ALL' ? 'ALL' : S(o.cls);
    if (key === 'materials') {
      o.kind = ['note', 'pdf', 'video', 'link', 'file'].indexOf(o.kind) >= 0 ? o.kind : 'link';
      if (o.url && !/^https:\/\//i.test(o.url)) throw new ApiError('Link must start with https://', 'bad');
      if (!o.url && !S(o.body)) throw new ApiError('Add a link, a file or some notes', 'bad');
    }
    if (key === 'timetable') { o.section = S(o.section).toUpperCase() || '*'; o.period = Math.round(num(o.period, 1)); }
    if (existing) update(c.t, o); else insert(c.t, o);
    logEvent(u, key + (existing ? '.update' : '.create'), (o.title || o.name || o.day || '') + '');
    return clean(o);
  });
  def(key + '.del', roles, true, function (p, u) {
    var x = find(c.t, S(p.id));
    if (!x) throw new ApiError(c.label + ' not found', 'bad');
    removeRows(c.t, [x]);
    if (key === 'assignments') removeRows('Submissions', where('Submissions', function (s) { return s.assignmentId === x.id; }));
    if (key === 'quizzes') removeRows('Attempts', where('Attempts', function (a) { return a.quizId === x.id; }));
    logEvent(u, key + '.delete', (x.title || x.name || '') + '');
    return { ok: true };
  });
});

/* ---- submissions & grading -------------------------------------- */
def('submissions.list', STAFF, false, function (p, u) {
  var a = find('Assignments', S(p.assignmentId));
  if (!a) throw new ApiError('Assignment not found', 'bad');
  var subs = {};
  where('Submissions', function (s) { return s.assignmentId === a.id; }).forEach(function (s) { subs[s.studentId] = s; });
  return {
    assignment: clean(a),
    students: studentsOf(a.cls, '', true).map(function (st) {
      var s = subs[st.id];
      return { id: st.id, name: st.name, section: st.section, roll: st.roll,
               sub: s ? { id: s.id, text: s.text, url: s.url, fileName: s.fileName, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback, late: !!(a.due && s.submittedAt.slice(0, 16) > a.due) } : null };
    })
  };
});
def('submissions.grade', STAFF, true, function (p, u) {
  var s = find('Submissions', S(p.id));
  if (!s) throw new ApiError('Submission not found', 'bad');
  var a = find('Assignments', s.assignmentId);
  var m = p.marks === '' || p.marks === null || p.marks === undefined ? null : Number(p.marks);
  if (m !== null && (!isFinite(m) || m < 0 || (a && m > a.maxMarks))) throw new ApiError('Marks must be between 0 and ' + (a ? a.maxMarks : 0), 'bad');
  s.marks = m; s.feedback = clip(p.feedback, 1000); s.gradedAt = m === null ? '' : now(); s.gradedBy = m === null ? '' : u.id;
  update('Submissions', s);
  return { ok: true };
});

/* ---- quiz results ------------------------------------------------ */
def('quizzes.results', STAFF, false, function (p, u) {
  var q = find('Quizzes', S(p.quizId));
  if (!q) throw new ApiError('Quiz not found', 'bad');
  var nm = nameMap();
  var list = where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started'; }).map(function (a) {
    var s = nm[a.studentId];
    return { id: a.id, name: s ? s.name : '(removed)', cls: s ? s.cls : '', section: s ? s.section : '', roll: s ? s.roll : '', score: a.score, total: a.total, status: a.status, at: a.submittedAt };
  }).sort(function (a, b) { return b.score - a.score; });
  var sum = 0; list.forEach(function (r) { sum += r.score; });
  return { quiz: { id: q.id, title: q.title, cls: q.cls }, attempts: list, average: list.length ? Math.round(sum * 10 / list.length) / 10 : null,
           total: list.length ? list[0].total : 0, notAttempted: studentsOf(q.cls, '', true).length - new Set(list.map(function (r) { return r.name; })).size };
});

/* ---- attendance -------------------------------------------------- */
def('attendance.get', STAFF, false, function (p, u) {
  var date = S(p.date) || today(), cls = need(p.cls, 'Choose a class'), sec = S(p.section);
  var existing = {};
  where('Attendance', function (a) { return a.date === date && a.cls === cls && (!sec || a.section === sec); }).forEach(function (a) { existing[a.studentId] = a.status; });
  return {
    date: date,
    students: studentsOf(cls, sec, true).map(function (s) { return { id: s.id, name: s.name, roll: s.roll, section: s.section, status: existing[s.id] || '' }; }),
    marked: Object.keys(existing).length > 0
  };
});
def('attendance.save', STAFF, true, function (p, u) {
  var date = need(p.date, 'Date required'), recs = p.records || [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError('Bad date', 'bad');
  var users = nameMap(), have = {};
  where('Attendance', function (a) { return a.date === date; }).forEach(function (a) { have[a.studentId] = a; });
  var upd = [], add = [];
  recs.forEach(function (r) {
    var st = users[r.studentId];
    if (!st || st.role !== 'student' || ['P', 'A', 'L'].indexOf(r.status) < 0) return;
    var ex = have[st.id];
    if (ex) { if (ex.status !== r.status) { ex.status = r.status; ex.markedBy = u.id; upd.push(ex); } }
    else add.push({ date: date, studentId: st.id, status: r.status, cls: st.cls, section: st.section, markedBy: u.id });
  });
  updateMany('Attendance', upd);
  insertMany('Attendance', add);
  return { saved: upd.length + add.length };
});
def('attendance.report', STAFF, false, function (p, u) {
  var cls = need(p.cls, 'Choose a class'), sec = S(p.section), from = S(p.from) || '0000-00-00', to = S(p.to) || '9999-99-99';
  var st = studentsOf(cls, sec, true), rep = {};
  st.forEach(function (s) { rep[s.id] = { id: s.id, name: s.name, roll: s.roll, section: s.section, P: 0, A: 0, L: 0 }; });
  var days = {};
  where('Attendance', function (a) { return a.cls === cls && a.date >= from && a.date <= to && rep[a.studentId]; }).forEach(function (a) { rep[a.studentId][a.status]++; days[a.date] = 1; });
  return { days: Object.keys(days).length, students: st.map(function (s) { var r = rep[s.id], t = r.P + r.A + r.L; r.pct = t ? Math.round((r.P + r.L) * 1000 / t) / 10 : null; return r; }) };
});

/* ---- marks ------------------------------------------------------- */
def('marks.exams', STAFF, false, function (p, u) {
  var cls = S(p.cls), seen = {}, out = [];
  rows('Marks').filter(function (m) { return !cls || m.cls === cls; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (m) { if (!seen[m.exam]) { seen[m.exam] = 1; out.push(m.exam); } });
  return out;
});
def('marks.sheet', STAFF, false, function (p, u) {
  var cls = need(p.cls, 'Choose a class'), sec = S(p.section), exam = need(p.exam, 'Enter the exam name'), subject = need(p.subject, 'Choose a subject');
  var ex = {};
  where('Marks', function (m) { return m.cls === cls && m.exam === exam && m.subject === subject; }).forEach(function (m) { ex[m.studentId] = m; });
  var any = null;
  Object.keys(ex).forEach(function (k) { any = ex[k]; });
  return {
    max: any ? any.max : null, date: any ? any.date : '',
    students: studentsOf(cls, sec, true).map(function (s) { return { id: s.id, name: s.name, roll: s.roll, section: s.section, marks: ex[s.id] ? ex[s.id].marks : null }; })
  };
});
def('marks.save', STAFF, true, function (p, u) {
  var cls = need(p.cls, 'Class required'), exam = clip(need(p.exam, 'Exam name required'), 60), subject = clip(need(p.subject, 'Subject required'), 60);
  var max = Number(p.max), date = S(p.date) || today();
  if (!isFinite(max) || max <= 0) throw new ApiError('Enter the maximum marks', 'bad');
  var have = {};
  where('Marks', function (m) { return m.cls === cls && m.exam === exam && m.subject === subject; }).forEach(function (m) { have[m.studentId] = m; });
  var users = nameMap(), upd = [], add = [];
  (p.records || []).forEach(function (r) {
    var st = users[r.studentId];
    if (!st || st.role !== 'student') return;
    var v = (r.marks === '' || r.marks === null || r.marks === undefined) ? null : Number(r.marks);
    if (v !== null && (!isFinite(v) || v < 0 || v > max)) throw new ApiError('Marks for ' + st.name + ' must be between 0 and ' + max, 'bad');
    var ex = have[st.id];
    if (ex) { if (ex.marks !== v || ex.max !== max || ex.date !== date) { ex.marks = v; ex.max = max; ex.date = date; ex.enteredBy = u.id; upd.push(ex); } }
    else if (v !== null) add.push({ cls: cls, exam: exam, subject: subject, studentId: st.id, marks: v, max: max, date: date, enteredBy: u.id });
  });
  updateMany('Marks', upd);
  insertMany('Marks', add);
  logEvent(u, 'marks.save', cls + ' ' + exam + ' ' + subject);
  return { saved: upd.length + add.length };
});

/* ---- settings ---------------------------------------------------- */
def('settings.get', ADMIN, false, function () { return settings(); });
def('settings.save', ADMIN, true, function (p, u) {
  var d = p.settings || {}, have = {};
  rows('Settings').forEach(function (r) { have[r.key] = r; });
  var upd = [], add = [];
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
    if (d[k] === undefined) return;
    var v = clip(d[k], 300);
    if (have[k]) { have[k].value = v; upd.push(have[k]); } else add.push({ key: k, value: v });
  });
  updateMany('Settings', upd); insertMany('Settings', add);
  logEvent(u, 'settings.save', Object.keys(d).join(','));
  return settings();
});
def('log.list', ADMIN, false, function () { return rows('Log').slice(-100).reverse().map(clean); });
