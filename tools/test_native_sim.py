"""Runs the admin UI with a simulated Android NativeBridge (same API as MainActivity's Bridge)."""
import json, sys
from playwright.sync_api import sync_playwright
creds = json.load(open('.creds.json'))
passed = 0; errors = []
def check(n, c, x=''):
    global passed
    if c: passed += 1; print('  ok  ', n)
    else: errors.append(n); print('  FAIL', n, x)

BRIDGE = """
(function(){
  var prefs = JSON.parse(localStorage.getItem('__prefs') || '{}'); var calls = window.__calls = [];
  window.NativeBridge = {
    getPref: function(k){ return prefs[k] || ''; },
    setPref: function(k,v){ if(!v) delete prefs[k]; else prefs[k]=v; localStorage.setItem('__prefs', JSON.stringify(prefs)); },
    http: function(id,url,body){ calls.push(url); fetch(url,{method:'POST',body:body}).then(function(r){return r.text();}).then(function(t){ setTimeout(function(){ window.__nbResult(id,200,t); },5); }, function(){ window.__nbResult(id,0,'No internet connection. Check your network and try again.'); }); },
    openExternal: function(u){ window.__opened = u; }, copy: function(t){ window.__copied = t; }, share: function(t,s){ window.__shared = t; },
    saveText: function(n,t,m){ window.__saved = {n:n,t:t,m:m}; }
  };
})();
"""
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
    ctx.add_init_script(BRIDGE)
    page = ctx.new_page(); logs = []
    page.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None); page.on('pageerror', lambda e: logs.append(str(e)))
    # no server configured -> setup screen
    page.route('**/js/config.js', lambda r: r.fulfill(body="window.LMS_CONFIG={API_URL:'',SCHOOL_NAME:'X'};", content_type='text/javascript'))
    page.goto('http://localhost:8789/'); page.wait_for_selector('input[type=url]')
    check('first run asks for server address', 'Connect to your school' in page.inner_text('.login'))
    page.fill('input[type=url]', 'http://evil.example.com/x'); page.click('text=Test and save'); page.wait_for_selector('.err:not(:empty)')
    check('rejects non-Google URL', 'Apps Script' in page.inner_text('.err'))
    page.screenshot(path='/tmp/claude-0/-home-claude/f2a1a6e5-2b35-5f2c-8388-69b016d2802e/scratchpad/shots/n01-setup.png')
    # preset pref (as the app would have after setup) and login through the bridge
    page.evaluate("localStorage.setItem('__prefs', JSON.stringify({apiUrl:'http://localhost:8787'}))"); page.reload()
    page.wait_for_selector('input[placeholder=Username]')
    check('login screen shows with server saved', True)
    page.fill('input[placeholder=Username]', creds['admin']['username']); page.fill('input[placeholder=Password]', creds['admin']['password']); page.click('button[type=submit]')
    page.wait_for_selector('.stats'); calls = page.evaluate('window.__calls')
    check('API calls went through native bridge', len(calls) >= 2 and all(c == 'http://localhost:8787' for c in calls), str(calls[:3]))
    check('token kept in native prefs (not localStorage keys)', 'lms_token' in page.evaluate("localStorage.getItem('__prefs')") and page.evaluate("localStorage.getItem('lms_token')") is None)
    page.reload(); page.wait_for_selector('.stats'); check('session survives app restart', True)
    # back button handling
    page.goto('http://localhost:8789/#/more'); page.wait_for_selector('.item'); page.click('a.item:has-text("Timetable")'); page.wait_for_selector('.filters')
    r1 = page.evaluate('window.__back()'); page.wait_for_timeout(300)
    check('back from subpage -> More', r1 is True and page.evaluate('location.hash') == '#/more')
    page.evaluate('window.__back()'); page.wait_for_timeout(300); r3 = page.evaluate('window.__back()')
    check('back at Home exits app', r3 is False)
    # modal closes on back
    page.goto('http://localhost:8789/#/people'); page.wait_for_selector('#main .item'); page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet')
    check('back closes open dialog first', page.evaluate('window.__back()') is True); page.wait_for_timeout(400); check('dialog is gone', page.query_selector('.sheet') is None)
    # credentials share/copy/save use bridge
    page.click('button:has-text("Add")'); page.click('.sheet button:has-text("Add one student")'); page.wait_for_selector('.sheet input')
    page.fill('.sheet .field:has-text("Full name") input', 'Priya S'); page.select_option('.sheet .field:has-text("Class") select', '10'); page.fill('.sheet .field:has-text("Roll") input', '41')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.cred-table')
    page.click('.overlay >> nth=-1 >> button:has-text("Copy")'); page.click('.overlay >> nth=-1 >> button:has-text("Save CSV")'); page.click('.overlay >> nth=-1 >> button:has-text("Share")')
    check('copy/share/save go to native', 'Priya S' in page.evaluate('window.__copied') and page.evaluate('window.__saved.n') == 'student-logins.csv' and 'Priya S' in page.evaluate('window.__shared'))
    # offline error surfaces nicely
    page.evaluate("window.NativeBridge.http = function(id){ setTimeout(function(){ window.__nbResult(id,0,'No internet connection. Check your network and try again.'); },5); }")
    page.goto('http://localhost:8789/#/content'); page.wait_for_selector('.empty, .seg'); page.wait_for_timeout(800)
    bad = [l for l in logs if 'Failed to load resource' not in l]
    check('no JS errors', not bad, str(bad[:3]))
    b.close()
print(f'\n{passed} passed, {len(errors)} failed', errors); sys.exit(1 if errors else 0)
