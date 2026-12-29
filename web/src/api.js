async function request(path, { body, ...options } = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    ...(body && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Could not reach the server');
  return data;
}

export const getOptions = () => request('/options');
export const listResults = (filters) => request(`/results?${new URLSearchParams(filters)}`);
export const listControls = () => request('/controls');
export const listControlRuns = (filters) => request(`/controls/runs?${new URLSearchParams(filters)}`);
export const createControl = (body) => request('/controls', { method: 'POST', body });
export const updateControl = (id, body) => request(`/controls/${id}`, { method: 'PUT', body });
export const deleteControl = (id) => request(`/controls/${id}`, { method: 'DELETE' });
export const listCalibrations = (filters) => request(`/calibrations?${new URLSearchParams(filters)}`);
export const getResult = (id) => request(`/results/${id}`);
export const getMachine = (id) => request(`/machines/${id}`);
export const listMachines = () => request('/machines');
export const getLive = (id) => request(`/machines/${id}/live`);
export const createMachine = (body) => request('/machines', { method: 'POST', body });
export const updateMachine = (id, body) => request(`/machines/${id}`, { method: 'PUT', body });
export const deleteMachine = (id) => request(`/machines/${id}`, { method: 'DELETE' });
