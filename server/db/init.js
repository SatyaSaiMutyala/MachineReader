// Creates the database and tables if they do not exist. Never drops anything.
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { db } from '../src/config.js';

const { database, ...server } = db;
let connection;

try {
  connection = await mysql.createConnection({ ...server, multipleStatements: true });
  await connection.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4', [database]);
  await connection.query('USE ??', [database]);
  await connection.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Columns added after the first version of the machines table.
  for (const [column, definition] of [
    ['driver', 'VARCHAR(30) NULL AFTER location'],
    ['com_port', 'VARCHAR(20) NULL UNIQUE AFTER driver'],
  ]) {
    const [found] = await connection.query('SHOW COLUMNS FROM machines LIKE ?', [column]);
    if (!found.length) await connection.query(`ALTER TABLE machines ADD ${column} ${definition}`);
  }
  console.log(`Database "${database}" is ready.`);
} catch (err) {
  console.error(`Database setup failed: ${err.message || err.code}`);
  console.error('Check the DB_* values in server/.env');
  process.exitCode = 1;
} finally {
  await connection?.end();
}
