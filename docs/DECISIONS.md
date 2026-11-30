# SIY — Architectural Decision Log

> Every significant architectural decision, recorded as we make it, with the reasoning.
> Newest entries at the top. Never delete entries — supersede them.

## ADR-001 — Browser-first, mobile-first PWA

**Date:** 2026-11-30
**Decision:** Build as a mobile-first web app / installable PWA instead of native Android/iOS apps.
**Reasoning:** One codebase, broader compatibility, easier testing, fewer headaches. Native packaging remains an option later.

## ADR-002 — React + TypeScript + Vite

**Date:** 2026-11-30
**Decision:** React for UI, TypeScript for type safety, Vite for build tooling.
**Reasoning:** Mature ecosystem, fast dev server, strong AI-assistant familiarity, easy handoff between contributors.

## ADR-003 — Local-first storage

**Date:** 2026-11-30
**Decision:** All user data (songs, arrangements, vocal range) lives on the device initially (IndexedDB). No accounts, no backend.
**Reasoning:** Free to run, privacy-friendly, keeps v0.1 simple. Cloud sync is a later decision, not a current need.

## ADR-004 — Audio engine isolation

**Date:** 2026-11-30
**Decision:** `src/audio-engine/` contains no React imports. UI talks to the engine through hooks.
**Reasoning:** Audio logic must be testable and replaceable independent of the interface.

## ADR-005 — Minimal dependencies

**Date:** 2026-11-30
**Decision:** No libraries beyond React/TypeScript/Vite until a concrete need exists. Tone.js approved in advance for playback/pitch work.
**Reasoning:** Every dependency is a maintenance liability. Add deliberately, document here.
