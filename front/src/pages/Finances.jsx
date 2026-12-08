import { Landmark, PenLine, Flag, PiggyBank } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtEur, fmtMonth, fmtNum, parseAmount, todayIso } from "../format";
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
  planned: "prévue",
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

/** Épargne mensuelle prévue : sert à la projection tant que l'historique est court. */
function PlannedSaving({ summary, onSaved }) {
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState(null);
  const current = summary.planned_monthly_saving;
  useEffect(() => { setValue(current == null ? "" : String(current).replace(".", ",")); }, [current]);

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseAmount(value);
    if (Number.isNaN(amount)) {
      setMsg({ tone: "critical", text: `« ${value} » n'est pas un montant (ex. 400 ou 1 200,50 €).` });
      return;
    }
    try {
      await api.saveFinanceSettings({ planned_monthly_saving: amount });
      setMsg({ tone: "good", text: amount === null ? "Épargne prévue retirée" : "Épargne prévue enregistrée" });
      onSaved();
    } catch (err) {
      setMsg({ tone: "critical", text: err.message });
    }
  };

  return (
    <form className="planned" onSubmit={submit} noValidate>
      <label className="field inline">
        <span className="muted small">Épargne mensuelle prévue</span>
        <input inputMode="decimal" placeholder="ex. 400" value={value}
          aria-invalid={Number.isNaN(parseAmount(value)) || undefined}
          onChange={(e) => { setValue(e.target.value); setMsg(null); }} />
        <span className="muted small">€</span>
        <button type="submit" className="secondary">Enregistrer</button>
      </label>
      <p className="muted small">
        Utilisée pour la projection tant que tu as moins de {summary.min_history_months} mois saisis
        ({summary.history_months} pour l'instant), ensuite l'épargne mesurée prend le relais.
      </p>
      {msg && <p className={`small ink-${msg.tone}`} role={msg.tone === "critical" ? "alert" : "status"}>{msg.text}</p>}
    </form>
  );
}

function savingSub(s) {
  if (s.saving_source === "measured") return `mesurée sur ${Math.min(s.history_months - 1, 6)} mois`;
  if (s.saving_source === "planned") {
    return s.measured_saving != null ? `prévue (mesurée : ${fmtEur(s.measured_saving)})` : "prévue";
  }
  if (s.saving_source === "simulated") return "simulée";
  return "saisis 2 mois ou une épargne prévue";
}

// ------------------------------------------------------------------ page
export default function Finances() {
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
    })).then((ok) => ok && setNewAccount({ name: "", kind: "livret", annual_rate: "" }));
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
            <div className="tiles three">
              <div className="tile"><span>Total</span><strong>{fmtEur(s.latest_total)}</strong></div>
              <div className="tile">
                <span>Épargne / mois</span>
                <strong>{fmtEur(s.monthly_saving)}</strong>
                <span className={`small source-${s.saving_source}`}>{savingSub(s)}</span>
              </div>
              <div className="tile"><span>Rendement moyen</span><strong>{fmtNum(s.weighted_rate, " %")}</strong></div>
            </div>
            <LineChart
              points={s.months.map((m) => ({ x: m.month, y: m.total, projected: m.projected }))}
              refs={s.goals.map((g) => ({ y: g.target_amount, label: g.name }))}
              format={fmtEur}
              formatX={fmtMonth}
              formatTick={(v) => (v >= 1000 ? `${Math.round(v / 1000)} k€` : `${Math.round(v)} €`)}
            />
            <label className="field inline">
              <span className="muted small">Simuler une épargne mensuelle de</span>
              <input inputMode="decimal" placeholder={String(Math.round(s.monthly_saving))} value={simulated}
                aria-invalid={simulatedInvalid || undefined}
                onChange={(e) => setSimulated(e.target.value)} />
              <span className="muted small">€</span>
              {simulated && <button type="button" className="ghost small" onClick={() => setSimulated("")}>Effacer</button>}
            </label>
            {simulatedInvalid && (
              <p className="error" role="alert">« {simulated} » n'est pas un montant (ex. 500 ou 1 200,50 €).</p>
            )}
            <p className="muted small">
              Pointillés : projection jusqu'à {fmtMonth(s.horizon)} avec {fmtEur(s.monthly_saving)} par mois
              ({SOURCE_LABEL[s.saving_source]}) + intérêts estimés.
            </p>
            <div className="divider" />
            <PlannedSaving summary={s} onSaved={summary.reload} />
          </>
        ) : (
          <p className="muted">Ajoute tes comptes puis saisis ton premier mois pour voir la courbe.</p>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2><PenLine size={18} aria-hidden="true" />Saisie du mois</h2></div>
        {active.length > 0 && snapshots.data ? (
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
                  <span className="small">{fmtEur(g.target_amount)}</span>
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

      <section className="card">
        <div className="card-head"><h2><PiggyBank size={18} aria-hidden="true" />Comptes</h2></div>
        <ul className="list">
          {(accounts.data || []).map((a) => {
            const bal = s?.by_account.find((b) => b.account_id === a.id);
            return (
              <li key={a.id} className={a.active ? "" : "done"}>
                <div className="stack">
                  <span>{a.name}</span>
                  <span className="muted small">{KINDS[a.kind]}, {fmtNum(a.annual_rate, " %")}</span>
                </div>
                <div className="row-end">
                  <strong className="small">{bal ? fmtEur(bal.balance) : "—"}</strong>
                  <button className="ghost small" onClick={() => accounts.run(() => api.updateAccount(a.id, { active: !a.active }))}>
                    {a.active ? "Archiver" : "Réactiver"}
                  </button>
                </div>
              </li>
            );
          })}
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
