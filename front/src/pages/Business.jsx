import { KanbanSquare, Search, Plug } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtDateTime, fmtDay, todayIso } from "../format";

export const LEAD_STATUS = {
  new: "Nouveau",
  contacted: "Contacté",
  follow_up: "Relance",
  meeting: "RDV",
  proposal: "Proposition",
  won: "Gagné",
  lost: "Perdu",
};

const ACTIVITY_KIND = { note: "Note", call: "Appel", email: "Mail", meeting: "RDV", status: "Statut" };

const CUSTOM = "__custom__";

/** <select> des types de leads, groupés par secteur. */
function SegmentSelect({ catalog, value, onChange, by = "naf", allowEmpty, allowCustom, className }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {allowEmpty && <option value="">{allowEmpty}</option>}
      {(catalog || []).map((g) => (
        <optgroup key={g.group} label={g.group}>
          {g.items.map((it) => <option key={it.naf} value={it[by]}>{it.label}</option>)}
        </optgroup>
      ))}
      {allowCustom && <option value={CUSTOM}>Autre code NAF…</option>}
    </select>
  );
}

const HEADCOUNT = {
  "00": "0 salarié", "01": "1-2 sal.", "02": "3-5 sal.", "03": "6-9 sal.",
  "11": "10-19 sal.", "12": "20-49 sal.", "21": "50-99 sal.", "22": "100-199 sal.",
};

// ------------------------------------------------------------------ fiche lead
function LeadDetail({ id, catalog, onChanged }) {
  const { data: lead, error, run } = useApi(() => api.getLead(id), [id]);
  const [note, setNote] = useState("");
  const [kind, setKind] = useState("note");
  const [action, setAction] = useState(null);

  if (error) return <p className="error">{error}</p>;
  if (!lead) return <div className="detail"><div className="sk sk-line" /><div className="sk sk-line" style={{ width: "60%", marginTop: 8 }} /></div>;

  const nextAction = action ?? { text: lead.next_action || "", date: lead.next_action_date || "" };
  const save = (fn) => run(fn).then((ok) => ok && onChanged());

  return (
    <div className="detail">
      <p className="small">
        {lead.contact_name && <>{lead.contact_name}, </>}
        {lead.email && <><a href={`mailto:${lead.email}`}>{lead.email}</a>, </>}
        {lead.phone && <><a href={`tel:${lead.phone}`}>{lead.phone}</a>, </>}
        {lead.address || lead.city || ""}
        {lead.siren && <>, <a href={`https://annuaire-entreprises.data.gouv.fr/entreprise/${lead.siren}`} target="_blank" rel="noreferrer">SIREN {lead.siren}</a></>}
      </p>

      <div className="row">
        <span className="muted small">Type</span>
        <SegmentSelect catalog={catalog} by="label" allowEmpty="Non classé" value={lead.segment || ""}
          onChange={(v) => save(() => api.updateLead(id, { segment: v || null }))} />
      </div>

      <form
        className="row wrap"
        onSubmit={(e) => {
          e.preventDefault();
          save(() => api.updateLead(id, { next_action: nextAction.text || null, next_action_date: nextAction.date || null }))
            .then(() => setAction(null));
        }}
      >
        <input placeholder="Prochaine action" value={nextAction.text}
          onChange={(e) => setAction({ ...nextAction, text: e.target.value })} />
        <input type="date" value={nextAction.date}
          onChange={(e) => setAction({ ...nextAction, date: e.target.value })} />
        <button type="submit">OK</button>
      </form>

      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!note.trim()) return;
          save(() => api.addLeadActivity(id, { kind, content: note.trim() })).then(() => setNote(""));
        }}
      >
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {["note", "call", "email", "meeting"].map((k) => <option key={k} value={k}>{ACTIVITY_KIND[k]}</option>)}
        </select>
        <input placeholder="Compte rendu…" value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="submit">+</button>
      </form>

      <ul className="timeline">
        {lead.activities.map((a) => (
          <li key={a.id}>
            <span className="muted small">{fmtDateTime(a.created_at)}, {ACTIVITY_KIND[a.kind] || a.kind}</span>
            <span>{a.kind === "status" ? a.content.replace(/\w+/g, (s) => LEAD_STATUS[s] || s) : a.content}</span>
          </li>
        ))}
      </ul>

      <button className="ghost danger" onClick={() => {
        if (window.confirm(`Supprimer ${lead.company} du pipeline ?`)) {
          run(() => api.deleteLead(id)).then(onChanged);
        }
      }}>
        Supprimer ce lead
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ recherche data.gouv
function CompanySearch({ catalog, onAdded }) {
  const [form, setForm] = useState({ code_postal: "", departement: "", naf: "68.31Z", q: "" });
  const [customNaf, setCustomNaf] = useState("");
  const nafCode = form.naf === CUSTOM ? customNaf.trim().toUpperCase() : form.naf;
  const nafLabel = (catalog || []).flatMap((g) => g.items).find((it) => it.naf === nafCode)?.label;
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const search = async (p = 1) => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.searchCompanies({ ...form, naf: nafCode, page: p }));
      setPage(p);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const add = async (c) => {
    try {
      await api.createLead({
        company: c.name, siren: c.siren, address: c.address, postal_code: c.postal_code,
        city: c.city, contact_name: c.directors[0]?.replace(/\s*\(.*\)$/, "") || null, source: "data.gouv",
        naf: nafCode, segment: nafLabel || `Autre (${nafCode})`,
      });
      setResult((r) => ({ ...r, results: r.results.map((x) => (x.siren === c.siren ? { ...x, in_pipeline: true } : x)) }));
      onAdded();
    } catch (e) {
      setError(e.message);
    }
  };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <section className="card">
      <div className="card-head"><h2><Search size={18} aria-hidden="true" />Trouver des leads</h2><span className="muted small">API data.gouv</span></div>
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); search(1); }}>
        <input placeholder="Code postal" inputMode="numeric" maxLength={5} value={form.code_postal} onChange={set("code_postal")} />
        <input placeholder="ou dépt." maxLength={3} value={form.departement} onChange={set("departement")} />
        <SegmentSelect catalog={catalog} value={form.naf} allowCustom onChange={(v) => setForm({ ...form, naf: v })} />
        {form.naf === CUSTOM && (
          <input placeholder="Code NAF (ex. 47.11B)" maxLength={6} value={customNaf} onChange={(e) => setCustomNaf(e.target.value)} />
        )}
        <input placeholder="Mot-clé (optionnel)" value={form.q} onChange={set("q")} />
        <button type="submit" disabled={busy}>{busy ? "…" : "Chercher"}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {result && (
        <>
          <p className="muted small">{result.total} entreprises actives{nafLabel ? `, ${nafLabel}` : ""}</p>
          <ul className="list">
            {result.results.map((c) => (
              <li key={c.siren}>
                <div className="stack">
                  <strong>{c.name}</strong>
                  <span className="muted small">
                    {c.address}
                    {c.headcount && HEADCOUNT[c.headcount] ? `, ${HEADCOUNT[c.headcount]}` : ""}
                  </span>
                  {c.directors.length > 0 && <span className="muted small">{c.directors.join(", ")}</span>}
                </div>
                {c.in_pipeline
                  ? <span className="tag">Dans le pipeline</span>
                  : <button onClick={() => add(c)}>Ajouter</button>}
              </li>
            ))}
          </ul>
          {result.total_pages > 1 && (
            <div className="row center">
              <button className="ghost" disabled={page <= 1 || busy} onClick={() => search(page - 1)}>‹ Préc.</button>
              <span className="muted small">{page} / {result.total_pages}</span>
              <button className="ghost" disabled={page >= result.total_pages || busy} onClick={() => search(page + 1)}>Suiv. ›</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ page
export default function Business() {
  const [filter, setFilter] = useState(null);
  const [segment, setSegment] = useState("");
  const catalog = useApi(() => api.leadSegments()).data;
  const [open, setOpen] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const emptyDraft = { company: "", segment: "", city: "", contact_name: "", email: "" };
  const [draft, setDraft] = useState(emptyDraft);

  const stats = useApi(() => api.leadStats());
  const leads = useApi(() => api.listLeads({ status: filter, segment }), [filter, segment]);
  const refresh = () => { stats.reload(); leads.reload(); };

  const today = todayIso();
  const due = (leads.data || []).filter(
    (l) => l.next_action_date && l.next_action_date <= today && !["won", "lost"].includes(l.status)
  );

  const addManual = (e) => {
    e.preventDefault();
    if (!draft.company.trim()) return;
    const payload = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim() || null]));
    leads.run(() => api.createLead(payload)).then((ok) => {
      if (ok) { setDraft(emptyDraft); setShowAdd(false); stats.reload(); }
    });
  };

  return (
    <div className="grid">
      <section className="card span-2">
        <div className="card-head">
          <h2><KanbanSquare size={18} aria-hidden="true" />Pipeline</h2>
          <button className="ghost" onClick={() => setShowAdd(!showAdd)}>{showAdd ? "Annuler" : "+ Lead"}</button>
        </div>

        <div className="chips">
          <button className={`chip ${!filter ? "on" : ""}`} onClick={() => setFilter(null)}>
            Tous {stats.data ? stats.data.total : ""}
          </button>
          {Object.entries(LEAD_STATUS).map(([k, label]) => (
            <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
              {label} {stats.data?.by_status[k] || 0}
            </button>
          ))}
        </div>

        {stats.data && Object.keys(stats.data.by_segment).length > 0 && (
          <div className="row">
            <select value={segment} onChange={(e) => setSegment(e.target.value)}>
              <option value="">Tous les types</option>
              {Object.entries(stats.data.by_segment).sort((a, b) => b[1] - a[1]).map(([s, n]) => (
                <option key={s} value={s}>{s} ({n})</option>
              ))}
            </select>
          </div>
        )}

        {showAdd && (
          <form className="row wrap" onSubmit={addManual}>
            <SegmentSelect catalog={catalog} by="label" allowEmpty="Type de lead" value={draft.segment}
              onChange={(v) => setDraft({ ...draft, segment: v })} />
            {[["company", "Entreprise *"], ["city", "Ville"], ["contact_name", "Contact"], ["email", "Email"]].map(([k, ph]) => (
              <input key={k} placeholder={ph} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            ))}
            <button type="submit">Ajouter</button>
          </form>
        )}

        {leads.error && <p className="error">{leads.error}</p>}
        {due.length > 0 && !filter && (
          <p className="due-banner">{due.length} action{due.length > 1 ? "s" : ""} à faire aujourd'hui ou en retard</p>
        )}

        <ul className="list">
          {(leads.data || []).map((l) => {
            const late = l.next_action_date && l.next_action_date <= today && !["won", "lost"].includes(l.status);
            return (
              <li key={l.id} className="lead">
                <div className="lead-row">
                  <button className="lead-main" onClick={() => setOpen(open === l.id ? null : l.id)}>
                    <strong>{l.company}</strong>
                    <span className="muted small">
                      {l.segment && <span className="tag tiny">{l.segment}</span>}{" "}
                      {l.city || "—"}
                      {l.next_action && <>, <span className={late ? "late" : ""}>{l.next_action}{l.next_action_date ? ` (${fmtDay(l.next_action_date)})` : ""}</span></>}
                    </span>
                  </button>
                  <select value={l.status} onChange={(e) => leads.run(() => api.updateLead(l.id, { status: e.target.value })).then(stats.reload)}>
                    {Object.entries(LEAD_STATUS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </div>
                {open === l.id && <LeadDetail key={`${l.id}-${l.status}`} id={l.id} catalog={catalog} onChanged={refresh} />}
              </li>
            );
          })}
        </ul>
        {leads.data?.length === 0 && <p className="muted">Aucun lead{filter ? " dans ce statut" : ""}.</p>}
      </section>

      <CompanySearch catalog={catalog} onAdded={refresh} />

      <section className="card">
        <div className="card-head"><h2><Plug size={18} aria-hidden="true" />API d'import</h2></div>
        <p className="small muted">
          Envoie des leads depuis un formulaire, un script ou n8n. Mets <code>LEADS_API_KEY</code> dans <code>.env</code>, puis :
        </p>
        <pre className="code">{`curl -X POST http://optiplex/api/leads/ingest \\
  -H "X-API-Key: <ta clé>" \\
  -H "Content-Type: application/json" \\
  -d '{"company":"Agence X","naf":"68.31Z","email":"contact@x.fr"}'`}</pre>
        <p className="small muted">Accepte un lead ou une liste. Le type est déduit du code NAF (ou passe <code>segment</code>). Les doublons (SIREN, email ou nom + code postal) sont ignorés.</p>
      </section>
    </div>
  );
}
