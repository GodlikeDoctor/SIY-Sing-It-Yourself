/**
 * AudioPlayer — playback of a single song via the Web Audio API.
 *
 * Architecture rule (ADR-004): this file contains NO React imports.
 * UI components reach it through hooks, never directly from JSX state logic.
 *
 * Supports play / pause / stop with accurate resume offsets.
 */

export class AudioPlayer {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private startedAt = 0;
  private offsetSeconds = 0;

  playing = false;

  /** Called when playback reaches the end of the buffer naturally. */
  onEnded: (() => void) | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    return this.ctx;
  }

  /** Decode an audio blob into a buffer. Must be called before play(). */
  async load(audio: Blob): Promise<number> {
    const ctx = this.ensureContext();
    const arrayBuffer = await audio.arrayBuffer();
    this.buffer = await ctx.decodeAudioData(arrayBuffer);
    this.offsetSeconds = 0;
    return this.buffer.duration;
  }

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  get hasBuffer(): boolean {
    return this.buffer !== null;
  }

  /** Current playback position in seconds. */
  get position(): number {
    if (this.playing && this.ctx) {
      return Math.min(this.offsetSeconds + (this.ctx.currentTime - this.startedAt), this.duration);
    }
    return this.offsetSeconds;
  }

  async play(): Promise<void> {
    if (!this.buffer || this.playing) return;
    const ctx = this.ensureContext();
    // Mobile browsers start the context suspended until a user gesture.
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      // onended also fires when we stop() manually; only treat it as a
      // natural end if we weren't mid-pause/stop.
      if (this.playing) {
        this.playing = false;
        this.offsetSeconds = 0;
        this.onEnded?.();
      }
    };

    source.start(0, this.offsetSeconds % this.buffer.duration);
    this.source = source;
    this.startedAt = ctx.currentTime;
    this.playing = true;
  }

  pause(): void {
    if (!this.playing || !this.ctx || !this.source) return;
    this.offsetSeconds = this.position;
    this.stopSource();
  }

  stop(): void {
    this.offsetSeconds = 0;
    this.stopSource();
  }

  private stopSource(): void {
    this.playing = false;
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        // Already stopped — safe to ignore.
      }
      this.source.disconnect();
      this.source = null;
    }
  }

  /** Release the AudioContext. Call when the player is no longer needed. */
  dispose(): void {
    this.stopSource();
    void this.ctx?.close();
    this.ctx = null;
    this.buffer = null;
  }
}
