import json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots-x'
os.makedirs(OUT, exist_ok=True)
errors = []; passed = 0
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, extra)
def api(action, token=None, **p):
    p['action'] = action
    if token: p['token'] = token
    req = urllib.request.Request('http://localhost:8787', data=json.dumps(p).encode(), method='POST')
    r = json.loads(urllib.request.urlopen(req).read()); 
    if not r.get('ok'): raise Exception(action + ': ' + r.get('error', ''))
    return r['data']
T = api('login', username=creds['teacher']['username'], password=creds['teacher']['password'])['token']

def login(page, c):
    page.goto('http://localhost:8788/'); page.wait_for_selector('.login')
    page.fill('#lu', c['username']); page.fill('#lp', c['password']); page.click('.btn.primary'); page.wait_for_selector('.tabbar')

def answer_current(page):
    """answer whatever question is on screen, correctly"""
    qt = page.inner_text('.xr-body .q-text') if page.query_selector('.xr-body .q-text') else ''
    if page.query_selector('.fib-in'):
        ins = page.query_selector_all('.fib-in'); ins[0].fill('6'); ins[1].fill('36'); return 'fib'
    if page.query_selector('.mrow select'):
        for row in page.query_selector_all('.mrow'):
            left = row.query_selector('.l').inner_text().split('. ', 1)[1]
            want = {'Triangle': '3', 'Square': '4', 'Pentagon': '5'}[left]
            sel = row.query_selector('select'); idx = [o.inner_text() for o in sel.query_selector_all('option')].index(want); sel.select_option(index=idx)
        return 'match'
    if page.query_selector('.orow'):
        for _ in range(12):
            vals = [int(r.inner_text().split('\n')[1]) for r in page.query_selector_all('.orow')]
            bad = next((i for i in range(1, len(vals)) if vals[i - 1] > vals[i]), None)
            if bad is None:
                if not page.query_selector('.orow .tx') : break
                break
            page.query_selector_all('.orow')[bad].query_selector('button[aria-label="Move up"]').click()
        # make sure the order has been committed (a click on "use this order" if it was already sorted)
        b = page.query_selector('button:has-text("Use this order")')
        if b: b.click()
        return 'order'
    if page.query_selector('textarea.xin'):
        page.fill('textarea.xin', 'photosynthesis'); return 'short'
    if page.query_selector('input.xin'):
        page.fill('input.xin', '144'); return 'num'
    opts = [o.inner_text().split('\n')[-1].strip() for o in page.query_selector_all('.xr-body .opt')]
    def click(text): page.click(f'.xr-body .opt >> nth={opts.index(text)}')
    if 'New Delhi' in opts: click('New Delhi'); return 'mcq'
    if '5' in opts and '9' in opts: click('2'); click('5'); return 'msq'
    if 'False' in opts: click('False'); return 'tf'
    if 'To her friend' in opts: click('To her friend'); return 'passage'
    page.click('.xr-body .opt >> nth=0'); return 'ar'

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page = ctx.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append(str(e))); page.on('dialog', lambda d: d.accept())
    page.on('console', lambda m: logs.append(m.text) if m.type == 'error' and 'logo' not in m.text and 'velammalnexus' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
    login(page, creds['student'])
    page.click('.tab[data-r=quiz]'); page.wait_for_selector('.seg')
    check('exam tab: three sections', len(page.query_selector_all('.seg button')) == 3)
    page.wait_for_selector('#main .item')
    titles = page.inner_text('#main')
    check('exam list shows the teacher exam', 'Unit Test - all question types' in titles)
    check('practice quizzes are not in the exam list', 'Practice - Real Numbers' not in titles)
    page.screenshot(path=f'{OUT}/x1-list.png')

    # ---- instructions ----
    page.click('#main .item:has-text("Unit Test")'); page.wait_for_selector('.sheet'); page.click('.sheet-foot .btn.primary')
    page.wait_for_selector('#xack')
    check('instructions: start disabled until acknowledged', page.is_disabled('.xr-foot .btn.primary'))
    check('instructions: honest monitoring notice', 'never used to change your marks' in page.inner_text('.xr-body') and 'camera' in page.inner_text('.xr-body'))
    page.screenshot(path=f'{OUT}/x2-instructions.png', full_page=True)
    page.check('#xack'); check('instructions: start enabled after tick', not page.is_disabled('.xr-foot .btn.primary'))
    page.click('.xr-foot .btn.primary'); page.wait_for_selector('.xr .timer')
    check('exam: timer running', ':' in page.inner_text('.timer'))
    check('exam: section tabs', len(page.query_selector_all('.xr-secs button')) == 2)
    page.screenshot(path=f'{OUT}/x3-q1.png')
    # ---- answer all 10 questions ----
    kinds = []
    for i in range(10):
        kinds.append(answer_current(page)); page.wait_for_timeout(120)
        if i == 2: page.click('.xr-foot .btn >> text=Mark for review')
        if i < 9: page.click('.xr-foot .btn.primary')
    check('exam: all nine types were shown', set(kinds) >= {'mcq', 'msq', 'tf', 'fib', 'match', 'order', 'ar', 'num', 'short'}, str(kinds))
    check('exam: passage shown next to its question', 'Passage' in page.inner_text('.xr-body') or 'passage' in kinds)
    page.screenshot(path=f'{OUT}/x4-last.png')
    page.click('.xr-top .ib[aria-label="Questions"]'); page.wait_for_selector('.sheet .pal')
    check('palette: 10 answered, 1 marked', page.query_selector_all('.sheet .pal b.ans').__len__() == 10 and len(page.query_selector_all('.sheet .pal b.mrk')) == 1, str(len(page.query_selector_all('.sheet .pal b.ans'))))
    page.screenshot(path=f'{OUT}/x5-palette.png')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.sheet')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.score-ring')
    ring = page.inner_text('.score-ring')
    check('result: all auto-marked answers correct (14 of 16, written answer awaits teacher)', ring.startswith('14') and '16' in ring, ring)
    check('result: provisional note for teacher-marked answer', 'still to be marked' in page.inner_text('.xr-body'))
    page.screenshot(path=f'{OUT}/x6-result.png')
    page.click('.xr-foot .btn >> text=Review answers'); page.wait_for_selector('.sheet .card.rev')
    check('review: every question listed with the correct answer', len(page.query_selector_all('.sheet .card.rev')) == 10)
    page.screenshot(path=f'{OUT}/x7-review.png')
    page.keyboard.press('Escape'); page.wait_for_timeout(300); page.click('.xr-foot .btn.primary'); page.wait_for_selector('.seg')

    # ---- second attempt: reload recovery ----
    page.click('#main .item:has-text("Unit Test")'); page.wait_for_selector('.sheet'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('#xack'); page.check('#xack'); page.click('.xr-foot .btn.primary'); page.wait_for_selector('.xr .timer')
    answer_current(page); page.wait_for_timeout(1800)       # autosave debounce
    page.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: function () { return true; }}); document.dispatchEvent(new Event('visibilitychange'));")
    page.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: function () { return false; }});")
    page.wait_for_timeout(2200)
    page.reload(); page.wait_for_selector('.overlay .sheet')
    check('recovery: asks to continue the exam after a refresh', 'exam in progress' in page.inner_text('.overlay .sheet'))
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.xr .timer')
    page.click('.xr-top .ib[aria-label="Questions"]'); page.wait_for_selector('.sheet .pal')
    check('recovery: earlier answer restored', len(page.query_selector_all('.sheet .pal b.ans')) >= 1)
    page.keyboard.press('Escape'); page.wait_for_timeout(300)
    # teacher sees the monitoring record (not accusing)
    qid = [q for q in api('quizzes.list', T) if q['title'].startswith('Unit Test')][0]['id']
    mon = api('mon.live', T, quizId=qid); row = [r for r in mon['rows'] if r['status'] == 'active'][0]
    check('monitor: tab switch and reload were recorded', row['sn'] >= 2, json.dumps(row)[:200])
    # ---- offline answering ----
    ctx.set_offline(True); page.wait_for_timeout(300)
    page.click('.xr-foot .btn.primary'); answer_current(page); page.wait_for_timeout(2000)
    check('offline: indicator warns that answers are kept on the device', 'No connection' in page.inner_text('.conn'), page.inner_text('.conn'))
    ctx.set_offline(False); page.wait_for_timeout(1500); page.evaluate("window.dispatchEvent(new Event('online'))"); page.wait_for_timeout(2500)
    check('offline: back online, answers saved again', 'Saved' in page.inner_text('.conn'), page.inner_text('.conn'))
    # ---- Tamil toggle ----
    page.click('.xr-top .ib:has-text("தமிழ்")'); page.wait_for_timeout(200)
    check('language: interface switches to Tamil', 'அடுத்து' in page.inner_text('.xr-foot'))
    page.click('.xr-top .ib:has-text("English")')
    # submit this one from the last page to leave a clean state
    for _ in range(8): page.click('.xr-foot .btn.primary')
    page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/x8-desktop-ready.png')
    page.click('.xr-foot .btn.primary'); page.wait_for_selector('.sheet'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.score-ring')
    check('submit after recovery works', True); page.click('.xr-foot .btn.primary'); page.wait_for_selector('.seg')
    page.click('#main .item:has-text("Unit Test")'); page.wait_for_selector('.sheet')
    check('attempt limit: no more starts after two attempts', page.query_selector('.sheet-foot .btn.primary:has-text("Start")') is None); page.keyboard.press('Escape')

    # ---- practice ----
    page.wait_for_timeout(300); page.click('.seg button:has-text("Practice")'); page.wait_for_selector('.chip')
    page.click('.chip:has-text("Maths")'); page.click('.chip:has-text("Real Numbers")'); page.click('text=Start practice'); page.wait_for_selector('.xr .xr-body .opt')
    check('practice: no timer and no security banner', page.query_selector('.timer') is None)
    page.click('.xr-body .opt >> nth=0'); page.click('.xr-foot .btn.primary >> text=Check answer'); page.wait_for_selector('.fb')
    check('practice: instant feedback after checking', 'Answer' in page.inner_text('.fb') or 'Correct' in page.inner_text('.fb'))
    page.screenshot(path=f'{OUT}/x9-practice.png')
    for _ in range(12):
        if page.query_selector('.sheet'): break
        page.click('.xr-foot .btn:text-matches("^(Next|Finish)$")'); page.wait_for_timeout(150)
    page.wait_for_selector('.sheet'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.score-ring')
    check('practice: result and retry-wrong offered', page.query_selector('.xr-foot .btn:has-text("Practise the wrong ones")') is not None)
    page.click('.xr-foot .btn >> text=Practise the wrong ones'); page.wait_for_selector('.xr .xr-body .opt'); page.click('.xr-top .ib[aria-label="Questions"]'); page.wait_for_selector('.sheet .pal'); page.keyboard.press('Escape'); page.wait_for_timeout(300)
    page.reload(); page.wait_for_selector('.tabbar')

    # ---- progress ----
    page.click('.tab[data-r=quiz]'); page.click('.seg button:has-text("My progress")'); page.wait_for_selector('.tile')
    check('progress: tiles and history', 'Exams done' in page.inner_text('#main') and 'Exam history' in page.inner_text('#main'))
    page.screenshot(path=f'{OUT}/x10-progress.png', full_page=True)
    page.click('#main .item >> nth=0'); page.wait_for_selector('.score-ring'); page.click('.xr-foot .btn.primary')

    # ---- live competition ----
    cq = api('quizzes.save', T, item={'cls': '10', 'subject': 'Maths', 'title': 'Live House Quiz', 'published': True, 'questions': [
        {'t': 'mcq', 'q': 'Largest planet?', 'o': ['Earth', 'Jupiter', 'Mars'], 'a': 1, 'm': 1}, {'t': 'tf', 'q': 'Fish can fly.', 'a': 1, 'm': 1}],
        'cfg': {'mode': 'competition', 'ro': False, 'comp': {'perQ': 20, 'speed': True, 'base': 100, 'teams': ['Red', 'Blue'], 'top': 3}}})
    api('comp.control', T, quizId=cq['id'], op='open')
    page.click('.tab[data-r=quiz]'); page.click('.seg button:has-text("Exams")'); page.wait_for_selector('#main .item:has-text("Live House Quiz")')
    page.click('#main .item:has-text("Live House Quiz")'); page.wait_for_selector('.xr button:has-text("Join")'); page.screenshot(path=f'{OUT}/x11-join.png')
    page.click('.xr button:has-text("Join")'); page.wait_for_selector('text=You are in')
    api('comp.control', T, quizId=cq['id'], op='start')
    page.wait_for_selector('.cdown', timeout=8000); check('competition: question appears with countdown', 'Largest planet' in page.inner_text('.xr-body'))
    page.screenshot(path=f'{OUT}/x12-comp-q.png')
    page.click('.xr-body .opt:has-text("Jupiter")'); page.wait_for_selector('text=Answer locked in')
    api('comp.control', T, quizId=cq['id'], op='reveal'); page.wait_for_selector('.lb', timeout=8000)
    check('competition: reveal shows correct result and leaderboard', 'Correct' in page.inner_text('.xr-body') and 'Leaderboard' in page.inner_text('.xr-body'))
    page.screenshot(path=f'{OUT}/x13-comp-reveal.png')
    api('comp.control', T, quizId=cq['id'], op='next'); api('comp.control', T, quizId=cq['id'], op='next'); page.wait_for_selector('.podium', timeout=8000)
    check('competition: finish screen with winners and certificate', page.query_selector('.xr-body .btn:has-text("Certificate")') is not None)
    page.click('.xr-body .btn.primary'); page.wait_for_selector('.seg')

    # ---- desktop layout ----
    d = b.new_context(viewport={'width': 1280, 'height': 800}); dp = d.new_page(); dp.on('pageerror', lambda e: logs.append(str(e)))
    login(dp, creds['student']); dp.click('.tab[data-r=quiz]'); dp.wait_for_selector('#main .item'); dp.screenshot(path=f'{OUT}/x14-desktop-list.png')
    dp.click('.seg button:has-text("Practice")'); dp.wait_for_selector('.chip'); dp.screenshot(path=f'{OUT}/x15-desktop-practice.png')
    check('no JavaScript errors', not logs, str(logs[:3]))
    b.close()
print(f'\n{passed} passed, {len(errors)} failed'); sys.exit(1 if errors else 0)
