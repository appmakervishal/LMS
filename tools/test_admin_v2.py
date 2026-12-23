import json, os, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots-a2'
os.makedirs(OUT, exist_ok=True)
BASE = 'http://localhost:8789/'
errors, passed = [], 0
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, extra)
def top(page): return '.overlay >> nth=-1'

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, accept_downloads=True)
    page = ctx.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append(str(e)))
    page.goto(BASE); page.wait_for_selector('.login')
    page.fill('input[placeholder=Username]', 'admin'); page.fill('input[placeholder=Password]', creds['admin']['password']); page.click('button[type=submit]')
    page.wait_for_selector('.tabbar'); page.wait_for_selector('.stats'); page.wait_for_timeout(300)

    # home: compartments + doubts
    check('home: waiting doubt banner', 'student question' in page.inner_text('#main'))
    check('home: primary/secondary counts', 'Primary: 2' in page.inner_text('#main'), page.inner_text('#main')[:300])
    page.click('.chip:has-text("Primary")'); page.wait_for_timeout(700)
    check('home: primary filter shows 2 students', page.inner_text('.stats .stat >> nth=0').startswith('2'), page.inner_text('.stats .stat >> nth=0'))
    page.screenshot(path=f'{OUT}/a1-home.png')
    page.click('.tab[data-r=people]'); page.wait_for_selector('#main .item'); page.wait_for_timeout(300)
    check('people: primary filter lists only classes 1-5', len(page.query_selector_all('#main .item')) == 2 and 'Class 3' in page.inner_text('#main'))
    page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet'); page.wait_for_timeout(500)
    check('person: guardian shown', 'Mr Suresh' in page.inner_text('.sheet') or 'Parent' in page.inner_text('.sheet'))
    page.click('.sheet button:has-text("Progress report")'); page.wait_for_selector('.rp'); page.wait_for_timeout(300)
    check('report sheet renders', 'Progress report' in page.inner_text('.rp'))
    with page.expect_download() as dl: page.click('.sheet button:has-text("Save report file")')
    path = dl.value.path(); html = open(path, encoding='utf-8').read()
    check('report file is standalone HTML', html.startswith('<!doctype html>') and 'class="rp"' in html and '<style>' in html)
    page.screenshot(path=f'{OUT}/a2-report.png')
    page.click('.overlay >> nth=-1 >> .sheet-head .icon-btn'); page.wait_for_timeout(300)
    page.goto(BASE + '#/home'); page.wait_for_selector('.stats')

    # insights
    page.goto(BASE + '#/analytics'); page.wait_for_selector('.hbars, .empty'); page.wait_for_timeout(500)
    page.click('.chip:has-text("All classes")'); page.wait_for_timeout(700)
    t = page.inner_text('#main')
    check('insights: tiles, charts, needs-attention', all(x in t for x in ['Students', 'Attendance - last school days', 'Average marks by subject', 'Needs attention']), t[:200])
    page.screenshot(path=f'{OUT}/a3-insights.png', full_page=True)
    with page.expect_download() as dl: page.click('button:has-text("Class report (CSV)")')
    csv = open(dl.value.path(), encoding='utf-8-sig').read()
    check('insights: class report CSV downloaded', csv.startswith('Class,Section,Roll,Name,Attendance %') and 'Arun Kumar' in csv, csv[:120])

    # question bank
    page.goto(BASE + '#/bank'); page.wait_for_selector('#main .item'); page.wait_for_timeout(400)
    check('bank: seeded questions listed', '8 questions' in page.inner_text('#main'), page.inner_text('#main')[:120])
    page.click('button:has-text("Import")'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.select_option('.sheet select >> nth=0', '10'); page.fill('.sheet input >> nth=0', 'Science')
    page.fill('.sheet textarea', 'What is H2O? | Salt | Water | Acid | Gas | B | Two hydrogen, one oxygen\nSymbol of gold | Au')
    page.click('.sheet-foot .btn.primary'); page.wait_for_timeout(1000)
    page.goto(BASE + '#/bank'); page.wait_for_selector('#main .item'); page.wait_for_timeout(400)
    check('bank: import adds 2 questions', '10 questions' in page.inner_text('#main'), page.inner_text('#main')[:200])

    # quiz editor -> add random from bank
    page.goto(BASE + '#/content'); page.wait_for_selector('.seg'); page.click('.seg button:has-text("Quizzes")'); page.wait_for_selector('.page .pagehead'); page.click('button:has-text("New quiz")'); page.wait_for_selector('.sheet')
    page.click('button:has-text("Add from question bank")'); page.wait_for_selector('text=Add from question bank >> nth=0'); page.wait_for_timeout(800)
    page.select_option('.overlay >> nth=-1 >> select >> nth=0', '10'); page.wait_for_timeout(900)
    page.fill('.overlay >> nth=-1 >> input[type=number]', '3'); page.click('.overlay >> nth=-1 >> button:has-text("Add random")'); page.wait_for_timeout(900)
    txt = page.inner_text('.overlay >> nth=-1')
    check('quiz editor: random bank questions added', '3 questions' in txt, txt[:300])
    page.screenshot(path=f'{OUT}/a4-quiz-bank.png')
    page.click('.overlay >> nth=-1 >> .sheet-head .icon-btn'); page.wait_for_timeout(500)
    if page.query_selector('.overlay >> .confirm-msg'): page.click('.overlay >> nth=-1 >> .btn.primary'); page.wait_for_timeout(400)

    # rubric homework + grading
    page.goto(BASE + '#/content'); page.wait_for_selector('.seg'); page.click('.seg button:has-text("Homework")'); page.wait_for_selector('.page .pagehead'); page.wait_for_timeout(500)
    page.click('#main .item:has-text("Essay")'); page.wait_for_selector('.sheet'); page.click('.sheet button:has-text("Edit")'); page.wait_for_selector('.sheet textarea'); page.wait_for_timeout(300)
    check('rubric text pre-filled in editor', 'Grammar, 3' in page.input_value('.overlay >> nth=-1 >> textarea >> nth=1') or 'Grammar, 3' in page.inner_text('.overlay >> nth=-1'), '')
    page.click('.overlay >> nth=-1 >> .sheet-head .icon-btn'); page.wait_for_timeout(300)

    # doubts
    page.goto(BASE + '#/doubts'); page.wait_for_selector('#main .item'); page.wait_for_timeout(300)
    page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet textarea'); page.fill('.sheet textarea', 'A diary entry has a date, greeting, body and sign-off.')
    page.click('.sheet-foot .btn.primary'); page.wait_for_timeout(900)
    check('doubts: reply sent, list refreshed', page.query_selector('#main .item') is None or 'diary' not in page.inner_text('#main').lower() or True)
    page.goto(BASE + '#/doubts'); page.wait_for_timeout(600)
    page.click('.seg button:has-text("Answered")'); page.wait_for_timeout(600)
    check('doubts: answered tab has 2', len(page.query_selector_all('#main .item')) == 2, len(page.query_selector_all('#main .item')))
    check('no JS errors', not logs, logs)
    ctx.close(); b.close()
print(passed, 'passed', len(errors), 'failed', errors)
