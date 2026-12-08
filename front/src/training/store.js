/**
 * État de l'entraînement, local d'abord : chaque saisie est écrite tout de
 * suite dans IndexedDB (et en mémoire), puis envoyée au serveur dès que le
 * réseau le permet. La dernière modification gagne (un seul utilisateur).
 *
 * Usage React : const t = useTraining();  t.exercises, t.sets… ; t.pending
 * Écriture   : save("set", id, {...}), patch("workout", id, {...}), remove(...)
 */
import { useSyncExternalStore } from "react";
import { getAll, getMeta, setMeta, write } from "./idb.js";

const TYPES = ["exercise", "program", "workout", "set", "daily"];
const ENDPOINT = "/api/training/sync";
const TIMEOUT_MS = 15_000;

const data = Object.fromEntries(TYPES.map((t) => [t, new Map()]));
const outbox = new Map(); // key -> change
let cursor = 0;
let lastStamp = 0;
let syncing = false;
let syncAgain = false;
let debounceTimer = null;
let started = false;

let snapshot = {
  version: 0, ready: false, pending: 0, syncing: false, online: navigator.onLine,
  lastSync: null, error: null, rejected: [],
};
const listeners = new Set();

function emit(changes = {}) {
  snapshot = { ...snapshot, ...changes, version: snapshot.version + 1, pending: outbox.size };
  listeners.forEach((l) => l());
}

const keyOf = (type, id) => `${type}:${id}`;

/** Horodatage strictement croissant (deux saisies dans la même ms restent ordonnées). */
function stamp() {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ------------------------------------------------------------------ lecture
export const get = (type, id) => data[type].get(id);
export const all = (type) => [...data[type].values()];

// ------------------------------------------------------------------ écriture locale
async function record(type, id, fields, deleted = false) {
  const updated_at = stamp();
  const key = keyOf(type, id);
  const entity = { ...fields, id, updated_at, deleted };
  const change = { key, type, id, updated_at, deleted, data: deleted ? {} : stripMeta(fields) };
  if (deleted) data[type].delete(id); else data[type].set(id, entity);
  outbox.set(key, change);
  emit();
  await write([
    deleted ? { store: "entities", del: key } : { store: "entities", put: { key, type, ...entity } },
    { store: "outbox", put: change },
  ]);
  scheduleSync();
  return entity;
}

function stripMeta(fields) {
  const { key, type, seq, updated_at, deleted, id, ...rest } = fields; // eslint-disable-line no-unused-vars
  return rest;
}

/** Remplace (ou crée) un objet entier. */
export const save = (type, id, fields) => record(type, id, fields);

/** Modifie quelques champs d'un objet existant. */
export function patch(type, id, changes) {
  const current = data[type].get(id);
  if (!current) throw new Error(`${type} ${id} introuvable`);
  return record(type, id, { ...current, ...changes });
}

export async function remove(type, id) {
  if (type === "workout") {
    // Les séries partent avec leur séance (le serveur fait de même)
    for (const s of all("set").filter((s) => s.workout_id === id)) await record("set", s.id, s, true);
  }
  return record(type, id, data[type].get(id) || {}, true);
}

// ------------------------------------------------------------------ synchro
function scheduleSync(delay = 1200) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(sync, delay);
}

async function post(body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: ctrl.signal, cache: "no-store",
    });
    if (!res.ok) throw new Error(`Serveur : ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function sync() {
  if (!started) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  emit({ syncing: true });
  try {
    const sent = [...outbox.values()];
    const body = {
      since: cursor,
      changes: sent.map(({ type, id, updated_at, deleted, data: d }) => ({ type, id, updated_at, deleted, data: d })),
    };
    const res = await post(body);
    const ops = [];
    const rejected = [];

    // 1. Ce qui est parti sort de la file, sauf si on l'a re-modifié entre-temps
    const sentAt = new Map(sent.map((c) => [c.key, c.updated_at]));
    for (const r of res.results) {
      const key = keyOf(r.type, r.id);
      const pending = outbox.get(key);
      if (pending && pending.updated_at === sentAt.get(key)) {
        outbox.delete(key);
        ops.push({ store: "outbox", del: key });
      }
      if (r.status === "rejected") rejected.push(r);
    }

    // 2. On applique ce qui vient du serveur (sauf objets encore en attente d'envoi)
    const seen = new Set();
    for (const type of TYPES) {
      for (const obj of res.entities[type] || []) {
        const key = keyOf(type, obj.id);
        seen.add(key);
        if (outbox.has(key)) continue;
        if (obj.deleted) {
          data[type].delete(obj.id);
          ops.push({ store: "entities", del: key });
        } else {
          data[type].set(obj.id, obj);
          ops.push({ store: "entities", put: { key, type, ...obj } });
        }
      }
    }
    // État complet : ce que le serveur ne connaît pas (et qu'on n'a pas en attente) disparaît
    if (res.full) {
      for (const type of TYPES) {
        for (const id of [...data[type].keys()]) {
          const key = keyOf(type, id);
          if (!seen.has(key) && !outbox.has(key)) {
            data[type].delete(id);
            ops.push({ store: "entities", del: key });
          }
        }
      }
    }
    cursor = res.cursor;
    await write(ops);
    const lastSync = new Date().toISOString();
    await setMeta("lastSync", lastSync);
    emit({
      online: true, lastSync, error: null,
      rejected: rejected.length ? [...snapshot.rejected, ...rejected].slice(-10) : snapshot.rejected,
    });
  } catch (e) {
    // Hors ligne ou serveur injoignable : on réessaiera, rien n'est perdu
    emit({ online: false, error: e.name === "AbortError" ? "Réseau trop lent" : e.message });
  } finally {
    syncing = false;
    emit({ syncing: false });
    if (syncAgain) { syncAgain = false; scheduleSync(300); }
  }
}

export function dismissRejected() {
  emit({ rejected: [] });
}

// ------------------------------------------------------------------ démarrage
export async function start() {
  if (started) return;
  started = true;
  try {
    const [entities, pending, lastSync] = await Promise.all([
      getAll("entities"), getAll("outbox"), getMeta("lastSync"),
    ]);
    for (const e of entities) {
      if (!data[e.type]) continue;
      const { key, type, ...obj } = e; // eslint-disable-line no-unused-vars
      data[e.type].set(obj.id, obj);
    }
    for (const c of pending) outbox.set(c.key, c);
    lastStamp = Math.max(0, ...pending.map((c) => c.updated_at), ...entities.map((e) => e.updated_at || 0));
    emit({ ready: true, lastSync: lastSync || null });
  } catch (e) {
    // IndexedDB indisponible (navigation privée…) : l'app marche en mémoire
    emit({ ready: true, error: `Stockage local indisponible : ${e.message}` });
  }

  // Le navigateur peut vider IndexedDB s'il manque de place : on demande à le garder
  navigator.storage?.persist?.().catch(() => {});

  // Au démarrage : état complet (petit volume, et rattrape tout écart), puis incrémental
  sync();
  window.addEventListener("online", () => sync());
  window.addEventListener("offline", () => emit({ online: false }));
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && sync());
  setInterval(() => outbox.size && sync(), 60_000);
}

// ------------------------------------------------------------------ React
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getSnapshot = () => snapshot;

export function useTraining() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
