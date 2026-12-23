/**
 * SharedPreferences XML surgery.
 *
 * A SharedPreferences file is a `<map>` of typed elements, including `<set>`
 * keys and elements this extension does not model. Rebuilding the file from a
 * parse therefore deletes data: anything the parser did not understand simply
 * never gets written back. These helpers edit exactly one element and copy
 * every other byte through untouched, so a `<set>` key or an unknown element
 * survives an edit made in the inspector.
 */

export type SharedPrefType = 'string' | 'int' | 'long' | 'float' | 'boolean' | 'set';

export const SHARED_PREF_TYPES: readonly SharedPrefType[] = ['string', 'int', 'long', 'float', 'boolean', 'set'];

export interface SharedPrefItem {
  key: string;
  value: string;
  type: SharedPrefType;
  /** Present for `<set>` keys: the individual strings, in file order. */
  values?: string[];
}

export interface SharedPrefEdit {
  key: string;
  /** New value. For a set, one entry per line or comma-separated. */
  value?: string;
  type?: SharedPrefType;
  /** Remove the element instead of writing a value. */
  delete?: boolean;
}

/** Raised when a file must not be rewritten because it is not understood. */
export class SharedPrefsParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SharedPrefsParseError';
  }
}

const TYPE_ALTERNATION = SHARED_PREF_TYPES.join('|');

export function escapeXmlText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeXmlAttr(value: string): string {
  return escapeXmlText(value).replace(/"/g, '&quot;');
}

export function unescapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/g, '&');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readAttr(attrs: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(attrs || '');
  return match ? unescapeXml(match[1]) : undefined;
}

/**
 * Every typed element in the file, including `<set>` keys. Unknown elements and
 * anything that is not a typed preference are left out, which is why callers
 * must edit through {@link applyPrefEdit} rather than rebuild the file.
 */
export function parseSharedPrefsXml(xml: string): SharedPrefItem[] {
  const items: SharedPrefItem[] = [];
  if (!xml) return items;

  // The closing tag is matched through a backreference, not through the type
  // alternation: a <set> whose members are <string> elements must not stop at
  // the first </string> inside it. Attributes are matched in any order, because
  // Android writes `value` before `name` for a numeric preference.
  const elementRe = new RegExp(
    `<(string|int|long|float|boolean|set)((?:\\s+[A-Za-z_:][\\w:.-]*="[^"]*")+)\\s*(?:\\/>|>([\\s\\S]*?)<\\/\\1>)`,
    'g'
  );

  let shape: RegExpExecArray | null;
  while ((shape = elementRe.exec(xml)) !== null) {
    const type = shape[1] as SharedPrefType;
    const attrs = shape[2] || '';
    const body = shape[3];
    const nameAttr = readAttr(attrs, 'name');
    if (nameAttr === undefined) continue;
    const key = nameAttr;

    if (type === 'set') {
      const values: string[] = [];
      const inner = /<string>([\s\S]*?)<\/string>/g;
      let innerMatch: RegExpExecArray | null;
      while ((innerMatch = inner.exec(body || '')) !== null) {
        values.push(unescapeXml(innerMatch[1]));
      }
      items.push({ key, value: values.join(', '), type, values });
      continue;
    }

    if (type === 'string') {
      items.push({ key, value: unescapeXml(body ?? ''), type });
      continue;
    }

    items.push({ key, value: readAttr(attrs, 'value') ?? '', type });
  }

  return items;
}

/** Build a complete prefs document from scratch (only for a file that does not exist yet). */
export function buildSharedPrefsXml(items: SharedPrefItem[]): string {
  const lines = ["<?xml version='1.0' encoding='utf-8' standalone='yes' ?>", '<map>'];
  for (const item of items) {
    const type = item.type || 'string';
    if (type === 'string') {
      lines.push(`    <string name="${escapeXmlAttr(item.key)}">${escapeXmlText(item.value)}</string>`);
      continue;
    }
    if (type === 'set') {
      const values = item.values && item.values.length ? item.values : item.value.split(/\r?\n|,/).filter(v => v.trim());
      if (values.length === 0) {
        lines.push(`    <set name="${escapeXmlAttr(item.key)}" />`);
        continue;
      }
      lines.push(`    <set name="${escapeXmlAttr(item.key)}">`);
      for (const value of values) {
        lines.push(`        <string>${escapeXmlText(value.trim())}</string>`);
      }
      lines.push('    </set>');
      continue;
    }
    lines.push(`    <${type} name="${escapeXmlAttr(item.key)}" value="${escapeXmlAttr(item.value)}" />`);
  }
  lines.push('</map>');
  return lines.join('\n');
}

function assertEditable(xml: string): void {
  if (!xml || !xml.trim()) {
    throw new SharedPrefsParseError('The SharedPreferences file is empty, so nothing was written.');
  }
  if (!/<map[\s/>]/.test(xml)) {
    throw new SharedPrefsParseError('The SharedPreferences file has no <map> root, so nothing was written.');
  }
  const selfClosingMap = /<map[^>]*\/>/.test(xml);
  if (!selfClosingMap && !xml.includes('</map>')) {
    throw new SharedPrefsParseError('The SharedPreferences file has no closing </map>, so nothing was written.');
  }
}

function elementPattern(key: string): RegExp {
  // The name attribute may not be the first one, so the element is matched by
  // type and then confirmed by reading its attributes.
  return new RegExp(
    `^(?<indent>[ \\t]*)<(?<type>${TYPE_ALTERNATION})(?<attrs>(?:\\s+[A-Za-z_:][\\w:.-]*="[^"]*")+)\\s*` +
      `(?:\\/>|>[\\s\\S]*?<\\/\\k<type>>)`,
    'gm'
  );
}

function findElement(xml: string, key: string): RegExpExecArray | null {
  const pattern = elementPattern(key);
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    const attrs = match.groups?.attrs || '';
    if (readAttr(attrs, 'name') === key) return match;
    pattern.lastIndex = match.index + 1;
  }
  return null;
}

function validateNumeric(value: string, type: 'int' | 'long' | 'float'): string {
  const trimmed = value.trim();
  const valid = type === 'float' ? /^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(trimmed) : /^-?\d+$/.test(trimmed);
  if (!valid) {
    throw new SharedPrefsParseError(`"${value}" is not a valid ${type} value, so nothing was written.`);
  }
  return trimmed;
}

function buildElement(edit: SharedPrefEdit, indent: string): string {
  const type = edit.type ?? 'string';
  const name = escapeXmlAttr(edit.key);
  const rawValue = edit.value ?? '';

  switch (type) {
    case 'string':
      return `<string name="${name}">${escapeXmlText(rawValue)}</string>`;
    case 'set': {
      const values = rawValue
        .split(/\r?\n|,/)
        .map(value => value.trim())
        .filter(Boolean);
      if (values.length === 0) return `<set name="${name}" />`;
      const inner = values.map(value => `${indent}    <string>${escapeXmlText(value)}</string>`).join('\n');
      return `<set name="${name}">\n${inner}\n${indent}</set>`;
    }
    case 'boolean': {
      const lower = rawValue.trim().toLowerCase();
      if (lower !== 'true' && lower !== 'false') {
        throw new SharedPrefsParseError(`"${rawValue}" is not a boolean value (true or false), so nothing was written.`);
      }
      return `<boolean name="${name}" value="${lower}" />`;
    }
    default:
      return `<${type} name="${name}" value="${escapeXmlAttr(validateNumeric(rawValue, type))}" />`;
  }
}

/**
 * Apply exactly one change and return the document with every other byte kept.
 *
 * Throws {@link SharedPrefsParseError} when the file is not understood, so a
 * caller can never overwrite a file it could not read.
 */
export function applyPrefEdit(xml: string, edit: SharedPrefEdit): string {
  assertEditable(xml);
  const match = findElement(xml, edit.key);
  const indent = match?.groups?.indent ?? '    ';

  if (edit.delete) {
    if (!match) return xml;
    const start = match.index;
    let end = match.index + match[0].length;
    if (xml[end] === '\r') end++;
    if (xml[end] === '\n') end++;
    return xml.slice(0, start) + xml.slice(end);
  }

  const element = buildElement(edit, indent);

  if (match) {
    return xml.slice(0, match.index) + indent + element + xml.slice(match.index + match[0].length);
  }

  const selfClosingMap = /<map[^>]*\/>/.exec(xml);
  if (selfClosingMap) {
    const replacement = `<map>\n${indent}${element}\n</map>`;
    return xml.slice(0, selfClosingMap.index) + replacement + xml.slice(selfClosingMap.index + selfClosingMap[0].length);
  }

  const closeIndex = xml.lastIndexOf('</map>');
  const head = xml.slice(0, closeIndex);
  const prefix = head.endsWith('\n') ? head : `${head}\n`;
  return `${prefix}${indent}${element}\n${xml.slice(closeIndex)}`;
}
