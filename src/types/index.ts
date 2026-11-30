/**
 * Shared application types.
 * Music-domain types (Song, Arrangement, VocalRange) are introduced
 * alongside the features that use them — see docs/TECHNICAL_ARCHITECTURE.md.
 */

export type ScreenId =
  | 'home'
  | 'my-songs'
  | 'add-song'
  | 'analyze'
  | 'vocal-range'
  | 'arrangements';
