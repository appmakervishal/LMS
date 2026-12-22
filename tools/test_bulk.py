import json
from playwright.sync_api import sync_playwright
creds = json.load(open('.creds.json'))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport={'width': 390, 'height': 844}).new_page(); calls = []
    pg.on('request', lambda r: calls.append(r.post_data) if r.method == 'POST' and 'users.bulk' in (r.post_data or '') else None)
    pg.goto('http://localhost:8789/'); pg.fill('input[placeholder=Username]', 'admin'); pg.fill('input[placeholder=Password]', creds['admin']['password']); pg.click('button[type=submit]'); pg.wait_for_selector('.tabbar')
    pg.goto('http://localhost:8789/#/people'); pg.wait_for_selector('#main .item'); pg.click('button:has-text("Add")'); pg.click('.sheet button:has-text("Add many students")'); pg.wait_for_selector('.sheet textarea')
    pg.fill('.sheet textarea', '\n'.join(f'Student {i}, 8, B, {i}' for i in range(1, 56)) + '\nStudent 3 again, 8, B, 3')
    pg.click('.sheet-foot .btn.primary'); pg.wait_for_selector('.cred-table', timeout=30000)
    txt = pg.inner_text('.overlay >> nth=-1')
    n = len(json.loads(calls[0])['rows']) if calls else 0
    print('batches:', len(calls), 'first batch rows:', n, '| header:', txt.split('\n')[0], '| skipped line has row 56:', 'row 56' in txt)
    ok = len(calls) == 3 and '55 logins created' in txt and 'row 56' in txt
    print('PASS' if ok else 'FAIL'); b.close(); raise SystemExit(0 if ok else 1)
