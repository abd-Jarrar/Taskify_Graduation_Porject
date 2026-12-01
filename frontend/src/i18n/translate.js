import en from './en.js';

/** "Hello {name}" + { name: 'Sara' } -> "Hello Sara". Falls back to English, then to the key itself. */
export function translate(dict, key, vars) {
  const text = dict[key] ?? en[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m));
}
