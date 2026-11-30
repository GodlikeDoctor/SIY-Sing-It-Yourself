# SIY — Development Roadmap & Log

> **What we've actually accomplished and what's next.** Updated after every work session.

## Roadmap

| Version | Primary objective | Status |
|---|---|---|
| 0.1a | Home screen navigation shell | ✅ Done |
| 0.1b | Song upload, storage, playback | ✅ Done |
| 0.1c | Key/BPM/chord analysis, vocal range, transposition | ⬜ Next |
| 0.2 | Vocal separation and melody extraction | ⬜ Future |
| 0.3 | Harmony generation | ⬜ Future |
| 0.4 | Individual vocal parts and practice tracks | ⬜ Future |
| 0.5 | Multiple singers and assigned parts | ⬜ Future |
| 0.6 | Remote choir functionality | ⬜ Future |

## Development Log

### 2026-11-30 — Milestone 0.1b: song upload, storage, playback

- Storage layer: promise-based IndexedDB wrapper (`src/storage/db.ts`) + song CRUD (`src/storage/songStore.ts`) — songs persist on-device, newest first
- Audio engine: `AudioPlayer` class (`src/audio-engine/playback/`) — React-free per ADR-004, Web Audio API decode + play/pause/stop with resume offsets, handles suspended-context mobile autoplay rules
- `useSongs` hook bridges storage and UI; features never touch IndexedDB directly
- Add Song screen: device file picker (audio types validated, 50 MB cap), editable title, save to library
- My Songs screen: list with duration/size, play/pause (one song at a time), delete with confirm
- **Verified working:** build passes; requires real-device test of playback + persistence
- **Next up:** Milestone 0.1c — key/BPM detection, chord identification, vocal range capture, transposition, piano melody guide

### 2026-11-30 — Foundation commit

- Repository created: `GodlikeDoctor/SIY-Sing-It-Yourself` (public, MIT)
- Source-of-truth docs established (overview, requirements, architecture, AI instructions, decision log)
- Vite + React + TypeScript scaffold committed
- Milestone 0.1a home screen: mobile-first shell with My Songs, Add a Song, Analyze a Song, My Vocal Range, My Arrangements
