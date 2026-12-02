# SIY — Architectural Decision Log

> Every significant architectural decision, recorded as we make it, with the reasoning.
> Newest entries at the top. Never delete entries — supersede them.

## ADR-010 — Pitch detection v2: normalized autocorrelation with first-strong-peak selection

**Date:** 2026-12-01
**Decision:** `detectPitchDetailed()` in `src/audio-engine/analysis/dsp.ts` is the single pitch detector for the engine. Method: RMS silence gate (0.01), normalized autocorrelation with O(1) per-lag normalization via prefix-sum energy, local-maxima peak collection above a 0.4 correlation floor, **first-strong-peak selection** (first peak ≥ 0.9× the strongest), parabolic interpolation for sub-sample accuracy, and a confidence value equal to the chosen peak's normalized correlation. Search band 60–1000 Hz.
**Reasoning:** Autocorrelation's peaks for a periodic signal sit at the true period T and its multiples 2T, 3T… The multiples correlate at least as strongly as T, so "highest peak wins" and "longest lag within tolerance" both pick subharmonic multiples and report the pitch one or more octaves too low. The first-strong-peak rule exploits the observation that — across our tested synthetic corpus — the true period is the *first* strong peak.
**Scope of validity (review qualification):** this describes tested behavior on the synthetic corpus in `tests/pitch-detection.test.ts` (clean sines; harmonic-rich tones with varied amplitudes *and* phases; missing-fundamental variations; vibrato; glides; noise; silence; octave transitions; 16, 44.1, and 48 kHz sample rates; short voiced windows with noise floors). It is not a claim of universal correctness: conditions outside the corpus — strong low-frequency rumble lifting the long-lag baseline, windows shorter than a few periods of the true f0, or heavily distorted sources — can still produce octave errors in either direction. The rule should be re-validated against real microphone recordings before any future change to tolerance values.
**Measured accuracy (16 kHz synthetic signals, see dev log 2026-12-01):**
- Clean sines 82–880 Hz: ≤ 0.1 cents error, confidence ≥ 0.998
- Harmonic-rich tones with the fundamental weaker than its harmonics: ≤ 0.1 cents, confidence ≈ 1.0
- Vibrato (±0.5 semitone, 5.5 Hz): ~4 cents, confidence 0.991
- Pitch glides (half-second windows): ~5–7 cents, confidence 0.92–0.95
- White noise and silence: correctly return null (no false pitch)
- Missing-fundamental tones (fundamental weight 0): still correct — autocorrelation responds to waveform periodicity, not spectral energy at f0
**Known limitations (honest list):**
1. **Octave-up errors remain possible on real voice** in very short analysis windows or when the fundamental period is longer than the usable window — the first strong peak may then be a harmonic. Mitigated by the 4096-sample FFT capture buffer and the 60 Hz floor, not eliminated.
2. **No voiced/unvoiced discrimination beyond correlation strength** — breathy or creaky phonation may yield low confidence and be filtered out rather than measured.
3. **Background music while recording** can be detected as the user's pitch; confidence filtering reduces but does not remove this. The guided UI (v0.2, pending review) should instruct a quiet environment.
4. **Vocal strain cannot be detected** — the range result is what the mic heard, not what is healthy. Product copy must keep the "comfortable range" framing.
5. Synthetic test signals are deterministic and cleaner than real microphones; the 0.6 confidence threshold was chosen so all pitched synthetic signals pass (lowest observed: 0.921 on glides) while noise falls below it — real-world thresholds may need tuning after the first device field test.
6. *(Added 2026-12-02)* Range-boundary smoothing is gap-aware: null/unvoiced samples break the median-filter window rather than being deleted, so separated phrases are never smoothed together. This is covered by regression tests but, like the detector itself, has only been verified on synthetic sequences.

## ADR-009 — Vitest as the test framework

**Date:** 2026-12-01
**Decision:** Adopt Vitest (`^2.1.8`, devDependency only) as the project's test runner, with tests under `tests/`. First suites: pitch detection, range analysis, music theory.
**Reasoning:** The v0.2 engine work (pitch detection, octave correction, range statistics) is exactly the kind of pure-TypeScript DSP that must be verified automatically before UI integration — and this immediately paid off: the first run caught a subharmonic-selection bug that failed 13 of 38 tests. Vitest is the natural fit for a Vite project: zero extra config, native ESM/TS support, fast watch mode. It is a devDependency, so it adds nothing to the production bundle or runtime, consistent with ADR-005's minimal-runtime-dependency rule. Test helpers generate deterministic synthetic signals (seeded LCG noise) so results are reproducible.

## ADR-008 — Heuristic, browser-native analysis (and honest labeling)

**Date:** 2026-11-30
**Decision:** Key, BPM, and chord detection use classic heuristic DSP (chroma + Krumhansl-Schmuckler profiles, spectral-flux autocorrelation, triad templates) implemented in-house, running in a Web Worker. Results are presented to users as *estimates*.
**Reasoning:** No server, no cost, no uploads — analysis happens on-device. These methods are reliable on clear recordings and approximate on dense mixes. ML-based source separation/chord models (e.g., ONNX runtime) are a possible v0.2+ decision, not a v0.1 need. We label results honestly rather than overpromise.

## ADR-007 — Tone.js for pitch-shifted playback

**Date:** 2026-11-30
**Decision:** Add Tone.js (`tone` package) as our first runtime dependency beyond React, used for real-time pitch-shifted playback (Tone.PitchShift).
**Reasoning:** Pre-approved in ADR-005 for playback/pitch work. Building a phase-vocoder pitch shifter in-house is a project of its own; Tone's granular PitchShift is good within ±6 semitones, which matches our UI limit. Melody guide rendering uses plain OfflineAudioContext instead of Tone's sampler to keep the guide dependency-light.

## ADR-006 — Raw IndexedDB, no wrapper library

**Date:** 2026-11-30
**Decision:** Use a small hand-written promise wrapper around the IndexedDB API instead of a library like Dexie or idb.
**Reasoning:** Consistent with ADR-005 (minimal dependencies). Our storage needs are simple CRUD on a few object stores. If queries or migrations get complex, adopting a wrapper becomes a new ADR.

## ADR-005 — Minimal dependencies

**Date:** 2026-11-30
**Decision:** No libraries beyond React/TypeScript/Vite until a concrete need exists. Tone.js approved in advance for playback/pitch work.
**Reasoning:** Every dependency is a maintenance liability. Add deliberately, document here.

## ADR-004 — Audio engine isolation

**Date:** 2026-11-30
**Decision:** `src/audio-engine/` contains no React imports. UI talks to the engine through hooks.
**Reasoning:** Audio logic must be testable and replaceable independent of the interface.

## ADR-003 — Local-first storage

**Date:** 2026-11-30
**Decision:** All user data (songs, arrangements, vocal range) lives on the device initially (IndexedDB). No accounts, no backend.
**Reasoning:** Free to run, privacy-friendly, keeps v0.1 simple. Cloud sync is a later decision, not a current need.

## ADR-002 — React + TypeScript + Vite

**Date:** 2026-11-30
**Decision:** React for UI, TypeScript for type safety, Vite for build tooling.
**Reasoning:** Mature ecosystem, fast dev server, strong AI-assistant familiarity, easy handoff between contributors.

## ADR-001 — Browser-first, mobile-first PWA

**Date:** 2026-11-30
**Decision:** Build as a mobile-first web app / installable PWA instead of native Android/iOS apps.
**Reasoning:** One codebase, broader compatibility, easier testing, fewer headaches. Native packaging remains an option later.
