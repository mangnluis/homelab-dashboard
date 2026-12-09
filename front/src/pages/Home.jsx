import { Briefcase, ChevronRight, Wallet } from "lucide-react";
import { api } from "../api";
import { useApi } from "../hooks";
import { OWNER_NAME } from "../config";
import Tasks from "../components/Tasks.jsx";
import Projects from "../components/Projects.jsx";
import Contours from "../components/Contours.jsx";
import Ring from "../components/Ring.jsx";
import DayTheme from "../components/DayTheme.jsx";
import { HourStrip, WeatherCard, WeatherIcon } from "../components/Weather.jsx";
import { fmtHours, todayIso } from "../format";
import { useMoney } from "../privacy";
import PrivacyToggle from "../components/PrivacyToggle.jsx";
import CityMap from "../components/CityMap.jsx";

const GYM_TONE = { green: "good", orange: "warning", red: "critical", unknown: "neutral" };

function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Bonne nuit";
  if (h < 12) return "Bonjour";
  if (h < 18) return "Bon après-midi";
  return "Bonsoir";
}

const plural = (n, word) => `${word}${n > 1 ? "s" : ""}`;

/** Le briefing : une lecture rapide de la journée, écrite en phrases. */
function Briefing({ weather }) {
  const opts = { refreshMinutes: 5 };
  const sport = useApi(() => api.sportSummary(), [], opts).data;
  const health = useApi(() => api.sportHealth(), [], opts).data;
  const leads = useApi(() => api.leadStats(), [], opts).data;
  const tasks = useApi(() => api.listTasks(), [], opts).data;

  const date = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const readiness = health?.readiness;
  const lastNight = health?.sleep?.last;
  const todo = tasks ? tasks.filter((t) => !t.done).length : null;
  const gymTone = sport ? GYM_TONE[sport.readiness.level] : "neutral";

  const lines = [];
  if (weather) {
    // « 12°, couvert, pluie probable vers 18 h. » : la température en chiffre large
    const [temp, ...rest] = weather.summary.split(", ");
    lines.push(temp.endsWith("°")
      ? <><WeatherIcon icon={weather.current.icon} isDay={weather.current.is_day} size={22} /> <span className="brief-num">{temp}</span>, {rest.join(", ")}</>
      : <>{weather.summary}</>);
  }
  // Séance de salle « prévue » ce soir : objectif de la semaine pas atteint, pas
  // encore de séance aujourd'hui, et la forme ne demande pas de repos
  const gymPlanned = sport && !sport.gym_today && sport.gym_this_week < sport.goal && sport.readiness.level !== "red";
  if (weather?.evening_rain && gymPlanned) {
    const r = weather.evening_rain;
    lines.push(<>Pluie probable vers <span className="brief-num ink-warning">{r.hour} h</span> ({r.precip_prob} %) : prévois de quoi te couvrir pour la salle.</>);
  }
  if (readiness?.available) {
    lines.push(<>Forme <span className={`brief-num ink-${readiness.tone}`}>{readiness.score}</span> sur 100, {readiness.level.toLowerCase()}.</>);
  }
  if (lastNight && lastNight.day === todayIso() && lastNight.hours) {
    lines.push(<>Nuit de <span className="brief-num">{fmtHours(lastNight.hours)}</span>{lastNight.score ? `, score ${lastNight.score}` : ""}.</>);
  }
  if (sport) {
    lines.push(<>Salle ce soir : <span className={`brief-num ink-${gymTone}`}>{sport.readiness.label.toLowerCase()}</span>.</>);
    lines.push(<><span className="brief-num">{sport.gym_this_week}</span> {plural(sport.gym_this_week, "séance")} sur {sport.goal} cette semaine{sport.streak_weeks > 1 ? `, série de ${sport.streak_weeks} semaines` : ""}.</>);
  }
  if (todo !== null) {
    lines.push(todo
      ? <><span className="brief-num">{todo}</span> {plural(todo, "tâche")} à faire.</>
      : <>Aucune tâche en attente.</>);
  }
  if (leads?.due) {
    lines.push(<><span className="brief-num ink-warning">{leads.due}</span> {plural(leads.due, "action")} business à traiter.</>);
  }

  const ring = readiness?.available
    ? { value: readiness.score, max: 100, tone: readiness.tone, top: readiness.score, unit: "forme", caption: readiness.level }
    : sport
      ? { value: sport.gym_this_week, max: sport.goal, tone: "accent", top: `${sport.gym_this_week}/${sport.goal}`, unit: "séances", caption: "cette semaine" }
      : null;

  return (
    <section className="brief" aria-label="Briefing du jour">
      <Contours />
      <div className="brief-text">
        <p className="brief-hello">{greeting()} {OWNER_NAME}, {date}. <DayTheme /></p>
        {lines.length ? (
          <ul className="brief-lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        ) : (
          <ul className="brief-lines" aria-busy="true"><li className="muted">Lecture de ta journée…</li></ul>
        )}
      </div>
      {ring && (
        <a href="#sport" className="brief-side" style={{ color: "inherit", textDecoration: "none" }}>
          <Ring value={ring.value} max={ring.max} tone={ring.tone} label={`${ring.unit} ${ring.top}`}>
            <div>
              <div className="ring-score">{ring.top}</div>
              <div className="ring-unit">{ring.unit}</div>
            </div>
          </Ring>
          <div className="caption">
            <strong>{ring.caption}</strong>
            <span className="muted small">Voir la santé</span>
          </div>
        </a>
      )}
    </section>
  );
}

function BusinessGlance() {
  const { data } = useApi(() => api.leadStats(), [], { refreshMinutes: 5 });
  return (
    <a href="#business" className="card card-link">
      <div className="card-head">
        <h2><Briefcase size={18} aria-hidden="true" />Business</h2>
        <ChevronRight size={18} className="muted" aria-hidden="true" />
      </div>
      {data ? (
        <div className="tiles">
          <div className="tile"><span>Leads actifs</span>
            <strong>{data.total - (data.by_status.won || 0) - (data.by_status.lost || 0)}</strong></div>
          <div className="tile"><span>Actions dues</span>
            <strong className={data.due ? "late" : ""}>{data.due}</strong></div>
        </div>
      ) : <div className="sk sk-block" />}
    </a>
  );
}

function FinanceGlance() {
  const { data } = useApi(() => api.financeSummary(), [], { refreshMinutes: 15 });
  const money = useMoney();
  if (!data || !data.months.length) return null;
  // Pas une seule grande ancre : le bouton œil ne peut pas être dans un lien
  return (
    <section className="card card-link">
      <div className="card-head">
        <h2><a href="#finances" className="head-link"><Wallet size={18} aria-hidden="true" />Finances</a></h2>
        <div className="row-end">
          <PrivacyToggle />
          <a href="#finances" className="muted" aria-label="Ouvrir Finances"><ChevronRight size={18} aria-hidden="true" /></a>
        </div>
      </div>
      <a href="#finances" className="tiles tiles-link" tabIndex={-1}>
        <div className="tile"><span>Patrimoine</span><strong>{money(data.latest_total)}</strong></div>
        <div className="tile">
          <span>Épargne par mois</span><strong>{money(data.monthly_saving)}</strong>
          <span className="small">{{ accounts: "par compte", planned: "prévue", measured: "mesurée", simulated: "simulée", none: "à indiquer" }[data.saving_source]}</span>
        </div>
      </a>
    </section>
  );
}

export default function Home() {
  const weather = useApi(() => api.weather(), [], { refreshMinutes: 15 });
  return (
    <div className="home">
      <CityMap />
      <div className="home-main">
        <Briefing weather={weather.data} />
        <HourStrip weather={weather.data} />
        <div className="grid">
          <WeatherCard weather={weather.data} error={weather.error} />
          <Tasks />
          <BusinessGlance />
          <Projects />
          <FinanceGlance />
        </div>
      </div>
    </div>
  );
}
