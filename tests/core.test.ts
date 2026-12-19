import { describe as suite, it } from 'node:test';
import assert from 'node:assert/strict';
import { decodePointerSeg, getAt, locateError, parseAndAnalyze, pathToString, pointerOf } from '../src/lib/analyze';
import { isPathQuery, pathSearch, runSearch, textSearch } from '../src/lib/search';
import { describe as describeValues, runQuery } from '../src/lib/agent';
import { keyOrder, maskKey, MAX_KEYS, mergeKeys, parseKeyText } from '../src/lib/keys';
import { isAbortError, pickModel } from '../src/lib/ai';

suite('analyze', () => {
  it('parses objects, arrays, stats, and field presence accurately', () => {
    const json = JSON.stringify({
      store: 'Bookshop',
      orders: [
        { id: 1, total: 25.5, email: 'a@example.com' },
        { id: 2, total: 14.5 },
      ],
    });
    const res = parseAndAnalyze(json);
    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.analysis.stats.objects, 3);
    assert.equal(res.analysis.stats.arrays, 1);
    assert.equal(res.analysis.stats.strings, 2);
    assert.equal(res.analysis.stats.numbers, 4);

    const emailField = res.analysis.fields.find((f) => f.pattern === '$.orders[*].email');
    assert.ok(emailField);
    assert.equal(emailField.count, 1);
    assert.equal(emailField.presence, 0.5);
  });

  it('wraps bare primitives as a root card', () => {
    const res = parseAndAnalyze('42');
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.analysis.nodes[''].rows[0]?.key, 'value');
    assert.equal(res.analysis.nodes[''].rows[0]?.preview, '42');
  });

  it('handles RFC 6901 JSON Pointer escaping and path formatting', () => {
    assert.equal(pointerOf(['a/b', 'c~d', 0]), '/a~1b/c~0d/0');
    assert.equal(decodePointerSeg('a~1b~0c'), 'a/b~c');
    assert.equal(pathToString(['users', 0, 'first name']), "$.users[0]['first name']");
    assert.equal(getAt({ a: [{ b: 7 }] }, ['a', 0, 'b']), 7);
  });

  it('returns line/column info on syntax errors', () => {
    const bad = '{\n  "a": 1,\n  "b": }\n';
    const res = parseAndAnalyze(bad);
    assert.equal(res.ok, false);
    if (res.ok) return;
    assert.ok(res.error.message.length > 0);
    const located = locateError(bad, new SyntaxError('Unexpected token } in JSON at position 18'));
    assert.equal(located.line, 3);
    assert.equal(located.column, 7);
  });
});

suite('search', () => {
  const sample = {
    users: [
      { name: 'Alice', role: 'admin', score: 95 },
      { name: 'Bob', role: 'viewer', score: 40 },
    ],
  };
  const parsed = parseAndAnalyze(JSON.stringify(sample));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error('expected valid sample');

  it('routes JSONPath vs text queries correctly', () => {
    assert.equal(isPathQuery('$.users[*]'), true);
    assert.equal(isPathQuery('$[0]'), true);
    assert.equal(isPathQuery('alice'), false);
  });

  it('finds text and fuzzy matches with scope and type filtering', () => {
    const exact = textSearch(parsed.analysis, { query: 'alice', scope: 'values', type: 'string', fuzzy: false });
    assert.equal(exact.total, 1);
    assert.equal(exact.hits[0].path, '$.users[0].name');

    const wrongType = textSearch(parsed.analysis, { query: 'alice', scope: 'both', type: 'number', fuzzy: false });
    assert.equal(wrongType.total, 0);

    const fuzzy = textSearch(parsed.analysis, { query: 'alce', scope: 'values', type: 'any', fuzzy: true });
    assert.ok(fuzzy.total >= 1);
  });

  it('runs JSONPath queries and maps matches to cards and rows', () => {
    const res = pathSearch(parsed.data, parsed.analysis, '$.users[?(@.score > 50)].name');
    assert.equal(res.error, null);
    assert.equal(res.total, 1);
    assert.equal(res.hits[0].nodeId, '/users/0');
    assert.equal(res.hits[0].rowKey, 'name');

    const viaRun = runSearch(parsed.data, parsed.analysis, { query: '$.users[0]', scope: 'both', type: 'any', fuzzy: false });
    assert.equal(viaRun.hits[0].nodeId, '/users/0');
    assert.equal(viaRun.hits[0].rowKey, null);
  });
});

suite('agent', () => {
  it('computes exact aggregates on large numeric arrays without stack overflow', () => {
    const big = Array.from({ length: 150_000 }, (_, i) => i + 1);
    const text = describeValues(big);
    assert.match(text, /count: 150000/);
    assert.match(text, /min 1, max 150000/);
    assert.match(text, /sum 11250075000/);
  });

  it('totals numeric fields on objects while skipping id fields', () => {
    const text = describeValues([
      { id: 100, order_id: 200, total: 10 },
      { id: 101, order_id: 201, total: 20 },
    ]);
    assert.match(text, /field "total" \(2 items\): sum 30, average 15, min 10, max 20/);
    assert.doesNotMatch(text, /field "id"/);
    assert.doesNotMatch(text, /field "order_id"/);
  });

  it('runs local JSONPath queries safely', () => {
    const res = runQuery({ items: [{ price: 12 }, { price: 30 }] }, '$.items[?(@.price > 15)].price');
    assert.equal(res.error, undefined);
    assert.deepEqual(res.values, [30]);
  });
});

suite('keys & ai helpers', () => {
  it('parses key text with labels, comments, and both Google key formats', () => {
    const input = [
      '# comment',
      'Work = AIzaSyA1234567890123456789012345',
      'export GEMINI_API_KEY="AQ.Ab8RN612345678901234567890" # backup',
      'not-a-key',
    ].join('\n');
    const parsed = parseKeyText(input);
    assert.equal(parsed.keys.length, 2);
    assert.equal(parsed.skipped, 1);
    assert.equal(parsed.keys[0].label, 'Work');
    assert.equal(parsed.keys[1].label, 'backup');
    assert.equal(maskKey(parsed.keys[0].key), 'AIza••••2345');
  });

  it('merges keys without duplicates and enforces MAX_KEYS', () => {
    const incoming = Array.from({ length: MAX_KEYS + 3 }, (_, i) => ({
      label: `K${i}`,
      key: `AIzaSyTestKeyNumber000000000000${i}`,
    }));
    const first = mergeKeys([], incoming);
    assert.equal(first.added, MAX_KEYS);
    assert.equal(first.overLimit, 3);
    const second = mergeKeys(first.keys, [incoming[0]]);
    assert.equal(second.duplicates, 1);
    assert.equal(second.added, 0);
  });

  it('rotates keys in spread mode and stays fixed in fallback mode', () => {
    const keys = [
      { id: '1', label: 'A', key: 'k1' },
      { id: '2', label: 'B', key: 'k2' },
    ];
    assert.deepEqual(keyOrder(keys, 'fallback').map((k) => k.id), ['1', '2']);
    const first = keyOrder(keys, 'spread')[0].id;
    const second = keyOrder(keys, 'spread')[0].id;
    assert.notEqual(first, second);
  });

  it('picks newest stable Flash model and recognizes abort errors', () => {
    const chosen = pickModel(['gemini-2.5-pro', 'gemini-3.0-flash-preview', 'gemini-3.0-flash', 'gemini-2.5-flash-lite']);
    assert.equal(chosen, 'gemini-3.0-flash');
    assert.equal(isAbortError(new DOMException('Aborted', 'AbortError')), true);
    assert.equal(isAbortError(new Error('network failure')), false);
  });
});
