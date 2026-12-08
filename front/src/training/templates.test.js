// Les modèles ne doivent citer que des exercices de la bibliothèque du serveur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMPLATES } from "./templates.js";

const libraryPy = new URL("../../../api/app/services/training_library.py", import.meta.url);

test("les modèles citent des exercices existants", (t) => {
  let source;
  try { source = readFileSync(libraryPy, "utf8"); } catch { t.skip("bibliothèque Python absente"); return; }
  const slugs = new Set([...source.matchAll(/^\s+\("([a-z0-9-]+)",/gm)].map((m) => m[1]));
  assert.ok(slugs.size >= 100);
  for (const tpl of TEMPLATES) for (const s of tpl.sessions) for (const [slug] of s.rows) {
    assert.ok(slugs.has(slug), `${tpl.name} / ${s.name} : ${slug} inconnu`);
  }
});
