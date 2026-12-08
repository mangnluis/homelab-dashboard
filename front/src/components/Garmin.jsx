import { fmtNum } from "../format";

/** Tuiles du jour : pas, sommeil, FC repos, Body Battery. */
export default function GarminToday({ day }) {
  if (!day) {
    return (
      <p className="muted small">
        Pas de données Garmin aujourd'hui. Si ce n'est pas encore fait, lance <code>garmin-login.cmd</code> à la racine du repo.
      </p>
    );
  }
  return (
    <div className="tiles">
      <div className="tile"><span>Pas</span><strong>{fmtNum(day.steps)}</strong></div>
      <div className="tile"><span>Sommeil</span><strong>{fmtNum(day.sleep_hours, " h")}</strong></div>
      <div className="tile"><span>FC repos</span><strong>{fmtNum(day.resting_hr)}</strong></div>
      <div className="tile"><span>Body Battery</span><strong>{fmtNum(day.body_battery_current ?? day.body_battery_max)}</strong></div>
    </div>
  );
}
