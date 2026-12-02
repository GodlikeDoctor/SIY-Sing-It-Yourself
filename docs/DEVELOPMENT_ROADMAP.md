# SIY — Development Roadmap & Log

> **What we've actually accomplished and what's next.** Updated after every work session.

## Roadmap

| Version | Primary objective | Status |
|---|---|---|
| 0.1a | Home screen navigation shell | ✅ Done |
| 0.1b | Song upload, storage, playback | ✅ Done |
| 0.1c | Key/BPM/chord analysis, vocal range, transposition, arrangements | ✅ Done (field-tested) |
| 0.2 | Vocal separation and melody extraction | 🔄 Engine + guided range UI done (branch `feature/vocal-range-engine`), merge pending review |
| 0.3 | Harmony generation | ⬜ Future |
| 0.4 | Individual vocal parts and practice tracks | ⬜ Future |
| 0.5 | Multiple singers and assigned parts | ⬜ Future |
| 0.6 | Remote choir functionality | ⬜ Future |

**🎉 v0.1 — The Personal Music Assistant is feature-complete and field-tested.**

## Known Issues / Future Ideas

- **Melody guide UX (user feedback):** the standalone piano guide is "dry" and hard to follow without context. Ideas from the user: (a) play the original song simultaneously with separate volume controls for guide vs. original, (b) lyrics display to help the singer keep their place. Candidate for v0.2 scope.
- **Chord timeline remains chatty on EDM** even after smoothing — musically coherent (diatonic family) but visually noisy. Possible next lever: "Main chords" summary view.
- Note: each new Codespace URL = fresh browser storage, so songs/vocal range must be re-added per codespace. (Local-first storage working as designed; a non-issue once the PWA is hosted at a stable URL.)

## Development Log

### 2026-12-03 — Guided range UX: glide-based exercises (branch `feature/vocal-range-engine`, NOT merged)

- Exercise instructions changed from sustaining one note to comfortable vocal glides: LOW starts low and glides up, HIGH starts high and glides down, on a sustained "Ah"/"Oo" vowel; copy explicitly forbids straining
- Rationale: a glide samples the whole comfortable register, giving the percentile analysis a pitch distribution instead of a single point
- 5 s per take reviewed and kept: a gentle glide across a comfortable register takes 2–4 s, leaving margin; the 10/90 percentile trim needs the extra runway at the endpoints
- Engine unchanged — glide-shaped synthetic captures (ascending, descending, breathy dip mid-glide, vibrato wobble, peak squeak) pass through `analyzePitchSamples()` with conservative boundaries inside the sung range (5 new tests in `tests/range-analysis.test.ts`; 81/81 total)
- Controller behavior, saved-range protections, and review-3 fixes untouched

### 2026-12-02 — v0.2 guided vocal-range UI (branch `feature/vocal-range-engine`, NOT merged)

Approved UI phase, built per requirements:

- **`guidedFlow.ts`** — pure, React-free state machine (`GuidedFlowController`): intro → mic-request → countdown(3s) → recording(5s, low) → transition(2.5s) → countdown → recording(5s, high) → analyzing → results. Uses the existing `PitchTracker` capture API and `analyzePitchSamples()`; engine untouched. Independent retakes re-record one register and preserve the other's analysis. Safety: phase-gated begin/retake (no duplicate sessions), a session token invalidates stale async continuations, every timer is tracked and cleared on phase exit/cancel/dispose, mic released at session end, cancel, and unmount; truncated captures surface as quality feedback rather than a crash. Quality flag is per-register sticky — a good high take can't mask a bad low one.
- **`GuidedVocalRangeScreen.tsx`** — renders controller state only. Encouraging copy ("comfortable only — if it strains, it doesn't count"), LOW/HIGH badges, big countdown, pulsing recording indicator with progress bar and seconds-left, per-register quality feedback, per-register retake buttons, explicit save via existing `vocalRangeStore`, saved-range display on intro. Graceful mic-denied recovery copy + retry. Old `VocalRangeScreen.tsx` preserved unmodified; App routes to the new screen.
- **Tests: 59 → 72.** New `tests/guided-flow.test.ts` (13 tests, fake timers + scripted fake tracker): full phase walk, analyzed note accuracy, mic release after session, mic-denied path + retry, zero timers after completion, cancel-during-countdown leaves no timers and no resurrection, dispose-during-recording cleanup, truncated capture → quality issue, duplicate begin/retake guards, retake(low) preserves high result, quality flag clears on successful retake.

Verified: 72/72 passing, production build clean, and the flow exercised end-to-end in headless Chromium with a fake microphone (intro → countdown → recording → transition → results → save prompt all render correctly at 390px wide).

### 2026-12-02 — Final review correction: nulls terminate the smoothing window (branch `feature/vocal-range-engine`, NOT merged)

Second review caught that `medianFilterGapAware()` *skipped* nulls while collecting window values, so a short gap (even one sample) could still let two phrases influence each other's median — the docs said "break the window" but the code kept collecting on the far side. Corrected: window expansion now STOPS at the first null in each direction. New regression test demonstrates a one-null gap cannot pull a sample across phrases (would have failed on the skip-version). **59/59 tests passing**, production build clean. Engine phase ready for integration review.

### 2026-12-02 — v0.2 review corrections: gap-aware smoothing + expanded test corpus (branch `feature/vocal-range-engine`, NOT merged)

Two review items addressed; no UI changes, no merge.

1. **Gap-aware median filtering.** `medianFilterGapAware()` replaces delete-then-smooth: null/low-confidence samples hold their position and break the smoothing window instead of making temporally distant samples adjacent. Previously a 4-sample pitch run at the end of a phrase (separated from the next phrase by silence) could be erased by cross-gap smoothing; regression tests now cover silence gaps, low-confidence "breath" gaps, separated low/high phrases, and window non-crossing at the unit level.
2. **Expanded pitch-detection corpus (+20 tests, 38 → 58).** New coverage: harmonic combinations with uneven amplitudes and shifted phases (4 cases), missing-fundamental variations (absent, 5% amplitude, absent + phase-shifted), 44.1 kHz and 48 kHz sample rates (sine, harmonic-rich, silence at each), and short voiced/noisy transitions (100 ms voiced windows, noise-only windows, SNR ~12 dB voiced+noise mix).
3. **Documentation qualification.** The first-strong-peak rule in dsp.ts and ADR-010 now describes tested behavior on the synthetic corpus with an explicit "not universally correct" scope statement, instead of reading as a general proof.

**Test results: 58/58 passing**, production build clean. All new detector tests passed on first run — no code changes to `detectPitchDetailed` were needed for the expanded corpus; the only engine change was the gap-aware filter.

### 2026-12-01 — v0.2 engine layer: pitch detection v2 + automated tests (branch `feature/vocal-range-engine`, NOT merged)

Scoped implementation per approved review: **engine layer and automated tests only** — no UI changes, no merge to main.

**What was built:**
- `detectPitchDetailed()` in dsp.ts: normalized autocorrelation (prefix-sum energy normalization), local-maxima peaks, first-strong-peak octave handling, parabolic interpolation, confidence scoring. Legacy `detectPitchAutocorrelation()` preserved and delegating (ADR-010).
- `PitchTracker.startCapture()/stopCapture()`: timed sample collection (`{time, midi, confidence}`) for independent recording sessions; `getCurrentMidi()` unchanged.
- `pitchAnalysis.ts`: median filter (window 5), confidence threshold 0.6, percentile 10/90 range boundaries, `MIN_USABLE_SAMPLES = 15` sufficiency flag.
- Vitest adopted (ADR-009) with deterministic synthetic-signal helpers; 38 tests across pitch detection, range analysis, music theory.

**Test results: 38/38 passing.** First run failed 13/38 — the initial octave rule ("longest lag within 90% of best") selected subharmonic multiples on clean sines (440 Hz read as ~147 Hz, 66–86% error). Corrected to first-strong-peak selection; full suite green, production build clean.

**Measured accuracy vs. known frequencies (16 kHz synthetics):**
- Clean sines 82.4–880 Hz: ≤ 0.1 cents error, confidence ≥ 0.998
- Harmonic-rich (fundamental weaker than harmonics): ≤ 0.1 cents, conf ≈ 1.0
- Vibrato ±0.5 st @ 5.5 Hz: 4.0 cents, conf 0.991
- Glides (windowed): 4.8–7.1 cents, conf 0.92–0.95
- Octave transition 220→440 Hz: both halves exact
- White noise / silence: null (no false pitch)
- Missing-fundamental probe: still correct (autocorrelation tracks periodicity)

**Confidence threshold rationale:** 0.6 sits far below the lowest pitched-signal confidence observed (0.921) and above anything noise produced — generous margin on both sides.

**Limitations:** see ADR-010 (octave-up on very short windows, no strain detection, background-music false positives, synthetic ≠ real mic). UI integration requires a separate review per the implementation order.

### 2026-11-30 — Session 2: fix verification + full field test (fresh codespace)

Fixed engine verified on device (same remix track):
- ✅ Melody range floor tightened F#2 → A#2 (bass-band fix confirmed working)
- ✅ Chord family still coherent and diatonic (A#m/C#/F#/G#m/D#m)
- ✅ Transposed preview reported "way better" than the underwater −6 from session 1
- ✅ Vocal range recorded again (B2–F#3), suggestion engine now reporting "original key" when the song fits — correct behavior
- ✅ Home screen guided flow (1-2-3 steps) live and clear
- ⚠️ Piano melody guide flagged as unintuitive standalone (see Known Issues)
- **v0.1 declared a successful first milestone by its owner.**

### 2026-11-30 — Field test results + octave-alternative hint

Full pipeline field-tested on device (EDM/dubstep remix, vocal range saved):
- ✅ Key A#m, BPM 74, diatonic chord family (A#m/C#/F#/G#m/D#m) — coherent
- ✅ Transposition suggestion appeared (−6 → Em, math verified correct) and fit the user's voice comfortably
- ✅ Vocal range mic tracking reported accurate
- ✅ Transposed preview, piano guide (4:32 WAV), and arrangement save all worked
- ⚠️ −6 preview sounded "a little underwater" — expected at the edge of granular pitch shifting

Fix shipped: when the suggested shift is ±5 or more, the UI now offers the octave-equivalent alternative (e.g. +6 instead of −6 — same key, often cleaner preview) with a one-tap button. `octaveAlternative()` added to musicTheory utils.

### 2026-11-30 — QOL: guided first-run flow

User feedback from first session: skipped the Vocal Range step (5am, household asleep) and there was no in-app indication that the transposition suggestion depended on it.
- Home screen now presents the suggested flow: (1) Add a Song → (2) My Vocal Range → (3) Analyze a Song, with My Songs / My Arrangements as libraries below a divider
- Analyze screen shows a setup banner with a direct button when no vocal range is saved; shows the saved range as a pill when one exists

### 2026-11-30 — 0.1c fix pass: chord smoothing + melody band (first real-device test)

First real-device test (Android phone, Codespaces, remix track):
- ✅ BPM 127.8 plausible; key G# plausible; analysis completed with working progress UI
- ❌ Chord timeline flickered — hundreds of changes, one per ~0.4s window
- ❌ Melody range read D#2–F5 — tracker was picking up bass synth

Fixes:
- Chord detection now uses ~1.5s windows, requires a confidence margin plus two consecutive wins before accepting a change, and snaps changes to the nearest beat
- Melody tracking band narrowed from 80–1000 Hz to 120–800 Hz (vocal register, out of bass territory)

### 2026-11-30 — Milestone 0.1c: analysis, vocal range, transposition

- Analysis engine (`src/audio-engine/analysis/`): chroma + Krumhansl-Schmuckler key detection, spectral-flux BPM, triad-template chord timeline, dominant-pitch melody track — all pure TS, runs in a Web Worker (`src/workers/analysis.worker.ts`) so the UI never freezes
- Vocal Range screen: live mic pitch tracking (autocorrelation), captures lowest/highest comfortable notes, persists to IndexedDB (DB v2)
- Transposition: vocal-range-aware shift suggestion, ±6 semitone stepper, real-time pitch-shifted preview via Tone.js PitchShift (ADR-007 — first runtime dependency beyond React)
- Piano melody guide: per-beat median melody rendered offline to a downloadable WAV (plain OfflineAudioContext, no sampler dependency)
- Arrangements: save transposed versions (song, shift, new key, BPM) and play them back from My Arrangements
- All five home destinations are now real screens — no placeholders remain
- Analysis results are labeled as estimates in the UI (ADR-008)

### 2026-11-30 — Milestone 0.1b: song upload, storage, playback

- Storage layer: promise-based IndexedDB wrapper (`src/storage/db.ts`) + song CRUD (`src/storage/songStore.ts`) — songs persist on-device, newest first
- Audio engine: `AudioPlayer` class (`src/audio-engine/playback/`) — React-free per ADR-004, Web Audio API decode + play/pause/stop with resume offsets, handles suspended-context mobile autoplay rules
- `useSongs` hook bridges storage and UI; features never touch IndexedDB directly
- Add Song screen: device file picker (audio types validated, 50 MB cap), editable title, save to library
- My Songs screen: list with duration/size, play/pause (one song at a time), delete with confirm

### 2026-11-30 — Foundation commit

- Repository created: `GodlikeDoctor/SIY-Sing-It-Yourself` (public, MIT)
- Source-of-truth docs established (overview, requirements, architecture, AI instructions, decision log)
- Vite + React + TypeScript scaffold committed
- Milestone 0.1a home screen: mobile-first shell with My Songs, Add a Song, Analyze a Song, My Vocal Range, My Arrangements
