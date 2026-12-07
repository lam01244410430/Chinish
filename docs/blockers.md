# Blockers and decisions needed

Locked decisions are not changed here. Each item states the exact decision needed and the default
that will be used if the owner only says "approved".

| # | Finding (verified 2026-12-04) | Decision needed | Default if approved as-is |
|---|---|---|---|
| B1 | `你好` is not one of the 11,092 HSK 3.0 terms, so acceptance criterion 2 cannot pass with HSK words only. It is in CC-CEDICT. | Import the whole CC-CEDICT (125,500 entries) as the dictionary, with HSK level set on matching entries? | Yes. All rows still trace to the two approved sources |
| B2 | Neither `ivankra/hsk30` nor CC-CEDICT has Vietnamese meanings, so `xin chào` search and Vietnamese meanings have no approved source. | Add a third source, or ship without Vietnamese meanings? Candidate: `ph0ngp/CVDICT` (CC BY-SA 4.0, ~122k entries) — but its README says it was machine-translated from CC-CEDICT by a fine-tuned GPT-4o model and then hand-corrected, and may contain errors. | **No default — blocked.** Without it, `meaning_vi` stays empty and criterion 2 (`xin chào`) is marked not met |
| B3 | Resolved: neither HSK 3.0 nor CC-CEDICT provides example sentences. | — | Tatoeba is approved under CC BY 2.0 FR; the checked-in sentence subset and hashes are documented in `data/sources/tatoeba/SOURCE.md` |
| B4 | HSK 3.0 does not split levels 7–9; the source has one band of 5,636 terms. | Accept a single "HSK 7–9" band? | Yes |
| B5 | `fsrs.js` is superseded by `ts-fsrs` (same organisation). | Use `ts-fsrs`? | Yes |
| B6 | Auth.js "email login" by magic link needs an email-sending service and key (SMTP or similar). | Magic link (owner supplies SMTP credentials), or email + password with no external service? | Email + password (Auth.js Credentials, bcrypt hash) |
| B7 | Deploying a Vercel preview with a Neon database needs credentials. | Provide `DATABASE_URL` (Neon) and a Vercel token / project link before Phase 3. | Phases 1–2 run against a local PostgreSQL |
| B8 | 30 HSK terms have no CC-CEDICT key. | — | Imported without an English meaning and listed in the import log |
