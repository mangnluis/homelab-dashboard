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
 * `refs` = lignes horizontales (objectifs). Survol = réticule + valeur.
 */
export function LineChart({ points, refs = [], format = (v) => v, formatX = (v) => v, formatTick = format }) {
  const [hover, setHover] = useState(null);
  const [ref, W] = useWidth();
  if (!points.length) return <div ref={ref} />;

  const H = 220, PAD = { l: 52, r: 8, t: 12, b: 24 };
  const values = [...points.map((p) => p.y), ...refs.map((r) => r.y)];
  const maxY = Math.max(...values) * 1.08 || 1;
  const x = (i) => PAD.l + (i / Math.max(points.length - 1, 1)) * (W - PAD.l - PAD.r);
  const y = (v) => H - PAD.b - (v / maxY) * (H - PAD.t - PAD.b);

  const split = points.findIndex((p) => p.projected);
  const real = split === -1 ? points : points.slice(0, split);
  const proj = split === -1 ? [] : points.slice(Math.max(split - 1, 0));
  const offset = split === -1 ? 0 : Math.max(split - 1, 0);
  const path = (pts, start) => pts.map((p, i) => `${i ? "L" : "M"}${x(start + i)},${y(p.y)}`).join(" ");

  const grid = [0.25, 0.5, 0.75, 1].map((f) => maxY * f / 1.08);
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
        aria-label="Évolution du patrimoine"
      >
        {grid.map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} className="grid" />
            <text x={PAD.l - 6} y={y(g) + 4} textAnchor="end" className="axis-label">{formatTick(g)}</text>
          </g>
        ))}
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
      </figcaption>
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
