// Ribrik sante: konsèy pou piblik la, rezime ak pwòp mo nou apati fich enfòmasyon OMS yo (url + dat chak fich).
// Lè w chanje yon konsèy, verifye fich la ankò epi mete nouvo dat la.
const who = (slug) => `https://www.who.int/news-room/fact-sheets/detail/${slug}`;

export const HEALTH = Object.freeze([
  { id: 'tension', icon: 'pulse', url: who('hypertension'), date: '2025-09-25',
    ht: { t: 'Tansyon wo', s: 'Pifò moun ki gen tansyon wo pa santi anyen. Se mezire ki fè w konnen.', b: [
      'Yo di yon moun gen tansyon wo lè l rive 140/90 oswa plis, nan de jou diferan.',
      'Mete mwens pase 2 gram sèl pa jou nan manje w, fè omwen 150 minit aktivite pa semèn, pa fimen.',
      'Pran medikaman yo jan yo preskri yo. Pa sote dòz, pa pataje yo ak lòt moun.'],
      a: 'Tansyon 180/120 oswa plis ak gwo maltèt, doulè nan pwatrin, souf kout, konfizyon oswa je twoub: al lopital touswit.' },
    fr: { t: 'Hypertension', s: 'La plupart des personnes hypertendues ne sentent rien. Seule la mesure permet de savoir.', b: [
      'On parle d’hypertension à partir de 140/90, mesurée sur deux jours différents.',
      'Mangez moins de 2 g de sel par jour, bougez au moins 150 minutes par semaine, ne fumez pas.',
      'Prenez vos médicaments comme prescrits. Ne sautez pas de dose et ne les partagez pas.'],
      a: 'Tension de 180/120 ou plus avec fort mal de tête, douleur à la poitrine, essoufflement, confusion ou vue trouble : allez à l’hôpital tout de suite.' },
    en: { t: 'High blood pressure', s: 'Most people with high blood pressure feel nothing. Measuring it is the only way to know.', b: [
      'It is diagnosed at 140/90 or higher, measured on two different days.',
      'Eat less than 2 g of salt a day, be active at least 150 minutes a week, do not smoke.',
      'Take medicines as prescribed. Do not skip doses or share them.'],
      a: 'A reading of 180/120 or higher with severe headache, chest pain, trouble breathing, confusion or blurred vision: go to hospital right away.' } },
  { id: 'dyabet', icon: 'flask', url: who('diabetes'), date: '2026-11-11',
    ht: { t: 'Dyabèt', s: 'Dyabèt tip 2 ka pase plizyè ane ak siy ki tou piti. Yon tès san ka jwenn li bonè.', b: [
      'Siy yo: swaf anpil, pipi souvan, je twoub, fatig, pèdi pwa san w pa chèche sa.',
      'Kenbe yon pwa ki bon, fè omwen 150 minit aktivite pa semèn, manje mwens sik ak grès, pa fimen.',
      'Moun ki gen dyabèt dwe fè yo tcheke pye yo, ren yo ak je yo regilyèman.'],
      a: 'Si w gen siy sa yo, al fè yon tès san kay yon pwofesyonèl sante.' },
    fr: { t: 'Diabète', s: 'Le diabète de type 2 peut rester discret pendant des années. Une prise de sang le trouve tôt.', b: [
      'Signes : grande soif, envie fréquente d’uriner, vue trouble, fatigue, perte de poids involontaire.',
      'Gardez un poids sain, bougez au moins 150 minutes par semaine, limitez le sucre et les graisses, ne fumez pas.',
      'Une personne diabétique doit faire contrôler régulièrement ses pieds, ses reins et ses yeux.'],
      a: 'Si vous avez ces signes, faites une prise de sang auprès d’un professionnel de santé.' },
    en: { t: 'Diabetes', s: 'Type 2 diabetes can stay mild for years. A blood test finds it early.', b: [
      'Signs: strong thirst, urinating often, blurred vision, tiredness, losing weight without trying.',
      'Keep a healthy weight, be active at least 150 minutes a week, limit sugar and fat, do not smoke.',
      'People with diabetes need regular checks of their feet, kidneys and eyes.'],
      a: 'If you have these signs, get a blood test from a health professional.' } },
  { id: 'dyare', icon: 'care', url: who('diarrhoeal-disease'), date: '2024-03-07',
    ht: { t: 'Dyare ak dezidratasyon', s: 'Se dlo kò a pèdi a ki danjere. Fòk ou ranplase l.', b: [
      'Dyare se lè yon moun poupou likid 3 fwa oswa plis nan yon jou.',
      'Bay sewòm oral (SRO): dlo pwòp, sik ak sèl. Pou timoun, mande yon pwofesyonèl sante pou grenn zenk pandan 10 a 14 jou.',
      'Lave men ak savon, bwè dlo ki trete, bay tibebe tete sèlman pandan 6 premye mwa yo.'],
      a: 'Al wè yon pwofesyonèl sante si gen san nan poupou a, si sa dire 14 jou, oswa si moun nan gen je fon, li san fòs, li pa ka bwè.' },
    fr: { t: 'Diarrhée et déshydratation', s: 'Le danger vient de l’eau que le corps perd. Il faut la remplacer.', b: [
      'On parle de diarrhée à partir de 3 selles liquides par jour.',
      'Donnez des sels de réhydratation orale (SRO) : eau propre, sucre et sel. Pour un enfant, demandez à un professionnel de santé du zinc pendant 10 à 14 jours.',
      'Lavez-vous les mains au savon, buvez de l’eau traitée, allaitez exclusivement les 6 premiers mois.'],
      a: 'Consultez s’il y a du sang dans les selles, si cela dure 14 jours, ou si la personne a les yeux creux, est sans force ou n’arrive pas à boire.' },
    en: { t: 'Diarrhoea and dehydration', s: 'The danger is the water the body loses. It must be replaced.', b: [
      'Diarrhoea means 3 or more liquid stools in a day.',
      'Give oral rehydration salts (ORS): clean water, sugar and salt. For a child, ask a health professional about zinc for 10 to 14 days.',
      'Wash hands with soap, drink treated water, breastfeed only for the first 6 months.'],
      a: 'See a health professional if there is blood in the stool, if it lasts 14 days, or if the person has sunken eyes, is very weak or cannot drink.' } },
  { id: 'kolera', icon: 'siren', url: who('cholera'), date: '2026-09-29',
    ht: { t: 'Kolera', s: 'San swen, kolera ka touye yon moun nan kèk èdtan. Ak swen rapid, pifò moun geri.', b: [
      'Siy yo parèt ant 12 èdtan ak 5 jou apre moun nan pran mikwòb la.',
      'Kòmanse bay sewòm oral touswit, menm sou wout pou lopital.',
      'Bwè dlo ki trete, lave men ak savon, byen kwit manje, sèvi ak latrin. Gen yon vaksen oral tou.'],
      a: 'Anpil dyare likid yon sèl kou: pa tann. Mennen moun nan nan sant sante ki pi pre a.' },
    fr: { t: 'Choléra', s: 'Sans soins, le choléra peut tuer en quelques heures. Soignées vite, la plupart des personnes guérissent.', b: [
      'Les signes apparaissent entre 12 heures et 5 jours après l’infection.',
      'Commencez les SRO tout de suite, même sur le chemin de l’hôpital.',
      'Buvez de l’eau traitée, lavez-vous les mains au savon, cuisez bien les aliments, utilisez des latrines. Il existe aussi un vaccin oral.'],
      a: 'Diarrhée liquide abondante et soudaine : n’attendez pas. Allez au centre de santé le plus proche.' },
    en: { t: 'Cholera', s: 'Without care, cholera can kill within hours. With quick care, most people recover.', b: [
      'Signs appear between 12 hours and 5 days after infection.',
      'Start ORS right away, even on the way to hospital.',
      'Drink treated water, wash hands with soap, cook food well, use latrines. There is also an oral vaccine.'],
      a: 'Sudden heavy watery diarrhoea: do not wait. Go to the nearest health centre.' } },
  { id: 'malarya', icon: 'medicines', url: who('malaria'), date: '2026-12-09',
    ht: { t: 'Malarya', s: 'Yon fòm malarya ka vin grav nan 24 èdtan. Fè tès la bonè.', b: [
      'Lafyèv, frison ak maltèt parèt souvan 10 a 15 jou apre pike moustik la.',
      'Se yon tès san ki konfime malarya. Pa pran medikaman pou li san tès.',
      'Dòmi anba moustikè epi mete pwodui kont moustik lè solèy kouche.'],
      a: 'Kriz, gwo fatig, souf kout, pipi fonse, je jòn oswa moun nan pa reponn byen: se yon ijans.' },
    fr: { t: 'Paludisme', s: 'Une forme de paludisme peut devenir grave en 24 heures. Faites le test tôt.', b: [
      'Fièvre, frissons et mal de tête apparaissent souvent 10 à 15 jours après la piqûre.',
      'Un test sanguin confirme le paludisme. Ne prenez pas de traitement sans test.',
      'Dormez sous une moustiquaire et utilisez un répulsif après le coucher du soleil.'],
      a: 'Convulsions, grande fatigue, essoufflement, urine foncée, yeux jaunes ou conscience troublée : c’est une urgence.' },
    en: { t: 'Malaria', s: 'One form of malaria can become severe within 24 hours. Get tested early.', b: [
      'Fever, chills and headache often start 10 to 15 days after the bite.',
      'A blood test confirms malaria. Do not take treatment without a test.',
      'Sleep under a net and use repellent after dusk.'],
      a: 'Convulsions, extreme tiredness, trouble breathing, dark urine, yellow eyes or confusion: this is an emergency.' } },
  { id: 'deng', icon: 'pain', url: who('dengue-and-severe-dengue'), date: '2025-08-21',
    ht: { t: 'Deng', s: 'Siy grav yo souvan parèt lè lafyèv la fin bese. Kontinye veye moun nan.', b: [
      'Gwo lafyèv, gwo maltèt, doulè dèyè je, doulè nan misk ak jwenti, bouton sou po.',
      'Repoze, bwè anpil likid. Pou doulè, sèvi ak parasetamòl. Pa pran ibipwofèn ni aspirin: yo ka fè moun nan senyen.',
      'Kouvri, vide epi netwaye resipyan dlo yo chak semèn. Pwoteje w kont moustik lajounen.'],
      a: 'Gwo doulè nan vant, vomi san rete, senyen, souf rapid oswa po frèt: al lopital touswit.' },
    fr: { t: 'Dengue', s: 'Les signes graves arrivent souvent quand la fièvre baisse. Continuez à surveiller.', b: [
      'Forte fièvre, fort mal de tête, douleur derrière les yeux, douleurs musculaires et articulaires, éruption.',
      'Reposez-vous et buvez beaucoup. Contre la douleur, prenez du paracétamol. Évitez l’ibuprofène et l’aspirine : ils augmentent le risque de saignement.',
      'Couvrez, videz et nettoyez les réserves d’eau chaque semaine. Protégez-vous des moustiques le jour.'],
      a: 'Fort mal de ventre, vomissements répétés, saignements, respiration rapide ou peau froide : allez à l’hôpital tout de suite.' },
    en: { t: 'Dengue', s: 'Severe signs often appear when the fever drops. Keep watching the person.', b: [
      'High fever, severe headache, pain behind the eyes, muscle and joint pain, rash.',
      'Rest and drink plenty. For pain, use paracetamol. Avoid ibuprofen and aspirin: they raise the risk of bleeding.',
      'Cover, empty and clean water containers every week. Protect yourself from mosquitoes in the daytime.'],
      a: 'Severe belly pain, repeated vomiting, bleeding, fast breathing or cold skin: go to hospital right away.' } },
  { id: 'antibyotik', icon: 'antibiotic', url: who('antimicrobial-resistance'), date: '2026-07-16',
    ht: { t: 'Antibyotik', s: 'Lè moun pran antibyotik yo pa bezwen, mikwòb yo aprann reziste.', b: [
      'Pran antibyotik sèlman lè yon pwofesyonèl sante preskri l.',
      'Pa sèvi ak antibyotik ki rete ni ak pa yon lòt moun.',
      'Lave men, bwè dlo pwòp epi pran vaksen yo: mwens enfeksyon, mwens antibyotik.'],
      a: 'Si w pa refè pandan tretman an, retounen wè moun ki te preskri l la.' },
    fr: { t: 'Antibiotiques', s: 'Quand on prend des antibiotiques sans besoin, les microbes apprennent à résister.', b: [
      'Prenez un antibiotique seulement si un professionnel de santé l’a prescrit.',
      'N’utilisez ni restes d’antibiotiques ni ceux d’une autre personne.',
      'Lavez-vous les mains, buvez de l’eau propre et faites vos vaccins : moins d’infections, moins d’antibiotiques.'],
      a: 'Si vous n’allez pas mieux pendant le traitement, retournez voir la personne qui l’a prescrit.' },
    en: { t: 'Antibiotics', s: 'When people take antibiotics they do not need, germs learn to resist.', b: [
      'Take an antibiotic only when a health professional prescribes it.',
      'Do not use leftover antibiotics or someone else’s.',
      'Wash hands, drink clean water and get vaccinated: fewer infections, fewer antibiotics.'],
      a: 'If you are not getting better during treatment, go back to the person who prescribed it.' } },
  { id: 'gwoses', icon: 'stetho', url: who('maternal-mortality'), date: '2025-04-07',
    ht: { t: 'Gwosès ak akouchman', s: 'Pifò lanmò nan gwosès ak akouchman ka evite ak bon swen.', b: [
      'Fè swivi gwosès la. Yo dwe tcheke tansyon an, paske tansyon wo pandan gwosès danjere.',
      'Planifye pou akouche ak yon pwofesyonèl ki gen fòmasyon.',
      'Apre akouchman, kenbe bon ijyèn epi veye siy enfeksyon.'],
      a: 'Anpil san, lafyèv, gwo maltèt oswa kriz pandan gwosès la oswa apre akouchman: al lopital touswit.' },
    fr: { t: 'Grossesse et accouchement', s: 'La plupart des décès liés à la grossesse peuvent être évités avec de bons soins.', b: [
      'Faites suivre la grossesse. La tension doit être contrôlée, car une tension élevée est dangereuse.',
      'Prévoyez d’accoucher avec un professionnel formé.',
      'Après l’accouchement, gardez une bonne hygiène et surveillez les signes d’infection.'],
      a: 'Saignement abondant, fièvre, fort mal de tête ou convulsions pendant la grossesse ou après l’accouchement : allez à l’hôpital tout de suite.' },
    en: { t: 'Pregnancy and childbirth', s: 'Most deaths in pregnancy and childbirth can be prevented with good care.', b: [
      'Attend pregnancy check-ups. Blood pressure must be checked, because high pressure is dangerous.',
      'Plan to give birth with a trained professional.',
      'After birth, keep good hygiene and watch for signs of infection.'],
      a: 'Heavy bleeding, fever, severe headache or convulsions during pregnancy or after birth: go to hospital right away.' } },
]);
