import test from 'node:test';
import assert from 'node:assert/strict';
import { stripCompositionGaps } from './compositionTextCleanup.js';
import { formatCodeBlock, formatMarkup } from './codeBlockFormat.js';

test('stripCompositionGaps removes NBSP between CJK characters', () => {
  assert.equal(stripCompositionGaps('两\u00A0个'), '两个');
  assert.equal(stripCompositionGaps('他\u00A0天\u00A0天'), '他天天');
  assert.equal(stripCompositionGaps('两\u200B个'), '两个');
  assert.equal(stripCompositionGaps('hello world'), 'hello world');
  assert.equal(stripCompositionGaps('前\u00A0A'), '前\u00A0A');
});

test('formatCodeBlock formats JSON and rejects bad JSON without changing caller duty', () => {
  const ok = formatCodeBlock('json', '{"a":1,"b":[2,3]}');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.code.includes('\n'), true);
  const bad = formatCodeBlock('json', '{not json');
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.reason, 'parse_error');
});

test('formatCodeBlock formats HTML markup', () => {
  const result = formatMarkup('<div><span>hi</span></div>');
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.code.includes('</div>'), true);
    assert.equal(result.code.split('\n').length > 1, true);
  }
});

test('formatCodeBlock reports unsupported languages', () => {
  const result = formatCodeBlock('mermaid', 'graph TD; A-->B');
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, 'unsupported');
});
