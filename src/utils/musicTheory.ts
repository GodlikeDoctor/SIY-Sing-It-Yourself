/**
 * Music theory helpers. Pure functions, unit-testable, no DOM.
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** "69" -> "A4". MIDI 69 = A4 = 440 Hz. */
export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
}

/** Transpose a key label by semitones, preserving major/minor suffix. */
export function transposeKeyName(keyName: string, semitones: number): string {
  const isMinor = keyName.endsWith('m') && !keyName.endsWith('dim');
  const rootName = isMinor ? keyName.slice(0, -1) : keyName;
  const root = NOTE_NAMES.indexOf(rootName);
  if (root < 0) return keyName;
  const newRoot = ((root + semitones) % 12 + 12) % 12;
  return NOTE_NAMES[newRoot] + (isMinor ? 'm' : '');
}

export interface Range {
  low: number;
  high: number;
}

/**
 * Suggest a transposition (in semitones) that fits a melody's range
 * inside the singer's vocal range.
 *
 * Scores every shift in [-11, +11] by how far the shifted melody would
 * fall outside the vocal range, with a small penalty for large shifts.
 * Returns 0 when no shift improves things meaningfully.
 */
export function suggestTransposition(melody: Range, vocal: Range): number {
  let bestShift = 0;
  let bestScore = scoreShift(0, melody, vocal);

  for (let shift = -11; shift <= 11; shift++) {
    const score = scoreShift(shift, melody, vocal);
    if (score < bestScore - 0.01) {
      bestScore = score;
      bestShift = shift;
    }
  }
  return bestShift;
}

function scoreShift(shift: number, melody: Range, vocal: Range): number {
  let penalty = 0;
  const low = melody.low + shift;
  const high = melody.high + shift;
  if (low < vocal.low) penalty += vocal.low - low;
  if (high > vocal.high) penalty += high - vocal.high;
  // Prefer the smallest useful shift.
  penalty += Math.abs(shift) * 0.15;
  return penalty;
}

/**
 * The octave-equivalent shift: -6 down and +6 up land on the same key.
 * Useful when the suggested shift is large and pitch-shift audio quality
 * degrades — the other direction often sounds cleaner (user feedback,
 * first field test: -6 sounded "underwater").
 * Returns null for small shifts where no alternative is needed.
 */
export function octaveAlternative(shift: number): number | null {
  if (Math.abs(shift) < 5) return null;
  return shift > 0 ? shift - 12 : shift + 12;
}

/** Human-readable semitone shift: "+3", "-2", "original key". */
export function formatShift(semitones: number): string {
  if (semitones === 0) return 'original key';
  return semitones > 0 ? `+${semitones}` : `${semitones}`;
}
