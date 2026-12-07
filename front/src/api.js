const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `${res.status} ${res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

const json = (method, data) => ({ method, body: JSON.stringify(data) });

export const api = {
  listTasks: () => request("/tasks"),
  createTask: (data) => request("/tasks", json("POST", data)),
  updateTask: (id, data) => request(`/tasks/${id}`, json("PATCH", data)),
  deleteTask: (id) => request(`/tasks/${id}`, { method: "DELETE" }),

  garminDaily: (days = 14) => request(`/garmin/daily?days=${days}`),

  listProjects: () => request("/projects"),
  createProject: (data) => request("/projects", json("POST", data)),
  updateProject: (id, data) => request(`/projects/${id}`, json("PATCH", data)),
  deleteProject: (id) => request(`/projects/${id}`, { method: "DELETE" }),
};
