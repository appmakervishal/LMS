import json, os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(OUT, exist_ok=True)
errors = []
passed = 0

def check(name, cond, extra=''):
    global passed
    if cond:
        passed += 1; print('  ok  ', name)
    else:
        errors.append(name); print('  FAIL', name, extra)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    page.goto('http://localhost:8788/')
    page.wait_for_selector('.login')
    check('login screen shows school name', 'Test School' in page.inner_text('.login') or 'Velammal' in page.inner_text('.login'))
    page.screenshot(path=f'{OUT}/s01-login.png')

    # wrong password
    page.fill('#lu', creds['student']['username']); page.fill('#lp', 'wrong'); page.click('button[type=submit]')
    page.wait_for_selector('.err:not(:empty)')
    check('wrong password message', 'Wrong username or password' in page.inner_text('.err'))

    # fresh student must change password
    page.fill('#lu', creds['fresh']['username']); page.fill('#lp', creds['fresh']['password']); page.click('button[type=submit]')
    page.wait_for_selector('text=Create your own password')
    page.screenshot(path=f'{OUT}/s02-force-change.png')
    inputs = page.query_selector_all('.login input[type=password]')
    inputs[0].fill(creds['fresh']['password']); inputs[1].fill('mynewpass'); inputs[2].fill('mynewpass')
    page.click('text=Save and continue')
    page.wait_for_selector('.tabbar')
    check('forced password change then dashboard', 'Janani' in page.inner_text('.hero'))
    # logout via account
    page.goto('http://localhost:8788/#/account'); page.wait_for_selector('text=Sign out')
    page.click('text=Sign out'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.login')
    check('sign out returns to login', True)

    # main student
    page.fill('#lu', creds['student']['username']); page.fill('#lp', creds['student']['password']); page.click('button[type=submit]')
    page.wait_for_selector('.tabbar'); page.wait_for_selector('.mini-stats')
    page.wait_for_timeout(300)
    check('home: greeting', 'Arun' in page.inner_text('.hero'))
    check('home: stats rendered', 'Tasks to do' in page.inner_text('.mini-stats'))
    check('home: pending + quiz + notices', all(x in page.inner_text('#main') for x in ['Exercise 1.1', 'Real Numbers - Quick Check', 'Half-yearly']))
    page.screenshot(path=f'{OUT}/s03-home.png', full_page=True)
    check('task badge on tab', page.is_visible('#dot-tasks'))

    page.click('.tab[data-r=learn]'); page.wait_for_selector('.item'); page.wait_for_timeout(700)
    check('learn: 3 materials', len(page.query_selector_all('#main .item')) == 3)
    page.click('.chip:has-text("Science")'); check('learn: subject filter', len(page.query_selector_all('#main .item')) == 1)
    page.click('.chip:has-text("All")'); page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet')
    page.screenshot(path=f'{OUT}/s04-material.png'); page.click('.sheet-head .icon-btn'); page.wait_for_timeout(300)

    page.click('.tab[data-r=tasks]'); page.wait_for_selector('.seg')
    page.screenshot(path=f'{OUT}/s05-tasks.png')
    check('tasks: todo tab has 3', 'To do (3)' in page.inner_text('.seg'))
    page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet textarea')
    page.fill('.sheet textarea', 'My answer: 1) 6 2) 4 ...')
    page.screenshot(path=f'{OUT}/s06-task-detail.png')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.toast.ok')
    page.wait_for_timeout(500)
    check('task submitted -> moves to Submitted', 'Submitted (2)' in page.inner_text('.seg'), page.inner_text('.seg'))
    page.click('.seg button >> nth=1'); page.wait_for_timeout(200)
    page.screenshot(path=f'{OUT}/s07-tasks-done.png')
    graded = page.query_selector('#main .item:has-text("Balance the equations")'); graded.click(); page.wait_for_selector('.score-big')
    check('graded task shows marks + feedback', '18' in page.inner_text('.sheet') and 'Check equation 6' in page.inner_text('.sheet'))
    page.screenshot(path=f'{OUT}/s08-graded.png'); page.click('.sheet-head .icon-btn'); page.wait_for_timeout(300)

    # quiz
    page.click('.tab[data-r=quiz]'); page.wait_for_selector('.item')
    page.screenshot(path=f'{OUT}/s09-quizzes.png')
    page.click('#main .item:has-text("Quick Check")'); page.wait_for_selector('.sheet-foot .btn.primary')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('#xack'); page.check('#xack'); page.click('.xr-foot .btn.primary'); page.wait_for_selector('.xr .timer')
    check('quiz: timer visible', page.is_visible('.xr .timer'))
    page.screenshot(path=f'{OUT}/s10-quiz-q.png')
    for i in range(5):
        if page.query_selector('.xr-body .xin'):
            page.fill('.xr-body .xin', '11')
        else:
            opts = [o.inner_text() for o in page.query_selector_all('.xr-body .opt')]
            pick = 0
            qtext = page.inner_text('.q-text')
            right = {'HCF': '6', 'irrational': 'sqrt(2)', 'sqrt(49)': '7', 'composite': 'Primes'}
            want = [v for k, v in right.items() if k in qtext][0]
            for j, o in enumerate(opts):
                if o.split('\n')[-1].strip() == want: pick = j
            page.click(f'.xr-body .opt >> nth={pick}')
        page.wait_for_timeout(120)
        if i < 4: page.click('.xr-foot .btn.primary'); page.wait_for_timeout(120)
    page.click('.xr-top .ib[aria-label="Questions"]'); page.wait_for_selector('.sheet .pal')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    check('quiz: confirm on finish', len(page.inner_text('.sheet')) > 5)
    page.screenshot(path=f'{OUT}/s11-quiz-confirm.png')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.score-ring')
    sc = page.inner_text('.score-ring')
    check('quiz: full marks scored server-side', sc.startswith('5') and '100' in page.inner_text('.xr-body'), sc)
    page.screenshot(path=f'{OUT}/s12-quiz-result.png')
    page.click('.xr-foot .btn >> text=Review answers'); page.wait_for_selector('.sheet .card.rev')
    page.screenshot(path=f'{OUT}/s13-quiz-review.png'); page.keyboard.press('Escape'); page.wait_for_timeout(300)

    # more pages
    for route, marker in [('announcements', 'Half-yearly'), ('attendance', 'Present'), ('marks', 'Unit Test 1'), ('timetable', 'Maths'), ('account', 'Change password')]:
        page.goto(f'http://localhost:8788/#/{route}'); page.wait_for_selector(f'#main :text("{marker}")', timeout=8000)
        page.wait_for_timeout(250); page.screenshot(path=f'{OUT}/s14-{route}.png', full_page=True)
        check(f'page {route} renders', True)
    page.goto('http://localhost:8788/#/more'); page.wait_for_selector('.item'); page.screenshot(path=f'{OUT}/s15-more.png')

    # offline: cached data should still render
    page.goto('http://localhost:8788/#/marks'); page.wait_for_selector('#main :text("Unit Test 1")')
    ctx.set_offline(True); page.reload(); page.wait_for_selector('#main :text("Unit Test 1")', timeout=8000)
    check('offline: cached results still shown', True)
    ctx.set_offline(False)

    # desktop width
    d = b.new_context(viewport={'width': 1200, 'height': 800}).new_page()
    d.goto('http://localhost:8788/'); d.wait_for_selector('.login')
    d.fill('#lu', creds['student']['username']); d.fill('#lp', creds['student']['password']); d.click('button[type=submit]'); d.wait_for_selector('.mini-stats')
    d.screenshot(path=f'{OUT}/s16-desktop-home.png')

    bad_logs = [l for l in logs if 'Failed to load resource' not in l and 'net::ERR' not in l]
    check('no console errors', not bad_logs, str(bad_logs[:5]))
    b.close()

print(f'\n{passed} passed, {len(errors)} failed', errors)
sys.exit(1 if errors else 0)
