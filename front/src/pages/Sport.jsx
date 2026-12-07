import { api } from "../api";
import { useApi } from "../hooks";
import { fmtDateTime, fmtDay, fmtNum } from "../format";
import { BarChart } from "../components/charts.jsx";
import GarminToday from "../components/Garmin.jsx";

const READINESS = {
  green: { icon: "✓", tone: "good" },
  orange: { icon: "!", tone: "warning" },
  red: { icon: "✕", tone: "critical" },
  unknown: { icon: "?", tone: "neutral" },
};

const ACTIVITY_LABELS = {
  strength_training: "Muscu",
  fitness_equipment: "Salle",
  indoor_cardio: "Cardio",
  hiit: "HIIT",
  hiking: "Rando",
  walking: "Marche",
  running: "Course",
  trail_running: "Trail",
  cycling: "Vélo",
};

export function ReadinessBadge({ readiness }) {
  const r = READINESS[readiness.level];
  return (
    <div className={`status status-${r.tone}`}>
      <span className="status-icon" aria-hidden="true">{r.icon}</span>
      <strong>{readiness.label}</strong>
    </div>
  );
}

export function GymProgress({ done, goal }) {
  return (
    <div className="gym-progress">
      <strong className="hero-number">{done}<span className="muted"> / {goal}</span></strong>
      <div className="pips" aria-label={`${done} séances sur ${goal}`}>
        {Array.from({ length: goal }, (_, i) => (
          <span key={i} className={`pip ${i < done ? "on" : ""}`} />
        ))}
      </div>
    </div>
  );
}

export default function Sport() {
  const { data, error } = useApi(() => api.sportSummary());

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Chargement…</p>;

  const weeks = data.weeks.map((w, i) => ({
    key: w.week_start,
    label: `Semaine du ${fmtDay(w.week_start)}`,
    highlight: i === data.weeks.length - 1,
    gym: w.gym_sessions,
    elevation: w.elevation_m,
  }));
  const last4 = data.weeks.slice(-4);
  const dPlus4 = last4.reduce((s, w) => s + w.elevation_m, 0);
  const km4 = last4.reduce((s, w) => s + w.hike_km, 0);

  return (
    <div className="grid">
      <section className="card">
        <div className="card-head"><h2>Salle ce soir ?</h2></div>
        <ReadinessBadge readiness={data.readiness} />
        <ul className="reasons">
          {data.readiness.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
        <GarminToday day={data.today} />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Salle cette semaine</h2>
          {data.streak_weeks > 0 && <span className="badge">Série : {data.streak_weeks} sem.</span>}
        </div>
        <GymProgress done={data.gym_this_week} goal={data.goal} />
        <BarChart
          data={weeks.map((w) => ({ ...w, value: w.gym }))}
          goal={data.goal}
          format={(v) => `${v} séance${v > 1 ? "s" : ""}`}
          label="Séances de salle par semaine, 12 dernières semaines"
        />
      </section>

      <section className="card">
        <div className="card-head"><h2>Préparation rando</h2></div>
        <div className="tiles">
          <div className="tile"><span>D+ sur 4 semaines</span><strong>{fmtNum(dPlus4, " m")}</strong></div>
          <div className="tile"><span>Km rando sur 4 sem.</span><strong>{fmtNum(km4, " km")}</strong></div>
        </div>
        <BarChart
          data={weeks.map((w) => ({ ...w, value: w.elevation }))}
          format={(v) => `${fmtNum(v)} m D+`}
          label="Dénivelé positif par semaine"
        />
      </section>

      <section className="card">
        <div className="card-head"><h2>Dernières activités</h2></div>
        {data.recent.length === 0 && <p className="muted">Aucune activité synchronisée.</p>}
        <ul className="list">
          {data.recent.map((a) => (
            <li key={a.id}>
              <div className="stack">
                <strong>{a.name || ACTIVITY_LABELS[a.type_key] || a.type_key}</strong>
                <span className="muted small">
                  {fmtDateTime(a.start_time)} · {ACTIVITY_LABELS[a.type_key] || a.type_key}
                </span>
              </div>
              <span className="muted small right">
                {fmtNum(a.duration_min, " min")}
                {a.distance_km ? ` · ${fmtNum(a.distance_km, " km")}` : ""}
                {a.elevation_gain_m ? ` · ${fmtNum(a.elevation_gain_m, " m D+")}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
