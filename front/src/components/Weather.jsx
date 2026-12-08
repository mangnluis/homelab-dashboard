import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudRainWind, CloudSnow, CloudSun,
  Droplets, Moon, Mountain, Sun, Sunrise, Sunset,
} from "lucide-react";
import { fmtClock } from "../format";

const ICONS = {
  clear: [Sun, Moon], partly: [CloudSun, CloudMoon], cloud: [Cloud, Cloud], fog: [CloudFog, CloudFog],
  drizzle: [CloudDrizzle, CloudDrizzle], rain: [CloudRain, CloudRain], showers: [CloudRainWind, CloudRainWind],
  snow: [CloudSnow, CloudSnow], storm: [CloudLightning, CloudLightning],
};
const HIKE_ICON = { good: "✓", warning: "!", critical: "✕" };

export function WeatherIcon({ icon, isDay = true, size = 20, label }) {
  const [day, night] = ICONS[icon] || ICONS.cloud;
  const Icon = isDay ? day : night;
  return <Icon size={size} className={`wx-icon wx-${icon}`} aria-hidden={label ? undefined : "true"} aria-label={label} />;
}

const deg = (v) => (v == null ? "—" : `${Math.round(v)}°`);

/** Bande des prochaines heures, sous le briefing (défilement horizontal sur mobile). */
export function HourStrip({ weather }) {
  if (!weather?.hourly?.length) return null;
  return (
    <section className="hour-strip" aria-label={`Météo des prochaines heures à ${weather.location}`}>
      <ol>
        {weather.hourly.map((h, i) => (
          <li key={h.time} className={i === 0 ? "now" : ""}>
            <span className="hs-hour">{i === 0 ? "Maint." : `${h.hour} h`}</span>
            <WeatherIcon icon={h.icon} isDay={h.is_day} size={22} />
            <strong className="hs-temp">{deg(h.temp)}</strong>
            <span className={`hs-rain ${h.precip_prob >= 50 ? "wet" : ""}`}>
              {h.precip_prob >= 20 ? <><Droplets size={11} aria-hidden="true" />{h.precip_prob} %</> : " "}
            </span>
            <span className="sr-only">{h.condition}, pluie {h.precip_prob} %</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const dayName = (iso, i) => {
  if (i === 0) return "Aujourd'hui";
  if (i === 1) return "Demain";
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { weekday: "long" });
};

/** Carte 7 jours ; samedi et dimanche mis en avant avec un verdict rando. */
export function WeatherCard({ weather, error }) {
  if (error) {
    return (
      <section className="card">
        <div className="card-head"><h2><Cloud size={18} aria-hidden="true" />Météo</h2></div>
        <p className="muted small">{error}</p>
      </section>
    );
  }
  if (!weather) return <section className="card"><div className="sk sk-block" /></section>;
  const { current: c, today: t, daily } = weather;
  const lo = Math.min(...daily.map((d) => d.min)), hi = Math.max(...daily.map((d) => d.max));
  const pos = (v) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  const weekend = daily.filter((d) => d.weekend);

  return (
    <section className="card weather-card">
      <div className="card-head">
        <h2><Mountain size={18} aria-hidden="true" />Météo</h2>
        <span className="muted small">{weather.location}</span>
      </div>
      <div className="wx-now">
        <WeatherIcon icon={c.icon} isDay={c.is_day} size={44} />
        <div className="stack">
          <strong className="hero-number">{deg(c.temp)}</strong>
          <span className="small">{c.condition}{c.feels_like != null ? `, ressenti ${deg(c.feels_like)}` : ""}</span>
        </div>
        {t && (
          <div className="stack wx-sun small muted">
            <span>{deg(t.min)} / {deg(t.max)}</span>
            <span><Sunrise size={13} aria-hidden="true" /> {fmtClock(t.sunrise)}</span>
            <span><Sunset size={13} aria-hidden="true" /> {fmtClock(t.sunset)}</span>
          </div>
        )}
      </div>
      {weekend.length > 0 && (
        <p className="small wx-weekend">
          Rando ce week-end :{" "}
          {weekend.map((d, k) => (
            <span key={d.day}>{k ? ", " : ""}{new Date(`${d.day}T00:00:00`).toLocaleDateString("fr-FR", { weekday: "long" })}{" "}
              <strong className={`ink-${d.hike.tone}`}>{d.hike.label.toLowerCase()}</strong></span>
          ))}.
        </p>
      )}
      <ul className="wx-days">
        {daily.map((d, i) => (
          <li key={d.day} className={d.weekend ? "weekend" : ""}>
            <span className="wx-day">{dayName(d.day, i)}</span>
            <WeatherIcon icon={d.icon} size={20} label={d.condition} />
            <span className="wx-pop small">{d.precip_prob >= 20 ? `${d.precip_prob} %` : ""}</span>
            <span className="wx-min small muted">{deg(d.min)}</span>
            <span className="wx-range" aria-hidden="true">
              <span style={{ left: pos(d.min), right: `calc(100% - ${pos(d.max)})` }} />
            </span>
            <span className="wx-max small">{deg(d.max)}</span>
            {d.weekend && (
              <span className={`wx-hike status status-${d.hike.tone}`}>
                <span className="status-icon" aria-hidden="true">{HIKE_ICON[d.hike.tone]}</span>
                <span>{d.hike.label}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {weather.stale && <p className="small ink-warning">{weather.warning}</p>}
      <p className="muted small">Open-Meteo, mis à jour toutes les 30 min.</p>
    </section>
  );
}
