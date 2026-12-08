"""Bibliothèque d'exercices pré-remplie : (slug, nom, muscles, équipement, type).

Le slug donne l'identifiant stable « lib:<slug> » : ne jamais renommer un slug
(l'historique des séries pointe dessus). Muscle principal en premier.
Les exercices marqués « Excel » sont ceux du programme de Louis.
"""

PEC, DOS, EPA, BIC, TRI, AVB = "Pectoraux", "Dos", "Épaules", "Biceps", "Triceps", "Avant-bras"
ABS, QUA, ISC, FES, MOL, ADD, LOM, TRA = (
    "Abdos", "Quadriceps", "Ischios", "Fessiers", "Mollets", "Adducteurs", "Lombaires", "Trapèzes",
)
CAR = "Cardio"

MUSCLES = [PEC, DOS, EPA, BIC, TRI, AVB, ABS, QUA, ISC, FES, MOL, ADD, LOM, TRA, CAR]

M, C = "muscu", "cardio"

LIBRARY: list[tuple[str, str, tuple[str, ...], str, str]] = [
    # ---------------------------------------------------------------- pectoraux
    ("developpe-couche-barre", "Développé couché barre", (PEC, TRI, EPA), "Barre", M),
    ("developpe-couche-halteres", "Développé couché haltères", (PEC, TRI, EPA), "Haltères", M),
    ("developpe-incline-barre", "Développé incliné barre", (PEC, EPA, TRI), "Barre", M),
    ("developpe-incline-halteres", "Développé incliné haltères", (PEC, EPA, TRI), "Haltères", M),  # Excel
    ("developpe-incline-smith", "Développé incliné Smith machine", (PEC, EPA, TRI), "Smith", M),  # Excel
    ("developpe-couche-smith", "Développé couché Smith machine", (PEC, TRI, EPA), "Smith", M),
    ("developpe-decline", "Développé décliné", (PEC, TRI), "Barre", M),
    ("chest-press", "Chest press (machine)", (PEC, TRI, EPA), "Machine", M),  # Excel
    ("chest-press-incline", "Chest press incliné (machine)", (PEC, EPA, TRI), "Machine", M),
    ("pec-deck", "Pec deck", (PEC,), "Machine", M),  # Excel
    ("ecarte-poulie", "Écarté à la poulie (vis-à-vis)", (PEC,), "Poulie", M),  # Excel « pec deck poulie »
    ("ecarte-poulie-basse", "Écarté poulie basse vers le haut", (PEC, EPA), "Poulie", M),
    ("ecarte-halteres", "Écarté haltères", (PEC,), "Haltères", M),  # Excel « écarté pec »
    ("dips", "Dips", (PEC, TRI, EPA), "Poids du corps", M),
    ("pompes", "Pompes", (PEC, TRI, EPA), "Poids du corps", M),
    # ---------------------------------------------------------------- dos
    ("tractions", "Tractions pronation", (DOS, BIC), "Poids du corps", M),
    ("tractions-supination", "Tractions supination", (DOS, BIC), "Poids du corps", M),
    ("tractions-assistees", "Tractions assistées (machine)", (DOS, BIC), "Machine", M),
    ("tirage-vertical", "Tirage vertical", (DOS, BIC), "Poulie", M),  # Excel
    ("tirage-vertical-serre", "Tirage vertical prise serrée", (DOS, BIC), "Poulie", M),
    ("tirage-vertical-unilateral", "Tirage vertical unilatéral", (DOS, BIC), "Poulie", M),
    ("tirage-diagonal", "Tirage diagonal (poulie)", (DOS, BIC), "Poulie", M),  # Excel
    ("tirage-horizontal", "Tirage horizontal", (DOS, BIC, TRA), "Poulie", M),  # Excel
    ("tirage-horizontal-serre", "Tirage horizontal prise serrée", (DOS, BIC), "Poulie", M),  # Excel
    ("tirage-horizontal-coudes-ouverts", "Tirage horizontal coudes ouverts", (DOS, TRA, EPA), "Poulie", M),  # Excel
    ("rowing-machine", "Rowing machine (convergente)", (DOS, BIC), "Machine", M),
    ("rowing-barre", "Rowing barre", (DOS, BIC, LOM), "Barre", M),
    ("rowing-haltere", "Rowing haltère un bras", (DOS, BIC), "Haltères", M),
    ("rowing-t-bar", "Rowing T-bar", (DOS, BIC, TRA), "Barre", M),
    ("pullover-poulie", "Pull-over à la poulie", (DOS,), "Poulie", M),
    ("souleve-de-terre", "Soulevé de terre", (DOS, ISC, FES, LOM), "Barre", M),
    ("hyperextensions", "Extensions lombaires (banc à 45°)", (LOM, FES, ISC), "Poids du corps", M),
    ("shrugs", "Shrugs haltères", (TRA,), "Haltères", M),
    # ---------------------------------------------------------------- épaules
    ("developpe-militaire-barre", "Développé militaire barre", (EPA, TRI), "Barre", M),
    ("developpe-militaire-halteres", "Développé militaire haltères", (EPA, TRI), "Haltères", M),  # Excel
    ("shoulder-press-machine", "Shoulder press (machine)", (EPA, TRI), "Machine", M),
    ("elevation-laterale-halteres", "Élévations latérales haltères", (EPA,), "Haltères", M),
    ("elevation-laterale-poulie", "Élévations latérales poulie", (EPA,), "Poulie", M),  # Excel
    ("elevation-laterale-machine", "Élévations latérales machine", (EPA,), "Machine", M),
    ("oiseau-halteres", "Oiseau haltères", (EPA, DOS), "Haltères", M),
    ("reverse-pec-deck", "Reverse pec deck", (EPA, DOS), "Machine", M),
    ("face-pull", "Face pull", (EPA, TRA), "Poulie", M),
    ("elevation-frontale", "Élévations frontales", (EPA,), "Haltères", M),
    ("rowing-menton", "Rowing menton", (EPA, TRA), "Barre", M),
    # ---------------------------------------------------------------- biceps / avant-bras
    ("curl-barre", "Curl barre", (BIC,), "Barre", M),
    ("curl-barre-ez", "Curl barre EZ", (BIC,), "Barre", M),
    ("curl-halteres", "Curl haltères", (BIC,), "Haltères", M),
    ("curl-incline", "Curl incliné sur banc", (BIC,), "Haltères", M),  # Excel
    ("curl-marteau", "Curl marteau", (BIC, AVB), "Haltères", M),
    ("curl-pupitre", "Curl pupitre", (BIC,), "Machine", M),
    ("curl-machine", "Curl biceps machine", (BIC,), "Machine", M),  # Excel
    ("curl-poulie", "Curl à la poulie", (BIC,), "Poulie", M),
    ("curl-bayesian", "Curl bayesian (poulie derrière)", (BIC,), "Poulie", M),
    ("curl-poignets", "Curl poignets", (AVB,), "Barre", M),
    # ---------------------------------------------------------------- triceps
    ("extension-triceps-poulie", "Extension triceps poulie (barre)", (TRI,), "Poulie", M),  # Excel
    ("extension-triceps-corde", "Extension triceps poulie (corde)", (TRI,), "Poulie", M),
    ("extension-triceps-overhead", "Extension triceps au-dessus de la tête (poulie)", (TRI,), "Poulie", M),
    ("extension-triceps-haltere", "Extension triceps haltère", (TRI,), "Haltères", M),  # Excel
    ("barre-au-front", "Barre au front", (TRI,), "Barre", M),
    ("developpe-couche-serre", "Développé couché prise serrée", (TRI, PEC), "Barre", M),
    ("dips-machine", "Dips machine", (TRI, PEC), "Machine", M),
    ("kickback", "Kickback triceps", (TRI,), "Haltères", M),
    # ---------------------------------------------------------------- jambes
    ("squat-barre", "Squat barre", (QUA, FES, LOM), "Barre", M),
    ("squat-smith", "Squat Smith machine", (QUA, FES), "Smith", M),  # Excel
    ("front-squat", "Front squat", (QUA, FES, ABS), "Barre", M),
    ("hack-squat", "Hack squat", (QUA, FES), "Machine", M),  # Excel
    ("presse-cuisses", "Presse à cuisses", (QUA, FES), "Machine", M),  # Excel
    ("leg-extension", "Leg extension", (QUA,), "Machine", M),  # Excel
    ("split-squat", "Split squat (fentes bulgares)", (QUA, FES), "Haltères", M),  # Excel
    ("fentes-marchees", "Fentes marchées", (QUA, FES), "Haltères", M),
    ("goblet-squat", "Goblet squat", (QUA, FES), "Kettlebell", M),
    ("sissy-squat", "Sissy squat", (QUA,), "Poids du corps", M),  # Excel
    ("pendulum-squat", "Pendulum squat", (QUA, FES), "Machine", M),
    ("leg-curl-allonge", "Leg curl allongé", (ISC,), "Machine", M),  # Excel
    ("leg-curl-assis", "Leg curl assis", (ISC,), "Machine", M),  # Excel
    ("leg-curl-debout", "Leg curl debout unilatéral", (ISC,), "Machine", M),
    ("souleve-de-terre-roumain", "Soulevé de terre roumain (RDL)", (ISC, FES, LOM), "Barre", M),
    ("rdl-smith", "RDL Smith machine", (ISC, FES, LOM), "Smith", M),  # Excel
    ("rdl-halteres", "RDL haltères", (ISC, FES), "Haltères", M),
    ("good-morning", "Good morning", (ISC, LOM, FES), "Barre", M),
    ("hip-thrust", "Hip thrust", (FES, ISC), "Barre", M),
    ("hip-thrust-machine", "Hip thrust machine", (FES, ISC), "Machine", M),
    ("abduction-machine", "Abduction (machine)", (FES,), "Machine", M),
    ("adduction-machine", "Adduction (machine)", (ADD,), "Machine", M),
    ("kickback-fessier-poulie", "Kickback fessier à la poulie", (FES,), "Poulie", M),
    ("mollets-debout", "Mollets debout (machine)", (MOL,), "Machine", M),
    ("mollets-assis", "Mollets assis", (MOL,), "Machine", M),
    ("mollets-presse", "Extension mollets à la presse", (MOL,), "Machine", M),  # Excel
    # ---------------------------------------------------------------- abdos
    ("crunch", "Crunch", (ABS,), "Poids du corps", M),
    ("crunch-poulie", "Crunch à la poulie", (ABS,), "Poulie", M),
    ("crunch-machine", "Crunch machine", (ABS,), "Machine", M),
    ("releve-jambes", "Relevés de jambes suspendu", (ABS,), "Poids du corps", M),
    ("gainage", "Gainage (planche)", (ABS,), "Poids du corps", M),
    ("ab-wheel", "Roue abdominale", (ABS,), "Poids du corps", M),
    ("pallof-press", "Pallof press", (ABS,), "Poulie", M),
    # ---------------------------------------------------------------- cardio
    ("tapis-course", "Course sur tapis", (CAR,), "Tapis", C),
    ("tapis-marche-inclinee", "Marche inclinée sur tapis", (CAR,), "Tapis", C),
    ("velo-salle", "Vélo d'appartement", (CAR,), "Vélo", C),
    ("velo-assault", "Assault bike", (CAR,), "Vélo", C),
    ("rameur", "Rameur", (CAR, DOS), "Rameur", C),
    ("elliptique", "Elliptique", (CAR,), "Elliptique", C),
    ("stairmaster", "Stairmaster (escaliers)", (CAR, FES), "Stepper", C),
    ("ski-erg", "SkiErg", (CAR, DOS), "Rameur", C),
    ("corde-a-sauter", "Corde à sauter", (CAR, MOL), "Corde", C),
    ("course-exterieur", "Course à pied", (CAR,), "Extérieur", C),
    ("velo-exterieur", "Vélo (extérieur)", (CAR,), "Extérieur", C),
    ("marche-rapide", "Marche rapide", (CAR,), "Extérieur", C),
    ("natation", "Natation", (CAR, DOS), "Extérieur", C),
    ("hiit", "HIIT (circuit)", (CAR,), "Poids du corps", C),
]
