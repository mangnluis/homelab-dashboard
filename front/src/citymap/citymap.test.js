import test from "node:test";
import assert from "node:assert/strict";
import { mix, palette, buildStyle } from "./style.js";
import { roundCoord, readPlace, savePlace, samePlace } from "./place.js";

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test("mix interpole deux couleurs", () => {
  assert.equal(mix("#000000", "#ffffff", 0), "#000000");
  assert.equal(mix("#000000", "#ffffff", 1), "#ffffff");
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("rgb(1,2,3)", "#ffffff", 0.5), "rgb(1,2,3)");
});

test("le style n'a aucune couche de texte et extrude les bâtiments", () => {
  const c = { paper: "#eef2ec", surface: "#fbfcfa", ink: "#18261f", muted: "#5b6b62", accent: "#1c5fa8", good: "#0a8f1f", dark: false };
  const s = buildStyle(c);
  assert.ok(!s.layers.some((l) => l.type === "symbol"));
  assert.equal(s.glyphs, undefined);
  assert.ok(s.layers.some((l) => l.type === "fill-extrusion"));
  assert.equal(palette(c).background, "#eef2ec");
});

test("position arrondie à 0,01° et cache local", () => {
  assert.equal(roundCoord(48.85661), 48.86);
  assert.equal(roundCoord(2.35222), 2.35);
  const s = mem();
  assert.equal(readPlace(s), null);
  savePlace({ lat: 45.9, lon: 6.13, city: "Annecy", district: null }, s);
  assert.equal(readPlace(s).city, "Annecy");
  assert.ok(samePlace(readPlace(s), { lat: 45.9, lon: 6.13 }));
  s.setItem("city-map", "{oops");
  assert.equal(readPlace(s), null);
});
