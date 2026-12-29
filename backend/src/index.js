import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { SerialPort } from 'serialport';
import { port } from './config.js';
import { pool } from './db.js';
import { drivers } from './drivers/index.js';
import { startAll, stopAll } from './manager.js';
import { normalizePort } from './ports.js';
import calibrations from './routes/calibrations.js';
import controls from './routes/controls.js';
import machines from './routes/machines.js';
import results from './routes/results.js';
import { startRetrying } from './store.js';

const app = express();
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Database check failed:', err.message || err.code);
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});

app.get('/api/options', async (req, res) => {
  const ports = await SerialPort.list().catch(() => []);
  res.json({
    drivers: Object.entries(drivers).map(([id, { label }]) => ({ id, label })),
    ports: ports.map(({ path, friendlyName }) => {
      const name = normalizePort(path);
      return { path: name, label: friendlyName || name };
    }),
  });
});

app.use('/api/machines', machines);
app.use('/api/results', results);
app.use('/api/controls', controls);
app.use('/api/calibrations', calibrations);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// After `npm run build` in web/, serve the React app from the same server.
const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: webDist }));
}

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status < 500 ? err.message : 'Internal server error' });
});

// Local only: there is no login yet, so do not expose the API to the network.
app.listen(port, '127.0.0.1', (err) => {
  if (err) {
    console.error(`Could not start server: ${err.message}`);
    process.exit(1);
  }
  console.log(`API running on http://localhost:${port}`);
  startRetrying();
  startAll();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await stopAll();
    process.exit(0);
  });
}
