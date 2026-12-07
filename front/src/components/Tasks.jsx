import { ListTodo } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState(null);

  const run = async (fn) => {
    try {
      setError(null);
      await fn();
      setTasks(await api.listTasks());
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    run(async () => {});
  }, []);

  const add = (e) => {
    e.preventDefault();
    const value = title.trim();
    if (!value) return;
    run(async () => {
      await api.createTask({ title: value });
      setTitle("");
    });
  };

  const remaining = tasks.filter((t) => !t.done).length;

  return (
    <section className="card">
      <div className="card-head">
        <h2><ListTodo size={18} aria-hidden="true" />Tâches</h2>
        <span className="badge">{remaining}</span>
      </div>
      {error && <p className="error">{error}</p>}
      <form onSubmit={add} className="row">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nouvelle tâche…"
        />
        <button type="submit">Ajouter</button>
      </form>
      <ul className="list">
        {tasks.map((t) => (
          <li key={t.id} className={t.done ? "done" : ""}>
            <label>
              <input
                type="checkbox"
                checked={t.done}
                onChange={() => run(() => api.updateTask(t.id, { done: !t.done }))}
              />
              <span>{t.title}</span>
            </label>
            <button
              className="ghost"
              aria-label="Supprimer"
              onClick={() => run(() => api.deleteTask(t.id))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      {tasks.length === 0 && !error && <p className="muted">Rien à faire.</p>}
    </section>
  );
}
