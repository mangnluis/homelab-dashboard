import Tasks from "./components/Tasks.jsx";
import Garmin from "./components/Garmin.jsx";
import Projects from "./components/Projects.jsx";

const today = new Date().toLocaleDateString("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export default function App() {
  return (
    <main className="app">
      <header className="header">
        <h1>Homelab</h1>
        <p className="muted">{today}</p>
      </header>
      <div className="grid">
        <Tasks />
        <Garmin />
        <Projects />
      </div>
    </main>
  );
}
