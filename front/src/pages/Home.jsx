import { api } from "../api";
import { useApi } from "../hooks";
import Tasks from "../components/Tasks.jsx";
import Projects from "../components/Projects.jsx";
import { GymProgress, ReadinessBadge } from "./Sport.jsx";
import { fmtEur } from "../format";

function SportGlance() {
  const { data } = useApi(() => api.sportSummary(), [], { refreshMinutes: 5 });
  return (
    <a href="#sport" className="card card-link">
      <div className="card-head"><h2>Santé</h2><span className="muted small">›</span></div>
      {data ? (
        <>
          <ReadinessBadge readiness={data.readiness} />
          <GymProgress done={data.gym_this_week} goal={data.goal} />
        </>
      ) : <p className="muted">…</p>}
    </a>
  );
}

function BusinessGlance() {
  const { data } = useApi(() => api.leadStats(), [], { refreshMinutes: 5 });
  return (
    <a href="#business" className="card card-link">
      <div className="card-head"><h2>Business</h2><span className="muted small">›</span></div>
      {data ? (
        <div className="tiles">
          <div className="tile"><span>Leads actifs</span>
            <strong>{data.total - (data.by_status.won || 0) - (data.by_status.lost || 0)}</strong></div>
          <div className="tile"><span>Actions dues</span>
            <strong className={data.due ? "late" : ""}>{data.due}</strong></div>
        </div>
      ) : <p className="muted">…</p>}
    </a>
  );
}

function FinanceGlance() {
  const { data } = useApi(() => api.financeSummary(), [], { refreshMinutes: 15 });
  if (!data || !data.months.length) return null;
  return (
    <a href="#finances" className="card card-link">
      <div className="card-head"><h2>Finances</h2><span className="muted small">›</span></div>
      <div className="tiles">
        <div className="tile"><span>Patrimoine</span><strong>{fmtEur(data.latest_total)}</strong></div>
        <div className="tile"><span>Épargne / mois</span><strong>{fmtEur(data.monthly_saving)}</strong></div>
      </div>
    </a>
  );
}

export default function Home() {
  return (
    <div className="grid">
      <SportGlance />
      <Tasks />
      <BusinessGlance />
      <Projects />
      <FinanceGlance />
    </div>
  );
}
