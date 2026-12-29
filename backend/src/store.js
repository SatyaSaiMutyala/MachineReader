// Results go to disk first and leave it only once MySQL has them, because the
// machine cannot send a result again.
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { pool } from './db.js';

const RETRY_MS = 10000;
const DIR = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
let saving = false;
let again = false;

function localTime(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ` +
    `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

export function receive(machineId, result) {
  const item = { machineId, receivedAt: localTime(), ...result };
  try {
    mkdirSync(DIR, { recursive: true });
    const file = join(DIR, `${Date.now()}-${randomUUID()}`);
    writeFileSync(`${file}.tmp`, JSON.stringify(item), { flush: true });
    renameSync(`${file}.tmp`, `${file}.json`);
  } catch (err) {
    console.error('Could not write result to disk, saving directly:', err.message);
    save(item).catch((e) => console.error('RESULT LOST:', e.message, JSON.stringify(item)));
    return;
  }
  savePending();
}

export async function savePending() {
  if (saving) {
    again = true;
    return;
  }
  saving = true;
  try {
    do {
      again = false;
      for (const name of pendingFiles()) {
        try {
          await save(JSON.parse(readFileSync(join(DIR, name), 'utf8')));
          rmSync(join(DIR, name));
        } catch (err) {
          console.error(`Result ${name} not saved yet, will retry:`, err.message || err.code);
        }
      }
    } while (again);
  } finally {
    saving = false;
  }
}

export function pendingFiles() {
  try {
    return readdirSync(DIR).filter((name) => name.endsWith('.json')).sort();
  } catch {
    return [];
  }
}

async function save({ machineId, receivedAt, sampleId, patient = {}, measuredAt, readings, notes, raw }) {
  // A reprint has the same machine time and values. Without a time we cannot tell, so keep both.
  const hash = measuredAt && createHash('sha1')
    .update(JSON.stringify([machineId, sampleId, measuredAt, readings]))
    .digest('hex');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [{ insertId }] = await connection.execute(
      `INSERT INTO results (machine_id, sample_id, patient_name, patient_age, patient_gender,
         measured_at, received_at, status, notes, raw, content_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [machineId, sampleId, patient.name ?? null, patient.age ?? null, patient.gender ?? null,
        measuredAt, receivedAt, notes.length ? 'review' : 'ok',
        notes.join('\n') || null, raw, hash],
    );
    for (const { param, value, unit, flag } of readings) {
      await connection.execute(
        'INSERT INTO readings (result_id, param, value, unit, flag) VALUES (?, ?, ?, ?, ?)',
        [insertId, param, value, unit, flag],
      );
    }
    await connection.commit();
  } catch (err) {
    await connection.rollback().catch(() => {});
    if (err.code !== 'ER_DUP_ENTRY') throw err;
  } finally {
    connection.release();
  }
}

export function startRetrying() {
  savePending();
  setInterval(savePending, RETRY_MS).unref();
}
