/**
 * Suivi quotidien : poids, séance, repas libre, notes de 1 à 5, cardio, pas.
 * Saisie du jour en haut, grille de la semaine, puis courbes et moyennes.
 */
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, LineChart as LineIcon, Scale as ScaleIcon, Watch } from "lucide-react";
import { api } from "../api";
import { LineChart } from "../components/charts.jsx";
import { useLandscapePhone } from "../hooks";
import { Chips, Scale, Stepper, YesNo } from "./ui.jsx";
import { all, get, save, useTraining } from "./store.js";
import {
  DAILY_SCORES, WEEKDAYS, addDays, average, fmtDayMonth, fmtKg, fmtShortDay, isoDay, mondayOf, weekRows,
} from "./logic.js";

const fmt1 = (v) => (v == null ? "–" : fmtKg(Math.round(v * 10) / 10));
const fmtSteps = (v) => (v == null ? "–" : v >= 1000 ? `${fmtKg(Math.round(v / 100) / 10)}k` : String(v));

const ROWS = [
  { key: "weight", label: "Poids", fmt: fmt1, avg: true },
  { key: "session_done", label: "Séance", fmt: (v) => (v == null ? "–" : v ? "✓" : "·"), count: true },
  { key: "free_meal", label: "Repas libre", fmt: (v) => (v == null ? "–" : v ? "✓" : "·"), count: true },
  ...DAILY_SCORES.map((s) => ({ key: s.key, label: s.label, fmt: (v) => (v == null ? "–" : v), avg: true, score: true })),
  { key: "cardio_min", label: "Cardio", fmt: (v) => (v == null ? "–" : v), sum: true },
  { key: "steps", label: "Pas", fmt: fmtSteps, avg: true },
];

/** Pas Garmin des 14 derniers jours (si le réseau le permet ; sinon rien). */
function useGarminSteps() {
  const [steps, setSteps] = useState(new Map());
  useEffect(() => {
    let alive = true;
    api.sportHealth()
      .then((h) => alive && setSteps(new Map((h?.activity?.steps || []).map((s) => [String(s.day), s.value]))))
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return steps;
}

function DayEditor({ day, setDay, lastWeight, garminSteps, hadWorkout }) {
  const entry = get("daily", day) || null;
  const update = (field, value) => {
    const base = entry || { day, day_estimated: false, source: "app" };
    save("daily", day, { ...base, day, [field]: value });
  };
  const today = isoDay();
  const garmin = garminSteps.get(day);

  return (
    <section className="card day-editor" aria-label="Saisie du jour">
      <div className="day-nav">
        <button type="button" className="ghost icon" onClick={() => setDay(addDays(day, -1))} aria-label="Jour précédent"><ChevronLeft size={22} /></button>
        <div className="stack center">
          <strong>{day === today ? "Aujourd'hui" : day === addDays(today, -1) ? "Hier" : fmtShortDay(day)}</strong>
          <span className="muted small">{fmtShortDay(day)}{entry?.day_estimated ? " · date estimée" : ""}</span>
        </div>
        <button type="button" className="ghost icon" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Jour suivant"><ChevronRight size={22} /></button>
      </div>

      <Stepper label="Poids" unit="kg" value={entry?.weight ?? null} ghost={lastWeight} step={0.1} max={300} decimals={1}
        onChange={(v) => update("weight", v)} />

      <div className="daily-grid">
        <div className="daily-field"><span>Séance faite{hadWorkout && entry?.session_done == null ? <span className="small"> · trouvée</span> : null}</span>
          <YesNo label="Séance effectuée" value={entry?.session_done ?? null} onChange={(v) => update("session_done", v)} /></div>
        <div className="daily-field"><span>Repas libre</span>
          <YesNo label="Repas libre" value={entry?.free_meal ?? null} onChange={(v) => update("free_meal", v)} /></div>
      </div>

      {DAILY_SCORES.map((s) => (
        <div key={s.key} className="daily-score">
          <span className="daily-score-label">{s.label}<span className="muted small"> 1 = {s.low}, 5 = {s.high}</span></span>
          <Scale label={s.label} value={entry?.[s.key] ?? null} onChange={(v) => update(s.key, v)} />
        </div>
      ))}

      <div className="set-steppers">
        <Stepper label="Cardio" unit="min" size="m" value={entry?.cardio_min ?? null} step={5} max={1440} decimals={0}
          onChange={(v) => update("cardio_min", v)} />
        <Stepper label="Pas" size="m" value={entry?.steps ?? null} ghost={garmin} step={500} max={200000} decimals={0}
          onChange={(v) => update("steps", v)} />
      </div>
      {garmin != null && entry?.steps !== garmin && (
        <button type="button" className="ghost garmin-fill" onClick={() => update("steps", garmin)}>
          <Watch size={16} />Reprendre les pas Garmin ({garmin.toLocaleString("fr-FR")})
        </button>
      )}
    </section>
  );
}

function WeekGrid({ monday, setMonday, dailyById, selected, onSelect }) {
  const rows = weekRows(monday, dailyById);
  const today = isoDay();
  const values = (key) => rows.map((r) => r.entry?.[key] ?? null);
  const summary = (row) => {
    const v = values(row.key);
    if (row.count) { const n = v.filter((x) => x === true).length; return v.some((x) => x != null) ? String(n) : "–"; }
    if (row.sum) { const n = v.filter((x) => x != null); return n.length ? String(n.reduce((a, b) => a + b, 0)) : "–"; }
    return row.fmt(average(v));
  };
  const scoreClass = (row, v) => (row.score && v != null ? `score-${v}` : "");

  return (
    <section className="card">
      <div className="card-head">
        <h2><CalendarDays size={18} aria-hidden="true" />Semaine du {fmtDayMonth(monday)}</h2>
        <div className="row-end">
          <button type="button" className="ghost icon" onClick={() => setMonday(addDays(monday, -7))} aria-label="Semaine précédente"><ChevronLeft size={20} /></button>
          <button type="button" className="ghost icon" onClick={() => setMonday(addDays(monday, 7))} disabled={addDays(monday, 7) > today} aria-label="Semaine suivante"><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="week-scroll">
        <table className="week-grid">
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Mesure</span></th>
              {rows.map((r, i) => (
                <th key={r.day} scope="col">
                  <button type="button" className={`wk-day ${r.day === selected ? "on" : ""} ${r.day === today ? "today" : ""}`}
                    onClick={() => onSelect(r.day)} disabled={r.day > today} aria-label={`Saisir le ${fmtShortDay(r.day)}`}>
                    {WEEKDAYS[i].slice(0, 1)}<span>{Number(r.day.slice(8))}</span>
                  </button>
                </th>
              ))}
              <th scope="col" className="wk-avg">Moy.</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {rows.map((r) => {
                  const v = r.entry?.[row.key] ?? null;
                  return <td key={r.day} className={`${scoreClass(row, v)} ${r.day === selected ? "sel" : ""}`}>{row.fmt(v)}</td>;
                })}
                <td className="wk-avg">{summary(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((r) => r.entry?.day_estimated) && <p className="muted small">Semaine importée de l'Excel : dates estimées.</p>}
    </section>
  );
}

function Curves({ daily }) {
  const flat = useLandscapePhone();
  const [metric, setMetric] = useState("weight");
  const [span, setSpan] = useState(12);
  const since = addDays(mondayOf(isoDay()), -7 * (span - 1));

  const points = useMemo(() => {
    const sorted = daily.filter((d) => d.day >= since).sort((a, b) => (a.day < b.day ? -1 : 1));
    if (metric === "weight") {
      // Poids : moyenne glissante sur 7 jours (le poids du jour est bruité)
      return sorted.filter((d) => d.weight != null).map((d) => {
        const window = sorted.filter((x) => x.weight != null && x.day <= d.day && x.day > addDays(d.day, -7));
        return { x: d.day, y: Math.round(average(window.map((x) => x.weight)) * 10) / 10 };
      });
    }
    // Autres mesures : moyenne par semaine
    const weeks = new Map();
    for (const d of sorted) {
      if (d[metric] == null) continue;
      const wk = mondayOf(d.day);
      if (!weeks.has(wk)) weeks.set(wk, []);
      weeks.get(wk).push(d[metric]);
    }
    return [...weeks.entries()].map(([wk, v]) => ({ x: wk, y: Math.round(average(v) * 10) / 10 }));
  }, [daily, metric, since]);

  const allWeights = daily.filter((d) => d.weight != null).sort((a, b) => (a.day < b.day ? -1 : 1));
  const first = allWeights[0], last = allWeights[allWeights.length - 1];
  const options = [["weight", "Poids"], ...DAILY_SCORES.map((s) => [s.key, s.label]), ["steps", "Pas"], ["cardio_min", "Cardio"]];

  return (
    <section className="card">
      <div className="card-head"><h2><LineIcon size={18} aria-hidden="true" />Courbes</h2>
        <select value={span} onChange={(e) => setSpan(Number(e.target.value))} aria-label="Période">
          <option value={4}>4 semaines</option><option value={12}>12 semaines</option><option value={52}>1 an</option>
        </select>
      </div>
      <Chips all={null} options={options} value={metric} onChange={(v) => setMetric(v || "weight")} />
      {first && last && metric === "weight" && (
        <div className="tiles three">
          <div className="tile"><span>Départ</span><strong>{fmt1(first.weight)} kg</strong><span className="small">{fmtDayMonth(first.day)}</span></div>
          <div className="tile"><span>Dernier</span><strong>{fmt1(last.weight)} kg</strong><span className="small">{fmtDayMonth(last.day)}</span></div>
          <div className="tile"><span>Écart</span><strong className={last.weight >= first.weight ? "ink-good" : ""}>{last.weight >= first.weight ? "+" : ""}{fmt1(last.weight - first.weight)} kg</strong><span className="small">prise de masse</span></div>
        </div>
      )}
      {points.length > 1 ? (
        <LineChart
          points={points} height={flat ? 140 : 200} zeroBased={metric !== "weight" && metric !== "steps"}
          format={(v) => (metric === "weight" ? `${fmt1(v)} kg` : metric === "steps" ? Math.round(v).toLocaleString("fr-FR") : fmt1(v))}
          formatTick={(v) => (metric === "steps" ? fmtSteps(Math.round(v)) : fmt1(v))}
          formatX={fmtDayMonth}
          ariaLabel={metric === "weight" ? "Poids, moyenne sur 7 jours" : "Moyenne par semaine"}
        />
      ) : <p className="muted">Pas encore assez de données sur la période.</p>}
      <p className="muted small">{metric === "weight" ? "Moyenne glissante sur 7 jours." : "Moyenne par semaine."}</p>
    </section>
  );
}

export default function TrackingTab() {
  const t = useTraining();
  const [day, setDay] = useState(isoDay());
  const [monday, setMonday] = useState(mondayOf(isoDay()));
  const garminSteps = useGarminSteps();
  const { daily, dailyById, workoutDays } = useMemo(() => {
    const daily = all("daily");
    return {
      daily,
      dailyById: new Map(daily.map((d) => [d.day, d])),
      workoutDays: new Set(all("workout").map((w) => w.day)),
    };
  }, [t.version]);

  const lastWeight = useMemo(() => {
    const w = daily.filter((d) => d.weight != null && d.day < day).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    return w?.weight ?? null;
  }, [daily, day]);

  const select = (d) => { setDay(d); setMonday(mondayOf(d)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  useEffect(() => { setMonday(mondayOf(day)); }, [day]);

  return (
    <div className="stack gap-l tracking">
      <DayEditor day={day} setDay={setDay} lastWeight={lastWeight} garminSteps={garminSteps} hadWorkout={workoutDays.has(day)} />
      <WeekGrid monday={monday} setMonday={setMonday} dailyById={dailyById} selected={day} onSelect={select} />
      <Curves daily={daily} />
      {!daily.length && <p className="muted small"><ScaleIcon size={14} aria-hidden="true" /> Commence par ton poids du matin : le reste prend 20 secondes.</p>}
    </div>
  );
}
