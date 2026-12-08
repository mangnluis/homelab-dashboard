# Import de l'Excel de coaching (déjà fait le 8 décembre 2026)

Import ponctuel de `backups/LOUIS_1.xlsx` (onglet « PHASE 1 », TRACKING) vers l'onglet Entraînement.
Identifiants fixes (`xl1-…`) : relancer remplace les mêmes objets au lieu de les dupliquer
(attention : ça écrase aussi les dates corrigées à la main dans l'app).

```bash
cd tools/excel-import
# programme « Phase 1 (Excel) » : 7 séances, reps décodées (Excel avait changé « 9-12 » en date)
python3 import_program.py http://localhost/api/training/sync
# historique : séances, séries et suivi quotidien -> history.json (dates estimées)
docker run --rm -v "$PWD/../../backups:/d:ro" -v "$PWD:/w" python:3.12-slim \
  sh -c "pip install -q openpyxl && python -I /w/import_history.py /d/LOUIS_1.xlsx /w/history.json"
# puis envoyer history.json : POST /api/training/sync {"since": 0, "changes": [...]}
```

Hypothèses de dates : semaines 1-6 à partir du 24 août, pause maladie la semaine du 5 octobre,
reprise (semaine 7) le 12 octobre ; jours de séance pris dans « Séance effectuée » du TRACKING.
