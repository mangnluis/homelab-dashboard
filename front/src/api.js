const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = Array.isArray(body.detail)
      ? body.detail.map((d) => d.msg).join(", ")
      : body.detail;
    throw new Error(detail || `${res.status} ${res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

const json = (method, data) => ({ method, body: JSON.stringify(data) });
const qs = (params) => {
  const clean = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return clean.length ? "?" + new URLSearchParams(clean).toString() : "";
};

export const api = {
  // Tâches
  listTasks: () => request("/tasks"),
  createTask: (data) => request("/tasks", json("POST", data)),
  updateTask: (id, data) => request(`/tasks/${id}`, json("PATCH", data)),
  deleteTask: (id) => request(`/tasks/${id}`, { method: "DELETE" }),

  // Sport
  sportSummary: () => request("/sport/summary"),
  sportHealth: () => request("/sport/health"),
  sportCalendar: (metric) => request(`/sport/calendar?metric=${metric}`),
  sleepClock: () => request("/sport/sleep-clock"),
  requestSync: () => request("/sport/sync", { method: "POST" }),
  syncStatus: () => request("/sport/sync"),

  // Projets dev
  listProjects: () => request("/projects"),
  createProject: (data) => request("/projects", json("POST", data)),
  updateProject: (id, data) => request(`/projects/${id}`, json("PATCH", data)),
  deleteProject: (id) => request(`/projects/${id}`, { method: "DELETE" }),

  // Business
  listLeads: (params = {}) => request("/leads" + qs(params)),
  leadStats: () => request("/leads/stats"),
  leadSegments: () => request("/leads/segments"),
  getLead: (id) => request(`/leads/${id}`),
  createLead: (data) => request("/leads", json("POST", data)),
  updateLead: (id, data) => request(`/leads/${id}`, json("PATCH", data)),
  deleteLead: (id) => request(`/leads/${id}`, { method: "DELETE" }),
  addLeadActivity: (id, data) => request(`/leads/${id}/activities`, json("POST", data)),
  searchCompanies: (params) => request("/leads/search-companies" + qs(params)),

  // Finances
  listAccounts: () => request("/finance/accounts"),
  createAccount: (data) => request("/finance/accounts", json("POST", data)),
  updateAccount: (id, data) => request(`/finance/accounts/${id}`, json("PATCH", data)),
  saveMonth: (data) => request("/finance/snapshots", json("PUT", data)),
  listSnapshots: (months = 24) => request(`/finance/snapshots?months=${months}`),
  createGoal: (data) => request("/finance/goals", json("POST", data)),
  deleteGoal: (id) => request(`/finance/goals/${id}`, { method: "DELETE" }),
  financeSummary: (params = {}) => request("/finance/summary" + qs(params)),
  financeSettings: () => request("/finance/settings"),
  saveFinanceSettings: (data) => request("/finance/settings", json("PUT", data)),

  // Veille
  veille: () => request("/veille"),

  // Météo
  weather: () => request("/weather"),
  geoCity: (lat, lon) => request(`/geo/city?lat=${lat}&lon=${lon}`),
};
