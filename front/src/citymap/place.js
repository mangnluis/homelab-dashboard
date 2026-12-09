/** Position de la carte : arrondie à ~1 km, dernière ville connue en cache local. */
const KEY = "city-map";
export const PARIS = { lat: 48.86, lon: 2.35, city: "Paris", district: null };

/** Grille de 0,01° (~1 km) : la position précise ne quitte jamais l'appareil. */
export const roundCoord = (v) => Math.round(v * 100) / 100;

export function readPlace(storage = globalThis.localStorage) {
  try {
    const p = JSON.parse(storage.getItem(KEY));
    if (p && typeof p.lat === "number" && typeof p.lon === "number" && p.city) return p;
  } catch { /* cache absent ou illisible */ }
  return null;
}

export function savePlace(place, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(place)); } catch { /* stockage plein / privé */ }
}

export const samePlace = (a, b) => !!a && !!b && a.lat === b.lat && a.lon === b.lon;
