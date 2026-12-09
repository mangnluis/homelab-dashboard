/**
 * Progression : courbes par exercice (charge max, volume, 1RM estimé) semaine
 * après semaine, et historique façon Excel (défilement horizontal).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Table2, TrendingUp, Trophy } from "lucide-react";
import { BarChart, LineChart } from "../components/charts.jsx";
import { useLandscapePhone } from "../hooks";
import ExercisePicker from "./ExercisePicker.jsx";
import { WorkoutDateSheet } from "./Session.jsx";
import { Chips, Empty } from "./ui.jsx";
import { all, get, useTraining } from "./store.js";
import { e1rm, fmtDayMonth, fmtKg, recentExerciseIds, weeklyHistory, workoutOrder } from "./logic.js";

const round1 = (v) => Math.round(v * 10) / 10;

function ExerciseChart({ exercise, workouts, sets }) {
  const cardio = exercise.kind === "cardio";
  const flat = useLandscapePhone(); // paysage : graphiques plus larges, moins hauts
  const [metric, setMetric] = useState(cardio ? "duration" : "maxLoad");
  useEffect(() => { setMetric(cardio ? "duration" : "maxLoad"); }, [exercise.id, cardio]);
  const history = useMemo(() => weeklyHistory(exercise.id, workouts, sets), [exercise.id, workouts, sets]);

  if (!history.length) return <p className="muted">Pas encore de série enregistrée pour cet exercice.</p>;

  const dayOf = new Map(workouts.map((w) => [w.id, w.day]));
  const mine = sets.filter((s) => s.exercise_id === exercise.id);
  const best = mine.reduce((b, s) => (!b || (s.load_kg || 0) > (b.load_kg || 0) || ((s.load_kg || 0) === (b.load_kg || 0) && (s.reps || 0) > (b.reps || 0)) ? s : b), null);
  const best1 = Math.max(0, ...mine.map((s) => e1rm(s) || 0));
  const last = history[history.length - 1];
  const ref = history.length > 4 ? history[history.length - 5] : history[0];

  const options = cardio
    ? [["duration", "Durée"], ["distance", "Distance"]]
    : [["maxLoad", "Charge max"], ["volume", "Volume"], ["best1rm", "1RM estimé"]];
  const unit = { maxLoad: "kg", volume: "kg", best1rm: "kg", duration: "min", distance: "km" }[metric];
  const points = history.map((h) => ({ x: h.week, y: round1(h[metric]) }));

  return (
    <>
      {!cardio && (
        <div className="tiles">
          <div className="tile"><span>Record</span><strong>{best ? `${fmtKg(best.load_kg || 0)} kg × ${best.reps}` : "–"}</strong>
            <span className="small">{best ? fmtDayMonth(dayOf.get(best.workout_id)) : ""}</span></div>
          <div className="tile"><span>1RM estimé</span><strong>{best1 ? `${fmtKg(Math.round(best1))} kg` : "–"}</strong>
            <span className="small">formule d'Epley</span></div>
          <div className="tile"><span>Charge max, dernière semaine</span><strong>{fmtKg(last.maxLoad)} kg</strong>
            <span className="small">{fmtDayMonth(last.week)}</span></div>
          <div className="tile"><span>Sur 4 semaines</span>
            <strong className={last.maxLoad > ref.maxLoad ? "ink-good" : last.maxLoad < ref.maxLoad ? "ink-warning" : ""}>
              {last.maxLoad >= ref.maxLoad ? "+" : ""}{fmtKg(round1(last.maxLoad - ref.maxLoad))} kg</strong>
            <span className="small">charge max</span></div>
        </div>
      )}
      <Chips all={null} options={options} value={metric} onChange={(v) => v && setMetric(v)} />
      {metric === "volume" || metric === "duration" || metric === "distance" ? (
        <BarChart
          data={history.map((h, i) => ({ key: h.week, label: `Semaine du ${fmtDayMonth(h.week)}`, value: round1(h[metric]), highlight: i === history.length - 1 }))}
          height={flat ? 96 : 140} format={(v) => `${fmtKg(v)} ${unit}`} label={`${exercise.name} : ${metric}`}
        />
      ) : points.length > 1 ? (
        <LineChart points={points} height={flat ? 140 : 200} zeroBased={false} format={(v) => `${fmtKg(round1(v))} ${unit}`}
          formatTick={(v) => fmtKg(Math.round(v))} formatX={fmtDayMonth} ariaLabel={`${exercise.name} : ${metric}`} />
      ) : <p className="muted">Une seule semaine pour l'instant : la courbe viendra.</p>}
    </>
  );
}

function HistoryTable({ workouts, sets }) {
  const titles = useMemo(() => [...new Set(workouts.map((w) => w.title || "Séance libre"))], [workouts]);
  const [title, setTitle] = useState(null);
  const [editing, setEditing] = useState(null);
  const scroller = useRef(null);
  const shown = useMemo(
    () => workouts.filter((w) => !title || (w.title || "Séance libre") === title).sort(workoutOrder),
    [workouts, title],
  );
  const setsByWorkout = useMemo(() => {
    const m = new Map();
    for (const s of sets) {
      if (!m.has(s.workout_id)) m.set(s.workout_id, []);
      m.get(s.workout_id).push(s);
    }
    return m;
  }, [sets]);

  // Lignes : les exercices, dans l'ordre où ils apparaissent dans les séances
  const exerciseIds = [];
  for (const w of shown) {
    const list = (setsByWorkout.get(w.id) || []).sort((a, b) => a.position - b.position || a.set_index - b.set_index);
    for (const s of list) if (!exerciseIds.includes(s.exercise_id)) exerciseIds.push(s.exercise_id);
  }

  // Ouvre sur les séances les plus récentes (à droite)
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [title, shown.length]);

  if (!workouts.length) return null;
  return (
    <section className="card">
      <div className="card-head"><h2><Table2 size={18} aria-hidden="true" />Historique</h2></div>
      {titles.length > 1 && <Chips options={titles} value={title} onChange={setTitle} all="Toutes" />}
      <div className="xl-scroll" ref={scroller} tabIndex={0} aria-label="Historique, défilement horizontal">
        <table className="xl">
          <thead>
            <tr>
              <th scope="col" className="xl-sticky">Exercice</th>
              {shown.map((w) => (
                <th key={w.id} scope="col">
                  <button type="button" className={`xl-date ${w.day_estimated ? "estimated" : ""}`} onClick={() => setEditing(w)}
                    title={w.day_estimated ? "Date estimée : toucher pour corriger" : "Modifier la date"}>
                    {w.day_estimated ? "~" : ""}{fmtDayMonth(w.day)}
                    <span>{w.week ? `S${w.week}` : ""}{!title && w.title ? ` ${w.title}` : ""}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {exerciseIds.map((exId) => (
              <tr key={exId}>
                <th scope="row" className="xl-sticky">{get("exercise", exId)?.name || "?"}</th>
                {shown.map((w) => {
                  const list = (setsByWorkout.get(w.id) || []).filter((s) => s.exercise_id === exId).sort((a, b) => a.set_index - b.set_index);
                  return (
                    <td key={w.id}>
                      {list.map((s) => (
                        <div key={s.id} className="xl-set" title={s.comment || undefined}>
                          {s.duration_min != null || s.distance_km != null
                            ? `${s.duration_min != null ? `${fmtKg(s.duration_min)}′` : ""}${s.distance_km != null ? ` ${fmtKg(s.distance_km)} km` : ""}`
                            : <>{s.load_kg != null ? fmtKg(s.load_kg) : "PDC"}<span className="muted">×</span>{s.reps ?? "?"}{s.rpe ? <span className="muted"> @{fmtKg(s.rpe)}</span> : null}</>}
                          {s.comment && <span className="xl-c" aria-label={s.comment}>•</span>}
                        </div>
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">« ~ » : date estimée (toucher la date pour la corriger). • : série commentée.</p>
      {editing && <WorkoutDateSheet workout={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

export default function ProgressTab() {
  const t = useTraining();
  const { workouts, sets, recent } = useMemo(() => {
    const workouts = all("workout"), sets = all("set");
    return { workouts, sets, recent: recentExerciseIds(workouts, sets, 30) };
  }, [t.version]);
  const [exId, setExId] = useState(null);
  const [picking, setPicking] = useState(false);
  const current = get("exercise", exId || recent[0]);

  if (!t.ready) return <div className="sk sk-block" />;
  if (!sets.length) {
    return <section className="card"><Empty icon={TrendingUp} title="Pas encore de séance">Les courbes apparaissent après ta première séance (ou l'import de l'Excel).</Empty></section>;
  }

  return (
    <div className="stack gap-l">
      <section className="card">
        <div className="card-head">
          <h2><Trophy size={18} aria-hidden="true" />{current?.name || "Exercice"}</h2>
          <button type="button" className="ghost" onClick={() => setPicking(true)}><Search size={16} />Autre</button>
        </div>
        <div className="chips">
          {recent.slice(0, 12).map((id) => (
            <button key={id} type="button" className={`chip ${current?.id === id ? "on" : ""}`} onClick={() => setExId(id)}>
              {get("exercise", id)?.name || "?"}
            </button>
          ))}
        </div>
        {current && <ExerciseChart exercise={current} workouts={workouts} sets={sets} />}
      </section>
      <HistoryTable workouts={workouts} sets={sets} />
      {picking && <ExercisePicker title="Voir la progression de…" onPick={(ex) => setExId(ex.id)} onClose={() => setPicking(false)} />}
    </div>
  );
}
