/**
 * Assistant de création / modification d'un programme, en étapes :
 * Infos → Séances → Exercices → Aperçu (puis « Activer »).
 * Chaque modification est sauvegardée automatiquement (brouillon).
 * Modifier un programme actif ne touche pas l'historique : chaque séance
 * réalisée garde sa propre copie de la prescription.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Copy, GripVertical, Link2, Plus, Repeat, Rocket, Trash2, Unlink,
} from "lucide-react";
import ExercisePicker from "./ExercisePicker.jsx";
import Sortable from "./Sortable.jsx";
import { Chips, Scale, Stepper, useFocusMode } from "./ui.jsx";
import { all, get, newId, save, useTraining } from "./store.js";
import {
  DEFAULT_CARDIO, DEFAULT_ITEM, WEEKDAYS, cloneSession, fmtKg, fmtRange, fmtRest, groupSupersets, isoDay, mondayOf,
  setsPerMuscle,
} from "./logic.js";

const STEPS = ["Infos", "Séances", "Exercices", "Aperçu"];
const REST = [60, 90, 120, 150, 180, 240];
const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5"];

// ------------------------------------------------------------------ autosauvegarde
function useAutosave(program) {
  const [status, setStatus] = useState("saved");
  const timer = useRef(null);
  const latest = useRef(program);
  latest.current = program;
  const flush = () => {
    clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) save("program", latest.current.id, latest.current).then(() => setStatus("saved"));
  };
  useEffect(() => () => timer.current && flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const schedule = () => {
    setStatus("pending");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  const cancel = () => { clearTimeout(timer.current); timer.current = null; };
  return { status, schedule, flush, cancel };
}

// ------------------------------------------------------------------ étape 1
function InfosStep({ program, change }) {
  return (
    <div className="stack gap">
      <label className="field"><span className="muted small">Nom du programme</span>
        <input value={program.name} onChange={(e) => change({ name: e.target.value })} placeholder="Ex. : Phase 2 – Hypertrophie" />
      </label>
      <div className="set-steppers">
        <Stepper label="Durée" unit="sem." size="m" value={program.weeks} step={1} min={1} max={52} decimals={0}
          onChange={(v) => change({ weeks: v })} />
        <Stepper label="Jours / semaine" size="m" value={program.days_per_week} step={1} min={1} max={7} decimals={0}
          onChange={(v) => change({ days_per_week: v })} />
      </div>
      <label className="field"><span className="muted small">Début (sert à numéroter les semaines)</span>
        <input type="date" value={program.start_date || ""} onChange={(e) => change({ start_date: e.target.value || null })} />
      </label>
      <label className="field"><span className="muted small">Notes</span>
        <textarea rows={3} value={program.notes || ""} onChange={(e) => change({ notes: e.target.value || null })}
          placeholder="Objectif, consignes du coach…" />
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ étape 2
function SessionsStep({ program, change }) {
  const sessions = program.sessions;
  const setSessions = (next) => change({ sessions: next });
  const update = (id, patch) => setSessions(sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const add = () => setSessions([...sessions, { id: newId(), name: `Séance ${String.fromCharCode(65 + sessions.length)}`, weekday: null, items: [] }]);
  const duplicate = (s) => {
    const copy = { ...cloneSession(s, newId), name: `${s.name} (copie)`, weekday: null };
    const i = sessions.indexOf(s);
    setSessions([...sessions.slice(0, i + 1), copy, ...sessions.slice(i + 1)]);
  };
  const del = (s) => {
    if (s.items.length && !window.confirm(`Supprimer la séance « ${s.name} » et ses ${s.items.length} exercices ?`)) return;
    setSessions(sessions.filter((x) => x !== s));
  };

  return (
    <div className="stack gap">
      {program.days_per_week && sessions.length < program.days_per_week && (
        <p className="muted small">{program.days_per_week} jours par semaine : ajoute {program.days_per_week - sessions.length} séance(s), ou répète-les (Upper / Lower × 2).</p>
      )}
      <Sortable items={sessions} getKey={(s) => s.id} onReorder={setSessions}>
        {(s, { handle, moveUp, moveDown }) => (
          <div className="pcard">
            <div className="pcard-row">
              <button type="button" className="handle ghost icon" {...handle}><GripVertical size={18} /></button>
              <input className="grow" value={s.name} onChange={(e) => update(s.id, { name: e.target.value })} aria-label="Nom de la séance" />
            </div>
            <div className="weekday-chips" role="radiogroup" aria-label="Jour prévu">
              {WEEKDAYS.map((d, i) => (
                <button key={d} type="button" role="radio" aria-checked={s.weekday === i + 1}
                  className={`chip ${s.weekday === i + 1 ? "on" : ""}`} onClick={() => update(s.id, { weekday: s.weekday === i + 1 ? null : i + 1 })}>{d}</button>
              ))}
            </div>
            <div className="pcard-actions">
              <span className="muted small">{s.items.length} exercice{s.items.length > 1 ? "s" : ""}</span>
              <span className="row-end">
                {moveUp && <button type="button" className="ghost icon" onClick={moveUp} aria-label="Monter"><ArrowUp size={16} /></button>}
                {moveDown && <button type="button" className="ghost icon" onClick={moveDown} aria-label="Descendre"><ArrowDown size={16} /></button>}
                <button type="button" className="ghost icon" onClick={() => duplicate(s)} aria-label={`Dupliquer ${s.name}`}><Copy size={16} /></button>
                <button type="button" className="ghost icon danger" onClick={() => del(s)} aria-label={`Supprimer ${s.name}`}><Trash2 size={16} /></button>
              </span>
            </div>
          </div>
        )}
      </Sortable>
      <button type="button" className="secondary" onClick={add}><Plus size={18} />Ajouter une séance</button>
    </div>
  );
}

// ------------------------------------------------------------------ étape 3
function ItemEditor({ item, exercise, update }) {
  const cardio = exercise?.kind === "cardio";
  if (cardio) {
    return (
      <div className="item-editor">
        <div className="set-steppers">
          <Stepper label="Durée" unit="min" size="m" value={item.duration_min} step={5} max={600} decimals={0} onChange={(v) => update({ duration_min: v })} />
          <Stepper label="Distance" unit="km" size="m" value={item.distance_km} step={0.5} max={300} onChange={(v) => update({ distance_km: v })} />
        </div>
        <span className="muted small">Intensité</span>
        <Chips all={null} options={ZONES} value={item.intensity} onChange={(v) => update({ intensity: v })} />
        <Chips all={null} options={[["continu", "Continu"], ["fractionné", "Fractionné"]]} value={item.mode} onChange={(v) => update({ mode: v })} />
        {item.mode === "fractionné" && (
          <input value={item.intervals || ""} onChange={(e) => update({ intervals: e.target.value || null })} placeholder="Ex. : 8 × 30 s / 90 s" aria-label="Fractionné" />
        )}
        <input value={item.note || ""} onChange={(e) => update({ note: e.target.value || null })} placeholder="Note (facultatif)" aria-label="Note" />
      </div>
    );
  }
  return (
    <div className="item-editor">
      <Stepper label="Séries" size="m" value={item.sets} step={1} min={1} max={20} decimals={0} onChange={(v) => update({ sets: v })} />
      <div className="set-steppers">
        <Stepper label="Reps min" size="m" value={item.reps_min} step={1} min={1} max={100} decimals={0}
          onChange={(v) => update({ reps_min: v, reps_max: Math.max(v ?? 1, item.reps_max ?? 1) })} />
        <Stepper label="Reps max" size="m" value={item.reps_max} step={1} min={1} max={100} decimals={0}
          onChange={(v) => update({ reps_max: v, reps_min: Math.min(v ?? 100, item.reps_min ?? 100) })} />
      </div>
      <span className="muted small">RPE cible (facultatif)</span>
      <Scale label="RPE cible" value={item.rpe} onChange={(v) => update({ rpe: v })} options={[6, 7, 7.5, 8, 8.5, 9, 10]} format={fmtKg} />
      <span className="muted small">Repos</span>
      <Chips all={null} options={REST.map((r) => [r, fmtRest(r)])} value={item.rest_s} onChange={(v) => update({ rest_s: v })} />
      <input value={item.note || ""} onChange={(e) => update({ note: e.target.value || null })} placeholder="Note : prise, réglage du siège…" aria-label="Note" />
    </div>
  );
}

function ExercisesStep({ program, change }) {
  useTraining(); // re-rendu quand un exercice est créé ou renommé
  const [sessionId, setSessionId] = useState(program.sessions[0]?.id || null);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState(null);
  const session = program.sessions.find((s) => s.id === sessionId) || program.sessions[0];
  if (!session) return <p className="muted">Ajoute d'abord une séance à l'étape précédente.</p>;

  const setItems = (items) => change({ sessions: program.sessions.map((s) => (s.id === session.id ? { ...s, items } : s)) });
  const updateItem = (id, patch) => setItems(session.items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const add = (ex) => setItems([...session.items, {
    id: newId(), exercise_id: ex.id, superset: null, note: null, rpe: null,
    ...(ex.kind === "cardio" ? DEFAULT_CARDIO : DEFAULT_ITEM),
  }]);
  // Superset : lier un exercice au suivant (même identifiant de groupe)
  const toggleLink = (i) => {
    const a = session.items[i], b = session.items[i + 1];
    if (!b) return;
    const linked = a.superset && a.superset === b.superset;
    const items = [...session.items];
    if (linked) items[i + 1] = { ...b, superset: items[i + 2]?.superset === b.superset ? b.superset : null };
    else {
      const group = a.superset || b.superset || newId().slice(0, 8);
      items[i] = { ...a, superset: group };
      items[i + 1] = { ...b, superset: group };
    }
    // Un groupe d'un seul exercice n'est pas un superset
    const counts = new Map();
    items.forEach((it) => it.superset && counts.set(it.superset, (counts.get(it.superset) || 0) + 1));
    setItems(items.map((it) => (it.superset && counts.get(it.superset) < 2 ? { ...it, superset: null } : it)));
  };

  return (
    <div className="stack gap">
      {program.sessions.length > 1 && (
        <Chips all={null} options={program.sessions.map((s) => [s.id, `${s.name} (${s.items.length})`])} value={session.id} onChange={(v) => v && setSessionId(v)} />
      )}
      <Sortable items={session.items} getKey={(it) => it.id} onReorder={setItems} className="items">
        {(it, { handle, index, moveUp, moveDown }) => {
          const ex = get("exercise", it.exercise_id);
          const cardio = ex?.kind === "cardio";
          const next = session.items[index + 1];
          const linked = it.superset && next && next.superset === it.superset;
          const expanded = open === it.id;
          return (
            <>
              <div className={`pcard ${it.superset ? "in-superset" : ""}`}>
                <div className="pcard-row">
                  <button type="button" className="handle ghost icon" {...handle}><GripVertical size={18} /></button>
                  <button type="button" className="pcard-main" onClick={() => setOpen(expanded ? null : it.id)} aria-expanded={expanded}>
                    <strong>{ex?.name || "Exercice inconnu"}</strong>
                    <span className="muted small">
                      {cardio
                        ? [it.duration_min && `${it.duration_min} min`, it.distance_km && `${fmtKg(it.distance_km)} km`, it.intensity, it.mode].filter(Boolean).join(" · ")
                        : [`${it.sets} × ${fmtRange(it.reps_min, it.reps_max)}`, it.rpe && `RPE ${fmtKg(it.rpe)}`, it.rest_s && fmtRest(it.rest_s)].filter(Boolean).join(" · ")}
                      {it.note ? ` · ${it.note}` : ""}
                    </span>
                  </button>
                  <ChevronRight size={18} className={`muted chev ${expanded ? "open" : ""}`} aria-hidden="true" />
                </div>
                {expanded && (
                  <>
                    <ItemEditor item={it} exercise={ex} update={(p) => updateItem(it.id, p)} />
                    <div className="pcard-actions">
                      <span className="row-end">
                        {moveUp && <button type="button" className="ghost icon" onClick={moveUp} aria-label="Monter"><ArrowUp size={16} /></button>}
                        {moveDown && <button type="button" className="ghost icon" onClick={moveDown} aria-label="Descendre"><ArrowDown size={16} /></button>}
                      </span>
                      <span className="row-end">
                        <button type="button" className="ghost" onClick={() => setReplacing(it)}><Repeat size={16} />Remplacer</button>
                        <button type="button" className="ghost icon danger" onClick={() => setItems(session.items.filter((x) => x.id !== it.id))} aria-label="Retirer"><Trash2 size={16} /></button>
                      </span>
                    </div>
                  </>
                )}
              </div>
              {next && (
                <button type="button" className={`link-btn ${linked ? "on" : ""}`} onClick={() => toggleLink(index)}
                  aria-pressed={!!linked} aria-label={linked ? "Séparer le superset" : "Faire un superset avec le suivant"}>
                  {linked ? <><Link2 size={14} />superset</> : <><Unlink size={14} />lier en superset</>}
                </button>
              )}
            </>
          );
        }}
      </Sortable>
      <button type="button" className="secondary" onClick={() => setAdding(true)}><Plus size={18} />Ajouter des exercices</button>

      {adding && <ExercisePicker multi title={`Ajouter à ${session.name}`} onPick={add} onClose={() => setAdding(false)} />}
      {replacing && (
        <ExercisePicker
          replacing={get("exercise", replacing.exercise_id)}
          onPick={(ex) => updateItem(replacing.id, ex.kind === get("exercise", replacing.exercise_id)?.kind
            ? { exercise_id: ex.id }
            : { exercise_id: ex.id, ...(ex.kind === "cardio" ? DEFAULT_CARDIO : DEFAULT_ITEM) })}
          onClose={() => setReplacing(null)}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ étape 4
function PreviewStep({ program }) {
  const exercisesById = useMemo(() => new Map(all("exercise").map((e) => [e.id, e])), []);
  const perMuscle = setsPerMuscle(program, exercisesById);
  const max = Math.max(1, ...perMuscle.map(([, n]) => n));
  const empty = program.sessions.filter((s) => !s.items.length);
  return (
    <div className="stack gap">
      {!program.name.trim() && <p className="error">Donne un nom au programme (étape Infos).</p>}
      {empty.length > 0 && <p className="due-banner">Séance{empty.length > 1 ? "s" : ""} sans exercice : {empty.map((s) => s.name).join(", ")}</p>}
      {program.sessions.map((s) => (
        <div key={s.id} className="preview-session">
          <h3>{s.name}{s.weekday ? <span className="muted small"> · {WEEKDAYS[s.weekday - 1]}</span> : null}</h3>
          <ol>
            {groupSupersets(s.items).map((group) => (
              <li key={group[0].id} className={group.length > 1 ? "superset" : ""}>
                {group.map((it) => {
                  const ex = exercisesById.get(it.exercise_id);
                  return (
                    <div key={it.id} className="preview-item">
                      <span>{ex?.name || "?"}</span>
                      <span className="muted small">{ex?.kind === "cardio"
                        ? [it.duration_min && `${it.duration_min} min`, it.intensity].filter(Boolean).join(" · ")
                        : `${it.sets} × ${fmtRange(it.reps_min, it.reps_max)}${it.rpe ? ` @${fmtKg(it.rpe)}` : ""}`}</span>
                    </div>
                  );
                })}
              </li>
            ))}
          </ol>
        </div>
      ))}
      {perMuscle.length > 0 && (
        <div>
          <h3 className="pick-h">Séries par semaine et par muscle principal</h3>
          <ul className="muscle-bars">
            {perMuscle.map(([m, n]) => (
              <li key={m}><span>{m}</span><span className="mbar"><span style={{ width: `${(n / max) * 100}%` }} /></span><strong>{n}</strong></li>
            ))}
          </ul>
          <p className="muted small">Si chaque séance est faite une fois par semaine.</p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ assistant
export default function ProgramEditor({ programId, onDone }) {
  const [program, setProgram] = useState(() => get("program", programId));
  const [step, setStep] = useState(() => (get("program", programId)?.sessions?.length ? 2 : 0));
  const autosave = useAutosave(program);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);
  useFocusMode();

  if (!program) return <p className="muted">Programme introuvable.</p>;

  const change = (patch) => { setProgram((p) => ({ ...p, ...patch })); autosave.schedule(); };
  const isActive = program.status === "active";
  const canActivate = program.name.trim() && program.sessions.some((s) => s.items.length);

  const activate = async () => {
    const current = all("program").find((p) => p.status === "active" && p.id !== program.id);
    if (current && !window.confirm(`Activer « ${program.name} » ? « ${current.name} » sera archivé (jamais supprimé, son historique reste).`)) return;
    autosave.cancel(); // la version activée ci-dessous ne doit pas être écrasée par le brouillon
    const next = {
      ...program, status: "active", activated_at: Date.now(), archived_at: null,
      start_date: program.start_date || mondayOf(isoDay()),
    };
    setProgram(next);
    await save("program", next.id, next);
    if (current) await save("program", current.id, { ...current, status: "archived", archived_at: Date.now() });
    onDone();
  };

  const close = () => { autosave.flush(); onDone(); };

  return (
    <div className="wizard">
      <div className="workout-bar">
        <button type="button" className="ghost icon" onClick={close} aria-label="Retour aux programmes"><ChevronLeft size={22} /></button>
        <div className="stack grow">
          <strong>{program.name || "Nouveau programme"}</strong>
          <span className="muted small">
            {isActive ? "Programme actif · l'historique n'est pas modifié" : "Brouillon"} · {autosave.status === "saved" ? "enregistré" : "enregistrement…"}
          </span>
        </div>
      </div>

      <ol className="steps" aria-label="Étapes">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" className={`${i === step ? "on" : ""} ${i < step ? "past" : ""}`} onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}>
              <span className="step-n">{i < step ? <Check size={12} /> : i + 1}</span>{s}
            </button>
          </li>
        ))}
      </ol>

      <div className="card wizard-body">
        {step === 0 && <InfosStep program={program} change={change} />}
        {step === 1 && <SessionsStep program={program} change={change} />}
        {step === 2 && <ExercisesStep program={program} change={change} />}
        {step === 3 && <PreviewStep program={program} />}
      </div>

      <div className="ex-nav">
        <button type="button" className="secondary" onClick={() => (step ? setStep(step - 1) : close())}><ChevronLeft size={20} />{step ? "Précédent" : "Fermer"}</button>
        {step < STEPS.length - 1 ? (
          <button type="button" onClick={() => setStep(step + 1)}>{STEPS[step + 1]}<ChevronRight size={20} /></button>
        ) : isActive ? (
          <button type="button" onClick={close}><Check size={20} />Terminé</button>
        ) : (
          <button type="button" onClick={activate} disabled={!canActivate}><Rocket size={20} />Activer</button>
        )}
      </div>
    </div>
  );
}
