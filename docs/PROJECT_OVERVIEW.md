# SIY — Project Overview

> **What we're building and why.** This is one of our three source-of-truth documents.

## The Vision

SIY (Sing It Yourself) starts as a personal music assistant and grows toward a remote choir platform. We build toward the bigger vision **without making the bigger vision a prerequisite for having something useful**.

## The Central Promise

**Make the songs you love work with the voice you've got.**

Not magical promises about making everybody sound like Freddie Mercury. Just genuinely useful musical tools.

## Foundational Decisions

| Category | Decision |
|---|---|
| Project name | SIY — Sing It Yourself |
| Primary platform | Mobile-first |
| Initial delivery | Web app / installable PWA |
| Frontend | React |
| Language | TypeScript |
| Build system | Vite |
| Audio processing | Web Audio API |
| Music playback | Tone.js |
| Storage | Local device initially |
| Source control | GitHub |
| Development | VS Code / GitHub Codespaces |
| Cost philosophy | Open source and free wherever practical |
| License | MIT |

### Why browser-first?

One codebase, broader compatibility, easier testing, fewer development headaches. We can package it as a native mobile app later if the project warrants it.

## Version 0.1 — The Personal Music Assistant

The first working version allows someone to:

1. Upload or select a song
2. Play the song
3. Analyze its musical key and BPM
4. Identify its chords
5. Establish their comfortable vocal range
6. Transpose the song into a more suitable key
7. Generate a piano melody guide
8. Save their customized version locally

## Development Progression

| Version | Primary objective |
|---|---|
| 0.1 | Song analysis and transposition |
| 0.2 | Vocal separation and melody extraction |
| 0.3 | Harmony generation |
| 0.4 | Individual vocal parts and practice tracks |
| 0.5 | Multiple singers and assigned parts |
| 0.6 | Remote choir functionality |

## Ownership Principle

**We own the architecture, the source code, and the direction of the project.** AI assistants are development tools, not the owners of our decisions.
