import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtClock, fmtDateTime, fmtDay, fmtDuration, fmtHours, fmtNum, fmtPace, fmtSyncTime } from "../format";
import { BarChart, LineChart, ProgressBar, SegmentBar, SleepClock, StackedBars, YearCalendar } from "../components/charts.jsx";
import GarminToday from "../components/Garmin.jsx";
import Ring from "../components/Ring.jsx";
import { SkeletonGrid } from "../components/Skeleton.jsx";
import {
  Activity, BedDouble, CalendarDays, Clock, Dumbbell, Footprints, Gauge, HeartPulse, Lightbulb, ListChecks, Mountain,
  RefreshCw, Timer,
} from "lucide-react";

// Rampes ordinales (une teinte, clair = plus intense sur fond sombre) — validées
// Couleurs : rampes ordinales validées, définies par thème dans styles.css
const SLEEP_SERIES = [
  { name: "Profond", color: "var(--sl-deep)" },
  { name: "Léger", color: "var(--sl-light)" },
  { name: "Paradoxal", color: "var(--sl-rem)" },
  { name: "Éveillé", color: "var(--sl-awake)" },
];
const ZONE_SERIES = [1, 2, 3, 4, 5].map((z) => ({ name: `Z${z}`, color: `var(--z${z})` }));

const Title = ({ icon: Icon, children }) => <h2><Icon size={18} aria-hidden="true" />{children}</h2>;

const TONE_ICON = { good: "✓", warning: "!", critical: "✕", info: "i", neutral: "?" };
const READINESS = {
  green: { icon: "✓", tone: "good" },
  orange: { icon: "!", tone: "warning" },
  red: { icon: "✕", tone: "critical" },
  unknown: { icon: "?", tone: "neutral" },
};
const ACTIVITY_LABELS = {
  strength_training: "Muscu", fitness_equipment: "Salle", indoor_cardio: "Cardio", hiit: "HIIT",
  hiking: "Rando", walking: "Marche", running: "Course", trail_running: "Trail",
  treadmill_running: "Tapis", cycling: "Vélo",
};

// ------------------------------------------------------------------ petits composants
function Status({ tone, children }) {
  return (
    <div className={`status status-${tone}`}>
      <span className="status-icon" aria-hidden="true">{TONE_ICON[tone] || "?"}</span>
      <strong>{children}</strong>
    </div>
  );
}

function Tile({ label, value, sub }) {
  return (
    <div className="tile">
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <span className="small">{sub}</span>}
    </div>
  );
}

export function ReadinessBadge({ readiness }) {
  const r = READINESS[readiness.level];
  return <Status tone={r.tone}>{readiness.label}</Status>;
}

export function GymProgress({ done, goal }) {
  return (
    <div className="gym-progress">
      <strong className="hero-number">{done}<span className="muted"> / {goal}</span></strong>
      <div className="pips" aria-label={`${done} séances sur ${goal}`}>
        {Array.from({ length: goal }, (_, i) => <span key={i} className={`pip ${i < done ? "on" : ""}`} />)}
      </div>
    </div>
  );
}

const signed = (v, unit = "") => (v > 0 ? `+${fmtNum(v)}${unit}` : `${fmtNum(v)}${unit}`);

// ------------------------------------------------------------------ sections

/** "Calculé au réveil, 07:15" ou "Mis à jour à 18:40, au réveil : 100" */
function ReadinessTime({ readiness: r }) {
  if (!r.at) return null;
  if (r.from_wake) return <span className="muted small">Calculé au réveil, {fmtClock(r.at)}</span>;
  return (
    <span className="muted small">
      Mis à jour à {fmtClock(r.at)}{r.wake_score != null ? `, au réveil : ${r.wake_score}` : ""}
    </span>
  );
}

function FormCard({ readiness, gym, today }) {
  return (
    <section className="card">
      <div className="card-head"><Title icon={Gauge}>Forme du jour</Title></div>
      {readiness.available ? (
        <>
          <div className="row-between">
            <Ring value={readiness.score} tone={readiness.tone} size={112} stroke={9} label={`Training Readiness ${readiness.score} sur 100`}>
              <div>
                <div className="ring-score">{readiness.score}</div>
                <div className="ring-unit">sur 100</div>
              </div>
            </Ring>
            <div className="stack grow" style={{ alignItems: "flex-end", textAlign: "right" }}>
              <Status tone={readiness.tone}>{readiness.level}</Status>
              <span className="muted small">Training Readiness{readiness.feedback ? `, ${readiness.feedback.toLowerCase()}` : ""}</span>
              {readiness.recovery_hours ? <span className="muted small">Récupération restante : {readiness.recovery_hours} h</span> : null}
              <ReadinessTime readiness={readiness} />
            </div>
          </div>
          <div className="factors">
            {readiness.factors.map((f) => (
              <div key={f.label} className="factor">
                <span className="small">{f.label}</span>
                <ProgressBar value={f.pct / 100} tone={f.pct >= 70 ? "good" : f.pct >= 40 ? "warning" : "critical"} />
                <span className="small muted">{f.pct} %</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="muted small">Training Readiness pas encore calculée aujourd'hui (elle arrive après le réveil).</p>
      )}
      <div className="divider" />
      <p className="small muted">Salle ce soir ?</p>
      <ReadinessBadge readiness={gym} />
      <GarminToday day={today} />
    </section>
  );
}

function InsightsCard({ insights }) {
  return (
    <section className="card">
      <div className="card-head"><Title icon={Lightbulb}>À retenir</Title></div>
      {insights.length === 0 && <p className="muted">Rien à signaler, tout est dans tes moyennes.</p>}
      <ul className="insights">
        {insights.map((i) => (
          <li key={i.text} className={`insight insight-${i.tone}`}>
            <span className="status-icon" aria-hidden="true">{TONE_ICON[i.tone]}</span>
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SleepCard({ sleep }) {
  if (!sleep.last) return null;
  const eff = sleep.evening_effect;
  return (
    <section className="card">
      <div className="card-head"><Title icon={BedDouble}>Sommeil</Title><span className="muted small">nuit du {fmtDay(sleep.last.day)}</span></div>
      <div className="tiles three">
        <Tile label="Score" value={sleep.last.score ?? "—"} sub={sleep.score_avg_7 ? `moy. 7 j : ${sleep.score_avg_7}` : null} />
        <Tile label="Durée" value={fmtHours(sleep.last.hours)} sub={`moy. 7 j : ${fmtHours(sleep.avg_7)}`} />
        <Tile label="Coucher moyen" value={sleep.bedtime_avg || "—"}
          sub={sleep.bedtime_regularity_min != null ? `±${sleep.bedtime_regularity_min} min` : null} />
      </div>
      <StackedBars
        data={sleep.nights.map((n) => ({ key: n.day, label: `Nuit du ${fmtDay(n.day)}${n.score ? `, score ${n.score}` : ""}`, values: [n.deep, n.light, n.rem, n.awake] }))}
        series={SLEEP_SERIES}
        format={fmtHours}
      />
      <ul className="facts">
        <li>Moyenne 30 j : <strong>{fmtHours(sleep.avg_30)}</strong> / objectif {sleep.goal_h} h</li>
        {sleep.debt_7d_h != null && (
          <li>{sleep.debt_7d_h > 0 ? "Dette" : "Avance"} sur 7 j : <strong>{fmtHours(Math.abs(sleep.debt_7d_h))}</strong></li>
        )}
        {eff.n_after >= 3 && eff.n_other >= 3 && (
          <li>Score après une séance le soir : <strong>{eff.after_evening}</strong> vs <strong>{eff.other}</strong> les autres nuits</li>
        )}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ calendrier annuel
const CAL_VIEWS = [
  { id: "readiness", label: "Forme" },
  { id: "gym", label: "Salle" },
];

function YearCard({ refreshKey }) {
  const [metric, setMetric] = useState("readiness");
  const { data, error } = useApi(() => api.sportCalendar(metric), [metric, refreshKey]);
  const levelLabel = (lv) => data?.legend.find((l) => l.level === lv)?.label;
  const describe = (d) => {
    if (metric === "gym") return d.value ? `${d.value} activité${d.value > 1 ? "s" : ""} de salle` : "pas de salle";
    return d.value == null ? "pas de score" : `forme ${d.value}, ${levelLabel(d.level)?.toLowerCase()}`;
  };
  const first = metric === "readiness" ? data?.days.find((d) => d.value != null) : null;
  const hint = metric === "readiness" && data && data.data_days < 300
    ? `${first ? `Scores connus depuis le ${fmtDay(first.day)}. ` : ""}Le worker remonte l'historique Garmin jusqu'à 12 mois, environ 3 mois par heure (les jours sans montre restent vides).`
    : null;

  return (
    <section className="card span-2">
      <div className="card-head">
        <Title icon={CalendarDays}>Mon année</Title>
        <div className="segmented" role="group" aria-label="Vue du calendrier">
          {CAL_VIEWS.map((v) => (
            <button key={v.id} type="button" className={metric === v.id ? "on" : ""} aria-pressed={metric === v.id}
              onClick={() => setMetric(v.id)}>{v.label}</button>
          ))}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {data && data.metric === metric ? (
        <>
          <div className="tiles three">
            <Tile label="Série en cours" value={`${data.current_streak} j`} sub={data.streak_label} />
            <Tile label="Meilleure série" value={`${data.best_streak} j`}
              sub={data.best_streak_end ? `jusqu'au ${fmtDay(data.best_streak_end)}` : "sur 12 mois"} />
            <Tile label={metric === "gym" ? "Jours de salle" : "Jours en forme"} value={data.hit_days}
              sub={metric === "gym" ? "sur 12 mois" : `sur ${data.data_days} jours mesurés`} />
          </div>
          <div className={`metric-${metric}`}>
            <YearCalendar days={data.days} legend={data.legend} describe={describe}
              label={metric === "gym" ? "Jours de salle sur 12 mois" : "Training Readiness quotidienne sur 12 mois"} />
          </div>
          {hint && <p className="muted small">{hint}</p>}
        </>
      ) : !error && <div className="sk sk-block" />}
    </section>
  );
}

// ------------------------------------------------------------------ horloge du sommeil
function SleepClockCard({ refreshKey }) {
  const { data, error } = useApi(() => api.sleepClock(), [refreshKey]);
  if (error) return <section className="card"><p className="error">{error}</p></section>;
  if (!data) return null;
  const byDay = Object.fromEntries(data.nights.map((n) => [n.day, n]));
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    rows.push({ day: iso, short: fmtDay(iso), night: byDay[iso] });
  }
  const describe = (r) => r.night
    ? <><span className="muted">Nuit du {fmtDay(r.day)}</span> <strong>{fmtClock(r.night.start)} → {fmtClock(r.night.end)}</strong>
        <span className="muted">, {fmtHours(r.night.hours)}{r.night.score != null ? `, score ${r.night.score}` : ", pas de score"}</span></>
    : <span className="muted">Nuit du {fmtDay(r.day)} : pas de mesure</span>;

  return (
    <section className="card">
      <div className="card-head">
        <Title icon={Clock}>Horloge du sommeil</Title>
        <span className="muted small">30 nuits</span>
      </div>
      {data.nights.length === 0 ? (
        <p className="muted small">Pas encore de nuit avec heure de coucher et de lever (porte la montre la nuit).</p>
      ) : (
        <>
          <ul className="legend">
            {data.levels.map((l) => (
              <li key={l.level}><span className={`swatch cal-swatch lv-${l.level}`} />{l.label}</li>
            ))}
            <li><span className="swatch target-swatch" />Cible {data.target.bed}–{data.target.wake}</li>
            <li><span className="median-swatch" />Coucher médian</li>
          </ul>
          <SleepClock rows={rows} span={data.axis_span_min} target={data.target} median={data.median_bed_min}
            medianLabel={data.median_bed} describe={describe}
            label={`Heures de coucher et de lever sur 30 nuits, coucher médian ${data.median_bed || "inconnu"}`} />
          <p className="muted small">Couleur = score de sommeil, barre creuse = nuit sans score.</p>
        </>
      )}
    </section>
  );
}

function RecoveryCard({ recovery }) {
  const lastBB = recovery.body_battery[recovery.body_battery.length - 1];
  return (
    <section className="card">
      <div className="card-head">
        <Title icon={HeartPulse}>Récupération</Title>
        {recovery.hrv_status && <span className="tag">VFC {recovery.hrv_status.toLowerCase()}</span>}
      </div>
      {recovery.hrv.length > 0 && (
        <>
          <p className="small muted">VFC nocturne (ms), zone bleue = ta plage habituelle</p>
          <LineChart
            points={recovery.hrv.map((h) => ({ x: h.day, y: h.value, low: h.low, high: h.high }))}
            zeroBased={false} height={170} ariaLabel="VFC nocturne sur 30 jours"
            format={(v) => `${Math.round(v)} ms`} formatX={fmtDay} formatTick={(v) => Math.round(v)}
          />
        </>
      )}
      {recovery.rhr.length > 0 && (
        <>
          <p className="small muted">FC au repos (bpm), moyenne 30 j : {fmtNum(recovery.rhr_avg_30)}</p>
          <LineChart
            points={recovery.rhr.map((r) => ({ x: r.day, y: r.value }))}
            refs={recovery.rhr_avg_30 ? [{ y: recovery.rhr_avg_30, label: "moy." }] : []}
            zeroBased={false} height={140} ariaLabel="FC au repos sur 30 jours"
            format={(v) => `${Math.round(v)} bpm`} formatX={fmtDay} formatTick={(v) => Math.round(v)}
          />
        </>
      )}
      <div className="tiles">
        <Tile label="Body Battery" value={fmtNum(lastBB?.current ?? lastBB?.high)}
          sub={lastBB ? `max ${fmtNum(lastBB.high)}, min ${fmtNum(lastBB.low)}` : null} />
        <Tile label="Rechargé / dépensé" value={lastBB ? `+${fmtNum(lastBB.charged)} / −${fmtNum(lastBB.drained)}` : "—"} />
        <Tile label="SpO2 nuit (7 j)" value={fmtNum(recovery.spo2_avg_7, " %")} />
        <Tile label="Respiration (7 j)" value={fmtNum(recovery.respiration_avg_7, " /min")} sub={`stress moy. ${fmtNum(recovery.stress_avg_7)}`} />
      </div>
    </section>
  );
}

function acwrTone(acwr) {
  if (acwr == null) return ["neutral", "—", null];
  if (acwr > 1.5) return ["critical", "Trop élevé", "Charge bien au-dessus de ton habitude : risque de blessure"];
  if (acwr > 1.3) return ["warning", "Élevé", "Charge en forte hausse par rapport à ton habitude"];
  if (acwr < 0.8) return ["info", "Faible", "Charge sous ton habitude : tu peux en remettre"];
  return ["good", "Optimal", "Charge dans la zone optimale (ratio 0,8 à 1,3)"];
}

function LoadCard({ load }) {
  const [tone, label, message] = acwrTone(load.acwr);
  return (
    <section className="card">
      <div className="card-head">
        <Title icon={Activity}>Charge d'entraînement</Title>
        {load.status && <span className="tag">{load.status}</span>}
      </div>
      <div className="tiles three">
        <Tile label="Charge aiguë (7 j)" value={fmtNum(load.acute)} />
        <Tile label="Charge chronique" value={fmtNum(load.chronic)} />
        <Tile label="Ratio aigu/chronique" value={fmtNum(load.acwr)} sub={label} />
      </div>
      {message && <Status tone={tone}>{message}</Status>}
      <p className="small muted">Charge par semaine (somme des activités)</p>
      <BarChart
        data={load.weeks.map((w, i) => ({ key: w.week_start, label: `Semaine du ${fmtDay(w.week_start)}, ${w.minutes} min`, value: w.load, highlight: i === load.weeks.length - 1 }))}
        format={(v) => `charge ${fmtNum(v)}`}
        label="Charge d'entraînement par semaine"
      />
      <p className="small muted">Temps par zone cardio cette semaine</p>
      <SegmentBar values={load.zones_week_min} series={ZONE_SERIES} format={(v) => `${v} min`} />
      {load.recent_effects.length > 0 && (
        <ul className="list compact">
          {load.recent_effects.map((e, i) => (
            <li key={i}>
              <div className="stack">
                <span>{e.name}</span>
                <span className="muted small">{fmtDay(e.day)}{e.label ? `, ${e.label}` : ""}</span>
              </div>
              <span className="small right">Aéro {fmtNum(e.aerobic)}, Anaéro {fmtNum(e.anaerobic)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RunningCard({ running }) {
  const hasData = running.vo2max || running.recent_runs.length || running.race_predictions.length;
  if (!hasData) return null;
  return (
    <section className="card">
      <div className="card-head"><Title icon={Timer}>Course à pied</Title></div>
      <div className="row-between">
        <div className="stack">
          <span className="muted small">VO2 max</span>
          <strong className="hero-number">{fmtNum(running.vo2max)}</strong>
        </div>
        {running.vo2max_delta_30d != null && (
          <Status tone={running.vo2max_delta_30d >= 0 ? "good" : "warning"}>{signed(running.vo2max_delta_30d)} en 30 j</Status>
        )}
      </div>
      {running.vo2max_series.length > 1 && (
        <LineChart
          points={running.vo2max_series.map((v) => ({ x: v.day, y: v.value }))}
          zeroBased={false} height={140} ariaLabel="VO2 max sur 6 mois"
          format={(v) => fmtNum(v)} formatX={fmtDay} formatTick={(v) => fmtNum(v)}
        />
      )}
      {running.race_predictions.length > 0 && (
        <>
          <p className="small muted">Prédictions de course</p>
          <div className="tiles four">
            {running.race_predictions.map((p) => <Tile key={p.label} label={p.label} value={fmtDuration(p.seconds)} />)}
          </div>
        </>
      )}
      <div className="tiles three">
        <Tile label="Endurance score" value={fmtNum(running.endurance_score)} />
        <Tile label="Hill score" value={fmtNum(running.hill_score)} />
        <Tile label="Âge physique" value={fmtNum(running.fitness_age)}
          sub={running.chronological_age ? `âge réel ${fmtNum(running.chronological_age)}` : null} />
      </div>
      <p className="small muted">Km par semaine</p>
      <BarChart
        data={running.weekly_km.map((w, i) => ({ key: w.week_start, label: `Semaine du ${fmtDay(w.week_start)}`, value: w.km, highlight: i === running.weekly_km.length - 1 }))}
        format={(v) => `${fmtNum(v)} km`}
        label="Kilomètres de course par semaine"
      />
      {running.recent_runs.length > 0 && (
        <ul className="list compact">
          {running.recent_runs.map((r, i) => (
            <li key={i}>
              <div className="stack">
                <span>{fmtNum(r.km, " km")}, {fmtPace(r.pace_s_per_km)}</span>
                <span className="muted small">{fmtDay(r.day)}, {r.name}</span>
              </div>
              <span className="small right muted">
                {r.avg_hr ? `${r.avg_hr} bpm` : ""}{r.cadence ? `, ${Math.round(r.cadence)} spm` : ""}
                {r.power ? `, ${Math.round(r.power)} W` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {running.records.length > 0 && (
        <>
          <p className="small muted">Records</p>
          <ul className="list compact">
            {running.records.map((r) => (
              <li key={r.label}>
                <span>{r.label}</span>
                <span className="small">
                  <strong>
                    {r.unit === "time" ? fmtDuration(r.value) : r.unit === "distance" ? fmtNum(r.value / 1000, " km") : fmtNum(r.value)}
                  </strong>
                  {r.date && <span className="muted">, {fmtDay(r.date)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ActivityCard({ activity }) {
  const iw = activity.intensity_week;
  const goal = activity.steps.length ? activity.steps[activity.steps.length - 1].goal : null;
  return (
    <section className="card">
      <div className="card-head"><Title icon={Footprints}>Activité quotidienne</Title></div>
      <p className="small muted">Minutes intensives cette semaine (objectif OMS 150, vigoureuses ×2)</p>
      <div className="row-between">
        <strong>{iw.total} / {iw.goal}</strong>
        <span className="small muted">{iw.moderate} modérées, {iw.vigorous} vigoureuses</span>
      </div>
      <ProgressBar value={iw.total / iw.goal} tone={iw.total >= iw.goal ? "good" : "accent"} />
      <p className="small muted">Pas par jour{goal ? `, objectif ${fmtNum(goal)}` : ""}</p>
      <BarChart
        data={activity.steps.map((s, i) => ({ key: s.day, label: fmtDay(s.day), value: s.value, highlight: i === activity.steps.length - 1 }))}
        goal={goal}
        format={(v) => `${fmtNum(v)} pas`}
        label="Pas sur 14 jours"
      />
      <div className="tiles three">
        <Tile label="Pas / jour (7 j)" value={fmtNum(activity.steps_avg_7)} />
        <Tile label="Étages / jour" value={fmtNum(activity.floors_avg_7)} />
        <Tile label="Kcal actives" value={fmtNum(activity.active_kcal_avg_7)} />
      </div>
    </section>
  );
}

// Le worker synchronise toutes les heures : sans données depuis 3 h, quelque chose bloque
const SYNC_STALE_MS = 3 * 3600_000;
// Au-delà, la montre n'a pas envoyé ses données à Garmin : le bouton n'y peut rien
const DEVICE_STALE_MS = 2 * 3600_000;
const POLL_MS = 2000, POLL_MAX = 90; // suivi de la synchro : 3 min max
const ACTIVE = ["pending", "running"];

const olderThan = (iso, ms) => Boolean(iso) && Date.now() - new Date(iso) > ms;

function SyncBar({ lastSyncAt, deviceSyncAt, onSynced }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { tone, text }
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const sync = async () => {
    setBusy(true);
    setResult(null);
    try {
      let st = await api.requestSync();
      for (let i = 0; i < POLL_MAX && mounted.current && ACTIVE.includes(st.request?.state); i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        st = await api.syncStatus();
      }
      if (!mounted.current) return;
      const { state, message } = st.request || {};
      if (state === "done") {
        await onSynced();
        setResult({ tone: "good", text: "Synchronisé" });
      } else if (state === "error") {
        setResult({ tone: "critical", text: message });
      } else if (state === "expired") {
        setResult({ tone: "critical", text: "Le worker n'a pas répondu : vérifie docker compose ps" });
      } else {
        setResult({ tone: "warning", text: "La synchro prend plus de temps que prévu, réessaie dans une minute" });
      }
    } catch (e) {
      if (mounted.current) setResult({ tone: "critical", text: e.message });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const serverStale = olderThan(lastSyncAt, SYNC_STALE_MS);
  const deviceStale = olderThan(deviceSyncAt, DEVICE_STALE_MS);

  return (
    <div className="sync-bar span-2">
      <button type="button" className="ghost" onClick={sync} disabled={busy} aria-live="polite">
        <RefreshCw size={16} aria-hidden="true" className={busy ? "spin" : ""} />
        {busy ? "Synchronisation…" : "Synchroniser"}
      </button>
      <p className="small muted">
        {lastSyncAt ? <>Données Garmin mises à jour {fmtSyncTime(lastSyncAt)}</> : "En attente de la première synchro Garmin"}
        {deviceSyncAt && <>, montre synchronisée {fmtSyncTime(deviceSyncAt)}</>}
      </p>
      {result && <p className={`small ink-${result.tone}`} role="status">{result.text}</p>}
      {serverStale && !busy && !result && (
        <p className="small ink-warning">La synchro automatique semble bloquée (docker compose logs worker).</p>
      )}
      {deviceStale && !busy && (
        <p className="small muted sync-hint">
          Ta montre n'a rien envoyé depuis {fmtSyncTime(deviceSyncAt).replace(/^aujourd'hui à /, "")} : ouvre
          l'app Garmin Connect sur ton téléphone pour qu'elle se synchronise, puis appuie sur Synchroniser.
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ page
export default function Sport() {
  const summary = useApi(() => api.sportSummary(), [], { refreshMinutes: 5 });
  const health = useApi(() => api.sportHealth(), [], { refreshMinutes: 5 });
  const [refreshKey, setRefreshKey] = useState(0); // recharge calendrier et horloge après une synchro

  const error = summary.error || health.error;
  if (error) return <p className="error">{error}</p>;
  if (!summary.data || !health.data) return <SkeletonGrid cards={6} />;

  const s = summary.data, h = health.data;
  const weeks = s.weeks.map((w, i) => ({
    key: w.week_start, label: `Semaine du ${fmtDay(w.week_start)}`,
    highlight: i === s.weeks.length - 1, gym: w.gym_sessions, elevation: w.elevation_m,
  }));
  const last4 = s.weeks.slice(-4);
  const dPlus4 = last4.reduce((a, w) => a + w.elevation_m, 0);
  const km4 = last4.reduce((a, w) => a + w.hike_km, 0);

  return (
    <div className="grid">
      <SyncBar lastSyncAt={h.last_sync_at} deviceSyncAt={h.device_sync_at}
        onSynced={() => { setRefreshKey((k) => k + 1); return Promise.all([summary.reload(), health.reload()]); }} />
      <FormCard readiness={h.readiness} gym={s.readiness} today={s.today} />
      <InsightsCard insights={h.insights} />
      <YearCard refreshKey={refreshKey} />
      <SleepCard sleep={h.sleep} />
      <SleepClockCard refreshKey={refreshKey} />
      <RecoveryCard recovery={h.recovery} />
      <LoadCard load={h.load} />
      <RunningCard running={h.running} />
      <ActivityCard activity={h.activity} />

      <section className="card">
        <div className="card-head">
          <Title icon={Dumbbell}>Salle cette semaine</Title>
          {s.streak_weeks > 0 && <span className="badge">Série : {s.streak_weeks} sem.</span>}
        </div>
        <GymProgress done={s.gym_this_week} goal={s.goal} />
        <BarChart
          data={weeks.map((w) => ({ ...w, value: w.gym }))}
          goal={s.goal}
          format={(v) => `${v} séance${v > 1 ? "s" : ""}`}
          label="Séances de salle par semaine, 12 dernières semaines"
        />
      </section>

      <section className="card">
        <div className="card-head"><Title icon={Mountain}>Préparation rando</Title></div>
        <div className="tiles">
          <Tile label="D+ sur 4 semaines" value={fmtNum(dPlus4, " m")} />
          <Tile label="Km rando sur 4 sem." value={fmtNum(km4, " km")} />
        </div>
        <BarChart
          data={weeks.map((w) => ({ ...w, value: w.elevation }))}
          format={(v) => `${fmtNum(v)} m D+`}
          label="Dénivelé positif par semaine"
        />
      </section>

      <section className="card">
        <div className="card-head"><Title icon={ListChecks}>Dernières activités</Title></div>
        {s.recent.length === 0 && <p className="muted">Aucune activité synchronisée.</p>}
        <ul className="list compact">
          {s.recent.map((a) => (
            <li key={a.id}>
              <div className="stack">
                <strong>{a.name || ACTIVITY_LABELS[a.type_key] || a.type_key}</strong>
                <span className="muted small">{fmtDateTime(a.start_time)}, {ACTIVITY_LABELS[a.type_key] || a.type_key}</span>
              </div>
              <span className="muted small right">
                {fmtNum(a.duration_min, " min")}
                {a.distance_km ? `, ${fmtNum(a.distance_km, " km")}` : ""}
                {a.elevation_gain_m ? `, ${fmtNum(a.elevation_gain_m, " m D+")}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

    </div>
  );
}
