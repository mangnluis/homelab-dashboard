/** Programmes : actif, brouillons, archives ; création (vide, modèle, copie). */
import { useMemo, useState } from "react";
import { Archive, ChevronRight, ClipboardList, Copy, FilePlus2, LayoutTemplate, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import ProgramEditor from "./ProgramEditor.jsx";
import { Empty, Sheet } from "./ui.jsx";
import { all, get, newId, remove, save, useTraining } from "./store.js";
import { TEMPLATES, sessionsFromTemplate } from "./templates.js";
import { WEEKDAYS, cloneSession, fmtDayMonth, isoDay, programWeek } from "./logic.js";

const EMPTY = { weeks: 8, days_per_week: 4, status: "draft", notes: null, start_date: null, activated_at: null, archived_at: null };

async function createProgram(fields) {
  const id = newId();
  await save("program", id, { ...EMPTY, ...fields });
  return id;
}

const duplicateProgram = (p) => createProgram({
  name: `${p.name} (copie)`, weeks: p.weeks, days_per_week: p.days_per_week, notes: p.notes,
  sessions: p.sessions.map((s) => cloneSession(s, newId)),
});

function NewProgramSheet({ programs, onCreated, onClose }) {
  const go = async (fields) => { const id = await createProgram(fields); onClose(); onCreated(id); };
  return (
    <Sheet title="Nouveau programme" onClose={onClose}>
      <div className="stack gap">
        <button type="button" className="menu-item" onClick={() => go({ name: "", sessions: [] })}>
          <FilePlus2 size={20} /><span className="stack"><strong>Partir de zéro</strong><span className="muted small">Infos, séances, exercices</span></span>
        </button>
        <h3 className="pick-h"><LayoutTemplate size={14} aria-hidden="true" /> Modèles prêts à l'emploi</h3>
        {TEMPLATES.map((tpl) => (
          <button key={tpl.key} type="button" className="menu-item" onClick={() => go({
            name: tpl.name, weeks: tpl.weeks, days_per_week: tpl.sessions.length, sessions: sessionsFromTemplate(tpl, newId),
          })}>
            <LayoutTemplate size={20} /><span className="stack"><strong>{tpl.name}</strong><span className="muted small">{tpl.blurb}</span></span>
          </button>
        ))}
        {programs.length > 0 && <h3 className="pick-h"><Copy size={14} aria-hidden="true" /> Copier un programme</h3>}
        {programs.map((p) => (
          <button key={p.id} type="button" className="menu-item" onClick={async () => { const id = await duplicateProgram(p); onClose(); onCreated(id); }}>
            <Copy size={20} /><span className="stack"><strong>{p.name}</strong><span className="muted small">{p.sessions.length} séances · {STATUS[p.status]}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const STATUS = { active: "actif", draft: "brouillon", archived: "archivé" };

function ProgramCard({ program, onEdit, onDuplicate, workoutsCount }) {
  const week = programWeek(program, isoDay());
  const active = program.status === "active";
  return (
    <section className={`card program-card ${active ? "active" : ""}`}>
      <div className="card-head">
        <div className="stack">
          <span className="muted small">{active ? `Programme actif${week ? ` · semaine ${week}${program.weeks ? `/${program.weeks}` : ""}` : ""}` : STATUS[program.status]}</span>
          <h2>{program.name || "Sans nom"}</h2>
        </div>
        <span className="tag">{workoutsCount} séance{workoutsCount > 1 ? "s" : ""} faite{workoutsCount > 1 ? "s" : ""}</span>
      </div>
      <ul className="session-pills">
        {program.sessions.map((s) => (
          <li key={s.id}><strong>{s.name}</strong>{s.weekday ? <span className="muted"> {WEEKDAYS[s.weekday - 1]}</span> : null}<span className="muted"> · {s.items.length} ex.</span></li>
        ))}
      </ul>
      {program.notes && <p className="muted small">{program.notes}</p>}
      <div className="row-between">
        <button type="button" onClick={onEdit}><Pencil size={16} />Modifier</button>
        <button type="button" className="ghost" onClick={onDuplicate}><Copy size={16} />Dupliquer</button>
      </div>
    </section>
  );
}

export default function ProgramsTab() {
  const t = useTraining();
  const [editing, setEditing] = useState(() => sessionStorage.getItem("tr-edit"));
  const [creating, setCreating] = useState(false);
  const [showArchives, setShowArchives] = useState(false);
  const { programs, counts } = useMemo(() => {
    const counts = new Map();
    for (const w of all("workout")) if (w.program_id) counts.set(w.program_id, (counts.get(w.program_id) || 0) + 1);
    return { programs: all("program").sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)), counts };
  }, [t.version]);

  const edit = (id) => {
    if (id) sessionStorage.setItem("tr-edit", id); else sessionStorage.removeItem("tr-edit");
    setEditing(id);
  };

  if (editing && get("program", editing)) return <ProgramEditor key={editing} programId={editing} onDone={() => edit(null)} />;
  if (!t.ready) return <div className="sk sk-block" />;

  const active = programs.find((p) => p.status === "active");
  const drafts = programs.filter((p) => p.status === "draft");
  const archived = programs.filter((p) => p.status === "archived");

  const reactivate = async (p) => {
    if (!window.confirm(`Réactiver « ${p.name} » ?${active ? ` « ${active.name} » sera archivé.` : ""}`)) return;
    await save("program", p.id, { ...p, status: "active", activated_at: Date.now(), archived_at: null });
    if (active) await save("program", active.id, { ...active, status: "archived", archived_at: Date.now() });
  };

  return (
    <div className="stack gap-l">
      {active
        ? <ProgramCard program={active} onEdit={() => edit(active.id)} onDuplicate={() => duplicateProgram(active).then(edit)} workoutsCount={counts.get(active.id) || 0} />
        : <section className="card"><Empty icon={ClipboardList} title="Aucun programme actif">Crée-en un, pars d'un modèle, ou réactive une archive.</Empty></section>}

      <button type="button" className="big" onClick={() => setCreating(true)}><Plus size={20} />Nouveau programme</button>

      {drafts.length > 0 && (
        <section className="card">
          <div className="card-head"><h2><Pencil size={18} aria-hidden="true" />Brouillons</h2></div>
          <ul className="list">
            {drafts.map((p) => (
              <li key={p.id}>
                <button type="button" className="row-btn" onClick={() => edit(p.id)}>
                  <span className="stack"><strong>{p.name || "Sans nom"}</strong>
                    <span className="muted small">{p.sessions.length} séances · modifié le {fmtDayMonth(isoDay(new Date(p.updated_at)))}</span></span>
                  <ChevronRight size={18} className="muted" />
                </button>
                <button type="button" className="ghost icon danger" aria-label={`Supprimer le brouillon ${p.name}`}
                  onClick={() => window.confirm(`Supprimer le brouillon « ${p.name || "Sans nom"} » ?`) && remove("program", p.id)}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {archived.length > 0 && (
        <section className="card">
          <button type="button" className="row-btn" onClick={() => setShowArchives(!showArchives)} aria-expanded={showArchives}>
            <h2><Archive size={18} aria-hidden="true" />Archives ({archived.length})</h2>
            <ChevronRight size={18} className={`muted chev ${showArchives ? "open" : ""}`} />
          </button>
          {showArchives && (
            <ul className="list">
              {archived.map((p) => (
                <li key={p.id}>
                  <span className="stack grow"><strong>{p.name}</strong>
                    <span className="muted small">{counts.get(p.id) || 0} séances faites{p.archived_at ? ` · archivé le ${fmtDayMonth(isoDay(new Date(p.archived_at)))}` : ""}</span></span>
                  <button type="button" className="ghost icon" aria-label={`Dupliquer ${p.name}`} onClick={() => duplicateProgram(p).then(edit)}><Copy size={16} /></button>
                  <button type="button" className="ghost icon" aria-label={`Réactiver ${p.name}`} onClick={() => reactivate(p)}><RotateCcw size={16} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {creating && <NewProgramSheet programs={programs} onCreated={edit} onClose={() => setCreating(false)} />}
    </div>
  );
}
