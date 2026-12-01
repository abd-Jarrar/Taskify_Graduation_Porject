/*
 * @mentions on the client.
 * The server stores a mention as the token  @[<user id>]  (a rename never breaks it). While typing, the
 * person sees "@Name". These helpers convert between the two. Pure functions, tested in tests/mentions.test.js.
 */
const TOKEN = /@\[([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;
const isWordChar = (ch) => ch !== undefined && ch !== '' && /[\p{L}\p{N}_]/u.test(ch);

/**
 * "@Name" -> "@[id]" for each chosen person (the first valid occurrence each). Longest names first, so
 * "@Sara Ali" is not read as "@Sara". An occurrence must start the text or follow a space, and must not
 * continue into a longer word.
 */
export function encodeMentions(text, chosen) {
  let out = text;
  const people = [...chosen].filter((p) => p.name).sort((a, b) => b.name.length - a.name.length);
  for (const p of people) {
    const needle = `@${p.name}`;
    let from = 0;
    for (;;) {
      const i = out.indexOf(needle, from);
      if (i === -1) break;
      const before = out[i - 1];
      const after = out[i + needle.length];
      if ((before === undefined || /\s/.test(before)) && !isWordChar(after)) {
        out = `${out.slice(0, i)}@[${p.id}]${out.slice(i + needle.length)}`;
        break;
      }
      from = i + 1;
    }
  }
  return out;
}

const nameOf = (mentions, id) => mentions.find((m) => m.id === id)?.name;

/** Splits a stored body into text and mention parts for display. `fallback` names a person we cannot resolve. */
export function decodeBody(body, mentions, fallback = 'user') {
  const parts = [];
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    if (m.index > last) parts.push({ type: 'text', text: body.slice(last, m.index) });
    const id = m[1].toLowerCase();
    parts.push({ type: 'mention', id, name: nameOf(mentions, id) || fallback });
    last = m.index + m[0].length;
  }
  if (last < body.length) parts.push({ type: 'text', text: body.slice(last) });
  return parts;
}

/** A stored body back into editable text ("@Name"), plus the people it mentions (to keep as chosen). */
export function toEditable(body, mentions, fallback = 'user') {
  const chosen = [];
  const text = body.replace(TOKEN, (_, rawId) => {
    const id = rawId.toLowerCase();
    const name = nameOf(mentions, id) || fallback;
    if (!chosen.some((c) => c.id === id)) chosen.push({ id, name });
    return `@${name}`;
  });
  return { text, chosen };
}

/** The "@query" being typed right before the caret, or null. */
export function activeMention(text, caret) {
  const m = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, query: m[2] } : null;
}
