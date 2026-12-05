# BN Santé (Biznis Nimerik)

Ansyen non: BN Pharma. Kalite etablisman: famasi (pare), klinik (ap konstwi), sant sante, lopital, dispansè, laboratwa (Byento).

## v0.15.0 (S0 + S1: BN Santé)
- Non entèn yo chanje: `pharmacies` → `establishments`, `pharmacy_id` → `establishment_id`, `p_pharmacy` → `p_establishment`.
- `0012_sante_foundation.sql`: kalite etablisman (`kind`), plan pa kalite (Free, Basic, Pro, Plus, Antrepriz), 15 jou gratis,
  peryòd 1/3/6/12 mwa (-5 %, -10 %, 12 = peye 10), `admin_update_plan` ak jounal `plan_changes`.
- Pri pa defo (admin ka chanje yo nan Panèl > Plan yo): Famasi 500 / 750 / 1 000 HTG (3 / 5 / 10 / 20 itilizatè);
  Klinik 1 000 / 2 000 / 3 500 HTG (5 / 10 / 25 / 50 itilizatè).
- Rezo (Faz 9) retire. Baz Supabase la rekreye pwòp (li te vid).


## Lanse l (Node 20 oswa plis)
    npm run build      # kreye dist/
    npm run serve      # louvri http://localhost:4173
    npm install && npm test   # 134 tès
    npm run build && npm run serve   # epi, nan yon lòt tèminal (bezwen Python Playwright):
    python3 tests/browser_check.py   # (bezwen "npm run preview" anvan)
    python3 tests/motion_check.py
Pa louvri index.html ak yon doub klik: modil JavaScript yo ak service worker a bezwen yon sèvè.

## Deplwaye
Sou Vercel: enpòte dosye a (vercel.json deja prè). Sou yon lòt sèvè HTTPS: mete kontni `dist/`.

## Sa ki mache (teste sou baz lokal ak Chromium)
- Katalòg pa famasi: bwat / plakèt / inite, pri pa inite, kòd ba, pwodwi reglemante, achiv
- Stock: antre (lot + ekspirasyon obligatwa pa defo), sòti ak rezon, ajisteman, istorik, valè stock
- Alèt ekspirasyon 30/60/90 jou; envantè fizik ak apwobasyon epi pwoteksyon kont doub koreksyon
- Enpòtasyon Excel (.xlsx) / CSV ak verifikasyon anvan (tout pase oswa anyen)
- Eskane kòd ba: BarcodeDetector oswa ZXing lokal (dekodaj teste ak yon imaj EAN-13; kamera POKO teste)
- Vant ak kès (Faz 5A): kès ouvè/fèmen (kach HTG/USD/DOP), vant FEFO, MonCash/NatCash ak referans inik, kredi kliyan ak peman dèt, rabè ak apwobasyon, pwodwi reglemante ak apwobasyon, anile vant, retou nan karantèn (famasyen deside), resi 58/80 mm + PDF + WhatsApp, panye an atant, TCA (etenn pa defo)
- Acha (Faz 5B): founisè, bon lachat (brouyon → komande → resevwa pasyèl/nèt → fèmen/anile), resepsyon machandiz ki mete stock la (menm règ lo/ekspirasyon ak antre stock), nimewo fakti inik pa founisè, dèt founisè ak peman, istorik pri acha ak mwayèn pondere. Sèlman wòl ki gen purchasing.manage + costs.view, panèl admin (ak yon sèvè simile)
- SQL ak RLS (PGlite): izolasyon ant famasi, dwa pa wòl, idanpotans, jounal ki pa ka modifye
- UI: animasyon, tokens, 3 lang, 320 px, san entènèt, mwens-mouvman

## Sa ki POKO fèt
- Anyen poko teste sou vrè pwojè Supabase la, ni sou iPhone / Android reyèl
- Rapò finansye (Faz 5C)
- 0008 (acha) pa teste sou vrè Supabase la, sèlman sou PGlite. Peman founisè pa lye ak kès la (yo pa soti nan tiwa a). Resepsyon bezwen entènèt. Pwodwi reglemante: achtè a pa ka resevwa yo (stock.regulated)
- Vant mande entènèt jiskaske Faz 8 (mòd san entènèt) fini
- 0007 (vant) pa teste sou vrè Supabase la, sèlman sou PGlite; enprimant tèmik pa teste (dyalòg enprime sistèm lan)
- Mouvman stock bezwen entènèt (senkronizasyon = Faz 8). Plan ki gen "offline" wè yon kopi lekti sèlman.
- Envantè "avèg": se sèlman ekran konte a ki kache kantite a; yon anplwaye ak dwa wè stock ka wè l sou lòt paj yo
- Nimewo mouvman yo kounye a pa famasi (0007). Jounal odit la (audit_log) toujou gen yon nimewo global.
- Wòl yo poko chanje meni yo nèt; chwazi ant plizyè famasi poko gen ekran
- Tès chaj pou plizyè milye famasi, revizyon sekirite konplè (Faz 10)

## Dwa yo (pou konfime)
- Wè / antre pri acha: pwopriyetè, manadjè, responsab acha
- Deplase pwodwi reglemante: pwopriyetè, manadjè, famasyen. Verifye règ legal yo ak yon famasyen.

## Enstale Supabase (gade tou docs/DEPLWAMAN-SUPABASE.md)
1. SQL Editor: kole tout `supabase/setup.sql`, peze Run. Fichye sa a sèvi pou premye enstalasyon AK pou tout mizajou; ou ka kouri l plizyè fwa. Si Supabase avèti ou sou "destructive operations", se akoz `drop policy` / `drop function` (yo rekreye) ak netwayaj lis komin yo (premye fwa sèlman). Si gen erè, anyen pa anrejistre: voye mesaj la. Apre yon chanjman nan migrasyon: `npm run setup-sql`.
2. Authentication > Sign In / Providers > Email: aktive Email. KITE "Confirm email" AKTIVE (envitasyon yo depann de li).
   Mete longè minimòm modpas la sou 8 oswa plis.
3. Authentication > URL Configuration: mete Site URL = adrès app la, epi ajoute menm adrès la nan Redirect URLs
   (pou tès lokal: http://localhost:4173/).
4. Imèl: sèvis defo Supabase la voye SÈLMAN bay manm òganizasyon Supabase ou a, ak yon limit ba.
   Konfigire yon SMTP pa w (Authentication > Emails) anvan ou teste ak anplwaye.
5. Kreye kont ou nan app la, konfime imèl la, epi nan SQL Editor (mete imèl ou):
       insert into private.platform_admins select id from auth.users where email = 'OU@EGZANP.COM';
   Itilize yon kont admin BN separe ak kont famasi yo.
6. Advisors > Security ak Performance: voye rezilta yo pou revizyon.

Lokalizasyon: 61 gwo komin + "Lòt zòn" pa depatman. Sous yo nan tèt `0004_locations.sql`.

Panèl admin BN: konekte ak kont ou te ajoute nan `platform_admins`; li louvri dirèkteman. Itilize yon imèl apa, pa kont yon famasi.
Pou mizajou, kouri `supabase/setup.sql` nèt ankò (pa yon migrasyon pou kont li).

Pa janm mete `service_role` / `secret key` oswa modpas baz la nan kòd la.
Adrès pwojè a nan `src/config.js` ak nan CSP `index.html`: chanje toude ansanm.
`npm run preview` kreye apèsi a (done nan memwa sèlman).

## Pou rezoud nan Faz 3
- Imèl envitasyon otomatik
- MFA obligatwa pou admin BN (POKO fèt: fè l anvan lansman)
- Ekran pou kontra Custom (SQL la egziste)
- Règ Rézo pou "Lòt zòn" (Faz 9)
- Verifikasyon telefòn ak biznis pou esè gratis la (kounye a: yon esè pa kont sèlman)
- Deside si chanje non famasi a dwe mande nouvo verifikasyon (chanje vil deja mande l)
- Limit sou kantite tantativ, CAPTCHA, ak MFA pou admin BN ak pwopriyetè yo

## Plan yo (0002_plans.sql)
Free: 30 jou, 2 kont. Basic: 500 HTG/mwa, 5 kont. Plus: 1000 HTG/mwa, 20 kont. Anyèl = pri 10 mwa.
Monte plan: valè tan ki rete a tounen jou anplis sou nouvo plan an (0003).
Custom: yon kontra pa famasi. 7 jou gras pou plan peyan, apre sa lekti sèlman.
Règ `can_write` ak `has_feature` DWE aplike tou sou tablo stock, vant ak pasyan yo lè nou kreye yo.
Lis pasyan, eskanè ak previzyon yo poko egziste; plan yo sèlman anrejistre kiyès ki gen dwa.

## Pou plizyè milye famasi
Estrikti a prepare pou sa (indèks pa famasi, RLS ki evalye lis famasi a yon fwa pa rekèt).
Sa pa yon prèv kapasite. Anvan lansman: tès chaj, plan Supabase ki gen backup, epi tès restorasyon.

## Mizajou soti v0.8 (baz done ki deja gen Faz 1-4)
Kole tout `supabase/setup.sql` nouvo a nan SQL Editor, peze Run. Li ajoute migrasyon 0007 (vant) ak 0008 (acha) san pèdi done ki la deja. Teste mizajou v0.8 -> v0.9 sou PGlite.
TCA: règ taks la (to, ekzanpsyon medikaman) poko verifye ak yon kontab / DGI; li etenn pa defo.

## v0.9.1 (repons ou yo)
- To chanj USD/DOP: sèlman pwopriyetè a ka chanje yo.
- Lajan ouvèti kès: pran dènye kont kès la; sèlman manadjè/pwopriyetè ka chanje l.
- Famasyen an ka louvri/fèmen kès (cash.own). Pwodwi reglemante: règ la pa chanje (famasyen/manadjè/pwopriyetè ka vann yo).
- Revizyon sekirite SQL vant: bag retou "1"/"01" korije.

## v0.10.0 (Faz 5B: acha)
- Nouvo migrasyon 0008_purchasing.sql (re-kouri san danje). Pa gen aksè dirèk sou tablo yo; tout pase nan fonksyon ki verifye wòl ak famasi.
- Resepsyon, liy resepsyon ak jounal founisè yo: ajoute sèlman. Menm demann (op) pa janm antre stock la de fwa.
- Revizyon: pa mwen menm (revizyon ajan endepandan an te bloke pa limit API la); fè yon revizyon endepandan nan Faz 10.

## v0.11.0 (Faz 5C: finans)
**Sa ki mache (enplemante epi teste):** depans (8 kategori, HTG/USD/DOP, anilasyon ak rezon, pa janm efase), rapò finansye jou/semèn/mwa/mwa pase/peryòd pèsonalize (≤ 400 jou), vant san taks, retou, koût machandiz vann, benefis brit estime, marj, rezilta net, depans pa kategori, valè stòk, lajan ranmase pa mwayen peman. Dwa: `reports.finance` + `costs.view`. Migrasyon `0009_finance.sql` (SQL: 6 tès; JS: 146 tès; navigatè: 3 lang, 320px).
**Limit yo (ou dwe konnen):**
- Tout rapò a se yon **ESTIMASYON**, pa bilan kontab ofisyèl. USD/DOP konvèti ak to aktyèl la; montan san to parèt apa.
- Liy vant san pri acha konte apa (benefis reyèl la ka pi wo).
- Retou ki nan karantèn pa antre nan kredi koût; kredi a gen dat retou a.
- `0007/0008/0009` poko aplike ni teste sou Supabase reyèl ou a (se sèlman v0.8 ki la). Mande m anvan m aplike yo.
- Peman founisè ak depans pa lye ak kès la. Nan mòd demo, "lajan ranmase" vid.
- Revizyon SQL endepandan 0008/0009 poko fèt (Faz 10).

## v0.11.1
- DOP parèt "Pèso" (pa "RD$" ni "DOP") nan tout ekran, montan ak chwa deviz yo. Kòd entèn lan rete DOP.
- Migrasyon 0009 aplike sou Supabase `bn-sante` (umbjsbocwyvvsniterdg) epi verifye: RLS aktif, anon pa gen aksè, tablo ajoute-sèlman. Pa gen done reyèl ankò; yo poko teste ak yon pharmacy reyèl.

## v0.12.0 (Faz 6: BN Stock Intelligence)
**Sa ki mache (enplemante epi teste):** ekran `#/intel` (Plis → BN Stock Intelligence) ak 4 onglè: *Pral fini*, *Pou kòmande*, *Vann dousman*, *Ekspirasyon*. Li baze sèlman sou istwa vant reyèl (vant ki pa anile, retou retire), an inite baz. Paramèt: delè livrezon (3/7/14/21 jou) ak jou stòk pou kenbe (15–60). Kantite k ap vini (bon lachat ki kòmande men poko resevwa) retire nan sa pou kòmande. Plan Plus sèlman (fonksyon `forecast`); lòt plan wè yon kat ki di sa.
**Règ:** anba 14 jou istwa → pa gen estimasyon. Konfyans ba (pa ase vant) → pa gen kantite pou kòmande. Chak rezilta make ESTIMASYON; pa gen konsèy medikal, pa gen dòz, pa gen ranplasman otomatik.
**Metòd:** vitès vant = mwayèn sou istwa a (≤ 90 jou); si gen 56 jou oswa plis, 60 % sou dènye 28 jou + 40 % sou tout fenèt la. Kantite pou kòmande = vitès × (delè + jou pou kenbe) − stòk itilizab − kantite k ap vini. Risk ekspirasyon = kantite lòt (FEFO) ki pa ta vann anvan dat la, nan 180 jou.
**Migrasyon:** `0010_intelligence.sql` (yon RPC `demand_history`, san tablo nouvo). 4 tès SQL, 11 tès JS, tès navigatè (demo, 3 lang, 320px).
**Limit yo:**
- Estimasyon senp (mwayèn), pa modèl sezonye; pa konte pwomosyon, epidemi oswa mank pwodwi (yon pwodwi ki pa t disponib pa vann).
- Paramèt yo pa sove (yo reinisyalize chak fwa).
- Nan demo, istwa vant lan se done sentetik (make sa nan ekran an).
- 0010 poko aplike sou Supabase reyèl la (mande otorizasyon an).
- Pa gen "kreye bon lachat" otomatik ankò (se yon amelyorasyon posib).

## v0.13.0 (Faz 7: BN Scan Facture)
**Sa ki mache (teste):** foto fakti (kamera oswa galri) → OCR Tesseract sou aparèy la (fichye lokal, san CDN) → tèks ki ka korije → analiz (liy, kantite, pri, lo, ekspirasyon, nimewo fakti, monnen, founisè) → bouyon resepsyon machandiz. Tès reyèl nan Chromium: fakti jenere a li 3 liy kòrèkteman (presizyon 90%). Tès inite pou analiz ak bouyon.
**Règ sekirite:** anyen pa antre nan stòk otomatikman; itilizatè a revize epi konfime nan paj resepsyon an (menm dwa ak resepsyon, plan "scan" ≠ none). Foto a pa sove ni voye. Pwodwi ki pa matche klèman rete vid ("chwazi pwodwi a"). "12/2027" li kòm 2027-12-31 (dènye jou mwa a).
**Pa fini / limit:** presizyon depann kalite foto a (fakti an lèt pase, koube oswa flou ka bezwen korije tèks la); kota eskanè plan "limited" poko aplike; 13 MB OCR telechaje premye fwa epi kenbe nan cache pou offline; poko teste sou vrè iPhone/Android; liy fakti plizyè paj = kole tèks yo ansanm. Pa gen nouvo migrasyon SQL.

## v0.14.0 (Faz 8: BN Offline Mode)
**Sa ki mache (teste):**
- Vant san entènèt: kopi lokal (rejiy, pri, kès ouvè, stòk) → kalkil lokal menm jan ak sèvè a → vant la sove nan yon fil datant (IndexedDB, pa kesye) → stòk lokal la bese (FEFO) → resi pwovizwa `OFF-XXXXXX`. Règ: plan ak "offline", kès ouvè ak entènèt, kach/MonCash/NatCash, rabè ≤ limit kesye a. PA pèmèt san entènèt: kredi kliyan, pwodwi reglemante, rabè ki bezwen apwobasyon, anilasyon/retou, ouvri/fèmen kès.
- Sinkwonizasyon otomatik (evènman "online", chak 30 s, louvri app la), yon sèl onglet (Web Locks), lòd kreyasyon, rezo koupe = kanpe, pa gen doub (id operasyon + referans offline inik pa famasi).
- Sèvè (`0011_offline.sql`, `sync_offline_sale`): reverifye pri, stòk, kès, peman. Si pa gen ase stòk / pri chanje / lajan kout: vant lan **aksepte** epi yon konfli ki pa ka modifye anrejistre (`sync_conflicts`); yon manadjè make li rezoud ak yon nòt (odit). Kredi/apwobasyon/dat move = sèvè a refize, vant lan rete sou aparèy la ak rezon an (reeseye oswa abandone ak yon rezon, trase lokal).
- Ekran `#/sell/sync` (fil, rezon, konfli), pill "ap tann / pou revize" ki mennen la a.
- Tès: 6 tès SQL (PGlite), 6 tès fil/règ, tès navigatè (apèsi ak sèvè simile: vant offline → senkwonize → stòk bese yon sèl fwa, 3 lang, 320 px).
**Pa fini / limit:**
- 0010 ak 0011 poko aplike sou Supabase (tann "aplike"). 0011 teste sèlman sou PGlite, pa sou vrè Supabase.
- Resepsyon/acha, depans, ajisteman stòk rete an liy (chwa ou). Fèmen kès la mande entènèt epi fil la dwe vid.
- Si entènèt la "lye" (navigator.onLine vre men rezo mouri), app la eseye an liy epi li bay erè; li pa kreye vant offline otomatikman (pou evite doub).
- Nimewo resi pwovizwa a pa menm ak nimewo sèvè a; resi enprime offline gen OFF-…; apre senkwonizasyon an, vrè nimewo a nan istorik la.
- Konfli "stòk manke": stòk la pa vin negatif; sa ki manke a anrejistre pou ajisteman ak men.
- Yon kesye ki dekonekte ak vant ki pa senkwonize: vant yo rete (pa kesye); yo senkwonize lè menm kesye a konekte ankò.
- Pa teste sou vrè iPhone/Android; pa gen tès chaj; revizyon SQL endepandan nan Faz 10.
