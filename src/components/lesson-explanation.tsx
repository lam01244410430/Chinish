"use client";

import { useLocale, useTranslations } from "next-intl";
import { pickMeaning } from "@/i18n/locales";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import { useState } from "react";
import type { Answer, Exercise, ExplanationWord, Label, LessonAnswerFeedback } from "@/server/types";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";

function WordMeaning({ word }: { word: ExplanationWord }) {
  return <>
    {word.meaningVi.length > 0 && <p lang="vi">{word.meaningVi.join("; ")}</p>}
    {word.meaningEn.length > 0 && <p className="text-sm text-ds-muted" lang="en">{word.meaningEn.join("; ")}</p>}
  </>;
}

export function LessonExplanation({ exercise, feedback, answer }: {
  exercise: Exercise; feedback: LessonAnswerFeedback; answer: Answer;
}) {
  const t = useTranslations("lesson");
  const locale = useLocale();
  const words = feedback.explanation?.words ?? [];
  const label = (l: Label) => l.zh ?? pickMeaning(locale, l.en, l.vi);
  const correctIds = typeof feedback.correctAnswer === "string" ? [feedback.correctAnswer] : Object.keys(feedback.correctAnswer);
  const correctWords = exercise.type === "matching"
    ? correctIds.flatMap((id) => words.find((w) => w.id === id) ?? [])
    : words.slice(0, 1);
  const [playbackStates, setPlaybackStates] = useState<Record<string, PlaybackState>>({});
  const chosen = typeof answer === "string" && ["mc_meaning", "hanzi_to_pinyin", "pinyin_to_hanzi", "listening"].includes(exercise.type)
    ? words.find((w) => w.id === answer) : null;
  const chosenOption = exercise.type !== "matching" && exercise.type !== "arrange_chars" ? exercise.options.find((o) => o.id === answer) : null;
  return (
    <div className="wrap-anywhere space-y-4 border-t border-ds-line pt-4" data-testid="lesson-explanation">
      <h2 className="font-bold">{t("correctWord")}</h2>
      {correctWords.map((word) => <div key={word.id} className="space-y-1">
        <p className="hanzi wrap-anywhere text-4xl font-medium" lang="zh-Hans">
          {glyphHighlight(word.simplified, playbackStates[word.id] ?? { status: "idle" }).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
        </p>
        <p className="wrap-anywhere text-lg"><TonePinyin text={word.pinyin} /></p>
        <WordMeaning word={word} />
        <p className="py-2 text-sm font-semibold">{t(`explain_${exercise.type}`, {
          hanzi: word.simplified, pinyin: word.pinyin,
          meaning: pickMeaning(locale, word.meaningEn.join("; ") || null, word.meaningVi.join("; ") || null),
        })}</p>
        <div className="flex items-center gap-2 text-sm"><SpeakButton text={word.simplified} allowSlow onPlaybackState={(state) => setPlaybackStates((states) => ({ ...states, [word.id]: state }))} /><span>{t("replayCorrect")}</span></div>
      </div>)}
      {exercise.type === "matching" && typeof feedback.correctAnswer === "object" && <>
        <h3 className="font-bold">{t("correctPairs")}</h3>
        <ul className="space-y-2 text-sm" data-testid="correct-pairs">{exercise.left.map((left) => {
          const right = exercise.right.find((r) => r.id === (feedback.correctAnswer as Record<string, string>)[left.id]);
          return <li key={left.id}><span className="hanzi font-bold">{label(left.label)}</span> = {right ? label(right.label) : ""}</li>;
        })}</ul>
      </>}
      <h3 className="font-bold">{t("yourAnswer")}</h3>
      {chosenOption && <p>{label(chosenOption.label)}</p>}
      {exercise.type === "arrange_chars" && typeof answer === "string" && <p className="hanzi text-xl font-bold" lang="zh-Hans">{answer}</p>}
      {chosen && <div className="space-y-1"><p><span className="hanzi font-bold">{chosen.simplified}</span> · <TonePinyin text={chosen.pinyin} /></p><WordMeaning word={chosen} /></div>}
      {exercise.type === "matching" && typeof answer === "object" && <ul className="space-y-1 text-sm">{exercise.left.map((left) => {
        const right = exercise.right.find((r) => r.id === answer[left.id]);
        return <li key={left.id}><span className="hanzi font-bold">{label(left.label)}</span> = {right ? label(right.label) : ""}</li>;
      })}</ul>}
      <p className="text-sm">{feedback.correct ? t("explainRight") : t("explainWrong")}</p>
    </div>
  );
}
