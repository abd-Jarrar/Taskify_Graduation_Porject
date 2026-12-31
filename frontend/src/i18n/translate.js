import en from './en.js';

/*
 * Counted words: "[n|one:1 day|other:{n} days]" picks the form for the number `n` with the rules of the
 * language (Arabic has six: zero, one, two, few 3-10, many 11-99, other). A missing form falls back to `other`.
 */
const rules = {};
const formOf = (n, lang) => (rules[lang] ??= new Intl.PluralRules(lang)).select(Number(n) || 0);

function plural(text, vars, lang) {
  return text.replace(/\[(\w+)\|([^\]]+)\]/g, (m, name, list) => {
    const forms = Object.fromEntries(list.split('|').map((x) => [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)]));
    return forms[formOf(vars[name], lang)] ?? forms.other;
  });
}

/** "Hello {name}" + { name: 'Sara' } -> "Hello Sara". Falls back to English, then to the key itself. */
export function translate(dict, key, vars, lang = 'en') {
  const text = dict[key] ?? en[key] ?? key;
  if (!vars) return text;
  return plural(text, vars, dict[key] ? lang : 'en').replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m));
}
