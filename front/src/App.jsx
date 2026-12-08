import { Briefcase, HeartPulse, House, Mountain, Wallet } from "lucide-react";
import { useHashTab } from "./hooks";
import Home from "./pages/Home.jsx";
import Sport from "./pages/Sport.jsx";
import Business from "./pages/Business.jsx";
import Finances from "./pages/Finances.jsx";
import DayTheme from "./components/DayTheme.jsx";

const TABS = [
  { id: "home", label: "Accueil", Icon: House, Page: Home },
  { id: "sport", label: "Santé", Icon: HeartPulse, Page: Sport },
  { id: "business", label: "Business", Icon: Briefcase, Page: Business },
  { id: "finances", label: "Finances", Icon: Wallet, Page: Finances },
];

const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function NavLinks({ current, iconSize }) {
  return TABS.map(({ id, label, Icon }) => (
    <a key={id} href={`#${id}`} className={id === current ? "on" : ""} aria-current={id === current ? "page" : undefined}>
      <Icon size={iconSize} aria-hidden="true" />
      {label}
    </a>
  ));
}

export default function App() {
  const tab = useHashTab("home");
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
          </header>
        )}
        <Page key={current.id} />
      </main>

      <nav className="tabs-bottom" aria-label="Sections">
        <NavLinks current={current.id} iconSize={22} />
      </nav>
    </div>
  );
}
