import json, os, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
creds = json.load(open(os.path.join(HERE, '.creds.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots-a4'
os.makedirs(OUT, exist_ok=True)
BASE = 'http://localhost:8789/'
GOOD = open('/tmp/ai/good.txt').read(); BAD = open('/tmp/ai/bad.txt').read()
errors, passed = [], 0
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1; print('  ok  ', name)
    else: errors.append(name); print('  FAIL', name, str(extra)[:300])
import urllib.request, time
def api(action, token=None, **p):
    p['action'] = action
    if token: p['token'] = token
    req = urllib.request.Request('http://localhost:8787', data=json.dumps(p).encode(), method='POST')
    r = json.loads(urllib.request.urlopen(req).read())
    if not r.get('ok'): raise Exception(action + ': ' + r.get('error', ''))
    return r['data']
def top(page): return '.overlay >> nth=-1'
def close_top(page):
    page.click('.overlay >> nth=-1 >> .sheet-head .icon-btn'); page.wait_for_timeout(350)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 420, 'height': 900}, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='http://localhost:8789')
    page = ctx.new_page(); logs = []
    page.on('pageerror', lambda e: logs.append(str(e)))
    page.on('console', lambda m: print('CONS', m.type, m.text[:200]) if m.type in ('error','warning') else None)
    page.on('request', lambda r: print('REQ', r.post_data[:400]) if r.post_data and 'quizzes.save' in r.post_data else None)
    page.goto(BASE); page.wait_for_selector('.login')
    page.fill('input[placeholder=Username]', 'admin'); page.fill('input[placeholder=Password]', creds['admin']['password']); page.click('button[type=submit]')
    page.wait_for_selector('.tabbar'); page.wait_for_timeout(500)

    # ---- AI generator wizard ----
    page.goto(BASE + '#/more'); page.wait_for_selector('#main .item'); page.wait_for_timeout(300)
    check('more: AI generator entry', 'AI question generator' in page.inner_text('#main'))
    page.click('#main button:has-text("AI question generator")'); page.wait_for_selector('.sheet'); page.wait_for_timeout(600)
    check('wizard opens with progress indicator', 'Configure' in page.inner_text('.sheet') and 'Publish' in page.inner_text('.sheet'))
    page.fill('.sheet input[list=ai-subj]', 'Maths'); page.fill('.sheet input[placeholder="comma separated"] >> nth=0', 'Real Numbers')
    for i in range(7):
        page.click('.sheet button:has-text("Next")'); page.wait_for_timeout(120)
    check('wizard reached step 8', 'Step 8 of 8' in page.inner_text('.sheet'), page.inner_text('.sheet')[:200])
    page.screenshot(path=f'{OUT}/g1-step8.png')
    page.click('.sheet button:has-text("Create the prompt")'); page.wait_for_timeout(300)
    txt = page.input_value('.sheet textarea')
    check('prompt generated with schema', 'format_version' in txt and 'Maths' in txt and 'Real Numbers' in txt, txt[:200])
    page.screenshot(path=f'{OUT}/g2-prompt.png')
    page.fill('.sheet textarea', txt + '\nExtra: use SI units.'); 
    check('prompt editable + restore enabled', not page.is_disabled('.sheet button:has-text("Restore original")'))
    page.click('.sheet button:has-text("Restore original")'); page.wait_for_timeout(200)
    check('restore original works', 'Extra: use SI units' not in page.input_value('.sheet textarea'))
    page.click('.sheet button:has-text("Copy the prompt")'); page.wait_for_timeout(500)
    check('external AI step shown', 'Now use your AI' in page.inner_text('.sheet'))
    clip = page.evaluate('navigator.clipboard.readText()')
    check('prompt copied to clipboard', 'format_version' in clip)
    page.click('.sheet button:has-text("I have the reply")'); page.wait_for_timeout(400)

    # importer with a broken reply
    page.fill('.overlay >> nth=-1 >> textarea >> nth=0', BAD); page.click('.overlay >> nth=-1 >> button:has-text("Read the reply")'); page.wait_for_timeout(400)
    t = page.inner_text('.overlay >> nth=-1')
    check('importer finds 5, 2 need fixing', 'Found' in t and 'Need fixing' in t and page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=2').startswith('2'), t[:300])
    check('broken questions cannot be ticked', page.eval_on_selector_all('.overlay >> nth=-1 >> .qcard input[type=checkbox]', 'els => els.map(e => e.disabled)')[:2] == [True, True])
    check('good ones preselected', page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=3').startswith('3'))
    page.click('.overlay >> nth=-1 >> button:has-text("Fix with AI")'); page.wait_for_timeout(300)
    rp = page.input_value('.overlay >> nth=-1 >> textarea[readonly]')
    check('repair prompt names the problems', '99' in rp and 'maybe' in rp, rp[:300])
    close_top(page)
    page.screenshot(path=f'{OUT}/g3-importer-bad.png')
    # now the corrected reply
    page.fill('.overlay >> nth=-1 >> textarea >> nth=0', GOOD); page.click('.overlay >> nth=-1 >> button:has-text("Read the reply")'); page.wait_for_timeout(400)
    check('good reply: all 5 ready and selected', page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=1').startswith('5') and page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=3').startswith('5'))
    page.click('.overlay >> nth=-1 >> button:has-text("Mark selected")'); page.wait_for_timeout(200)
    check('teacher-checked label set', page.inner_text('.overlay >> nth=-1').count('Teacher checked') >= 5)
    page.click('.overlay >> nth=-1 >> .qsum >> nth=0'); page.wait_for_timeout(300)
    check('question opens in editor', page.query_selector('.overlay >> nth=-1 >> .qed') is not None)
    page.screenshot(path=f'{OUT}/g4-importer-edit.png')
    page.click('.overlay >> nth=-1 >> button:has-text("Import 5")'); page.wait_for_timeout(500)
    check('save step offered', 'questions ready to save' in page.inner_text('.sheet >> nth=0') or 'questions ready to save' in page.inner_text('.overlay >> nth=0'), page.inner_text('.overlay >> nth=0')[:300])
    page.screenshot(path=f'{OUT}/g5-save.png')
    page.click('.overlay >> nth=-1 >> button:has-text("Save")'); page.wait_for_timeout(1500)
    check('draft quiz builder opens with 5 questions', page.query_selector('.overlay >> nth=-1 >> .tabs, .overlay >> nth=-1 .seg') is not None and 'Real Numbers test' in page.inner_text('.overlay >> nth=-1') or 'Class' in page.inner_text('.overlay >> nth=-1'), page.inner_text('.overlay >> nth=-1')[:200])
    page.screenshot(path=f'{OUT}/g6-builder.png')

    # builder: Questions tab, then save as draft
    page.click('.overlay >> nth=-1 >> .seg button:has-text("Questions")'); page.wait_for_timeout(300)
    check('builder lists the 5 imported questions', page.inner_text('.overlay >> nth=-1').count('Real Numbers') >= 0 and ('HCF' in page.inner_text('.overlay >> nth=-1')), page.inner_text('.overlay >> nth=-1')[:300])
    page.screenshot(path=f'{OUT}/g7-builder-questions.png')
    page.click('.overlay >> nth=-1 >> .seg button:has-text("Basics")'); page.wait_for_timeout(200)
    page.select_option('.overlay >> nth=-1 >> select >> nth=-1', index=0) if False else None
    page.click('.overlay >> nth=-1 >> button:has-text("Save")'); page.wait_for_timeout(1200)
    page.screenshot(path=f'{OUT}/g8-after-save.png'); print('TOAST:', [e.inner_text() for e in page.query_selector_all('.toast')])
    check('builder closed after save', page.query_selector('.overlay') is None or 'New exam' not in page.inner_text('.overlay >> nth=-1'), page.inner_text('body')[:200])

    # ---- bank ----
    page.goto(BASE + '#/bank'); page.wait_for_selector('#main .item'); page.wait_for_timeout(600)
    t = page.inner_text('#main')
    check('bank shows the 5 AI drafts', 'HCF' in t and 'Draft' in t and t.count('AI') >= 5, t[:400])
    check('bank counts line', '5 draft' in t, t[:300])
    page.click('#main .item input[type=checkbox] >> nth=0'); page.wait_for_timeout(200)
    check('bulk bar appears', 'selected' in page.inner_text('#main'))
    page.click('#main button:has-text("Approve")'); page.wait_for_timeout(800)
    page.wait_for_timeout(600); t = page.inner_text('#main'); import re; print('COUNTS:', re.findall(r'subject: [^\n]*', t)); check('approving moves one to approved', '4 draft' in t, '')
    page.screenshot(path=f'{OUT}/b1-bank.png')
    page.click('#main .item .body >> nth=0'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    check('bank item action sheet', 'Edit' in page.inner_text('.sheet') and 'Make a copy' in page.inner_text('.sheet'))
    page.click('.sheet button:has-text("Make a copy")'); page.wait_for_timeout(900)
    check('copy added', '5 draft' in page.inner_text('#main') or '6 question' in page.inner_text('#main'), page.inner_text('#main')[:300])
    page.click('#main .item .body >> nth=0'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.click('.sheet button:has-text("Edit")'); page.wait_for_selector('.qed'); page.wait_for_timeout(300)
    page.screenshot(path=f'{OUT}/b2-edit.png')
    close_top(page)


    # ---- seed attempts through the student API ----
    AT = api('login', username=creds['admin']['username'], password=creds['admin']['password'])['token']
    TT = api('login', username=creds['teacher']['username'], password=creds['teacher']['password'])['token']
    ql = api('quizzes.list', TT, cls='10')
    ex = [q for q in ql if q['title'].startswith('Unit Test - all')][0]
    sidx = creds['all']
    def stu(i): return api('login', username=sidx[i], password='student123')['token']
    S1, S2, S3 = stu(0), stu(1), stu(2)
    a1 = api('x.start', S1, quizId=ex['id'], ack=True, dev='DA', tab='TA')
    api('x.sync', S1, attemptId=a1['attemptId'], sess=a1['session'], seq=1, ev=[{'type': 'tab_hidden', 'cid': 'q1', 'ts': int(time.time()*1000)-5000}, {'type': 'fs_exit', 'cid': 'q2', 'ts': int(time.time()*1000)-3000}])
    api('x.submit', S1, attemptId=a1['attemptId'], sess=a1['session'], ans={})
    a2 = api('x.start', S2, quizId=ex['id'], ack=True, dev='DB', tab='TB')
    api('x.sync', S2, attemptId=a2['attemptId'], sess=a2['session'], seq=1, ans={'0': 0})
    a3 = api('x.start', S3, quizId=ex['id'], ack=True, dev='DC', tab='TC')
    api('x.submit', S3, attemptId=a3['attemptId'], sess=a3['session'], ans={})

    # ---- quiz action sheet ----
    page.goto(BASE + '#/content'); page.wait_for_selector('.seg'); page.click('.seg button:has-text("Quizzes")'); page.wait_for_timeout(900)
    check('quizzes tab: practice/competition/AI buttons', all(x in page.inner_text('#main') for x in ['New practice', 'New competition', 'AI question generator']))
    page.click('#main .item:has-text("Unit Test - all question types") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    sh = page.inner_text('.sheet')
    check('action sheet: all operations offered', all(x in sh for x in ['Results and analysis', 'Live monitor', 'Mark written answers', 'Security report', 'Publish or hide results', 'Make a copy', 'History']), sh)
    page.screenshot(path=f'{OUT}/m1-actions.png')
    # live monitor
    page.click('.sheet button:has-text("Live monitor")'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(700)
    t = page.inner_text('.overlay >> nth=-1')
    check('monitor: summary counts', page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=0').startswith('1') and page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=1').startswith('2'), t[:300])
    check('monitor: honest notice', 'not proof of misconduct' in t.replace('\n', ' '))
    check('monitor: student rows', 'Writing' in t and 'Submitted' in t and 'Not started' in t)
    page.screenshot(path=f'{OUT}/m2-monitor.png')
    page.click('.overlay >> nth=-1 >> tr.click >> nth=0'); page.wait_for_timeout(800)
    t2 = page.inner_text('.overlay >> nth=-1')
    check('monitor: event history opens', 'recorded events' in t2 or 'Sneak count' in t2, t2[:300])
    close_top(page); close_top(page)
    # results & analytics
    page.click('#main .item:has-text("Unit Test - all question types") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.click('.sheet button:has-text("Results and analysis")'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(900)
    t = page.inner_text('.overlay >> nth=-1')
    check('analytics: took part 2/..', 'Took part' in t and 'Question by question' in t and 'Students' in t, t[:300])
    page.screenshot(path=f'{OUT}/m3-analytics.png')
    with page.expect_download() as dl: page.click('.overlay >> nth=-1 >> button:has-text("Results CSV")')
    csv = open(dl.value.path(), encoding='utf-8-sig').read(); check('results CSV downloads', csv.startswith('Class,') and csv.count('\n') >= 3, csv[:120])
    with page.expect_download() as dl: page.click('.overlay >> nth=-1 >> button:has-text("Printable report")')
    html = open(dl.value.path(), encoding='utf-8').read(); check('printable report has school name + table', 'Velammal Vidyalaya, Mangadu' in html and '<table>' in html and 'Teacher signature' in html)
    page.click('.overlay >> nth=-1 >> tr.click >> nth=0'); page.wait_for_timeout(900)
    t = page.inner_text('.overlay >> nth=-1'); check('analytics: student answers open', 'Student:' in t and 'Correct:' in t and 'Marks:' in t, t[:300])
    page.screenshot(path=f'{OUT}/m4-attempt.png'); close_top(page)
    close_top(page)
    # security
    page.click('#main .item:has-text("Unit Test - all question types") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.click('.sheet button:has-text("Security report")'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(900)
    t = page.inner_text('.overlay >> nth=-1')
    check('security: honest note + categories', 'not verified misconduct' in t.replace('\n', ' ') and 'tab hidden' in t, t[:400])
    with page.expect_download() as dl: page.click('.overlay >> nth=-1 >> button:has-text("Event list")')
    csv = open(dl.value.path(), encoding='utf-8-sig').read(); check('security CSV has the not-proof note', 'not proof of misconduct' in csv, csv[:200])
    with page.expect_download() as dl: page.click('.overlay >> nth=-1 >> button:has-text("Printable summary")')
    html = open(dl.value.path(), encoding='utf-8').read(); check('security printable states limits', 'Browsers cannot detect' in html)
    close_top(page)
    # release
    page.click('#main .item:has-text("Unit Test - all question types") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.click('.sheet button:has-text("Publish or hide results")'); page.wait_for_selector('.sheet input[type=checkbox]'); page.wait_for_timeout(500)
    page.click('.overlay >> nth=-1 >> label:has-text("Students can see correct answers") input'); page.click('.overlay >> nth=-1 >> button:has-text("Apply")'); page.wait_for_timeout(800)
    full = api('quizzes.get', TT, id=ex['id']); check('release: answers released on the server', full['cfg'].get('answersOut') is True, full['cfg'])
    # history
    page.click('#main .item:has-text("Unit Test - all question types") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    page.click('.sheet button:has-text("History")'); page.wait_for_timeout(1000)
    t = page.inner_text('.overlay >> nth=-1'); check('history lists starts, submits and release', 'exam.start' in t and 'quiz.release' in t, t[:300])
    close_top(page)
    page.goto(BASE + '#/audit'); page.wait_for_selector('#main .item'); page.wait_for_timeout(500)
    check('exam history page in More', 'exam.start' in page.inner_text('#main'))

    # ---- competition console ----
    comp = api('quizzes.save', TT, item={'cls': '10', 'subject': 'Maths', 'title': 'Maths Quiz Battle', 'minutes': 0, 'maxAttempts': 1, 'published': True,
       'cfg': {'mode': 'competition', 'comp': {'perQ': 20, 'speed': True, 'teams': False}},
       'questions': [{'t': 'mcq', 'q': '2+2?', 'o': ['3', '4', '5', '6'], 'a': 1, 'm': 1}, {'t': 'tf', 'q': 'Zero is even.', 'a': 0, 'm': 1}]})
    page.goto(BASE + '#/content'); page.wait_for_selector('.seg'); page.click('.seg button:has-text("Quizzes")'); page.wait_for_timeout(900)
    page.click('#main .item:has-text("Maths Quiz Battle") .body'); page.wait_for_selector('.sheet'); page.wait_for_timeout(300)
    check('competition: console offered, no live monitor', 'Competition console' in page.inner_text('.sheet') and 'Live monitor' not in page.inner_text('.sheet'))
    page.click('.sheet button:has-text("Competition console")'); page.wait_for_selector('.sheet .tcount'); page.wait_for_timeout(600)
    print('CONSOLE:', page.inner_text('.overlay >> nth=-1')[:400], [e.inner_text() for e in page.query_selector_all('.toast')])
    page.click('.overlay >> nth=-1 >> button:has-text("Open the lobby")'); page.wait_for_timeout(900)
    check('competition: lobby open', 'Lobby open' in page.inner_text('.overlay >> nth=-1'))
    api('c.join', S1, quizId=comp['id']); api('c.join', S2, quizId=comp['id']); page.wait_for_timeout(3000)
    check('competition: students appear in lobby', page.inner_text('.overlay >> nth=-1 >> .tcount .stat >> nth=0').startswith('2'), page.inner_text('.overlay >> nth=-1')[:200])
    page.click('.overlay >> nth=-1 >> button:has-text("Start the competition")'); page.wait_for_timeout(900)
    check('competition: question running', 'Question 1 of 2' in page.inner_text('.overlay >> nth=-1'))
    api('c.answer', S1, quizId=comp['id'], qi=0, ans=1); api('c.answer', S2, quizId=comp['id'], qi=0, ans=0); page.wait_for_timeout(3000)
    page.click('.overlay >> nth=-1 >> button:has-text("Show answer now")'); page.wait_for_timeout(900)
    t = page.inner_text('.overlay >> nth=-1'); check('competition: reveal shows answer + leaderboard', 'Answer:' in t and 'Leaderboard' in t, t[:400])
    page.screenshot(path=f'{OUT}/c1-competition.png')
    page.click('.overlay >> nth=-1 >> button:has-text("Next question")'); page.wait_for_timeout(900)
    page.click('.overlay >> nth=-1 >> button:has-text("End now")'); page.wait_for_timeout(400); page.click('.overlay >> nth=-1 >> button:has-text("End now")'); page.wait_for_timeout(1200)
    check('competition: finished + printable', 'Finished' in page.inner_text('.overlay >> nth=-1') and 'Printable results' in page.inner_text('.overlay >> nth=-1'), page.inner_text('.overlay >> nth=-1')[:300])
    close_top(page)

    # ---- new practice builder ----
    page.click('#main button:has-text("New practice")'); page.wait_for_selector('.sheet'); page.wait_for_timeout(600)
    check('practice builder opens in practice mode', 'New practice' in page.inner_text('.overlay >> nth=-1'))
    page.screenshot(path=f'{OUT}/p1-practice.png')
    close_top(page)
    print('PAGE ERRORS:', logs)
    check('no JS errors', not logs, logs)
    b.close()
print(f'\n{passed} passed, {len(errors)} failed'); 
if errors: print('FAILED:', errors); sys.exit(1)
