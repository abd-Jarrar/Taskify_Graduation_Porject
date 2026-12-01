/*
 * @mentions (pure logic).
 * A comment body stores a mention as the token  @[<user id>]  so a rename never breaks it. The client
 * shows it as "@Name" and the server returns the names next to the comment.
 */
const TOKEN = /@\[([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;

export const MAX_MENTIONS = 10;

/** Distinct user ids mentioned in a body, lower-cased, in order of first appearance. */
export function extractMentions(body) {
  const ids = [];
  for (const m of String(body).matchAll(TOKEN)) {
    const id = m[1].toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Ids that are in `next` but were not in `previous` (people mentioned for the first time by an edit). */
export const addedMentions = (previous, next) => {
  const before = new Set(previous.map((x) => String(x).toLowerCase()));
  return next.filter((id) => !before.has(id));
};
