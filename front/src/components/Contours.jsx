import { useMemo } from "react";

/**
 * Courbes de niveau façon carte topographique, générées (déterministes) :
 * deux sommets, des isolignes ondulées. Purement décoratif (aria-hidden).
 */
function isoline(cx, cy, radius, seed, wobble) {
  const steps = 96;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = radius * (1
      + wobble * Math.sin(3 * a + seed)
      + wobble * 0.6 * Math.sin(5 * a + seed * 1.7)
      + wobble * 0.35 * Math.cos(7 * a - seed * 0.8));
    pts.push([cx + r * Math.cos(a) * 1.35, cy + r * Math.sin(a)]);
  }
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ") + "Z";
}

export default function Contours({ className = "" }) {
  const paths = useMemo(() => {
    const out = [];
    const summits = [
      { cx: 760, cy: 40, levels: 11, seed: 1.3 },
      { cx: 1080, cy: 260, levels: 7, seed: 4.1 },
    ];
    for (const s of summits) {
      for (let k = 1; k <= s.levels; k++) {
        out.push({ d: isoline(s.cx, s.cy, k * 34, s.seed + k * 0.35, 0.06 + k * 0.004), major: k % 5 === 0 });
      }
    }
    return out;
  }, []);

  return (
    <svg className={`contours ${className}`} viewBox="0 0 1200 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {paths.map((p, i) => (
        <path key={i} d={p.d} className={p.major ? "contour major" : "contour"} />
      ))}
    </svg>
  );
}
