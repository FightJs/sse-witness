export const version = 'anthropic-messages/2023-06-01/witness-v1';
export const maxBytes = 10_000_000;
const maxEvents = 20_000;

const eventTypes = [
  'message_start', 'content_block_start', 'content_block_delta', 'content_block_stop',
  'message_delta', 'message_stop', 'ping', 'error',
] as const;
type EventType = typeof eventTypes[number];
type Event = Record<string, unknown>;
type Frame = { line: number; event: Event };
type Relation = 'different-id' | 'duplicate-start' | 'wrong-index' | 'orphan-stop' | 'end-of-stream';
type Rule = 'MESSAGE_REENTRY' | 'BLOCK_PAIR' | 'MESSAGE_UNFINISHED';
type Finding =
  | { status: 'pass' }
  | { status: 'unknown'; reason: string; at: number }
  | { status: 'violation'; rule: Rule; relation: Relation; at: number };

function record(value: unknown): Event {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Event : {};
}

function eventType(value: unknown): EventType | 'unsupported' {
  return eventTypes.find(type => type === value) ?? 'unsupported';
}

function parse(input: string) {
  const frames: Frame[] = [];
  let name = '';
  let start = 0;
  let line = 0;
  let data: string[] = [];

  function add(event: Event) {
    if (frames.length === maxEvents) throw new Error('录制超过 20,000 个数据事件。');
    frames.push({ line: start, event });
  }

  for (const match of input.replace(/^\uFEFF/, '').matchAll(/([^\r\n]*)(\r\n|\r|\n|$)/g)) {
    if (!match[0]) break;
    line++;
    const field = match[1];
    if (!field) {
      if (data.length) {
        let event: Event = {};
        try {
          const value = record(JSON.parse(data.join('\n')));
          if (!name || name === value.type) event = value;
        } catch {
          // Invalid JSON is an unknown frame and stays in the timeline.
        }
        add(event);
      }
      data = [];
      name = '';
      start = 0;
      continue;
    }
    if (!start) start = line;
    if (field.startsWith(':')) continue;
    const colon = field.indexOf(':');
    const key = colon < 0 ? field : field.slice(0, colon);
    const value = colon < 0 ? '' : field.slice(colon + 1).replace(/^ /, '');
    if (key === 'event') name = value;
    if (key === 'data') data.push(value);
  }
  if (start) add({ truncated: true });
  return frames;
}

export function validate(events: readonly Event[], complete: boolean): Finding {
  let active: string | undefined;
  let finished = false;
  let finalMetadata = false;
  const open = new Map<number, 'text' | 'tool_use'>();
  const used = new Set<number>();
  for (const [at, event] of events.entries()) {
    const unknown = (reason: string): Finding => ({ status: 'unknown', reason, at });
    const type = eventType(event.type);
    if (type === 'unsupported') {
      return unknown(event.truncated ? '最后一帧缺少 SSE 空行分隔符。' : '帧格式无效或事件不在支持范围内。');
    }
    if (type === 'ping') continue;
    if (type === 'error') return unknown('录制包含服务端 error 事件。');
    if (type === 'message_start') {
      const id = record(event.message).id;
      if (typeof id !== 'string' || !id) return unknown('message_start 缺少有效消息 ID。');
      if (active !== undefined && active !== id) {
        return { status: 'violation', rule: 'MESSAGE_REENTRY', relation: 'different-id', at };
      }
      if (active === undefined) {
        used.clear();
        finalMetadata = false;
      }
      active = id;
      continue;
    }
    if (active === undefined) return unknown('事件前没有可配对的 message_start。');
    if (type === 'message_stop') {
      if (open.size) return unknown('message_stop 到达时仍有内容块开启。');
      active = undefined;
      finished = true;
      continue;
    }
    if (type === 'message_delta') {
      if (open.size) return unknown('message_delta 到达时仍有内容块开启。');
      finalMetadata = true;
      continue;
    }
    if (finalMetadata) return unknown('message_delta 之后出现内容块事件。');

    const index = event.index;
    if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) {
      return unknown('内容块索引必须为非负安全整数。');
    }
    if (type === 'content_block_start') {
      const blockType = record(event.content_block).type;
      if (blockType !== 'text' && blockType !== 'tool_use') return unknown('该内容块类型暂未覆盖。');
      if (open.has(index)) return { status: 'violation', rule: 'BLOCK_PAIR', relation: 'duplicate-start', at };
      if (used.has(index)) return unknown('已经关闭的内容块索引被再次使用。');
      used.add(index);
      open.set(index, blockType);
    } else if (type === 'content_block_stop') {
      if (!open.delete(index)) {
        return { status: 'violation', rule: 'BLOCK_PAIR', relation: open.size ? 'wrong-index' : 'orphan-stop', at };
      }
    } else {
      const blockType = open.get(index);
      const deltaType = record(event.delta).type;
      if (!blockType || deltaType !== (blockType === 'text' ? 'text_delta' : 'input_json_delta')) {
        return unknown('该增量缺少匹配的开启块，或增量类型暂未覆盖。');
      }
    }
  }
  if (active !== undefined && complete) {
    return { status: 'violation', rule: 'MESSAGE_UNFINISHED', relation: 'end-of-stream', at: events.length };
  }
  if (active !== undefined || !finished) {
    return { status: 'unknown', reason: active === undefined ? '没有完整的消息生命周期。' : '录制边界未确认，无法判断终止事件是否缺失。', at: events.length };
  }
  return { status: 'pass' };
}

export const start = (id = 'msg_0') => ({
  type: 'message_start',
  message: { id, type: 'message', role: 'assistant', model: 'example-model', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } },
});
export const blockStart = (index = 0) => ({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
export const blockStop = (index = 0) => ({ type: 'content_block_stop', index });

export type Witness = { version: string; rule: Rule; relation: Relation; events: Event[] };
function synthesize(finding: Finding): Witness | undefined {
  if (finding.status !== 'violation') return;
  const events: Event[] = [start()];
  switch (finding.relation) {
    case 'different-id': events.push(start('msg_1')); break;
    case 'duplicate-start': events.push(blockStart(), blockStart()); break;
    case 'wrong-index': events.push(blockStart(), blockStop(1)); break;
    case 'orphan-stop': events.push(blockStop()); break;
  }
  const confirmed = validate(events, true);
  if (confirmed.status === 'violation' && confirmed.rule === finding.rule && confirmed.relation === finding.relation) {
    return { version, rule: confirmed.rule, relation: confirmed.relation, events };
  }
}

export function toSse(events: readonly Event[]) {
  return events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join('');
}

export function analyze(input: string, complete: boolean) {
  if (input.length > maxBytes || new TextEncoder().encode(input).byteLength > maxBytes) {
    throw new Error('录制超过 10 MB。');
  }
  const frames = parse(input);
  const finding = validate(frames.map(frame => frame.event), complete);
  return {
    finding,
    timeline: frames.map(({ line, event }) => ({ line, type: eventType(event.type) })),
    witness: synthesize(finding),
  };
}
