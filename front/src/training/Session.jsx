/**
 * Mode salle : un exercice à la fois, pensé pour une main. Valeurs de la séance
 * précédente en gris, progression par série, minuteur de repos, notes.
 * Tout est écrit localement d'abord (marche sans réseau).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, Dumbbell, Flag, History, Link2, MoreHorizontal, NotebookPen,
  Pause, Play, Plus, Repeat, Timer, Trash2,
} from "lucide-react";
import ExercisePicker from "./ExercisePicker.jsx";
import { Empty, Scale, Sheet, Stepper, Trend, useFocusMode } from "./ui.jsx";
import { all, get, newId, patch, remove, save, useTraining } from "./store.js";
import {
  activeProgram, cardioCompare, compareSets, fmtDayMonth, fmtKg, fmtRange, fmtRest, fmtShortDay, isoDay,
  previousPerformance, programWeek, suggestedSession, volume, workoutOrder,
} from "./logic.js";

const RPE = [6, 7, 8, 9, 10];
const fmtSet = (s) => s.duration_min != null || s.distance_km != null
  ? [s.duration_min != null && `${fmtKg(s.duration_min)} min`, s.distance_km != null && `${fmtKg(s.distance_km)} km`].filter(Boolean).join(" · ")
  : `${s.load_kg != null ? `${fmtKg(s.load_kg)} kg` : "PDC"} × ${s.reps ?? "?"}${s.rpe ? ` @${fmtKg(s.rpe)}` : ""}`;

/** Exercices d'une séance : la prescription, plus ce qui a été fait hors prescription (imports). */
function itemsOf(workout, sets) {
  const items = (workout.plan || []).map((it, i) => ({ ...it, position: i }));
  for (const s of sets) {
    if (!items[s.position]) items[s.position] = { id: `pos-${s.position}`, exercise_id: s.exercise_id, position: s.position, sets: null };
  }
  return items.filter(Boolean);
}

// ------------------------------------------------------------------ minuteur de repos
let audioCtx = null;
function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch { /* pas de son, tant pis */ }
}
function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audioCtx) return;
  [0, 0.25, 0.5].forEach((t) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15;
    o.connect(g).connect(audioCtx.destination);
    o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.15);
  });
}

function RestTimer({ timer, setTimer }) {
  const [now, setNow] = useState(Date.now());
  const rang = useRef(false);
  useEffect(() => {
    if (!timer) return undefined;
    rang.current = false;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [timer]);
  const left = !timer ? null : timer.paused ? timer.left : Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !rang.current) { rang.current = true; beep(); }
  }, [left]);
  if (!timer) return null;
  const pct = Math.min(100, 100 - (left / timer.total) * 100);
  const add = (s) => setTimer((t) => (t.paused ? { ...t, left: Math.max(0, t.left + s) } : { ...t, endsAt: t.endsAt + s * 1000, total: Math.max(t.total + s, 1) }));
  const toggle = () => setTimer((t) => (t.paused ? { ...t, paused: false, endsAt: Date.now() + t.left * 1000 } : { ...t, paused: true, left }));
  return (
    <div className={`rest ${left === 0 ? "done" : ""}`} role="timer" aria-live="off">
      <div className="rest-bar" style={{ width: `${pct}%` }} />
      <Timer size={18} aria-hidden="true" />
      <strong className="rest-time">{left === 0 ? "Go !" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</strong>
      <button type="button" className="ghost" onClick={() => add(-15)}>−15</button>
      <button type="button" className="ghost" onClick={() => add(15)}>+15</button>
      <button type="button" className="ghost icon" onClick={toggle} aria-label={timer.paused ? "Reprendre" : "Pause"}>{timer.paused ? <Play size={18} /> : <Pause size={18} />}</button>
      <button type="button" className="ghost" onClick={() => setTimer(null)}>Passer</button>
    </div>
  );
}

// ------------------------------------------------------------------ écran garde allumé pendant la séance
function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return undefined;
    let lock = null;
    const ask = () => navigator.wakeLock.request("screen").then((l) => { lock = l; }).catch(() => {});
    const onVis = () => document.visibilityState === "visible" && ask();
    ask();
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); lock?.release().catch(() => {}); };
  }, [active]);
}

// ------------------------------------------------------------------ une série
function SetEditor({ item, exercise, setIndex, existing, prev, onSaved, workoutId }) {
  const cardio = exercise?.kind === "cardio";
  const [load, setLoad] = useState(existing?.load_kg ?? null);
  const [reps, setReps] = useState(existing?.reps ?? null);
  const [rpe, setRpe] = useState(existing?.rpe ?? null);
  const [duration, setDuration] = useState(existing?.duration_min ?? null);
  const [distance, setDistance] = useState(existing?.distance_km ?? null);
  const [comment, setComment] = useState(existing?.comment ?? "");

  // Valeur vide = on reprend la valeur grise (séance précédente), le cas le plus courant
  const finalLoad = load ?? prev?.load_kg ?? null;
  const finalReps = reps ?? prev?.reps ?? null;
  const finalDuration = duration ?? prev?.duration_min ?? item.duration_min ?? null;
  const finalDistance = distance ?? prev?.distance_km ?? null;
  const ready = cardio ? finalDuration != null || finalDistance != null : finalReps != null;

  const submit = async () => {
    unlockAudio();
    const id = existing?.id || newId();
    await save("set", id, {
      workout_id: workoutId, exercise_id: item.exercise_id, position: item.position, set_index: setIndex,
      load_kg: cardio ? null : finalLoad, reps: cardio ? null : finalReps, rpe,
      duration_min: cardio ? finalDuration : null, distance_km: cardio ? finalDistance : null,
      comment: comment.trim() || null, source: existing?.source || "app",
    });
    onSaved(!existing);
  };

  return (
    <div className="set-editor">
      {cardio ? (
        <div className="set-steppers">
          <Stepper label="Durée" unit="min" value={duration} ghost={prev?.duration_min ?? item.duration_min} step={1} onChange={setDuration} decimals={1} />
          <Stepper label="Distance" unit="km" value={distance} ghost={prev?.distance_km ?? item.distance_km} step={0.1} onChange={setDistance} />
        </div>
      ) : (
        <div className="set-steppers">
          <Stepper label="Charge" unit="kg" value={load} ghost={prev?.load_kg} step={2.5} max={1000} onChange={setLoad} />
          <Stepper label="Reps" value={reps} ghost={prev?.reps} step={1} max={100} decimals={0} onChange={setReps} />
        </div>
      )}
      <div className="set-rpe">
        <span className="muted small">RPE{prev?.rpe ? ` (avant : ${fmtKg(prev.rpe)})` : item.rpe ? ` (cible ${fmtKg(item.rpe)})` : ""}</span>
        <Scale label="RPE" value={rpe} onChange={setRpe} options={RPE} />
      </div>
      <input className="set-comment" value={comment} onChange={(e) => setComment(e.target.value)}
        placeholder={prev?.comment ? `Avant : ${prev.comment}` : "Commentaire (facultatif)"} aria-label="Commentaire" />
      <button type="button" className="validate" disabled={!ready} onClick={submit}>
        <Check size={22} />{existing ? "Mettre à jour" : "Valider"} {ready ? fmtSet({ load_kg: cardio ? undefined : finalLoad, reps: finalReps, rpe, duration_min: cardio ? finalDuration : undefined, distance_km: cardio ? finalDistance : undefined }) : ""}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ un exercice
function ExerciseScreen({ workout, item, items, sets, prevPerf, onRest, onNext, superset }) {
  const exercise = get("exercise", item.exercise_id);
  const cardio = exercise?.kind === "cardio";
  const mySets = sets.filter((s) => s.position === item.position).sort((a, b) => a.set_index - b.set_index);
  const planned = Math.max(item.sets || (cardio ? 1 : 3), mySets.length);
  const [extra, setExtra] = useState(0);
  const count = planned + extra;
  const firstTodo = mySets.length < count ? mySets.length : null;
  const [active, setActive] = useState(firstTodo);
  const [notesOpen, setNotesOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [replacing, setReplacing] = useState(false);

  const prevSets = prevPerf?.sets || [];
  const progress = mySets.map((s, i) => (cardio ? cardioCompare(s, prevSets[i]) : compareSets(s, prevSets[i])));

  const onSaved = (created) => {
    const next = mySets.length + (created ? 1 : 0);
    if (created) onRest(item.rest_s ?? (cardio ? 0 : 120));
    setActive(next < count ? next : null);
  };

  const replaceWith = (ex) => {
    const plan = (workout.plan || []).map((it, i) => (i === item.position ? { ...it, exercise_id: ex.id } : it));
    patch("workout", workout.id, { plan });
  };
  const removeExercise = () => {
    const plan = (workout.plan || []).filter((_, i) => i !== item.position);
    patch("workout", workout.id, { plan });
  };

  return (
    <section className="ex-screen" aria-label={exercise?.name}>
      {/* deux colonnes en paysage (saisie | semaine précédente) ; en portrait,
          .ex-side est masqué et la ligne « avant » reste au-dessus des séries */}
      <div className="ex-main">
        <header className="ex-head">
          <div className="stack">
            <span className="muted small">
              Exercice {items.indexOf(item) + 1}/{items.length}
              {superset && <> · <Link2 size={12} aria-hidden="true" /> superset avec {superset}</>}
            </span>
            <h2 className="ex-name">{exercise?.name || "Exercice inconnu"}</h2>
            <span className="ex-presc">
              {cardio
                ? [item.duration_min && `${item.duration_min} min`, item.distance_km && `${item.distance_km} km`, item.intensity, item.mode, item.intervals].filter(Boolean).join(" · ")
                : [item.sets && `${item.sets} × ${fmtRange(item.reps_min, item.reps_max)}`, item.rpe && `RPE ${fmtKg(item.rpe)}`, item.rest_s && `repos ${fmtRest(item.rest_s)}`].filter(Boolean).join(" · ")}
            </span>
          </div>
          <button type="button" className="ghost icon" aria-label="Options de l'exercice" onClick={() => setMenu(true)}><MoreHorizontal size={22} /></button>
        </header>

        {(exercise?.notes || item.note) && !notesOpen && (
          <button type="button" className="ex-notes" onClick={() => setNotesOpen(true)}>
            <NotebookPen size={16} aria-hidden="true" />
            <span>{[item.note, exercise?.notes].filter(Boolean).join(" · ")}</span>
          </button>
        )}
        {notesOpen && exercise && (
          <NotesEditor exercise={exercise} onClose={() => setNotesOpen(false)} />
        )}

        {prevPerf && (
          <p className="prev-line muted small">
            <History size={14} aria-hidden="true" /> {fmtShortDay(prevPerf.workout.day)}{prevPerf.workout.day_estimated ? " (date estimée)" : ""} :{" "}
            {prevSets.map(fmtSet).join(", ")}
          </p>
        )}

        <ol className="sets">
          {Array.from({ length: count }, (_, i) => {
            const done = mySets[i];
            const prev = prevSets[i] || prevSets[prevSets.length - 1];
            const isActive = active === i;
            return (
              <li key={done?.id || `todo-${i}`} className={`set ${done ? "done" : ""} ${isActive ? "active" : ""}`}>
                <button type="button" className="set-line" onClick={() => setActive(isActive ? null : i)} aria-expanded={isActive}>
                  <span className="set-num">{i + 1}</span>
                  <span className="set-val">
                    {done ? fmtSet(done) : <span className="muted">{prevSets[i] ? fmtSet(prevSets[i]) : "à faire"}</span>}
                    {done?.comment && <span className="muted small set-c">{done.comment}</span>}
                  </span>
                  {done && <Trend value={progress[i]} />}
                  {done ? <Check size={18} className="ink-good" aria-label="faite" /> : null}
                </button>
                {isActive && (
                  <SetEditor
                    key={`${item.position}-${i}-${done?.updated_at || 0}`}
                    item={item} exercise={exercise} setIndex={i} existing={done} prev={prev}
                    workoutId={workout.id} onSaved={onSaved}
                  />
                )}
                {isActive && done && (
                  <button type="button" className="ghost danger small-btn" onClick={() => { remove("set", done.id); setActive(null); }}>
                    <Trash2 size={14} />Supprimer cette série
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <div className="row-between">
          <button type="button" className="ghost" onClick={() => { setExtra(extra + 1); setActive(count); }}><Plus size={18} />Ajouter une série</button>
          {active === null && mySets.length >= planned && <button type="button" onClick={onNext}>Suivant<ChevronRight size={18} /></button>}
        </div>
      </div>

      <aside className="ex-side" aria-label="Comparaison avec la dernière fois">
        <h3 className="ex-side-h">
          <History size={15} aria-hidden="true" />
          {prevPerf ? <>Dernière fois · {fmtShortDay(prevPerf.workout.day)}{prevPerf.workout.day_estimated ? " (estimée)" : ""}</> : "Première fois"}
        </h3>
        <table className="ex-compare">
          <thead><tr><th scope="col">#</th><th scope="col">Avant</th><th scope="col">Aujourd'hui</th><th scope="col"><span className="sr-only">Progression</span></th></tr></thead>
          <tbody>
            {Array.from({ length: Math.max(count, prevSets.length) }, (_, i) => (
              <tr key={i} className={active === i ? "on" : ""}>
                <th scope="row">{i + 1}</th>
                <td className="muted">{prevSets[i] ? fmtSet(prevSets[i]) : "–"}</td>
                <td>{mySets[i] ? fmtSet(mySets[i]) : <span className="muted">…</span>}</td>
                <td>{mySets[i] && <Trend value={progress[i]} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </aside>

      {menu && (
        <Sheet title={exercise?.name || "Exercice"} onClose={() => setMenu(false)}>
          <div className="stack gap">
            <button type="button" className="menu-item" onClick={() => { setMenu(false); setNotesOpen(true); }}><NotebookPen size={18} />Notes de l'exercice</button>
            {mySets.length === 0 && <button type="button" className="menu-item" onClick={() => { setMenu(false); setReplacing(true); }}><Repeat size={18} />Remplacer (machine prise…)</button>}
            {mySets.length === 0 && <button type="button" className="menu-item danger" onClick={() => { setMenu(false); removeExercise(); }}><Trash2 size={18} />Retirer de cette séance</button>}
            {mySets.length > 0 && <p className="muted small">Remplacer ou retirer n'est possible qu'avant la première série.</p>}
          </div>
        </Sheet>
      )}
      {replacing && <ExercisePicker replacing={exercise} onPick={replaceWith} onClose={() => setReplacing(false)} />}
    </section>
  );
}

function NotesEditor({ exercise, onClose }) {
  const [text, setText] = useState(exercise.notes || "");
  const commit = () => { if ((exercise.notes || "") !== text.trim()) patch("exercise", exercise.id, { notes: text.trim() || null }); onClose(); };
  return (
    <div className="notes-editor">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} autoFocus
        placeholder="Ex. : Prise VEVOR, siège sur 3" aria-label="Notes de l'exercice" />
      <div className="row-end"><button type="button" className="ghost" onClick={onClose}>Annuler</button><button type="button" onClick={commit}>Enregistrer</button></div>
      <p className="muted small">Gardées sur l'exercice : visibles à chaque séance, dans tous les programmes.</p>
    </div>
  );
}

// ------------------------------------------------------------------ date d'une séance (dates estimées modifiables)
export function WorkoutDateSheet({ workout, onClose }) {
  const [day, setDay] = useState(workout.day);
  const [estimated, setEstimated] = useState(!!workout.day_estimated);
  return (
    <Sheet title="Date de la séance" onClose={onClose}
      footer={<button type="button" onClick={() => { patch("workout", workout.id, { day, day_estimated: estimated }); onClose(); }} disabled={!day}>Enregistrer</button>}>
      <div className="stack gap">
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
        <label className="check"><input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />Date estimée (reconstituée, pas certaine)</label>
        {workout.source === "excel" && <p className="muted small">Séance importée de l'Excel : la date a été reconstituée à partir du numéro de semaine.</p>}
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ séance en cours
function Workout({ workout, onExit }) {
  const t = useTraining();
  const { sets, workouts } = useMemo(() => ({ sets: all("set"), workouts: all("workout") }), [t.version]);
  const mySets = sets.filter((s) => s.workout_id === workout.id);
  const items = itemsOf(workout, mySets);
  const storageKey = `tr-pos-${workout.id}`;
  const [idx, setIdx] = useState(() => Math.min(Number(sessionStorage.getItem(storageKey)) || 0, Math.max(items.length - 1, 0)));
  const [timer, setTimer] = useState(null);
  const [adding, setAdding] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [summary, setSummary] = useState(false);
  const live = !workout.finished_at;
  useWakeLock(live);
  useFocusMode();
  useEffect(() => { sessionStorage.setItem(storageKey, String(idx)); }, [idx, storageKey]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [idx]);

  const item = items[Math.min(idx, items.length - 1)];
  const prevPerf = useMemo(
    () => (item ? previousPerformance(item.exercise_id, workout, workouts, sets) : null),
    [item?.exercise_id, workout, workouts, sets], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Superset : après une série, on passe au partenaire (A1 → A2 → A1…)
  const partners = item?.superset ? items.filter((it) => it.superset === item.superset) : [];
  const partnerName = partners.filter((p) => p !== item).map((p) => get("exercise", p.exercise_id)?.name).filter(Boolean).join(", ");
  const onRest = useCallback((seconds) => {
    if (partners.length > 1) {
      const next = partners[(partners.indexOf(item) + 1) % partners.length];
      const nextIdx = items.indexOf(next);
      const isLast = partners.indexOf(item) === partners.length - 1;
      if (isLast && seconds) setTimer({ endsAt: Date.now() + seconds * 1000, total: seconds });
      setIdx(nextIdx);
      return;
    }
    if (seconds) setTimer({ endsAt: Date.now() + seconds * 1000, total: seconds });
  }, [partners, item, items]);

  const addExercise = (ex) => {
    const base = ex.kind === "cardio"
      ? { sets: 1, reps_min: null, reps_max: null, rest_s: 0, duration_min: 20 }
      : { sets: 3, reps_min: 8, reps_max: 12, rest_s: 120 };
    const plan = [...(workout.plan || []), { id: newId(), exercise_id: ex.id, superset: null, note: null, rpe: null, ...base }];
    patch("workout", workout.id, { plan });
    setIdx(plan.length - 1);
  };

  const finish = () => {
    patch("workout", workout.id, { finished_at: Date.now() });
    setTimer(null);
    setSummary(true);
  };
  const destroy = () => {
    if (window.confirm(`Supprimer la séance « ${workout.title || "libre"} » du ${fmtDayMonth(workout.day)} et ses ${mySets.length} séries ?`)) {
      remove("workout", workout.id);
      onExit();
    }
  };

  const doneCount = (it) => mySets.filter((s) => s.position === it.position).length;

  return (
    <div className="workout">
      <div className="workout-bar">
        <button type="button" className="ghost icon" onClick={onExit} aria-label="Retour"><ChevronLeft size={22} /></button>
        <div className="stack grow">
          <strong>{workout.title || "Séance libre"}{workout.week ? <span className="muted"> · S{workout.week}</span> : null}</strong>
          <button type="button" className="date-link" onClick={() => setDateOpen(true)}>
            <CalendarDays size={13} aria-hidden="true" />{fmtShortDay(workout.day)}{workout.day_estimated ? " · estimée" : ""}
          </button>
        </div>
        {live
          ? <button type="button" className="finish" onClick={finish}><Flag size={16} />Terminer</button>
          : <span className="tag">Terminée</span>}
      </div>

      <nav className="ex-chips" aria-label="Exercices de la séance">
        {items.map((it, i) => {
          const ex = get("exercise", it.exercise_id);
          const d = doneCount(it), total = it.sets || 1;
          return (
            <button key={it.id} type="button" className={`ex-chip ${i === idx ? "on" : ""} ${d >= total ? "complete" : ""}`} onClick={() => setIdx(i)}
              aria-current={i === idx ? "step" : undefined}>
              {it.superset && <Link2 size={11} aria-hidden="true" />}
              <span className="ex-chip-name">{ex?.name || "?"}</span>
              <span className="ex-chip-count">{d}/{total}</span>
            </button>
          );
        })}
        <button type="button" className="ex-chip add" onClick={() => setAdding(true)} aria-label="Ajouter un exercice"><Plus size={16} /></button>
      </nav>

      {item ? (
        <ExerciseScreen
          key={`${item.position}-${item.exercise_id}`}
          workout={workout} item={item} items={items} sets={mySets} prevPerf={prevPerf}
          onRest={onRest} superset={partnerName}
          onNext={() => (idx < items.length - 1 ? setIdx(idx + 1) : live ? finish() : onExit())}
        />
      ) : (
        <Empty icon={Dumbbell} title="Aucun exercice">
          <button type="button" onClick={() => setAdding(true)}><Plus size={18} />Ajouter un exercice</button>
        </Empty>
      )}

      <div className="ex-nav">
        <button type="button" className="secondary" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ChevronLeft size={20} />Précédent</button>
        {idx < items.length - 1
          ? <button type="button" className="secondary" onClick={() => setIdx(idx + 1)}>Suivant<ChevronRight size={20} /></button>
          : live ? <button type="button" onClick={finish}><Flag size={18} />Terminer</button>
            : <button type="button" className="secondary" onClick={onExit}>Fermer</button>}
      </div>
      <button type="button" className="ghost danger delete-workout" onClick={destroy}><Trash2 size={14} />Supprimer la séance</button>

      <RestTimer timer={timer} setTimer={setTimer} />
      {adding && <ExercisePicker onPick={addExercise} onClose={() => setAdding(false)} exclude={[]} />}
      {dateOpen && <WorkoutDateSheet workout={workout} onClose={() => setDateOpen(false)} />}
      {summary && <Summary workout={workout} sets={mySets} workouts={workouts} allSets={sets} onClose={() => { setSummary(false); onExit(); }} />}
    </div>
  );
}

function Summary({ workout, sets, workouts, allSets, onClose }) {
  const minutes = workout.started_at ? Math.round((Date.now() - workout.started_at) / 60000) : null;
  let up = 0, down = 0;
  const byEx = new Map();
  for (const s of sets) {
    if (!byEx.has(s.position)) byEx.set(s.position, []);
    byEx.get(s.position).push(s);
  }
  for (const list of byEx.values()) {
    const prev = previousPerformance(list[0].exercise_id, workout, workouts, allSets);
    list.sort((a, b) => a.set_index - b.set_index).forEach((s, i) => {
      const c = compareSets(s, prev?.sets[i]);
      if (c === "up") up += 1; if (c === "down") down += 1;
    });
  }
  return (
    <Sheet title="Séance terminée" onClose={onClose} footer={<button type="button" onClick={onClose}>Fermer</button>}>
      <div className="tiles">
        <div className="tile"><span>Séries</span><strong>{sets.length}</strong></div>
        <div className="tile"><span>Volume</span><strong>{fmtKg(Math.round(volume(sets)))} kg</strong></div>
        {minutes != null && <div className="tile"><span>Durée</span><strong>{minutes} min</strong></div>}
        <div className="tile"><span>Séries en hausse</span><strong className="ink-good">{up}</strong>{down ? <span className="small">{down} en baisse</span> : null}</div>
      </div>
      {!navigator.onLine && <p className="muted small">Hors ligne : la séance est gardée sur le téléphone et partira au retour du réseau.</p>}
    </Sheet>
  );
}

// ------------------------------------------------------------------ accueil du mode séance
export default function SessionTab() {
  const t = useTraining();
  const { programs, workouts, sets } = useMemo(
    () => ({ programs: all("program"), workouts: all("workout").sort(workoutOrder), sets: all("set") }),
    [t.version],
  );
  const inProgress = workouts.filter((w) => !w.finished_at && w.started_at).pop();
  const [openId, setOpenId] = useState(() => sessionStorage.getItem("tr-open") || null);
  useEffect(() => { if (openId) sessionStorage.setItem("tr-open", openId); else sessionStorage.removeItem("tr-open"); }, [openId]);

  const open = openId ? get("workout", openId) : null;
  if (open) return <Workout workout={open} onExit={() => setOpenId(null)} />;
  if (!t.ready) return <div className="sk sk-block" />;

  const program = activeProgram(programs);
  const today = isoDay();
  const suggestion = program ? suggestedSession(program, workouts, today) : null;

  const start = async (session) => {
    unlockAudio();
    const id = newId();
    await save("workout", id, {
      day: today, day_estimated: false, program_id: program?.id || null, session_key: session?.id || null,
      title: session?.name || "Séance libre", plan: session ? session.items.map((it) => ({ ...it })) : [],
      notes: null, week: program ? programWeek(program, today) : null,
      started_at: Date.now(), finished_at: null, source: "app",
    });
    setOpenId(id);
  };

  const recent = workouts.slice(-6).reverse();
  const countSets = (w) => sets.filter((s) => s.workout_id === w.id).length;

  return (
    <div className="stack gap-l">
      {inProgress && (
        <button type="button" className="resume card" onClick={() => setOpenId(inProgress.id)}>
          <span className="pulse" aria-hidden="true" />
          <span className="stack"><strong>Séance en cours : {inProgress.title}</strong>
            <span className="muted small">{countSets(inProgress)} séries · reprendre</span></span>
          <ChevronRight size={20} />
        </button>
      )}

      {program ? (
        <section className="card start-card">
          <span className="muted small">{program.name}{programWeek(program, today) ? ` · semaine ${programWeek(program, today)}${program.weeks ? `/${program.weeks}` : ""}` : ""}</span>
          {suggestion && (
            <>
              <h2 className="start-title">{suggestion.name}</h2>
              <p className="muted small">{suggestion.items.length} exercices · {suggestion.items.slice(0, 4).map((it) => get("exercise", it.exercise_id)?.name).filter(Boolean).join(", ")}{suggestion.items.length > 4 ? "…" : ""}</p>
              <button type="button" className="big" onClick={() => start(suggestion)}><Play size={20} />Commencer</button>
            </>
          )}
          {program.sessions.length > 1 && (
            <div className="other-sessions">
              <span className="muted small">Ou :</span>
              {program.sessions.filter((s) => s !== suggestion).map((s) => (
                <button key={s.id} type="button" className="chip" onClick={() => start(s)}>{s.name}</button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="card">
          <Empty icon={Dumbbell} title="Pas de programme actif">
            Crée ou active un programme dans <a href="#training/programmes">Programmes</a>, ou lance une séance libre.
          </Empty>
        </section>
      )}
      <button type="button" className="secondary" onClick={() => start(null)}><Plus size={18} />Séance libre</button>

      {recent.length > 0 && (
        <section className="card">
          <div className="card-head"><h2><History size={18} aria-hidden="true" />Dernières séances</h2></div>
          <ul className="list">
            {recent.map((w) => (
              <li key={w.id}>
                <button type="button" className="row-btn" onClick={() => setOpenId(w.id)}>
                  <span className="stack">
                    <strong>{w.title || "Séance libre"}</strong>
                    <span className="muted small">{fmtShortDay(w.day)}{w.day_estimated ? " · date estimée" : ""} · {countSets(w)} séries</span>
                  </span>
                  <ChevronRight size={18} className="muted" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
