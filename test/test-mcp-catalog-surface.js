/**
 * Pins src/mcp/catalog.ts before it is split into per-category files.
 *
 * The catalog is a 1000-line declarative data table with 21 entries. A split moves those entries
 * into several files and rebuilds the array, so the things that can break silently are: the array
 * order (it drives prerequisite grouping and the wizard's listing order), any single field of any
 * entry, the category order derived from it, and the exported lookups. This compares all of that
 * against a snapshot recorded from the code as it behaves today.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const catalog = require(path.join(repoRoot, 'out', 'mcp', 'catalog.js'));
const fixture = JSON.parse(
  fs.readFileSync(path.join(repoRoot, '.refactor-catalog-before.json'), 'utf8')
);

console.log('🧪 Testing the MCP catalog table and its lookups...');

/**
 * Record function-valued fields as "function:<name>" markers.
 *
 * Several entries carry a `validate` callback on a parameter. JSON drops functions, so a raw
 * snapshot would silently stop covering them - and a split that loses or renames one would pass.
 * The snapshot in .refactor-catalog-before.json was recorded with this same normalization.
 */
function normalizeFunctions(value) {
  if (typeof value === 'function') {
    return `function:${value.name || 'anonymous'}`;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeFunctions);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = normalizeFunctions(value[key]);
    }
    return out;
  }
  return value;
}

/** Return the first place two JSON values differ, as a readable path, or null when equal. */
function firstDifference(actual, expected, at = '') {
  if (actual === expected) {
    return null;
  }
  if (typeof actual !== typeof expected || actual === null || expected === null) {
    return `${at || '<root>'}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`;
  }
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) {
      return `${at || '<root>'}: array vs non-array`;
    }
    if (actual.length !== expected.length) {
      return `${at || '<root>'}: length ${actual.length} !== ${expected.length}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const diff = firstDifference(actual[i], expected[i], `${at}[${i}]`);
      if (diff) {
        return diff;
      }
    }
    return null;
  }
  if (typeof expected === 'object') {
    const actualKeys = Object.keys(actual).sort();
    const expectedKeys = Object.keys(expected).sort();
    if (actualKeys.join('\u0000') !== expectedKeys.join('\u0000')) {
      return `${at || '<root>'}: keys [${actualKeys.join(', ')}] !== [${expectedKeys.join(', ')}]`;
    }
    for (const key of expectedKeys) {
      const diff = firstDifference(actual[key], expected[key], at ? `${at}.${key}` : key);
      if (diff) {
        return diff;
      }
    }
    return null;
  }
  return `${at || '<root>'}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`;
}

function assertSame(actual, expected, label) {
  const diff = firstDifference(actual, expected);
  assert.strictEqual(diff, null, `${label} changed - first difference at ${diff}`);
}

// 1. The exported surface
assert.deepStrictEqual(
  Object.keys(catalog).sort(),
  fixture.exports,
  'the exported symbol set of catalog.ts changed'
);
console.log(`  ✓ ${fixture.exports.length} exports, same names as before`);

// 2. Every entry, every field, in the same order
assert.strictEqual(
  catalog.MCP_CATALOG.length,
  fixture.entries.length,
  `the catalog has ${catalog.MCP_CATALOG.length} entries, snapshot recorded ${fixture.entries.length}`
);
assertSame(normalizeFunctions(catalog.MCP_CATALOG), fixture.entries, 'the catalog table');
console.log(`  ✓ ${fixture.entries.length} entries deep-equal to the snapshot, order included`);

// 3. No duplicate ids - a rebuild from several files could quietly introduce one
const ids = catalog.MCP_CATALOG.map((entry) => entry.id);
assert.strictEqual(new Set(ids).size, ids.length, 'the catalog now has duplicate ids');
console.log(`  ✓ ${ids.length} unique ids`);

// 4. Category order is derived from the array order, so it moves if the array does
assertSame(catalog.getCatalogCategories(), fixture.categories, 'the derived category order');
console.log(`  ✓ ${fixture.categories.length} categories in the recorded order: ${fixture.categories.join(' | ')}`);

// 5. Lookups still resolve, by id, for every entry
for (const entry of fixture.entries) {
  assert.strictEqual(
    catalog.findServerById(entry.id),
    catalog.MCP_CATALOG.find((s) => s.id === entry.id),
    `findServerById('${entry.id}') no longer returns that entry`
  );
}
assert.strictEqual(catalog.findServerById('not-a-real-server'), undefined, 'findServerById invented an entry');
console.log('  ✓ findServerById resolves all 21 ids and returns undefined for an unknown one');

// 6. The runtime grouping helper, over a fixed mixed selection
assertSame(
  catalog.getRequiredRuntimes(
    catalog.MCP_CATALOG.filter((s) =>
      ['flutter-dart-mcp', 'figma-mcp', 'brave-search-mcp'].includes(s.id)
    )
  ),
  fixture.requiredRuntimesForCore,
  'getRequiredRuntimes over the recorded selection'
);
console.log(`  ✓ getRequiredRuntimes unchanged: ${fixture.requiredRuntimesForCore.join(', ')}`);

console.log('🎉 All catalog surface checks passed!');
