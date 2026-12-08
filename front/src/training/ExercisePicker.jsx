/**
 * Choix d'un exercice : recherche avec autocomplétion, filtres en pastilles,
 * favoris et récents en tête, création d'un exercice. En mode « Remplacer »,
 * les exercices du même muscle sont proposés d'abord.
 */
import { useMemo, useRef, useState } from "react";
import { Plus, Search, Star } from "lucide-react";
import { Chips, Sheet } from "./ui.jsx";
import { all, newId, patch, save, useTraining } from "./store.js";
import { norm, recentExerciseIds, searchExercises } from "./logic.js";

export const MUSCLES = [
  "Pectoraux", "Dos", "Épaules", "Biceps", "Triceps", "Avant-bras", "Abdos",
  "Quadriceps", "Ischios", "Fessiers", "Mollets", "Adducteurs", "Lombaires", "Trapèzes",
];
const EQUIPMENT = ["Machine", "Poulie", "Haltères", "Barre", "Smith", "Poids du corps", "Kettlebell", "Élastique"];
const CARDIO_EQUIPMENT = ["Tapis", "Vélo", "Rameur", "Elliptique", "Stepper", "Corde", "Extérieur"];

function ExerciseRow({ ex, onPick, hint }) {
  return (
    <li className="pick-row">
      <button type="button" className="pick-main" onClick={() => onPick(ex)}>
        <strong>{ex.name}</strong>
        <span className="muted small">{[(ex.muscles || []).join(", "), ex.equipment].filter(Boolean).join(" · ")}{hint ? ` · ${hint}` : ""}</span>
      </button>
      <button
        type="button" className={`ghost icon star ${ex.favorite ? "on" : ""}`}
        aria-label={ex.favorite ? `Retirer ${ex.name} des favoris` : `Ajouter ${ex.name} aux favoris`}
        aria-pressed={!!ex.favorite}
        onClick={() => patch("exercise", ex.id, { favorite: !ex.favorite })}
      ><Star size={18} /></button>
    </li>
  );
}

function CreateExercise({ initialName, onCreated, onCancel }) {
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState("muscu");
  const [muscles, setMuscles] = useState([]);
  const [equipment, setEquipment] = useState(null);
  const toggleMuscle = (m) => setMuscles((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  const valid = name.trim().length > 1 && (kind === "cardio" || muscles.length);

  const create = async () => {
    const ex = await save("exercise", newId(), {
      name: name.trim(), kind, muscles: kind === "cardio" ? ["Cardio", ...muscles] : muscles,
      equipment, custom: true, favorite: false, notes: null,
    });
    onCreated(ex);
  };

  return (
    <div className="stack gap create-ex">
      <label className="field"><span className="muted small">Nom</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Ex. : Tirage poitrine unilatéral" />
      </label>
      <div className="field"><span className="muted small">Type</span>
        <Chips all={null} options={[["muscu", "Muscu"], ["cardio", "Cardio"]]} value={kind} onChange={(v) => setKind(v || "muscu")} />
      </div>
      <div className="field"><span className="muted small">Muscles {kind === "muscu" ? "(le premier choisi est le principal)" : "(facultatif)"}</span>
        <div className="chips wrap">
          {MUSCLES.map((m) => (
            <button key={m} type="button" className={`chip ${muscles.includes(m) ? "on" : ""}`} aria-pressed={muscles.includes(m)} onClick={() => toggleMuscle(m)}>
              {muscles.indexOf(m) === 0 ? "★ " : ""}{m}
            </button>
          ))}
        </div>
      </div>
      <div className="field"><span className="muted small">Équipement</span>
        <Chips className="wrap" all={null} options={kind === "cardio" ? CARDIO_EQUIPMENT : EQUIPMENT} value={equipment} onChange={setEquipment} />
      </div>
      <div className="row-between">
        <button type="button" className="ghost" onClick={onCancel}>Annuler</button>
        <button type="button" disabled={!valid} onClick={create}><Plus size={18} />Créer</button>
      </div>
    </div>
  );
}

/** `multi` : le panneau reste ouvert après un choix (construction d'une séance). */
export default function ExercisePicker({ title = "Ajouter un exercice", onPick, onClose, replacing = null, exclude = [], multi = false }) {
  const t = useTraining();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState(null);
  const [cardio, setCardio] = useState(replacing?.kind === "cardio");
  const [creating, setCreating] = useState(false);
  const [added, setAdded] = useState([]);
  const input = useRef(null);

  const { exercises, byId, recent } = useMemo(() => {
    const exercises = all("exercise").filter((e) => !exclude.includes(e.id)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
    return {
      exercises,
      byId: new Map(exercises.map((e) => [e.id, e])),
      recent: recentExerciseIds(all("workout"), all("set"), 8),
    };
  }, [t.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const filters = { muscle, kind: cardio ? "cardio" : muscle ? "muscu" : null };
  const results = searchExercises(exercises, query, filters);
  const browsing = !query && !muscle;

  const primary = replacing?.muscles?.[0];
  const sameMuscle = replacing
    ? exercises.filter((e) => e.id !== replacing.id && e.kind === replacing.kind && e.muscles?.[0] === primary)
    : [];
  const favorites = exercises.filter((e) => e.favorite && (!cardio || e.kind === "cardio"));
  const recents = recent.map((id) => byId.get(id)).filter((e) => e && (!cardio || e.kind === "cardio"));

  // Correspondance exacte en premier, puis début du nom, puis le reste
  const q = norm(query);
  const ranked = q
    ? [...results].sort((a, b) => {
      const score = (e) => (norm(e.name) === q ? 0 : norm(e.name).startsWith(q) ? 1 : 2);
      return score(a) - score(b);
    })
    : results;

  const pick = (ex) => {
    onPick(ex);
    if (!multi) { onClose(); return; }
    setAdded((a) => [...a, ex.name]);
    setCreating(false);
    setQuery("");
    input.current?.focus();
  };

  return (
    <Sheet
      title={creating ? "Créer un exercice" : replacing ? `Remplacer ${replacing.name}` : title}
      onClose={onClose} tall
      footer={multi && added.length ? (
        <div className="row-between"><span className="muted small">Ajouté : {added.slice(-2).join(", ")}{added.length > 2 ? ` (+${added.length - 2})` : ""}</span>
          <button type="button" onClick={onClose}>Terminé ({added.length})</button></div>
      ) : null}
    >
      {creating ? (
        <CreateExercise initialName={query} onCreated={pick} onCancel={() => setCreating(false)} />
      ) : (
        <>
          <label className="search">
            <Search size={18} aria-hidden="true" />
            <input
              ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher : leg curl, poulie, épaules…" aria-label="Rechercher un exercice"
              autoComplete="off" autoCorrect="off" spellCheck={false}
            />
          </label>
          <div className="chips">
            <button type="button" className={`chip ${cardio ? "on" : ""}`} aria-pressed={cardio}
              onClick={() => { setCardio(!cardio); setMuscle(null); }}>Cardio</button>
            {!cardio && MUSCLES.map((m) => (
              <button key={m} type="button" className={`chip ${muscle === m ? "on" : ""}`} aria-pressed={muscle === m}
                onClick={() => setMuscle(muscle === m ? null : m)}>{m}</button>
            ))}
          </div>

          <button type="button" className="create-btn" onClick={() => setCreating(true)}>
            <Plus size={18} />Créer un exercice{query ? ` « ${query} »` : ""}
          </button>

          {browsing && sameMuscle.length > 0 && (
            <section><h3 className="pick-h">Même muscle ({primary})</h3>
              <ul className="list pick-list">{sameMuscle.map((e) => <ExerciseRow key={e.id} ex={e} onPick={pick} />)}</ul></section>
          )}
          {browsing && favorites.length > 0 && (
            <section><h3 className="pick-h">Favoris</h3>
              <ul className="list pick-list">{favorites.map((e) => <ExerciseRow key={e.id} ex={e} onPick={pick} />)}</ul></section>
          )}
          {browsing && recents.length > 0 && (
            <section><h3 className="pick-h">Récents</h3>
              <ul className="list pick-list">{recents.map((e) => <ExerciseRow key={e.id} ex={e} onPick={pick} />)}</ul></section>
          )}
          <section>
            <h3 className="pick-h">{browsing ? (cardio ? "Cardio" : "Tous les exercices") : `${ranked.length} résultat${ranked.length > 1 ? "s" : ""}`}</h3>
            {ranked.length ? (
              <ul className="list pick-list">{ranked.slice(0, 150).map((e) => <ExerciseRow key={e.id} ex={e} onPick={pick} />)}</ul>
            ) : (
              <p className="muted">Aucun exercice. Crée-le avec le bouton ci-dessus.</p>
            )}
          </section>
        </>
      )}
    </Sheet>
  );
}
