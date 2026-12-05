# Animasyon yo: yo parèt, yo netwaye tèt yo, epi yo koupe lè aparèy la mande mwens mouvman.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    for reduced in ('no-preference', 'reduce'):
        c = b.new_context(viewport={'width': 390, 'height': 740}, reduced_motion=reduced); pg = c.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        c.route('https://*.supabase.co/**', lambda r: r.abort())
        pg.goto('http://localhost:4173/'); pg.wait_for_selector('#splash.done', state='attached'); pg.wait_for_selector('[data-form=login]')
        pg.click('[data-auth=demo]'); pg.wait_for_selector('.rail-scroll [data-add=p3]')
        pg.wait_for_timeout(1000)
        pg.click('.rail-scroll [data-add=p3]')
        flying = pg.locator('.fly').count()
        pg.wait_for_timeout(900)
        assert pg.locator('.fly').count() == 0
        assert flying == (0 if reduced == 'reduce' else 1), (reduced, flying)
        pg.click('.nav a[href="#/stock"]'); pg.wait_for_selector('.tiles'); 
        assert pg.evaluate("document.querySelector('#main').classList.contains('enter')") == (reduced != 'reduce')
        pg.wait_for_timeout(900); assert not pg.evaluate("document.querySelector('#main').classList.contains('enter')")
        pg.click('a.tile[href="#/stock/new"]'); pg.wait_for_selector('[data-form="stk:product"]'); pg.wait_for_timeout(500)
        if reduced != 'reduce': assert pg.evaluate('document.documentElement.dataset.nav') == 'forward'
        # yon chan ki gen fokis pa dwe kache dèyè bouton ki kole anba a
        pg.focus('[name=min_stock]'); pg.evaluate("document.activeElement.scrollIntoView({block:'nearest'})"); pg.wait_for_timeout(300)
        gap = pg.evaluate("document.querySelector('.submitbar').getBoundingClientRect().top - document.activeElement.getBoundingClientRect().bottom")
        assert gap >= 0, gap
        pg.click('.iconbtn'); pg.wait_for_selector('.tiles'); pg.wait_for_timeout(500)
        if reduced != 'reduce': assert pg.evaluate('document.documentElement.dataset.nav') == 'back'
        small = pg.evaluate("""[...document.querySelectorAll('#main .btn, #main .chip, .nav a, .iconbtn, .cartlink')].filter(e=>e.offsetParent!==null||e.closest('.nav')).map(e=>[e.className,e.getBoundingClientRect().height]).filter(x=>x[1]<43.5)""")
        assert not small, small
        assert not errors, errors
    print('MOUVMAN: panye, antre paj, direksyon, fokis, gwosè bouton ak mwens-mouvman pase')
    b.close()
