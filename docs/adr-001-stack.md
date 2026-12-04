# ADR-001: Stack

Status: accepted (locked by the owner, 2026-12-04).

## Decision

| Area | Choice |
|---|---|
| App + API | Next.js 15 (App Router), React 19, TypeScript strict, one codebase |
| UI | Tailwind CSS, shadcn/ui, one token set in `src/app/globals.css` |
| Database | PostgreSQL on Neon, Prisma; `pg_trgm`, `unaccent`, `tsvector` for search; no Redis |
| Auth | Auth.js with the Prisma/PostgreSQL adapter, email login |
| SRS | FSRS, target retention 0.90 |
| TTS | Browser Web Speech API |
| i18n | `next-intl`, message files `messages/{zh,vi,en}.json` |
| Validation | zod |
| Tests | Vitest (unit, API), Playwright (smoke) |
| CI / hosting | GitHub Actions; Vercel + Neon |
| Package manager | pnpm |

## Reasons

- The owner maintains this alone and already runs React / Node / PostgreSQL on Vercel + Neon.
- The workload is I/O-bound; the dictionary is about 125k rows. PostgreSQL search is enough.
- FSRS tracks difficulty, stability and retrievability per card and avoids SM-2 "ease hell".

## Substitution

`open-spaced-repetition/fsrs.js` (named in the brief) has had no push since 2024-04 and its README
directs users to `ts-fsrs` from the same organisation. The MVP uses `ts-fsrs`. Same algorithm family,
same four ratings. Recorded as B5 in [blockers.md](blockers.md).

## Rejected

Rust / WASM, separate backend service, Redis, paid auth, paid TTS, mobile app (Phase 2), scraping
or reverse-engineering Hanzii / Duolingo.
