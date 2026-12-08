# Tatoeba source subset

- Downloaded: 2026-12-07
- Licence: [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/)
- Selected sentences: 3716 (667 direct cmn→vie, 3049 via cmn→eng→vie)
- Subset: `examples.tsv.gz`, one row per selected Mandarin sentence; columns are `cmn_id, cmn_text, cmn_author, hans, latn, vie_id, vie_text, vie_author, via_eng_id, eng_id, eng_text, eng_author`.
- Hans transcription: `hans` is normalized with `OpenCC.Converter({ from: "t", to: "cn" })` from `opencc-js@1.4.2`; `cmn_text` remains unchanged.
- Manually reviewed annotation errors are excluded at import via `excluded-sentences.tsv`.
- Inputs: the seven exports consumed by the Python prototype. The feature brief says eight, but lists and uses seven.
- Rebuild with `pnpm data:tatoeba`; the script uses `TATOEBA_CACHE_DIR` when set and otherwise downloads the exports.
- Decompression uses Python 3's standard-library `bz2` module.

| Export | SHA-256 | Rows |
|---|---|---:|
| [cmn_sentences_detailed.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/cmn_sentences_detailed.tsv.bz2) | 290d80dda604c8b507bdec9a9cf7ad0c2f29ea423e424d92de41c22f3aefbf07 | 89381 |
| [vie_sentences_detailed.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/vie_sentences_detailed.tsv.bz2) | fe7baa395aac3c5930e5d8afa7f05790e6e647af3edc2acc84e75ec3b49e6563 | 33328 |
| [eng_sentences_detailed.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/eng_sentences_detailed.tsv.bz2) | ee9eda9177f28eae95eaa3c4a88f4ac57db02095c9061374c89c23054bbcfcb6 | 2042529 |
| [cmn-vie_links.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/cmn-vie_links.tsv.bz2) | bd1db1ec9741ae918c62b2fd41b5b569c0e3be44b222a9a9d417a928d7d2d26c | 798 |
| [cmn-eng_links.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/cmn-eng_links.tsv.bz2) | d7e5147b9674e35421ea0468fd44eda77c6b3b3af4fe5ad11d03841b878d71ff | 78334 |
| [eng-vie_links.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/eng-vie_links.tsv.bz2) | 372a0de3afb0dc0ae4aa8781515a013144b030e20395c281edf0c3fbed071ab8 | 23285 |
| [cmn_transcriptions.tsv.bz2](https://downloads.tatoeba.org/exports/per_language/cmn_transcriptions.tsv.bz2) | bd6c1b0eab1008155dcb0800ef95cf28a592c850eef9f9a31e6c4ece984989f4 | 178764 |
