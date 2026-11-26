import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyze, toSse, validate } from './core.ts';
import { examples } from './examples.ts';

for (const example of examples) {
  test(example.title, () => {
    const result = analyze(example.input, example.complete);
    assert.equal(result.finding.status, example.status);
    assert.equal(result.witness?.relation, example.relation);
    if (result.witness) {
      const finding = validate(result.witness.events, true);
      assert.equal(finding.rule, result.witness.rule);
      assert.equal(finding.relation, result.witness.relation);
      assert.equal(analyze(toSse(result.witness.events), true).finding.rule, finding.rule);
    }
  });
}

test('SSE comments, BOM, CRLF, multiline data, and line positions', () => {
  const input = '\uFEFF: hello\r\n\r\nevent: message_start\r\ndata: {"type":"message_start",\r\ndata: "message":{"id":"ABC"}}\r\n\r\ndata: {"type":"message_stop"}\r\n\r\n';
  const result = analyze(input, true);
  assert.equal(result.finding.status, 'pass');
  assert.deepEqual(result.timeline.map(frame => frame.line), [3, 7]);
});

test('never exports any part of the original JSON', () => {
  const events = ['private-secret-1','private-secret-2'].map(id => ({
    type: 'message_start', message: { id, model: 'private-model', content: ['private-secret'] }
  }));
  const serialized = JSON.stringify(analyze(toSse(events), true).witness);
  assert.ok(serialized.includes('MESSAGE_REENTRY'));
  assert.doesNotMatch(serialized, /private/);
});

test('stops at the first known finding and keeps the timeline', () => {
  const input = examples.find(example => example.relation === 'different-id').input + 'event: future\ndata: {}\n\n';
  const result = analyze(input, true);
  assert.equal(result.timeline.at(-1).type, 'unsupported');
  assert.equal(result.witness?.relation, 'different-id');
});

test('enforces input limits', () => {
  assert.throws(() => analyze('a'.repeat(10_000_001), true), /10 MB/);
  assert.throws(() => analyze('data: {}\n\n'.repeat(20_001), true), /20,000/);
});

test('content blocks after the final message metadata are outside the supported sequence', () => {
  const events = [
    { type: 'message_start', message: { id: 'one' } },
    { type: 'message_delta' },
    { type: 'content_block_stop', index: 0 },
  ];
  const result = analyze(toSse(events), true);
  assert.equal(result.finding.status, 'unknown');
  assert.equal(result.witness, undefined);
});

test('an unfinished trailing frame blocks EOF inference even when it only contains metadata', () => {
  const first = toSse([{ type: 'message_start', message: { id: 'one' } }]);
  for (const tail of [': comment', 'event:\n', 'id: 123\n', 'data: {"type":"message_stop"}\n']) {
    const result = analyze(first + tail, true);
    assert.equal(result.finding.status, 'unknown');
    assert.equal(result.witness, undefined);
  }
});
