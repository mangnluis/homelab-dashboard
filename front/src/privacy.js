/**
 * Mode discret (comme les applis bancaires) : masque les montants des finances
 * sur l'accueil et l'onglet Finances. Choix gardé sur l'appareil, partagé entre
 * les composants et les onglets ouverts.
 */
import { useSyncExternalStore } from "react";
import { fmtEur } from "./format";

const KEY = "finance-hidden";
export const MASK = "••••\u00a0€"; // insécable : le € ne part pas seul à la ligne

const read = () => {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
};
let hidden = read();
const listeners = new Set();

export function setAmountsHidden(value) {
  hidden = value;
  try { localStorage.setItem(KEY, value ? "1" : "0"); } catch { /* navigation privée : le choix vaut pour la session */ }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key === KEY) { hidden = read(); fn(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); };
}

export const useAmountsHidden = () => useSyncExternalStore(subscribe, () => hidden);

/** fmtEur, ou « •••• € » en mode discret (« — » reste « — » : pas de donnée). */
export function useMoney() {
  const isHidden = useAmountsHidden();
  return isHidden ? (v) => (v === null || v === undefined ? "—" : MASK) : fmtEur;
}
