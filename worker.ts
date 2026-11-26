import { analyze } from './core.ts';

self.onmessage = ({ data }: MessageEvent<{ input: string; complete: boolean }>) => {
  try {
    self.postMessage({ result: analyze(data.input, data.complete) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '分析失败。' });
  }
};
