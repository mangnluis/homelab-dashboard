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
