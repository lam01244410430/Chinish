"use client";

import { useEffect } from "react";
import { recordDictionaryLookup, type DictionaryLookup } from "@/lib/dictionary-history";

export function RecordDictionaryLookup({ word }: { word: DictionaryLookup }) {
  const { id, simplified, pinyin } = word;
  useEffect(() => {
    recordDictionaryLookup({ id, simplified, pinyin });
  }, [id, simplified, pinyin]);
  return null;
}
