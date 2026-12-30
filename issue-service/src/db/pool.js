import pg from 'pg';
import { config } from '../config.js';

// DATE columns (sprint dates, due dates) stay 'YYYY-MM-DD' text: turning them into JS Dates would apply the
// server's time zone and could shift the day.
pg.types.setTypeParser(1082, (value) => value);

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
});

export const query = (text, params) => pool.query(text, params);
