import json, os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(OUT, exist_ok=True)
errors, passed = [], 0
BASE = 'http://localhost:8789/'

def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, extra)

def login(page, user, pw):
    page.goto(BASE); page.wait_for_selector('.login')
    page.fill('input[placeholder=Username]', user); page.fill('input[placeholder=Password]', pw); page.click('button[type=submit]')
    page.wait_for_selector('.tabbar, .login h1:has-text("Set your own password")')
    if page.query_selector('.login h1:has-text("Set your own password")'):
        ins = page.query_selector_all('.login input[type=password]')
        ins[0].fill(pw); ins[1].fill('Teacher@1234'); ins[2].fill('Teacher@1234'); page.click('text=Save and continue')
        page.wait_for_selector('.tabbar')

def sheet_close(page):
    page.click('.overlay >> nth=-1 >> .sheet-head .icon-btn'); page.wait_for_timeout(300)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    page = ctx.new_page(); logs = []
    page.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    page.on('dialog', lambda d: d.accept())

    # ---- students are rejected ----
    page.goto(BASE); page.wait_for_selector('.login')
    page.fill('input[placeholder=Username]', creds['student']['username']); page.fill('input[placeholder=Password]', creds['student']['password']); page.click('button[type=submit]')
    page.wait_for_selector('.err:not(:empty)')
    check('students cannot use the admin app', 'student website' in page.inner_text('.err'))

    # ---- admin ----
    login(page, creds['admin']['username'], creds['admin']['password'])
    page.wait_for_selector('.stats'); page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/a01-home.png', full_page=True)
    check('home: stats + recent submissions', 'Students' in page.inner_text('#main') and 'Recent submissions' in page.inner_text('#main'))
    check('home: pending grading count', '4' in page.inner_text('.stat.hl'))

    # people
    page.click('.tab[data-r=people]'); page.wait_for_selector('#main .item'); page.wait_for_timeout(200)
    check('people: students listed', len(page.query_selector_all('#main .item')) == 13)
    page.screenshot(path=f'{OUT}/a02-people.png')
    page.select_option('#main .filters select >> nth=0', '9'); page.wait_for_timeout(500)
    check('people: class filter', len(page.query_selector_all('#main .item')) == 1)
    page.select_option('#main .filters select >> nth=0', ''); page.wait_for_timeout(400)
    page.fill('.search input', 'chitra'); page.wait_for_timeout(700)
    check('people: search', len(page.query_selector_all('#main .item')) == 1)
    page.fill('.search input', ''); page.wait_for_timeout(600)
    page.click('#main .item >> nth=0'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/a03-student-profile.png')
    check('people: student profile stats', 'Attendance' in page.inner_text('.sheet'))
    page.click('.sheet button:has-text("Reset password")'); page.wait_for_selector('.sheet-foot .btn.danger, .sheet-foot .btn.primary'); page.click('.sheet-foot .btn.primary')
    page.wait_for_selector('.cred-table'); check('people: reset shows new password once', 'password' in page.inner_text('.overlay >> nth=-1').lower())
    page.screenshot(path=f'{OUT}/a04-credentials.png'); sheet_close(page)

    page.click('button:has-text("Add")'); page.wait_for_selector('.sheet'); page.click('.sheet button:has-text("Add many students")')
    page.wait_for_selector('.sheet textarea')
    page.fill('.sheet textarea', 'Lakshmi P, 10, A, 21\nMohan R, 10, A, 22\nNisha K, 10, B, 3\n, 10, A, 99\nLakshmi dup, 10, A, 21')
    page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.cred-table')
    txt = page.inner_text('.overlay >> nth=-1')
    check('bulk: 3 created, 2 skipped', '3 logins created' in txt and 'Skipped 2' in txt, txt[:200])
    page.screenshot(path=f'{OUT}/a05-bulk.png'); sheet_close(page)

    page.click('button:has-text("Add")'); page.click('.sheet button:has-text("Add a teacher")'); page.wait_for_selector('.sheet input')
    ins = page.query_selector_all('.sheet input.input')
    ins[0].fill('Mr Karthik'); page.fill('.sheet input[placeholder=""]:nth-of-type(1)', '') if False else None
    page.fill('.sheet .field:has-text("Username") input', 'karthik'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.cred-table')
    check('staff account created', 'karthik' in page.inner_text('.overlay >> nth=-1')); sheet_close(page)
    page.click('.seg button:has-text("Staff")'); page.wait_for_selector('#main .item'); page.wait_for_timeout(300)
    check('people: staff tab lists teachers/admins', len(page.query_selector_all('#main .item')) >= 3)

    # content: lesson
    page.click('.tab[data-r=content]'); page.wait_for_selector('.seg'); page.wait_for_timeout(400)
    page.click('button:has-text("Add lesson")'); page.wait_for_selector('.sheet input')
    page.select_option('.sheet .field:has-text("Class") select', '10'); page.fill('.sheet .field:has-text("Subject") input', 'Maths'); page.fill('.sheet .field:has-text("Title") input', 'Quadratic equations notes')
    page.fill('.sheet textarea', 'Standard form ax^2+bx+c=0'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.toast.ok'); page.wait_for_timeout(500)
    check('lesson created', 'Quadratic equations notes' in page.inner_text('#main'))
    page.screenshot(path=f'{OUT}/a06-content-lessons.png')

    # notice
    page.click('.seg button:has-text("Notices")'); page.wait_for_selector('.seg'); page.wait_for_timeout(300)
    page.click('button:has-text("New notice")'); page.wait_for_selector('.sheet input')
    page.fill('.sheet .field:has-text("Title") input', 'PTM on Saturday'); page.fill('.sheet textarea', 'Parent teacher meeting at 10 AM.'); page.click('.sheet .check'); page.click('.sheet-foot .btn.primary')
    page.wait_for_selector('.toast.ok'); page.wait_for_timeout(500); check('notice created + pinned', 'PTM on Saturday' in page.inner_text('#main') and 'Pinned' in page.inner_text('#main'))

    # homework + grading
    page.click('.seg button:has-text("Homework")'); page.wait_for_selector('#main .item'); page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/a07-homework.png')
    page.click('#main .item:has-text("Exercise 1.1")'); page.wait_for_selector('.sheet .tcount'); page.click('.sheet button:has-text("View submissions")')
    page.wait_for_selector('.sheet .seg'); page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/a08-submissions.png')
    page.click('.sheet .item:has-text("Bala")')
    page.wait_for_selector('.overlay >> nth=-1 >> input[type=number]')
    page.fill('.overlay >> nth=-1 >> input[type=number]', '8.5'); page.fill('.overlay >> nth=-1 >> textarea', 'Good work'); page.screenshot(path=f'{OUT}/a09-grade.png')
    page.click('.overlay >> nth=-1 >> .sheet-foot .btn.primary'); page.wait_for_selector('.toast.ok'); page.wait_for_timeout(600)
    check('graded: badge shows marks', '8.5 / 10' in page.inner_text('.overlay >> nth=-1'))
    sheet_close(page); page.wait_for_timeout(300)

    # quiz: create with import
    page.click('.seg button:has-text("Quizzes")'); page.wait_for_selector('.seg'); page.wait_for_timeout(400)
    check('quiz list shows seeded quizzes', 'Real Numbers - Quick Check' in page.inner_text('#main'))
    page.click('button:has-text("New quiz")'); page.wait_for_selector('.sheet .seg'); page.wait_for_timeout(400)
    page.fill('.sheet .field:has-text("Title") input', 'Algebra warm-up')
    page.click('.sheet .seg button:has-text("Questions")'); page.wait_for_timeout(300)
    page.click('button:has-text("Paste / import")'); page.wait_for_selector('.overlay >> nth=-1 >> textarea'); page.wait_for_timeout(300)
    page.fill('.overlay >> nth=-1 >> textarea >> nth=0', '1. What is the square of 9?\na) 18\nb) 81\nc) 72\nd) 99\nAnswer: b\n\n2. Value of pi (approx)?\na) 3.14\nb) 2.14\nc) 4.14\nd) 5.14\nAnswer: a\n\n3. Broken one\na) only one option\nAnswer: a')
    page.click('.overlay >> nth=-1 >> button:has-text("Read the reply")'); page.wait_for_timeout(400)
    t = page.inner_text('.overlay >> nth=-1')
    check('import: finds 3, flags the unusable one', 'Need fixing' in t and page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=2').startswith('1'), t[:300])
    page.screenshot(path=f'{OUT}/a10-import.png')
    page.click('.overlay >> nth=-1 >> .sheet-foot .btn.primary'); page.wait_for_selector('.confirm-msg')
    check('import warns that one is left out', '2 of 3' in page.inner_text('.confirm-msg'), page.inner_text('.confirm-msg'))
    page.click('.overlay >> nth=-1 >> .sheet-foot .btn.primary'); page.wait_for_timeout(600)
    check('import: 2 questions added to the builder', page.inner_text('.overlay >> nth=-1').count('square of 9') >= 1 and 'pi' in page.inner_text('.overlay >> nth=-1'), page.inner_text('.overlay >> nth=-1')[:300])
    page.screenshot(path=f'{OUT}/a11-quiz-editor.png', full_page=False)
    page.click('.overlay >> nth=-1 >> .sheet-foot .btn.primary'); page.wait_for_selector('.toast.ok'); page.wait_for_timeout(600)
    check('quiz saved', 'Algebra warm-up' in page.inner_text('#main'))
    page.click('#main .item:has-text("Algebra warm-up")'); page.wait_for_selector('.sheet button:has-text("Publish to students")'); page.click('.sheet button:has-text("Publish to students")')
    page.wait_for_selector('.toast.ok'); page.wait_for_timeout(700)
    check('quiz published', 'Open' in page.inner_text('#main .item:has-text("Algebra warm-up")'))
    page.click('#main .item:has-text("Quick Check")'); page.click('.sheet button:has-text("Results and analysis")'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(300)
    check('quiz results sheet', 'Attempts' in page.inner_text('.overlay >> nth=-1')); sheet_close(page)

    # records: attendance
    page.click('.tab[data-r=records]'); page.wait_for_selector('.seg'); page.wait_for_timeout(400)
    page.select_option('#main .card select >> nth=0', '10'); page.select_option('#main .card select >> nth=1', 'A'); page.click('button:has-text("Load students")')
    page.wait_for_selector('.srow'); page.wait_for_timeout(200)
    page.click('button:has-text("All present")'); page.click('.srow >> nth=1 >> button.A'); page.click('.srow >> nth=2 >> button.L')
    cnt = page.inner_text('.tcount')
    check('attendance: counts update live', '1\nPresent' not in cnt and 'Absent' in cnt, cnt.replace('\n', ' '))
    page.screenshot(path=f'{OUT}/a12-attendance.png')
    page.click('.savebar .btn.primary'); page.wait_for_selector('.toast.ok'); check('attendance saved', True)

    # marks
    page.click('.seg button:has-text("Marks")'); page.wait_for_selector('.seg'); page.wait_for_timeout(300)
    page.select_option('#main .card select >> nth=0', '10')
    page.fill('#main .field:has-text("Exam name") input', 'Unit Test 2'); page.fill('#main .field:has-text("Subject") input', 'Maths'); page.fill('#main .field:has-text("Maximum marks") input', '25')
    page.click('button:has-text("Load students")'); page.wait_for_selector('.mark-in'); page.wait_for_timeout(200)
    ins = page.query_selector_all('.mark-in'); ins[0].fill('22'); ins[1].fill('19.5')
    page.screenshot(path=f'{OUT}/a13-marks.png')
    page.click('.savebar .btn.primary'); page.wait_for_selector('.toast.ok'); check('marks saved', True)
    ins[2].fill('99'); page.click('.savebar .btn.primary'); page.wait_for_selector('.toast.bad'); check('marks over max rejected', True)

    # report
    page.click('.seg button:has-text("Report")'); page.wait_for_selector('.seg'); page.wait_for_timeout(300)
    page.select_option('#main .card select >> nth=0', '10'); page.fill('#main .card input[type=date] >> nth=0', '2026-12-01'); page.click('button:has-text("Show report")')
    page.wait_for_selector('table.tbl'); page.wait_for_timeout(200); page.screenshot(path=f'{OUT}/a14-report.png')
    check('attendance report table', 'Arun' in page.inner_text('#main'))

    # more / timetable / subjects / settings / log
    page.click('.tab[data-r=more]'); page.wait_for_selector('.item'); page.screenshot(path=f'{OUT}/a15-more.png')
    page.click('a.item:has-text("Timetable")'); page.wait_for_selector('.filters'); page.wait_for_timeout(600)
    page.select_option('#main .filters select >> nth=0', '10'); page.select_option('#main .filters select >> nth=1', 'A'); page.wait_for_selector('.tt-day'); page.screenshot(path=f'{OUT}/a16-timetable.png')
    check('timetable renders days', 'Monday' in page.inner_text('#main'))
    page.goto(BASE + '#/subjects'); page.wait_for_selector('.chips'); page.wait_for_timeout(600)
    page.click('.chip:has-text("Class 9")'); page.wait_for_timeout(500); page.click('button:has-text("Add")'); page.wait_for_selector('.sheet input')
    page.fill('.sheet .field:has-text("Subject name") input', 'Maths, Science'); page.click('.sheet-foot .btn.primary'); page.wait_for_selector('.toast.ok'); page.wait_for_timeout(700)
    check('subjects added (comma list)', 'Maths' in page.inner_text('#main') and 'Science' in page.inner_text('#main'))
    page.goto(BASE + '#/settings'); page.wait_for_selector('.card input'); page.wait_for_timeout(500)
    page.fill('.card .field:has-text("Academic year") input', '2026-27 (Term 2)'); page.click('button:has-text("Save settings")'); page.wait_for_selector('.toast.ok'); check('settings saved', True)
    page.goto(BASE + '#/log'); page.wait_for_selector('#main .item'); check('activity log has entries', len(page.query_selector_all('#main .item')) > 5)

    # ---- teacher restrictions ----
    c2 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True); t = c2.new_page(); t.on('console', lambda m: logs.append('T:' + m.text) if m.type == 'error' else None)
    login(t, creds['teacher']['username'], creds['teacher']['password']); t.wait_for_selector('.stats')
    t.click('.tab[data-r=people]'); t.wait_for_selector('.pagehead h1:has-text("People")'); t.wait_for_selector('#main .item'); t.wait_for_timeout(300)
    check('teacher: no Add button on People', not t.query_selector('button:has-text("Add")'))
    t.click('.tab[data-r=more]'); t.wait_for_selector('.item'); mt = t.inner_text('#main')
    check('teacher: no settings/subjects/log', 'School settings' not in mt and 'Activity log' not in mt and 'Subjects' not in mt)
    t.screenshot(path=f'{OUT}/a17-teacher-more.png')

    # desktop
    d = b.new_context(viewport={'width': 1200, 'height': 800}).new_page(); login(d, creds['admin']['username'], creds['admin']['password']); d.wait_for_selector('.stats'); d.screenshot(path=f'{OUT}/a18-desktop.png')

    bad_logs = [l for l in logs if 'Failed to load resource' not in l]
    check('no console errors', not bad_logs, str(bad_logs[:5]))
    b.close()

print(f'\n{passed} passed, {len(errors)} failed', errors)
sys.exit(1 if errors else 0)
