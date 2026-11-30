/**
 * Analysis Web Worker.
 *
 * Heavy DSP runs off the main thread so the UI never freezes
 * (docs/TECHNICAL_ARCHITECTURE.md — dependency rule 4).
 *
 * Vite bundles this via `new Worker(new URL('./analysis.worker.ts', import.meta.url))`.
 */

import { analyzeAudio } from '../audio-engine/analysis/analyze';

export interface AnalysisRequest {
  pcm: Float32Array;
  sampleRate: number;
}

export type AnalysisResponse =
  | { type: 'progress'; pct: number }
  | { type: 'result'; result: ReturnType<typeof analyzeAudio> }
  | { type: 'error'; message: string };

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage: (msg: AnalysisResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (e) => {
  try {
    const { pcm, sampleRate } = e.data;
    const result = analyzeAudio(pcm, sampleRate, (pct) => {
      ctx.postMessage({ type: 'progress', pct });
    });
    ctx.postMessage({ type: 'result', result });
  } catch (err) {
    ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : 'Analysis failed' });
  }
};
