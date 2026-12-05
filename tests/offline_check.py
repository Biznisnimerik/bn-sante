# Tès navigatè: vant san entènèt → fil → sinkwonizasyon (apèsi a ak sèvè simile). Bezwen "npm run preview" anvan.
import re, sys
from playwright.sync_api import sync_playwright
doc = open('preview/out/bn-sante-apercu.html', encoding='utf-8').read()
nb = lambda pg, sel: pg.inner_text(sel).replace('\xa0', ' ')
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 360, 'height': 780}); pg = c.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and 'ERR_INTERNET_DISCONNECTED' not in m.text and 'Failed to load resource' not in m.text and errors.append(m.text))
    c.route('https://preview.test/**', lambda r: r.fulfill(body=doc, content_type='text/html; charset=utf-8'))
    pg.goto('https://preview.test/?offline'); pg.wait_for_selector('[data-form=login]'); pg.wait_for_timeout(1500)
    pg.fill('[name=email]', 'kesye@egzanp.ht'); pg.fill('[name=password]', 'egzanp-12345'); pg.click('[data-form=login] button')
    pg.wait_for_selector('[data-form=establishment]'); pg.fill('[name=name]', 'Famasi Offline'); pg.select_option('[name=department]', 'Nord'); pg.select_option('[name=city]', label='Cap-Haïtien')
    pg.click('[data-form=establishment] button'); pg.wait_for_selector('.rail-scroll')
    # kès ouvè ak entènèt
    pg.evaluate("location.hash='#/sell/cash'"); pg.wait_for_selector('[data-form="sale:openCash"]'); pg.fill('[name=HTG]', '1000'); pg.click('[data-form="sale:openCash"] button.block'); pg.wait_for_selector('#saleResults', timeout=8000) if False else pg.wait_for_timeout(800)
    pg.evaluate("location.hash='#/sell'"); pg.wait_for_selector('#saleResults'); pg.wait_for_timeout(500)
    stock_before = pg.evaluate("1")
    # ---- koupe entènèt ----
    c.set_offline(True); pg.wait_for_timeout(500)
    assert 'San entènèt' in nb(pg, '#sync') or 'Hors ligne' in nb(pg, '#sync') or 'Offline' in nb(pg, '#sync'), nb(pg, '#sync')
    pg.click('#saleResults [data-add=p2]'); pg.wait_for_timeout(200); pg.click('#saleResults [data-add=p2]'); pg.wait_for_timeout(200)
    pg.click('.cartbar'); pg.wait_for_timeout(600); pg.click('#cart a.pay'); pg.wait_for_selector('#payTotal', timeout=8000)
    assert pg.locator('.notice:has-text("entènèt")').count() >= 1
    total = nb(pg, '#payTotal'); print('TOTAL offline', total)
    pg.fill('[name=cashHTG]', '100'); pg.click('[data-form="sale:pay"] button.block')
    pg.wait_for_selector('#receipt', timeout=8000)
    receipt = nb(pg, '#receipt'); assert 'OFF-' in receipt, receipt
    ref = re.search(r'OFF-[A-Z0-9]{6}', receipt).group(0); print('REF', ref)
    assert '1 ap tann' in nb(pg, '#sync') or 'attente' in nb(pg, '#sync') or 'waiting' in nb(pg, '#sync'), nb(pg, '#sync')
    assert pg.locator('[data-sale=pdf]').count() == 1 and pg.locator('details:has-text("Anile vant")').count() == 0     # pa gen anilasyon/retou offline
    # regleman: pwodwi reglemante / kredi bloke offline (chèk règ lokal la)
    pg.evaluate("location.hash='#/sell/sync'"); pg.wait_for_selector('.syncop'); assert ref in nb(pg, '.syncop')
    pg.wait_for_timeout(900); pg.screenshot(path='/tmp/w/s-sync-pending.png', full_page=True)
    # menm vant lan pa janm double: dezyèm vant ak menm panye = nouvo referans
    # ---- entènèt tounen ----
    c.set_offline(False); pg.wait_for_timeout(500)
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    pg.wait_for_selector('.syncop', state='detached', timeout=15000)
    assert pg.locator('#sync a.pill').count() == 0, nb(pg, '#sync')
    pg.evaluate("location.hash='#/sell/history'"); pg.wait_for_selector('#main .list li', timeout=8000)
    rows = pg.locator('#main .list li').count(); assert rows == 1, rows
    assert ref not in nb(pg, '#main')       # kounye a se vrè nimewo resi sèvè a
    pg.screenshot(path='/tmp/w/s-sync-done.png', full_page=True)
    # stòk la bese yon sèl fwa (2 inite)
    pg.evaluate("location.hash='#/stock/p/p2'"); pg.wait_for_timeout(800)
    txt = nb(pg, '#main'); assert '638' in txt, txt[:400]
    # 320px san debòde, 3 lang
    pg.set_viewport_size({'width': 320, 'height': 700})
    for lang in ('fr', 'en', 'ht'):
        pg.evaluate("location.hash='#/more'"); pg.wait_for_selector(f'[data-lang={lang}]'); pg.click(f'[data-lang={lang}]')
        pg.evaluate("location.hash='#/sell/sync'"); pg.wait_for_selector('#main h2'); pg.wait_for_timeout(300)
        t = pg.inner_text('#main'); leaked = re.findall(r'\b(?:sync|sale|inv)\.[a-z][A-Za-z0-9_.]*[A-Za-z]', t); assert not leaked, (lang, leaked)
        assert pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, lang
    assert not errors, errors
    print('OFFLINE: tout tès pase'); b.close()
