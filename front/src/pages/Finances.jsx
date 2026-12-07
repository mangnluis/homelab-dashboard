import { Landmark, PenLine, Flag, PiggyBank } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import { useApi } from "../hooks";
import { fmtEur, fmtMonth, fmtNum, todayIso } from "../format";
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
function MonthEntry({ accounts, snapshots, onSaved }) {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  // Pré-remplit avec le solde du mois choisi, sinon le dernier connu
  useEffect(() => {
    const target = `${month}-01`;
    const next = {};
    for (const a of accounts) {
      const mine = snapshots.filter((s) => s.account_id === a.id && s.month <= target);
      const last = mine[mine.length - 1];
      next[a.id] = last ? String(last.balance) : "";
    }
    setValues(next);
    setSaved(false);
  }, [month, accounts, snapshots]);

  const submit = async (e) => {
    e.preventDefault();
    const balances = Object.entries(values)
      .filter(([, v]) => v !== "" && !Number.isNaN(Number(v.replace(",", "."))))
      .map(([id, v]) => ({ account_id: Number(id), balance: Number(v.replace(",", ".")) }));
    if (!balances.length) return;
    try {
      setError(null);
      await api.saveMonth({ month: `${month}-01`, balances });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <form onSubmit={submit} className="stack gap">
      <label className="field">
        <span className="muted small">Mois</span>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      {accounts.map((a) => (
        <label key={a.id} className="field">
          <span className="muted small">{a.name}</span>
          <input inputMode="decimal" placeholder="Solde €" value={values[a.id] ?? ""}
            onChange={(e) => { setValues({ ...values, [a.id]: e.target.value }); setSaved(false); }} />
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <button type="submit">{saved ? "Enregistré ✓" : "Enregistrer le mois"}</button>
    </form>
  );
}

// ------------------------------------------------------------------ page
export default function Finances() {
  const [simulated, setSimulated] = useState("");
  const accounts = useApi(() => api.listAccounts());
  const snapshots = useApi(() => api.listSnapshots(240));
  const summary = useApi(
    () => api.financeSummary({ monthly_saving: simulated === "" ? undefined : simulated }),
    [simulated]
  );
  const [newAccount, setNewAccount] = useState({ name: "", kind: "livret", annual_rate: "" });
  const [newGoal, setNewGoal] = useState({ name: "", target_amount: "", target_date: "" });

  const refresh = () => { snapshots.reload(); summary.reload(); };
  const active = (accounts.data || []).filter((a) => a.active);
  const s = summary.data;
  const error = accounts.error || summary.error || snapshots.error;

  const addAccount = (e) => {
    e.preventDefault();
    if (!newAccount.name.trim()) return;
    accounts.run(() => api.createAccount({
      name: newAccount.name.trim(), kind: newAccount.kind,
      annual_rate: Number(String(newAccount.annual_rate).replace(",", ".")) || 0,
    })).then((ok) => ok && setNewAccount({ name: "", kind: "livret", annual_rate: "" }));
  };

  const addGoal = (e) => {
    e.preventDefault();
    const amount = Number(newGoal.target_amount);
    if (!newGoal.name.trim() || !amount) return;
    summary.run(() => api.createGoal({
      name: newGoal.name.trim(), target_amount: amount, target_date: newGoal.target_date || null,
    })).then((ok) => ok && setNewGoal({ name: "", target_amount: "", target_date: "" }));
  };

  return (
    <div className="grid">
      {error && <p className="error span-2">{error}</p>}

      <section className="card span-2">
        <div className="card-head">
          <h2><Landmark size={18} aria-hidden="true" />Patrimoine</h2>
          {s?.latest_month && <span className="muted small">au {fmtMonth(s.latest_month)}</span>}
        </div>
        {s && s.months.length > 0 ? (
          <>
            <div className="tiles three">
              <div className="tile"><span>Total</span><strong>{fmtEur(s.latest_total)}</strong></div>
              <div className="tile"><span>Épargne / mois</span><strong>{fmtEur(s.monthly_saving)}</strong></div>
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
                onChange={(e) => setSimulated(e.target.value.replace(",", "."))} />
              <span className="muted small">€</span>
            </label>
            <p className="muted small">
              Pointillés : projection jusqu'à {fmtMonth(s.horizon)} (épargne moyenne des 6 derniers mois + intérêts estimés).
            </p>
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
