import mysql from 'mysql2/promise';
import { db } from './config.js';

// dateStrings keeps times exactly as the machine printed them.
export const pool = mysql.createPool({ ...db, connectionLimit: 10, dateStrings: true });
