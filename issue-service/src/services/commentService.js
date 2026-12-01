import { pool, query } from '../db/pool.js';
import { addedMentions, extractMentions, MAX_MENTIONS } from '../domain/mentions.js';
import { canComment, canDeleteComment, canEditComment, commentPermissions } from '../domain/permissions.js';
import { publish } from '../events/publisher.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { resolveUsers } from './identityClient.js';
import { loadWithAccess } from './issueService.js';
import { getMembership } from './projectClient.js';

const commentNotFound = () => notFound('COMMENT_NOT_FOUND', 'Comment not found');

async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Every mentioned person must be a member of the project (checked fresh, never from the cache). */
async function validateMentions(projectId, ids) {
  if (ids.length > MAX_MENTIONS) throw badRequest('TOO_MANY_MENTIONS', `A comment can mention at most ${MAX_MENTIONS} people`);
  const answers = await Promise.all(ids.map((id) => getMembership(projectId, id, { fresh: true })));
  if (answers.some((m) => !m.isMember)) throw badRequest('MENTION_NOT_MEMBER', 'You can only mention members of this project');
}

function mapComment(row, issueKey, { users, access, userId }) {
  return {
    id: row.id,
    issueKey,
    author: users.get(row.author_id) ?? { id: row.author_id },
    body: row.body,
    mentions: row.mentions.map((id) => users.get(id) ?? { id }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    edited: row.edited_at !== null,
    permissions: commentPermissions(access, row, userId),
  };
}

const usersFor = (rows) => resolveUsers(rows.flatMap((r) => [r.author_id, ...r.mentions]));

export async function createComment(user, key, { body }) {
  const { row: issue, access } = await loadWithAccess(user, key);
  if (!canComment(access)) throw forbidden('FORBIDDEN', 'Only a Manager or a Developer can comment');
  const mentions = extractMentions(body);
  await validateMentions(issue.project_id, mentions);

  const row = await inTransaction(async (client) => {
    const { rows } = await client.query(
      'INSERT INTO comments (issue_id, author_id, body, mentions) VALUES ($1, $2, $3, $4::uuid[]) RETURNING *',
      [issue.id, user.id, body, mentions],
    );
    // Same transaction as the insert (outbox): the notification event cannot be lost.
    await publish('comment.created', {
      issueKey: issue.key, projectId: issue.project_id, commentId: rows[0].id, authorId: user.id,
      reporterId: issue.reporter_id, assigneeId: issue.assignee_id, mentionedIds: mentions,
    }, client);
    return rows[0];
  });
  return mapComment(row, issue.key, { users: await usersFor([row]), access, userId: user.id });
}

export async function listComments(user, key, { page, pageSize }) {
  const { row: issue, access } = await loadWithAccess(user, key);
  const { rows: c } = await query('SELECT COUNT(*)::int AS total FROM comments WHERE issue_id = $1', [issue.id]);
  const { rows } = await query(
    'SELECT * FROM comments WHERE issue_id = $1 ORDER BY created_at, id LIMIT $2 OFFSET $3',
    [issue.id, pageSize, (page - 1) * pageSize],
  );
  const users = await usersFor(rows);
  return {
    data: rows.map((r) => mapComment(r, issue.key, { users, access, userId: user.id })),
    pagination: { page, pageSize, total: c[0].total, totalPages: Math.ceil(c[0].total / pageSize) },
  };
}

async function loadComment(issue, commentId) {
  const { rows } = await query('SELECT * FROM comments WHERE id = $1 AND issue_id = $2', [commentId, issue.id]);
  if (!rows[0]) throw commentNotFound();
  return rows[0];
}

export async function updateComment(user, key, commentId, { body }) {
  const { row: issue, access } = await loadWithAccess(user, key);
  const existing = await loadComment(issue, commentId);
  if (!canEditComment(access, existing, user.id)) throw forbidden('FORBIDDEN', 'Only the author can edit a comment');
  const mentions = extractMentions(body);
  await validateMentions(issue.project_id, mentions);
  const fresh = addedMentions(existing.mentions, mentions);

  const row = await inTransaction(async (client) => {
    const { rows } = await client.query(
      'UPDATE comments SET body = $1, mentions = $2::uuid[], updated_at = now(), edited_at = now() WHERE id = $3 RETURNING *',
      [body, mentions, existing.id],
    );
    // Only people mentioned for the first time by this edit are notified.
    if (fresh.length) {
      await publish('comment.mention_added', {
        issueKey: issue.key, projectId: issue.project_id, commentId: existing.id, authorId: user.id, mentionedIds: fresh,
      }, client);
    }
    return rows[0];
  });
  return mapComment(row, issue.key, { users: await usersFor([row]), access, userId: user.id });
}

export async function deleteComment(user, key, commentId) {
  const { row: issue, access } = await loadWithAccess(user, key);
  const existing = await loadComment(issue, commentId);
  if (!canDeleteComment(access, existing, user.id)) throw forbidden('FORBIDDEN', 'Only the author or a project Manager can delete a comment');
  await query('DELETE FROM comments WHERE id = $1', [existing.id]);
}
