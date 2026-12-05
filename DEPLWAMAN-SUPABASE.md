# Mete BN Pharma sou pwojè Supabase ofisyèl la

Pwojè: `umbjsbocwyvvsniterdg`. App la deja konfigire ak URL la ak kle **publishable** la.
Ou PA bezwen modpas baz done a, ni `supabase login / init / link`, pou etap sa yo.

1. **Baz done.** Dashboard > SQL Editor > New query. Kole tout `supabase/setup.sql`, peze Run.
   - Si Supabase montre "destructive operations": sa soti nan `drop policy` / `drop function` (yo rekreye touswit)
     ak netwayaj lis komin yo (premye fwa sèlman).
   - Rezilta ki bon an: `BN Pharma pare`. Si gen yon erè, anyen pa anrejistre: kopye mesaj la voye ban mwen.
2. **Email.** Authentication > Sign In / Providers > Email: aktive l, KITE "Confirm email" aktive,
   epi mete longè minimòm modpas la sou 8 oswa plis.
3. **Adrès app la.** Authentication > URL Configuration: Site URL = adrès app a sou Vercel (oswa lòt HTTPS),
   epi ajoute menm adrès la nan Redirect URLs. Pou tès lokal: `http://localhost:4173/`.
4. **SMTP.** Imèl pa defo Supabase yo gen yon limit ba epi yo ale sèlman bay manm òganizasyon ou a.
   Mete SMTP pa w (Authentication > Emails) anvan anplwaye yo teste.
5. **Admin BN.** Kreye yon kont nan app la ak yon imèl apa, konfime l, epi nan SQL Editor:

       insert into private.platform_admins select id from auth.users where email = 'OU@EGZANP.COM';

6. **Verifye.** Advisors > Security ak Performance: voye rezilta yo ban mwen.

## Kamera
Eskanè a mache sèlman sou HTTPS (oswa `localhost`), epi itilizatè a dwe bay pèmisyon.

## Si ou vle sèvi ak Supabase CLI pita
Kòmand ou voye yo (`supabase login`, `init`, `link --project-ref umbjsbocwyvvsniterdg`) kouri sou ordinatè PA W.
Mwen poko teste `supabase db push` ak fichye migrasyon sa yo: pa melanje de metòd yo. Kenbe ak `setup.sql` pou kounye a.
Pa janm mete modpas baz la oswa kle `secret` / `service_role` nan kòd la, nan Git, oswa nan yon chat.
