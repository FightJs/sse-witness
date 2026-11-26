import './style.css';
import { maxBytes } from './core.ts';
import type { analyze } from './core.ts';
import { examples } from './examples.ts';
import { artifact, descriptions } from './artifacts.ts';

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>('analyze');
const selector = get<HTMLSelectElement>('examples');
const textarea = get<HTMLTextAreaElement>('recording');
const complete = get<HTMLInputElement>('complete');
const file = get<HTMLInputElement>('file');
const finding = get('finding');
const trace = get('trace');
const timeline = get('timeline');
const exportsPanel = get('export');
const pagination = get('pagination');
const previous = get<HTMLButtonElement>('previous');
const next = get<HTMLButtonElement>('next');
const pageSize = 200;
let page = 0;
let revision = 0;
let worker: Worker | undefined;
let result: ReturnType<typeof analyze> | undefined;

selector.add(new Option('自定义录制', ''));
for (const [index, item] of examples.entries()) selector.add(new Option(item.title, String(index)));

function notice(title: string, description = '', tone = '') {
  const strong = document.createElement('strong');
  strong.textContent = title;
  finding.className = 'notice ' + tone;
  finding.replaceChildren(strong);
  if (description) {
    const text = document.createElement('p');
    text.textContent = description;
    finding.append(text);
  }
}

function reset(title: string, description = '', tone = '') {
  revision++;
  worker?.terminate();
  worker = undefined;
  result = undefined;
  trace.hidden = true;
  exportsPanel.hidden = true;
  notice(title, description, tone);
}

function renderPage() {
  if (!result) return;
  const { timeline: frames, finding: state } = result;
  const start = page * pageSize;
  const rows = frames.slice(start, start + pageSize).map((frame, index) => {
    const row = document.createElement('li');
    const line = document.createElement('span');
    const event = document.createElement('code');
    line.textContent = 'L' + frame.line;
    event.textContent = frame.type;
    row.append(line, event);
    if (state.status !== 'pass' && state.at === start + index) {
      row.dataset.status = state.status;
      const marker = document.createElement('strong');
      marker.textContent = state.status === 'violation' ? '首个违例' : '无法判定';
      row.append(marker);
    }
    return row;
  });
  timeline.replaceChildren(...rows);
  trace.hidden = !frames.length;
  get('count').textContent = frames.length + ' 个事件';
  pagination.hidden = frames.length <= pageSize;
  previous.disabled = page === 0;
  next.disabled = start + pageSize >= frames.length;
  get('page').textContent = `${start + 1}–${Math.min(start + pageSize, frames.length)}`;
}

function run() {
  if (!textarea.value.trim()) {
    reset('请先导入或粘贴录制。');
    return;
  }
  if (textarea.value.length > maxBytes) {
    reset('录制超过 10 MB。', '', 'unknown');
    return;
  }
  reset('正在分析录制…');
  const current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker = current;
  current.onmessage = ({ data }: MessageEvent<{ result?: typeof result; error?: string }>) => {
    if (worker !== current) return;
    current.terminate();
    worker = undefined;
    result = data.result;
    if (!result) {
      notice('分析未完成', data.error || '', 'unknown');
      return;
    }
    const state = result.finding;
    page = 0;
    if (state.status === 'violation') {
      const frame = result.timeline[state.at];
      const location = frame ? '第 ' + frame.line + ' 行' : '录制末尾';
      notice(state.rule + ' · ' + location, descriptions[state.relation], 'violation');
    } else if (state.status === 'unknown') {
      notice('无法判定', state.reason, 'unknown');
    } else {
      notice('未发现已覆盖的违例', '录制包含闭合的消息生命周期。', 'pass');
    }
    exportsPanel.hidden = !result.witness;
    renderPage();
  };
  current.onerror = () => {
    if (worker === current) reset('分析未完成', '浏览器无法启动分析 Worker。', 'unknown');
  };
  current.postMessage({ input: textarea.value, complete: complete.checked });
}

function loadExample() {
  const selected = selector.value;
  if (!selected) return;
  const item = examples[Number(selected)];
  textarea.value = item.input;
  complete.checked = item.complete;
  run();
}

selector.addEventListener('change', loadExample);
form.addEventListener('submit', event => { event.preventDefault(); run(); });
textarea.addEventListener('input', () => {
  selector.value = '';
  complete.checked = false;
  reset('录制已修改', '分析后查看事件与见证。');
});
complete.addEventListener('change', run);
get('open-file').addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const selected = file.files?.[0];
  file.value = '';
  if (!selected) return;
  reset('正在读取文件…');
  const reading = revision;
  try {
    if (selected.size > maxBytes) throw new Error('录制超过 10 MB。');
    const input = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer());
    if (revision !== reading) return;
    textarea.value = input;
    selector.value = '';
    complete.checked = false;
    run();
  } catch (error) {
    if (revision !== reading) return;
    notice('无法读取录制', error instanceof Error ? error.message : '请选择 UTF-8 文本文件。', 'unknown');
  }
});
previous.addEventListener('click', () => { page--; renderPage(); });
next.addEventListener('click', () => { page++; renderPage(); });
for (const button of exportsPanel.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    if (!result?.witness) return;
    const format = button.dataset.format as 'json' | 'html' | 'ts';
    const { content, type } = artifact(result.witness, format);
    const anchor = document.createElement('a');
    const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
    anchor.href = url;
    anchor.download = format === 'ts' ? 'sse-witness.test.ts' : 'sse-witness.' + format;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

selector.value = '0';
loadExample();
