"""Importe le programme « Phase 1 » de l'Excel dans l'app (via /api/training/sync).

Identifiants fixes : relancer le script met à jour le même programme au lieu d'en créer un autre.
Répétitions : Excel a transformé « 9-12 » en date (9 décembre) ; décodées à la main ici.
Ligne : (slug, séries, [fourchette par série], repos s, note)
"""
import json
import sys
import time
import urllib.request

R = lambda a, b: (a, b)  # noqa: E731

SESSIONS = [
    ("upper-a", "Upper A", [
        ("developpe-incline-smith", 3, [R(6, 10), R(9, 12), R(9, 12)], 150, None),
        ("chest-press", 4, [R(6, 10), R(6, 10), R(9, 12), R(9, 12)], 120, "3ème machine à droite · siège sur 3, prise large"),
        ("tirage-vertical", 3, [R(9, 12)] * 3, 120, None),
        ("tirage-horizontal-serre", 4, [R(9, 12)] * 4, 120, "Prise VEVOR"),
        ("elevation-laterale-poulie", 3, [R(9, 12), R(9, 12), R(12, 15)], 60, None),
        ("extension-triceps-poulie", 3, [R(9, 12)] * 3, 60, None),
    ]),
    ("lower-a", "Lower A", [
        ("leg-curl-allonge", 3, [R(9, 12)] * 3, 90, None),
        ("presse-cuisses", 3, [R(5, 8), R(6, 10), R(9, 12)], 150, "Siège relevé"),
        ("leg-extension", 3, [R(6, 10), R(9, 12), R(12, 15)], 90, None),
        ("leg-curl-assis", 4, [R(9, 12)] * 4, 90, None),
        ("mollets-presse", 3, [R(9, 12)] * 3, 60, None),
    ]),
    ("upper-b", "Upper B", [
        ("pec-deck", 3, [R(6, 10)] * 3, 90, None),
        ("tirage-diagonal", 4, [R(9, 12)] * 4, 90, None),
        ("tirage-horizontal-coudes-ouverts", 3, [R(9, 12)] * 3, 90, None),
        ("developpe-incline-smith", 3, [R(9, 12)] * 3, 120, None),
        ("curl-machine", 3, [R(9, 12)] * 3, 60, None),
        ("curl-incline", 3, [R(9, 12)] * 3, 60, None),
    ]),
    ("lower-b", "Lower B", [
        ("leg-extension", 3, [R(9, 12)] * 3, 90, None),
        ("hack-squat", 3, [R(9, 12)] * 3, 150, None),
        ("split-squat", 3, [R(9, 12)] * 3, 90, None),
        ("leg-curl-assis", 3, [R(9, 12)] * 3, 90, "« Leg curl » dans l'Excel"),
        ("sissy-squat", 3, [R(9, 12)] * 3, 60, None),
    ]),
    ("push-full-body", "Push (full body)", [
        ("presse-cuisses", 3, [R(9, 12)] * 3, 150, None),
        ("leg-extension", 3, [R(9, 12)] * 3, 90, None),
        ("developpe-militaire-halteres", 3, [R(9, 12)] * 3, 120, None),
        ("elevation-laterale-poulie", 3, [R(9, 12)] * 3, 60, None),
        ("ecarte-poulie", 3, [R(9, 12)] * 3, 60, "« Écarté pec » dans l'Excel"),
    ]),
    ("lower-boulot", "Lower au boulot", [
        ("leg-extension", 3, [R(9, 12)] * 3, 90, None),
        ("squat-smith", 3, [R(9, 12)] * 3, 150, None),
        ("rdl-smith", 3, [R(9, 12)] * 3, 120, None),
        ("leg-curl-assis", 3, [R(9, 12)] * 3, 90, "« Leg curl » dans l'Excel"),
        ("sissy-squat", 3, [R(9, 12)] * 3, 60, None),
    ]),
    ("upper-boulot", "Upper au boulot", [
        ("ecarte-poulie", 3, [R(9, 12)] * 3, 60, "« Pec deck poulie » dans l'Excel"),
        ("developpe-incline-halteres", 3, [R(9, 12)] * 3, 120, None),
        ("extension-triceps-haltere", 3, [R(9, 12)] * 3, 60, None),
        ("tirage-vertical", 3, [R(9, 12)] * 3, 120, None),
        ("tirage-horizontal", 3, [R(9, 12)] * 3, 120, None),
    ]),
]


def item(sess_key, i, slug, sets, ranges, rest, note):
    lo, hi = min(r[0] for r in ranges), max(r[1] for r in ranges)
    if len(set(ranges)) > 1:  # fourchette différente selon la série : détail en note
        detail = " · ".join(f"S{n} {a}-{b}" for n, (a, b) in enumerate(ranges, 1))
        note = f"{detail}" + (f" — {note}" if note else "")
    return {
        "id": f"xl1-{sess_key}-{i}", "exercise_id": f"lib:{slug}", "superset": None, "note": note,
        "sets": sets, "reps_min": lo, "reps_max": hi, "rpe": None, "rest_s": rest,
    }


program = {
    "name": "Phase 1 (Excel)",
    "weeks": 12,
    "days_per_week": 4,
    "status": "active",
    "notes": "Importé de LOUIS_1.xlsx. Séances principales : Upper A, Lower A, Upper B, Lower B.",
    "start_date": None,
    "activated_at": int(time.time() * 1000),
    "sessions": [
        {"id": f"xl1-{key}", "name": name, "weekday": None,
         "items": [item(key, i, *row) for i, row in enumerate(rows)]}
        for key, name, rows in SESSIONS
    ],
}

if __name__ == "__main__":
    url = sys.argv[1]
    if "--dry" in sys.argv:
        print(json.dumps(program, ensure_ascii=False, indent=1))
        sys.exit()
    body = {"since": 10**12, "changes": [{
        "type": "program", "id": "xl1-phase1", "updated_at": int(time.time() * 1000), "data": program}]}
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    print(json.load(urllib.request.urlopen(req))["results"])
