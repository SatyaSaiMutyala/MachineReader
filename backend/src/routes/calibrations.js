import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();
const LIMIT = 200;

// Newest first. Filter: machine.
router.get('/', async (req, res) => {
  const machine = /^\d{1,9}$/.test(req.query.machine ?? '') ? Number(req.query.machine) : null;
  const [rows] = await pool.query(
    `SELECT c.id, c.machine_id, c.measured_at, c.received_at, c.status, c.notes, c.slopes, c.raw, m.name AS machine
     FROM calibrations c JOIN machines m ON m.id = c.machine_id
     ${machine ? 'WHERE c.machine_id = ?' : ''} ORDER BY c.id DESC LIMIT ?`,
    machine ? [machine, LIMIT] : [LIMIT]);
  res.json(rows.map((row) => ({ ...row, slopes: JSON.parse(row.slopes) })));
});

export default router;
