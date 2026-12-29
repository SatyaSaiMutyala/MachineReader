// Sample data for looking at the app. "add" replaces earlier sample data; "remove" deletes it.
// Only touches results that belong to the machine named below.
import { pool } from '../src/db.js';

const MACHINE = 'Demo analyzer (sample data)';
const LIMITS = { Na: [135, 145], K: [3.5, 5.1], iCa: [1.1, 1.35], Cl: [98, 107], pH: [7.35, 7.45] };
// Minutes ago, patient number (null = not sent), Na, K, iCa, Cl, pH, note
const SAMPLES = [
  [2, 1012, '152.4', '3.10', '1.164', '102.2', '7.41'],
  [9, 1011, '139.8', '4.21', '1.218', '101.6', '7.39'],
  [17, null, '141.2', '4.05', '1.190', '103.4', '7.40', 'No patient ID was sent'],
  [26, 1010, '128.6', '5.92', '1.142', '94.3', '7.31'],
  [38, 1009, '137.5', '3.88', '1.246', '100.9', '7.42'],
  [51, 1008, '143.1', '4.47', '0.982', '105.2', '7.38'],
  [64, 1007, '140.3', '4.12', '1.205', '102.8', '7.40'],
  [80, 1006, '136.9', '2.94', '1.177', '99.1', '7.48'],
  [97, 1005, '138.4', null, '1.231', '101.7', '7.41', 'Could not read line: K = ---- mmol/L'],
  [115, 1004, '144.0', '4.66', '1.288', '110.5', '7.36'],
  [1450, 1003, '141.7', '3.97', '1.199', '103.0', '7.43'],
  [1472, 1002, '133.2', '4.30', '1.156', '97.4', '7.37'],
  [1495, 1001, '139.1', '4.08', '1.224', '102.1', '7.40'],
];

const pad = (n) => String(n).padStart(2, '0');
function clock(minutesAgo) {
  const d = new Date(Date.now() - minutesAgo * 60000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function removeDemo(connection) {
  const [result] = await connection.query(
    'DELETE r FROM results r JOIN machines m ON m.id = r.machine_id WHERE m.name = ?', [MACHINE]);
  await connection.query('DELETE FROM machines WHERE name = ?', [MACHINE]);
  return result.affectedRows;
}

async function addDemo(connection) {
  const [{ insertId: machineId }] = await connection.query(
    'INSERT INTO machines (name, model, location) VALUES (?, ?, ?)', [MACHINE, 'ST-200', 'Not a real machine']);
  for (const [minutes, number, ...rest] of SAMPLES.toReversed()) {
    const note = rest[5] ?? null;
    const readings = Object.entries(LIMITS).flatMap(([param, [low, high]], i) => {
      const value = rest[i];
      if (value === null) return [];
      const flag = Number(value) > high ? 'HIGH' : Number(value) < low ? 'LOW' : null;
      return [[param, value, param === 'pH' ? 'pH' : 'mmol/L', flag]];
    });
    const raw = ['SAMPLE DATA, NOT FROM A MACHINE', ...(number ? [`PATIENT ID:DEMO-${number}`] : []),
      ...readings.map(([param, value, unit, flag]) => `${param} = ${value} ${unit} ${flag ?? ''}`.trim())].join('\n');
    const [{ insertId }] = await connection.query(
      `INSERT INTO results (machine_id, sample_id, measured_at, received_at, status, notes, raw)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [machineId, number && `DEMO-${number}`, clock(minutes), clock(minutes), note ? 'review' : 'ok', note, raw]);
    await connection.query('INSERT INTO readings (result_id, param, value, unit, flag) VALUES ?',
      [readings.map((reading) => [insertId, ...reading])]);
  }
}

const action = process.argv[2];
if (!['add', 'remove'].includes(action)) {
  console.error('Use: npm run demo:add  or  npm run demo:remove');
  process.exit(1);
}

let connection;
try {
  connection = await pool.getConnection();
  await connection.beginTransaction();
  const removed = await removeDemo(connection);
  if (action === 'add') await addDemo(connection);
  await connection.commit();
  console.log(action === 'add' ? `Added ${SAMPLES.length} sample results.` : `Removed ${removed} sample results.`);
} catch (err) {
  await connection?.rollback().catch(() => {});
  console.error(`Sample data failed: ${err.message || err.code}`);
  process.exitCode = 1;
} finally {
  connection?.release();
  await pool.end();
}
