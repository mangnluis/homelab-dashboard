import { useEffect, useState } from "react";
import { api } from "../api";

const fmt = (v, suffix = "") => (v === null || v === undefined ? "—" : `${v}${suffix}`);

export default function Garmin() {
  const [days, setDays] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.garminDaily(14).then(setDays).catch((e) => setError(e.message));
  }, []);

  const last = days[days.length - 1];
  const maxSteps = Math.max(1, ...days.map((d) => d.steps || 0));

  return (
    <section className="card">
      <div className="card-head">
        <h2>Garmin</h2>
        {last && <span className="muted small">{last.day}</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {!last && !error && (
        <p className="muted">Pas encore de données. Renseigne GARMIN_EMAIL / GARMIN_PASSWORD dans .env.</p>
      )}
      {last && (
        <>
          <div className="tiles">
            <div className="tile"><span>Pas</span><strong>{fmt(last.steps)}</strong></div>
            <div className="tile"><span>Sommeil</span><strong>{fmt(last.sleep_hours, " h")}</strong></div>
            <div className="tile"><span>FC repos</span><strong>{fmt(last.resting_hr)}</strong></div>
            <div className="tile"><span>Body Battery</span><strong>{fmt(last.body_battery_max)}</strong></div>
          </div>
          <div className="bars" aria-label="Pas sur 14 jours">
            {days.map((d) => (
              <div
                key={d.day}
                className="bar"
                title={`${d.day} : ${fmt(d.steps)} pas`}
                style={{ height: `${((d.steps || 0) / maxSteps) * 100}%` }}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
