# HSK mock exam: sources and what is built

Checked 2026-12-04.

## Sources of papers

| Source | Content | Reuse terms | Status |
|---|---|---|---|
| chinesetest.cn resource centre (`admin.chinesetest.cn/newhsk/godownload.do`), official | HSK 2.0: one real paper with answers and audio per level 1–6; HSK 7–9 sample | Site legal statement (`admin.chinesetest.cn/golawintro.do`): copyrighted; reuse must state "Source: www.chinesetest.cn"; some content is excluded even with attribution | Shown as published, see "Official papers" below |
| chinesetest.cn HSK 3.0 sample pack (`HSK3.0考试样题.zip`), official | Sample paper, key and audio for levels 1–6 and 7–9; speaking papers for levels 3–6 | Same legal statement | Shown as published, see "Official papers" below |
| `Make-dream-clear/hsk4-mock-exam` (GitHub) | 19 HSK 4 sets as JSON: 12 written by the school, 7 real papers | CC BY-NC-SA 4.0 (no commercial use); the real papers are not theirs to license | Not used |
| Other GitHub copies of real papers | Real papers | No licence | Not used |
| "Official Examination Papers of HSK" books | Several real papers per level | Sold books | Not used |

Only a summary of the legal statement was read, and its list of exclusions was cut off at the last item.
Whether exam papers fall under an exclusion is not confirmed. Ask CTI in writing before a paid launch.

## Paper structure used

Questions and minutes per section, in `src/server/exam-spec.ts`.

| Level | HSK 2.0 (listening / reading / writing) | HSK 3.0 (listening / reading / writing) |
|---|---|---|
| 1 | 20 q 15′ / 20 q 17′ / – | 20 q 12′ / 20 q 20′ / – |
| 2 | 35 q 25′ / 25 q 22′ / – | 25 q 17′ / 25 q 25′ / 10 q 10′ |
| 3 | 40 q 35′ / 30 q 30′ / 10 q 15′ | 30 q 23′ / 30 q 30′ / 10 q 20′ |
| 4 | 45 q 30′ / 40 q 40′ / 15 q 25′ | 32 q 20′ / 32 q 30′ / 6 q 25′ |
| 5 | 45 q 30′ / 45 q 45′ / 10 q 40′ | 35 q 25′ / 35 q 35′ / 2 q 40′ |
| 6 | 50 q 35′ / 50 q 50′ / 1 q 45′ | 40 q 30′ / 40 q 40′ / 2 q 45′ |

HSK 3.0 figures come from third-party summaries of the official sample covers (sentencecoach.com,
studychinese.id), not from the PDFs themselves. The 45′ for HSK 3.0 level 6 writing is derived from the
125-minute total. HSK 7–9 is not offered: it has translation and speaking parts.

## What the generated papers are

Each attempt builds a new paper from the imported word list.

- Listening: hear a word (browser voice, at most 2 plays), then true/false on a meaning, choose the word, or choose the meaning.
- Reading: true/false on a meaning, choose the meaning, choose the word.
- Writing: type the characters for a pinyin and meaning; free writing with given words (not graded).
- Levels 1–2 have 3 options per question, levels 3–6 have 4.

Limits:

- Vocabulary only. No pictures, dialogues, sentences or passages, because no licensed sentence data is imported.
- HSK 2.0 papers use the HSK 3.0 word list of the same level; the HSK 2.0 word lists are not imported.
- The result is the number correct per section. It is not converted to the official score scale.

## Exam screen

Built from public descriptions of the computer-based test, not copied from the official client: fixed
section order, a countdown per section kept by the server, no return to a closed section, answer sheet
with answered and flagged questions, font size, confirmation before closing a section, automatic
submission when time runs out.

## Official papers

The owner chose to show the official papers as published, in a free section, with the source named.

- Papers: the real HSK 2.0 paper of each level 1–6 (H10901, H20901, H31001, H41001, H51001, H61001) and the HSK 3.0 sample paper of each level 1–6.
- The site's legal statement allows reuse for free public information, without changing the content, naming the source, and without passing the right on (articles 4.7 and 5.4). So the paper is not split into questions or retyped: each page is shown as an image of the published PDF page, and the recording is the published MP3.
- Not in the repository: PDFs, page images and recordings. `scripts/fetch-official-papers.sh` downloads them from chinesetest.cn into `data/official/` (about 540 MB; needs `curl`, `unzip`, `unar`, `pdftoppm`). A paper whose files are missing is listed as not installed.
- On Vercel, the files live in a private Blob store; after `fetch-official-papers.sh`, run `BLOB_READ_WRITE_TOKEN=... pnpm official:upload` to upload them.
- In the repository: `data/official-papers.json`, the answer sheet of each paper (question numbers, field type, published answer key, published reference answers for writing). `scripts/build-official-manifest.py` builds it from the published files.
- The page with the listening transcript and the key is shown only after the user has handed in that paper.
- Listening time is the length of the recording, rounded up, plus the time the paper gives for filling in the answer sheet (3 minutes at levels 1–2, 5 minutes from level 3), since the recording runs longer than the nominal time on the cover.
- The result is the number of correct answers. CTI's self-scoring guide (`www.chinesetest.cn/userfiles/file/HSK-pingfen.pdf`) says official scores are scaled per session and a raw percentage is for self-assessment only. Writing answers other than single letters or characters are not marked; the published reference answer is shown beside the user's answer.
- The published key of the HSK 3.0 level 2 sample numbers the writing answers 54–63 while the paper numbers the questions 51–60. The key is applied shifted by three; the pinyin printed with questions 56–60 matches key entries 59–63.
- Not included: HSK 7–9 sample (translation and speaking), HSK 3.0 speaking samples.
- This is the project's reading of the legal statement, not legal advice. Written permission from CTI is needed before the papers are used in a paid feature.
