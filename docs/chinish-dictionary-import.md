# Chinish dictionary import

`scripts/import-chinish-dictionary.ts` imports the curated Chinish entries
(125,499 chunk entries; meaning, Chinese explanation, example, grammar
pattern, synonyms/antonyms, classification) into the dictionary tables.
Internal bookkeeping `source = "chinish"`; it is not rendered.

## Input

JSON array or NDJSON (optionally `.gz`) of entry objects with the chunk
field names (`hanzi`, `pinyin`, `sheet`, `nghia_vi_checked`, `zh_explain`,
`example_zh`, `example_pinyin`, `example_vi`, `grammar`, `synonyms`,
`antonyms`, `phan_loai_bo_sung`, `can_lam_duyet`, `phan_loai_chinh`).
Export from the canonical chunk list (`merge_final.chunk_files()`), never a
recursive glob. Optional `senses` (explicit sense boundaries, list of
strings), `traditional` / `hskLevel` are honoured when present; chunks
carry neither `traditional` nor `hskLevel`, so created words get
`traditional = simplified` and `hskLevel = null`.

## Safety

- Dry run by default; `--apply` writes.
- `DATABASE_URL` must be set explicitly (no `.env` fallback). A
  non-localhost host is refused without `--allow-prod`.
- Flagged entries (`can_lam_duyet` non-empty, 44) are skipped.
- Ambiguous matches (same simplified + numbered pinyin, several
  traditional forms) are skipped and reported, never guessed.
- Unmatched groups are skipped unless `--create-missing` is passed.
- For each resolved word, the input replaces its curated senses. Other
  sources' senses are preserved, and retained examples attached to a removed
  sense become word-level examples. Include all current senses for every
  word in a partial input. Removing absent curated senses for other words,
  or pruning absent curated examples and relations, requires `--prune`
  (never run `--prune` with a partial input).
- If `--limit` truncates the input, existing senses are not removed and
  `--prune` is rejected.

## Mapping

- Grouping/dedupe: simplified + converted numbered pinyin (case-sensitive;
  tone marks → digits, neutral → 5, ü → `u:`). Duplicate groups merge into
  one word with deduplicated senses.
- Matching: simplified + numbered pinyin (+ traditional when known), with a
  unique case-insensitive fallback for capitalisation differences.
- Senses: explicit boundaries from `entry.senses` when present, one
  `WordSense` per listed sense; merged glosses keep `;` inside one sense
  (糖水 = 1 sense, 讨厌 = 2). Entries without usable `senses` (sense data
  is not applied to every chunk yet) fall back to a single sense holding
  the whole meaning — `;` is never split on. Sense POS comes from
  classification (`sheet`, or `phan_loai_chinh` for originally-unclassified
  entries, plus extra classes parsed from `phan_loai_bo_sung`); a parenthetical class
  hint in the segment wins; when segment and class counts are equal they
  zip in order (讨厌 → verb, adjective). `Tên riêng` → `proper noun`,
  `Phiên âm` → `transliteration`, `Chưa phân loại` → no POS.
- `zh_explain` → `definition_zh` and `grammar` → `grammar_pattern` on the
  entry's first sense; the example attaches to that sense.
- `Word.meaningVi` / `glossVi` / `searchVi` are synced from the imported
  senses (search and lessons read word-level meanings); classification is
  merged into `Word.pos` without dropping existing values.
- Several match candidates (traditional variants sharing simplified +
  pinyin) are narrowed by Lam's rule (2026-12-13): prefer a candidate with
  an HSK level, then traditional == simplified; still several means the
  group is skipped as ambiguous, never guessed.
- Synonyms/antonyms resolve only when the target hanzi is a unique word;
  relations are written in both directions. Dangling (12–14%) and
  ambiguous references are counted in the report, not invented.
- Deterministic ids (`chinish-sense:…`, `chinish-example:…`, word id from
  the natural key) make re-runs idempotent: a second run reports 0 changes.

## Known follow-ups before a production run

- Decide `--create-missing` for production (create ~all unmatched words vs
  enrich-only) and confirm traditional fallback for created words.
- `scripts/import-hsk.ts` overwrites word-level `meaningVi`/`pos` on
  re-run; do not re-run it after this import without preserving
  chinish-owned fields.
- Grammar pattern is exposed on the sense DTO (`grammarPattern`) but not
  yet rendered; placement (usage card vs meaning block) is undecided.
- The static word-detail source line does not mention this data yet.
