import { blockStart, blockStop, start, toSse } from './core.ts';
import type { Witness } from './core.ts';

const stop = { type: 'message_stop' };
const ping = { type: 'ping' };
function sample(
  title: string,
  events: Record<string, unknown>[],
  status: 'pass' | 'unknown' | 'violation',
  relation?: Witness['relation'],
  complete = true,
) {
  return { title, input: toSse(events), status, relation, complete };
}

export const examples = [
  sample('消息重入 · 不同 ID', [start('msg_demo_a'), start('msg_demo_b')], 'violation', 'different-id'),
  sample('文本块 · 正常闭合', [start(), blockStart(), {
    type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '你好' },
  }, blockStop(), stop], 'pass'),
  sample('内容块 · 停止索引不匹配', [start(), blockStart(4), blockStop(9)], 'violation', 'wrong-index'),
  sample('内容块 · 重复开启', [start(), blockStart(2), blockStart(2)], 'violation', 'duplicate-start'),
  sample('内容块 · 停止前未开启', [start(), blockStop(5)], 'violation', 'orphan-stop'),
  sample('消息 · 缺少终止事件', [start(), ping], 'violation', 'end-of-stream'),
  sample('消息 · 录制完整性未知', [start()], 'unknown', undefined, false),
  sample('消息 · 相同 ID 重复开启', [start(), blockStart(), start(), blockStop(), stop], 'pass'),
  sample('工具调用 · 正常闭合', [start(), {
    type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_0', name: 'example', input: {} },
  }, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } }, blockStop(), stop], 'pass'),
  sample('服务端 · error 事件', [start(), { type: 'error' }], 'unknown'),
  sample('扩展内容 · thinking 块', [start(), {
    type: 'content_block_start', index: 0, content_block: { type: 'thinking' },
  }], 'unknown'),
  sample('扩展事件 · 未知类型', [start(), { type: 'future_event' }], 'unknown'),
];
