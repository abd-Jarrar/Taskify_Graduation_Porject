import { pool } from '../db/pool.js';
import { canEditProject } from '../domain/permissions.js';
import { buildWorkflow, resolveReplacements } from '../domain/workflow.js';
import { publish } from '../events/publisher.js';
import { forbidden } from '../utils/errors.js';

/*
 * Reads and writes a project's workflow (statuses + arrows). The rules live in domain/workflow.js.
 * Shape returned to clients: { statuses: [{ key, name, color, category, position, x, y, isStart }],
 *                              start: key, transitions: [{ from, to }] }
 */
const toStatus = (r) => ({
  key: r.key, name: r.name, color: r.color, category: r.category, position: r.position, x: r.x, y: r.y, isStart: r.is_start,
});

export async function loadWorkflow(projectId, db = pool) {
  const [{ rows: s }, { rows: t }] = await Promise.all([
    db.query('SELECT * FROM statuses WHERE project_id = $1 ORDER BY position', [projectId]),
    db.query('SELECT from_key, to_key FROM status_transitions WHERE project_id = $1 ORDER BY from_key, to_key', [projectId]),
  ]);
  const statuses = s.map(toStatus);
  return {
    statuses,
    start: statuses.find((x) => x.isStart)?.key ?? statuses[0]?.key ?? null,
    transitions: t.map((r) => ({ from: r.from_key, to: r.to_key })),
  };
}

/** Writes a built workflow (buildWorkflow's result) for a project that has none yet, inside `client`'s transaction. */
export async function insertWorkflow(client, projectId, built) {
  for (const s of built.statuses) {
    await client.query(
      `INSERT INTO statuses (project_id, key, name, color, category, position, x, y, is_start)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [projectId, s.key, s.name, s.color, s.category, s.position, s.x, s.y, s.isStart],
    );
  }
  for (const t of built.transitions) {
    await client.query('INSERT INTO status_transitions (project_id, from_key, to_key) VALUES ($1, $2, $3)', [projectId, t.from, t.to]);
  }
}

/**
 * Replaces the workflow (Manager only). Statuses whose ref is an existing key keep that key, so their
 * issues stay where they are even when renamed. The issues of removed statuses move to the status the
 * Manager chose (`replacements`); the Issue Service does that when it receives `workflow.updated`.
 */
export async function updateWorkflow(user, access, projectId, body) {
  if (!canEditProject(access)) throw forbidden('FORBIDDEN', 'Only a project Manager can change the workflow');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock the project row so two Managers saving at once cannot interleave.
    await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
    const { rows: old } = await client.query('SELECT key FROM statuses WHERE project_id = $1', [projectId]);
    const oldKeys = old.map((r) => r.key);

    const built = buildWorkflow(body, oldKeys);
    const moves = resolveReplacements(oldKeys, built, body.replacements ?? {});

    // Delete-then-insert keeps the code simple; keys are kept, so nothing that points at a key breaks.
    await client.query('DELETE FROM status_transitions WHERE project_id = $1', [projectId]);
    await client.query('DELETE FROM statuses WHERE project_id = $1', [projectId]);
    await insertWorkflow(client, projectId, built);
    await client.query('UPDATE projects SET updated_at = now() WHERE id = $1', [projectId]);

    await publish('workflow.updated', {
      projectId,
      changedBy: user.id,
      replacements: moves,
      statuses: built.statuses.map((s) => ({ key: s.key, name: s.name, category: s.category })),
    }, client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return loadWorkflow(projectId);
}
