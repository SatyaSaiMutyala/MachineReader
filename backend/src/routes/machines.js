import { Router } from 'express';
import { pool } from '../db.js';
import { drivers } from '../drivers/index.js';
import { apply, describe, recentLines, remove } from '../manager.js';
import { isPort, normalizePort } from '../ports.js';

const router = Router();
const FIELDS = ['name', 'model', 'location', 'driver', 'com_port'];

router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
  req.machineId = Number(id);
  next();
});

function validate(req, res, next) {
  const fail = (error) => res.status(400).json({ error });
  const machine = {};
  for (const field of FIELDS) {
    const value = req.body?.[field] ?? '';
    if (typeof value !== 'string') return fail(`${field} must be text`);
    machine[field] = value.trim() || null;
    if (machine[field]?.length > 100) return fail(`${field} must be 100 characters or fewer`);
  }
  if (!machine.name) return fail('name is required');
  if (machine.driver && !Object.hasOwn(drivers, machine.driver)) return fail('Unknown machine type');
  machine.com_port = machine.com_port && normalizePort(machine.com_port);
  if (machine.com_port && !isPort(machine.com_port)) {
    return fail('Port must look like COM3 (Windows) or /dev/cu.usbserial-0001 (Mac)');
  }
  if (!machine.driver !== !machine.com_port) {
    return fail('Choose both a machine type and a port, or neither');
  }
  req.machine = machine;
  next();
}

const withConnection = (machine) => ({
  ...machine,
  panel: drivers[machine.driver]?.panel ?? true,
  tests: drivers[machine.driver]?.tests ?? [],
  connection: describe(machine.id),
});

async function findById(id) {
  const [rows] = await pool.execute('SELECT * FROM machines WHERE id = ?', [id]);
  return rows[0];
}

const notFound = (res) => res.status(404).json({ error: 'Machine not found' });

function rejectDuplicatePort(err) {
  if (err.code === 'ER_DUP_ENTRY') {
    throw Object.assign(new Error('Another machine already uses this port'), { status: 409 });
  }
  throw err;
}

router.get('/', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM machines ORDER BY id DESC');
  res.json(rows.map(withConnection));
});

router.get('/:id', async (req, res) => {
  const machine = await findById(req.machineId);
  if (!machine) return notFound(res);
  res.json(withConnection(machine));
});

// Latest text received from the machine, for checking a new connection.
router.get('/:id/live', (req, res) => {
  res.json({ connection: describe(req.machineId), lines: recentLines(req.machineId) });
});

router.post('/', validate, async (req, res) => {
  const [result] = await pool.execute(
    'INSERT INTO machines (name, model, location, driver, com_port) VALUES (?, ?, ?, ?, ?)',
    FIELDS.map((field) => req.machine[field]),
  ).catch(rejectDuplicatePort);
  const machine = await findById(result.insertId);
  await apply(machine);
  res.status(201).json(withConnection(machine));
});

router.put('/:id', validate, async (req, res) => {
  const [result] = await pool.execute(
    'UPDATE machines SET name = ?, model = ?, location = ?, driver = ?, com_port = ? WHERE id = ?',
    [...FIELDS.map((field) => req.machine[field]), req.machineId],
  ).catch(rejectDuplicatePort);
  if (!result.affectedRows) return notFound(res);
  const machine = await findById(req.machineId);
  await apply(machine);
  res.json(withConnection(machine));
});

router.delete('/:id', async (req, res) => {
  const [result] = await pool.execute('DELETE FROM machines WHERE id = ?', [req.machineId])
    .catch((err) => {
      if (err.code !== 'ER_ROW_IS_REFERENCED_2') throw err;
      throw Object.assign(new Error('This machine has saved results or calibrations, so it cannot be deleted'), { status: 409 });
    });
  if (!result.affectedRows) return notFound(res);
  await remove(req.machineId);
  res.status(204).end();
});

export default router;
