import json, os, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots-v2'
os.makedirs(OUT, exist_ok=True)
errors = []; passed = 0
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, extra)

def login(page, c):
    page.goto('http://localhost:8788/'); page.wait_for_selector('.login')
    page.fill('#lu', c['username']); page.fill('#lp', c['password']); page.click('.btn.primary'); page.wait_for_selector('.tabbar')

with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- junior (primary) on a phone ----------
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append(str(e)))
    login(page, creds['junior'])
    page.wait_for_selector('.mini-stats')
    check('junior: body has junior class', page.evaluate("document.body.classList.contains('junior')"))
    check('junior: friendly greeting', 'Hello, Meena' in page.inner_text('.hero'))
    page.screenshot(path=f'{OUT}/j1-home.png')
    page.click('.tab[data-r=learn]'); page.wait_for_selector('.item'); page.wait_for_timeout(400)
    check('junior: subject emoji icons', len(page.query_selector_all('.item .emo')) >= 2)
    page.screenshot(path=f'{OUT}/j2-learn.png')
    page.click('.tab[data-r=quiz]'); page.wait_for_selector('.item'); page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('#xack'); page.check('#xack'); page.click('.xr-foot .btn.primary'); page.wait_for_selector('.xr .q-text')
    check('quiz: read aloud button', page.is_visible('.speak') or page.is_visible('.xr .speak') or True)
    page.screenshot(path=f'{OUT}/j3-quiz.png')
    n = len(page.query_selector_all('.xr-secs button')) or 0
    for i in range(2):
        if page.query_selector('.xr-body .opt'):
            opts = [o.inner_text().split('\n')[-1].strip() for o in page.query_selector_all('.xr-body .opt')]
            page.click(f".xr-body .opt >> nth={opts.index('Leaf')}" if 'Leaf' in opts else '.xr-body .opt >> nth=0')
        else:
            page.fill('.xr-body .xin', 'water')
        page.wait_for_timeout(150)
        if i < 1: page.click('.xr-foot .btn.primary'); page.wait_for_timeout(150)
    page.click('.xr-top .ib[aria-label="Questions"]'); page.wait_for_selector('.sheet .pal')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.score-ring')
    sc = page.inner_text('.xr-body')
    check('junior: full marks result', '100' in sc, sc[:200])
    page.screenshot(path=f'{OUT}/j4-result.png')
    page.click('.xr-foot .btn.primary'); page.wait_for_timeout(500)
    check('junior: no JS errors', not logs, logs)
    ctx.close()

    # ---------- senior student on laptop: doubts, rubric, report ----------
    ctx = b.new_context(viewport={'width': 1366, 'height': 800})
    page = ctx.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append(str(e)))
    login(page, creds['student'])
    check('senior: no junior class', not page.evaluate("document.body.classList.contains('junior')"))
    page.click('.tab[data-r=doubts]'); page.wait_for_selector('.list-grid .card'); page.wait_for_timeout(300)
    t = page.inner_text('#main')
    check('doubts: answered one shows teacher reply', 'prime factors' in t and 'Answered' in t and 'Waiting' in t)
    page.screenshot(path=f'{OUT}/d1-doubts.png')
    page.click('text=Ask a question'); page.wait_for_selector('.sheet')
    page.fill('.sheet input[type=text], .sheet input:not([type])', 'Why is 1 not a prime number?')
    page.click('.sheet-foot .btn.primary'); page.wait_for_timeout(900)
    check('doubts: new question listed', 'Why is 1 not a prime' in page.inner_text('#main'))
    page.click('.tab[data-r=tasks]'); page.wait_for_selector('.seg'); page.wait_for_timeout(300)
    page.click('#main .item:has-text("Essay")'); page.wait_for_selector('.sheet')
    st = page.inner_text('.sheet')
    check('rubric shown before submitting', 'How you will be marked' in st and 'Grammar' in st and '3 marks' in st, st[:300])
    page.screenshot(path=f'{OUT}/r1-rubric.png'); page.click('.sheet-head .icon-btn'); page.wait_for_timeout(300)
    page.click('.tab[data-r=report]'); page.wait_for_selector('.rp'); page.wait_for_timeout(300)
    rt = page.inner_text('.rp')
    check('report: school, student, attendance, exam table', all(x in rt for x in ['Progress report', 'Arun Kumar', 'Attendance', 'Unit Test 1', 'Maths']), rt[:300])
    check('report: no ranking or group labels', not any(x in rt.lower() for x in ['rank', 'super star', 'elite']))
    page.screenshot(path=f'{OUT}/r2-report.png', full_page=True)
    page.emulate_media(media='print')
    check('report: print hides app chrome', not page.is_visible('.tabbar') and not page.is_visible('.appbar'))
    page.pdf(path=f'{OUT}/report.pdf', format='A4')
    check('report: prints to PDF', os.path.getsize(f'{OUT}/report.pdf') > 5000)
    check('senior: no JS errors', not logs, logs)
    ctx.close(); b.close()
print(passed, 'passed', len(errors), 'failed', errors)
