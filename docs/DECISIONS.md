# SIY — Architectural Decision Log

> Every significant architectural decision, recorded as we make it, with the reasoning.
> Newest entries at the top. Never delete entries — supersede them.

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
