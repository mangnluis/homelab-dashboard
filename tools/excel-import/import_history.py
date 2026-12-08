"""Historique de l'Excel -> changements de synchro (séances, séries, suivi quotidien).

Voir README.md (conteneur avec openpyxl, puis envoi du JSON à /api/training/sync).
Identifiants fixes (xl1-...) : relancer remplace au lieu de dupliquer.
"""
import datetime as dt
import json
import sys
import time

import openpyxl

sys.path.insert(0, __import__("os").path.dirname(__file__))
from import_program import SESSIONS, program  # noqa: E402

XLSX, OUT = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(XLSX, data_only=True)
ws = wb["PHASE 1 ( PUSH ) "]
NOW = int(time.time() * 1000)
report = []

# Première ligne de chaque exercice, dans l'ordre du programme importé
ROWS = {
    "upper-a": [7, 11, 16, 20, 25, 29], "lower-a": [36, 40, 44, 48, 53],
    "upper-b": [61, 65, 70, 74, 78, 82], "lower-b": [89, 93, 97, 101, 105],
    "push-full-body": [112, 116, 120, 124, 128], "lower-boulot": [136, 140, 144, 148, 152],
    "upper-boulot": [159, 163, 167, 171, 175],
}
SESS = {s["id"][4:]: s for s in program["sessions"]}

# ---------------------------------------------------------------- calendrier estimé
AUG24 = dt.date(2026, 8, 24)


def week_monday(k):
    """Semaines 1-6 depuis le 24 août ; pause maladie la semaine du 5 octobre ;
    reprise (semaine 7) le 12 octobre."""
    return AUG24 + dt.timedelta(weeks=k - 1 if k <= 6 else k)


# Blocs du TRACKING : ligne du lundi -> lundi de la semaine (blocs consécutifs)
TRACK_BLOCKS = [("TRACKING ", 9 + 12 * b, AUG24 + dt.timedelta(weeks=b)) for b in range(8)]
TRACK_BLOCKS.append(("TRACKING 2", 4, dt.date(2026, 10, 19)))  # semaine non datée : après la reprise


def to_float(v):
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.replace(",", ".").replace("?", "").strip())
        except ValueError:
            return None
    return None


# ---------------------------------------------------------------- suivi quotidien
daily, trained_days = [], {}
for sheet, row0, monday in TRACK_BLOCKS:
    t = wb[sheet]
    for i in range(7):
        r = row0 + i
        day = monday + dt.timedelta(days=i)
        cell = lambda col: t[f"{col}{r}"].value  # noqa: E731
        w_raw = cell("C")
        weight = to_float(w_raw)
        note = f"Excel : « {w_raw} »" if isinstance(w_raw, str) and to_float(w_raw) is not None and not w_raw.replace(".", "").isdigit() else None

        def score(col):
            v = to_float(cell(col))
            return int(v) if v is not None and 1 <= v <= 5 else None
        data = {
            "day": day.isoformat(), "day_estimated": True, "weight": weight,
            "session_done": cell("D") if isinstance(cell("D"), bool) else None,
            "free_meal": cell("E") if isinstance(cell("E"), bool) else None,
            "sleep": score("F"), "stress": score("G"), "motivation": score("H"),
            "energy": score("K"), "hunger": score("L"),
            "cardio_min": int(to_float(cell("I"))) if to_float(cell("I")) is not None else None,
            "steps": int(to_float(cell("J"))) if to_float(cell("J")) is not None else None,
            "note": note, "source": "excel",
        }
        filled = [k for k in ("weight", "sleep", "stress", "motivation", "energy", "hunger", "cardio_min", "steps") if data[k] is not None]
        if data["session_done"]:
            trained_days.setdefault(monday, []).append(i + 1)
        if filled or data["session_done"]:
            daily.append(data)

# ---------------------------------------------------------------- séances et séries
COL = lambda k, off: 7 + 4 * (k - 1) + off  # noqa: E731  (0 RPE, 1 charge, 2 reps, 3 commentaire)
done = {}  # semaine -> [session_key]
sets_out = {}
for key, starts in ROWS.items():
    items = SESS[key]["items"]
    for pos, (r0, it) in enumerate(zip(starts, items)):
        n = int(ws.cell(r0, 4).value)
        for k in range(1, 13):
            for i in range(n):
                r = r0 + i
                rpe_v, load_v, reps_v, com_v = (ws.cell(r, COL(k, o)).value for o in range(4))
                comments = [com_v] if isinstance(com_v, str) and com_v.strip() else []
                load = None
                if isinstance(load_v, dt.datetime):  # « 2.5 » saisi en locale FR -> 2 mai
                    load = float(f"{load_v.day}.{load_v.month}")
                    report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: charge {load_v:%d/%m} lue {load}")
                elif isinstance(load_v, str):
                    comments.append(load_v)
                else:
                    load = to_float(load_v)
                reps = None
                if isinstance(reps_v, str):
                    if reps_v not in comments:
                        comments.append(reps_v)
                elif isinstance(reps_v, (int, float)):
                    if float(reps_v).is_integer() and 0 <= reps_v <= 60:
                        reps = int(reps_v)
                    else:
                        report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: reps {reps_v} ignorées")
                elif reps_v is not None:
                    report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: reps {reps_v!r} ignorées")
                # Erreurs de saisie de l'Excel : charge et reps inversées (mollets S11 : 8 kg x 110),
                # reps notées dans la colonne charge pour un exercice au poids du corps (sissy squat)
                if reps is None and isinstance(reps_v, (int, float)) and reps_v > 60 and load is not None and load <= 30:
                    load, reps = float(reps_v), int(load)
                    report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: inversées -> {load} kg x {reps}")
                elif reps is None and load is not None and it["exercise_id"] == "lib:sissy-squat":
                    load, reps = None, int(load)
                    report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: poids du corps -> {reps} reps")
                rpe = to_float(rpe_v) if isinstance(rpe_v, (int, float)) and 1 <= rpe_v <= 10 else None
                if load is None and reps is None and not comments:
                    continue
                if (load is None) != (reps is None):
                    report.append(f"{key} S{k} {it['exercise_id']} série {i+1}: incomplète (charge={load}, reps={reps})")
                done.setdefault(k, set()).add(key)
                sets_out.setdefault((k, key), []).append({
                    "id": f"xl1-w{k}-{key}-{pos}-{i}", "exercise_id": it["exercise_id"], "position": pos, "set_index": i,
                    "load_kg": load, "reps": reps, "rpe": rpe, "comment": " · ".join(comments) or None, "source": "excel",
                })

order = list(ROWS)
workouts = []
for k in sorted(done):
    keys = sorted(done[k], key=order.index)
    monday = week_monday(k)
    days = sorted(trained_days.get(monday, []))
    spare = [d for d in (1, 2, 4, 5, 6, 3, 7) if d not in days]
    while len(days) < len(keys):
        days.append(spare.pop(0))
    days = sorted(days[: len(keys)]) if trained_days.get(monday) else sorted((1, 2, 4, 5, 6, 3, 7)[: len(keys)])
    for key, wd in zip(keys, days):
        day = monday + dt.timedelta(days=wd - 1)
        noon = int(dt.datetime(day.year, day.month, day.day, 12).timestamp() * 1000)
        s = SESS[key]
        workouts.append({
            "id": f"xl1-w{k}-{key}", "day": day.isoformat(), "day_estimated": True, "program_id": "xl1-phase1",
            "session_key": s["id"], "title": s["name"], "plan": s["items"], "notes": None, "week": k,
            "started_at": None, "finished_at": noon, "source": "excel",
        })

changes = [{"type": "workout", "id": w["id"], "updated_at": NOW, "data": {k: v for k, v in w.items() if k != "id"}} for w in workouts]
for (k, key), lst in sets_out.items():
    for s in lst:
        changes.append({"type": "set", "id": s["id"], "updated_at": NOW,
                        "data": {"workout_id": f"xl1-w{k}-{key}", **{a: b for a, b in s.items() if a != "id"}}})
changes += [{"type": "daily", "id": d["day"], "updated_at": NOW, "data": d} for d in daily]
json.dump(changes, open(OUT, "w"), ensure_ascii=False, default=str)

print(f"{len(workouts)} séances, {sum(map(len, sets_out.values()))} séries, {len(daily)} jours de suivi")
for w in workouts:
    print(f"  S{w['week']:>2} {w['day']} {w['title']:<18} {len(sets_out[(w['week'], w['session_key'][4:])])} séries")
print("Points à signaler :")
print("\n".join("  " + r for r in report))
