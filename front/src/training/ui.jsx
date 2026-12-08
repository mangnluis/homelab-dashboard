/** Petits composants tactiles de l'onglet Entraînement. */
import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Cloud, CloudOff, Minus, Plus, RefreshCw, X } from "lucide-react";
import { fmtKg, parseNum } from "./logic.js";
import { sync, useTraining } from "./store.js";

/**
 * Mode focus (téléphone) : pendant une séance ou l'édition d'un programme, on
 * masque l'en-tête, les sous-onglets et la barre du bas pour laisser l'écran au
 * contenu (voir .tr-focus dans training.css).
 */
export function useFocusMode() {
  useEffect(() => {
    document.documentElement.classList.add("tr-focus");
    return () => document.documentElement.classList.remove("tr-focus");
  }, []);
}

/** Répète une action tant que le bouton est maintenu (après 400 ms). */
function useHoldRepeat(action) {
  const timers = useRef([]);
  const stop = () => { timers.current.forEach(clearTimeout); timers.current.forEach(clearInterval); timers.current = []; };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e) => {
      if (e.button) return;
      action();
      const t = setTimeout(() => { timers.current.push(setInterval(action, 90)); }, 400);
      timers.current.push(t);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClick: (e) => { if (e.detail === 0) action(); }, // clavier (Entrée / Espace)
    onContextMenu: (e) => e.preventDefault(),
  };
}

/**
 * Valeur numérique avec gros boutons −/+. On peut aussi taper la valeur.
 * `ghost` : valeur de référence (semaine précédente) affichée en gris quand vide.
 */
export function Stepper({ label, value, onChange, step = 1, min = 0, max = 9999, ghost, unit, size = "l", decimals = 2 }) {
  const [text, setText] = useState(null); // saisie clavier en cours
  const latest = useRef(value);
  latest.current = value;
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v * 10 ** decimals) / 10 ** decimals));
  const bump = (dir) => {
    const base = latest.current ?? (ghost ?? 0);
    const next = clamp(base + dir * step);
    latest.current = next;
    onChange(next);
  };
  const minus = useHoldRepeat(() => bump(-1));
  const plus = useHoldRepeat(() => bump(1));
  const shown = text ?? (value === null || value === undefined ? "" : fmtKg(value));

  return (
    <div className={`stepper stepper-${size}`}>
      {label && <span className="stepper-label">{label}</span>}
      <div className="stepper-row">
        <button type="button" className="step-btn" aria-label={`${label || ""} moins ${step}`} {...minus}><Minus size={22} /></button>
        <label className="step-value">
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={shown}
            placeholder={ghost === null || ghost === undefined ? "–" : fmtKg(ghost)}
            aria-label={label}
            onFocus={(e) => { setText(shown); e.target.select(); }}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              const n = parseNum(text);
              setText(null);
              if (n === null) onChange(null);
              else if (!Number.isNaN(n)) onChange(clamp(n));
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          {unit && <span className="step-unit">{unit}</span>}
        </label>
        <button type="button" className="step-btn" aria-label={`${label || ""} plus ${step}`} {...plus}><Plus size={22} /></button>
      </div>
    </div>
  );
}

/** Note de 1 à 5 (ou toute liste de valeurs) en pastilles. Re-toucher la valeur l'efface. */
export function Scale({ value, onChange, options = [1, 2, 3, 4, 5], label, hint, format = (v) => v }) {
  return (
    <div className="scale" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o} type="button" role="radio" aria-checked={value === o}
          className={`scale-dot ${value === o ? "on" : ""}`}
          onClick={() => onChange(value === o ? null : o)}
        >{format(o)}</button>
      ))}
      {hint && <span className="scale-hint muted small">{hint}</span>}
    </div>
  );
}

/** Interrupteur oui / non / non renseigné. */
export function YesNo({ value, onChange, label }) {
  return (
    <div className="yesno" role="radiogroup" aria-label={label}>
      {[[true, "Oui"], [false, "Non"]].map(([v, text]) => (
        <button key={text} type="button" role="radio" aria-checked={value === v}
          className={`chip ${value === v ? "on" : ""}`} onClick={() => onChange(value === v ? null : v)}>{text}</button>
      ))}
    </div>
  );
}

/** Pastilles de choix (filtres). */
export function Chips({ options, value, onChange, all = "Tous", className = "" }) {
  return (
    <div className={`chips ${className}`}>
      {all && <button type="button" className={`chip ${!value ? "on" : ""}`} onClick={() => onChange(null)}>{all}</button>}
      {options.map((o) => {
        const [v, text] = Array.isArray(o) ? o : [o, o];
        return (
          <button key={v} type="button" className={`chip ${value === v ? "on" : ""}`} aria-pressed={value === v}
            onClick={() => onChange(value === v ? null : v)}>{text}</button>
        );
      })}
    </div>
  );
}

const TREND = {
  up: { Icon: ArrowUpRight, label: "en hausse", cls: "trend-up" },
  same: { Icon: ArrowRight, label: "égal", cls: "trend-same" },
  down: { Icon: ArrowDownRight, label: "en baisse", cls: "trend-down" },
};

export function Trend({ value, withLabel = false }) {
  const t = TREND[value];
  if (!t) return null;
  return (
    <span className={`trend ${t.cls}`} title={t.label}>
      <t.Icon size={16} aria-hidden="true" />{withLabel ? t.label : <span className="sr-only">{t.label}</span>}
    </span>
  );
}

/** Panneau qui monte du bas de l'écran (choix d'exercice, édition…). */
export function Sheet({ title, onClose, children, footer, tall = false }) {
  const panel = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${tall ? "tall" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="ghost icon" onClick={onClose} aria-label="Fermer"><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** État de la synchro : « 3 non synchronisées », hors ligne, à jour. */
export function SyncBadge() {
  const t = useTraining();
  const label = t.pending
    ? `${t.pending} non synchronisée${t.pending > 1 ? "s" : ""}`
    : t.online ? "Synchronisé" : "Hors ligne";
  const tone = t.pending ? (t.online ? "info" : "warning") : t.online ? "good" : "neutral";
  return (
    <button type="button" className={`sync-badge sb-${tone}`} onClick={() => sync()}
      title={t.error ? `Dernière erreur : ${t.error}` : "Synchroniser maintenant"} aria-live="polite">
      {t.syncing ? <RefreshCw size={14} className="spin" aria-hidden="true" />
        : t.online ? <Cloud size={14} aria-hidden="true" /> : <CloudOff size={14} aria-hidden="true" />}
      {label}
    </button>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="tr-empty">
      {Icon && <Icon size={28} aria-hidden="true" />}
      <strong>{title}</strong>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}
