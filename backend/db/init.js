// Creates the database and tables if they do not exist. Never drops anything.
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { db } from '../src/config.js';
import { CONTROL_ID } from '../src/controls.js';

const { database, ...server } = db;
let connection;

try {
  connection = await mysql.createConnection({ ...server, multipleStatements: true });
  await connection.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4', [database]);
  await connection.query('USE ??', [database]);
  await connection.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Columns added after the first version.
  for (const [table, column, definition] of [
    ['machines', 'driver', 'VARCHAR(30) NULL AFTER location'],
    ['machines', 'com_port', 'VARCHAR(100) NULL UNIQUE AFTER driver'],
    ['results', 'patient_name', 'VARCHAR(100) NULL AFTER sample_id'],
    ['results', 'patient_age', 'VARCHAR(20) NULL AFTER patient_name'],
    ['results', 'patient_gender', 'VARCHAR(20) NULL AFTER patient_age'],
    ['results', 'patient_id', 'VARCHAR(50) NULL AFTER sample_id'],
    ['readings', 'interpretation', 'VARCHAR(20) NULL'],
    ['readings', 'reference', 'VARCHAR(40) NULL'],
    ['results', 'control_lot', 'VARCHAR(50) NULL'],
    ['results', 'control_ranges', 'TEXT NULL'],
    ['results', 'is_control', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER content_hash'],
  ]) {
    const [found] = await connection.query('SHOW COLUMNS FROM ?? LIKE ?', [table, column]);
    if (found.length) continue;
    await connection.query(`ALTER TABLE ${table} ADD ${column} ${definition}`);
    // Controls run before this column existed were saved as patient results.
    if (column === 'is_control') {
      await connection.query('UPDATE results SET is_control = 1 WHERE sample_id REGEXP ?', [CONTROL_ID.source]);
    }
  }
  // The first version allowed 20 characters, too short for Mac port names.
  await connection.query('ALTER TABLE machines MODIFY com_port VARCHAR(100) NULL');
  console.log(`Database "${database}" is ready.`);
} catch (err) {
  console.error(`Database setup failed: ${err.message || err.code}`);
  console.error('Check the DB_* values in backend/.env');
  process.exitCode = 1;
} finally {
  await connection?.end();
}
