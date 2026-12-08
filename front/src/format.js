const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const fmtEur = (v) => (v === null || v === undefined ? "—" : eur.format(v));
export const fmtNum = (v, suffix = "") => (v === null || v === undefined ? "—" : `${num.format(v)}${suffix}`);

const parseDate = (iso) => new Date(iso.length === 10 ? iso + "T00:00:00" : iso);

export const fmtDay = (iso) =>
  iso ? parseDate(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";

export const fmtMonth = (iso) =>
  iso ? parseDate(iso).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" }) : "—";

export const fmtDateTime = (iso) =>
  iso
    ? parseDate(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

export const todayIso = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

/** 7.7 -> "7 h 42" */
export const fmtHours = (h) => {
  if (h === null || h === undefined) return "—";
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")}`;
};

/** secondes -> "22:15" ou "1:44:00" */
export const fmtDuration = (s) => {
  if (!s && s !== 0) return "—";
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** secondes par km -> "5:30 /km" */
export const fmtPace = (s) => (s ? `${fmtDuration(s)} /km` : "—");

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Horodatage ISO -> "aujourd'hui à 14:05", "hier à 23:10" ou "le 3 déc. à 08:00" */
export const fmtSyncTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const time = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);
  if (days === 0) return `aujourd'hui à ${time}`;
  if (days === 1) return `hier à ${time}`;
  return `le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} à ${time}`;
};

/** Heure locale "HH:MM" d'un horodatage ISO (sans fuseau = heure locale). */
export const fmtClock = (iso) =>
  iso ? parseDate(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "—";

/**
 * Montant saisi à la française -> nombre. Accepte « 1 200 », « 1 200,50 € »,
 * espaces insécables, « 1.200,50 », signe moins. Renvoie null si vide, NaN si
 * illisible (mêmes règles que api/app/services/money.py).
 */
export function parseAmount(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  let t = String(value).trim()
    .replace(/eur(os?)?|€/gi, "")
    .replace(/[\s   ']/g, "")
    .replace(/−/g, "-");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^[+-]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
