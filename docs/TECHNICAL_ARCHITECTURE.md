# SIY — Technical Architecture

> **How we're building it.** One of our three source-of-truth documents.

## Core Principle: Separation of Responsibilities

- The audio engine must not be tangled up with the visual interface.
- Transposition logic must not depend on how we display buttons.
- Individual components can be replaced or improved without rebuilding everything.

## Folder Structure

```
SIY/
│
├── docs/                        # Source-of-truth documents
│   ├── PROJECT_OVERVIEW.md
│   ├── PRODUCT_REQUIREMENTS.md
│   ├── DEVELOPMENT_ROADMAP.md
│   ├── TECHNICAL_ARCHITECTURE.md
│   ├── DECISIONS.md             # Architectural decision log
│   └── AI_INSTRUCTIONS.md
│
├── public/
│   ├── icons/
│   └── assets/
│
├── src/
│   ├── components/
│   │   ├── common/              # Shared UI primitives
│   │   ├── audio/               # Audio-related UI (controls, visualizers)
│   │   ├── music/               # Music display UI (chords, notation)
│   │   └── navigation/          # Nav shell, routing components
│   │
│   ├── features/                # User-facing features (UI + state only)
│   │   ├── song-library/
│   │   ├── song-analysis/
│   │   ├── key-detection/
│   │   ├── transposition/
│   │   ├── vocal-range/
│   │   └── harmony/
│   │
│   ├── audio-engine/            # Pure audio logic — NO React imports here
│   │   ├── playback/
│   │   ├── analysis/
│   │   └── processing/
│   │
│   ├── workers/                 # Web Workers for heavy DSP
│   ├── hooks/                   # Shared React hooks
│   ├── services/                # External service integrations
│   ├── storage/                 # Local persistence (IndexedDB/localStorage)
│   ├── types/                   # Shared TypeScript types
│   ├── utils/                   # Pure helper functions
│   │
│   ├── App.tsx
│   └── main.tsx
│
├── tests/
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## Dependency Rules

1. `audio-engine/` contains **zero React imports**. It's pure TypeScript + Web Audio API.
2. `features/` may use `audio-engine/`, `hooks/`, `services/`, `storage/` — never the reverse.
3. `components/` are presentational. Business logic lives in features, hooks, or the engine.
4. Heavy DSP goes in `workers/` so the UI never blocks.

## Library Policy

**No extra libraries until we actually need them.** Current: React, TypeScript, Vite. Tone.js is approved for when playback/pitch work begins. Every addition gets a decision entry in `DECISIONS.md`.

## Architectural Decision Log

Every significant architectural decision is recorded in [`DECISIONS.md`](DECISIONS.md) as we make it — including the reasoning. Six months from now, we will never wonder why we did what we did.
