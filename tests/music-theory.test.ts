/**
 * Music theory utility tests — protects the suggestion math that
 * field testing already validated on-device.
 */

import { describe, expect, it } from 'vitest';
import {
  formatShift,
  midiToNoteName,
  octaveAlternative,
  suggestTransposition,
  transposeKeyName,
} from '../src/utils/musicTheory';

describe('midiToNoteName', () => {
  it('maps A4 and C4 correctly', () => {
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(60)).toBe('C4');
  });

  it('rounds fractional midis', () => {
    expect(midiToNoteName(69.4)).toBe('A4');
    expect(midiToNoteName(69.6)).toBe('A#4');
  });
});

describe('transposeKeyName', () => {
  it('transposes major keys', () => {
    expect(transposeKeyName('C', 2)).toBe('D');
    expect(transposeKeyName('A#', -6)).toBe('E');
  });

  it('preserves minor quality', () => {
    expect(transposeKeyName('A#m', -6)).toBe('Em');
    expect(transposeKeyName('Am', 3)).toBe('Cm');
  });

  it('wraps around the octave', () => {
    expect(transposeKeyName('B', 2)).toBe('C#');
  });
});

describe('suggestTransposition', () => {
  it('returns 0 when the melody already fits', () => {
    expect(suggestTransposition({ low: 50, high: 65 }, { low: 45, high: 70 })).toBe(0);
  });

  it('shifts down when the melody is too high', () => {
    const shift = suggestTransposition({ low: 65, high: 80 }, { low: 45, high: 70 });
    expect(shift).toBeLessThan(0);
  });

  it('shifts up when the melody is too low', () => {
    const shift = suggestTransposition({ low: 35, high: 48 }, { low: 50, high: 70 });
    expect(shift).toBeGreaterThan(0);
  });
});

describe('octaveAlternative', () => {
  it('offers the opposite octave for large shifts', () => {
    expect(octaveAlternative(-6)).toBe(6);
    expect(octaveAlternative(5)).toBe(-7);
  });

  it('offers nothing for small shifts', () => {
    expect(octaveAlternative(-4)).toBeNull();
    expect(octaveAlternative(0)).toBeNull();
  });
});

describe('formatShift', () => {
  it('formats shifts for display', () => {
    expect(formatShift(0)).toBe('original key');
    expect(formatShift(3)).toBe('+3');
    expect(formatShift(-6)).toBe('-6');
  });
});
