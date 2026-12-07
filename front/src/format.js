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
