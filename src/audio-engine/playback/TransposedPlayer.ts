/**
 * TransposedPlayer — real-time pitch-shifted playback via Tone.js PitchShift.
 *
 * React-free (ADR-004). Tone.js was pre-approved for playback/pitch work
 * (ADR-005); its adoption is recorded in ADR-007.
 *
 * Quality note: granular pitch shifting is good for a few semitones and
 * noticeably artifact-y beyond ~±6. The UI limits shifts to ±6 for playback;
 * the analysis can still suggest larger moves for the singer's information.
 */

import * as Tone from 'tone';

export class TransposedPlayer {
  private player: Tone.Player | null = null;
  private pitchShift: Tone.PitchShift | null = null;
  private objectUrl: string | null = null;
  private startedAt = 0;
  private offsetSeconds = 0;

  playing = false;
  onEnded: (() => void) | null = null;

  /** Load a song blob. semitones: shift up (+) or down (-). */
  async load(audio: Blob, semitones: number): Promise<number> {
    this.disposeNodes();

    this.objectUrl = URL.createObjectURL(audio);
    this.pitchShift = new Tone.PitchShift({
      pitch: semitones,
      windowSize: 0.1,
      delayTime: 0,
      feedback: 0,
    }).toDestination();

    this.player = new Tone.Player({
      url: this.objectUrl,
      onstop: () => {
        if (this.playing) {
          // Natural end (manual stops clear `playing` first).
          this.playing = false;
          this.offsetSeconds = 0;
          this.onEnded?.();
        }
      },
    }).connect(this.pitchShift);

    await Tone.loaded();
    this.offsetSeconds = 0;
    return this.player.buffer.duration;
  }

  get duration(): number {
    return this.player?.buffer.duration ?? 0;
  }

  async play(): Promise<void> {
    if (!this.player || this.playing) return;
    await Tone.start(); // mobile autoplay policy: must follow a user gesture
    this.player.start(undefined, this.offsetSeconds % Math.max(this.duration, 0.001));
    this.startedAt = Tone.now();
    this.playing = true;
  }

  pause(): void {
    if (!this.player || !this.playing) return;
    this.offsetSeconds = Math.min(
      this.offsetSeconds + (Tone.now() - this.startedAt),
      this.duration,
    );
    this.playing = false;
    this.player.stop();
  }

  stop(): void {
    this.offsetSeconds = 0;
    if (this.player && this.playing) {
      this.playing = false;
      this.player.stop();
    }
  }

  private disposeNodes(): void {
    if (this.player) {
      this.playing = false;
      try {
        this.player.stop();
      } catch {
        // not playing — fine
      }
      this.player.dispose();
      this.player = null;
    }
    this.pitchShift?.dispose();
    this.pitchShift = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  dispose(): void {
    this.disposeNodes();
  }
}
