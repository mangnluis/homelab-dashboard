// node --test src/training/  (aucune dépendance)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, compareSets, groupSupersets, mondayOf, parseNum, previousPerformance, programWeek,
  searchExercises, suggestedSession, weekdayOf, weeklyHistory,
} from "./logic.js";

test("dates locales", () => {
  assert.equal(mondayOf("2026-12-08"), "2026-12-07");
  assert.equal(mondayOf("2026-12-13"), "2026-12-07"); // dimanche
  assert.equal(weekdayOf("2026-08-24"), 1);
  assert.equal(addDays("2026-08-24", 10), "2026-09-03");
});

test("parseNum accepte la virgule et le texte", () => {
  assert.equal(parseNum("72,4"), 72.4);
  assert.equal(parseNum("75,9 ???"), 75.9);
  assert.equal(parseNum(""), null);
  assert.equal(parseNum(40), 40);
});

test("progression d'une série", () => {
  const s = (load_kg, reps) => ({ load_kg, reps });
  assert.equal(compareSets(s(40, 10), s(40, 8)), "up");
  assert.equal(compareSets(s(40, 8), s(40, 8)), "same");
  assert.equal(compareSets(s(45, 8), s(40, 8)), "up");
  assert.equal(compareSets(s(35, 8), s(40, 8)), "down");
  assert.equal(compareSets(s(50, 5), s(40, 12)), "up"); // plus lourd, moins de reps : 1RM estimé 58,3 contre 56
  assert.equal(compareSets(s(45, 6), s(40, 12)), "down"); // 54 contre 56
  assert.equal(compareSets(s(0, 12), s(0, 10)), "up"); // poids du corps
  assert.equal(compareSets(s(40, null), s(40, 8)), null);
});

test("séance précédente d'un exercice", () => {
  const workouts = [
    { id: "w1", day: "2026-12-01" }, { id: "w2", day: "2026-12-04" }, { id: "w3", day: "2026-12-08" },
  ];
  const sets = [
    { id: "a", workout_id: "w1", exercise_id: "x", position: 0, set_index: 0, load_kg: 40, reps: 10 },
    { id: "b", workout_id: "w2", exercise_id: "y", position: 0, set_index: 0, load_kg: 10, reps: 10 },
    { id: "c", workout_id: "w3", exercise_id: "x", position: 0, set_index: 0, load_kg: 45, reps: 8 },
  ];
  const prev = previousPerformance("x", workouts[2], workouts, sets);
  assert.equal(prev.workout.id, "w1");
  assert.deepEqual(prev.sets.map((s) => s.id), ["a"]);
  assert.equal(previousPerformance("x", workouts[0], workouts, sets), null);
});

test("historique hebdo", () => {
  const workouts = [{ id: "w1", day: "2026-12-01" }, { id: "w2", day: "2026-12-03" }, { id: "w3", day: "2026-12-08" }];
  const sets = [
    { workout_id: "w1", exercise_id: "x", load_kg: 40, reps: 10 },
    { workout_id: "w2", exercise_id: "x", load_kg: 50, reps: 5 },
    { workout_id: "w3", exercise_id: "x", load_kg: 45, reps: 8 },
  ];
  const h = weeklyHistory("x", workouts, sets);
  assert.equal(h.length, 2);
  assert.equal(h[0].week, "2026-11-30");
  assert.equal(h[0].maxLoad, 50);
  assert.equal(h[0].volume, 650);
  // une semaine où les séries n'ont qu'un commentaire ne compte pas
  const h2 = weeklyHistory("x", [...workouts, { id: "wz", day: "2027-01-04" }],
    [...sets, { workout_id: "wz", exercise_id: "x", load_kg: null, reps: null, comment: "Broken" }]);
  assert.equal(h2.length, 2);
});

test("recherche sans accents, avec filtres", () => {
  const ex = [
    { name: "Élévations latérales poulie", muscles: ["Épaules"], equipment: "Poulie", kind: "muscu" },
    { name: "Rameur", muscles: ["Cardio"], equipment: "Rameur", kind: "cardio" },
  ];
  assert.equal(searchExercises(ex, "elevation").length, 1);
  assert.equal(searchExercises(ex, "", { kind: "cardio" })[0].name, "Rameur");
  assert.equal(searchExercises(ex, "poulie epaules").length, 1);
});

test("séance suggérée et semaine du programme", () => {
  const program = {
    id: "p", start_date: "2026-08-24",
    sessions: [{ id: "u", name: "Upper", weekday: 1 }, { id: "l", name: "Lower", weekday: 4 }],
  };
  assert.equal(suggestedSession(program, [], "2026-12-07").id, "u"); // lundi
  assert.equal(suggestedSession(program, [{ program_id: "p", session_key: "u", day: "2026-12-07" }], "2026-12-08").id, "l");
  assert.equal(programWeek(program, "2026-08-24"), 1);
  assert.equal(programWeek(program, "2026-09-01"), 2);
});

test("supersets consécutifs", () => {
  const g = groupSupersets([{ id: 1 }, { id: 2, superset: "a" }, { id: 3, superset: "a" }, { id: 4 }]);
  assert.deepEqual(g.map((x) => x.map((i) => i.id)), [[1], [2, 3], [4]]);
});
