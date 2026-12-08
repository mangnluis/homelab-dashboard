/**
 * Calculs purs de l'entraînement (sans React, sans IndexedDB) : testés avec
 * `node --test` (voir logic.test.js).
 */

// ------------------------------------------------------------------ dates (jours locaux, ISO « AAAA-MM-JJ »)
export function isoDay(d = new Date()) {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10);
}

const parseDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function addDays(iso, n) {
  const d = parseDay(iso);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

/** Lundi de la semaine du jour donné. */
export function mondayOf(iso) {
  const d = parseDay(iso);
  const wd = (d.getDay() + 6) % 7; // lundi = 0
  return addDays(iso, -wd);
}

/** 1 = lundi … 7 = dimanche */
export const weekdayOf = (iso) => ((parseDay(iso).getDay() + 6) % 7) + 1;

export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86_400_000);

export const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export function fmtShortDay(iso) {
  return parseDay(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}

export function fmtDayMonth(iso) {
  return parseDay(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// ------------------------------------------------------------------ texte
/** Minuscules sans accents, pour la recherche. */
export const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function searchExercises(exercises, query, { muscle, equipment, kind } = {}) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  return exercises.filter((e) => {
    if (kind && e.kind !== kind) return false;
    if (muscle && !(e.muscles || []).includes(muscle)) return false;
    if (equipment && e.equipment !== equipment) return false;
    const hay = norm(`${e.name} ${(e.muscles || []).join(" ")} ${e.equipment || ""}`);
    return words.every((w) => hay.includes(w));
  });
}

// ------------------------------------------------------------------ nombres
/** « 72,4 », « 72.4 kg » -> 72.4 ; vide -> null ; illisible -> NaN */
export function parseNum(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  const t = String(value).replace(",", ".").replace(/[^\d.-]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

const num = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
export const fmtKg = (v) => (v === null || v === undefined ? "—" : num.format(v));

export function fmtRange(min, max) {
  if (!min && !max) return "";
  if (!max || min === max) return `${min || max}`;
  return `${min}–${max}`;
}

export function fmtRest(s) {
  if (!s) return "";
  const m = Math.floor(s / 60), sec = s % 60;
  return sec ? `${m}:${String(sec).padStart(2, "0")}` : `${m} min`;
}

// ------------------------------------------------------------------ séries et progression
/** 1RM estimé (Epley). Sans charge (poids du corps) : null. */
export function e1rm(set) {
  if (!set || !set.load_kg || !set.reps) return null;
  return set.load_kg * (1 + set.reps / 30);
}

/**
 * Compare une série à la même série de la séance précédente :
 * « up », « same », « down » ou null (rien à comparer).
 * Charge d'abord ; à charge égale, les reps ; charge et reps qui bougent en sens
 * inverse : 1RM estimé (tolérance 1 %).
 */
export function compareSets(cur, prev) {
  if (!cur || !prev) return null;
  if (cur.reps == null || prev.reps == null) return null;
  const cl = cur.load_kg || 0, pl = prev.load_kg || 0;
  if (cl === pl) return cur.reps > prev.reps ? "up" : cur.reps < prev.reps ? "down" : "same";
  if (cl > pl && cur.reps >= prev.reps) return "up";
  if (cl < pl && cur.reps <= prev.reps) return "down";
  const a = e1rm(cur), b = e1rm(prev);
  if (a == null || b == null) return cl > pl ? "up" : "down";
  if (Math.abs(a - b) / b < 0.01) return "same";
  return a > b ? "up" : "down";
}

export function cardioCompare(cur, prev) {
  if (!cur || !prev) return null;
  const a = cur.distance_km || cur.duration_min || 0, b = prev.distance_km || prev.duration_min || 0;
  if (!a || !b) return null;
  return a > b ? "up" : a < b ? "down" : "same";
}

const byOrder = (a, b) => (a.position - b.position) || (a.set_index - b.set_index);

/** Ordre chronologique d'une séance : jour, puis heure de début. */
export const workoutOrder = (a, b) =>
  a.day < b.day ? -1 : a.day > b.day ? 1 : (a.started_at || 0) - (b.started_at || 0);

/**
 * Séries de la dernière séance AVANT `workout` où l'exercice a été fait.
 * Renvoie { workout, sets } ou null.
 */
export function previousPerformance(exerciseId, workout, workouts, sets) {
  const byWorkout = new Map();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.workout_id === workout?.id) continue;
    if (!byWorkout.has(s.workout_id)) byWorkout.set(s.workout_id, []);
    byWorkout.get(s.workout_id).push(s);
  }
  const candidates = workouts
    .filter((w) => byWorkout.has(w.id) && (!workout || workoutOrder(w, workout) < 0))
    .sort(workoutOrder);
  const last = candidates[candidates.length - 1];
  return last ? { workout: last, sets: byWorkout.get(last.id).sort(byOrder) } : null;
}

/** Volume (charge × reps) d'une liste de séries. */
export const volume = (list) => list.reduce((acc, s) => acc + (s.load_kg || 0) * (s.reps || 0), 0);

/**
 * Historique hebdo d'un exercice : une ligne par semaine (lundi) avec la charge
 * max, le volume, le meilleur 1RM estimé et le nombre de séries.
 */
export function weeklyHistory(exerciseId, workouts, sets) {
  const dayOf = new Map(workouts.map((w) => [w.id, w.day]));
  const weeks = new Map();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId) continue;
    // Série sans mesure (« Broken », machine prise…) : pas une semaine à 0 kg
    if (s.load_kg == null && s.reps == null && s.duration_min == null && s.distance_km == null) continue;
    const day = dayOf.get(s.workout_id);
    if (!day) continue;
    const wk = mondayOf(day);
    const row = weeks.get(wk) || { week: wk, maxLoad: 0, volume: 0, best1rm: 0, sets: 0, reps: 0, duration: 0, distance: 0 };
    row.maxLoad = Math.max(row.maxLoad, s.load_kg || 0);
    row.volume += (s.load_kg || 0) * (s.reps || 0);
    row.best1rm = Math.max(row.best1rm, e1rm(s) || 0);
    row.sets += 1;
    row.reps += s.reps || 0;
    row.duration += s.duration_min || 0;
    row.distance += s.distance_km || 0;
    weeks.set(wk, row);
  }
  return [...weeks.values()].sort((a, b) => (a.week < b.week ? -1 : 1));
}

/** Exercices déjà pratiqués, du plus récent au plus ancien. */
export function recentExerciseIds(workouts, sets, limit = 12) {
  const dayOf = new Map(workouts.map((w) => [w.id, w.day]));
  const last = new Map();
  for (const s of sets) {
    const d = dayOf.get(s.workout_id) || "";
    if (!last.has(s.exercise_id) || last.get(s.exercise_id) < d) last.set(s.exercise_id, d);
  }
  return [...last.entries()].sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(0, limit).map(([id]) => id);
}

// ------------------------------------------------------------------ programme
export const activeProgram = (programs) => programs.find((p) => p.status === "active") || null;

/** Semaine du programme (1, 2…) pour un jour donné, si le programme a une date de début. */
export function programWeek(program, day) {
  if (!program?.start_date) return null;
  const d = daysBetween(mondayOf(program.start_date), day);
  return d < 0 ? null : Math.floor(d / 7) + 1;
}

/**
 * Séance suggérée aujourd'hui : celle prévue ce jour de la semaine ; sinon celle
 * qui suit la dernière faite (rotation) ; sinon la première.
 */
export function suggestedSession(program, workouts, today = isoDay()) {
  const sessions = program?.sessions || [];
  if (!sessions.length) return null;
  const wd = weekdayOf(today);
  const planned = sessions.find((s) => s.weekday === wd);
  if (planned) return planned;
  const done = workouts.filter((w) => w.program_id === program.id).sort(workoutOrder);
  const last = done[done.length - 1];
  const idx = last ? sessions.findIndex((s) => s.id === last.session_key) : -1;
  return sessions[(idx + 1) % sessions.length];
}

/** Séries par muscle principal et par semaine (aperçu du programme). */
export function setsPerMuscle(program, exercisesById) {
  const out = new Map();
  for (const session of program.sessions || []) {
    for (const item of session.items || []) {
      const ex = exercisesById.get(item.exercise_id);
      if (!ex || ex.kind === "cardio") continue;
      const muscle = (ex.muscles || [])[0] || "Autre";
      out.set(muscle, (out.get(muscle) || 0) + (item.sets || 0));
    }
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]);
}

/** Copie profonde avec de nouveaux identifiants (dupliquer un programme ou une séance). */
export function cloneSession(session, newId) {
  const supersetMap = new Map();
  return {
    ...session,
    id: newId(),
    items: (session.items || []).map((it) => {
      let superset = it.superset;
      if (superset) {
        if (!supersetMap.has(superset)) supersetMap.set(superset, newId().slice(0, 8));
        superset = supersetMap.get(superset);
      }
      return { ...it, id: newId(), superset };
    }),
  };
}

export const DEFAULT_ITEM = { sets: 3, reps_min: 8, reps_max: 12, rpe: null, rest_s: 120, note: null };
export const DEFAULT_CARDIO = { sets: null, reps_min: null, reps_max: null, rest_s: null, duration_min: 20, intensity: "Z2", mode: "continu" };

/** Groupes de superset consécutifs : [[item], [item, item], …] */
export function groupSupersets(items) {
  const groups = [];
  for (const it of items) {
    const prev = groups[groups.length - 1];
    if (it.superset && prev && prev[0].superset === it.superset) prev.push(it);
    else groups.push([it]);
  }
  return groups;
}

// ------------------------------------------------------------------ suivi quotidien
export const DAILY_SCORES = [
  { key: "sleep", label: "Sommeil", low: "mauvais", high: "excellent" },
  { key: "stress", label: "Stress", low: "calme", high: "très stressé", inverted: true },
  { key: "motivation", label: "Motivation", low: "basse", high: "haute" },
  { key: "energy", label: "Énergie", low: "à plat", high: "en forme" },
  { key: "hunger", label: "Faim", low: "aucune", high: "affamé" },
];

export function average(values) {
  const v = values.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Les 7 jours (lundi → dimanche) d'une semaine, avec leur saisie éventuelle. */
export function weekRows(monday, dailyById) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    return { day, entry: dailyById.get(day) || null };
  });
}
