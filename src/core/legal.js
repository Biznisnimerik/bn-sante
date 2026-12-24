// Politik konfidansyalite ak kondisyon itilizasyon BN Santé, nan 3 lang app la.
// Langaj senp espre: famasyen, enfimyè, resepsyonis ak pasyan dwe ka li epi konprann yo.
// Chak fraz isit dwe rete VRE pou app la: lè app la chanje, chanje tèks la tou (epi LEGAL_VERSION).
export const LEGAL_VERSION = '2026-12-24';
export const LEGAL_DOCS = Object.freeze(['privacy', 'terms']);

const ht = {
  privacy: {
    title: 'Politik Konfidansyalite',
    updated: 'An aplikasyon depi 24 desanm 2026',
    intro: 'BN Santé se yon aplikasyon BizNimerik fè pou jere etablisman sante ann Ayiti: famasi, klinik ak lòt sant swen. Paj sa a eksplike ki done nou kenbe, poukisa, ki moun ki ka wè yo, ak ki pwoteksyon espesyal done sante yo genyen.',
    sections: [
      { h: '1. Ki moun ki responsab done yo', p: [
        'Etablisman ki kreye kont lan (famasi a, klinik la) responsab done pasyan ak kliyan li yo. Se li ki deside kiyès li anrejistre, poukisa, epi se li ki dwe respekte sekrè medikal la.',
        'BizNimerik responsab done kont etablisman an (imèl, non, abònman). Pou done pasyan yo, nou aji sèlman pou bay sèvis la, dapre enstriksyon etablisman an. Nou pa itilize yo pou pwòp bezwen nou.'] },
      { h: '2. Ki done nou kolekte', li: [
        'Kont lan: imèl, non etablisman an, vil, kalite etablisman, plan, ak wòl chak manm ekip la.',
        'Jesyon: pwodui, lo, dat ekspirasyon, stock, vant, acha, founisè, depans ak rapò.',
        'Pasyan (klinik): non, sèks, dat nesans oswa laj, telefòn, NIF oswa CIN, adrès, moun pou kontakte an ka ijans, responsab legal yon minè, ak nimewo dosye a.',
        'Done medikal (lè modil klinik yo aktive): siy vital, triyaj, konsiltasyon, nòt ak rezilta laboratwa ke ekip swen an antre.',
        'Jounal aksè: kiyès ki louvri dosye ki pasyan, ki lè. Jounal sa a pa ka chanje ni efase.',
        'Done teknik pou sekirite: adrès IP, dat ak lè koneksyon yo, ak jounal chanjman (odit).'] },
      { h: '3. Done sante yo jwenn pwoteksyon espesyal', li: [
        'Pwopriyetè ak manadjè yon klinik PA wè kontni medikal la, sof si etablisman an make yo kòm klinisyen (doktè, enfimyè). Yo wè jesyon an sèlman.',
        'Chak wòl (doktè, enfimyè, resepsyonis, kesye, laboratwa) wè sèlman sa travay li mande.',
        'Chak fwa yon moun louvri yon dosye pasyan, sa ekri nan jounal aksè a. Etablisman an ka verifye kiyès ki gade ki dosye.',
        'Dosye pasyan yo rete sou sèvè a. Gen de eksepsyon pou travay san entènèt: yon kopi lis swivi maladi kwonik yo, ki efase lè moun nan dekonekte; ak vizit ki ekri san entènèt, ki rete sou aparèy la jiskaske yo voye.',
        'Verifikasyon an 2 etap disponib pou tout kont nan Paramèt yo (nou rekòmande l fòtman pou pwopriyetè yo); li obligatwa pou administratè BizNimerik.'] },
      { h: '4. Sa nou PA fè', li: [
        'Nou pa vann, nou pa lwe, nou pa pataje done pasyan oswa done etablisman an ak pèsonn pou piblisite.',
        'Nou pa bay done sante a asirans, patwon, bank oswa okenn lòt konpayi.',
        'Nou pa itilize done pasyan yo pou fòme entèlijans atifisyèl, ni pou etid, ni pou maketing.',
        'Pa gen piblisite ni "tracker" lòt konpayi nan app la.',
        'Nou pa janm mande modpas ou ni kòd 2 etap ou.'] },
      { h: '5. Poukisa nou itilize done yo', li: [
        'Pou fè app la mache: jere stock ak vant, ouvri ak mete dosye pasyan ajou, kalkile rapò.',
        'Pou sekirite pasyan ak etablisman an: kontwole aksè yo, kenbe yon istorik ki pa ka chanje, anpeche fwod.',
        'Pou kontakte etablisman an sou kont li (sipò, abònman, mesaj sekirite enpòtan).'] },
      { h: '6. Kote done yo estoke', p: [
        'Done yo estoke nan yon baz done Supabase, epi app la sèvi atravè Vercel. Sèvè sa yo ka twouve yo andeyò Ayiti. Tout koneksyon yo chifre (HTTPS).',
        'Paj koneksyon an itilize Cloudflare Turnstile pou bloke robo. Si w chwazi "Kontinye ak Google", Google konfime idantite w epi li ba nou imèl ou sèlman.',
        'Chak etablisman wè sèlman pwòp done li: règ sekirite yo aplike dirèkteman nan baz done a, pa sèlman nan app la.',
        'Pou vann san entènèt (famasi), yon kopi katalòg pwodui ak vant ki poko senkronize rete sou aparèy la. Si w efase done navigatè a, kopi sa a efase; sa ki sou sèvè a rete.'] },
      { h: '7. Ki moun ki ka wè done yo', li: [
        'Ekip etablisman an: chak moun selon wòl li (gade pwen 3).',
        'Pasyan an: klinik la ka ba li yon lyen pèsonèl ak yon kòd sekrè pou li wè randevou, òdonans ak vaksen li. Se klinik la ki deside kiyès ki resevwa lyen an, epi li ka fèmen l nenpòt lè. Nou anrejistre dènye fwa lyen an te louvri ak konbyen fwa li louvri.',
        'Administratè BizNimerik: sèlman sa ki nesesè pou sipò, abònman ak sekirite. Yo pa louvri dosye medikal pou pwòp kont yo, epi yo respekte konfidansyalite.',
        'Otorite: sèlman si yon lwa ann Ayiti oblije nou, oswa sou demann yon tribinal. N ap avèti etablisman an si lalwa pèmèt sa.'] },
      { h: '8. Konbyen tan nou kenbe done yo', p: [
        'Pandan kont lan ap mache, nou pa efase dosye pasyan, vant ni jounal yo: istwa a dwe rete konplè pou swen ak pou kontwòl.',
        'Etablisman an responsab respekte delè lalwa ak règ pwofesyonèl yo mande pou kenbe dosye medikal ak dokiman famasi.',
        'Si yon etablisman fèmen kont li, nou ba li tan pou l ekspòte done li yo, epi apre yon tan rezonab nou efase oswa anonimize yo, sof si lalwa mande pou nou kenbe yo.'] },
      { h: '9. Dwa pasyan ak dwa ou', li: [
        'Yon pasyan ki vle wè, korije oswa jwenn yon kopi dosye li dwe mande etablisman ki trete l la. Se etablisman an ki gen dosye a epi ki ka reponn li. Si l pa jwenn repons, li ka ekri nou.',
        'Etablisman an ka korije enfòmasyon idantite yon pasyan nenpòt lè.',
        'Ou menm (etablisman an) ka wè, korije ak ekspòte done ou, epi mande pou fèmen kont ou dapre pwen 8.'] },
      { h: '10. Sekirite', p: [
        'Chifraj koneksyon yo, izolasyon done chak etablisman nan baz done a, wòl ak pèmisyon, verifikasyon an 2 etap, CAPTCHA, limit sou tantativ repete ak jounal ki pa ka chanje. Okenn sistèm pa 100 % san risk: si nou dekouvri yon pwoblèm ki touche done ou, n ap avèti etablisman an san reta pou li ka avèti pasyan yo si sa nesesè.'] },
      { h: '11. Minè', p: ['Yon kont etablisman dwe kreye pa yon moun ki gen omwen 18 an. Yon pasyan minè ka anrejistre nan yon klinik; etablisman an note responsab legal li.'] },
      { h: '12. Chanjman', p: ['Si nou chanje politik sa a, n ap mete dat la ajou epi n ap avèti w nan app la anvan chanjman enpòtan yo aplike.'] },
    ],
  },
  terms: {
    title: 'Kondisyon Itilizasyon',
    updated: 'An aplikasyon depi 24 desanm 2026',
    intro: 'Kondisyon sa yo se akò ant etablisman ki itilize BN Santé a ak BizNimerik. Lè w kreye yon kont oswa w itilize app la, ou dakò avè yo.',
    sections: [
      { h: '1. Sèvis la', p: [
        'BN Santé se yon zouti JESYON pou famasi ak klinik: stock, lo ak ekspirasyon, vant ak kès, acha, finans, ekip, sèvis ak dosye pasyan.',
        'BN Santé PA yon aparèy medikal. Li pa fè dyagnostik, li pa preskri, li pa chwazi tretman, epi li pa ranplase jijman yon pwofesyonèl sante. Alèt yo (ekspirasyon, stock ba, dosye ki sanble, previzyon) se èd sèlman.'] },
      { h: '2. Desizyon klinik ak famasetik', p: [
        'Tout desizyon medikal ak famasetik (dyagnostik, preskripsyon, dispansasyon, doz, triyaj, ijans) se responsablite pwofesyonèl sante ki pran yo ak etablisman an. Yo dwe toujou verifye enfòmasyon ki nan app la anvan yo aji.'] },
      { h: '3. Ijans', p: [
        'BN Santé pa yon sèvis ijans. Yon pasyan ki nan ijans dwe resevwa swen san tann app la, ni yon peman. Si app la pa disponib, kontinye swen yo epi antre enfòmasyon yo apre.'] },
      { h: '4. Kont ou', li: [
        'Ou dwe gen omwen 18 an epi bay enfòmasyon ki vre.',
        'Nou rekòmande fòtman pou pwopriyetè yo ak moun ki wè dosye pasyan aktive verifikasyon an 2 etap nan Paramèt yo. Chak moun gen pwòp kont li: pa pataje modpas.',
        'Ou responsab sekirite kont ou ak aparèy ou yo. Avèti nou touswit si w kwè yon moun antre nan kont ou.',
        'Chak aksyon ki fèt nan yon kont konsidere kòm fèt pa moun ki gen kont lan, nan non etablisman an.'] },
      { h: '5. Responsablite etablisman an', li: [
        'Gen otorizasyon Ministè Sante Piblik ak Popilasyon (MSPP) ak tout lisans lalwa mande pou aktivite l, epi asire chak manm ekip la gen kalifikasyon pou wòl yo ba li.',
        'Respekte règ sou medikaman: orijin, konsèvasyon, ekspirasyon, medikaman ki mande preskripsyon ak pwodui ki kontwole.',
        'Respekte sekrè medikal la. Enfòme pasyan yo ke dosye yo jere nimerikman epi jwenn dakò yo lè lalwa mande l.',
        'Bay chak manm bon wòl la. Make kòm klinisyen sèlman moun ki vrèman bay swen.',
        'Louvri yon dosye pasyan sèlman lè gen yon rezon swen oswa administratif.',
        'Verifye done li antre yo (pri, kantite, doz, idantite pasyan).'] },
      { h: '6. Sa ki entèdi', li: [
        'Vann oswa sere medikaman falsifye, kontrebann oswa ki ekspire.',
        'Itilize app la pou vann pwodui kontwole san règ yo, pou fwod, oswa pou nenpòt aktivite ilegal.',
        'Gade dosye yon pasyan pa kiryozite, oswa pataje enfòmasyon li san dwa.',
        'Eseye kontoune sekirite app la oswa antre nan done yon lòt etablisman.'] },
      { h: '7. Abònman ak peman', li: [
        'Pri ak limit chak plan parèt nan paj Plan yo. Plan gratis la gen limit sou kantite manm ak fonksyon.',
        'Peman yo verifye pa yon administratè BizNimerik. Plan an aktive lè peman an konfime. Pa voye lajan bay okenn moun ki pa sou paj ofisyèl la.'] },
      { h: '8. Done ou', p: [
        'Etablisman an rete pwopriyetè done li. Vant ak jounal yo pa ka efase; yon erè korije ak yon operasyon ki parèt klè. Gade Politik Konfidansyalite a pou plis detay.'] },
      { h: '9. Disponiblite', p: [
        'Nou fè tout efò pou app la toujou disponib epi pou done yo pa pèdi, men gen moman antretyen oswa pwoblèm entènèt ki ka rive. Ak plan peye yo, famasi a ka kontinye vann san entènèt; dosye pasyan yo bezwen koneksyon, sof swivi maladi kwonik ak vizit san entènèt. Chak etablisman dwe gen yon plan sou papye pou kontinye swen si app la pa disponib.'] },
      { h: '10. Limit responsablite', p: [
        'Nan limit lalwa pèmèt, BizNimerik pa responsab domaj ki soti nan desizyon klinik oswa famasetik, nan done ki pa t kòrèk, nan yon move itilizasyon, oswa nan yon kont ki pa t byen pwoteje.'] },
      { h: '11. Sispansyon ak fèmti', li: [
        'Ou ka sispann itilize app la nenpòt lè epi mande pou fèmen kont ou.',
        'Nou ka sispann yon kont ki itilize pou aktivite ilegal oswa ki mete pasyan oswa lòt itilizatè an danje. Si sa posib, n ap avèti w anvan epi eksplike w poukisa.'] },
      { h: '12. Chanjman', p: ['Nou ka mete kondisyon sa yo ajou. N ap avèti w nan app la anvan chanjman enpòtan yo aplike. Si w kontinye itilize app la apre sa, sa vle di ou dakò.'] },
      { h: '13. Lwa ki aplike', p: ['Kondisyon sa yo swiv lwa Repiblik d Ayiti. Anvan nenpòt pwosedi, n ap toujou eseye rezoud pwoblèm nan ansanm, alamyab.'] },
    ],
  },
};

const fr = {
  privacy: {
    title: 'Politique de confidentialité',
    updated: 'En vigueur depuis le 24 décembre 2026',
    intro: 'BN Santé est une application de BizNimerik pour gérer les établissements de santé en Haïti : pharmacies, cliniques et autres centres de soins. Cette page explique quelles données nous conservons, pourquoi, qui peut les voir, et les protections particulières des données de santé.',
    sections: [
      { h: '1. Qui est responsable des données', p: [
        'L’établissement qui crée le compte (pharmacie, clinique) est responsable des données de ses patients et clients. C’est lui qui décide qui il enregistre et pourquoi, et c’est lui qui doit respecter le secret médical.',
        'BizNimerik est responsable des données du compte de l’établissement (e-mail, nom, abonnement). Pour les données des patients, nous agissons uniquement pour fournir le service, selon les instructions de l’établissement. Nous ne les utilisons pas pour nos propres besoins.'] },
      { h: '2. Données collectées', li: [
        'Compte : e-mail, nom de l’établissement, ville, type d’établissement, plan et rôle de chaque membre de l’équipe.',
        'Gestion : produits, lots, dates de péremption, stock, ventes, achats, fournisseurs, dépenses et rapports.',
        'Patients (clinique) : nom, sexe, date de naissance ou âge, téléphone, NIF ou CIN, adresse, personne à contacter en cas d’urgence, représentant légal d’un mineur et numéro de dossier.',
        'Données médicales (lorsque les modules cliniques sont actifs) : signes vitaux, triage, consultations, notes et résultats de laboratoire saisis par l’équipe soignante.',
        'Journal d’accès : qui a ouvert quel dossier patient, et quand. Ce journal ne peut être ni modifié ni effacé.',
        'Données techniques de sécurité : adresse IP, date et heure des connexions et journal des modifications (audit).'] },
      { h: '3. Une protection particulière pour les données de santé', li: [
        'Le propriétaire et le gérant d’une clinique NE voient PAS le contenu médical, sauf si l’établissement les désigne comme cliniciens (médecin, infirmier). Ils voient uniquement la gestion.',
        'Chaque rôle (médecin, infirmier, réceptionniste, caissier, laboratoire) voit seulement ce que son travail exige.',
        'Chaque ouverture d’un dossier patient est inscrite au journal d’accès. L’établissement peut vérifier qui a consulté quel dossier.',
        'Les dossiers patients restent sur le serveur. Il y a deux exceptions pour le travail hors ligne : une copie de la liste de suivi des maladies chroniques, effacée à la déconnexion ; et les visites écrites hors ligne, qui restent sur l’appareil jusqu’à leur envoi.',
        'La vérification en 2 étapes est disponible pour tous les comptes dans les Paramètres (fortement recommandée pour les propriétaires) ; elle est obligatoire pour les administrateurs de BizNimerik.'] },
      { h: '4. Ce que nous ne faisons PAS', li: [
        'Nous ne vendons, ne louons et ne partageons pas les données des patients ou de l’établissement à des fins publicitaires.',
        'Nous ne transmettons pas les données de santé aux assureurs, employeurs, banques ou autres entreprises.',
        'Nous n’utilisons pas les données des patients pour entraîner une intelligence artificielle, pour des études ou pour du marketing.',
        'Aucune publicité ni « traceur » tiers dans l’application.',
        'Nous ne demandons jamais votre mot de passe ni votre code de vérification en 2 étapes.'] },
      { h: '5. Pourquoi nous utilisons les données', li: [
        'Pour faire fonctionner l’application : gérer le stock et les ventes, ouvrir et mettre à jour les dossiers patients, calculer les rapports.',
        'Pour la sécurité des patients et de l’établissement : contrôler les accès, conserver un historique inaltérable, prévenir la fraude.',
        'Pour contacter l’établissement au sujet de son compte (support, abonnement, messages de sécurité importants).'] },
      { h: '6. Où sont stockées les données', p: [
        'Les données sont stockées dans une base de données Supabase et l’application est servie par Vercel. Ces serveurs peuvent se trouver hors d’Haïti. Toutes les connexions sont chiffrées (HTTPS).',
        'La page de connexion utilise Cloudflare Turnstile pour bloquer les robots. Si vous choisissez « Continuer avec Google », Google confirme votre identité et ne nous transmet que votre e-mail.',
        'Chaque établissement ne voit que ses propres données : les règles de sécurité sont appliquées directement dans la base de données, pas seulement dans l’application.',
        'Pour vendre hors ligne (pharmacie), une copie du catalogue et des ventes non encore synchronisées reste sur l’appareil. Si vous effacez les données du navigateur, cette copie est effacée ; ce qui est sur le serveur reste.'] },
      { h: '7. Qui peut voir les données', li: [
        'L’équipe de l’établissement : chacun selon son rôle (voir le point 3).',
        'Le patient : la clinique peut lui donner un lien personnel et un code secret pour voir ses rendez-vous, ses ordonnances et ses vaccins. La clinique décide qui reçoit le lien et peut le fermer à tout moment. Nous enregistrons la dernière ouverture du lien et le nombre d’ouvertures.',
        'Les administrateurs de BizNimerik : uniquement ce qui est nécessaire pour le support, l’abonnement et la sécurité. Ils n’ouvrent pas les dossiers médicaux pour leur propre compte et respectent la confidentialité.',
        'Les autorités : uniquement si une loi haïtienne nous y oblige ou sur décision de justice. Nous préviendrons l’établissement si la loi le permet.'] },
      { h: '8. Durée de conservation', p: [
        'Tant que le compte est actif, nous n’effaçons ni les dossiers patients, ni les ventes, ni les journaux : l’historique doit rester complet pour les soins et les contrôles.',
        'L’établissement est responsable de respecter les durées de conservation que la loi et les règles professionnelles imposent pour les dossiers médicaux et les documents de pharmacie.',
        'Si un établissement ferme son compte, nous lui laissons le temps d’exporter ses données, puis, après un délai raisonnable, nous les effaçons ou les anonymisons, sauf si la loi exige de les conserver.'] },
      { h: '9. Droits des patients et vos droits', li: [
        'Un patient qui souhaite consulter, corriger ou obtenir une copie de son dossier doit s’adresser à l’établissement qui le soigne. C’est l’établissement qui détient le dossier et qui peut lui répondre. Sans réponse, il peut nous écrire.',
        'L’établissement peut corriger les informations d’identité d’un patient à tout moment.',
        'Vous (l’établissement) pouvez consulter, corriger et exporter vos données, et demander la fermeture de votre compte selon le point 8.'] },
      { h: '10. Sécurité', p: [
        'Chiffrement des connexions, isolation des données de chaque établissement dans la base de données, rôles et permissions, vérification en 2 étapes, CAPTCHA, limitation des tentatives répétées et journaux inaltérables. Aucun système n’est sans risque à 100 % : si nous découvrons un incident touchant vos données, nous préviendrons l’établissement sans délai afin qu’il puisse informer les patients si nécessaire.'] },
      { h: '11. Mineurs', p: ['Un compte d’établissement doit être créé par une personne d’au moins 18 ans. Un patient mineur peut être enregistré dans une clinique ; l’établissement note son représentant légal.'] },
      { h: '12. Modifications', p: ['Si nous modifions cette politique, nous mettrons la date à jour et vous préviendrons dans l’application avant l’entrée en vigueur des changements importants.'] },
    ],
  },
  terms: {
    title: 'Conditions d’utilisation',
    updated: 'En vigueur depuis le 24 décembre 2026',
    intro: 'Ces conditions constituent l’accord entre l’établissement qui utilise BN Santé et BizNimerik. En créant un compte ou en utilisant l’application, vous les acceptez.',
    sections: [
      { h: '1. Le service', p: [
        'BN Santé est un outil de GESTION pour pharmacies et cliniques : stock, lots et péremptions, ventes et caisse, achats, finances, équipe, services et dossiers patients.',
        'BN Santé n’est PAS un dispositif médical. Il ne pose pas de diagnostic, ne prescrit pas, ne choisit pas de traitement et ne remplace pas le jugement d’un professionnel de santé. Les alertes (péremption, stock bas, dossiers similaires, prévisions) sont une aide uniquement.'] },
      { h: '2. Décisions cliniques et pharmaceutiques', p: [
        'Toutes les décisions médicales et pharmaceutiques (diagnostic, prescription, dispensation, posologie, triage, urgence) relèvent des professionnels de santé qui les prennent et de l’établissement. Ils doivent toujours vérifier les informations de l’application avant d’agir.'] },
      { h: '3. Urgences', p: [
        'BN Santé n’est pas un service d’urgence. Un patient en urgence doit être soigné sans attendre l’application ni un paiement. Si l’application est indisponible, poursuivez les soins et saisissez les informations ensuite.'] },
      { h: '4. Votre compte', li: [
        'Vous devez avoir au moins 18 ans et fournir des informations exactes.',
        'Nous recommandons fortement aux propriétaires et aux personnes qui consultent des dossiers patients d’activer la vérification en 2 étapes dans les Paramètres. Chaque personne a son propre compte : ne partagez pas les mots de passe.',
        'Vous êtes responsable de la sécurité de votre compte et de vos appareils. Prévenez-nous immédiatement si vous pensez qu’un tiers a accédé à votre compte.',
        'Toute action effectuée depuis un compte est réputée faite par son titulaire, au nom de l’établissement.'] },
      { h: '5. Responsabilités de l’établissement', li: [
        'Détenir l’autorisation du Ministère de la Santé Publique et de la Population (MSPP) et toutes les licences exigées par la loi pour son activité, et s’assurer que chaque membre de l’équipe est qualifié pour le rôle qui lui est attribué.',
        'Respecter les règles sur les médicaments : provenance, conservation, péremption, médicaments sur ordonnance et produits contrôlés.',
        'Respecter le secret médical. Informer les patients que leurs dossiers sont gérés numériquement et recueillir leur consentement lorsque la loi l’exige.',
        'Attribuer le bon rôle à chaque membre. Ne désigner comme cliniciens que les personnes qui dispensent réellement des soins.',
        'N’ouvrir un dossier patient que pour un motif de soins ou administratif.',
        'Vérifier les données saisies (prix, quantités, posologies, identité des patients).'] },
      { h: '6. Ce qui est interdit', li: [
        'Vendre ou stocker des médicaments falsifiés, de contrebande ou périmés.',
        'Utiliser l’application pour vendre des produits contrôlés hors des règles, pour frauder ou pour toute activité illégale.',
        'Consulter le dossier d’un patient par curiosité ou partager ses informations sans droit.',
        'Tenter de contourner la sécurité de l’application ou d’accéder aux données d’un autre établissement.'] },
      { h: '7. Abonnement et paiement', li: [
        'Les prix et limites de chaque plan figurent sur la page Plans. Le plan gratuit est limité en nombre de membres et en fonctions.',
        'Les paiements sont vérifiés par un administrateur de BizNimerik. Le plan est activé une fois le paiement confirmé. N’envoyez d’argent à personne en dehors de la page officielle.'] },
      { h: '8. Vos données', p: [
        'L’établissement reste propriétaire de ses données. Les ventes et les journaux ne peuvent pas être effacés ; une erreur se corrige par une opération visible. Voir la Politique de confidentialité pour plus de détails.'] },
      { h: '9. Disponibilité', p: [
        'Nous faisons tout notre possible pour que l’application reste disponible et que les données ne soient jamais perdues, mais des maintenances ou des problèmes de réseau peuvent survenir. Avec les plans payants, la pharmacie peut continuer à vendre hors ligne ; les dossiers patients nécessitent une connexion, sauf le suivi des maladies chroniques et les visites hors ligne. Chaque établissement doit disposer d’une procédure papier pour poursuivre les soins si l’application est indisponible.'] },
      { h: '10. Limitation de responsabilité', p: [
        'Dans les limites permises par la loi, BizNimerik n’est pas responsable des dommages résultant de décisions cliniques ou pharmaceutiques, de données inexactes, d’une mauvaise utilisation ou d’un compte mal protégé.'] },
      { h: '11. Suspension et fermeture', li: [
        'Vous pouvez cesser d’utiliser l’application à tout moment et demander la fermeture de votre compte.',
        'Nous pouvons suspendre un compte utilisé pour une activité illégale ou qui met en danger des patients ou d’autres utilisateurs. Lorsque c’est possible, nous vous prévenons avant et vous expliquons pourquoi.'] },
      { h: '12. Modifications', p: ['Nous pouvons mettre ces conditions à jour. Nous vous préviendrons dans l’application avant l’entrée en vigueur des changements importants. Continuer à utiliser l’application vaut acceptation.'] },
      { h: '13. Droit applicable', p: ['Ces conditions sont régies par les lois de la République d’Haïti. Avant toute procédure, nous chercherons toujours une solution à l’amiable.'] },
    ],
  },
};

const en = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective December 24, 2026',
    intro: 'BN Santé is an app by BizNimerik for running healthcare facilities in Haiti: pharmacies, clinics and other care centers. This page explains what data we keep, why, who can see it, and the special protections for health data.',
    sections: [
      { h: '1. Who is responsible for the data', p: [
        'The facility that creates the account (pharmacy, clinic) is responsible for its patients’ and customers’ data. It decides whom it records and why, and it must respect medical confidentiality.',
        'BizNimerik is responsible for the facility’s account data (email, name, subscription). For patient data, we act only to provide the service, following the facility’s instructions. We do not use it for our own purposes.'] },
      { h: '2. What data we collect', li: [
        'Account: email, facility name, city, facility type, plan, and the role of each team member.',
        'Operations: products, batches, expiry dates, stock, sales, purchases, suppliers, expenses and reports.',
        'Patients (clinic): name, sex, date of birth or age, phone, NIF or CIN, address, emergency contact, legal guardian of a minor, and record number.',
        'Medical data (when clinical modules are active): vital signs, triage, consultations, notes and lab results entered by the care team.',
        'Access log: who opened which patient record, and when. This log cannot be changed or deleted.',
        'Technical security data: IP address, sign-in dates and times, and a change log (audit).'] },
      { h: '3. Special protection for health data', li: [
        'A clinic’s owner and manager do NOT see medical content unless the facility marks them as clinicians (doctor, nurse). They see operations only.',
        'Each role (doctor, nurse, receptionist, cashier, lab) sees only what its work requires.',
        'Every time someone opens a patient record, it is written to the access log. The facility can check who viewed which record.',
        'Patient records stay on the server. There are two exceptions for offline work: a copy of the chronic illness follow-up list, erased at sign-out; and visits written offline, which stay on the device until they are sent.',
        'Two-step verification is available to every account in Settings (strongly recommended for owners); it is mandatory for BizNimerik administrators.'] },
      { h: '4. What we do NOT do', li: [
        'We do not sell, rent or share patient or facility data for advertising.',
        'We do not give health data to insurers, employers, banks or any other company.',
        'We do not use patient data to train artificial intelligence, for studies or for marketing.',
        'No ads and no third-party trackers in the app.',
        'We never ask for your password or your two-step code.'] },
      { h: '5. Why we use the data', li: [
        'To run the app: manage stock and sales, open and update patient records, compute reports.',
        'For patient and facility safety: control access, keep a tamper-proof history, prevent fraud.',
        'To contact the facility about its account (support, subscription, important security messages).'] },
      { h: '6. Where the data is stored', p: [
        'Data is stored in a Supabase database and the app is served through Vercel. These servers may be located outside Haiti. All connections are encrypted (HTTPS).',
        'The sign-in page uses Cloudflare Turnstile to block bots. If you choose “Continue with Google”, Google confirms your identity and gives us only your email.',
        'Each facility sees only its own data: security rules are enforced directly in the database, not just in the app.',
        'To sell offline (pharmacy), a copy of the product catalog and unsynced sales stays on the device. If you clear the browser data, that copy is erased; what is on the server remains.'] },
      { h: '7. Who can see the data', li: [
        'The facility’s team: each person according to their role (see point 3).',
        'The patient: the clinic can give them a personal link and a secret code to see their appointments, prescriptions and vaccines. The clinic decides who receives the link and can close it at any time. We record when the link was last opened and how many times it was opened.',
        'BizNimerik administrators: only what is needed for support, subscriptions and security. They do not open medical records for their own purposes and they respect confidentiality.',
        'Authorities: only if a Haitian law requires it or under a court order. We will notify the facility if the law allows.'] },
      { h: '8. How long we keep data', p: [
        'While the account is active, we do not delete patient records, sales or logs: the history must stay complete for care and for audits.',
        'The facility is responsible for meeting the retention periods that the law and professional rules require for medical records and pharmacy documents.',
        'If a facility closes its account, we give it time to export its data, then after a reasonable period we delete or anonymize it, unless the law requires us to keep it.'] },
      { h: '9. Patients’ rights and your rights', li: [
        'A patient who wants to see, correct or get a copy of their record must ask the facility that treats them. The facility holds the record and can answer them. If they get no answer, they can write to us.',
        'The facility can correct a patient’s identity information at any time.',
        'You (the facility) can view, correct and export your data, and ask to close your account as described in point 8.'] },
      { h: '10. Security', p: [
        'Encrypted connections, isolation of each facility’s data in the database, roles and permissions, two-step verification, CAPTCHA, limits on repeated attempts and tamper-proof logs. No system is 100% risk-free: if we discover an incident affecting your data, we will notify the facility without delay so it can inform patients if needed.'] },
      { h: '11. Minors', p: ['A facility account must be created by a person aged 18 or over. A minor can be registered as a patient in a clinic; the facility records their legal guardian.'] },
      { h: '12. Changes', p: ['If we change this policy, we will update the date and notify you in the app before important changes take effect.'] },
    ],
  },
  terms: {
    title: 'Terms of Use',
    updated: 'Effective December 24, 2026',
    intro: 'These terms are the agreement between the facility using BN Santé and BizNimerik. By creating an account or using the app, you accept them.',
    sections: [
      { h: '1. The service', p: [
        'BN Santé is a MANAGEMENT tool for pharmacies and clinics: stock, batches and expiry, sales and cash register, purchasing, finances, team, services and patient records.',
        'BN Santé is NOT a medical device. It does not diagnose, prescribe or choose treatments, and it does not replace a healthcare professional’s judgment. Alerts (expiry, low stock, similar records, forecasts) are aids only.'] },
      { h: '2. Clinical and pharmaceutical decisions', p: [
        'All medical and pharmaceutical decisions (diagnosis, prescription, dispensing, dosage, triage, emergencies) are the responsibility of the healthcare professionals who make them and of the facility. They must always check the information in the app before acting.'] },
      { h: '3. Emergencies', p: [
        'BN Santé is not an emergency service. A patient in an emergency must receive care without waiting for the app or for payment. If the app is unavailable, continue care and enter the information afterwards.'] },
      { h: '4. Your account', li: [
        'You must be at least 18 years old and provide accurate information.',
        'We strongly recommend that owners and anyone who opens patient files turn on two-step verification in Settings. Each person has their own account: do not share passwords.',
        'You are responsible for the security of your account and devices. Tell us immediately if you think someone has accessed your account.',
        'Every action taken from an account is deemed done by its holder, on behalf of the facility.'] },
      { h: '5. The facility’s responsibilities', li: [
        'Hold the authorization of the Ministry of Public Health and Population (MSPP) and every license the law requires for its activity, and make sure each team member is qualified for the role given to them.',
        'Follow the rules on medicines: sourcing, storage, expiry, prescription-only medicines and controlled products.',
        'Respect medical confidentiality. Inform patients that their records are managed digitally and obtain their consent where the law requires it.',
        'Give each member the right role. Mark as clinicians only people who actually provide care.',
        'Open a patient record only for a care or administrative reason.',
        'Check the data it enters (prices, quantities, dosages, patient identity).'] },
      { h: '6. What is forbidden', li: [
        'Selling or storing falsified, smuggled or expired medicines.',
        'Using the app to sell controlled products outside the rules, for fraud, or for any illegal activity.',
        'Looking at a patient’s record out of curiosity or sharing their information without the right to do so.',
        'Trying to bypass the app’s security or access another facility’s data.'] },
      { h: '7. Subscription and payment', li: [
        'The prices and limits of each plan appear on the Plans page. The free plan is limited in team size and features.',
        'Payments are verified by a BizNimerik administrator. The plan is activated once the payment is confirmed. Never send money to anyone outside the official page.'] },
      { h: '8. Your data', p: [
        'The facility remains the owner of its data. Sales and logs cannot be deleted; a mistake is corrected with a visible operation. See the Privacy Policy for details.'] },
      { h: '9. Availability', p: [
        'We do our best to keep the app available and never lose data, but maintenance or network problems can happen. With paid plans, the pharmacy can keep selling offline; patient records need a connection, except chronic illness follow-up and offline visits. Every facility should have a paper procedure to continue care if the app is unavailable.'] },
      { h: '10. Limitation of liability', p: [
        'To the extent the law allows, BizNimerik is not liable for damage resulting from clinical or pharmaceutical decisions, inaccurate data, misuse, or a poorly protected account.'] },
      { h: '11. Suspension and closure', li: [
        'You can stop using the app at any time and ask to close your account.',
        'We may suspend an account used for illegal activity or that puts patients or other users at risk. Where possible, we will warn you first and explain why.'] },
      { h: '12. Changes', p: ['We may update these terms. We will notify you in the app before important changes take effect. Continuing to use the app means you accept them.'] },
      { h: '13. Governing law', p: ['These terms are governed by the laws of the Republic of Haiti. Before any proceedings, we will always try to resolve the matter amicably.'] },
    ],
  },
};

export const LEGAL = Object.freeze({ ht, fr, en });
