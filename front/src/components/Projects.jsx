import { FolderGit2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";

const STATUS = { idea: "Idée", active: "En cours", paused: "En pause", done: "Terminé" };

function ago(iso) {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso)) / 86_400_000);
  return days === 0 ? "aujourd'hui" : `il y a ${days} j`;
}

export default function Projects() {
  const [projects, setProjects] = useState([]);
  const [name, setName] = useState("");
  const [repo, setRepo] = useState("");
  const [error, setError] = useState(null);

  const run = async (fn) => {
    try {
      setError(null);
      await fn();
      setProjects(await api.listProjects());
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    run(async () => {});
  }, []);

  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    run(async () => {
      await api.createProject({ name: name.trim(), repo: repo.trim() || null, status: "active" });
      setName("");
      setRepo("");
    });
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2><FolderGit2 size={18} aria-hidden="true" />Projets dev</h2>
      </div>
      {error && <p className="error">{error}</p>}
      <form onSubmit={add} className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom" />
        <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" />
        <button type="submit">+</button>
      </form>
      <ul className="list">
        {projects.map((p) => (
          <li key={p.id}>
            <div className="project">
              <strong>{p.name}</strong>
              <span className="muted small">
                {STATUS[p.status]}
                {p.repo && `, ${p.repo}`}
                {p.last_push_at && `, push ${ago(p.last_push_at)}`}
                {p.open_issues != null && `, ${p.open_issues} issues`}
              </span>
            </div>
            <select
              value={p.status}
              onChange={(e) => run(() => api.updateProject(p.id, { status: e.target.value }))}
            >
              {Object.entries(STATUS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {projects.length === 0 && !error && <p className="muted">Aucun projet suivi.</p>}
    </section>
  );
}
