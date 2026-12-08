/**
 * Modèles de programmes prêts à l'emploi. Les exercices pointent vers la
 * bibliothèque pré-remplie (lib:<slug>, voir api/app/services/training_library.py).
 * Format d'une ligne : [slug, séries, reps min, reps max, repos (s)]
 */
import { DEFAULT_ITEM } from "./logic.js";

const S = (name, weekday, rows) => ({ name, weekday, rows });

export const TEMPLATES = [
  {
    key: "upper-lower",
    name: "Upper / Lower",
    blurb: "4 jours : haut, bas, repos, haut, bas",
    weeks: 8,
    sessions: [
      S("Upper A", 1, [
        ["developpe-incline-smith", 3, 6, 10, 150], ["tirage-vertical", 3, 8, 12, 120],
        ["chest-press", 3, 8, 12, 120], ["tirage-horizontal-serre", 3, 8, 12, 120],
        ["elevation-laterale-poulie", 3, 12, 15, 60], ["extension-triceps-poulie", 3, 10, 12, 60],
        ["curl-incline", 3, 10, 12, 60],
      ]),
      S("Lower A", 2, [
        ["presse-cuisses", 3, 8, 12, 150], ["leg-curl-allonge", 3, 10, 12, 90],
        ["leg-extension", 3, 12, 15, 90], ["rdl-smith", 3, 8, 12, 120], ["mollets-presse", 3, 10, 15, 60],
      ]),
      S("Upper B", 4, [
        ["pec-deck", 3, 10, 12, 90], ["tirage-diagonal", 3, 10, 12, 90],
        ["developpe-militaire-halteres", 3, 8, 12, 120], ["tirage-horizontal-coudes-ouverts", 3, 10, 12, 90],
        ["curl-machine", 3, 10, 12, 60], ["extension-triceps-corde", 3, 10, 12, 60],
      ]),
      S("Lower B", 5, [
        ["hack-squat", 3, 8, 12, 150], ["leg-curl-assis", 3, 10, 12, 90],
        ["split-squat", 3, 10, 12, 90], ["hip-thrust", 3, 8, 12, 120], ["mollets-assis", 3, 12, 15, 60],
      ]),
    ],
  },
  {
    key: "ppl",
    name: "Push / Pull / Legs",
    blurb: "3 à 6 jours : poussée, tirage, jambes",
    weeks: 8,
    sessions: [
      S("Push", 1, [
        ["developpe-couche-barre", 3, 6, 10, 180], ["developpe-incline-halteres", 3, 8, 12, 120],
        ["shoulder-press-machine", 3, 8, 12, 120], ["elevation-laterale-halteres", 4, 12, 15, 60],
        ["extension-triceps-corde", 3, 10, 12, 60], ["extension-triceps-overhead", 2, 10, 15, 60],
      ]),
      S("Pull", 3, [
        ["tractions", 3, 6, 10, 150], ["rowing-barre", 3, 8, 12, 120],
        ["tirage-vertical-serre", 3, 10, 12, 90], ["face-pull", 3, 12, 15, 60],
        ["curl-barre-ez", 3, 8, 12, 60], ["curl-marteau", 2, 10, 12, 60],
      ]),
      S("Legs", 5, [
        ["squat-barre", 3, 6, 10, 180], ["souleve-de-terre-roumain", 3, 8, 10, 150],
        ["presse-cuisses", 3, 10, 12, 120], ["leg-curl-assis", 3, 10, 12, 90],
        ["leg-extension", 3, 12, 15, 90], ["mollets-debout", 4, 10, 15, 60],
      ]),
    ],
  },
  {
    key: "full-body",
    name: "Full body",
    blurb: "3 jours : tout le corps à chaque séance",
    weeks: 8,
    sessions: [
      S("Full body A", 1, [
        ["squat-smith", 3, 6, 10, 150], ["developpe-couche-halteres", 3, 8, 12, 120],
        ["tirage-vertical", 3, 8, 12, 120], ["leg-curl-assis", 3, 10, 12, 90],
        ["elevation-laterale-poulie", 3, 12, 15, 60], ["crunch-poulie", 3, 10, 15, 60],
      ]),
      S("Full body B", 3, [
        ["presse-cuisses", 3, 8, 12, 150], ["developpe-militaire-halteres", 3, 8, 12, 120],
        ["rowing-machine", 3, 8, 12, 120], ["rdl-halteres", 3, 8, 12, 120],
        ["curl-halteres", 3, 10, 12, 60], ["extension-triceps-poulie", 3, 10, 12, 60],
      ]),
      S("Full body C", 5, [
        ["hack-squat", 3, 8, 12, 150], ["chest-press-incline", 3, 8, 12, 120],
        ["tirage-horizontal", 3, 8, 12, 120], ["hip-thrust-machine", 3, 8, 12, 120],
        ["face-pull", 3, 12, 15, 60], ["tapis-marche-inclinee", null, null, null, null],
      ]),
    ],
  },
];

/** Construit les séances d'un programme à partir d'un modèle (identifiants neufs). */
export function sessionsFromTemplate(template, newId) {
  return template.sessions.map((s) => ({
    id: newId(),
    name: s.name,
    weekday: s.weekday,
    items: s.rows.map(([slug, sets, reps_min, reps_max, rest_s]) => sets == null
      ? { id: newId(), exercise_id: `lib:${slug}`, superset: null, note: null, sets: null, reps_min: null, reps_max: null, rest_s: null, duration_min: 20, intensity: "Z2", mode: "continu" }
      : { ...DEFAULT_ITEM, id: newId(), exercise_id: `lib:${slug}`, superset: null, sets, reps_min, reps_max, rest_s }),
  }));
}
