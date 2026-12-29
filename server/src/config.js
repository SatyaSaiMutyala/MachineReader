import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Resolve .env relative to this file so it loads from any working directory.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

export const port = Number(process.env.PORT) || 5000;

export const db = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'machine_reader',
};
