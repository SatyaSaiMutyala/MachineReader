import { Connection } from './connection.js';
import { pool } from './db.js';
import { drivers } from './drivers/index.js';
import { receive } from './store.js';

const connections = new Map();

// Opens, changes or closes a machine's port to match its saved settings.
export async function apply({ id, driver, com_port: path }) {
  const current = connections.get(id);
  if (current && current.path === path && current.driver === drivers[driver]) return;
  connections.delete(id);
  await current?.stop();
  if (driver && path) {
    connections.set(id, new Connection({
      path,
      driver: drivers[driver],
      onResult: (result) => receive(id, result),
      onCalibration: (calibration) => receive(id, { type: 'calibration', ...calibration }),
    }));
  }
}

export async function remove(id) {
  const current = connections.get(id);
  connections.delete(id);
  await current?.stop();
}

export function describe(id) {
  const connection = connections.get(id);
  return connection
    ? { status: connection.status, error: connection.error }
    : { status: 'not set up', error: null };
}

export const recentLines = (id) => connections.get(id)?.lines ?? [];

export async function startAll() {
  try {
    const [machines] = await pool.query('SELECT id, driver, com_port FROM machines');
    for (const machine of machines) await apply(machine);
  } catch (err) {
    console.error('Could not load machines, retrying in 5s:', err.message || err.code);
    setTimeout(startAll, 5000);
  }
}

export const stopAll = () => Promise.all([...connections.keys()].map(remove));
