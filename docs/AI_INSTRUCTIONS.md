# AI_INSTRUCTIONS.md — Read Before Modifying This Project

> **Every AI coding assistant (and human contributor) must read this file in full before writing or changing any code.**

## What SIY Is

SIY (Sing It Yourself) is a mobile-first music analysis, transposition, and collaborative singing platform. Central promise: **make the songs you love work with the voice you've got.** Full context: [`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md).

## Source of Truth

Before and after any work session, consult:

1. `docs/PROJECT_OVERVIEW.md` — what and why
2. `docs/TECHNICAL_ARCHITECTURE.md` — how, folder structure, dependency rules
3. `docs/DEVELOPMENT_ROADMAP.md` — what's done, what's next
4. `docs/DECISIONS.md` — why past decisions were made

## Hard Rules

1. **Do not restructure the project or swap libraries without explicit discussion.** If you think something should change, propose it — don't do it unilaterally. This prevents the classic problem of one assistant building something and the next rebuilding it.
2. **Respect the dependency rules** in `TECHNICAL_ARCHITECTURE.md`. Especially: no React imports inside `src/audio-engine/`.
3. **No new dependencies without a DECISIONS.md entry** explaining why it's needed.
4. **TypeScript strictness is not optional.** No `any` escapes without a comment explaining why.
5. **Mobile-first.** Every screen must work at 360px width before anything else.
6. **Update `DEVELOPMENT_ROADMAP.md`** (development log section) after completing work. If the log says something is done, don't redo it.
7. **Record architectural decisions in `DECISIONS.md`** as they are made, with reasoning.

## Coding Conventions

- Functional React components, hooks for stateful logic
- One component per file, named exports for components
- Feature code lives in `src/features/<feature-name>/`, not scattered
- Pure logic (music theory, DSP math) lives outside components where it can be unit-tested
- CSS: plain CSS modules / co-located styles until a styling decision says otherwise

## Definition of Done

A change is complete only when:

1. `npm run build` passes with no TypeScript errors
2. The interface works at 360px width
3. New logic has at least basic tests in `tests/` when practical
4. The development log is updated

## What Must Not Change Without Discussion

- The folder structure and dependency rules
- The tech stack (React / TypeScript / Vite)
- The local-first storage approach
- The version roadmap order
