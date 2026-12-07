import { useHashTab } from "./hooks";
import Home from "./pages/Home.jsx";
import Sport from "./pages/Sport.jsx";
import Business from "./pages/Business.jsx";
import Finances from "./pages/Finances.jsx";

const TABS = [
  { id: "home", label: "Accueil", icon: "⌂", Page: Home },
  { id: "sport", label: "Santé", icon: "♥", Page: Sport },
  { id: "business", label: "Business", icon: "◆", Page: Business },
  { id: "finances", label: "Finances", icon: "€", Page: Finances },
];

const today = new Date().toLocaleDateString("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export default function App() {
  const tab = useHashTab("home");
  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const { Page } = current;

  return (
    <>
      <main className="app">
        <header className="header">
          <div>
            <h1>{current.id === "home" ? "Homelab" : current.label}</h1>
            <p className="muted">{today}</p>
          </div>
          <nav className="tabs-top" aria-label="Sections">
            {TABS.map((t) => (
              <a key={t.id} href={`#${t.id}`} className={t.id === current.id ? "on" : ""}>{t.label}</a>
            ))}
          </nav>
        </header>
        <Page key={current.id} />
      </main>
      <nav className="tabs-bottom" aria-label="Sections">
        {TABS.map((t) => (
          <a key={t.id} href={`#${t.id}`} className={t.id === current.id ? "on" : ""}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </a>
        ))}
      </nav>
    </>
  );
}
