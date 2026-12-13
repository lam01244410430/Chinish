# Wiktionary part-of-speech and antonym pipeline

Fills missing word class (loại từ) and antonym （từ trái nghĩa） relations from
English Wiktionary. Data is downloaded once, derived offline, committed to the
repo and imported into the DB; nothing is fetched live at runtime.

## Source and licence

| Item | Value |
|---|---|
| Source | English Wiktionary, Chinese entries, via kaikki.org wiktextract |
| URL | https://kaikki.org/dictionary/Chinese/kaikki.org-dictionary-Chinese.jsonl |
| Upstream dump | enwiktionary dump dated 2026-10-01, extracted by kaikki.org on 2026-10-30 |
| Retrieved | 2026-12-12 |
| Licence | CC BY-SA 4.0 (Wiktionary contributors) |
| Attribution | Part-of-speech and antonym facts derived from English Wiktionary (Wiktionary contributors), extracted with wiktextract via kaikki.org; reused under CC BY-SA 4.0. Each imported antonym relation also stores `source = "wiktionary"` and a `source_ref` link to the English Wiktionary page. |

## Files

- `scripts/extract-wiktionary-pos-antonyms.py` — streams the kaikki JSONL
  (1.2 GB, never stored) and keeps only facts for Chinish headwords.
- `data/sources/wiktionary-pos-antonyms.json.gz` — derived dataset
  (57,185 entries, ~0.8 MB gzipped), keyed `traditional|simplified[pinyin]`.
- `scripts/import-wiktionary-pos-antonyms.ts` — idempotent DB import with
  `--dry-run`. POS is filled only where `Word.pos` is empty; existing curated
  POS is never overwritten. Antonyms are upserted in both directions.
  A non-localhost `DATABASE_URL` is refused without `--allow-prod`.

## Matching rules

- Exact hanzi match only. The entry headword is matched against both
  simplified and traditional spellings; non-alternative
  `Simplified-Chinese` / `Traditional-Chinese` forms match their own script.
- Homographs (one spelling, several dictionary rows): the entry applies only
  to rows whose numbered pinyin equals the entry's Standard Mandarin pinyin;
  otherwise it is skipped as ambiguous (3,847 entries skipped this way).
- Antonym targets must exist in the dictionary. Ambiguous targets are only
  resolved when exactly one candidate shares the entry's part of speech;
  self-relations and duplicates are dropped.
- Single-character entries are `character` entries in the source and carry no
  part of speech, so they contribute antonyms but no POS. Nothing is invented;
  unmapped source POS values stay empty.

## POS mapping (source → stored value)

Stored values are the canonical English keys already used by the UI
(`dictionary.pos.*` messages: noun = Danh từ, verb = Động từ, …).

| kaikki POS | Stored | | kaikki POS | Stored |
|---|---|---|---|---|
| noun | noun | | conj | conjunction |
| verb | verb | | intj | interjection |
| adj | adjective | | particle | particle |
| adv | adverb | | num | numeral |
| pron | pronoun | | classifier | classifier |
| prep | preposition | | prefix / suffix | prefix / suffix |
| idiom | idiom | | proverb | proverb |

Unmapped (left empty, matched-entry counts): `soft-redirect` 46,974,
`character` 15,627, `name` (proper noun) 7,785, `phrase` 5,197,
`postp` 24, `det` 14, `punct` 1, `infix` 1.

## Coverage (dictionary of 125,775 words, measured 2026-12-12)

| Metric | Count |
|---|---:|
| Words with POS before | 15,944 |
| Words gaining POS | 48,430 |
| Words with POS after | 64,374 (51.2%) |
| Derived POS overlapping existing POS (not overwritten) | 8,264 |
| Antonym pairs created | 3,128 |
| Words with at least one antonym | 3,263 |
| Antonym relations written (both directions) | 6,256 |

Verified on an isolated test DB: 糖水 gains `noun`; 大 [da4] ↔ 小 [xiao3]
antonym exists in both directions; re-running the import updates 0 rows.

## Reproduce

```bash
# 1. Export headwords from a dictionary DB (id, simplified, traditional,
#    pinyin_numbered, pos_csv):
psql "$DATABASE_URL" -At -F "$(printf '\t')" -c \
  "SELECT id, simplified, traditional, pinyin_numbered, array_to_string(pos,',') FROM word" \
  > words.tsv

# 2. Stream-extract (download is not stored):
curl -s https://kaikki.org/dictionary/Chinese/kaikki.org-dictionary-Chinese.jsonl \
  | python3 scripts/extract-wiktionary-pos-antonyms.py \
      --words words.tsv \
      --out data/sources/wiktionary-pos-antonyms.json.gz \
      --report /tmp/wiktionary-report.json \
      --source-url https://kaikki.org/dictionary/Chinese/kaikki.org-dictionary-Chinese.jsonl \
      --retrieved 2026-12-12

# 3. Dry-run, then import (explicit DATABASE_URL required):
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/<db> \
  pnpm exec tsx scripts/import-wiktionary-pos-antonyms.ts --dry-run
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/<db> \
  pnpm exec tsx scripts/import-wiktionary-pos-antonyms.ts
```

Production import is a separate, deliberate step: same command with the
production `DATABASE_URL` plus `--allow-prod`, after a dry run.
