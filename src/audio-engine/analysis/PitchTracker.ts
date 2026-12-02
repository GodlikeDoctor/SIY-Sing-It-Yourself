/**
 * PitchTracker — live microphone pitch tracking.
 * React-free (ADR-004); screens poll or capture, they never touch the mic.
 *
 * v0.2 (branch feature/vocal-range-engine): adds timed sample capture for
 * the guided vocal-range exercises. `getCurrentMidi()` is preserved
 * unchanged for existing callers. Capture sessions are independent — the
 * UI can repeat a low or high exercise without affecting stored results
 * from the other (range assembly happens in pitchAnalysis.ts, not here).
 */

import { detectPitchAutocorrelation, detectPitchDetailed, frequencyToMidi } from './dsp';
import type { PitchSample } from './pitchAnalysis';

export class PitchTracker {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private buffer: Float32Array | null = null;

  private captureTimer: ReturnType<typeof setInterval> | null = null;
  private captureSamples: PitchSample[] | null = null;

  /** Request the microphone and start capture. Throws if permission denied. */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: false, // we want the true pitch, not a processed guess
        autoGainControl: false,
      },
    });
    this.ctx = new AudioContext();
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.buffer = new Float32Array(this.analyser.fftSize);
    source.connect(this.analyser);
  }

  /** Current sung pitch as a MIDI note number, or null when nothing clear is heard. */
  getCurrentMidi(): number | null {
    if (!this.analyser || !this.ctx || !this.buffer) return null;
    this.analyser.getFloatTimeDomainData(this.buffer);
    const freq = detectPitchAutocorrelation(this.buffer, this.ctx.sampleRate);
    return freq === null ? null : frequencyToMidi(freq);
  }

  /**
   * Begin a timed capture session. Samples are taken every `intervalMs`
   * with confidence scores, until stopCapture() is called.
   * Independent: starting a new session discards any previous one.
   */
  startCapture(intervalMs = 50): void {
    this.stopCaptureTimer();
    const startedAt = performance.now();
    this.captureSamples = [];
    this.captureTimer = setInterval(() => {
      if (!this.analyser || !this.ctx || !this.buffer || !this.captureSamples) return;
      this.analyser.getFloatTimeDomainData(this.buffer);
      const detection = detectPitchDetailed(this.buffer, this.ctx.sampleRate);
      this.captureSamples.push({
        time: (performance.now() - startedAt) / 1000,
        midi: detection ? detection.midi : null,
        confidence: detection ? detection.confidence : 0,
      });
    }, intervalMs);
  }

  /** End the capture session and return the collected samples. */
  stopCapture(): PitchSample[] {
    this.stopCaptureTimer();
    const samples = this.captureSamples ?? [];
    this.captureSamples = null;
    return samples;
  }

  get isCapturing(): boolean {
    return this.captureTimer !== null;
  }

  private stopCaptureTimer(): void {
    if (this.captureTimer !== null) {
      clearInterval(this.captureTimer);
      this.captureTimer = null;
    }
  }

  stop(): void {
    this.stopCaptureTimer();
    this.captureSamples = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
    this.buffer = null;
  }
}
