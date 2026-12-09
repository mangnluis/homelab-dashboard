/**
 * Style MapLibre « carte topo » construit à partir des couleurs du thème.
 * Tuiles vectorielles OpenFreeMap (schéma OpenMapTiles), aucune couche de texte :
 * pas de police à télécharger, le nom de la ville est posé en HTML par-dessus.
 */
export const TILES_URL = "https://tiles.openfreemap.org/planet";

const hex = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mélange deux couleurs hexadécimales : t = 0 -> a, t = 1 -> b. */
export function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  if (!A || !B) return a;
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

const VARS = ["paper", "surface", "ink", "muted", "accent", "good", "contour"];

/** Lit les couleurs du thème courant (clair/sombre + accent du jour) dans le CSS. */
export function readThemeColors(el = document.documentElement) {
  const cs = getComputedStyle(el);
  const out = {};
  for (const v of VARS) out[v] = cs.getPropertyValue(`--${v}`).trim();
  out.dark = matchMedia("(prefers-color-scheme: dark)").matches;
  return out;
}

/** Couleurs de la carte dérivées du thème : tout reste proche du papier, seul
 *  l'accent du jour ressort un peu (grands axes, bâtiments). */
export function palette(c) {
  const water = c.dark ? "#3d6f9e" : "#7fa9d1";
  return {
    background: c.paper,
    water: mix(c.paper, water, c.dark ? 0.35 : 0.3),
    park: mix(c.paper, c.good, c.dark ? 0.1 : 0.08),
    minor: mix(c.paper, c.ink, c.dark ? 0.16 : 0.14),
    major: mix(c.paper, c.accent, c.dark ? 0.45 : 0.4),
    rail: mix(c.paper, c.muted, 0.25),
    building: mix(c.paper, c.accent, c.dark ? 0.16 : 0.12),
    buildingOpacity: c.dark ? 0.7 : 0.75,
  };
}

const MAJOR = ["motorway", "trunk", "primary", "secondary"];
const MINOR = ["tertiary", "minor", "service"];
const width = (base) => ["interpolate", ["exponential", 1.6], ["zoom"], 12, base * 0.3, 16, base, 18, base * 2.5];

export function buildStyle(colors) {
  const p = palette(colors);
  return {
    version: 8,
    sources: { omt: { type: "vector", url: TILES_URL } },
    light: { anchor: "viewport", color: "#ffffff", intensity: colors.dark ? 0.25 : 0.35, position: [1.2, 210, 40] },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": p.background } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": p.park } },
      {
        id: "green", type: "fill", source: "omt", "source-layer": "landcover",
        filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]], paint: { "fill-color": p.park },
      },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": p.water } },
      {
        id: "waterway", type: "line", source: "omt", "source-layer": "waterway",
        paint: { "line-color": p.water, "line-width": width(1.2) },
      },
      {
        id: "rail", type: "line", source: "omt", "source-layer": "transportation",
        filter: ["==", ["get", "class"], "rail"], paint: { "line-color": p.rail, "line-width": width(0.6), "line-dasharray": [3, 3] },
      },
      {
        id: "road-minor", type: "line", source: "omt", "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", MINOR]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": p.minor, "line-width": width(0.8) },
      },
      {
        id: "road-major", type: "line", source: "omt", "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", MAJOR]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": p.major, "line-width": width(1.4) },
      },
      {
        id: "buildings", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 13,
        paint: {
          "fill-extrusion-color": p.building,
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": p.buildingOpacity,
        },
      },
    ],
  };
}
