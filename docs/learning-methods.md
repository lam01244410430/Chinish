# Learning methods used in the lesson game

How each rule in the lesson player follows from research on vocabulary learning. The rules live in
`src/server/lessons.ts`, `src/server/exercises.ts`, `src/server/review.ts` and `src/components/lesson-player.tsx`.

| Method | Evidence | Rule in Chinish |
| --- | --- | --- |
| Retrieval practice (testing effect) | Recalling an item strengthens memory more than re-reading it (Roediger & Karpicke 2006; Karpicke & Roediger 2008). | After a short study card, every word is practised only through questions. No "read again" mode. |
| Spaced repetition | Reviews spread over growing intervals beat massed review (Cepeda et al. 2006). | FSRS schedules each review card (retention 0.9). Missed lesson words and saved words become cards. |
| Interleaving | Mixing item types and old with new material improves long-term discrimination (Rohrer & Taylor 2007; Nakata & Suzuki 2019 for L2). | Five exercise types are shuffled within a lesson, and each lesson after the first adds up to 2 words from earlier lessons, tagged "Ôn lại". |
| Immediate corrective feedback | Feedback right after an error prevents the error from being retained (Metcalfe 2017). | Each answer is graded at once; a wrong answer shows the correct one before moving on. |
| Errorful learning with correction | Items answered wrongly then corrected are remembered well if retested (Kornell, Hays & Bjork 2009). | Missed questions return in a retry round at the end until answered correctly. The retry round does not change the score. |
| Mastery threshold | Moving on only after reaching a criterion keeps later material learnable (Bloom 1968; Kulik et al. 1990). | Score of first answers must be at least 80% to unlock the next lesson. Failed lessons can be replayed at once. |
| Dual coding and multi-modal input | Pairing a word with sound and form adds retrieval routes (Paivio 1986; Mayer 2009). | The study card shows Hanzi, pinyin and meaning, plays audio, and animates stroke order. Listening questions use audio alone. |
| Handwriting for characters | Writing characters by hand improves character recognition over typing or viewing (Guan et al. 2011). | Stroke-order animation and tracing practice on every dictionary page and study card. |
| Small chunks | Working memory holds few new items (Cowan 2001). | 10 new words per lesson; 5 lessons per unit. |
| Motivation: goals, streaks, visible progress | Clear proximal goals and feedback on progress support persistence (Locke & Latham 2002; Deterding et al. 2011). | Daily goal of 100 XP, day streak, answer combo, 1 to 3 stars per lesson (80% / 90% / 100%), sound and confetti on a pass. |

## Pass rules

1. A lesson starts with a study card per new word (can be skipped).
2. Questions follow in mixed order. The first answer to each question is final for scoring.
3. Wrong questions come back after the last question until each is answered correctly.
4. Score = first-try correct answers / questions. 80% or more passes and unlocks the next lesson.
5. XP = 10 per first-try correct answer that improves on the best correct count already reached for that lesson.
6. Every word missed on the first try gets a review card due now.

## Limits

- No mnemonic stories (keyword method) yet: there is no licensed source of mnemonics, and generated ones would need review.
- No speaking practice: the browser speech API gives no pronunciation score.
