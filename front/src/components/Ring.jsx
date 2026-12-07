/**
 * Anneau de progression (score de forme, objectif...). L'arc se dessine une
 * fois au chargement ; désactivé si l'utilisateur réduit les animations.
 */
export default function Ring({ value, max = 100, size = 132, stroke = 10, tone = "accent", children, label }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = value == null ? 0 : Math.max(0, Math.min(value / max, 1));

  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className={`ring-value tone-stroke-${tone}`}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          style={{ "--ring-c": c }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}
