/**
 * PitchTracker — live microphone pitch tracking for vocal range capture.
 * React-free (ADR-004); screens poll getCurrentMidi() on an interval.
 */

import { detectPitchAutocorrelation, frequencyToMidi } from './dsp';

export class PitchTracker {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private buffer: Float32Array | null = null;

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

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
    this.buffer = null;
  }
}
