import type { Witness } from './core.ts';
import coreSource from './core.ts?raw';

export const descriptions: Record<Witness['relation'], string> = {
  'different-id': '前一条消息尚未结束，另一条不同 ID 的消息已经开启。',
  'duplicate-start': '同一索引的内容块尚未关闭，又收到一次开启事件。',
  'wrong-index': '仍有内容块开启，但停止事件引用了未开启的索引。',
  'orphan-stop': '当前没有开启的内容块可与停止事件配对。',
  'end-of-stream': '录制结束时，已开启的消息仍然缺少 message_stop。',
};

export function artifact(witness: Witness, format: 'json' | 'html' | 'ts') {
  const json = JSON.stringify(witness, null, 2);
  if (format === 'json') return { content: json + '\n', type: 'application/json' };
  if (format === 'ts') return { type: 'text/plain', content: `// Node.js 22.18+ · node sse-witness.test.ts
import assert from 'node:assert/strict';

${coreSource}
const fixture: Witness = ${json};
const result = analyze(toSse(fixture.events), true);
assert.equal(fixture.version, version);
assert.equal(result.finding.status, 'violation');
assert.deepEqual(result.witness, fixture);
console.log('Verified: ' + fixture.rule + ' / ' + fixture.relation);
` };
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return { type: 'text/html', content: `<!doctype html>
<html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width">
<title>SSE 合成见证</title>
<style>body{max-width:52rem;margin:3rem auto;padding:0 1rem;color:#232121;font:1rem/1.65 system-ui}pre{padding:1rem;background:#f2f2f2;overflow:auto}</style>
<h1>SSE 合成见证</h1>
<p><code>${escape(witness.rule)} / ${escape(witness.relation)}</code></p>
<p>${escape(descriptions[witness.relation])}</p>
<p>生成器使用同一规则集复验了下列合成事件。此结果只证明该规则可以重现。</p>
<pre>${escape(json)}</pre>
</html>` };
}
