// Front matter: a strict YAML subset (plain or quoted scalars, lists, one nested
// map), read leniently from hand-written files and written in one canonical form.
// Shared by task and routine files; it needs nothing beyond Node.
const FRONT = /^---\r?\n([\s\S]*?)\r?\n?^---[ \t]*(?:\r?\n|$)/m;
const invalid = message => Object.assign(new Error(message), { status: 400 });


const reserved = /^(?:true|false|null|yes|no|on|off|~)$/i;
function scalar(value, inList = false) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  const text = String(value);
  // Letters, digits and quiet punctuation stay plain; anything YAML could read
  // differently is written as a JSON string, which YAML reads the same way.
  const plain = /^[\p{L}\p{N}][\p{L}\p{N} _.()/+&'-]*$|^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?$/u.test(text)
    && !/ $/.test(text) && !reserved.test(text) && !/^[-+]?\d+(?:\.\d+)?$/.test(text) && !(inList && text.includes(','));
  return plain ? text : JSON.stringify(text);
}
function list(values) { return `[${values.map(item => scalar(item, true)).join(', ')}]`; }

export function formatFrontMatter(fields, order = []) {
  const lines = [];
  const keys = [...order.filter(key => key in fields), ...Object.keys(fields).filter(key => !order.includes(key))];
  for (const key of keys) {
    const value = fields[key];
    if (value === undefined) continue;
    if (Array.isArray(value)) lines.push(`${key}: ${list(value)}`);
    else if (value && typeof value === 'object') {
      const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null && !(Array.isArray(item) && !item.length));
      if (!entries.length) continue;
      lines.push(`${key}:`);
      for (const [name, item] of entries) lines.push(`  ${name}: ${Array.isArray(item) ? list(item) : scalar(item)}`);
    } else lines.push(`${key}: ${scalar(value)}`);
  }
  return lines.join('\n') + '\n';
}

function readScalar(raw, line) {
  let text = raw.trim();
  if (!text || text === '~' || text === 'null') return null;
  if (text.startsWith('"')) {
    try { return JSON.parse(text); } catch { throw invalid(`Line ${line}: a quoted value is not closed or has an unknown escape.`); }
  }
  if (text.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(text)) throw invalid(`Line ${line}: a quoted value is not closed.`);
    return text.slice(1, -1).replace(/''/g, "'");
  }
  text = text.replace(/\s+#.*$/, '');
  if (/^(?:true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^[[{]/.test(text)) throw invalid(`Line ${line}: write a list as [a, b] on one line.`);
  return text;
}
function readList(raw, line) {
  const inner = raw.trim().slice(1, -1), items = [];
  let current = '', quote = null;
  for (let index = 0; index < inner.length; index++) {
    const char = inner[index];
    if (quote) {
      current += char;
      if (char === '\\' && quote === '"') { current += inner[++index] ?? ''; continue; }
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") { quote = char; current += char; }
    else if (char === ',') { items.push(current); current = ''; }
    else current += char;
  }
  if (quote) throw invalid(`Line ${line}: a quoted list item is not closed.`);
  if (current.trim() || items.length) items.push(current);
  return items.map(item => readScalar(item, line)).filter(item => item !== null);
}
const readValue = (raw, line) => /^\s*\[.*\]\s*$/.test(raw) ? readList(raw, line) : readScalar(raw, line);

export function parseFrontMatter(text, firstLine = 2) {
  const fields = {}, lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index], number = firstLine + index;
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const match = /^([A-Za-z_][\w-]*):(?:\s+(.*)|\s*)$/.exec(line);
    if (!match) throw invalid(`Line ${number}: expected "name: value".`);
    const [, key, rest = ''] = match;
    if (rest.trim()) { fields[key] = readValue(rest, number); continue; }
    // A nested block: "- item" lines form a list, "name: value" lines a map.
    const block = [];
    while (index + 1 < lines.length && (/^\s+\S|^-(?:\s|$)/.test(lines[index + 1]) || !lines[index + 1].trim())) block.push([lines[++index], firstLine + index]);
    const filled = block.filter(([item]) => item.trim() && !/^\s*#/.test(item));
    if (!filled.length) { fields[key] = null; continue; }
    if (filled.every(([item]) => /^\s*-(?:\s|$)/.test(item))) { fields[key] = filled.map(([item, at]) => readScalar(item.replace(/^\s*-\s?/, ''), at)).filter(item => item !== null); continue; }
    const nested = {};
    for (const [item, at] of filled) {
      const inner = /^\s+([A-Za-z_][\w-]*):(?:\s+(.*)|\s*)$/.exec(item);
      if (!inner) throw invalid(`Line ${at}: expected "  name: value" inside ${key}.`);
      nested[inner[1]] = readValue(inner[2] || '', at);
    }
    fields[key] = nested;
  }
  return fields;
}

/** Splits a file into its front matter text and body; null when it has none. */
export function splitFrontMatter(text) {
  const match = FRONT.exec(text);
  return match && match.index === 0 ? { front: match[1], body: text.slice(match[0].length) } : null;
}
