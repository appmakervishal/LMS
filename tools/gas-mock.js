/* Local mock of the Google Apps Script runtime so Code.gs can be tested for real.
   Usage:  node gas-mock.js [port]    -> HTTP server that behaves like the deployed Web App
           require('./gas-mock').create() -> { call(payload), ctx } for tests                  */
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');

function create(opts) {
  opts = opts || {};
  const books = {};
  const props = {};
  const cache = {};
  const files = [];
  const folders = {};
  let clockOffset = 0;
  const counters = { reads: 0 };

  function tzParts(date, tz) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
    const o = {}; f.formatToParts(date).forEach(p => { o[p.type] = p.value; }); return o;
  }
  const bytes = (b) => Buffer.from(b instanceof Int8Array ? new Uint8Array(b.buffer, b.byteOffset, b.length) : b);
  const toSigned = (buf) => Array.from(new Int8Array(buf));

  class Range {
    constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; this.text = false; }
    setNumberFormat(f) { if (f === '@') this.text = true; return this; }
    getValue() { return this.getValues()[0][0]; }
    setValue(v) { return this.setValues([[v]]); }
    getValues() {
      counters.reads++;
      const out = [];
      for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const v = (this.sh.data[this.r + i - 1] || [])[this.c + j - 1]; row.push(v === undefined ? '' : v); } out.push(row); }
      return out;
    }
    setValues(vals) {
      if (this.r + this.nr - 1 > this.sh.maxRows) throw new Error('range outside sheet dimensions');
      if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('dimension mismatch ' + vals.length + 'x' + vals[0].length + ' vs ' + this.nr + 'x' + this.nc);
      for (let i = 0; i < this.nr; i++) {
        const rr = this.r + i - 1;
        this.sh.data[rr] = this.sh.data[rr] || [];
        for (let j = 0; j < this.nc; j++) {
          let v = vals[i][j];
          if (typeof v === 'object' && v !== null) throw new Error('objects cannot be written to cells');
          this.sh.data[rr][this.c + j - 1] = this.text ? String(v == null ? '' : v) : v;
          this.sh.textCols = this.sh.textCols || {};
        }
      }
      return this;
    }
  }
  class Sheet {
    constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; }
    getLastRow() { let last = 0; this.data.forEach((row, i) => { if (row && row.some(v => v !== '' && v !== undefined && v !== null)) last = i + 1; }); return last; }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter(a, n) { this.maxRows += n; }
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
    setFrozenRows() {}
    deleteRow(r) { this.data.splice(r - 1, 1); this.maxRows--; }
  }
  class Book {
    constructor(name) { this.id = 'ss_' + crypto.randomBytes(4).toString('hex'); this.name = name; this.sheets = [new Sheet('Sheet1')]; }
    getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
    getSheetByName(n) { return this.sheets.filter(s => s.name === n)[0] || null; }
    insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
    getSheets() { return this.sheets; } deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  }

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    getUuid: () => crypto.randomUUID(),
    formatDate(d, tz, fmt) {
      const p = tzParts(d, tz);
      if (fmt === "yyyy-MM-dd'T'HH:mm:ss") return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
      if (fmt === 'yyyy-MM-dd HH:mm:ss') return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
      if (fmt === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`;
      if (fmt === 'EEE') return p.weekday;
      throw new Error('mock formatDate: unsupported ' + fmt);
    },
    computeDigest: (algo, s) => toSigned(crypto.createHash('sha256').update(typeof s === 'string' ? s : bytes(s)).digest()),
    computeHmacSha256Signature: (v, k) => toSigned(crypto.createHmac('sha256', k).update(v).digest()),
    base64Encode: (x) => (typeof x === 'string' ? Buffer.from(x) : bytes(x)).toString('base64'),
    base64EncodeWebSafe: (x) => (typeof x === 'string' ? Buffer.from(x) : bytes(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64Decode: (s) => toSigned(Buffer.from(s, 'base64')),
    base64DecodeWebSafe: (s) => toSigned(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    newBlob: (data, mime, name) => ({ data: typeof data === 'string' ? Buffer.from(data) : bytes(data), mime, name, getDataAsString() { return this.data.toString('utf8'); }, getBytes() { return toSigned(this.data); } })
  };

  const mkFolder = (name) => {
    const f = { id: 'fo_' + crypto.randomBytes(3).toString('hex'), name, kids: {} };
    folders[f.id] = f;
    f.createFile = (blob) => { const file = { id: 'fi_' + crypto.randomBytes(3).toString('hex'), name: blob.name, size: blob.data.length, mime: blob.mime, getUrl() { return 'https://drive.google.com/file/d/' + this.id + '/view'; }, getId() { return this.id; }, setSharing() { this.shared = true; } }; files.push(file); return file; };
    f.createFolder = (n) => { const k = mkFolder(n); f.kids[n] = k; return k; };
    f.getFoldersByName = (n) => { const k = f.kids[n]; return { hasNext: () => !!k, next: () => k }; };
    f.getId = () => f.id;
    return f;
  };

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, isFinite, isNaN, parseInt, parseFloat,
    Utilities,
    Logger: { log: (m) => { if (opts.verbose) console.log('[Logger]', m); sandbox.__logs.push(String(m)); } },
    __logs: [],
    SpreadsheetApp: {
      create: (n) => { const b = new Book(n); books[b.id] = b; return b; },
      openById: (id) => { if (!books[id]) throw new Error('No spreadsheet ' + id); return books[id]; }
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (k in cache ? cache[k] : null),
      getAll: (ks) => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; },
      put: (k, v) => { v = String(v); if (v.length > 100 * 1024) throw new Error('Argument too large: value'); cache[k] = v; },
      putAll: (o) => { Object.keys(o).forEach(k => { const v = String(o[k]); if (v.length > 100 * 1024) throw new Error('Argument too large: value'); cache[k] = v; }); },
      remove: (k) => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
    UrlFetchApp: { fetch: (url, o) => { if (!sandbox.__fetch) throw new Error('UrlFetchApp not mocked'); return sandbox.__fetch(url, o); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; }, getContent() { return this.s; } }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      createFolder: (n) => mkFolder(n),
      getFolderById: (id) => { if (!folders[id]) throw new Error('no folder'); return folders[id]; }
    }
  };
  const ctx = vm.createContext(sandbox);
  (opts.files || ['Code.gs', 'Qengine.gs', 'Exam.gs', 'Exam2.gs']).forEach(f => {
    const fp = path.join(__dirname, '..', 'backend', f);
    if (fs.existsSync(fp)) vm.runInContext(fs.readFileSync(fp, 'utf8'), ctx, { filename: f });
  });

  return {
    ctx, books, props, cache, files, counters,
    run: (fn) => vm.runInContext(fn + '()', ctx),
    call(payload) {
      const out = ctx.doPost({ postData: { contents: JSON.stringify(payload) } });
      return JSON.parse(out.getContent());
    },
    rawPost(body) { return JSON.parse(ctx.doPost({ postData: { contents: body } }).getContent()); },
    logs: sandbox.__logs
  };
}

function serve(port) {
  const m = create({ verbose: true });
  m.run('setup');
  const adminLog = m.logs.join('\n').match(/password: (\S+)/);
  console.log('Admin password:', adminLog && adminLog[1]);
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Content-Type': 'application/json' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      setTimeout(() => { // emulate GAS latency a little
        let out;
        try { out = req.method === 'POST' ? m.ctx.doPost({ postData: { contents: body } }) : m.ctx.doGet({}); } catch (e) { res.writeHead(500, cors); return res.end(String(e)); }
        res.writeHead(200, cors); res.end(out.getContent());
      }, 30);
    });
  });
  srv.listen(port, () => console.log('mock GAS listening on', port));
  return { srv, m, adminPassword: adminLog && adminLog[1] };
}

module.exports = { create, serve };
if (require.main === module) serve(Number(process.argv[2]) || 8787);
