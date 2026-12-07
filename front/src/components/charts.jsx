import { useEffect, useRef, useState } from "react";

/** Largeur réelle du conteneur, pour garder un texte à taille fixe dans le SVG. */
function useWidth(fallback = 640) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Barres verticales, une série. La légende sous le graphe affiche la barre
 * survolée (ou la dernière). `goal` trace une ligne de référence pointillée.
 */
export function BarChart({ data, goal, height = 110, format = (v) => v, label }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, goal || 0, ...data.map((d) => d.value || 0));
  const active = data[hover ?? data.length - 1];

  return (
    <figure className="chart" aria-label={label}>
      <div className="bars" style={{ height }} onMouseLeave={() => setHover(null)}>
        {goal ? (
          <div className="goal-line" style={{ bottom: `${(goal / max) * 100}%` }}>
            <span>objectif {goal}</span>
          </div>
        ) : null}
        {data.map((d, i) => (
          <div
            key={d.key}
            className={`bar-slot ${hover === i ? "is-hover" : ""}`}
            onMouseEnter={() => setHover(i)}
            onTouchStart={() => setHover(i)}
          >
            <div
              className={`bar ${d.highlight ? "is-current" : ""}`}
              style={{ height: `${((d.value || 0) / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      {active && (
        <figcaption className="chart-caption">
          <span className="muted">{active.label}</span> <strong>{format(active.value)}</strong>
        </figcaption>
      )}
    </figure>
  );
}

/**
 * Courbe, une série : partie réelle en trait plein, projection en pointillés.
 * `refs` = lignes horizontales (objectifs). `band` : chaque point peut porter
 * low/high (plage de référence, ex. base VFC). `zeroBased=false` cadre l'axe
 * sur les données. Survol = réticule + valeur.
 */
export function LineChart({
  points, refs = [], format = (v) => v, formatX = (v) => v, formatTick = format,
  zeroBased = true, height = 220, ariaLabel = "Courbe",
}) {
  const [hover, setHover] = useState(null);
  const [ref, W] = useWidth();
  if (!points.length) return <div ref={ref} />;

  const H = height, PAD = { l: 52, r: 8, t: 12, b: 24 };
  const values = [
    ...points.map((p) => p.y), ...refs.map((r) => r.y),
    ...points.flatMap((p) => [p.low, p.high]).filter((v) => v != null),
  ];
  const dataMax = Math.max(...values), dataMin = Math.min(...values);
  const span = dataMax - dataMin || Math.abs(dataMax) || 1;
  const minY = zeroBased ? 0 : dataMin - span * 0.15;
  const maxY = zeroBased ? dataMax * 1.08 || 1 : dataMax + span * 0.15;
  const x = (i) => PAD.l + (i / Math.max(points.length - 1, 1)) * (W - PAD.l - PAD.r);
  const y = (v) => H - PAD.b - ((v - minY) / (maxY - minY)) * (H - PAD.t - PAD.b);

  const split = points.findIndex((p) => p.projected);
  const real = split === -1 ? points : points.slice(0, split);
  const proj = split === -1 ? [] : points.slice(Math.max(split - 1, 0));
  const offset = split === -1 ? 0 : Math.max(split - 1, 0);
  const path = (pts, start) => pts.map((p, i) => `${i ? "L" : "M"}${x(start + i)},${y(p.y)}`).join(" ");

  const banded = points.map((p, i) => ({ ...p, i })).filter((p) => p.low != null && p.high != null);
  const bandPath = banded.length > 1
    ? banded.map((p, k) => `${k ? "L" : "M"}${x(p.i)},${y(p.high)}`).join(" ")
      + [...banded].reverse().map((p) => `L${x(p.i)},${y(p.low)}`).join(" ") + "Z"
    : null;

  const grid = [0.2, 0.45, 0.7, 0.95].map((f) => minY + (maxY - minY) * f);
  const maxTicks = Math.max(2, Math.floor((W - PAD.l) / 90));
  const xTicks = points.map((p, i) => i).filter((i) => i % Math.ceil(points.length / maxTicks) === 0);

  const onMove = (el, clientX) => {
    const rect = el.getBoundingClientRect();
    const rel = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((rel - PAD.l) / (W - PAD.l - PAD.r)) * (points.length - 1));
    setHover(Math.min(points.length - 1, Math.max(0, i)));
  };
  const active = points[hover ?? (split === -1 ? points.length - 1 : split - 1)];
  const activeIdx = points.indexOf(active);

  return (
    <figure className="chart" ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="line-chart"
        onMouseMove={(e) => onMove(e.currentTarget, e.clientX)}
        onMouseLeave={() => setHover(null)}
        onTouchMove={(e) => e.touches[0] && onMove(e.currentTarget, e.touches[0].clientX)}
        role="img"
        aria-label={ariaLabel}
      >
        {grid.map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="grid" />
            <text x={PAD.l - 6} y={y(g) + 4} textAnchor="end" className="axis-label">{formatTick(g)}</text>
          </g>
        ))}
        {bandPath && <path d={bandPath} className="band" />}
        {refs.map((r) => (
          <g key={r.label}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(r.y)} y2={y(r.y)} className="ref" />
            <text x={W - PAD.r} y={y(r.y) - 4} textAnchor="end" className="ref-label">{r.label}</text>
          </g>
        ))}
        <path d={path(real, 0)} className="line" />
        {proj.length > 1 && <path d={path(proj, offset)} className="line projected" />}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={x(i) > W - 30 ? "end" : "middle"} className="axis-label">
            {formatX(points[i].x)}
          </text>
        ))}
        <line x1={x(activeIdx)} x2={x(activeIdx)} y1={PAD.t} y2={H - PAD.b} className="crosshair" />
        <circle cx={x(activeIdx)} cy={y(active.y)} r="5" className="dot" />
      </svg>
      <figcaption className="chart-caption">
        <span className="muted">{formatX(active.x)}{active.projected ? " (projection)" : ""}</span>{" "}
        <strong>{format(active.y)}</strong>
        {active.low != null && active.high != null && (
          <span className="muted"> · plage {format(active.low)}–{format(active.high)}</span>
        )}
      </figcaption>
    </figure>
  );
}

/** Légende : pastille + libellé (l'identité ne repose jamais sur la couleur seule). */
export function Legend({ series }) {
  return (
    <ul className="legend">
      {series.map((s) => (
        <li key={s.name}><span className="swatch" style={{ background: s.color }} />{s.name}</li>
      ))}
    </ul>
  );
}

/**
 * Barres empilées verticales. `series` = [{ name, color }], `data` =
 * [{ key, label, values: [...] }]. Survol : détail de chaque segment.
 */
export function StackedBars({ data, series, height = 120, format = (v) => v, total = true }) {
  const [hover, setHover] = useState(null);
  const sums = data.map((d) => d.values.reduce((a, v) => a + (v || 0), 0));
  const max = Math.max(1, ...sums);
  const i = hover ?? data.length - 1;
  const active = data[i];

  return (
    <figure className="chart">
      <Legend series={series} />
      <div className="bars stacked" style={{ height }} onMouseLeave={() => setHover(null)}>
        {data.map((d, k) => (
          <div key={d.key} className={`bar-slot ${hover === k ? "is-hover" : ""}`}
            onMouseEnter={() => setHover(k)} onTouchStart={() => setHover(k)}>
            <div className="stack" style={{ height: `${(sums[k] / max) * 100}%` }}>
              {d.values.map((v, s) => v ? (
                <div key={s} className="seg" style={{ flexGrow: v, background: series[s].color }} />
              ) : null)}
            </div>
          </div>
        ))}
      </div>
      {active && (
        <figcaption className="chart-caption">
          <span className="muted">{active.label}</span>{" "}
          {total && <strong>{format(sums[i])}</strong>}
          <span className="muted small">
            {" "}({series.map((s, k) => `${s.name} ${format(active.values[k] || 0)}`).join(" · ")})
          </span>
        </figcaption>
      )}
    </figure>
  );
}

/** Une barre horizontale segmentée (ex. temps par zone cardio). */
export function SegmentBar({ values, series, format = (v) => v }) {
  const sum = values.reduce((a, v) => a + (v || 0), 0);
  if (!sum) return <p className="muted small">Pas encore de données cette semaine.</p>;
  return (
    <figure className="chart">
      <div className="segbar" role="img" aria-label={series.map((s, k) => `${s.name} ${format(values[k])}`).join(", ")}>
        {values.map((v, k) => v ? (
          <div key={k} className="seg" style={{ flexGrow: v, background: series[k].color }} title={`${series[k].name} : ${format(v)}`} />
        ) : null)}
      </div>
      <ul className="legend">
        {series.map((s, k) => (
          <li key={s.name}>
            <span className="swatch" style={{ background: s.color }} />
            {s.name} <strong>{format(values[k] || 0)}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function ProgressBar({ value, tone = "accent" }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin="0" aria-valuemax="100">
      <div className={`progress-fill tone-${tone}`} style={{ width: `${Math.min(value, 1) * 100}%` }} />
    </div>
  );
}
