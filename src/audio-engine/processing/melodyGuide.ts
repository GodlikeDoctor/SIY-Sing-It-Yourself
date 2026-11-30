/**
 * Piano melody guide renderer.
 *
 * Takes the approximate per-beat melody from analysis and renders a simple,
 * clear guide track (triangle-oscillator "piano-ish" voice with a soft
 * envelope) to a downloadable WAV — entirely offline via OfflineAudioContext.
 *
 * Honesty note: this follows the *dominant pitch* of the recording, so it
 * approximates the melody rather than transcribing it perfectly.
 */

import { midiToFrequency } from '../analysis/dsp';
import { encodeWav } from './encodeWav';
import type { MelodyNote } from '../../types';

const GUIDE_SAMPLE_RATE = 44100;

export async function renderMelodyGuide(
  notes: MelodyNote[],
  bpm: number,
  semitoneShift: number,
): Promise<Blob | null> {
  if (notes.length === 0) return null;

  const beatSeconds = 60 / bpm;
  const noteLength = Math.min(beatSeconds * 0.9, 1.2);
  const lastNote = notes[notes.length - 1];
  const duration = lastNote.time + noteLength + 0.5;

  const ctx = new OfflineAudioContext(1, Math.ceil(duration * GUIDE_SAMPLE_RATE), GUIDE_SAMPLE_RATE);

  for (const note of notes) {
    const freq = midiToFrequency(note.midi + semitoneShift);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;

    // Soft pluck envelope so notes are distinct but not harsh.
    const gain = ctx.createGain();
    const t = note.time;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.35, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + noteLength);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + noteLength + 0.05);
  }

  const rendered = await ctx.startRendering();
  return encodeWav(rendered.getChannelData(0), GUIDE_SAMPLE_RATE);
}
