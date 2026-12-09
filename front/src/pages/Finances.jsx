import { Landmark, PenLine, Flag, PiggyBank, ArrowDownToLine, EyeOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtMonth, parseAmount, todayIso } from "../format";
import { setAmountsHidden, useAmountsHidden, useMoney } from "../privacy";
import { LineChart, ProgressBar } from "../components/charts.jsx";

const KINDS = {
  livret: "Livret",
  assurance_vie: "Assurance-vie",
  pee: "PEE",
  pea: "PEA",
  compte_courant: "Compte courant",
  scpi: "SCPI",
  autre: "Autre",
};

// ------------------------------------------------------------------ saisie du mois
const SOURCE_LABEL = {
  accounts: "réparti par compte",
  planned: "prévue, au prorata des soldes",
  measured: "mesurée",
  simulated: "simulée",
  none: "pas encore mesurable",
};

/** Lit les montants du formulaire : { balances, errors } (erreurs lisibles, par compte). */
export function readBalances(accounts, values) {
  const balances = [], errors = [];
  for (const a of accounts) {
    const raw = values[a.id] ?? "";
    const amount = parseAmount(raw);
    if (amount === null) continue;
    if (Number.isNaN(amount)) errors.push(`${a.name} : « ${raw} » n'est pas un montant`);
    else balances.push({ account_id: a.id, balance: amount });
  }
  return { balances, errors };
}

function MonthEntry({ accounts, snapshots, onSaved }) {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  // Clé stable : le parent recrée le tableau des comptes à chaque rendu, ce qui
  // relançait le pré-remplissage et effaçait la saisie et le « Enregistré ».
  const accountKey = accounts.map((a) => a.id).join(",");

  // Pré-remplit avec le solde du mois choisi, sinon le dernier connu
  useEffect(() => {
    const target = `${month}-01`;
    const next = {};
    for (const a of accounts) {
      const mine = snapshots.filter((s) => s.account_id === a.id && s.month <= target);
      const last = mine[mine.length - 1];
      next[a.id] = last ? String(last.balance).replace(".", ",") : "";
    }
    setValues(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, accountKey, snapshots]);

  useEffect(() => { setSaved(null); setError(null); }, [month]);

  const submit = async (e) => {
    e.preventDefault();
    const { balances, errors } = readBalances(accounts, values);
    if (errors.length) {
      setError(`Montant non reconnu. ${errors.join(" ; ")}. Exemples acceptés : 1 200, 1 200,50 €.`);
      return;
    }
    if (!balances.length) {
      setError("Saisis au moins un solde avant d'enregistrer.");
      return;
    }
    setBusy(true);
    try {
      setError(null);
      await api.saveMonth({ month: `${month}-01`, balances });
      setSaved(`${balances.length} solde${balances.length > 1 ? "s" : ""} enregistré${balances.length > 1 ? "s" : ""} pour ${fmtMonth(`${month}-01`)}`);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack gap" noValidate>
      <label className="field">
        <span className="muted small">Mois</span>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      {accounts.map((a) => (
        <label key={a.id} className="field">
          <span className="muted small">{a.name}</span>
          <input inputMode="decimal" placeholder="Solde, ex. 1 200,50 €" value={values[a.id] ?? ""}
            aria-invalid={Number.isNaN(parseAmount(values[a.id] ?? "")) || undefined}
            onChange={(e) => { setValues({ ...values, [a.id]: e.target.value }); setSaved(null); setError(null); }} />
        </label>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="small ink-good" role="status">✓ {saved}</p>}
      <button type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer le mois"}</button>
    </form>
  );
}

const toField = (v) => (v == null ? "" : String(v).replace(".", ","));
const rateFmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const fmtRate = (r) => (r == null ? "—" : `${rateFmt.format(r)} %`);

/** Répartition de l'apport mensuel entre les comptes : chaque compte garde son taux. */
function Contributions({ accounts, summary, onSaved }) {
  const money = useMoney();
  const [values, setValues] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = accounts.map((a) => `${a.id}:${a.monthly_contribution}`).join(",");
  useEffect(() => {
    setValues(Object.fromEntries(accounts.map((a) => [a.id, toField(a.monthly_contribution)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const parsed = accounts.map((a) => ({ a, amount: parseAmount(values[a.id] ?? "") }));
  const invalid = parsed.filter((p) => Number.isNaN(p.amount));
  const total = parsed.reduce((t, p) => t + (Number.isNaN(p.amount) || p.amount === null ? 0 : p.amount), 0);
  const byId = Object.fromEntries((summary?.by_account || []).map((b) => [b.account_id, b]));
  const simulated = summary?.saving_source === "simulated";

  const submit = async (e) => {
    e.preventDefault();
    if (invalid.length) {
      setMsg({ tone: "critical", text: `Montant non reconnu : ${invalid.map((p) => p.a.name).join(", ")} (ex. 300 ou 1 200,50 €).` });
      return;
    }
    const changed = parsed.filter((p) => p.amount !== (p.a.monthly_contribution ?? null));
    if (!changed.length) return setMsg({ tone: "good", text: "Rien n'a changé." });
    setBusy(true);
    try {
      await Promise.all(changed.map((p) => api.updateAccount(p.a.id, { monthly_contribution: p.amount })));
      setMsg({ tone: "good", text: "Répartition enregistrée" });
      onSaved();
    } catch (err) {
      setMsg({ tone: "critical", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="stack gap">
      {summary?.saving_source === "planned" && (
        <p className="due-banner">
          Ton épargne prévue de {money(summary.planned_monthly_saving)} / mois est pour l'instant répartie au prorata
          des soldes. Indique ce que tu verses vraiment sur chaque compte pour des intérêts justes.
        </p>
      )}
      <ul className="list contrib-list">
        {parsed.map(({ a, amount }) => {
          const b = byId[a.id];
          return (
            <li key={a.id}>
              <div className="stack grow">
                <span>{a.name}</span>
                <span className="muted small">
                  {fmtRate(a.annual_rate)}
                  {b && <>, ≈ {money(b.interest_12m)} d'intérêts sur 12 mois</>}
                  {b?.measured_contribution != null && <>, mesuré {money(b.measured_contribution)} / mois</>}
                </span>
                {b?.full_month && (
                  <span className="small late">
                    Plafond atteint vers {fmtMonth(b.full_month)} : {money(b.unplaced)} / mois à placer ailleurs
                  </span>
                )}
              </div>
              <label className="contrib-input">
                <span className="sr-only">Apport mensuel sur {a.name}</span>
                <input inputMode="decimal" placeholder={b && summary.saving_source !== "accounts" ? String(Math.round(b.contribution)) : "0"}
                  value={values[a.id] ?? ""} aria-invalid={Number.isNaN(amount) || undefined}
                  onChange={(e) => { setValues({ ...values, [a.id]: e.target.value }); setMsg(null); }} />
                <span className="muted small">€</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="row-between contrib-total">
        <span>Total <strong className="num-wide">{money(total)}</strong> / mois</span>
        <button type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
      </div>
      {summary?.measured_saving != null && (
        <p className="muted small">Épargne mesurée sur ton historique : {money(summary.measured_saving)} / mois.</p>
      )}
      {msg && <p className={`small ink-${msg.tone}`} role={msg.tone === "critical" ? "alert" : "status"}>{msg.text}</p>}
    </form>
  );
}

/** Une ligne de compte, avec édition du taux et du plafond. */
function AccountRow({ account: a, balance, horizon, onRun }) {
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const edit = () => {
    setForm({ name: a.name, kind: a.kind, annual_rate: toField(a.annual_rate), ceiling: toField(a.ceiling) });
    setErr(null);
    setOpen(true);
  };
  const save = async (e) => {
    e.preventDefault();
    const rate = parseAmount(form.annual_rate.replace("%", ""));
    const ceiling = parseAmount(form.ceiling);
    if (!form.name.trim()) return setErr("Le compte doit avoir un nom.");
    if (Number.isNaN(rate)) return setErr(`Taux « ${form.annual_rate} » illisible (ex. 1,7).`);
    if (Number.isNaN(ceiling) || (ceiling !== null && ceiling <= 0)) return setErr(`Plafond « ${form.ceiling} » illisible (ex. 22 950).`);
    const ok = await onRun(() => api.updateAccount(a.id, {
      name: form.name.trim(), kind: form.kind, annual_rate: rate ?? 0, ceiling,
    }));
    if (ok) setOpen(false);
  };

  return (
    <li className={`lead ${a.active ? "" : "done"}`}>
      <div className="lead-row">
        <div className="stack grow">
          <span>{a.name}</span>
          <span className="muted small">
            {KINDS[a.kind]}, {fmtRate(a.annual_rate)}
            {a.ceiling != null && <>, plafond {money(a.ceiling)}</>}
          </span>
        </div>
        <div className="stack right">
          <strong className="small">{balance ? money(balance.balance) : "—"}</strong>
          {balance && a.active && (
            <span className="muted small">{money(balance.projected_balance)} en {fmtMonth(horizon)}</span>
          )}
        </div>
        <button className="ghost small" aria-expanded={open} onClick={() => (open ? setOpen(false) : edit())}>
          {open ? "Fermer" : "Modifier"}
        </button>
      </div>
      {open && form && (
        <form className="detail stack gap" onSubmit={save} noValidate>
          <label className="field"><span className="muted small">Nom</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="row wrap">
            <label className="field grow"><span className="muted small">Type</span>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select></label>
            <label className="field grow"><span className="muted small">Taux annuel %</span>
              <input inputMode="decimal" value={form.annual_rate} onChange={(e) => setForm({ ...form, annual_rate: e.target.value })} /></label>
            <label className="field grow"><span className="muted small">Plafond € (facultatif)</span>
              <input inputMode="decimal" placeholder="ex. 22 950" value={form.ceiling} onChange={(e) => setForm({ ...form, ceiling: e.target.value })} /></label>
          </div>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="row-between">
            <button type="button" className="ghost small" onClick={() => onRun(() => api.updateAccount(a.id, { active: !a.active }))}>
              {a.active ? "Archiver" : "Réactiver"}
            </button>
            <button type="submit">Enregistrer</button>
          </div>
        </form>
      )}
    </li>
  );
}

function savingSub(s) {
  if (s.saving_source === "accounts") return "réparti par compte";
  if (s.saving_source === "measured") return `mesurée sur ${Math.min(s.history_months - 1, 6)} mois`;
  if (s.saving_source === "planned") return "prévue, à répartir";
  if (s.saving_source === "simulated") return "simulée";
  return "indique tes apports";
}

/** À la place d'un formulaire qui afficherait les montants en clair. */
function MaskedForm() {
  return (
    <div className="masked-form">
      <EyeOff size={20} aria-hidden="true" />
      <p className="muted small">Montants masqués.</p>
      <button type="button" className="secondary" onClick={() => setAmountsHidden(false)}>Afficher pour modifier</button>
    </div>
  );
}

// ------------------------------------------------------------------ page
export default function Finances() {
  const money = useMoney();
  const hidden = useAmountsHidden();
  const [simulated, setSimulated] = useState("");
  const simulatedAmount = parseAmount(simulated);
  const simulatedInvalid = Number.isNaN(simulatedAmount);
  const simParam = simulatedInvalid || simulatedAmount === null ? undefined : simulatedAmount;
  const accounts = useApi(() => api.listAccounts());
  const snapshots = useApi(() => api.listSnapshots(240));
  const summary = useApi(() => api.financeSummary({ monthly_saving: simParam }), [simParam]);
  const [newAccount, setNewAccount] = useState({ name: "", kind: "livret", annual_rate: "" });
  const [newGoal, setNewGoal] = useState({ name: "", target_amount: "", target_date: "" });

  const refresh = () => { snapshots.reload(); summary.reload(); };
  const active = useMemo(() => (accounts.data || []).filter((a) => a.active), [accounts.data]);
  const [formError, setFormError] = useState(null);
  const s = summary.data;
  const error = accounts.error || summary.error || snapshots.error;

  const addAccount = (e) => {
    e.preventDefault();
    if (!newAccount.name.trim()) return setFormError("Donne un nom au compte.");
    const rate = parseAmount(String(newAccount.annual_rate).replace("%", ""));
    if (Number.isNaN(rate)) return setFormError(`Taux « ${newAccount.annual_rate} » illisible (ex. 1,7).`);
    setFormError(null);
    accounts.run(() => api.createAccount({
      name: newAccount.name.trim(), kind: newAccount.kind, annual_rate: rate ?? 0,
    })).then((ok) => { if (ok) { setNewAccount({ name: "", kind: "livret", annual_rate: "" }); summary.reload(); } });
  };

  const addGoal = (e) => {
    e.preventDefault();
    const amount = parseAmount(newGoal.target_amount);
    if (!newGoal.name.trim()) return setFormError("Donne un nom à l'objectif.");
    if (!amount || Number.isNaN(amount) || amount <= 0) {
      return setFormError(`Montant d'objectif « ${newGoal.target_amount} » illisible (ex. 5 000 €).`);
    }
    setFormError(null);
    summary.run(() => api.createGoal({
      name: newGoal.name.trim(), target_amount: amount, target_date: newGoal.target_date || null,
    })).then((ok) => ok && setNewGoal({ name: "", target_amount: "", target_date: "" }));
  };

  return (
    <div className="grid">
      {(error || formError) && <p className="error span-2" role="alert">{formError || error}</p>}

      <section className="card span-2">
        <div className="card-head">
          <h2><Landmark size={18} aria-hidden="true" />Patrimoine</h2>
          {s?.latest_month && <span className="muted small">au {fmtMonth(s.latest_month)}</span>}
        </div>
        {s && s.months.length > 0 ? (
          <>
            <div className="tiles four">
              <div className="tile"><span>Total</span><strong>{money(s.latest_total)}</strong></div>
              <div className="tile">
                <span>Apport / mois</span>
                <strong>{money(s.monthly_saving)}</strong>
                <span className={`small source-${s.saving_source}`}>{savingSub(s)}</span>
              </div>
              <div className="tile">
                <span>Intérêts 12 mois</span>
                <strong>{money(s.interest_12m)}</strong>
                <span className="small">{money(s.interest_to_horizon)} d'ici {fmtMonth(s.horizon)}</span>
              </div>
              <div className="tile"><span>Rendement moyen</span><strong>{fmtRate(s.weighted_rate)}</strong></div>
            </div>
            <LineChart
              points={s.months.map((m) => ({ x: m.month, y: m.total, projected: m.projected }))}
              refs={s.goals.map((g) => ({ y: g.target_amount, label: g.name }))}
              format={money}
              formatX={fmtMonth}
              formatTick={(v) => (hidden ? "" : v >= 1000 ? `${Math.round(v / 1000)} k€` : `${Math.round(v)} €`)}
            />
            <label className="field inline">
              <span className="muted small">Simuler une épargne mensuelle de</span>
              <input inputMode="decimal" placeholder={hidden ? "" : String(Math.round(s.monthly_saving))} value={simulated}
                aria-invalid={simulatedInvalid || undefined}
                onChange={(e) => setSimulated(e.target.value)} />
              <span className="muted small">€</span>
              {simulated && <button type="button" className="ghost small" onClick={() => setSimulated("")}>Effacer</button>}
            </label>
            {simulatedInvalid && (
              <p className="error" role="alert">« {simulated} » n'est pas un montant (ex. 500 ou 1 200,50 €).</p>
            )}
            <p className="muted small">
              Pointillés : projection jusqu'à {fmtMonth(s.horizon)} avec {money(s.monthly_saving)} par mois
              ({SOURCE_LABEL[s.saving_source]}), intérêts calculés compte par compte avec leur taux.
            </p>
          </>
        ) : (
          <p className="muted">Ajoute tes comptes puis saisis ton premier mois pour voir la courbe.</p>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2><ArrowDownToLine size={18} aria-hidden="true" />Apports mensuels</h2>
        </div>
        {hidden && active.length > 0 ? <MaskedForm /> : active.length > 0 ? (
          <Contributions accounts={active} summary={s} onSaved={() => { accounts.reload(); summary.reload(); }} />
        ) : (
          <p className="muted">Ajoute un compte pour répartir ton épargne.</p>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2><PenLine size={18} aria-hidden="true" />Saisie du mois</h2></div>
        {hidden && active.length > 0 ? <MaskedForm /> : active.length > 0 && snapshots.data ? (
          <MonthEntry accounts={active} snapshots={snapshots.data} onSaved={refresh} />
        ) : (
          <p className="muted">Commence par ajouter un compte ci-dessous.</p>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2><Flag size={18} aria-hidden="true" />Objectifs</h2></div>
        <ul className="list">
          {(s?.goals || []).map((g) => (
            <li key={g.id} className="goal">
              <div className="stack grow">
                <div className="row-between">
                  <strong>{g.name}</strong>
                  <span className="small">{money(g.target_amount)}</span>
                </div>
                <ProgressBar value={g.progress} tone={g.on_track ? "good" : "warning"} />
                <span className="muted small">
                  {Math.round(g.progress * 100)} %
                  {g.eta ? `, atteint vers ${fmtMonth(g.eta)}` : ", pas atteint au rythme actuel"}
                  {g.target_date && `, visé ${fmtMonth(g.target_date)}`}
                  {g.target_date && (g.on_track ? " ✓" : " ⚠")}
                </span>
              </div>
              <button className="ghost" aria-label="Supprimer" onClick={() => summary.run(() => api.deleteGoal(g.id))}>✕</button>
            </li>
          ))}
        </ul>
        <form className="row wrap" onSubmit={addGoal}>
          <input placeholder="Objectif (ex. matelas)" value={newGoal.name} onChange={(e) => setNewGoal({ ...newGoal, name: e.target.value })} />
          <input placeholder="Montant €" inputMode="decimal" value={newGoal.target_amount} onChange={(e) => setNewGoal({ ...newGoal, target_amount: e.target.value })} />
          <input type="date" value={newGoal.target_date} onChange={(e) => setNewGoal({ ...newGoal, target_date: e.target.value })} />
          <button type="submit">+</button>
        </form>
      </section>

      <section className="card span-2">
        <div className="card-head"><h2><PiggyBank size={18} aria-hidden="true" />Comptes</h2></div>
        <ul className="list">
          {(accounts.data || []).map((a) => (
            <AccountRow key={a.id} account={a} horizon={s?.horizon}
              balance={s?.by_account.find((b) => b.account_id === a.id)}
              onRun={async (action) => { const ok = await accounts.run(action); if (ok) summary.reload(); return ok; }} />
          ))}
        </ul>
        <form className="row wrap" onSubmit={addAccount}>
          <input placeholder="Nom (ex. Livret Jeune)" value={newAccount.name} onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })} />
          <select value={newAccount.kind} onChange={(e) => setNewAccount({ ...newAccount, kind: e.target.value })}>
            {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input placeholder="Taux %" inputMode="decimal" className="narrow" value={newAccount.annual_rate} onChange={(e) => setNewAccount({ ...newAccount, annual_rate: e.target.value })} />
          <button type="submit">+</button>
        </form>
      </section>
    </div>
  );
}
