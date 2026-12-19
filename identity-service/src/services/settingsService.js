import { pool, query } from '../db/pool.js';
import { recordAudit } from './auditService.js';

/*
 * System settings: one row, owned by the Identity Service.
 * Everything in it is safe to show to anyone (the login page needs the name and the sign-up switch),
 * so never add a secret here.
 */
const COLUMNS = {
  systemName: 'system_name',
  allowRegistration: 'allow_registration',
  maxSprintDays: 'max_sprint_days',
};

const toSettings = (r) => Object.fromEntries(Object.entries(COLUMNS).map(([key, col]) => [key, r[col]]));

export async function getSettings() {
  const { rows } = await query('SELECT * FROM system_settings');
  return toSettings(rows[0]);
}

/** Saves only what really changed, with one audit entry ({ field: { from, to } }) in the same transaction. */
export async function updateSettings(actor, patch) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM system_settings FOR UPDATE');
    const before = toSettings(rows[0]);
    const changed = Object.keys(COLUMNS).filter((k) => patch[k] !== undefined && patch[k] !== before[k]);
    if (changed.length) {
      const sets = changed.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(', ');
      await client.query(`UPDATE system_settings SET ${sets}, updated_at = now()`, changed.map((k) => patch[k]));
      await recordAudit(client, {
        actor,
        action: 'SETTINGS_UPDATED',
        details: Object.fromEntries(changed.map((k) => [k, { from: before[k], to: patch[k] }])),
      });
    }
    await client.query('COMMIT');
    return { ...before, ...Object.fromEntries(changed.map((k) => [k, patch[k]])) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
