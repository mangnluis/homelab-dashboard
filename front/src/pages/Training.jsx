import { useEffect, useState } from "react";
import { ClipboardList, Dumbbell, LineChart, NotebookTabs, X } from "lucide-react";
import SessionTab from "../training/Session.jsx";
import ProgressTab from "../training/Progress.jsx";
import TrackingTab from "../training/Tracking.jsx";
import ProgramsTab from "../training/Programs.jsx";
import { SyncBadge } from "../training/ui.jsx";
import { dismissRejected, useTraining } from "../training/store.js";
import "../training/training.css";

const SUBTABS = [
  { id: "seance", label: "Séance", Icon: Dumbbell, Tab: SessionTab },
  { id: "progression", label: "Progression", Icon: LineChart, Tab: ProgressTab },
  { id: "suivi", label: "Suivi", Icon: NotebookTabs, Tab: TrackingTab },
  { id: "programmes", label: "Programmes", Icon: ClipboardList, Tab: ProgramsTab },
];

/** Sous-onglet dans l'URL : #training/suivi */
function useSubTab() {
  const read = () => window.location.hash.split("/")[1] || "seance";
  const [sub, setSub] = useState(read);
  useEffect(() => {
    const onChange = () => setSub(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return sub;
}

export default function Training() {
  const sub = useSubTab();
  const t = useTraining();
  const current = SUBTABS.find((s) => s.id === sub) || SUBTABS[0];
  const { Tab } = current;

  return (
    <div className="training">
      <div className="subtabs-wrap">
        <nav className="subtabs" aria-label="Entraînement">
          {SUBTABS.map(({ id, label, Icon }) => (
            <a key={id} href={`#training/${id}`} className={id === current.id ? "on" : ""} aria-current={id === current.id ? "page" : undefined}>
              <Icon size={16} aria-hidden="true" />{label}
            </a>
          ))}
        </nav>
        <SyncBadge />
      </div>
      {t.rejected.length > 0 && (
        <div className="error row-between" role="alert">
          <span>{t.rejected.length} saisie(s) refusée(s) par le serveur : {t.rejected[t.rejected.length - 1].reason}</span>
          <button type="button" className="ghost icon" onClick={dismissRejected} aria-label="Masquer"><X size={16} /></button>
        </div>
      )}
      <div className="subtab-body" key={current.id}><Tab /></div>
    </div>
  );
}
