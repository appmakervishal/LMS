/**
 * ============================================================
 *  VVM LMS  -  Google Apps Script backend  (v2.0.0)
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

var VERSION = '4.0.0';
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
  Users:         'id,role,username,name,cls,section,roll,phone,pass,salt,active:b,mustChange:b,createdAt,lastLogin,guardian,scope,homeroom,teaches,desig',
  Subjects:      'id,cls,name',
  Materials:     'id,cls,subject,title,kind,url,body,createdBy,createdAt',
  Assignments:   'id,cls,subject,title,body,due,maxMarks:n,url,createdBy,createdAt,rubric:j',
  Submissions:   'id,assignmentId,studentId,text,url,fileName,submittedAt,marks:n,feedback,gradedAt,gradedBy,scores:j',
  Quizzes:       'id,cls,subject,title,minutes:n,questions:j,openFrom,openTill,maxAttempts:n,shuffle:b,showAnswers:b,published:b,createdBy,createdAt,cfg:j,updatedAt,updatedBy',
  Attempts:      'id,quizId,studentId,answers:j,score:n,total:n,startedAt:n,submittedAt:n,status,mode,sess,endsAt:n,lastSeen:n,sneak:n,warns:n,detail:j,flags:j,pending:n,late:b,qset:j',
  Announcements: 'id,cls,title,body,pinned:b,createdBy,createdAt',
  Attendance:    'id,date,studentId,status,cls,section,markedBy',
  Marks:         'id,cls,exam,subject,studentId,marks:n,max:n,date,enteredBy',
  Timetable:     'id,cls,section,day,period:n,start,end,subject,teacher',
  Settings:      'key,value',
  QBank:         'id,cls,subject,chapter,level,t,q,o:j,a,e,m:n,img,createdBy,createdAt,d:j,topic,tags,status,src,ver,uses:n,lastUsed,hist:j,updatedAt,updatedBy',
  Doubts:        'id,cls,subject,studentId,title,body,createdAt,status,answer,answeredBy,answeredAt',
  Issues:        'id,title,body,area,severity,status,by,byName,role,createdAt,note,updatedAt',
  SecEvents:     'id,quizId,attemptId,studentId,type,ts:n,sev,desc,sess,warn:b,cid',
  Live:          'id,state,qi:n,qAt:n,qSec:n,updated:n',
  CompPlayers:   'id,quizId,studentId,name,team,joinedAt:n',
  CompAns:       'id,quizId,studentId,qi:n,resp:j,at:n,ms:n,pts:n,ok:b,team',
  Bookmarks:     'id,studentId,ref,at',
  AiTpl:         'id,owner,kind,name,cfg:j,prompt,createdAt,usedAt',
  Log:           'ts,user,action,detail,ref'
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
  classes: '1,2,3,4,5,6,7,8,9,10',
  primaryClasses: '1,2,3,4,5',
  sections: 'A,B,C,D',
  loginHelp: 'Forgot your password? Meet your class teacher.'
};

var ROLES_STAFF = ['admin', 'hm', 'teacher1', 'teacher2', 'developer', 'tester'];
var STAFF = ROLES_STAFF;
var ADMIN = ['admin'];
var STUDENT = ['student'];
var ALLROLES = ROLES_STAFF.concat(['student']);

/* ------------------------------------------------------------------ */
/*  Roles and privileges  (single source of truth: the app reads these) */
/* ------------------------------------------------------------------ */
var ROLE_LABEL = { admin: 'Super Admin', hm: 'HM / AHM', teacher1: 'Teacher (Grade 1)', teacher2: 'Teacher (Grade 2)', developer: 'Developer', tester: 'Tester', student: 'Student' };
var ALLCAPS = ['view', 'users', 'pwreset', 'content', 'qbank', 'notice', 'attendance', 'marks', 'grade', 'doubts', 'timetable', 'subjects',
               'reports', 'analytics', 'export', 'settings', 'log', 'raw', 'monitor', 'issue.add', 'issue.view', 'issue.manage'];
var CAPS = {
  admin:     ['*'],
  hm:        ['view', 'users', 'pwreset', 'content', 'qbank', 'notice', 'attendance', 'marks', 'grade', 'doubts', 'timetable', 'subjects', 'reports', 'analytics', 'export', 'monitor', 'issue.add'],
  teacher1:  ['view', 'pwreset', 'content', 'qbank', 'notice', 'attendance', 'marks', 'grade', 'doubts', 'reports', 'analytics', 'export', 'monitor', 'issue.add'],
  teacher2:  ['view', 'attendance', 'marks', 'grade', 'doubts', 'reports', 'monitor', 'issue.add'],
  developer: ['view', 'reports', 'analytics', 'settings', 'log', 'raw', 'issue.add', 'issue.view', 'issue.manage'],
  tester:    ['view', 'reports', 'analytics', 'issue.add', 'issue.view']
};
var ROLE_INFO = {
  admin: { summary: 'Runs the whole school system.',
    can: ['Everything below, for every class and both compartments', 'Create, edit, disable and delete any account, including HM / AHM, Developers and Testers', 'School settings, audit log, raw data and system health'],
    cannot: [] },
  hm: { summary: 'Heads of the school (HM and AHM). Full control of their own compartment (Primary, Secondary or both, as set by the Super Admin).',
    can: ['Add students and teachers of their compartment, reset passwords, disable accounts', 'Decide each teacher\'s grade (1 or 2), class-teacher classes and subjects', 'Timetable, subjects, notices (school-wide when they cover both compartments)', 'See and manage all content, attendance, marks, question bank and student questions of the compartment', 'Progress reports, Insights and CSV downloads for the compartment'],
    cannot: ['Create or change HM, Super Admin, Developer or Tester accounts', 'Anything in the other compartment', 'School settings, audit log or raw data'] },
  teacher1: { summary: 'Experienced teacher who knows the system. Full control of their own subjects and their own class.',
    can: ['Create, edit and delete materials, homework, quizzes and question-bank items for the classes and subjects given to them', 'Post notices for their classes', 'Grade homework, enter marks and answer student questions for their subjects', 'As class teacher: take attendance, view progress reports, reset passwords of their class students', 'Insights and CSV downloads for their class students', 'AI Question Generator, exams, practice and competitions for their own classes and subjects, with live monitoring and results'],
    cannot: ['Add or delete students or staff', 'Touch other teachers\' subjects or other classes', 'School settings, timetable, audit log'] },
  teacher2: { summary: 'Teacher who is new to the system. A safe, limited set of tools.',
    can: ['See the content of their classes', 'Grade homework and enter marks for their subjects', 'Answer student questions in their subjects', 'As class teacher: take attendance and view progress reports of their class students', 'Watch live exams of their classes (monitoring) and mark written answers'],
    cannot: ['Create, edit or delete materials, homework, quizzes, question bank or notices', 'Reset passwords, add or delete anyone', 'Insights, CSV downloads, settings'] },
  developer: { summary: 'Technical caretaker. Fixes raw data and watches the system; does not run the school day to day.',
    can: ['Raw data tools: view and correct any table (every change is logged, sign-in fields are protected)', 'School settings, audit log, cache refresh and system health', 'Bug reports: see and update them', 'Read-only view of every screen'],
    cannot: ['Edit passwords, usernames or roles, or touch Super Admin accounts', 'Create or delete students, content, marks or attendance from the normal screens'] },
  tester: { summary: 'Tries the system and reports problems. Can look at everything but cannot change anything.',
    can: ['Read-only view of every screen and report', 'Report bugs and follow their status'],
    cannot: ['Change any data', 'See students\' phone numbers or guardian names', 'Download CSV files'] }
};
var COMMON_ACTIONS = { me: 1, changePassword: 1, 'subjects.list': 1, 'roles.info': 1 };
var ACTION_CAP = {
  'stats': 'view', 'users.list': 'view', 'users.profile': 'view', 'users.save': 'users', 'users.bulk': 'users', 'users.reset': 'pwreset', 'users.delete': 'users',
  'submissions.list': 'view', 'submissions.grade': 'grade', 'quizzes.results': 'view',
  'attendance.get': 'view', 'attendance.save': 'attendance', 'attendance.report': 'view',
  'marks.exams': 'view', 'marks.sheet': 'view', 'marks.save': 'marks',
  'settings.get': 'settings', 'settings.save': 'settings', 'log.list': 'log',
  'qbank.list': 'view', 'qbank.save': 'qbank', 'qbank.del': 'qbank', 'qbank.pick': 'content',
  'doubts.list': 'view', 'doubts.answer': 'doubts', 'doubts.del': 'doubts',
  'report.student': 'reports', 'report.class': 'reports', 'analytics.overview': 'analytics', 'export.csv': 'export',
  'upload': 'content|notice',
  'raw.tables': 'raw', 'raw.rows': 'raw', 'raw.update': 'raw', 'raw.insert': 'raw', 'raw.delete': 'raw', 'cache.flush': 'raw', 'health': 'raw',
  'issues.add': 'issue.add', 'issues.list': 'issue.view', 'issues.update': 'issue.manage'
};
function capsOf(u) { var c = CAPS[u.role]; return c ? (c[0] === '*' ? ALLCAPS.slice() : c.slice()) : []; }
function can(u, cap) {
  var c = CAPS[u.role]; if (!c) return false;
  if (c[0] === '*') return true;
  return String(cap).split('|').some(function (x) { return c.indexOf(x) >= 0; });
}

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

var _locked = false;
var MODULES = [                                          // actions live in Exam.gs / Exam2.gs; registered on the first request so the file order does not matter
  function () { if (typeof registerExam_ === 'function') registerExam_(); },
  function () { if (typeof registerExam2_ === 'function') registerExam2_(); }
];
function ensureModules() {
  if (ACTIONS.__ready) return;
  MODULES.forEach(function (m) { m(); });
  ACTIONS.__ready = { roles: null, write: false, fn: function () {} };
}
function withLock(ms, fn) {                              // run fn under the script lock (re-entrant: write actions already hold it)
  if (_locked) return fn();
  var lock = LockService.getScriptLock();
  try { lock.waitLock(ms); } catch (e) { throw new ApiError('The server is busy right now. Please try again in a moment.', 'busy'); }
  _locked = true;
  try { return fn(); } finally { _locked = false; lock.releaseLock(); }
}
function tryLocked(ms, fn) {                             // best effort: skip silently when the lock is busy
  if (_locked) { fn(); return true; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(ms)) return false;
  _locked = true;
  try { fn(); return true; } finally { _locked = false; lock.releaseLock(); }
}
function dispatch(p) {
  _cache = {}; _ss = null; _primary = null; _viewer = null; _scopeC = null; _locked = false;
  ensureModules();
  if (typeof examReset_ === 'function') examReset_();
  var def = ACTIONS[p.action];
  if (!def) throw new ApiError('Unknown action: ' + p.action, 'bad');
  var user = null;
  if (def.roles) {
    user = authUser(p.token);
    if (def.roles.indexOf(user.role) < 0) throw new ApiError('You are not allowed to do this', 'forbidden');
    _viewer = user;
    if (user.role !== 'student' && user.role !== 'admin' && !COMMON_ACTIONS[p.action]) {      // staff roles: every action needs a privilege
      var need_ = ACTION_CAP[p.action];
      if (!need_ || !can(user, need_)) throw new ApiError('Your role (' + (ROLE_LABEL[user.role] || user.role) + ') is not allowed to do this', 'forbidden');
    }
  }
  if (def.write) {
    var lock = LockService.getScriptLock();
    try { lock.waitLock(45000); } catch (e) { throw new ApiError('The server is busy right now. Please try again in a moment.', 'busy'); }
    _locked = true;
    try { return def.fn(p, user); } finally { _locked = false; lock.releaseLock(); }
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

/* Shared table cache (CacheService): a read costs ~1 s on a cold sheet but ~50 ms from cache.
   Each table has a version key; every write bumps it, so stale data is never served.   */
var CACHE_CHUNK = 90000, CACHE_MAX_CHUNKS = 24, CACHE_TTL = 21600;
var NOCACHE = { Log: 1 };
function verTag() { return Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36); }
function tver(t) {
  var c = CacheService.getScriptCache(), v = c.get('v_' + t);
  if (!v) { v = verTag(); c.put('v_' + t, v, CACHE_TTL); }
  return v;
}
function bump(t) { try { CacheService.getScriptCache().put('v_' + t, verTag(), CACHE_TTL); } catch (e) {} }
function cacheLoad(t) {
  try {
    var c = CacheService.getScriptCache(), ver = tver(t), meta = c.get('m_' + t + '_' + ver);
    if (meta === null || meta === undefined) return { ver: ver, data: null, tryPut: true };
    var n = Number(meta);
    if (!n) return { ver: ver, data: null, tryPut: false };      // known to be too large to cache
    var keys = []; for (var i = 0; i < n; i++) keys.push('d_' + t + '_' + ver + '_' + i);
    var got = c.getAll(keys), json = '';
    for (var j = 0; j < n; j++) { var part = got[keys[j]]; if (part === undefined || part === null) return { ver: ver, data: null, tryPut: true }; json += part; }
    return { ver: ver, data: JSON.parse(json), tryPut: false };
  } catch (e) { return { ver: '', data: null, tryPut: false }; }
}
function cacheSave(t, ver, list) {
  try {
    var c = CacheService.getScriptCache(), json = JSON.stringify(list), n = Math.ceil(json.length / CACHE_CHUNK);
    if (n > CACHE_MAX_CHUNKS) { c.put('m_' + t + '_' + ver, '0', CACHE_TTL); return; }
    var put = {};
    for (var i = 0; i < n; i++) put['d_' + t + '_' + ver + '_' + i] = json.substr(i * CACHE_CHUNK, CACHE_CHUNK);
    c.putAll(put, CACHE_TTL);
    c.put('m_' + t + '_' + ver, String(n), CACHE_TTL);
  } catch (e) {}
}
function rows(t) {
  if (_cache[t]) return _cache[t];
  var cl = NOCACHE[t] ? { data: null, tryPut: false } : cacheLoad(t);
  if (cl.data) { _cache[t] = cl.data; return cl.data; }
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
  if (cl.tryPut) cacheSave(t, cl.ver, out);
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
  delete _cache[t]; bump(t);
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
  delete _cache[t]; bump(t);
}
function update(t, o) { updateMany(t, [o]); return o; }
function removeRows(t, list) {
  list.slice().sort(function (a, b) { return b._row - a._row; }).forEach(function (o) { sheet(t).deleteRow(o._row); });
  delete _cache[t]; bump(t);
}
function logEvent(u, action, detail, ref) {
  try { insert('Log', { ts: now(), user: u ? u.username : '-', action: action, detail: clip(detail, 500), ref: ref || '' }); } catch (e) {}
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
    primaryClasses: S(s.primaryClasses).split(',').map(S).filter(Boolean),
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
  Object.keys(SCHEMA).forEach(bump);
  var first = _ss.getSheetByName('Sheet1');
  if (first && _ss.getSheets().length > 1) { try { _ss.deleteSheet(first); } catch (e) {} }
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());

  var have = {};
  rows('Settings').forEach(function (r) { have[r.key] = true; });
  var add = [];
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { if (!have[k]) add.push({ key: k, value: DEFAULT_SETTINGS[k] }); });
  insertMany('Settings', add);
  var oldCls = rows('Settings').filter(function (r) { return r.key === 'classes' && r.value === '6,7,8,9,10'; })[0];
  if (oldCls) { oldCls.value = DEFAULT_SETTINGS.classes; update('Settings', oldCls); }   // v1 -> v2: add Primary classes 1-5

  var moved = 0;                                          // v2 -> v3: the single 'teacher' role became Teacher Grade 1 (same powers until you narrow them)
  rows('Users').forEach(function (x) { if (x.role === 'teacher') { x.role = 'teacher1'; x.homeroom = '*'; x.teaches = '*'; update('Users', x); moved++; } });

  var msg = 'Sheet: ' + _ss.getUrl();
  if (moved) msg += '\n' + moved + ' existing teacher account(s) were upgraded to Teacher (Grade 1) with access to all classes - narrow them in People > Edit.';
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
var _primary = null;
function primarySet() {
  if (_primary) return _primary;
  _primary = {};
  S(settings().primaryClasses).split(',').forEach(function (x) { x = S(x); if (x) _primary[x] = 1; });
  return _primary;
}
function compOf(cls) { return primarySet()[S(cls)] ? 'primary' : 'secondary'; }
function inComp(cls, comp) { return !comp || cls === 'ALL' || compOf(cls) === comp; }
/* ------------------------------------------------------------------ */
/*  Scope: WHICH classes / subjects / students a staff user may touch    */
/*    admin, developer, tester : everything (developer/tester read-only)  */
/*    hm        : every class of their compartment(s)                     */
/*    teacher1/2: homeroom = classes they are class teacher of ("10",     */
/*                "10-A"), teaches = "10:Maths;9:Science";  "*" = all     */
/* ------------------------------------------------------------------ */
var _viewer = null, _scopeC = null;
function parseList(s) { return S(s).split(/[;,]/).map(S).filter(Boolean); }
function uniq(a) { var seen = {}; return a.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; }); }
function scopeOf(u) {
  if (_scopeC && _scopeC.id === u.id && _scopeC.role === u.role) return _scopeC;
  var sc = { id: u.id, role: u.role, all: false, comps: {}, home: [], teach: [], homeAll: false, teachAll: false };
  if (u.role === 'admin' || u.role === 'developer' || u.role === 'tester') sc.all = true;
  else if (u.role === 'hm') {
    var s = S(u.scope).toLowerCase();
    if (s === 'both' || s === 'all') { sc.comps.primary = 1; sc.comps.secondary = 1; }
    else if (s === 'primary' || s === 'secondary') sc.comps[s] = 1;
  } else if (u.role === 'teacher1' || u.role === 'teacher2') {
    parseList(u.homeroom).forEach(function (t) {
      if (t === '*') { sc.homeAll = true; return; }
      var i = t.lastIndexOf('-'); sc.home.push(i > 0 ? { cls: t.slice(0, i), sec: t.slice(i + 1).toUpperCase() } : { cls: t, sec: '' });
    });
    parseList(u.teaches).forEach(function (t) {
      if (t === '*') { sc.teachAll = true; return; }
      var i = t.indexOf(':'); if (i > 0) sc.teach.push({ cls: t.slice(0, i), subj: S(t.slice(i + 1)).toLowerCase(), name: S(t.slice(i + 1)) });
    });
  }
  _scopeC = sc; return sc;
}
function compOK(sc, cls) { return !!sc.comps[compOf(cls)]; }
function classAllowed(u, cls) {                       // may see this class's content
  cls = S(cls); if (cls === 'ALL') return true;
  var sc = scopeOf(u); if (sc.all) return true;
  if (u.role === 'hm') return compOK(sc, cls);
  if (sc.homeAll || sc.teachAll) return true;
  return sc.home.some(function (h) { return h.cls === cls; }) || sc.teach.some(function (t) { return t.cls === cls; });
}
function homeAllowed(u, cls, sec) {                   // class-teacher level: all students of that class / section
  var sc = scopeOf(u); if (sc.all) return true;
  if (u.role === 'hm') return compOK(sc, cls);
  if (sc.homeAll) return true;
  sec = S(sec).toUpperCase();
  return sc.home.some(function (h) { return h.cls === S(cls) && (!h.sec || h.sec === sec); });
}
function canTeach(u, cls, subject) {                  // may create / grade / enter marks for this class + subject
  cls = S(cls);
  var sc = scopeOf(u); if (sc.all) return true;
  if (u.role === 'hm') return compOK(sc, cls);
  if (sc.teachAll) return true;
  subject = S(subject).toLowerCase();
  if (!subject) return sc.homeAll || sc.home.some(function (h) { return h.cls === cls; });
  return sc.teach.some(function (t) { return t.cls === cls && t.subj === subject; });
}
function viewStudent(u, st) {                         // may see this student at all
  var sc = scopeOf(u); if (sc.all) return true;
  if (u.role === 'hm') return compOK(sc, st.cls);
  return homeAllowed(u, st.cls, st.section) || sc.teachAll || sc.teach.some(function (t) { return t.cls === st.cls; });
}
function homeStudent(u, st) { return homeAllowed(u, st.cls, st.section); }
function homeClass(u, cls) { var sc = scopeOf(u); return sc.all || (u.role === 'hm' && compOK(sc, cls)) || sc.homeAll || sc.home.some(function (h) { return h.cls === S(cls); }); }
function doubtVisible(u, d) { return canTeach(u, d.cls, d.subject) || homeClass(u, d.cls); }
function forbid(msg) { return new ApiError(msg || 'You are not allowed to do this', 'forbidden'); }
function scopeInfo(u) {
  var sc = scopeOf(u);
  return { all: sc.all, comps: Object.keys(sc.comps), homeAll: sc.homeAll, teachAll: sc.teachAll,
           home: sc.home.map(function (h) { return h.cls + (h.sec ? '-' + h.sec : ''); }),
           teaches: sc.teach.map(function (t) { return { cls: t.cls, subject: t.name }; }) };
}

function pubUser(u) {
  var hide = !!(_viewer && _viewer.role === 'tester' && u.role === 'student');     // testers never see contact details
  return { id: u.id, role: u.role, username: u.username, name: u.name, cls: u.cls, section: u.section,
           roll: u.roll, phone: hide ? '' : u.phone, guardian: hide ? '' : (u.guardian || ''), comp: u.role === 'student' ? compOf(u.cls) : '',
           scope: u.scope || '', homeroom: u.homeroom || '', teaches: u.teaches || '', desig: u.desig || '',
           active: u.active, mustChange: u.mustChange, lastLogin: u.lastLogin };
}
function selfUser(u) {
  var o = pubUser(u);
  if (u.role !== 'student') { o.caps = capsOf(u); o.label = ROLE_LABEL[u.role]; o.sc = scopeInfo(u); o.creatable = ASSIGNABLE[u.role] || []; }
  return o;
}

function createUserRecord(d, password, mustChange, actor) {
  var role = S(d.role);
  if (ALLROLES.indexOf(role) < 0) throw new ApiError('Invalid role', 'bad');
  var name = clip(need(d.name, 'Name is required'), 80);
  var cls = S(d.cls), section = S(d.section).toUpperCase(), roll = S(d.roll);
  if (role === 'student') need(cls, 'Class is required for a student');
  if (actor && actor.role !== 'admin' && ROLES_STAFF.indexOf(role) >= 0 && !isTeacherRole(role)) throw forbid('Your role cannot create this kind of account');
  var username = S(d.username).toLowerCase().replace(/\s+/g, '');
  if (!username) {
    if (role === 'student' && roll) username = (cls + section + (roll.length < 2 ? '0' + roll : roll)).toLowerCase().replace(/\s+/g, '');
    else throw new ApiError('Username is required', 'bad');
  }
  if (!/^[a-z0-9._@-]{3,40}$/.test(username)) throw new ApiError('Username: 3-40 letters/digits (. _ - @ allowed)', 'bad');
  if (rows('Users').some(function (x) { return x.username === username; })) throw new ApiError('Username already exists: ' + username, 'dup');
  var u = { id: newId(), role: role, username: username, name: name, cls: role === 'student' ? cls : '', section: role === 'student' ? section : '',
            roll: roll, phone: clip(d.phone, 20), guardian: clip(d.guardian, 80), active: true, createdAt: now(), lastLogin: '', scope: '', homeroom: '', teaches: '', desig: '' };
  if (actor) applyStaffFields(u, d, actor);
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
  var token = signToken(u), out = selfUser(u);
  var lock = LockService.getScriptLock();            // "last login" is cosmetic: skip it if the server is busy
  if (lock.tryLock(300)) {
    try { out.lastLogin = touchLogin(u); } catch (e) {} finally { lock.releaseLock(); }
  }
  return { token: token, user: out, config: publicConfig() };
});

/* last-login is written straight into the cell WITHOUT invalidating the Users cache
   (otherwise 500 morning logins would flush the cache 500 times).  Staff screens read
   the Users sheet fresh, so they always see it.                                    */
function colNo(t, k) { for (var i = 0; i < COLS[t].length; i++) if (COLS[t][i].k === k) return i + 1; return 0; }
function touchLogin(u) {
  var sh = sheet('Users'), ts = now();
  if (!u._row || String(sh.getRange(u._row, 1).getValue()) !== u.id) return u.lastLogin;   // row moved: skip
  var cell = sh.getRange(u._row, colNo('Users', 'lastLogin'));
  cell.setNumberFormat('@'); cell.setValue(ts);
  return ts;
}
function rowsFresh(t) { delete _cache[t]; var sh = sheet(t), saved = NOCACHE[t]; NOCACHE[t] = 1; try { return rows(t); } finally { if (!saved) delete NOCACHE[t]; delete _cache[t]; } }

/* ---- every signed-in user --------------------------------------- */
def('me', ALLROLES, false, function (p, u) { return { user: selfUser(u), config: publicConfig() }; });

def('changePassword', ALLROLES, true, function (p, u) {
  var min = u.role === 'student' ? 6 : 8;
  var np = String(p.newPassword || '');
  if (hashPw(String(p.oldPassword || ''), u.salt) !== u.pass) throw new ApiError('Current password is wrong', 'bad');
  if (np.length < min) throw new ApiError('New password must be at least ' + min + ' characters', 'bad');
  if (np === String(p.oldPassword)) throw new ApiError('Choose a different password', 'bad');
  setPassword(u, np, false);
  update('Users', u);
  logEvent(u, 'password.change', u.username);
  return { token: signToken(u), user: selfUser(u) };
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
function emptyAtt() { return { s: { present: 0, absent: 0, late: 0, total: 0, pct: null }, r: [] }; }
function buildAttIndex() {
  var idx = {};
  rows('Users').forEach(function (x) { if (x.role === 'student') idx[x.id] = emptyAtt(); });
  var recs = rows('Attendance').slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  recs.forEach(function (r) {
    var e = idx[r.studentId]; if (!e) return;
    var sm = e.s; sm.total++;
    if (r.status === 'P') sm.present++; else if (r.status === 'A') sm.absent++; else if (r.status === 'L') sm.late++;
    if (e.r.length < 120) e.r.push({ date: r.date, status: r.status });
  });
  Object.keys(idx).forEach(function (k) { var sm = idx[k].s; if (sm.total) sm.pct = Math.round((sm.present + sm.late) * 1000 / sm.total) / 10; });
  return idx;
}
/* Per-student attendance is cached (built for everybody in one pass), because the full
   Attendance sheet grows large (students x school days).                              */
function attFor(studentId) {
  var c, ver, key;
  try { c = CacheService.getScriptCache(); ver = tver('Attendance'); key = 'a_' + ver + '_' + studentId; var hit = c.get(key); if (hit) return JSON.parse(hit); } catch (e) { c = null; }
  var idx = buildAttIndex();
  if (c) {
    try {
      var put = {}, n = 0;
      Object.keys(idx).forEach(function (k) { put['a_' + ver + '_' + k] = JSON.stringify(idx[k]); n++; if (n % 80 === 0) { c.putAll(put, CACHE_TTL); put = {}; } });
      c.putAll(put, CACHE_TTL);
    } catch (e) {}
  }
  return idx[studentId] || emptyAtt();
}
function attendanceSummary(studentId) { return attFor(studentId).s; }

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
    doubts: { answered: where('Doubts', function (d) { return d.studentId === u.id && d.status === 'answered'; }).length },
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
    o.sub = s ? { id: s.id, text: s.text, url: s.url, fileName: s.fileName, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback, scores: s.scores || null, late: !!(a.due && s.submittedAt.slice(0, 16) > a.due) } : null;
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
  else insert('Submissions', { assignmentId: a.id, studentId: u.id, text: text, url: url, fileName: fileName, submittedAt: now(), marks: null, feedback: '', gradedAt: '', gradedBy: '', scores: null });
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

function optPerm(q, i, seed) {                       // per-attempt option order (deterministic from the attempt id)
  var n = (q.questions[i].o || []).length;
  return q.shuffle && (q.questions[i].t || 'mcq') === 'mcq' ? seededOrder(n, true, seed + ':' + i) : null;
}
function qForStudent(q, order, seed) {
  return order.map(function (i) {
    var x = q.questions[i], perm = optPerm(q, i, seed), o = x.o || [];
    if (perm) o = perm.map(function (k) { return x.o[k]; });
    var out = { id: i, t: x.t || 'mcq', q: x.q, o: o, m: x.m || 1 };
    if (x.img) out.img = x.img;
    return out;
  });
}
function toOriginal(q, ans, seed) {                  // shown option number -> stored (original) option number
  var out = {};
  Object.keys(ans).forEach(function (k) {
    var i = Number(k), perm = optPerm(q, i, seed), v = ans[k];
    if (perm && v !== '' && v !== null && isFinite(Number(v)) && perm[Number(v)] !== undefined) v = perm[Number(v)];
    out[k] = v;
  });
  return out;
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
      var ok = (Array.isArray(q.a) ? q.a : String(q.a).split('|')).map(function (x) { return S(x).toLowerCase(); });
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
  if (!legacyOK(q)) throw new ApiError('This quiz needs the new version of the app. Please close and reopen the app (or refresh the page).', 'bad');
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
    questions: qForStudent(q, order, running.id), saved: {}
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
  if (q.shuffle) clean = toOriginal(q, clean, a.id);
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
    questions: (q.questions || []).map(function (x, i) { return { q: x.q, t: x.t || 'mcq', o: x.o || [], a: x.a, e: x.e || '', img: x.img || '', m: x.m || 1, yours: (a.answers || {})[i] === undefined ? null : a.answers[i] }; })
  };
});

def('s.attendance', STUDENT, false, function (p, u) {
  var e = attFor(u.id);
  return { summary: e.s, records: e.r };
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
  var comp = S(p.comp), users = rowsFresh('Users');
  var allStudents = users.filter(function (x) { return x.role === 'student' && x.active && viewStudent(u, x); });
  var students = allStudents.filter(function (x) { return inComp(x.cls, comp); });
  var byClass = {};
  students.forEach(function (s) { var k = s.cls + (s.section ? '-' + s.section : ''); byClass[k] = (byClass[k] || 0) + 1; });
  var nm = {}, asg = {};
  users.forEach(function (x) { nm[x.id] = x; });
  rows('Assignments').forEach(function (a) { asg[a.id] = a; });
  var subs = rows('Submissions').filter(function (s) { var x = nm[s.studentId]; return x && x.role === 'student' && viewStudent(u, x) && inComp(x.cls, comp); });
  var pending = subs.filter(function (s) { return s.marks === null; });
  var recent = subs.slice().sort(function (a, b) { return a.submittedAt < b.submittedAt ? 1 : -1; }).slice(0, 8).map(function (s) {
    return { id: s.id, assignmentId: s.assignmentId, student: nm[s.studentId].name, cls: nm[s.studentId].cls + nm[s.studentId].section,
             assignment: asg[s.assignmentId] ? asg[s.assignmentId].title : '(deleted)', at: s.submittedAt, graded: s.marks !== null };
  });
  var t = today(), todays = rows('Attendance').filter(function (a) { return a.date === t && inComp(a.cls, comp) && classAllowed(u, a.cls); });
  var n = nowMin(), vis = function (c) { return inComp(c, comp) && classAllowed(u, c); };
  var staff = null;
  if (u.role === 'admin') { staff = {}; users.forEach(function (x) { if (x.role !== 'student' && x.active) staff[x.role] = (staff[x.role] || 0) + 1; }); }
  return {
    comp: comp, byComp: { primary: allStudents.filter(function (x) { return compOf(x.cls) === 'primary'; }).length, secondary: allStudents.filter(function (x) { return compOf(x.cls) === 'secondary'; }).length },
    openDoubts: rows('Doubts').filter(function (d) { return d.status !== 'answered' && inComp(d.cls, comp) && doubtVisible(u, d); }).length,
    students: students.length,
    teachers: (u.role === 'admin' || u.role === 'hm') ? users.filter(function (x) { return (x.role === 'teacher1' || x.role === 'teacher2') && x.active; }).length : 0,
    staff: staff,
    byClass: byClass,
    assignments: rows('Assignments').filter(function (a) { return vis(a.cls); }).length, activeAssignments: rows('Assignments').filter(function (a) { return vis(a.cls) && (!a.due || a.due >= n); }).length,
    pendingGrading: pending.length,
    quizzes: rows('Quizzes').filter(function (q) { return vis(q.cls); }).length, openQuizzes: rows('Quizzes').filter(function (q) { return vis(q.cls) && quizStatus(q) === 'open'; }).length,
    materials: rows('Materials').filter(function (m) { return vis(m.cls); }).length,
    attendanceToday: { marked: todays.length, present: todays.filter(function (a) { return a.status !== 'A'; }).length },
    recent: recent, today: t
  };
});

/* ---- users ------------------------------------------------------- */
var ASSIGNABLE = { admin: ALLROLES, hm: ['student', 'teacher1', 'teacher2'] };
function isTeacherRole(r) { return r === 'teacher1' || r === 'teacher2'; }
function teacherClasses(t) {                         // classes a teacher is attached to; star = unrestricted
  var out = [], star = false;
  parseList(t.homeroom).forEach(function (x) { if (x === '*') star = true; else out.push(x.split('-')[0]); });
  parseList(t.teaches).forEach(function (x) { if (x === '*') star = true; else out.push(x.split(':')[0]); });
  return { star: star, list: uniq(out) };
}
function canManage(actor, x) {                        // may actor edit / disable / delete this account?
  if (actor.role === 'admin') return true;
  if (actor.role !== 'hm') return false;
  var sc = scopeOf(actor);
  if (x.role === 'student') return compOK(sc, x.cls);
  if (isTeacherRole(x.role)) { var tc = teacherClasses(x); return !tc.star && tc.list.every(function (c) { return compOK(sc, c); }); }
  return false;
}
function normHome(s, actor) {
  var out = [], star = false;
  parseList(s).forEach(function (t) {
    if (t === '*') { star = true; return; }
    var m = /^([A-Za-z0-9]{1,6})(?:-([A-Za-z]))?$/.exec(t);
    if (!m) throw new ApiError('Class-teacher entry "' + t + '" is not valid. Write 10 or 10-A', 'bad');
    out.push(m[1] + (m[2] ? '-' + m[2].toUpperCase() : ''));
  });
  if (star) { if (actor.role !== 'admin') throw forbid('Only the Super Admin can give access to all classes'); return '*'; }
  return uniq(out).join(';');
}
function normTeach(s, actor) {
  var out = [], star = false;
  parseList(s).forEach(function (t) {
    if (t === '*') { star = true; return; }
    var m = /^([A-Za-z0-9]{1,6}):\s*(.{1,60})$/.exec(t);
    if (!m) throw new ApiError('Subject entry "' + t + '" is not valid. Write 10:Maths', 'bad');
    out.push(m[1] + ':' + S(m[2]));
  });
  if (star) { if (actor.role !== 'admin') throw forbid('Only the Super Admin can give access to all subjects'); return '*'; }
  return uniq(out).join(';');
}
function applyStaffFields(rec, d, actor) {
  if (rec.role === 'hm') {
    if (d.scope !== undefined) {
      if (actor.role !== 'admin') throw forbid('Only the Super Admin can choose an HM\'s compartment');
      var s = S(d.scope).toLowerCase();
      if (['primary', 'secondary', 'both'].indexOf(s) < 0) throw new ApiError('Choose the compartment for the HM / AHM', 'bad');
      rec.scope = s;
    }
    if (d.desig !== undefined) rec.desig = clip(d.desig, 30);
    if (!rec.scope) throw new ApiError('Choose the compartment for the HM / AHM', 'bad');
  }
  if (isTeacherRole(rec.role)) {
    var sc = scopeOf(actor);
    var chk = function (str, sep) {
      if (actor.role !== 'hm') return;
      parseList(str).forEach(function (t) { var c = t.split(sep)[0]; if (!compOK(sc, c)) throw forbid('You can only assign classes of your own compartment (class ' + c + ')'); });
    };
    if (d.homeroom !== undefined) { rec.homeroom = normHome(d.homeroom, actor); chk(rec.homeroom, '-'); }
    if (d.teaches !== undefined) { rec.teaches = normTeach(d.teaches, actor); chk(rec.teaches, ':'); }
  }
}
function visibleToStaff(u, x) {
  if (x.role === 'student') return viewStudent(u, x);
  if (u.role === 'admin' || u.role === 'developer' || u.role === 'tester') return true;
  return u.role === 'hm' && isTeacherRole(x.role);
}
def('users.list', STAFF, false, function (p, u) {
  var q = S(p.q).toLowerCase(), role = S(p.role), cls = S(p.cls), sec = S(p.section), comp = S(p.comp);
  if (isTeacherRole(u.role)) role = 'student';                 // teachers only ever see students
  var list = rowsFresh('Users').filter(function (x) {
    if (!visibleToStaff(u, x)) return false;
    if (role === 'staff') { if (x.role === 'student') return false; } else if (role && x.role !== role) return false;
    if (cls && x.cls !== cls) return false;
    if (sec && x.section !== sec) return false;
    if (comp && x.role === 'student' && compOf(x.cls) !== comp) return false;
    if (comp && x.role !== 'student') return false;
    if (q && (x.name + ' ' + x.username + ' ' + x.roll).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  list.sort(function (a, b) {
    if (a.role !== b.role) return ROLES_STAFF.concat(['student']).indexOf(a.role) - ROLES_STAFF.concat(['student']).indexOf(b.role);
    var ca = parseInt(a.cls, 10) || 0, cb = parseInt(b.cls, 10) || 0;
    if (ca !== cb) return ca - cb;
    if (a.section !== b.section) return a.section.localeCompare(b.section);
    return byRoll(a, b);
  });
  if (p.limit) {                                          // paged: { items, total }
    var off = Math.max(0, num(p.offset, 0)), lim = Math.min(300, Math.max(1, num(p.limit, 100)));
    return { items: list.slice(off, off + lim).map(pubUser), total: list.length, offset: off };
  }
  return list.map(pubUser);
});

def('users.save', STAFF, true, function (p, u) {
  var d = p.user || {}, sc = scopeOf(u);
  if (!d.id) {
    var role = S(d.role) || 'student';
    if (ALLROLES.indexOf(role) < 0) throw new ApiError('Invalid role', 'bad');
    if ((ASSIGNABLE[u.role] || []).indexOf(role) < 0) throw forbid('Your role cannot create ' + (ROLE_LABEL[role] || role) + ' accounts');
    if (role === 'student' && u.role === 'hm' && !compOK(sc, S(d.cls))) throw forbid('You can only add students of your own compartment');
    var pw = S(d.password) || randomPassword();
    if (pw.length < 6) throw new ApiError('Password must be at least 6 characters', 'bad');
    var nu = createUserRecord(d, pw, true, u);
    logEvent(u, 'user.create', nu.username + ' (' + nu.role + ')');
    return { user: pubUser(nu), password: pw };
  }
  var x = find('Users', d.id), self = !!x && x.id === u.id;
  if (!x) throw new ApiError('User not found', 'bad');
  if (!canManage(u, x)) throw forbid('You cannot change this account. Ask the ' + (u.role === 'hm' ? 'Super Admin' : 'HM or Super Admin'));
  if (d.name !== undefined) x.name = clip(need(d.name, 'Name is required'), 80);
  if (x.role === 'student') {
    if (d.cls !== undefined) { if (u.role === 'hm' && !compOK(sc, S(d.cls))) throw forbid('You can only move students within your own compartment'); x.cls = S(d.cls); }
    if (d.section !== undefined) x.section = S(d.section).toUpperCase();
  }
  if (d.roll !== undefined) x.roll = S(d.roll);
  if (d.phone !== undefined) x.phone = clip(d.phone, 20);
  if (d.guardian !== undefined) x.guardian = clip(d.guardian, 80);
  if (d.role !== undefined && S(d.role) !== x.role) {
    var nr = S(d.role);
    if (self) throw new ApiError('You cannot change your own role', 'bad');
    if (ALLROLES.indexOf(nr) < 0) throw new ApiError('Invalid role', 'bad');
    if (u.role === 'hm') {
      if (!(isTeacherRole(nr) && isTeacherRole(x.role))) throw forbid('You can only switch a teacher between Grade 1 and Grade 2');
    } else if ((nr === 'student') !== (x.role === 'student')) throw new ApiError('A student account cannot become a staff account (or the reverse). Create a new account instead.', 'bad');
    if (x.role === 'admin' && rows('Users').filter(function (y) { return y.role === 'admin'; }).length < 2) throw new ApiError('Cannot demote the last Super Admin', 'bad');
    x.role = nr;
  }
  if (!self) applyStaffFields(x, d, u);
  if (x.role !== 'hm') { x.scope = ''; x.desig = ''; }
  if (!isTeacherRole(x.role)) { x.homeroom = ''; x.teaches = ''; }
  if (d.active !== undefined) {
    if (self && !d.active) throw new ApiError('You cannot disable your own account', 'bad');
    x.active = !!d.active;
  }
  update('Users', x);
  logEvent(u, 'user.update', x.username + ' (' + x.role + ')');
  return { user: pubUser(x) };
});

def('users.bulk', STAFF, true, function (p, u) {
  var list = p.rows || [], made = [], skipped = [], sc = scopeOf(u);
  if (!Array.isArray(list) || !list.length) throw new ApiError('No rows', 'bad');
  if (list.length > 60) throw new ApiError('Maximum 60 students per request (the app sends them in batches automatically)', 'bad');
  var taken = {};
  rows('Users').forEach(function (x) { taken[x.username] = true; });
  var records = [];
  list.forEach(function (r, i) {
    try {
      var cls = S(r.cls), sec = S(r.section).toUpperCase(), roll = S(r.roll);
      need(r.name, 'Name missing'); need(cls, 'Class missing');
      if (u.role === 'hm' && !compOK(sc, cls)) throw new ApiError('Class ' + cls + ' is not in your compartment', 'forbidden');
      var un = S(r.username).toLowerCase().replace(/\s+/g, '') || (cls + sec + (roll.length < 2 ? '0' + roll : roll)).toLowerCase().replace(/\s+/g, '');
      if (!roll && !S(r.username)) throw new ApiError('Roll number missing', 'bad');
      if (!/^[a-z0-9._@-]{3,40}$/.test(un)) throw new ApiError('Bad username ' + un, 'bad');
      if (taken[un]) throw new ApiError('Username exists: ' + un, 'dup');
      taken[un] = true;
      var pw = randomPassword();
      var nu = { id: newId() + i, role: 'student', username: un, name: clip(r.name, 80), cls: cls, section: sec, roll: roll, phone: clip(r.phone, 20), guardian: clip(r.guardian, 80), active: true, createdAt: now(), lastLogin: '', scope: '', homeroom: '', teaches: '', desig: '' };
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

def('users.reset', STAFF, true, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x) throw new ApiError('User not found', 'bad');
  var ok = u.role === 'admin' || (u.role === 'hm' && canManage(u, x)) || (u.role === 'teacher1' && x.role === 'student' && homeAllowed(u, x.cls, x.section));
  if (!ok) throw forbid(u.role === 'teacher1' ? 'You can reset passwords only for the students of your own class' : 'You cannot reset this account\'s password');
  var pw = S(p.password) || randomPassword();
  if (pw.length < 6) throw new ApiError('Password must be at least 6 characters', 'bad');
  setPassword(x, pw, true);
  update('Users', x);
  CacheService.getScriptCache().remove('fail_' + x.username.replace(/[^a-z0-9]/g, '_').slice(0, 40));
  logEvent(u, 'user.reset', x.username);
  return { username: x.username, password: pw };
});

def('users.delete', STAFF, true, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x) throw new ApiError('User not found', 'bad');
  if (x.id === u.id) throw new ApiError('You cannot delete your own account', 'bad');
  if (!canManage(u, x)) throw forbid('You cannot delete this account');
  if (x.role === 'admin' && rows('Users').filter(function (y) { return y.role === 'admin'; }).length < 2) throw new ApiError('Cannot delete the last Super Admin', 'bad');
  removeRows('Users', [x]);
  logEvent(u, 'user.delete', x.username);
  return { ok: true };
});

def('users.profile', STAFF, false, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x || x.role !== 'student') throw new ApiError('Student not found', 'bad');
  if (!viewStudent(u, x)) throw forbid('This student is not in your classes');
  var asg = where('Assignments', function (a) { return a.cls === x.cls; }), subs = {};
  where('Submissions', function (s) { return s.studentId === x.id; }).forEach(function (s) { subs[s.assignmentId] = s; });
  var attempts = where('Attempts', function (a) { return a.studentId === x.id && a.status !== 'started' && isFormal(a); });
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
    if (q.img) { o.img = clip(q.img, 400); if (!/^https:\/\//i.test(o.img)) throw new ApiError('Question ' + (i + 1) + ': picture link must start with https://', 'bad'); }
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
  assignments:   { t: 'Assignments',   fields: ['cls', 'subject', 'title', 'body', 'due', 'maxMarks', 'url', 'rubric'], req: ['cls', 'title'], label: 'Assignment' },
  quizzes:       { t: 'Quizzes',       fields: ['cls', 'subject', 'title', 'minutes', 'questions', 'openFrom', 'openTill', 'maxAttempts', 'shuffle', 'showAnswers', 'published', 'cfg'], req: ['cls', 'title'], label: 'Quiz' },
  announcements: { t: 'Announcements', fields: ['cls', 'title', 'body', 'pinned'], req: ['cls', 'title'], label: 'Announcement' },
  timetable:     { t: 'Timetable',     fields: ['cls', 'section', 'day', 'period', 'start', 'end', 'subject', 'teacher'], req: ['cls', 'day', 'period'], label: 'Timetable entry' },
  subjects:      { t: 'Subjects',      fields: ['cls', 'name'], req: ['cls', 'name'], label: 'Subject' }
};
var WRITE_CAP = { materials: 'content', assignments: 'content', quizzes: 'content', announcements: 'notice', timetable: 'timetable', subjects: 'subjects' };
function gateOK(key, u, cls, subject) {
  cls = S(cls);
  if (key === 'announcements') {
    if (cls.toUpperCase() === 'ALL') { var sc = scopeOf(u); return u.role === 'admin' || (u.role === 'hm' && !!sc.comps.primary && !!sc.comps.secondary); }
    return classAllowed(u, cls);
  }
  if (key === 'timetable' || key === 'subjects') return u.role === 'admin' || (u.role === 'hm' && compOK(scopeOf(u), cls));
  return canTeach(u, cls, subject);
}
function gateContent(key, u, cls, subject) {
  if (!gateOK(key, u, cls, subject)) throw forbid(key === 'announcements' ? 'You can post notices only for your own classes' : 'You can change this only for the classes and subjects given to you');
}
Object.keys(CONTENT).forEach(function (key) {
  var c = CONTENT[key], wcap = WRITE_CAP[key];
  if (key !== 'subjects') ACTION_CAP[key + '.list'] = 'view';
  ACTION_CAP[key + '.save'] = wcap; ACTION_CAP[key + '.del'] = wcap;
  if (key !== 'subjects') def(key + '.list', STAFF, false, function (p, u) {
    var cls = S(p.cls), mayWrite = can(u, wcap);
    var list = where(c.t, function (r) { return (!cls || r.cls === cls || r.cls === 'ALL') && classAllowed(u, r.cls); });
    var tag = function (o, r) { o.canEdit = mayWrite && gateOK(key, u, r.cls, r.subject); return o; };
    if (key === 'assignments') {
      var subs = rows('Submissions');
      list = list.map(function (a) {
        var mine = subs.filter(function (s) { return s.assignmentId === a.id; });
        var o = clean(a); o.submitted = mine.length; o.graded = mine.filter(function (s) { return s.marks !== null; }).length; return tag(o, a);
      });
    } else if (key === 'quizzes') {
      var cnt = {}; rows('Attempts').forEach(function (a) { if (a.status !== 'started') cnt[a.quizId] = (cnt[a.quizId] || 0) + 1; });
      list = list.map(function (q) { var o = quizOut(q, u, !p.full); o.attempts = cnt[q.id] || 0; return tag(o, q); });
    } else list = list.map(function (r) { return tag(clean(r), r); });
    if (key === 'timetable') return list.sort(function (a, b) { return a.period - b.period; });
    return list.sort(function (a, b) { return (a.createdAt || '') < (b.createdAt || '') ? 1 : -1; });
  });
  def(key + '.save', STAFF, true, function (p, u) {
    var d = p.item || {}, existing = d.id ? find(c.t, d.id) : null;
    if (d.id && !existing) throw new ApiError(c.label + ' not found', 'bad');
    if (existing) gateContent(key, u, existing.cls, existing.subject);
    var snap = existing && key === 'quizzes' ? JSON.parse(JSON.stringify(existing)) : existing;   // the row object is edited in place below
    var o = existing || { id: newId(), createdBy: u.id, createdAt: now() };
    c.fields.forEach(function (f) { if (d[f] !== undefined) o[f] = toType(c.t, f, d[f]); });
    c.req.forEach(function (f) { if (!S(o[f]) && o[f] !== 0) throw new ApiError(f + ' is required', 'bad'); });
    if (key === 'announcements') o.cls = S(o.cls).toUpperCase() === 'ALL' ? 'ALL' : S(o.cls);
    gateContent(key, u, o.cls, o.subject);
    if (key === 'quizzes') prepQuiz(o, snap, u, d);
    if (key === 'assignments') {
      o.maxMarks = num(o.maxMarks, 10);
      var rb = Array.isArray(o.rubric) ? o.rubric : [];
      rb = rb.map(function (r) { return { c: clip(r.c, 60), m: Math.round(num(r.m, 0) * 100) / 100 }; }).filter(function (r) { return r.c && r.m > 0; }).slice(0, 8);
      o.rubric = rb.length ? rb : null;
      if (o.rubric) o.maxMarks = Math.round(rb.reduce(function (t, r) { return t + r.m; }, 0) * 100) / 100;
    }
    if (key === 'materials') {
      o.kind = ['note', 'pdf', 'video', 'link', 'file'].indexOf(o.kind) >= 0 ? o.kind : 'link';
      if (o.url && !/^https:\/\//i.test(o.url)) throw new ApiError('Link must start with https://', 'bad');
      if (!o.url && !S(o.body)) throw new ApiError('Add a link, a file or some notes', 'bad');
    }
    if (key === 'timetable') { o.section = S(o.section).toUpperCase() || '*'; o.period = Math.round(num(o.period, 1)); }
    if (existing) update(c.t, o); else insert(c.t, o);
    if (key === 'quizzes') quizSaved(o, snap, u);
    else logEvent(u, key + (existing ? '.update' : '.create'), (o.title || o.name || o.day || '') + '');
    return key === 'quizzes' ? quizOut(o, u) : clean(o);
  });
  def(key + '.del', STAFF, true, function (p, u) {
    var x = find(c.t, S(p.id));
    if (!x) throw new ApiError(c.label + ' not found', 'bad');
    gateContent(key, u, x.cls, x.subject);
    removeRows(c.t, [x]);
    if (key === 'assignments') removeRows('Submissions', where('Submissions', function (s) { return s.assignmentId === x.id; }));
    if (key === 'quizzes') quizDeleted(x, u);
    else logEvent(u, key + '.delete', (x.title || x.name || '') + '');
    return { ok: true };
  });
});

/* ---- submissions & grading -------------------------------------- */
def('submissions.list', STAFF, false, function (p, u) {
  var a = find('Assignments', S(p.assignmentId));
  if (!a) throw new ApiError('Assignment not found', 'bad');
  if (!classAllowed(u, a.cls)) throw forbid('This homework is not in your classes');
  var subs = {};
  where('Submissions', function (s) { return s.assignmentId === a.id; }).forEach(function (s) { subs[s.studentId] = s; });
  var out = clean(a); out.canGrade = can(u, 'grade') && canTeach(u, a.cls, a.subject);
  return {
    assignment: out,
    students: studentsOf(a.cls, '', true).filter(function (st) { return viewStudent(u, st); }).map(function (st) {
      var s = subs[st.id];
      return { id: st.id, name: st.name, section: st.section, roll: st.roll,
               sub: s ? { id: s.id, text: s.text, url: s.url, fileName: s.fileName, submittedAt: s.submittedAt, marks: s.marks, feedback: s.feedback, scores: s.scores || null, late: !!(a.due && s.submittedAt.slice(0, 16) > a.due) } : null };
    })
  };
});
def('submissions.grade', STAFF, true, function (p, u) {
  var s = find('Submissions', S(p.id));
  if (!s) throw new ApiError('Submission not found', 'bad');
  var a = find('Assignments', s.assignmentId);
  if (!a || !canTeach(u, a.cls, a.subject)) throw forbid('You can grade only the homework of your own subjects');
  var m = p.marks === '' || p.marks === null || p.marks === undefined ? null : Number(p.marks);
  if (m !== null && (!isFinite(m) || m < 0 || (a && m > a.maxMarks))) throw new ApiError('Marks must be between 0 and ' + (a ? a.maxMarks : 0), 'bad');
  var sc = null;
  if (a && a.rubric && a.rubric.length && Array.isArray(p.scores)) {
    sc = a.rubric.map(function (r, i) {
      var v = p.scores[i]; if (v === '' || v === null || v === undefined) return null;
      v = Number(v); if (!isFinite(v) || v < 0 || v > r.m) throw new ApiError('"' + r.c + '" must be between 0 and ' + r.m, 'bad');
      return v;
    });
    if (sc.some(function (v) { return v !== null; })) m = Math.round(sc.reduce(function (t, v) { return t + (v || 0); }, 0) * 100) / 100; else { sc = null; }
  }
  s.scores = sc;
  s.marks = m; s.feedback = clip(p.feedback, 1000); s.gradedAt = m === null ? '' : now(); s.gradedBy = m === null ? '' : u.id;
  update('Submissions', s);
  return { ok: true };
});

/* ---- quiz results ------------------------------------------------ */
def('quizzes.results', STAFF, false, function (p, u) {
  var q = find('Quizzes', S(p.quizId));
  if (!q) throw new ApiError('Quiz not found', 'bad');
  if (!classAllowed(u, q.cls)) throw forbid('This quiz is not in your classes');
  var nm = nameMap();
  var list = where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started' && nm[a.studentId] && viewStudent(u, nm[a.studentId]); }).map(function (a) {
    var s = nm[a.studentId];
    return { id: a.id, name: s.name, cls: s.cls, section: s.section, roll: s.roll, score: a.score, total: a.total, status: a.status, at: a.submittedAt };
  }).sort(function (a, b) { return b.score - a.score; });
  var sum = 0; list.forEach(function (r) { sum += r.score; });
  return { quiz: { id: q.id, title: q.title, cls: q.cls }, attempts: list, average: list.length ? Math.round(sum * 10 / list.length) / 10 : null,
           total: list.length ? list[0].total : 0, notAttempted: studentsOf(q.cls, '', true).filter(function (s) { return viewStudent(u, s); }).length - new Set(list.map(function (r) { return r.name; })).size };
});

/* ---- attendance (class teacher / HM / admin) ----------------------- */
function homeStudents(u, cls, sec) {
  var all = studentsOf(cls, sec, true), mine = all.filter(function (s) { return homeStudent(u, s); });
  if (all.length && !mine.length) throw forbid('Only the class teacher can see attendance for this class');
  return mine;
}
def('attendance.get', STAFF, false, function (p, u) {
  var date = S(p.date) || today(), cls = need(p.cls, 'Choose a class'), sec = S(p.section);
  var existing = {}, st = homeStudents(u, cls, sec);
  where('Attendance', function (a) { return a.date === date && a.cls === cls && (!sec || a.section === sec); }).forEach(function (a) { existing[a.studentId] = a.status; });
  return {
    date: date, canEdit: can(u, 'attendance'),
    students: st.map(function (s) { return { id: s.id, name: s.name, roll: s.roll, section: s.section, status: existing[s.id] || '' }; }),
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
    if (!homeStudent(u, st)) throw forbid('You can take attendance only for your own class');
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
  var st = homeStudents(u, cls, sec), rep = {};
  st.forEach(function (s) { rep[s.id] = { id: s.id, name: s.name, roll: s.roll, section: s.section, P: 0, A: 0, L: 0 }; });
  var days = {};
  where('Attendance', function (a) { return a.cls === cls && a.date >= from && a.date <= to && rep[a.studentId]; }).forEach(function (a) { rep[a.studentId][a.status]++; days[a.date] = 1; });
  return { days: Object.keys(days).length, students: st.map(function (s) { var r = rep[s.id], t = r.P + r.A + r.L; r.pct = t ? Math.round((r.P + r.L) * 1000 / t) / 10 : null; return r; }) };
});

/* ---- marks (subject teacher / class teacher view) ------------------- */
function marksView(u, cls, subject) { return canTeach(u, cls, subject) || homeClass(u, cls); }
def('marks.exams', STAFF, false, function (p, u) {
  var cls = S(p.cls), seen = {}, out = [];
  rows('Marks').filter(function (m) { return (!cls || m.cls === cls) && classAllowed(u, m.cls); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (m) { if (!seen[m.exam]) { seen[m.exam] = 1; out.push(m.exam); } });
  return out;
});
def('marks.sheet', STAFF, false, function (p, u) {
  var cls = need(p.cls, 'Choose a class'), sec = S(p.section), exam = need(p.exam, 'Enter the exam name'), subject = need(p.subject, 'Choose a subject');
  if (!marksView(u, cls, subject)) throw forbid('You can see marks only for your own subjects and class');
  var ex = {};
  where('Marks', function (m) { return m.cls === cls && m.exam === exam && m.subject === subject; }).forEach(function (m) { ex[m.studentId] = m; });
  var any = null;
  Object.keys(ex).forEach(function (k) { any = ex[k]; });
  return {
    max: any ? any.max : null, date: any ? any.date : '', canEdit: can(u, 'marks') && canTeach(u, cls, subject),
    students: studentsOf(cls, sec, true).filter(function (s) { return viewStudent(u, s); }).map(function (s) { return { id: s.id, name: s.name, roll: s.roll, section: s.section, marks: ex[s.id] ? ex[s.id].marks : null }; })
  };
});
def('marks.save', STAFF, true, function (p, u) {
  var cls = need(p.cls, 'Class required'), exam = clip(need(p.exam, 'Exam name required'), 60), subject = clip(need(p.subject, 'Subject required'), 60);
  if (!canTeach(u, cls, subject)) throw forbid('You can enter marks only for your own subjects');
  var max = Number(p.max), date = S(p.date) || today();
  if (!isFinite(max) || max <= 0) throw new ApiError('Enter the maximum marks', 'bad');
  var have = {};
  where('Marks', function (m) { return m.cls === cls && m.exam === exam && m.subject === subject; }).forEach(function (m) { have[m.studentId] = m; });
  var users = nameMap(), upd = [], add = [];
  (p.records || []).forEach(function (r) {
    var st = users[r.studentId];
    if (!st || st.role !== 'student' || st.cls !== cls) return;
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
def('settings.get', STAFF, false, function () { return settings(); });
def('settings.save', STAFF, true, function (p, u) {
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
def('log.list', STAFF, false, function () { return rows('Log').slice(-100).reverse().map(clean); });


/* ================================================================== */
/*  QUESTION BANK  (staff)                                              */
/* ================================================================== */
var LEVELS = ['easy', 'medium', 'hard'];
function bankItem(q) { var c = clean(q); return c; }
function bankFilter(p) {
  var cls = S(p.cls), subject = S(p.subject).toLowerCase(), level = S(p.level), text = S(p.q).toLowerCase();
  var chapters = Array.isArray(p.chapters) ? p.chapters.map(S) : (S(p.chapter) ? [S(p.chapter)] : []);
  return where('QBank', function (x) {
    if (cls && x.cls !== cls) return false;
    if (subject && x.subject.toLowerCase() !== subject) return false;
    if (level && x.level !== level) return false;
    if (chapters.length && chapters.indexOf(x.chapter) < 0) return false;
    if (text && (x.q + ' ' + x.chapter).toLowerCase().indexOf(text) < 0) return false;
    return true;
  });
}
def('qbank.list', STAFF, false, function (p, u) {
  var list = bankFilter(p).filter(function (x) { return classAllowed(u, x.cls); }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
  var chapters = {}; bankFilter({ cls: p.cls, subject: p.subject }).filter(function (x) { return classAllowed(u, x.cls); }).forEach(function (x) { if (x.chapter) chapters[x.chapter] = (chapters[x.chapter] || 0) + 1; });
  var off = Math.max(0, num(p.offset, 0)), lim = Math.min(200, Math.max(1, num(p.limit, 50)));
  return { items: list.slice(off, off + lim).map(bankItem), total: list.length, chapters: chapters };
});
def('qbank.save', STAFF, true, function (p, u) {
  var items = Array.isArray(p.items) ? p.items : (p.item ? [p.item] : []);
  if (!items.length) throw new ApiError('Nothing to save', 'bad');
  if (items.length > 100) throw new ApiError('Maximum 100 questions per request', 'bad');
  var add = [], upd = [], t = now();
  items.forEach(function (d, i) {
    var cls = S(d.cls), subject = clip(d.subject, 60);
    if (!cls) throw new ApiError('Question ' + (i + 1) + ': class is required', 'bad');
    if (!subject) throw new ApiError('Question ' + (i + 1) + ': subject is required', 'bad');
    if (!canTeach(u, cls, subject)) throw forbid('Question ' + (i + 1) + ': you can add questions only for your own classes and subjects');
    var q = checkQuestions([d])[0];
    var rec = { cls: cls, subject: subject, chapter: clip(d.chapter, 80), level: LEVELS.indexOf(d.level) >= 0 ? d.level : 'medium',
                t: q.t, q: q.q, o: q.o || null, a: q.a, e: q.e || '', m: q.m, img: q.img || '' };
    var ex = d.id ? find('QBank', S(d.id)) : null;
    if (ex && !canTeach(u, ex.cls, ex.subject)) throw forbid('You can change only your own subjects\' questions');
    if (ex) { Object.keys(rec).forEach(function (k) { ex[k] = rec[k]; }); upd.push(ex); }
    else { rec.id = newId() + i; rec.createdBy = u.id; rec.createdAt = t; add.push(rec); }
  });
  updateMany('QBank', upd); insertMany('QBank', add);
  logEvent(u, 'qbank.save', add.length + ' new, ' + upd.length + ' updated');
  return { added: add.length, updated: upd.length };
});
def('qbank.del', STAFF, true, function (p, u) {
  var ids = {}; (Array.isArray(p.ids) ? p.ids : [p.id]).forEach(function (x) { ids[S(x)] = 1; });
  var gone = where('QBank', function (x) { return ids[x.id]; });
  gone.forEach(function (x) { if (!canTeach(u, x.cls, x.subject)) throw forbid('You can delete only your own subjects\' questions'); });
  removeRows('QBank', gone);
  logEvent(u, 'qbank.delete', gone.length + ' questions');
  return { deleted: gone.length };
});
/* pick random (or chosen) questions to drop into a quiz; questions are COPIED, so later edits to the bank never change a published quiz */
def('qbank.pick', STAFF, false, function (p, u) {
  var list = bankFilter(p).filter(function (x) { return classAllowed(u, x.cls); }), count = Math.min(100, Math.max(1, num(p.count, 10)));
  if (Array.isArray(p.ids) && p.ids.length) { var want = {}; p.ids.forEach(function (x) { want[S(x)] = 1; }); list = list.filter(function (x) { return want[x.id]; }); }
  else {
    for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
    list = list.slice(0, count);
  }
  return list.map(function (x) { var q = { t: x.t, q: x.q, m: x.m }; if (x.t === 'mcq') q.o = x.o; q.a = x.a; if (x.e) q.e = x.e; if (x.img) q.img = x.img; return q; });
});

/* ================================================================== */
/*  DOUBTS  (student asks, teacher answers; private to the student)     */
/* ================================================================== */
def('s.doubts', STUDENT, false, function (p, u) {
  return where('Doubts', function (d) { return d.studentId === u.id; }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 60).map(function (d) {
    return { id: d.id, subject: d.subject, title: d.title, body: d.body, createdAt: d.createdAt, status: d.status, answer: d.answer, answeredAt: d.answeredAt };
  });
});
def('s.doubtAsk', STUDENT, true, function (p, u) {
  var title = clip(need(p.title, 'Write your question'), 120), body = clip(p.body, 1500);
  var open = where('Doubts', function (d) { return d.studentId === u.id && d.status !== 'answered'; });
  if (open.length >= 5) throw new ApiError('You already have 5 unanswered questions. Please wait for your teacher to reply.', 'bad');
  insert('Doubts', { cls: u.cls, subject: clip(p.subject, 60), studentId: u.id, title: title, body: body, createdAt: now(), status: 'open', answer: '', answeredBy: '', answeredAt: '' });
  return { ok: true };
});
def('doubts.list', STAFF, false, function (p, u) {
  var cls = S(p.cls), st = S(p.status), comp = S(p.comp), nm = nameMap();
  return where('Doubts', function (d) { return (!cls || d.cls === cls) && (!st || d.status === st) && inComp(d.cls, comp) && doubtVisible(u, d); })
    .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 150).map(function (d) {
      var x = nm[d.studentId]; var c = clean(d);
      c.student = x ? x.name : '(removed)'; c.section = x ? x.section : ''; c.roll = x ? x.roll : '';
      return c;
    });
});
def('doubts.answer', STAFF, true, function (p, u) {
  var d = find('Doubts', S(p.id));
  if (!d) throw new ApiError('Question not found', 'bad');
  if (!doubtVisible(u, d)) throw forbid('This question is not for your subjects');
  var ans = clip(need(p.answer, 'Write an answer'), 3000);
  d.answer = ans; d.status = 'answered'; d.answeredBy = u.name; d.answeredAt = now();
  update('Doubts', d);
  return { ok: true };
});
def('doubts.del', STAFF, true, function (p, u) {
  var d = find('Doubts', S(p.id));
  if (!d) throw new ApiError('Question not found', 'bad');
  if (!doubtVisible(u, d)) throw forbid('This question is not for your subjects');
  removeRows('Doubts', [d]);
  return { ok: true };
});

/* ================================================================== */
/*  REPORTS, ANALYTICS, EXPORTS                                         */
/* ================================================================== */
function pct(got, max) { return max ? Math.round(got * 1000 / max) / 10 : null; }
function marksFor(studentId) {
  var recs = where('Marks', function (m) { return m.studentId === studentId; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var exams = {}, order = [];
  recs.forEach(function (m) {
    if (!exams[m.exam]) { exams[m.exam] = { exam: m.exam, date: m.date, items: [], got: 0, max: 0 }; order.push(m.exam); }
    var e = exams[m.exam];
    e.items.push({ subject: m.subject, marks: m.marks, max: m.max });
    if (m.marks !== null) { e.got += m.marks; e.max += m.max; }
  });
  return order.map(function (k) { var e = exams[k]; e.pct = pct(e.got, e.max); return e; });
}
function studentReport(x) {
  var st = settings(), n = nowMin();
  var asg = where('Assignments', function (a) { return a.cls === x.cls; }), subs = {};
  where('Submissions', function (s) { return s.studentId === x.id; }).forEach(function (s) { subs[s.assignmentId] = s; });
  var qz = {}; rows('Quizzes').forEach(function (q) { qz[q.id] = q; });
  var best = {};
  where('Attempts', function (a) { return a.studentId === x.id && a.status !== 'started' && isFormal(a) && shownTo(a); }).forEach(function (a) { if (!best[a.quizId] || a.score > best[a.quizId].score) best[a.quizId] = a; });
  var exams = marksFor(x.id), subj = {};
  exams.forEach(function (e) { e.items.forEach(function (i) { if (i.marks === null) return; var k = subj[i.subject] = subj[i.subject] || { subject: i.subject, got: 0, max: 0 }; k.got += i.marks; k.max += i.max; }); });
  return {
    school: st.schoolName, year: st.academicYear, generated: now(), user: pubUser(x), attendance: attendanceSummary(x.id), exams: exams,
    subjects: Object.keys(subj).sort().map(function (k) { return { subject: k, got: subj[k].got, max: subj[k].max, pct: pct(subj[k].got, subj[k].max) }; }),
    assignments: asg.sort(function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; }).map(function (a) {
      var s = subs[a.id];
      return { title: a.title, subject: a.subject, due: a.due, max: a.maxMarks, marks: s ? s.marks : null, feedback: s ? s.feedback : '',
               status: s ? (s.marks !== null ? 'graded' : 'submitted') : (a.due && a.due < n ? 'missing' : 'pending') };
    }),
    quizzes: Object.keys(best).map(function (k) { var a = best[k]; return { title: qz[k] ? qz[k].title : '(deleted)', score: a.score, total: a.total }; })
  };
}
def('s.report', STUDENT, false, function (p, u) { return studentReport(u); });
def('s.marks', STUDENT, false, function (p, u) { return marksFor(u.id); });
def('report.student', STAFF, false, function (p, u) {
  var x = find('Users', S(p.id));
  if (!x || x.role !== 'student') throw new ApiError('Student not found', 'bad');
  if (!reportStudent(u, x)) throw forbid('You can open progress reports only for the students of your own class');
  return studentReport(x);
});

/* one pass over the tables -> a summary row per student (used by class report, at-risk list and CSV) */
function classRows(students) {
  var hide = !!(_viewer && _viewer.role === 'tester');
  var ids = {}; students.forEach(function (s) { ids[s.id] = 1; });
  var n = nowMin(), marks = {}, subs = {}, att = {}, quiz = {}, qmax = {};
  rows('Marks').forEach(function (m) { if (ids[m.studentId] && m.marks !== null) { var k = marks[m.studentId] = marks[m.studentId] || { g: 0, m: 0 }; k.g += m.marks; k.m += m.max; } });
  rows('Submissions').forEach(function (s) { if (ids[s.studentId]) (subs[s.studentId] = subs[s.studentId] || {})[s.assignmentId] = s; });
  rows('Attempts').forEach(function (a) {
    if (!ids[a.studentId] || a.status === 'started' || !a.total || !isFormal(a)) return;
    var key = a.studentId + '|' + a.quizId, v = a.score / a.total;
    if (!(key in qmax) || v > qmax[key]) qmax[key] = v;
  });
  Object.keys(qmax).forEach(function (k) { var sid = k.split('|')[0], q = quiz[sid] = quiz[sid] || { t: 0, c: 0 }; q.t += qmax[k]; q.c++; });
  var asgByCls = {};
  rows('Assignments').forEach(function (a) { (asgByCls[a.cls] = asgByCls[a.cls] || []).push(a); });
  var avoid = {};
  return students.map(function (s) {
    var e = attFor(s.id), asg = asgByCls[s.cls] || [], mine = subs[s.id] || {}, done = 0, missing = 0;
    asg.forEach(function (a) { if (mine[a.id]) done++; else if (a.due && a.due < n) missing++; });
    var mk = marks[s.id], qz = quiz[s.id];
    var r = { id: s.id, name: s.name, cls: s.cls, section: s.section, roll: s.roll, guardian: hide ? '' : (s.guardian || ''), phone: hide ? '' : s.phone,
              attPct: e.s.total >= 1 ? e.s.pct : null, attDays: e.s.total, marksPct: mk ? pct(mk.g, mk.m) : null,
              asgTotal: asg.length, asgDone: done, asgMissing: missing, quizAvg: qz ? Math.round(qz.t * 1000 / qz.c) / 10 : null, lastLogin: s.lastLogin || '' };
    var why = [];
    if (r.attPct !== null && r.attDays >= 5 && r.attPct < 75) why.push('Attendance ' + r.attPct + '%');
    if (r.marksPct !== null && r.marksPct < 40) why.push('Marks ' + r.marksPct + '%');
    if (missing >= 3) why.push(missing + ' tasks not submitted');
    r.risk = why;
    return r;
  });
}
function reportStudent(u, x) { var sc = scopeOf(u); return sc.all || (u.role === 'hm' ? compOK(sc, x.cls) : homeAllowed(u, x.cls, x.section)); }
function scopeStudents(p, u) {
  var cls = S(p.cls), sec = S(p.section), comp = S(p.comp);
  return rowsFresh('Users').filter(function (x) { return x.role === 'student' && x.active && (!cls || x.cls === cls) && (!sec || x.section === sec) && inComp(x.cls, comp) && reportStudent(u, x); }).sort(function (a, b) {
    var ca = parseInt(a.cls, 10) || 0, cb = parseInt(b.cls, 10) || 0;
    if (ca !== cb) return ca - cb; if (a.section !== b.section) return a.section.localeCompare(b.section); return byRoll(a, b);
  });
}
def('report.class', STAFF, false, function (p, u) {
  var st = scopeStudents(p, u);
  if (st.length > 600) throw new ApiError('Choose a class first', 'bad');
  return { rows: classRows(st) };
});

def('analytics.overview', STAFF, false, function (p, u) {
  var st = scopeStudents(p, u), ids = {}; st.forEach(function (s) { ids[s.id] = s; });
  var out = { students: st.length };
  // attendance trend (last 14 marked days)
  var days = {};
  rows('Attendance').forEach(function (a) { if (!ids[a.studentId]) return; var d = days[a.date] = days[a.date] || { date: a.date, present: 0, total: 0 }; d.total++; if (a.status !== 'A') d.present++; });
  out.attendanceTrend = Object.keys(days).sort().slice(-14).map(function (k) { var d = days[k]; return { date: k, pct: pct(d.present, d.total), total: d.total }; });
  // subject averages
  var sub = {};
  rows('Marks').forEach(function (m) { if (!ids[m.studentId] || m.marks === null) return; var k = sub[m.subject] = sub[m.subject] || { subject: m.subject, g: 0, m: 0 }; k.g += m.marks; k.m += m.max; });
  out.subjectAvg = Object.keys(sub).map(function (k) { return { subject: k, pct: pct(sub[k].g, sub[k].m) }; }).sort(function (a, b) { return b.pct - a.pct; }).slice(0, 12);
  // assignment submission rates (recent 8)
  var cnt = {}; st.forEach(function (s) { cnt[s.cls] = (cnt[s.cls] || 0) + 1; });
  var cls = S(p.cls), comp = S(p.comp);
  var asg = rows('Assignments').filter(function (a) { return cnt[a.cls] && (!cls || a.cls === cls); }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 8);
  var subCount = {};
  rows('Submissions').forEach(function (s) { if (ids[s.studentId]) subCount[s.assignmentId] = (subCount[s.assignmentId] || 0) + 1; });
  out.assignmentRate = asg.map(function (a) { return { title: a.title, cls: a.cls, done: subCount[a.id] || 0, total: cnt[a.cls], pct: pct(subCount[a.id] || 0, cnt[a.cls]) }; }).reverse();
  // quiz averages (recent 8)
  var qs = rows('Quizzes').filter(function (q) { return cnt[q.cls] && (!cls || q.cls === cls); }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 8);
  var agg = {};
  rows('Attempts').forEach(function (a) { if (!ids[a.studentId] || a.status === 'started' || !a.total || !isFormal(a)) return; var k = agg[a.quizId] = agg[a.quizId] || { s: 0, t: 0, n: 0 }; k.s += a.score; k.t += a.total; k.n++; });
  out.quizAvg = qs.map(function (q) { var k = agg[q.id]; return { title: q.title, cls: q.cls, attempts: k ? k.n : 0, pct: k ? pct(k.s, k.t) : null }; }).reverse();
  // at-risk + engagement
  var cr = classRows(st);
  var risk = cr.filter(function (r) { return r.risk.length; }).sort(function (a, b) { return b.risk.length - a.risk.length; });
  out.atRiskCount = risk.length; out.atRisk = risk.slice(0, 40);
  var t = today(), wk = Utilities.formatDate(new Date(Date.now() - 6 * 86400000), tz(), 'yyyy-MM-dd');
  out.loginsToday = st.filter(function (s) { return S(s.lastLogin).slice(0, 10) === t; }).length;
  out.logins7d = st.filter(function (s) { return S(s.lastLogin).slice(0, 10) >= wk; }).length;
  var never = st.filter(function (s) { return !s.lastLogin; });
  out.neverLoggedIn = never.length; out.neverList = never.slice(0, 30).map(function (s) { return { id: s.id, name: s.name, cls: s.cls, section: s.section, roll: s.roll }; });
  return out;
});

/* ---- CSV export ---------------------------------------------------- */
function csvCell(v) {
  var s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;                 // spreadsheet formula-injection guard
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(head, list) { return [head].concat(list).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
def('export.csv', STAFF, false, function (p, u) {
  var kind = S(p.kind), cls = S(p.cls), sec = S(p.section), stamp = today();
  if (kind === 'students') {
    var st = scopeStudents(p, u);
    return { filename: 'students-' + (cls || 'all') + '-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Username', 'Guardian', 'Phone', 'Last login'],
      st.map(function (s) { return [s.cls, s.section, s.roll, s.name, s.username, s.guardian || '', s.phone, s.lastLogin]; })) };
  }
  if (kind === 'classReport') {
    var cr = classRows(scopeStudents(p, u));
    return { filename: 'class-report-' + (cls || 'all') + '-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Attendance %', 'Days marked', 'Marks %', 'Tasks done', 'Tasks total', 'Tasks missing', 'Quiz avg %', 'Needs attention'],
      cr.map(function (r) { return [r.cls, r.section, r.roll, r.name, r.attPct, r.attDays, r.marksPct, r.asgDone, r.asgTotal, r.asgMissing, r.quizAvg, r.risk.join('; ')]; })) };
  }
  if (kind === 'marks') {
    var ids = {}; scopeStudents(p, u).forEach(function (s) { ids[s.id] = s; });
    var ex = S(p.exam), sj = S(p.subject);
    var list = rows('Marks').filter(function (m) { return ids[m.studentId] && (!ex || m.exam === ex) && (!sj || m.subject === sj); }).map(function (m) { var s = ids[m.studentId]; return [s.cls, s.section, s.roll, s.name, m.exam, m.subject, m.marks, m.max, m.date]; });
    return { filename: 'marks-' + (cls || 'all') + '-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Exam', 'Subject', 'Marks', 'Max', 'Date'], list) };
  }
  if (kind === 'attendance') {
    var c2 = need(cls, 'Choose a class'), from = S(p.from) || '0000-00-00', to = S(p.to) || '9999-99-99';
    var stu = scopeStudents(p, u), rep = {}; stu.forEach(function (s) { rep[s.id] = { P: 0, A: 0, L: 0 }; });
    rows('Attendance').forEach(function (a) { if (rep[a.studentId] && a.date >= from && a.date <= to) rep[a.studentId][a.status]++; });
    return { filename: 'attendance-' + c2 + (sec || '') + '-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Present', 'Absent', 'Late', 'Attendance %'],
      stu.map(function (s) { var r = rep[s.id], t = r.P + r.A + r.L; return [s.cls, s.section, s.roll, s.name, r.P, r.A, r.L, t ? pct(r.P + r.L, t) : '']; })) };
  }
  if (kind === 'quiz') {
    var q = find('Quizzes', S(p.quizId)); if (!q) throw new ApiError('Quiz not found', 'bad');
    if (!classAllowed(u, q.cls)) throw forbid('This quiz is not in your classes');
    var nm = nameMap();
    var at = where('Attempts', function (a) { return a.quizId === q.id && a.status !== 'started' && nm[a.studentId] && reportStudent(u, nm[a.studentId]); }).map(function (a) { var s = nm[a.studentId] || {}; return [s.cls, s.section, s.roll, s.name, a.score, a.total, a.status, a.late ? 'late' : '']; });
    return { filename: 'quiz-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Score', 'Out of', 'Status', 'Late'], at) };
  }
  if (kind === 'assignment') {
    var a2 = find('Assignments', S(p.assignmentId)); if (!a2) throw new ApiError('Assignment not found', 'bad');
    if (!classAllowed(u, a2.cls)) throw forbid('This homework is not in your classes');
    var sb = {}; where('Submissions', function (s) { return s.assignmentId === a2.id; }).forEach(function (s) { sb[s.studentId] = s; });
    return { filename: 'assignment-' + stamp + '.csv', csv: toCsv(['Class', 'Section', 'Roll', 'Name', 'Status', 'Submitted at', 'Marks', 'Out of', 'Feedback'],
      studentsOf(a2.cls, '', true).filter(function (s) { return reportStudent(u, s); }).map(function (s) { var x = sb[s.id]; return [s.cls, s.section, s.roll, s.name, x ? (x.marks !== null ? 'graded' : 'submitted') : 'not submitted', x ? x.submittedAt : '', x ? x.marks : '', a2.maxMarks, x ? x.feedback : '']; })) };
  }
  throw new ApiError('Unknown export', 'bad');
});

/* ================================================================== */
/*  ROLES GUIDE, ISSUES (bug reports), DEVELOPER TOOLS                  */
/* ================================================================== */
def('roles.info', STAFF, false, function (p, u) {
  return ROLES_STAFF.map(function (r) { return { role: r, label: ROLE_LABEL[r], summary: ROLE_INFO[r].summary, can: ROLE_INFO[r].can, cannot: ROLE_INFO[r].cannot, caps: CAPS[r][0] === '*' ? ALLCAPS : CAPS[r] }; });
});

var ISSUE_STATUS = ['open', 'inprogress', 'fixed', 'wontfix'];
def('issues.add', STAFF, true, function (p, u) {
  var title = clip(need(p.title, 'Write a short title'), 120);
  var open = where('Issues', function (x) { return x.by === u.id && x.status === 'open'; });
  if (open.length >= 30) throw new ApiError('You already have 30 open reports. Please wait for them to be handled.', 'bad');
  var rec = { title: title, body: clip(p.body, 2000), area: clip(p.area, 40), severity: ['low', 'medium', 'high'].indexOf(p.severity) >= 0 ? p.severity : 'medium',
              status: 'open', by: u.id, byName: u.name, role: u.role, createdAt: now(), note: '', updatedAt: '' };
  insert('Issues', rec);
  logEvent(u, 'issue.add', title);
  return { ok: true };
});
def('issues.list', STAFF, false, function (p, u) {
  var st = S(p.status);
  return where('Issues', function (x) { return !st || x.status === st; }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }).slice(0, 200).map(clean);
});
def('issues.update', STAFF, true, function (p, u) {
  var x = find('Issues', S(p.id));
  if (!x) throw new ApiError('Report not found', 'bad');
  if (p.status !== undefined) { if (ISSUE_STATUS.indexOf(p.status) < 0) throw new ApiError('Bad status', 'bad'); x.status = p.status; }
  if (p.note !== undefined) x.note = clip(p.note, 1000);
  x.updatedAt = now();
  update('Issues', x);
  logEvent(u, 'issue.update', x.title + ' -> ' + x.status);
  return { ok: true };
});

/* ---- developer: raw table tools. Every change is written to the audit log. ---- */
var RAW_READONLY = { Log: 1, Settings: 1 };
var USER_LOCKED = ['id', 'role', 'username', 'pass', 'salt', 'createdAt'];
function rawTable(p) {
  var t = S(p.table);
  if (!SCHEMA[t]) throw new ApiError('Unknown table', 'bad');
  return t;
}
function rawOut(t, r) { var c = clean(r); if (t === 'Users') { delete c.pass; delete c.salt; } return c; }
function rawVal(t, k, v) {
  var col = COLS[t].filter(function (x) { return x.k === k; })[0];
  if (col && col.t === 'j' && typeof v === 'string') { if (!S(v)) return null; try { return JSON.parse(v); } catch (e) { throw new ApiError('"' + k + '" is not valid JSON', 'bad'); } }
  return toType(t, k, v);
}
function rawApply(t, o, fields) {
  Object.keys(fields || {}).forEach(function (k) {
    if (k === 'id' || k === '_row') return;
    if (t === 'Users' && USER_LOCKED.indexOf(k) >= 0) throw forbid('"' + k + '" cannot be edited here (sign-in and role fields are protected)');
    var v = rawVal(t, k, fields[k]);
    if (v !== undefined) o[k] = v;
  });
}
def('raw.tables', STAFF, false, function () {
  return Object.keys(SCHEMA).map(function (t) {
    return { name: t, rows: Math.max(0, sheet(t).getLastRow() - 1), cols: COLS[t].map(function (c) { return { k: c.k, t: c.t }; }), readOnly: !!RAW_READONLY[t] };
  });
});
def('raw.rows', STAFF, false, function (p, u) {
  var t = rawTable(p), q = S(p.q).toLowerCase(), off = Math.max(0, num(p.offset, 0)), lim = Math.min(100, Math.max(1, num(p.limit, 30)));
  var list = rows(t);
  if (t === 'Log') list = list.slice(-1000).reverse();
  if (q) list = list.filter(function (r) { return JSON.stringify(rawOut(t, r)).toLowerCase().indexOf(q) >= 0; });
  return { table: t, total: list.length, offset: off, items: list.slice(off, off + lim).map(function (r) { return rawOut(t, r); }), readOnly: !!RAW_READONLY[t] };
});
def('raw.update', STAFF, true, function (p, u) {
  var t = rawTable(p); if (RAW_READONLY[t]) throw forbid('This table is read-only here');
  var o = find(t, S(p.id)); if (!o) throw new ApiError('Row not found', 'bad');
  if (t === 'Users' && (o.role === 'admin' || o.role === 'developer')) throw forbid('Super Admin and Developer accounts cannot be edited here');
  var before = JSON.stringify(rawOut(t, o));
  rawApply(t, o, p.fields);
  update(t, o);
  logEvent(u, 'raw.update', t + ' ' + o.id + ' before=' + before);
  return rawOut(t, o);
});
def('raw.insert', STAFF, true, function (p, u) {
  var t = rawTable(p); if (RAW_READONLY[t] || t === 'Users') throw forbid('Rows cannot be added to this table here');
  var o = { id: newId() };
  if (COLS[t].some(function (c) { return c.k === 'createdAt'; })) o.createdAt = now();
  rawApply(t, o, p.fields);
  insert(t, o);
  logEvent(u, 'raw.insert', t + ' ' + o.id);
  return rawOut(t, o);
});
def('raw.delete', STAFF, true, function (p, u) {
  var t = rawTable(p); if (RAW_READONLY[t] || t === 'Users') throw forbid('Rows cannot be deleted from this table here');
  if (p.confirm !== true) throw new ApiError('Confirmation required', 'bad');
  var o = find(t, S(p.id)); if (!o) throw new ApiError('Row not found', 'bad');
  var before = JSON.stringify(rawOut(t, o));
  removeRows(t, [o]);
  logEvent(u, 'raw.delete', t + ' ' + o.id + ' before=' + before);
  return { ok: true };
});
def('cache.flush', STAFF, true, function (p, u) {
  Object.keys(SCHEMA).forEach(bump); _cache = {};
  logEvent(u, 'cache.flush', '');
  return { ok: true };
});
def('health', STAFF, false, function () {
  var c = CacheService.getScriptCache();
  return { version: VERSION, time: now(), tables: Object.keys(SCHEMA).map(function (t) {
    var warm = false; try { warm = !NOCACHE[t] && c.get('m_' + t + '_' + tver(t)) !== null; } catch (e) {}
    return { name: t, rows: Math.max(0, sheet(t).getLastRow() - 1), cached: warm };
  }) };
});
