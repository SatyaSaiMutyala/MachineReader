import { Router } from 'express';
import { validateControl } from '../controls.js';
import { pool } from '../db.js';
import { list } from './results.js';

const router = Router();

router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
  next();
});

const reject = (status, message) => { throw Object.assign(new Error(message), { status }); };

function explain(err) {
  if (err.code === 'ER_DUP_ENTRY') reject(409, 'This machine already has a control with this ID');
  if (err.code === 'ER_NO_REFERENCED_ROW_2') reject(400, 'Machine not found');
  throw err;
}

// A control ID hides its results from the patient list, so it must never be a patient's ID.
async function checkNotPatient({ machineId, sampleId }) {
  const [used] = await pool.execute(
    'SELECT 1 FROM results WHERE machine_id = ? AND sample_id = ? AND is_control = 0 LIMIT 1', [machineId, sampleId]);
  if (used.length) reject(409, `${sampleId} is already used by a patient result. Choose an ID no patient has, such as QC1`);
}

// Runs received before the range was entered get it now. Runs already checked keep their own.
const fillEarlierRuns = ({ machineId, sampleId, lot, ranges }) => pool.execute(
  `UPDATE results SET control_lot = ?, control_ranges = ?
   WHERE machine_id = ? AND sample_id = ? AND is_control = 1 AND control_ranges IS NULL`,
  [lot, JSON.stringify(ranges), machineId, sampleId]);

// Also returns control IDs that were run without a range, so the user can be asked for one.
router.get('/', async (req, res) => {
  const [controls] = await pool.query(
    `SELECT c.*, m.name AS machine FROM controls c JOIN machines m ON m.id = c.machine_id
     ORDER BY m.name, c.sample_id`);
  const [unset] = await pool.query(
    `SELECT DISTINCT r.machine_id, UPPER(r.sample_id) AS sample_id, m.name AS machine
     FROM results r JOIN machines m ON m.id = r.machine_id
     LEFT JOIN controls c ON c.machine_id = r.machine_id AND c.sample_id = r.sample_id
     WHERE r.is_control = 1 AND c.id IS NULL ORDER BY 3, 2`);
  res.json({ controls: controls.map((c) => ({ ...c, ranges: JSON.parse(c.ranges) })), unset });
});

router.get('/runs', list(true));

router.post('/', async (req, res) => {
  const control = validateControl(req.body);
  await checkNotPatient(control);
  const [{ insertId }] = await pool.execute(
    'INSERT INTO controls (machine_id, sample_id, name, lot, ranges) VALUES (?, ?, ?, ?, ?)',
    [control.machineId, control.sampleId, control.name, control.lot, JSON.stringify(control.ranges)],
  ).catch(explain);
  await fillEarlierRuns(control);
  res.status(201).json({ id: insertId });
});

router.put('/:id', async (req, res) => {
  const control = validateControl(req.body);
  await checkNotPatient(control);
  const [{ affectedRows }] = await pool.execute(
    'UPDATE controls SET machine_id = ?, sample_id = ?, name = ?, lot = ?, ranges = ? WHERE id = ?',
    [control.machineId, control.sampleId, control.name, control.lot, JSON.stringify(control.ranges), req.params.id],
  ).catch(explain);
  if (!affectedRows) reject(404, 'Control not found');
  await fillEarlierRuns(control);
  res.json({ id: Number(req.params.id) });
});

// Runs already received keep their ranges and outcome.
router.delete('/:id', async (req, res) => {
  const [{ affectedRows }] = await pool.execute('DELETE FROM controls WHERE id = ?', [req.params.id]);
  if (!affectedRows) reject(404, 'Control not found');
  res.status(204).end();
});

export default router;
