# Design system BN Pharma

Otorite: imaj referans pwojè a (ble pal, ble marin, teal, kat awondi, meni anba ak panye nan mitan).

## Tokens (src/design/tokens.css) — 3 nivo
1. Brit: `--navy-*`, `--steel-*`, `--teal-*`, `--mist-*`
2. Wòl: `--text --muted --line --primary --accent --surface* --ok --warn --danger`
3. Konpozan: `--tap (44px) --btn-* --card-* --input-*`, lonbraj `card / raised / float`
Nouvo konpozan yo dwe sèvi ak nivo 2 oswa 3. Gen kèk ansyen règ nan app.css ki toujou sèvi ak nivo 1.

## Règ
- Bouton, chip ak meni: omwen 44 px wotè. Tèks etikèt: 12 px pou pi piti (ti badj eta yo: 11 px).
- Yon aksyon prensipal pa ekran. Sou telefòn, bouton fòm pwodwi ak antre stock kole anba.
- Sou-paj yo gen bouton tounen nan antèt la.
- Koulè pa janm sèl siy lan: chak eta gen tèks tou.

## Mouvman (src/design/motion.js + app.css)
| Mouvman | Sa li montre | Dire |
|---|---|---|
| Paj glise adwat / goch | ou antre pi fon / ou tounen | 280 ms |
| Endikatè meni | onglè kote ou ye | 280 ms |
| Eleman antre youn apre lòt | nouvo kontni (sèlman lè paj la chanje) | 360 ms |
| Boul ki vole nan panye | pwodwi a ajoute | 520 ms |
| Ba stock | nivo parapò ak minimòm nan | 700 ms |
| Liy batman kè nan antèt | idantite BN Pharma | 1.1 s, yon fwa |
| Skeleton | done yo ap chaje | pandan chajman |
| Sekous mesaj erè | gen yon bagay pou korije | 320 ms |
`prefers-reduced-motion` koupe mouvman yo (tests/motion_check.py verifye sa).
Pa gen bibliyotèk animasyon: CSS ak API navigatè a sèlman.
