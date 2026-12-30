import { Router } from 'express';
import { judge } from '../controls.js';
import { pool } from '../db.js';
import { drivers } from '../drivers/index.js';
import { pendingFiles } from '../store.js';

const router = Router();
const COLUMNS = `r.id, r.machine_id, r.sample_id, r.patient_id, r.patient_name, r.patient_age, r.patient_gender, r.measured_at, r.received_at,
  r.status, r.notes, r.raw, r.is_control, r.control_lot, r.control_ranges,
  m.driver, m.name AS machine, m.model AS machine_model, m.location AS machine_location`;
const FROM = 'FROM results r JOIN machines m ON m.id = r.machine_id';
const MAX_LIMIT = 500;

async function addReadings(results) {
  if (!results.length) return results;
  const [readings] = await pool.query(
    'SELECT result_id, param, value, unit, flag, interpretation, reference FROM readings WHERE result_id IN (?) ORDER BY id',
    [results.map((r) => r.id)],
  );
  return results.map(({ control_ranges: ranges, driver, ...result }) => {
    const r = { ...result, panel: drivers[driver]?.panel ?? true };
    const own = readings.filter((x) => x.result_id === r.id);
    return r.is_control
      ? { ...r, ...judge(own, ranges && JSON.parse(ranges), r.notes, r.panel) }
      : { ...r, readings: own };
  });
}

// Newest first. Filters: sample (patient ID or name starts with), control (exact ID), date (day received),
// machine, status=review. Patients and controls are never listed together.
export const list = (isControl) => async (req, res) => {
  const text = (key) => (typeof req.query[key] === 'string' ? req.query[key].trim() : '');
  const where = ['r.is_control = ?'];
  const values = [isControl ? 1 : 0];

  if (text('control')) {
    where.push('r.sample_id = ?');
    values.push(text('control'));
  }

  if (text('sample')) {
    where.push('(r.sample_id LIKE ? OR r.patient_id LIKE ? OR r.patient_name LIKE ?)');
    const start = `${text('sample').replace(/[\\%_]/g, '\\$&')}%`;
    values.push(start, start, start);
  }
  if (text('date')) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text('date')) || Number.isNaN(Date.parse(text('date')))) {
      return res.status(400).json({ error: 'Invalid date' });
    }
    where.push('r.received_at >= ? AND r.received_at < ? + INTERVAL 1 DAY');
    values.push(text('date'), text('date'));
  }
  if (/^\d{1,9}$/.test(text('machine'))) {
    where.push('r.machine_id = ?');
    values.push(Number(text('machine')));
  }
  const filter = `WHERE ${where.join(' AND ')}`;
  const limit = Math.min(Math.max(Number.parseInt(text('limit'), 10) || 50, 1), MAX_LIMIT);

  const [[counts]] = await pool.query(
    `SELECT COUNT(*) AS total, COUNT(IF(r.status = 'review', 1, NULL)) AS review ${FROM} ${filter}`,
    values,
  );
  const [results] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} ${filter} ${text('status') === 'review' ? "AND r.status = 'review'" : ''}
     ORDER BY r.id DESC LIMIT ?`,
    [...values, limit],
  );
  res.json({ ...counts, pending: pendingFiles().length, results: await addReadings(results) });
};

router.get('/', list(false));

router.get('/:id', async (req, res) => {
  if (!/^\d{1,9}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE r.id = ?`, [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Result not found' });
  res.json((await addReadings(rows))[0]);
});

export default router;
