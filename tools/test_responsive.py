import json, os, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots-r'
os.makedirs(OUT, exist_ok=True)
errors = []; passed = 0
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, extra)
SIZES = [('phone', 360, 740, True), ('tablet', 820, 1100, False), ('laptop', 1366, 768, False), ('desktop', 1920, 1080, False)]
ROUTES = ['home', 'learn', 'tasks', 'quiz', 'announcements', 'attendance', 'marks', 'timetable', 'account']
with sync_playwright() as p:
    b = p.chromium.launch()
    for nm, w, hgt, mob in SIZES:
        print(nm, w)
        ctx = b.new_context(viewport={'width': w, 'height': hgt}, is_mobile=mob, has_touch=mob)
        page = ctx.new_page(); logs = []
        page.on('pageerror', lambda e: logs.append(str(e)))
        page.goto('http://localhost:8788/'); page.wait_for_selector('.login')
        page.fill('input[type=text], input:not([type=password])', creds['student']['username'])
        page.fill('input[type=password]', creds['student']['password'])
        page.click('.btn.primary'); page.wait_for_selector('.tabbar')
        for r in ROUTES:
            page.evaluate("location.hash='#/%s'" % r); page.wait_for_timeout(500)
            page.wait_for_selector('.page *', timeout=5000); page.wait_for_timeout(250)
            ov = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            check(f'{nm} {r}: no horizontal scroll', ov <= 0, ov)
            if r in ('home', 'learn', 'marks', 'quiz'): page.screenshot(path=f'{OUT}/{nm}-{r}.png')
        side = page.evaluate("(function(){var t=document.querySelector('.tabbar');var c=getComputedStyle(t);return {pos:c.position,w:t.getBoundingClientRect().width,left:t.getBoundingClientRect().left,h:t.getBoundingClientRect().height,side:getComputedStyle(document.querySelector('.side-only')).display,more:getComputedStyle(document.querySelector('.more-tab')).display}})()")
        if w >= 1024: check(f'{nm}: sidebar layout', side['w'] == 248 and side['left'] == 0 and side['side'] != 'none' and side['more'] == 'none', side)
        else: check(f'{nm}: bottom tab bar', side['h'] < 100 and side['side'] == 'none', side)
        # home columns
        page.evaluate("location.hash='#/home'"); page.wait_for_selector('.home-grid'); page.wait_for_timeout(300)
        cols = page.evaluate("Array.from(document.querySelectorAll('.home-grid .col')).map(function(c){return Math.round(c.getBoundingClientRect().left)})")
        check(f'{nm}: home columns', (len(set(cols)) == 2) == (w >= 760) , cols)
        # keyboard: tab to a task item and open with Enter
        page.evaluate("location.hash='#/tasks'"); page.wait_for_selector('.item'); page.wait_for_timeout(300)
        page.focus('.item'); page.keyboard.press('Enter'); page.wait_for_selector('.sheet', timeout=3000)
        check(f'{nm}: Enter opens item', True)
        page.keyboard.press('Escape')
        check(f'{nm}: no JS errors', not logs, logs)
        ctx.close()
    b.close()
print(passed, 'passed', len(errors), 'failed', errors)
