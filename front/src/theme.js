/**
 * Couleur d'accent du jour : une teinte de carte topo par jour de la semaine.
 * Les valeurs (clair/sombre) sont dans styles.css (:root[data-day="…"]) ; seules
 * --accent, --accent-soft, --accent-ink et --focus changent. Statuts et rampes
 * des graphiques restent fixes.
 */
export const DAY_THEMES = [
  { day: 0, name: "Dimanche cuivre" },
  { day: 1, name: "Lundi lac" },
  { day: 2, name: "Mardi sapin" },
  { day: 3, name: "Mercredi ocre" },
  { day: 4, name: "Jeudi framboise" },
  { day: 5, name: "Vendredi ardoise" },
  { day: 6, name: "Samedi lavande" },
];

export const dayTheme = (date = new Date()) => DAY_THEMES[date.getDay()];

/** Applique le thème du jour, et le réapplique au premier retour sur l'app après minuit. */
export function applyDayTheme() {
  const set = () => { document.documentElement.dataset.day = String(new Date().getDay()); };
  set();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && set());
}
