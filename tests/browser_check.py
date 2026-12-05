# Tès nan navigatè (bezwen Python Playwright). Lanse "npm run build && npm run serve" anvan.
# Sèvè Supabase la bloke ekspre: nou verifye ekran yo reyaji byen lè li pa disponib.
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    c = b.new_context(viewport={'width': 320, 'height': 700}); pg = c.new_page()
    c.route('https://*.supabase.co/**', lambda r: r.abort())
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and errors.append(m.text))
    def overflow(label):
        over = pg.evaluate('document.documentElement.scrollWidth - innerWidth')
        if over > 0:
            bad = pg.evaluate("({sw: document.documentElement.scrollWidth, iw: innerWidth, cw: document.documentElement.clientWidth, els: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.01 || e.scrollWidth > e.clientWidth + 0.5 && e.clientWidth > 0).slice(0, 8).map(e => e.tagName + '.' + e.className + ':' + e.getBoundingClientRect().left.toFixed(1) + '-' + e.getBoundingClientRect().right.toFixed(1))})")
            print('OVERFLOW', label, bad)
        assert over <= 0, (label, over)
    pg.goto('http://localhost:4173/'); pg.wait_for_selector('#splash.done', state='attached')
    pg.wait_for_selector('[data-form=login]'); overflow('login')
    pg.fill('[name=email]', 'egzanp@test.ht'); pg.fill('[name=password]', 'egzanp-12345'); pg.click('[data-form=login] button')
    pg.wait_for_selector('[data-form=login] [data-error]', timeout=20000)
    assert 'koneksyon' in pg.inner_text('[data-error]'), pg.inner_text('[data-error]')
    assert pg.input_value('[name=email]') == 'egzanp@test.ht'
    for v in ('signup', 'forgot'):
        pg.click(f'[data-auth={v}]'); pg.wait_for_selector(f'[data-form={v}]'); overflow(v); pg.click('[data-auth=login]')
    pg.click('[data-auth=demo]'); pg.wait_for_selector('.rail-scroll')
    pg.evaluate('navigator.serviceWorker.ready.then(()=>1)'); pg.wait_for_timeout(800)
    go = lambda r: (pg.evaluate(f"location.hash='#/{r}'"), pg.wait_for_timeout(500))
    go('more'); assert pg.get_attribute('.about a', 'href') == 'https://biznimerik.com'; pg.locator('.about').screenshot(path='/tmp/w/about.png')
    go('sell/settings'); pg.wait_for_selector('[data-form="sale:settings"]')
    pg.fill('[name=usd_rate]', 'abc'); pg.click('[data-form="sale:settings"] .submitbar button')
    pg.wait_for_selector('[data-form="sale:settings"] [data-error]')
    pg.fill('[name=usd_rate]', '125'); pg.fill('[name=dop_rate]', '2,5'); pg.click('[data-form="sale:settings"] .submitbar button'); pg.wait_for_timeout(500)  # to tès sèlman
    go('more'); assert '125' in pg.inner_text('#main')
    pg.click('[data-currency=DOP]'); pg.click('[data-lang=fr]'); pg.wait_for_timeout(500)
    c.set_offline(True); pg.reload(); pg.wait_for_selector('#splash.done', state='attached')
    pg.wait_for_selector('[data-form=login]'); assert 'Se connecter' in pg.inner_text('#main'), 'lang pa sove'
    pg.click('[data-auth=demo]'); go('more'); assert 'Hors ligne' in pg.inner_text('#main')
    go('sell'); pg.click('#main [data-add=p1]'); pg.wait_for_timeout(200); pg.click('#cart [data-add="p1|base"]')
    assert pg.inner_text('#total').replace('\xa0', ' ') == '20.00 G', pg.inner_text('#total')
    go('stock'); pg.fill('#q', 'amox'); assert pg.locator('#results li').count() == 1
    pg.fill('#q', '<img src=x>'); assert pg.locator('#results img').count() == 0
    for r in ('home', 'stock', 'sell', 'network', 'more', 'team', 'plans'):
        go(r); overflow(r)
    # ---- Faz 4: katalòg ak stock (mòd demonstrasyon, san entènèt) ----
    pg.click('[data-lang=ht]') if False else None
    go('more'); pg.click('[data-lang=ht]'); pg.click('[data-currency=HTG]')
    pg.evaluate("location.hash='#/stock'"); pg.wait_for_selector('.alertcard')
    pg.fill('#q', ''); pg.wait_for_timeout(100)
    assert pg.locator('#results li').count() == 9
    pg.fill('#q', 'DEMO100001'); assert pg.locator('#results li').count() == 1; pg.fill('#q', '')
    def view(r, sel):
        pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_selector(sel); pg.wait_for_timeout(450); overflow(r)
    def toast_ok(): pg.wait_for_timeout(500)
    view('stock/p/p1', '.bignum'); assert '80 tablèt' in pg.inner_text('.bignum')
    view('stock/in/p1', '[data-form="stk:in"]')
    pg.select_option('[name=level]', 'box'); pg.fill('[name=quantity]', '2'); pg.fill('[name=lot_number]', 'NOUVO-1'); pg.fill('[name=expiry]', '2031-01-31'); pg.fill('[name=cost]', '1200')
    pg.click('[data-form="stk:in"] button.block'); pg.wait_for_selector('.bignum'); toast_ok(); assert '280 tablèt' in pg.inner_text('.bignum'), pg.inner_text('.bignum')
    pg.wait_for_selector('.delta.plus'); assert '+200' in pg.inner_text('#main')
    view('stock/out/p1/l1', '[data-form="stk:out"]')
    pg.fill('[name=quantity]', '999'); pg.select_option('[name=reason]', 'damaged'); pg.click('[data-form="stk:out"] button.block')
    pg.wait_for_selector('[data-form="stk:out"] [data-error]'); assert pg.input_value('[name=quantity]') == '999'
    pg.fill('[name=quantity]', '30'); pg.click('[data-form="stk:out"] button.block'); pg.wait_for_selector('.bignum'); toast_ok(); assert '250 tablèt' in pg.inner_text('.bignum')
    view('stock/adjust/p1/l1', '[data-form="stk:adjust"]'); pg.fill('[name=next]', '45'); pg.fill('[name=note]', 'verifikasyon'); pg.click('[data-form="stk:adjust"] button.block')
    pg.wait_for_selector('.bignum'); toast_ok(); assert '245 tablèt' in pg.inner_text('.bignum')
    view('stock/new', '[data-form="stk:product"]')
    pg.fill('[name=name]', 'Pwodwi Tès <b>'); pg.fill('[name=base_unit]', 'tib'); pg.fill('[name=base_price]', '75,50'); pg.fill('[name=base_barcode]', 'DEMO100001')
    pg.click('[data-form="stk:product"] button.block'); pg.wait_for_selector('[data-form="stk:product"] [data-error]')
    pg.click('[data-stk=scanFill][data-value=base_barcode]'); pg.wait_for_selector('dialog.scanner')
    pg.fill('dialog.scanner [name=code]', 'TES-777'); pg.click('dialog.scanner form button'); pg.wait_for_timeout(200)
    assert pg.locator('dialog.scanner').count() == 0 and pg.input_value('[name=base_barcode]') == 'TES-777' and pg.input_value('[name=name]') == 'Pwodwi Tès <b>'
    pg.click('[data-form="stk:product"] button.block'); pg.wait_for_selector('.bignum'); toast_ok(); assert 'Pwodwi Tès <b>' in pg.inner_text('h1')
    view('stock', '.alertcard'); pg.click('[data-stk=scanFind]'); pg.fill('dialog.scanner [name=code]', 'TES-777'); pg.click('dialog.scanner form button'); pg.wait_for_selector('.bignum')
    view('stock', '.alertcard'); pg.click('[data-stk=scanFind]'); pg.wait_for_selector('dialog.scanner'); pg.evaluate("location.hash='#/home'"); pg.wait_for_timeout(500); assert pg.locator('dialog.scanner').count() == 0
    view('stock/expiry', '.chips'); n_all = pg.locator('#main .list li').count(); pg.click('[data-stk=expiryFilter][data-value=expired]'); pg.wait_for_timeout(200)
    assert pg.locator('#main .list li').count() == 1 and n_all > 1
    # envantè fizik: konte san gade, revize, apwouve
    view('stock/count', '[data-stk=countStart]'); pg.click('[data-stk=countStart]'); pg.wait_for_selector('[data-count=l2]')
    assert pg.input_value('[data-count=l2]') == ''
    pg.fill('[data-count=l2]', '600'); pg.press('[data-count=l2]', 'Tab'); pg.wait_for_function("document.querySelector('[data-saved=l2]').textContent==='Sove'")
    pg.click('[data-stk=countReview]'); pg.wait_for_selector('[data-stk=countApprove]'); assert 'Sistèm: 640. Konte: 600.' in pg.inner_text('#main')
    pg.click('[data-stk=countApprove]'); pg.wait_for_selector('[data-stk=countStart]')
    view('stock/p/p2', '.bignum'); assert '600 tablèt' in pg.inner_text('.bignum')
    # enpòtasyon
    view('stock/import', '#importFile')
    pg.set_input_files('#importFile', files=[{'name': 'move.csv', 'mimeType': 'text/csv', 'buffer': b'non;inite;kantite\nA test;tib;5\n'}])
    pg.wait_for_selector('.errors'); assert pg.locator('[data-stk=importConfirm]').count() == 0; overflow('import-errors')
    pg.click('[data-stk=importReset]'); pg.set_input_files('#importFile', 'tests/fixtures/import.xlsx'); pg.wait_for_selector('[data-stk=importConfirm]'); overflow('import-ok')
    pg.click('[data-stk=importConfirm]'); pg.wait_for_selector('.alertcard'); pg.fill('#q', 'aspirin'); assert pg.locator('#results li').count() == 1
    # yon vrè kòd ba EAN-13 desine sou yon canvas, li ak lektè ZXing lokal la
    code = pg.evaluate("""async () => {
      const { createDecoder } = await import('./src/modules/scanner.js');
      const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
      const R=L.map(x=>[...x].map(b=>b==='1'?'0':'1').join('')), G=R.map(x=>[...x].reverse().join(''));
      const P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
      const d='4006381333931';
      let bits='101'; for(let i=1;i<7;i++) bits+=(P[+d[0]][i-1]==='L'?L:G)[+d[i]]; bits+='01010'; for(let i=7;i<13;i++) bits+=R[+d[i]]; bits+='101';
      const c=document.createElement('canvas'); c.width=640; c.height=300; const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,640,300); x.fillStyle='#000';
      [...bits].forEach((b,i)=>b==='1'&&x.fillRect(130+i*4,60,4,180));
      return (await createDecoder({forceFallback:true}))(c);
    }""")
    assert code == '4006381333931', code
    for lang in ('fr', 'en', 'ht'):
        go('more'); pg.click(f'[data-lang={lang}]')
        for r in ('home', 'stock', 'stock/p/p1', 'stock/new', 'stock/in/p1', 'stock/out/p1/l1', 'stock/adjust/p1/l1', 'stock/expiry', 'stock/count', 'stock/import'):
            go(r); overflow(lang + ' ' + r)
            import re as _re
            leaked = _re.findall(r'\b(?:inv|count|import|scan|stock|cat)\.[a-z][A-Za-z0-9_.]*[A-Za-z]', pg.inner_text('#main'))
            assert not leaked, (lang, r, leaked)
    # ---- Faz 5A: vant ak kès (demo, toujou san entènèt) ----
    import re as _re
    nb = lambda sel: pg.inner_text(sel).replace('\xa0', ' ')
    def sub(form): pg.click(f'[data-form="{form}"] button.block')
    go('more'); pg.click('[data-lang=ht]'); pg.click('[data-currency=HTG]')
    view('sell', '#cart')
    if pg.locator('#cart [data-clear]').count(): pg.click('#cart [data-clear]'); pg.wait_for_timeout(200)
    pg.click('#saleResults [data-add=p1]'); pg.wait_for_timeout(200); pg.click('#saleResults [data-add=p2]'); pg.wait_for_timeout(200)
    pg.select_option('[data-unit="p1|base"]', 'blister'); pg.wait_for_timeout(300)
    assert nb('#total') == '105.00 G', nb('#total')
    # ba panye a vizib sou telefòn, epi li mennen sou panye a
    assert '105.00' in nb('.cartbar'); pg.click('.cartbar'); pg.wait_for_timeout(900)
    assert pg.evaluate("document.querySelector('#cart').getBoundingClientRect().top<innerHeight-120")
    # panye an atant
    pg.click('[data-sale=hold]'); pg.wait_for_timeout(300); assert pg.locator('#total').count() == 0
    pg.click('[data-sale=resume]'); pg.wait_for_timeout(300); assert nb('#total') == '105.00 G'
    # kantite ki depase stock la
    pg.fill('[data-qty="p2|base"]', '99999'); pg.press('[data-qty="p2|base"]', 'Tab'); pg.wait_for_timeout(300)
    assert pg.input_value('[data-qty="p2|base"]') == '600', pg.input_value('[data-qty="p2|base"]')
    pg.fill('[data-qty="p2|base"]', '3'); pg.press('[data-qty="p2|base"]', 'Tab'); pg.wait_for_timeout(300)
    assert nb('#total') == '135.00 G', nb('#total')
    pg.screenshot(path='/tmp/w/s-cart.png', full_page=True)
    pg.click('#cart a.pay'); pg.wait_for_selector('[data-form="sale:openCash"]')
    pg.fill('[name=HTG]', '1000'); sub('sale:openCash'); pg.wait_for_selector('#payTotal')
    pg.fill('[name=discount]', '10'); pg.press('[name=discount]', 'Tab'); pg.wait_for_function("document.querySelector('#payTotal')?.textContent.startsWith('121.50')")
    pg.fill('[name=cashHTG]', '100'); sub('sale:pay'); pg.wait_for_selector('[data-form="sale:pay"] [data-error]')
    assert pg.input_value('[name=cashHTG]') == '100'
    pg.fill('[name=cashHTG]', ''); pg.fill('[name=moncash]', '121.50'); sub('sale:pay'); pg.wait_for_timeout(300); assert pg.locator('[data-form="sale:pay"] [data-error]').count() == 1
    pg.fill('[name=moncash]', ''); pg.fill('[name=cashHTG]', '200'); assert '78.50' in nb('#paybalance'), nb('#paybalance'); overflow('pay'); pg.screenshot(path='/tmp/w/s-pay.png', full_page=True)
    sub('sale:pay'); pg.wait_for_selector('#receipt'); pg.wait_for_selector('.success'); pg.wait_for_timeout(600)
    assert '78.50' in nb('.success') and '121.50 G' in nb('#receipt')
    first_url = pg.evaluate('location.hash')
    def fits():
        for w in (58, 80):
            pg.click(f'[data-sale=paper][data-value="{w}"]'); pg.wait_for_timeout(250)
            over = pg.evaluate("(()=>{const r=document.querySelector('#receipt');return r.scrollWidth-r.clientWidth})()")
            assert over <= 1, ('resi twò laj', w, over)
            overflow(f'receipt {w}')
    fits(); pg.screenshot(path='/tmp/w/s-receipt.png', full_page=True)
    pg.emulate_media(media='print'); pg.wait_for_timeout(300)
    visible = pg.evaluate("['.nav','.appbar','.actions3','.success','#receipt'].map(s=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'})")
    assert visible == [False, False, False, False, True], visible
    pg.pdf(path='/tmp/w/s-print.pdf', prefer_css_page_size=True, print_background=True); pg.emulate_media(media='screen')
    with pg.expect_download() as dl: pg.click('[data-sale=pdf]')
    dl.value.save_as('/tmp/w/s-resi.pdf'); assert open('/tmp/w/s-resi.pdf', 'rb').read().startswith(b'%PDF-1.4')
    pg.evaluate("() => { window.__opened=[]; window.open=(u)=>{window.__opened.push(u);return null}; }"); pg.click('[data-sale=whatsapp]'); pg.wait_for_timeout(300)
    assert pg.evaluate('window.__opened[0]').startswith('https://wa.me/?text=')
    # retou: karantèn, epi famasyen an deside
    pg.click('details:has([data-form="sale:return"]) summary'); pg.fill('[name=r2]', '1'); pg.fill('[data-form="sale:return"] [name=reason]', 'bwat dechire'); sub('sale:return')
    pg.wait_for_function("document.querySelector('#receipt')?.textContent.includes('13.50')")
    view('sell/returns', '[data-form="sale:decide"]'); pg.screenshot(path='/tmp/w/s-quarantine.png', full_page=True)
    pg.click('button[name=decision][value=discard]'); pg.wait_for_selector('[data-form="sale:decide"] [data-error]')
    pg.click('button[name=decision][value=restock]'); pg.wait_for_selector('[data-form="sale:decide"]', state='detached')
    # anile yon dezyèm vant
    view('sell', '#cart'); pg.click('#saleResults [data-add=p4]'); pg.wait_for_timeout(300); pg.click('#cart a.pay'); pg.wait_for_selector('#payTotal')
    pg.click('[data-sale=exact]'); pg.wait_for_timeout(300); sub('sale:pay'); pg.wait_for_selector('.success')
    pg.click('details:has([data-form="sale:void"]) summary'); pg.fill('[data-form="sale:void"] [name=reason]', 'erè kesye'); sub('sale:void'); pg.wait_for_selector('#main .notice.danger')
    assert 'erè kesye' in pg.inner_text('#main')
    view('stock/p/p4', '.bignum'); assert '410 tablèt' in pg.inner_text('.bignum'), pg.inner_text('.bignum')
    # kliyan ak dèt
    view('sell/customers', '[data-form="sale:customer"]'); pg.fill('[name=name]', 'Kliyan Egzanp'); pg.fill('[name=phone]', '+509 0000 0000'); pg.fill('[name=limit]', '500'); sub('sale:customer')
    pg.wait_for_function("location.hash.startsWith('#/sell/customer/')"); cust = pg.evaluate('location.hash')[2:]
    view('sell', '#cart'); pg.click('#saleResults [data-add=p2]'); pg.wait_for_timeout(300); pg.click('#cart a.pay'); pg.wait_for_selector('#payTotal')
    pg.select_option('[name=customer]', label='Kliyan Egzanp'); pg.wait_for_selector('[data-sale=allCredit]'); pg.click('[data-sale=allCredit]'); pg.wait_for_timeout(500)
    sub('sale:pay'); pg.wait_for_selector('.success'); assert 'Kliyan Egzanp' in pg.inner_text('#receipt')
    view(cust, '[data-form="sale:debt"]'); assert '15.00 G' in nb('.bignum'), nb('.bignum'); pg.screenshot(path='/tmp/w/s-customer.png', full_page=True)
    pg.fill('[data-form="sale:debt"] [name=amount]', '10'); sub('sale:debt'); pg.wait_for_function("document.querySelector('.bignum')?.textContent.startsWith('5.00')")
    # istorik
    view('sell/history', '#receiptNo'); pg.wait_for_selector('#main .list li'); assert pg.locator('#main .list li').count() == 3
    pg.screenshot(path='/tmp/w/s-history.png', full_page=True)
    pg.fill('#receiptNo', '2'); pg.click('[data-form="sale:find"] button'); pg.wait_for_function("document.querySelectorAll('#main .list li').length===1")
    # TCA: etenn pa defo; lè pwopriyetè a limen li, li parèt sou peman an
    view('sell/settings', '[data-form="sale:settings"]'); assert not pg.is_checked('[name=tax_enabled]'); pg.check('[name=tax_enabled]'); pg.uncheck('[name=tax_included]')
    pg.click('[data-form="sale:settings"] .submitbar button'); pg.wait_for_timeout(600)
    pg.screenshot(path='/tmp/w/s-settings.png', full_page=True)
    view('sell', '#cart'); pg.click('#saleResults [data-add=p2]'); pg.wait_for_timeout(300); pg.click('#cart a.pay'); pg.wait_for_selector('#payTotal')
    assert '16.50' in nb('#payTotal') and 'TCA 10%' in nb('#main')
    # 3 lang: pa gen debòdman ni kle tradiksyon ki parèt
    routes = ['sell', 'sell/pay', 'sell/cash', 'sell/history', 'sell/customers', cust, 'sell/returns', 'sell/approvals', 'sell/settings', first_url[2:]]
    for lang in ('fr', 'en', 'ht'):
        go('more'); pg.click(f'[data-lang={lang}]')
        for r in routes:
            go(r); pg.wait_for_timeout(200); overflow(lang + ' ' + r)
            leaked = _re.findall(r'\b(?:sale|cash|pay|receipt|return|void|customer|approval|settings|inv|sell|more)\.[a-z][A-Za-z0-9_.]*[A-Za-z]', pg.inner_text('#main'))
            assert not leaked, (lang, r, leaked)
    # fèmen kès la
    view('sell/cash', '[data-form="sale:closeCash"]'); sub('sale:closeCash'); pg.wait_for_selector('[data-form="sale:closeCash"] [data-error]')
    pg.fill('[data-form="sale:closeCash"] [name=HTG]', '1100'); sub('sale:closeCash'); pg.wait_for_selector('[data-form="sale:openCash"]'); assert pg.locator('.session .diff').count() == 1
    pg.screenshot(path='/tmp/w/s-cash.png', full_page=True)
    # ---- Faz 5B: acha (demo) ----
    go('more'); pg.click('[data-lang=ht]'); go('buy'); pg.wait_for_selector('.quick'); overflow('buy')
    pg.click('.quick a[href="#/buy/supplier/new"]'); pg.wait_for_selector('[data-form="buy:supplier"]'); overflow('buy supplier')
    pg.fill('[data-form="buy:supplier"] [name=name]', 'Pharma Distri'); pg.fill('[data-form="buy:supplier"] [name=phone]', '509-1111')
    sub('buy:supplier'); pg.wait_for_selector('.bignum'); sup_url = pg.evaluate('location.hash')
    pg.click('.quick a[href="#/buy/po/new"]'); pg.wait_for_selector('[data-form="buy:po"]'); overflow('buy po new')
    sub_btn = '[data-form="buy:po"] .submitbar button'
    pg.select_option('[data-bd=supplier_id]', label='Pharma Distri'); pg.select_option('[data-bl="po:0:product"]', 'p1')
    pg.fill('[data-bl="po:0:qty"]', '50'); pg.fill('[data-bl="po:0:cost"]', '10')
    pg.click('[data-buy=addPoLine]'); pg.select_option('[data-bl="po:1:product"]', 'p2'); pg.fill('[data-bl="po:1:qty"]', '5'); pg.fill('[data-bl="po:1:cost"]', 'abc')
    pg.click(sub_btn); pg.wait_for_selector('[data-form="buy:po"] [data-error]')   # pri move
    assert pg.input_value('[data-bl="po:0:qty"]') == '50', 'fòm nan pèdi sa ki ekri a'
    pg.click('[data-buy=dropPoLine][data-value="1"]'); pg.click(sub_btn)
    pg.wait_for_selector('[data-buy=order]'); assert 'Brouyon' in pg.inner_text('#main'); assert '500.00' in nb('#main'), nb('#main')
    pg.click('[data-buy=order]'); pg.wait_for_selector('a[href^="#/buy/receive/"]'); po_url = pg.evaluate('location.hash'); pg.screenshot(path='/tmp/w/s-po.png', full_page=True)
    pg.click('a[href^="#/buy/receive/"]'); pg.wait_for_selector('[data-form="buy:receive"]'); overflow('buy receive')
    assert pg.input_value('[data-bl="rc:0:qty"]') == '50'
    pg.click('[data-form="buy:receive"] .submitbar button'); pg.wait_for_timeout(300); assert pg.evaluate('location.hash').startswith('#/buy/receive')   # lo ak ekspirasyon obligatwa (navigatè a bloke)
    pg.fill('[data-bl="rc:0:qty"]', '20'); pg.fill('[data-bl="rc:0:lot"]', 'LOT-5B'); pg.fill('[data-bl="rc:0:expiry"]', '2031-01-01'); pg.fill('[data-bd=invoice_no]', 'F-001')
    pg.click('[data-form="buy:receive"] .submitbar button'); pg.wait_for_selector('.summary .bignum'); rc_url = pg.evaluate('location.hash')
    assert '200.00' in nb('.summary'), nb('.summary'); assert 'LOT-5B' in pg.inner_text('#main'); pg.screenshot(path='/tmp/w/s-receipt.png', full_page=True)
    go('buy'); assert '200.00' in nb('.summary'); pg.click('[data-buy=tab][data-value=orders]')
    pg.click('.list a.card.row'); pg.wait_for_selector('[data-buy=close]'); assert '20 / 50' in pg.inner_text('#main'), pg.inner_text('#main')
    pg.click('[data-buy=close]'); pg.wait_for_selector('.tag:text("Fèmen")')
    go(sup_url[2:]); pg.wait_for_selector('[data-form="buy:pay"]'); overflow('buy supplier page')
    pg.fill('[data-form="buy:pay"] [name=amount]', '9999'); sub('buy:pay'); pg.wait_for_selector('[data-form="buy:pay"] [data-error]')
    pg.fill('[data-form="buy:pay"] [name=amount]', '200'); sub('buy:pay'); pg.wait_for_selector('[data-form="buy:pay"]', state='detached')
    assert '0.00' in nb('.summary'); pg.screenshot(path='/tmp/w/s-supplier.png', full_page=True)
    # Faz 5C: finans
    go('more'); pg.click('[data-lang=ht]'); go('fin'); pg.wait_for_selector('.summary .bignum'); overflow('fin')
    assert 'ESTIMASYON' in pg.inner_text('#main'), pg.inner_text('#main')
    for per in ('today', 'month', 'lastmonth', 'week'):
        pg.click(f'[data-fin=period][data-value={per}]'); pg.wait_for_selector(f'[data-fin=period][data-value={per}][aria-pressed=true]')
    for g in ('week', 'month', 'day'): pg.click(f'[data-fin=group][data-value={g}]'); pg.wait_for_selector(f'[data-fin=group][data-value={g}][aria-pressed=true]')
    pg.click('a[href="#/fin/expenses"]'); pg.wait_for_selector('[data-form="fin:expense"]'); overflow('fin expenses')
    pg.select_option('[data-form="fin:expense"] [name=category]', 'rent'); pg.fill('[data-form="fin:expense"] [name=amount]', '70')
    sub('fin:expense'); pg.wait_for_selector('[data-fin=askVoid]')
    assert '70.00' in nb('#main'), nb('#main')
    pg.click('[data-fin=askVoid]'); pg.wait_for_selector('[data-form="fin:void"]'); overflow('fin void')
    pg.fill('[data-form="fin:void"] [name=reason]', 'erè antre'); sub('fin:void'); pg.wait_for_selector('[data-fin=askVoid]', state='detached')
    assert 'erè antre' in pg.inner_text('#main')
    go('fin'); pg.wait_for_selector('.summary .bignum'); pg.screenshot(path='/tmp/w/s-fin.png', full_page=True)
    # Faz 6: Stock Intelligence (demo)
    go('more'); pg.click('[data-lang=ht]'); go('intel'); pg.wait_for_selector('.tabs'); overflow('intel')
    assert 'ESTIMASYON' in pg.inner_text('#main'), pg.inner_text('#main')
    for tab in ('reorder', 'slow', 'expiry', 'risk'):
        pg.click(f'[data-intel=tab][data-value={tab}]'); pg.wait_for_selector(f'[data-intel=tab][data-value={tab}][aria-pressed=true]')
    assert pg.locator('.list li').count() > 0
    pg.click('[data-intel=lead][data-value="14"]'); pg.wait_for_selector('[data-intel=lead][data-value="14"][aria-pressed=true]')
    pg.click('[data-intel=cover][data-value="45"]'); pg.wait_for_selector('[data-intel=cover][data-value="45"][aria-pressed=true]')
    pg.click('[data-intel=tab][data-value=reorder]'); pg.wait_for_selector('.list li .price'); pg.screenshot(path='/tmp/w/s-intel.png', full_page=True)
    pg.click('.list li a.card'); pg.wait_for_function("location.hash.startsWith('#/stock/p/')")
    go('stock/p/p1'); assert '20' in pg.inner_text('#main')
    for lang in ('fr', 'en', 'ht'):
        go('more'); pg.click(f'[data-lang={lang}]')
        for r in ('intel', 'fin', 'fin/expenses', 'buy', 'buy/po/new', 'buy/receive', 'buy/supplier/new', sup_url[2:], po_url[2:], rc_url[2:]):
            go(r); pg.wait_for_timeout(250); overflow(lang + ' ' + r)
            leaked = _re.findall(r'\b(?:buy|po|rc|supplier|mod|inv|pay|fin|expense|intel|nav)\.[a-z][A-Za-z0-9_.]*[A-Za-z]', pg.inner_text('#main'))
            assert not leaked, (lang, r, leaked)
    view('sell', '#saleResults'); pg.screenshot(path='/tmp/w/s-sell.png', full_page=True)
    pg.evaluate('document.fonts.ready.then(()=>1)')
    assert pg.evaluate("document.fonts.check('600 14px Poppins')")
    assert not errors, errors
    print('APP: tout tès pase (koneksyon san sèvè, 320px, san entènèt, 3 deviz)')

    # Apèsi a, nan yon iframe izole tankou yon atefak
    errors.clear()
    from pathlib import Path
    doc = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + Path('preview/out/bn-sante-apercu.html').read_text()
    for name, vp in (('m', {'width': 390, 'height': 844}), ('d', {'width': 1280, 'height': 860})):
        c = b.new_context(viewport=vp); pg = c.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        c.route('https://preview.test/', lambda r: r.fulfill(body=doc, content_type='text/html; charset=utf-8'))
        pg.goto('https://preview.test/'); pg.wait_for_selector('[data-form=login]'); pg.wait_for_timeout(2200)
        shot = lambda n: (pg.wait_for_timeout(500), pg.screenshot(path=f'/tmp/w/{name}-{n}.png'))
        shot('login')
        pg.fill('[name=email]', 'pwopriyete@egzanp.ht'); pg.fill('[name=password]', 'egzanp-12345'); pg.click('[data-form=login] button')
        pg.wait_for_selector('[data-form=establishment]'); pg.fill('[name=name]', 'Famasi Egzanp'); pg.select_option('[name=department]', 'Nord')
        other = pg.locator('[name=city] option[data-other]').get_attribute('value')
        pg.select_option('[name=city]', other); assert pg.is_visible('[name=locality]'); pg.fill('[name=locality]', 'Milot'); shot('onboard-other')
        pg.select_option('[name=city]', label='Cap-Haïtien'); assert not pg.is_visible('[name=locality]')
        assert pg.input_value('[name=name]') == 'Famasi Egzanp'; shot('onboard')
        pg.click('[data-form=establishment] button'); pg.wait_for_selector('.rail-scroll'); shot('home')
        pg.evaluate("location.hash='#/stock'"); pg.wait_for_selector('.alertcard'); assert pg.locator('.pill.demo').count() == 0; shot('stock-empty')
        pg.evaluate("location.hash='#/stock/import'"); pg.wait_for_selector('#importFile'); pg.set_input_files('#importFile', 'tests/fixtures/import.xlsx')
        pg.wait_for_selector('[data-stk=importConfirm]'); shot('import-preview'); pg.click('[data-stk=importConfirm]'); pg.wait_for_selector('#results li'); assert pg.locator('#results li').count() == 2
        pg.evaluate("location.hash='#/more'"); pg.wait_for_timeout(500); pg.click('#main [data-auth=logout]'); pg.wait_for_selector('[data-form=login]'); pg.click('[data-auth=demo]'); pg.wait_for_selector('.rail-scroll'); shot('demo-home')
        for r, n in (('stock', 'stock'), ('stock/p/p1', 'detail'), ('stock/new', 'product-form'), ('stock/in/p1', 'entry'), ('stock/expiry', 'expiry'), ('stock/count', 'count-start'), ('sell', 'sell')):
            pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(500); shot(n)
        pg.evaluate("location.hash='#/stock/count'"); pg.wait_for_timeout(500); pg.click('[data-stk=countStart]'); pg.wait_for_selector('.countrow'); shot('count')
        pg.evaluate("location.hash='#/stock'"); pg.wait_for_timeout(500); pg.click('[data-stk=scanFind]'); pg.wait_for_selector('dialog.scanner'); shot('scanner'); pg.click('dialog.scanner [data-close]')
        pg.evaluate("location.hash='#/more'"); pg.wait_for_timeout(500); pg.click('#main [data-auth]'); pg.wait_for_selector('[data-form=login]')
        pg.fill('[name=email]', 'pwopriyete@egzanp.ht'); pg.fill('[name=password]', 'egzanp-12345'); pg.click('[data-form=login] button'); pg.wait_for_selector('#main [data-auth=logout]'); pg.evaluate("location.hash='#/home'"); pg.wait_for_selector('.rail-scroll')
        pg.evaluate("location.hash='#/team'"); pg.wait_for_selector('[data-form=invite]'); pg.wait_for_timeout(500)
        pg.fill('[data-form=invite] [name=email]', 'kesye@egzanp.ht'); pg.click('[data-form=invite] button'); pg.wait_for_selector('[data-revoke]'); shot('team')
        pg.fill('[data-form=invite] [name=email]', 'lot@egzanp.ht'); pg.click('[data-form=invite] button'); pg.wait_for_selector('.notice.danger')
        pg.click('[data-revoke]'); pg.wait_for_timeout(500); assert pg.locator('[data-revoke]').count() == 0
        pg.evaluate("location.hash='#/plans'"); shot('plans')
        assert pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0
        pg.evaluate("location.hash='#/more'"); pg.wait_for_timeout(500); pg.click('#main [data-auth=logout]'); pg.wait_for_selector('[data-form=login]')
        pg.fill('[name=email]', 'admin@egzanp.ht'); pg.fill('[name=password]', 'egzanp-12345'); pg.click('[data-form=login] button')
        pg.wait_for_selector('.admin-row'); assert pg.locator('.admin-row').count() == 3; shot('admin-list')
        pg.click('[data-admin=filter][data-value=expiring]'); pg.wait_for_timeout(300); assert pg.locator('.admin-row').count() == 1
        pg.click('[data-admin=filter][data-value=all]'); pg.wait_for_timeout(300)
        pg.click('[data-value=egzanp-a]'); pg.wait_for_selector('[data-form=adminQuote]')
        pg.click('[data-admin=askState][data-value=verified]'); pg.click('[data-admin=applyState]'); pg.wait_for_selector('.notice.good')
        pg.select_option('[name=plan]', 'plus'); pg.fill('[name=reference]', 'egz-001'); pg.click('[data-form=adminQuote] button')
        pg.wait_for_selector('.quote'); assert '1,000.00' in pg.inner_text('.quote'); assert 'Poko gen peman' in pg.inner_text('.admin'); shot('admin-quote')
        pg.click('[data-admin=confirmPayment]'); pg.wait_for_selector('text=EGZ-001')
        pg.fill('[name=reference]', 'egz-001'); pg.click('[data-form=adminQuote] button'); pg.wait_for_selector('.quote'); pg.click('[data-admin=confirmPayment]')
        pg.wait_for_selector('.notice.danger')
        assert pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0
        pg.click('.admin-head [data-auth=logout]'); pg.wait_for_selector('[data-form=login]')
    assert not errors, errors
    print('APÈSI: enskripsyon, famasi, envitasyon, limit, plan ak dekoneksyon pase')
    b.close()
