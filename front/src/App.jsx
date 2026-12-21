import { Briefcase, Dumbbell, HeartPulse, House, Mountain, Newspaper, Wallet } from "lucide-react";
import { useHashTab } from "./hooks";
import Home from "./pages/Home.jsx";
import Sport from "./pages/Sport.jsx";
import Business from "./pages/Business.jsx";
import Finances from "./pages/Finances.jsx";
import Training from "./pages/Training.jsx";
import Veille from "./pages/Veille.jsx";
import DayTheme from "./components/DayTheme.jsx";
import { start as startTraining, useTraining } from "./training/store.js";
import { SyncBadge } from "./training/ui.jsx";
import PrivacyToggle from "./components/PrivacyToggle.jsx";

// Charge la copie locale de l'entraînement et la synchronise dès l'ouverture de
// l'app (programme actif et dernières perfs prêts avant d'arriver à la salle)
startTraining();

const TABS = [
  { id: "home", label: "Accueil", Icon: House, Page: Home },
  { id: "sport", label: "Santé", Icon: HeartPulse, Page: Sport },
  { id: "training", label: "Entraînement", short: "Muscu", Icon: Dumbbell, Page: Training },
  { id: "business", label: "Business", Icon: Briefcase, Page: Business },
  { id: "finances", label: "Finances", Icon: Wallet, Page: Finances },
  { id: "veille", label: "Veille", Icon: Newspaper, Page: Veille },
];

const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function NavLinks({ current, iconSize, compact = false }) {
  const { pending } = useTraining();
  return TABS.map(({ id, label, short, Icon }) => (
    <a key={id} href={`#${id}`} className={id === current ? "on" : ""} aria-current={id === current ? "page" : undefined}>
      <span className="nav-icon">
        <Icon size={iconSize} aria-hidden="true" />
        {id === "training" && pending > 0 && <span className="nav-dot" aria-label={`${pending} saisies non synchronisées`}>{pending}</span>}
      </span>
      {compact && short ? short : label}
    </a>
  ));
}

export default function App() {
  const tab = useHashTab("home").split("/")[0]; // #training/suivi -> training
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const { Page } = current;

  return (
    <div className="shell">
      <nav className="rail" aria-label="Sections">
        <div className="brand"><Mountain size={22} aria-hidden="true" />Homelab</div>
        <NavLinks current={current.id} iconSize={19} />
        <div className="rail-foot"><DayTheme /><br />Servi par l'OptiPlex via Tailscale</div>
      </nav>

      <main className="app">
        {current.id !== "home" && (
          <header className="header">
            <div>
              <h1>{current.label}</h1>
              <p className="date">{today} <DayTheme /></p>
            </div>
            {current.id === "training" && <SyncBadge />}
            {current.id === "finances" && <PrivacyToggle withLabel />}
          </header>
        )}
        <Page key={current.id} />
      </main>

      <nav className="tabs-bottom" aria-label="Sections">
        <NavLinks current={current.id} iconSize={22} compact />
      </nav>
    </div>
  );
}
