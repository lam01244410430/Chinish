/**
 * Imports the dictionary: CC-CEDICT (English), CVDICT (Vietnamese) and the HSK 3.0 list.
 * Idempotent: rows are upserted by a deterministic id; re-running gives the same result.
 * Writes docs/import-log.md with row counts per HSK level and every discrepancy.
 */
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { PrismaClient } from "@prisma/client";
import { foldText, numberedToMarks, pinyinPlain, toGlosses } from "../src/lib/pinyin";
import { idOf, keyOf } from "../src/lib/dictionary-identity";
import { buildTatoebaExamples, parseTatoebaSubset } from "../src/lib/tatoeba";
import {
  CANONICAL_WORD_TYPE_ORDER,
  TIER_ONE_WORD_TYPES,
  TIER_TWO_WORD_TYPES,
  WORD_TYPE_THRESHOLD,
  type CanonicalWordType,
} from "../src/lib/word-types";
import { EVIDENCE_RULE_KEYS, classifySenses, hasHanCharacter } from "../src/lib/word-type-evidence";
import { dictionaryOverrideIndex, lockDictionaryWrites, relationKey, syncDictionaryHskLevels } from "../src/server/dictionary-overrides";

const SRC = path.join(__dirname, "..", "data", "sources");
const HSK_COMMIT = "4ff9e3915ce87baaecd7ebe263085573a4ea3192";
const CVDICT_COMMIT = "c379d909e308343a247e51619f7839a2060a271c";
const IMPORTER_WORD_SOURCES = ["cedict", "hsk", "cvdict", "wiktionary"] as const;
const EXPECTED: Record<string, number> = { "1": 500, "2": 772, "3": 973, "4": 1000, "5": 1071, "6": 1140, "7-9": 5636 };

function parseTatoebaExclusionIds(tsv: string): Set<string> {
  const [header, ...rows] = tsv.trimEnd().split(/\r?\n/);
  if (header !== "cmn_id\treason") throw new Error("Expected cmn_id/reason Tatoeba exclusion header.");
  return new Set(rows.filter(Boolean).map((row) => {
    const [id, reason, ...extra] = row.split("\t");
    if (!id || !reason || extra.length) throw new Error(`Invalid Tatoeba exclusion row: ${row}`);
    return id;
  }));
}

type Entry = { trad: string; simp: string; pinyin: string; senses: string[] };
type HskRow = Record<
  "ID" | "Simplified" | "Traditional" | "Pinyin" | "POS" | "Level" | "WebNo" | "Variants" | "CEDICT",
  string
>;
type WordRow = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_numbered: string;
  pinyin_marks: string;
  pinyin_plain: string;
  pos: string[];
  meaning_en: string[];
  meaning_vi: string[];
  gloss_en: string[];
  gloss_vi: string[];
  search_en: string;
  search_vi: string;
  hsk_level: number | null;
  source: string;
};
type WiktionaryEntry = {
  key: string;
  traditional: string;
  simplified: string;
  pinyinNumbered: string;
  types: string[];
  newEntry?: boolean;
  meaningEn?: string[];
  synonyms?: string[];
  revisionId: number;
  revisionUrl: string;
};
type WiktionaryFile = {
  source: string;
  license: string;
  attribution: string;
  retrieved: string;
  entries: WiktionaryEntry[];
};
type WordTypeMetric = {
  exactSourceCandidates: number;
  exactSourceCandidateIds: number;
  exactSourceKeys: string[];
  sourceCandidates: {
    cedict: { count: number; sampleKeys: string[] };
    cvdictExact: { count: number; sampleKeys: string[] };
    cvdictFallback: { count: number; sampleKeys: string[] };
    wiktionary: { count: number; sampleKeys: string[] };
  };
  newlyCategorizedExistingNullLevelIds: number;
  newIds: {
    cvdict: number;
    cvdictSampleKeys: string[];
    wiktionary: number;
    wiktionarySampleKeys: string[];
    total: number;
  };
  distinctEligibleIds: number;
  skippedHskCandidates: number;
  skippedHskSampleKeys: string[];
  skippedNonHanCandidates: number;
  skippedNonHanSampleKeys: string[];
  skippedAmbiguousCandidates: number;
  skippedAmbiguousSampleKeys: string[];
  skippedCollisionCandidates: number;
  skippedCollisionSampleKeys: string[];
  skippedRequirementsCandidates: number;
  skippedRequirementsSampleKeys: string[];
  tier: "tier-1" | "tier-2" | "display-only";
  tier2TabEligible: boolean | null;
};

function dictionaryWord(entry: Entry, source: string, types: string[], meaningEn = entry.senses, meaningVi: string[] = []): WordRow {
  return {
    id: idOf(keyOf(entry)),
    simplified: entry.simp,
    traditional: entry.trad,
    pinyin_numbered: entry.pinyin,
    pinyin_marks: numberedToMarks(entry.pinyin),
    pinyin_plain: pinyinPlain(entry.pinyin),
    pos: [...types],
    meaning_en: meaningEn,
    meaning_vi: meaningVi,
    gloss_en: toGlosses(meaningEn),
    gloss_vi: toGlosses(meaningVi),
    search_en: foldText(meaningEn.join(" | ")),
    search_vi: foldText(meaningVi.join(" | ")),
    hsk_level: null,
    source,
  };
}

function normalizedFallbackReading(pinyin: string): string {
  return pinyin.replace(/[\s-]/g, "");
}

function addHskSpellings(spellings: Map<string, Set<string>>, value: string | undefined, owner: string) {
  for (const spelling of value?.split("|").map((part) => part.trim()).filter(Boolean) ?? []) {
    const owners = spellings.get(spelling);
    if (owners) owners.add(owner);
    else spellings.set(spelling, new Set([owner]));
  }
}

function hskSpellings(hsk: HskRow[]): Map<string, Set<string>> {
  const spellings = new Map<string, Set<string>>();
  for (const row of hsk) {
    addHskSpellings(spellings, row.Simplified, row.ID);
    addHskSpellings(spellings, row.Traditional, row.ID);
    for (const key of row.CEDICT.split("/").filter(Boolean)) {
      const match = /^([^|]+)\|([^[]+)\[/.exec(key);
      if (match) {
        addHskSpellings(spellings, match[1], row.ID);
        addHskSpellings(spellings, match[2], row.ID);
      }
    }
    const variants = row.Variants ? JSON.parse(row.Variants) as Record<string, string>[] : [];
    for (const variant of variants) {
      addHskSpellings(spellings, variant.Simplified, row.ID);
      addHskSpellings(spellings, variant.Traditional, row.ID);
    }
  }
  return spellings;
}

function hasRealVietnameseGloss(senses: string[]): boolean {
  return senses.some((rawSense) => {
    const sense = rawSense.trim();
    if (!sense || /\b(?:CL|LT):/.test(sense)) return false;
    if (/^lượng từ:/.test(sense) && /[\[|]/.test(sense)) return false;
    if (classifySenses("cvdict", [sense]).exclusions.includes("global.pos-name-only")) return false;
    const gloss = sense.replace(/^\((?:thành ngữ|tục ngữ|thán từ|lượng từ|liên từ|giới từ|phó từ)\)\s*/, "").trim();
    const glossContent = gloss
      .replace(/^lượng từ cho\b\s*/u, "")
      .replace(/^lượng từ:\s*/u, "")
      .replace(/^trợ từ\b\s*/u, "")
      .replace(/^thán từ\s*(?:biểu thị|thể hiện|chỉ|dùng)\b\s*/u, "")
      .trim();
    return glossContent.length > 0 && /\p{L}/u.test(glossContent);
  });
}

function parseDict(text: string): { entries: Map<string, Entry>; date: string } {
  const entries = new Map<string, Entry>();
  let date = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("#")) {
      const m = /^#! date=(.+)$/.exec(line.trim());
      if (m) date = m[1]!;
      continue;
    }
    const m = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/.exec(line);
    if (!m) continue;
    const e: Entry = { trad: m[1]!, simp: m[2]!, pinyin: m[3]!, senses: m[4]!.split("/").filter(Boolean) };
    const key = keyOf(e);
    const prev = entries.get(key);
    if (prev) prev.senses.push(...e.senses);
    else entries.set(key, e);
  }
  return { entries, date };
}

async function main() {
  const startedAt = new Date();
  const prisma = new PrismaClient();
  const cedict = parseDict(gunzipSync(readFileSync(path.join(SRC, "cedict.txt.gz"))).toString("utf8"));
  const cvdict = parseDict(gunzipSync(readFileSync(path.join(SRC, "cvdict.u8.gz"))).toString("utf8"));
  const hsk: HskRow[] = parse(readFileSync(path.join(SRC, "hsk30.csv"), "utf8"), { columns: true, bom: true });
  const wiktionary = JSON.parse(readFileSync(path.join(SRC, "word-types-wiktionary.json"), "utf8")) as WiktionaryFile;

  const words = new Map<string, WordRow>();
  for (const [key, e] of cedict.entries) {
    const vi = cvdict.entries.get(key)?.senses ?? [];
    words.set(key, {
      id: idOf(key),
      simplified: e.simp,
      traditional: e.trad,
      pinyin_numbered: e.pinyin,
      pinyin_marks: numberedToMarks(e.pinyin),
      pinyin_plain: pinyinPlain(e.pinyin),
      pos: [],
      meaning_en: e.senses,
      meaning_vi: vi,
      gloss_en: toGlosses(e.senses),
      gloss_vi: toGlosses(vi),
      search_en: foldText(e.senses.join(" | ")),
      search_vi: foldText(vi.join(" | ")),
      hsk_level: null,
      source: "cedict",
    });
  }

  // Fallback index for HSK keys whose pinyin capitalisation or tone differs from today's CC-CEDICT.
  const bySimp = new Map<string, string[]>();
  for (const [key, w] of words) {
    const list = bySimp.get(w.simplified);
    if (list) list.push(key);
    else bySimp.set(w.simplified, [key]);
  }

  const discrepancies: string[] = [];
  const perLevel: Record<string, number> = {};
  const noMeaning: string[] = [];
  const terms: (Record<string, unknown> & { id: string; word_id: string })[] = [];

  for (const row of hsk) {
    const level = row.Level === "7-9" ? 7 : Number(row.Level);
    perLevel[row.Level] = (perLevel[row.Level] ?? 0) + 1;
    const variants = row.Variants ? (JSON.parse(row.Variants) as Record<string, string>[]) : null;
    const main = variants?.find((v) => !v.Example) ?? null;
    const simp = main?.Simplified ?? row.Simplified;
    const pinyin = main?.Pinyin ?? row.Pinyin;
    const keys = row.CEDICT ? row.CEDICT.split("/").filter(Boolean) : [];

    const resolved: string[] = [];
    for (const k of keys) {
      if (words.has(k)) {
        resolved.push(k);
        continue;
      }
      const want = /\[(.*)\]$/.exec(k)?.[1] ?? "";
      const kSimp = /\|([^[]+)\[/.exec(k)?.[1] ?? simp;
      const cands = bySimp.get(kSimp) ?? [];
      const hit =
        cands.find((c) => words.get(c)!.pinyin_numbered.toLowerCase() === want.toLowerCase()) ??
        cands.find((c) => words.get(c)!.pinyin_plain === pinyinPlain(want));
      if (hit) {
        resolved.push(hit);
        discrepancies.push(`${row.ID} ${row.Simplified}: CEDICT key \`${k}\` not in current CC-CEDICT, matched \`${hit}\``);
      } else {
        discrepancies.push(`${row.ID} ${row.Simplified}: CEDICT key \`${k}\` not in current CC-CEDICT, no match`);
      }
    }

    let wordKey = resolved[0];
    if (!wordKey) {
      // HSK term without a dictionary entry: keep it, without meanings.
      const trad = (main?.Traditional ?? row.Traditional).split("|")[0]!;
      wordKey = `hsk:${row.ID}`;
      words.set(wordKey, {
        id: idOf(wordKey),
        simplified: simp,
        traditional: trad,
        pinyin_numbered: pinyin,
        pinyin_marks: pinyin,
        pinyin_plain: pinyinPlain(pinyin),
        pos: [],
        meaning_en: [],
        meaning_vi: [],
        gloss_en: [],
        gloss_vi: [],
        search_en: "",
        search_vi: "",
        hsk_level: null,
        source: "hsk",
      });
      noMeaning.push(`${row.ID} ${row.Simplified} (${row.Pinyin})`);
    }
    for (const k of resolved.length ? resolved : [wordKey]) {
      const w = words.get(k)!;
      if (w.hsk_level === null || level < w.hsk_level) w.hsk_level = level;
    }
    const w = words.get(wordKey)!;
    for (const p of row.POS.split("/").filter(Boolean)) if (!w.pos.includes(p)) w.pos.push(p);

    terms.push({
      id: row.ID,
      word_id: w.id,
      level,
      level_label: row.Level,
      simplified_raw: row.Simplified,
      traditional_raw: row.Traditional,
      pinyin_raw: row.Pinyin,
      pos: row.POS,
      web_no: row.WebNo ? Number(row.WebNo) : null,
      variants,
      cedict_keys: keys,
    });
  }

  const baseWordIds = new Set([...words.values()].map((word) => word.id));
  const baseWordCount = baseWordIds.size;
  const baseWordsWithViCount = [...words.values()].filter((word) => word.meaning_vi.length > 0).length;
  const baselineNullLevelTypedCount = await prisma.word.count({
    where: {
      hskLevel: null,
      pos: { isEmpty: false },
      source: { notIn: [...IMPORTER_WORD_SOURCES] },
    },
  });
  const baselineExampleCount = await prisma.example.count();
  const hskAliasSpellings = hskSpellings(hsk);
  const ruleHitKeys = new Map<string, Set<string>>(EVIDENCE_RULE_KEYS.map((key) => [key, new Set<string>()]));
  const typeStats = Object.fromEntries(CANONICAL_WORD_TYPE_ORDER.map((type) => [type, {
    exactSourceCandidateIds: new Set<string>(),
    exactSourceKeys: new Set<string>(),
    cedictKeys: new Set<string>(),
    cvdictExactKeys: new Set<string>(),
    cvdictFallbackKeys: new Set<string>(),
    wiktionaryKeys: new Set<string>(),
    newlyCategorizedIds: new Set<string>(),
    newCvdictIds: new Set<string>(),
    newCvdictKeys: new Set<string>(),
    newWiktionaryIds: new Set<string>(),
    newWiktionaryKeys: new Set<string>(),
    skippedHskKeys: new Set<string>(),
    skippedNonHanKeys: new Set<string>(),
    skippedAmbiguousKeys: new Set<string>(),
    skippedCollisionKeys: new Set<string>(),
    skippedRequirementsKeys: new Set<string>(),
  }])) as Record<CanonicalWordType, {
    exactSourceCandidateIds: Set<string>;
    exactSourceKeys: Set<string>;
    cedictKeys: Set<string>;
    cvdictExactKeys: Set<string>;
    cvdictFallbackKeys: Set<string>;
    wiktionaryKeys: Set<string>;
    newlyCategorizedIds: Set<string>;
    newCvdictIds: Set<string>;
    newCvdictKeys: Set<string>;
    newWiktionaryIds: Set<string>;
    newWiktionaryKeys: Set<string>;
    skippedHskKeys: Set<string>;
    skippedNonHanKeys: Set<string>;
    skippedAmbiguousKeys: Set<string>;
    skippedCollisionKeys: Set<string>;
    skippedRequirementsKeys: Set<string>;
  }>;
  const recordRules = (ruleKeys: string[], key: string) => {
    for (const ruleKey of ruleKeys) ruleHitKeys.get(ruleKey)?.add(key);
  };
  const applyTypes = (word: WordRow, types: CanonicalWordType[], key: string) => {
    for (const type of types) {
      const stats = typeStats[type]!;
      if (word.hsk_level !== null) {
        stats.skippedHskKeys.add(key);
        continue;
      }
      if (!word.pos.includes(type)) {
        word.pos.push(type);
        if (baseWordIds.has(word.id)) stats.newlyCategorizedIds.add(word.id);
      }
    }
  };
  const skipNonHan = (types: CanonicalWordType[], key: string) => {
    for (const type of types) typeStats[type]!.skippedNonHanKeys.add(key);
  };
  const collisionKeys = (entry: Entry) => {
    const candidateSpellings = new Set([entry.trad, entry.simp]);
    const hits = new Set<string>();
    for (const [key, word] of words) {
      if (key === keyOf(entry)) continue;
      if (candidateSpellings.has(word.simplified) || candidateSpellings.has(word.traditional)) hits.add(key);
    }
    for (const spelling of candidateSpellings) {
      for (const owner of hskAliasSpellings.get(spelling) ?? []) hits.add(`HSK ${owner} (${spelling})`);
    }
    return [...hits];
  };

  for (const [key, entry] of cedict.entries) {
    const evidence = classifySenses("cedict", entry.senses);
    recordRules([...evidence.ruleKeys, ...evidence.exclusions], key);
    if (!evidence.types.length) continue;
    if (!hasHanCharacter(entry.simp)) {
      skipNonHan(evidence.types, key);
      continue;
    }
    const word = words.get(key)!;
    for (const type of evidence.types) {
      typeStats[type]!.cedictKeys.add(key);
      typeStats[type]!.exactSourceCandidateIds.add(word.id);
      typeStats[type]!.exactSourceKeys.add(key);
    }
    applyTypes(word, evidence.types, key);
  }

  const cedictByPair = new Map<string, string[]>();
  for (const [key, entry] of cedict.entries) {
    const pair = `${entry.trad}\u0000${entry.simp}`;
    const keys = cedictByPair.get(pair);
    if (keys) keys.push(key);
    else cedictByPair.set(pair, [key]);
  }
  for (const [key, entry] of cvdict.entries) {
    const evidence = classifySenses("cvdict", entry.senses);
    recordRules([...evidence.ruleKeys, ...evidence.exclusions], key);
    if (!evidence.types.length) continue;
    if (!hasHanCharacter(entry.simp)) {
      skipNonHan(evidence.types, key);
      continue;
    }

    let targetKey = cedict.entries.has(key) ? key : null;
    let matchKind: "exact" | "fallback" | null = targetKey ? "exact" : null;
    if (!targetKey) {
      const pair = `${entry.trad}\u0000${entry.simp}`;
      const pairCandidates = cedictByPair.get(pair) ?? [];
      const readingCandidates = pairCandidates.filter((candidate) =>
        normalizedFallbackReading(cedict.entries.get(candidate)!.pinyin) === normalizedFallbackReading(entry.pinyin),
      );
      if (readingCandidates.length === 1) {
        targetKey = readingCandidates[0]!;
        matchKind = "fallback";
        discrepancies.push(`CVDICT key \`${key}\` matched \`${targetKey}\` by unique script-and-reading fallback.`);
      } else if (readingCandidates.length > 1) {
        discrepancies.push(`CVDICT key \`${key}\` skipped: ambiguous script-and-reading fallback (${readingCandidates.join(", ")}).`);
        for (const type of evidence.types) typeStats[type]!.skippedAmbiguousKeys.add(key);
        continue;
      } else if (pairCandidates.length > 0) {
        discrepancies.push(`CVDICT key \`${key}\` skipped: reading differs from CC-CEDICT entries for the same scripts (${pairCandidates.join(", ")}).`);
        for (const type of evidence.types) typeStats[type]!.skippedCollisionKeys.add(key);
        continue;
      }
    }

    if (targetKey && matchKind) {
      const word = words.get(targetKey)!;
      for (const type of evidence.types) {
        const stats = typeStats[type]!;
        if (matchKind === "exact") {
          stats.cvdictExactKeys.add(key);
          stats.exactSourceKeys.add(key);
          stats.exactSourceCandidateIds.add(word.id);
        } else {
          stats.cvdictFallbackKeys.add(key);
        }
      }
      applyTypes(word, evidence.types, key);
      continue;
    }

    const hasReading = Boolean(entry.pinyin.trim() && pinyinPlain(entry.pinyin));
    const hasVietnamese = hasRealVietnameseGloss(entry.senses);
    if (!hasReading || !hasVietnamese) {
      discrepancies.push(`CVDICT key \`${key}\` skipped: missing ${[!hasReading ? "source reading" : "", !hasVietnamese ? "Vietnamese gloss" : ""].filter(Boolean).join(" and ")}.`);
      for (const type of evidence.types) typeStats[type]!.skippedRequirementsKeys.add(key);
      continue;
    }
    const collisions = collisionKeys(entry);
    if (collisions.length) {
      discrepancies.push(`CVDICT key \`${key}\` skipped: spelling collision with ${collisions.join(", ")}.`);
      for (const type of evidence.types) typeStats[type]!.skippedCollisionKeys.add(key);
      continue;
    }
    const newWord = dictionaryWord(entry, "cvdict", evidence.types, [], entry.senses);
    const idCollision = [...words.values()].find((word) => word.id === newWord.id);
    if (idCollision) {
      discrepancies.push(`CVDICT key \`${key}\` skipped: ID collision with \`${idCollision.simplified}\`.`);
      for (const type of evidence.types) typeStats[type]!.skippedCollisionKeys.add(key);
      continue;
    }
    words.set(key, newWord);
    for (const type of evidence.types) {
      typeStats[type]!.newCvdictIds.add(newWord.id);
      typeStats[type]!.newCvdictKeys.add(key);
    }
  }

  const wiktionaryRelations: { wordId: string; relatedWordId: string; sourceRef: string }[] = [];
  for (const fact of wiktionary.entries) {
    const entry: Entry = {
      trad: fact.traditional,
      simp: fact.simplified,
      pinyin: fact.pinyinNumbered,
      senses: fact.meaningEn ?? [],
    };
    const key = keyOf(entry);
    const factsMatchKey = key === fact.key;
    const types = fact.types.filter((type): type is CanonicalWordType =>
      (CANONICAL_WORD_TYPE_ORDER as readonly string[]).includes(type),
    );
    if (!factsMatchKey || types.length !== fact.types.length) {
      discrepancies.push(`Wiktionary fact \`${fact.key}\` skipped: key or type does not match its supplied fields.`);
      continue;
    }
    for (const type of types) ruleHitKeys.get(`wiktionary.${type}`)?.add(fact.key);
    if (!hasHanCharacter(fact.simplified)) {
      skipNonHan(types, fact.key);
      continue;
    }

    let word = words.get(fact.key);
    if (fact.newEntry) {
      if (cedict.entries.has(fact.key) || word) {
        discrepancies.push(`Wiktionary new-entry fact \`${fact.key}\` skipped: key already exists.`);
        for (const type of types) typeStats[type]!.skippedCollisionKeys.add(fact.key);
        continue;
      }
      const collisions = collisionKeys(entry);
      if (collisions.length) {
        discrepancies.push(`Wiktionary new-entry fact \`${fact.key}\` skipped: spelling collision with ${collisions.join(", ")}.`);
        for (const type of types) typeStats[type]!.skippedCollisionKeys.add(fact.key);
        continue;
      }
      const idCollision = [...words.values()].find((candidate) => candidate.id === idOf(fact.key));
      if (idCollision) {
        discrepancies.push(`Wiktionary new-entry fact \`${fact.key}\` skipped: ID collision with \`${idCollision.simplified}\`.`);
        for (const type of types) typeStats[type]!.skippedCollisionKeys.add(fact.key);
        continue;
      }
      word = dictionaryWord(entry, "wiktionary", types, fact.meaningEn ?? [], []);
      words.set(fact.key, word);
      for (const type of types) {
        typeStats[type]!.newWiktionaryIds.add(word.id);
        typeStats[type]!.newWiktionaryKeys.add(fact.key);
      }
    } else {
      const sourceEntry = cedict.entries.get(fact.key);
      if (!sourceEntry
        || sourceEntry.trad !== fact.traditional
        || sourceEntry.simp !== fact.simplified
        || sourceEntry.pinyin !== fact.pinyinNumbered) {
        discrepancies.push(`Wiktionary fact \`${fact.key}\` skipped: no exact CC-CEDICT key with matching scripts and reading.`);
        for (const type of types) typeStats[type]!.skippedAmbiguousKeys.add(fact.key);
        continue;
      }
      if (!word) {
        discrepancies.push(`Wiktionary fact \`${fact.key}\` skipped: exact dictionary word is missing.`);
        continue;
      }
    }

    for (const type of types) {
      typeStats[type]!.wiktionaryKeys.add(fact.key);
      if (!fact.newEntry) {
        typeStats[type]!.exactSourceCandidateIds.add(word.id);
        typeStats[type]!.exactSourceKeys.add(fact.key);
      }
    }
    applyTypes(word, types, fact.key);
    if (fact.newEntry) {
      word.meaning_en = fact.meaningEn ?? [];
      word.gloss_en = toGlosses(word.meaning_en);
      word.search_en = foldText(word.meaning_en.join(" | "));
    }

    for (const synonymKey of fact.synonyms ?? []) {
      const relatedWord = words.get(synonymKey);
      const sourceTarget = cedict.entries.get(synonymKey);
      if (!relatedWord || !sourceTarget || keyOf(sourceTarget) !== synonymKey) {
        discrepancies.push(`Wiktionary synonym \`${synonymKey}\` for \`${fact.key}\` skipped: no exact dictionary key.`);
        continue;
      }
      wiktionaryRelations.push({ wordId: word.id, relatedWordId: relatedWord.id, sourceRef: fact.revisionUrl });
    }
  }

  const importerSenseIds = wiktionary.entries
    .filter((fact) => fact.newEntry)
    .map((fact) => idOf(`wiktionary-sense:${fact.key}`));
  const baselineSenseCount = await prisma.wordSense.count({
    where: { id: { notIn: importerSenseIds } },
  });
  const baselineRelationCount = wiktionaryRelations.length
    ? await prisma.wordRelation.count({
      where: {
        NOT: wiktionaryRelations.map((relation) => ({
          wordId: relation.wordId,
          kind: "SYNONYM",
          relatedWordId: relation.relatedWordId,
        })),
      },
    })
    : await prisma.wordRelation.count();

  for (const word of words.values()) {
    if (word.hsk_level === null) {
      const types = new Set(word.pos);
      word.pos = CANONICAL_WORD_TYPE_ORDER.filter((type) => types.has(type));
    }
  }

  const baseWordsForExamples = [...words.values()].filter((word) => baseWordIds.has(word.id));
  const allWords = [...words.values()];
  const excludedTatoebaSentenceIds = parseTatoebaExclusionIds(readFileSync(
    path.join(SRC, "tatoeba", "excluded-sentences.tsv"),
    "utf8",
  ));
  const tatoebaSentences = parseTatoebaSubset(
    gunzipSync(readFileSync(path.join(SRC, "tatoeba", "examples.tsv.gz"))).toString("utf8"),
  ).filter(({ cmnId }) => !excludedTatoebaSentenceIds.has(cmnId));
  const tatoeba = buildTatoebaExamples(
    baseWordsForExamples.map((word) => ({
      id: word.id,
      simplified: word.simplified,
      pinyinNumbered: word.pinyin_numbered,
      hskLevel: word.hsk_level,
    })),
    tatoebaSentences,
  );
  const tatoebaWordIds = new Set(tatoeba.rows.map((example) => example.wordId));
  const hskWordsWithExamples = Object.fromEntries(
    [...new Set(allWords.flatMap((word) => word.hsk_level === null ? [] : [word.hsk_level === 7 ? "7-9" : String(word.hsk_level)]))]
      .sort((a, b) => (a === "7-9" ? 7 : Number(a)) - (b === "7-9" ? 7 : Number(b)))
      .map((band) => {
        const level = band === "7-9" ? 7 : Number(band);
        const bandWords = allWords.filter((word) => word.hsk_level === level);
        return [band, {
          withExamples: bandWords.filter((word) => tatoebaWordIds.has(word.id)).length,
          total: bandWords.length,
        }];
      }),
  );
  const tatoebaDate = /^- Downloaded: (.+)$/m.exec(
    readFileSync(path.join(SRC, "tatoeba", "SOURCE.md"), "utf8"),
  )?.[1] ?? "unknown";
  const importedWordSenses = await prisma.$transaction(async (tx) => {
    await lockDictionaryWrites(tx);
    const overrides = dictionaryOverrideIndex(await tx.dictionaryOverride.findMany());
    const importWords = allWords.filter(({ id }) => !overrides.protects("word", id));
    const BATCH = 2000;
    for (let i = 0; i < importWords.length; i += BATCH) {
      await tx.$executeRawUnsafe(
        `INSERT INTO word (id, simplified, traditional, pinyin_numbered, pinyin_marks, pinyin_plain, pos, meaning_en, meaning_vi, gloss_en, gloss_vi, search_en, search_vi, hsk_level, source)
         SELECT id, simplified, traditional, pinyin_numbered, pinyin_marks, pinyin_plain, pos, meaning_en, meaning_vi, gloss_en, gloss_vi, search_en, search_vi, hsk_level, source
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, simplified text, traditional text, pinyin_numbered text, pinyin_marks text, pinyin_plain text, pos text[], meaning_en text[], meaning_vi text[], gloss_en text[], gloss_vi text[], search_en text, search_vi text, hsk_level smallint, source text)
         ON CONFLICT (id) DO UPDATE SET simplified = EXCLUDED.simplified, traditional = EXCLUDED.traditional, pinyin_numbered = EXCLUDED.pinyin_numbered, pinyin_marks = EXCLUDED.pinyin_marks, pinyin_plain = EXCLUDED.pinyin_plain, pos = EXCLUDED.pos, meaning_en = EXCLUDED.meaning_en, meaning_vi = EXCLUDED.meaning_vi, gloss_en = EXCLUDED.gloss_en, gloss_vi = EXCLUDED.gloss_vi, search_en = EXCLUDED.search_en, search_vi = EXCLUDED.search_vi, hsk_level = EXCLUDED.hsk_level, source = EXCLUDED.source`,
        JSON.stringify(importWords.slice(i, i + BATCH)),
      );
    }
    let importedWordSenses = 0;
    for (const fact of wiktionary.entries.filter((candidate) => candidate.newEntry)) {
      const word = words.get(fact.key);
      if (!word) continue;
      const senseId = idOf(`wiktionary-sense:${fact.key}`);
      if (overrides.deleted("word", word.id) || overrides.protects("sense", senseId)) continue;
      const existing = await tx.wordSense.findUnique({ where: { id: senseId } });
      if (existing && (existing.wordId !== word.id || existing.source !== "wiktionary")) {
        throw new Error(`Wiktionary sense ID conflicts with another row: ${senseId}`);
      }
      let ordinal = existing?.ordinal;
      if (ordinal === undefined) {
        const occupied = new Set((await tx.wordSense.findMany({
          where: { wordId: word.id },
          select: { ordinal: true },
        })).map((sense) => sense.ordinal));
        ordinal = 1;
        while (occupied.has(ordinal)) ordinal++;
      }
      await tx.wordSense.upsert({
        where: { id: senseId },
        create: {
          id: senseId,
          wordId: word.id,
          ordinal,
          pos: fact.types.join(","),
          meaningEn: (fact.meaningEn ?? []).join("; "),
          meaningVi: null,
          source: "wiktionary",
          sourceRef: fact.revisionUrl,
        },
        update: {
          pos: fact.types.join(","),
          meaningEn: (fact.meaningEn ?? []).join("; "),
          meaningVi: null,
          source: "wiktionary",
          sourceRef: fact.revisionUrl,
        },
      });
      importedWordSenses++;
    }
    for (const relation of wiktionaryRelations) {
      if (overrides.deleted("word", relation.wordId) || overrides.deleted("word", relation.relatedWordId)
        || overrides.protects("relation", relationKey(relation.wordId, "SYNONYM", relation.relatedWordId))) continue;
      await tx.wordRelation.upsert({
        where: {
          wordId_kind_relatedWordId: {
            wordId: relation.wordId,
            kind: "SYNONYM",
            relatedWordId: relation.relatedWordId,
          },
        },
        create: {
          wordId: relation.wordId,
          relatedWordId: relation.relatedWordId,
          kind: "SYNONYM",
          source: "wiktionary",
          sourceRef: relation.sourceRef,
        },
        update: { source: "wiktionary", sourceRef: relation.sourceRef },
      });
    }
    const reassigned = terms.filter(({ id }) => overrides.protects("term", id));
    const upstreamTerms = terms.filter(({ id }) => !overrides.protects("term", id));
    for (let i = 0; i < upstreamTerms.length; i += BATCH) {
      await tx.$executeRawUnsafe(
        `INSERT INTO hsk_term (id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys)
         SELECT id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, word_id text, level smallint, level_label text, simplified_raw text, traditional_raw text, pinyin_raw text, pos text, web_no int, variants jsonb, cedict_keys text[])
         ON CONFLICT (id) DO UPDATE SET word_id = EXCLUDED.word_id, level = EXCLUDED.level, level_label = EXCLUDED.level_label, simplified_raw = EXCLUDED.simplified_raw, traditional_raw = EXCLUDED.traditional_raw, pinyin_raw = EXCLUDED.pinyin_raw, pos = EXCLUDED.pos, web_no = EXCLUDED.web_no, variants = EXCLUDED.variants, cedict_keys = EXCLUDED.cedict_keys`,
        JSON.stringify(upstreamTerms.slice(i, i + BATCH)),
      );
    }
    if (reassigned.length) {
      const current = await tx.hskTerm.findMany({
        where: { id: { in: reassigned.map(({ id }) => id) } },
        select: { wordId: true },
      });
      await syncDictionaryHskLevels(tx, [...new Set([
        ...reassigned.map(({ word_id }) => word_id),
        ...current.map(({ wordId }) => wordId),
      ])]);
    }
    const importExamples = tatoeba.rows.filter(({ id, wordId }) =>
      !overrides.deleted("word", wordId) && !overrides.protects("example", id));
    const conflictingExample = await tx.example.findFirst({
      where: {
        id: { in: importExamples.map((example) => example.id) },
        source: { notIn: ["tatoeba", "tatoeba-via-en"] },
      },
      select: { id: true },
    });
    if (conflictingExample) throw new Error(`Tatoeba example ID conflicts with another source: ${conflictingExample.id}`);
    const tatoebaRecords = importExamples.map((example) => ({
      id: example.id,
      word_id: example.wordId,
      text_zh: example.textZh,
      pinyin: example.pinyin,
      translation_en: example.translationEn,
      translation_vi: example.translationVi,
      source: example.source,
      source_ref: example.sourceRef,
      sense_id: example.senseId,
    }));
    for (let i = 0; i < tatoebaRecords.length; i += BATCH) {
      await tx.$executeRawUnsafe(
        `INSERT INTO example (id, word_id, text_zh, pinyin, translation_en, translation_vi, source, source_ref, sense_id)
         SELECT id, word_id, text_zh, pinyin, translation_en, translation_vi, source, source_ref, sense_id
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, word_id text, text_zh text, pinyin text, translation_en text, translation_vi text, source text, source_ref text, sense_id text)
         ON CONFLICT (id) DO UPDATE SET word_id = EXCLUDED.word_id, text_zh = EXCLUDED.text_zh, pinyin = EXCLUDED.pinyin, translation_en = EXCLUDED.translation_en, translation_vi = EXCLUDED.translation_vi, source = EXCLUDED.source, source_ref = EXCLUDED.source_ref, sense_id = EXCLUDED.sense_id
         WHERE example.source IN ('tatoeba', 'tatoeba-via-en')
           AND (example.word_id, example.text_zh, example.pinyin, example.translation_en, example.translation_vi, example.source, example.source_ref, example.sense_id)
           IS DISTINCT FROM (EXCLUDED.word_id, EXCLUDED.text_zh, EXCLUDED.pinyin, EXCLUDED.translation_en, EXCLUDED.translation_vi, EXCLUDED.source, EXCLUDED.source_ref, EXCLUDED.sense_id)`,
        JSON.stringify(tatoebaRecords.slice(i, i + BATCH)),
      );
    }
    await tx.example.deleteMany({
      where: {
        source: { in: ["tatoeba", "tatoeba-via-en"] },
        id: { notIn: tatoeba.rows.map((example) => example.id) },
        NOT: { id: { in: (await tx.dictionaryOverride.findMany({
          where: { entity: "example", deleted: false }, select: { key: true },
        })).map(({ key }) => key) } },
      },
    });
    return importedWordSenses;
  }, { timeout: 120_000, maxWait: 10_000 });

  const dbLevels = await prisma.hskTerm.groupBy({ by: ["levelLabel"], _count: true });
  const dbCount = Object.fromEntries(dbLevels.map((l) => [l.levelLabel, l._count]));
  const wordCount = await prisma.word.count();
  const viCount = await prisma.word.count({ where: { NOT: { meaningVi: { isEmpty: true } } } });
  const hskWordsNoVi = await prisma.hskTerm.count({ where: { word: { meaningVi: { isEmpty: true } } } });
  const exampleCount = await prisma.example.count();
  const relationCount = await prisma.wordRelation.count();
  const senseCount = await prisma.wordSense.count();
  const categorizedNullLevelCount = await prisma.word.count({
    where: { hskLevel: null, pos: { isEmpty: false } },
  });
  const eligibleWordTypeRows = await prisma.$queryRaw<Array<{ type: string; count: bigint }>>`
    SELECT item.type, count(DISTINCT w.id) AS count
    FROM word AS w
    CROSS JOIN LATERAL unnest(w.pos) AS item(type)
    WHERE w.hsk_level IS NULL
    GROUP BY item.type
  `;
  const eligibleWordTypeCounts = new Map(eligibleWordTypeRows.map((row) => [row.type, Number(row.count)]));
  const samples = (values: Set<string>) => [...values].sort().slice(0, 3);
  const wordTypeCounts = Object.fromEntries(CANONICAL_WORD_TYPE_ORDER.map((type) => {
    const stats = typeStats[type]!;
    const eligible = eligibleWordTypeCounts.get(type) ?? 0;
    const tier = TIER_ONE_WORD_TYPES.includes(type as (typeof TIER_ONE_WORD_TYPES)[number])
      ? "tier-1"
      : TIER_TWO_WORD_TYPES.includes(type as (typeof TIER_TWO_WORD_TYPES)[number])
        ? "tier-2"
        : "display-only";
    return [type, {
      exactSourceCandidates: stats.exactSourceKeys.size,
      exactSourceCandidateIds: stats.exactSourceCandidateIds.size,
      exactSourceKeys: samples(stats.exactSourceKeys),
      sourceCandidates: {
        cedict: { count: stats.cedictKeys.size, sampleKeys: samples(stats.cedictKeys) },
        cvdictExact: { count: stats.cvdictExactKeys.size, sampleKeys: samples(stats.cvdictExactKeys) },
        cvdictFallback: { count: stats.cvdictFallbackKeys.size, sampleKeys: samples(stats.cvdictFallbackKeys) },
        wiktionary: { count: stats.wiktionaryKeys.size, sampleKeys: samples(stats.wiktionaryKeys) },
      },
      newlyCategorizedExistingNullLevelIds: stats.newlyCategorizedIds.size,
      newIds: {
        cvdict: stats.newCvdictIds.size,
        cvdictSampleKeys: samples(stats.newCvdictKeys),
        wiktionary: stats.newWiktionaryIds.size,
        wiktionarySampleKeys: samples(stats.newWiktionaryKeys),
        total: stats.newCvdictIds.size + stats.newWiktionaryIds.size,
      },
      distinctEligibleIds: eligible,
      skippedHskCandidates: stats.skippedHskKeys.size,
      skippedHskSampleKeys: samples(stats.skippedHskKeys),
      skippedNonHanCandidates: stats.skippedNonHanKeys.size,
      skippedNonHanSampleKeys: samples(stats.skippedNonHanKeys),
      skippedAmbiguousCandidates: stats.skippedAmbiguousKeys.size,
      skippedAmbiguousSampleKeys: samples(stats.skippedAmbiguousKeys),
      skippedCollisionCandidates: stats.skippedCollisionKeys.size,
      skippedCollisionSampleKeys: samples(stats.skippedCollisionKeys),
      skippedRequirementsCandidates: stats.skippedRequirementsKeys.size,
      skippedRequirementsSampleKeys: samples(stats.skippedRequirementsKeys),
      tier,
      tier2TabEligible: tier === "tier-2" ? eligible >= WORD_TYPE_THRESHOLD : null,
    }];
  })) as Record<CanonicalWordType, WordTypeMetric>;
  const wordTypeRuleHits = EVIDENCE_RULE_KEYS.map((rule) => {
    const keys = ruleHitKeys.get(rule) ?? new Set<string>();
    return { rule, count: keys.size, sampleKeys: samples(keys) };
  });
  const hskPosRows = await prisma.$queryRaw<Array<{ code: string; count: bigint }>>`
    SELECT item.code, count(DISTINCT w.id) AS count
    FROM word AS w
    CROSS JOIN LATERAL unnest(w.pos) AS item(code)
    WHERE w.hsk_level IS NOT NULL
    GROUP BY item.code
  `;
  const hskPosCounts = Object.fromEntries(hskPosRows.map((row) => [row.code, Number(row.count)]));
  const wordTypeLines = CANONICAL_WORD_TYPE_ORDER.map((type) => {
    const counts = wordTypeCounts[type]!;
    const tier2 = counts.tier === "tier-2" ? (counts.tier2TabEligible ? "yes" : "no") : "—";
    return `| ${type} | ${counts.exactSourceCandidates} | ${counts.newlyCategorizedExistingNullLevelIds} | ${counts.newIds.cvdict} / ${counts.newIds.wiktionary} (${counts.newIds.total}) | ${counts.distinctEligibleIds} | ${counts.skippedHskCandidates} | ${counts.skippedNonHanCandidates} | ${counts.skippedAmbiguousCandidates} | ${counts.skippedCollisionCandidates} | ${tier2} |`;
  }).join("\n");
  const sourceCandidateLines = CANONICAL_WORD_TYPE_ORDER.map((type) => {
    const source = wordTypeCounts[type]!.sourceCandidates;
    const format = (item: { count: number; sampleKeys: string[] }) => `${item.count}: ${item.sampleKeys.join(", ") || "—"}`;
    return `| ${type} | ${format(source.cedict)} | ${format(source.cvdictExact)} | ${format(source.cvdictFallback)} | ${format(source.wiktionary)} |`;
  }).join("\n");
  const ruleHitLines = wordTypeRuleHits
    .map(({ rule, count, sampleKeys }) => `| ${rule} | ${count} | ${sampleKeys.join(", ") || "—"} |`)
    .join("\n");
  const hskPosLines = Object.entries(hskPosCounts)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([code, count]) => `| ${code} | ${count} |`)
    .join("\n");
  const wiktionaryFactLines = wiktionary.entries
    .map((fact) => `| \`${fact.key}\` | ${fact.revisionId} | [revision](${fact.revisionUrl}) |`)
    .join("\n");
  const newCvdictCount = new Set(CANONICAL_WORD_TYPE_ORDER.flatMap((type) => [...typeStats[type]!.newCvdictIds])).size;
  const newWiktionaryCount = new Set(CANONICAL_WORD_TYPE_ORDER.flatMap((type) => [...typeStats[type]!.newWiktionaryIds])).size;
  const hskWithExamples = Object.values(hskWordsWithExamples).reduce((sum, band) => sum + band.withExamples, 0);
  const hskBandLines = Object.entries(hskWordsWithExamples)
    .map(([band, counts]) => `| ${band} | ${counts.withExamples} | ${counts.total} |`)
    .join("\n");

  let ok = true;
  const levelLines = Object.keys(EXPECTED).map((label) => {
    const match = perLevel[label] === EXPECTED[label] && dbCount[label] === EXPECTED[label];
    if (!match) ok = false;
    return `| ${label} | ${EXPECTED[label]} | ${perLevel[label] ?? 0} | ${dbCount[label] ?? 0} | ${match ? "ok" : "MISMATCH"} |`;
  });
  const total = Object.values(dbCount).reduce((a, b) => a + b, 0);

  const log = `# Import log

Generated by \`scripts/import-hsk.ts\`. Do not edit by hand.

## Sources

| Source | Version | Licence |
|---|---|---|
| HSK 3.0 list, \`ivankra/hsk30\` \`hsk30.csv\` | commit \`${HSK_COMMIT}\` | MIT (data from the PRC Ministry of Education list) |
| CC-CEDICT (MDBG export) | ${cedict.date} | CC BY-SA 4.0 |
| CVDICT, \`ph0ngp/CVDICT\` | commit \`${CVDICT_COMMIT}\` | CC BY-SA 4.0 |
| English Wiktionary word-type facts | \`data/sources/word-types-wiktionary.json\`, retrieved ${wiktionary.retrieved} | ${wiktionary.license} |
| Tatoeba Mandarin examples and human translations | ${tatoebaDate} | CC BY 2.0 FR |

## Bundled Hán-Việt readings

- Source: \`ph0ngp/hanviet-pinyin-wordlist\`, \`data/sources/hanviet.csv\`, commit \`b9923df92c8b55f013001390e37cddd35e986dc1\`.
- Licence: MIT, © 2024 Phong Phan. The upstream author says the compilation draws on \`hvdic.thivien.net\`, Thiều Chửu, Đặng Thế Kiệt and other sources; this is the repository author's licence and does not independently establish the underlying sources' rights.
- The generated JSON keeps a star or exact-pinyin row only when it has one reading. A tone-less fallback is kept only when every contributing row has one reading and they all agree. Missing or ambiguous characters yield no whole-word reading.
- Generated by \`pnpm data:hanviet\`; bundled in the application and not imported into the database.

## HSK terms per level

| Level | Expected (source) | In file | In database | Check |
|---|---|---|---|---|
${levelLines.join("\n")}
| Total | 11092 | ${hsk.length} | ${total} | ${total === 11092 && hsk.length === 11092 ? "ok" : "MISMATCH"} |

## Dictionary

- Dictionary entries: ${baseWordCount} before word types → ${wordCount} after (CC-CEDICT ${cedict.entries.size}, HSK-only ${noMeaning.length}, new CVDICT ${newCvdictCount}, new Wiktionary ${newWiktionaryCount})
- Entries with a Vietnamese meaning: ${baseWordsWithViCount} before → ${viCount} after
- HSK terms whose entry has no Vietnamese meaning: ${hskWordsNoVi}
- Example rows: ${baselineExampleCount} before → ${exampleCount} after; word-type sources seed 0 examples
- WordSense rows: ${baselineSenseCount} before → ${senseCount} after; imported Wiktionary senses: ${importedWordSenses}
- WordRelation rows: ${baselineRelationCount} before → ${relationCount} after; imported Wiktionary relations: ${wiktionaryRelations.length}
- Imports are restart-safe: deterministic word, term, example, sense and relation IDs are upserted in batches; a partial run may be incomplete until rerun, and rerunning fills or refreshes importer-owned rows without duplicating them or deleting unrelated rows.

## Word types

- Null-level words with any POS: ${baselineNullLevelTypedCount} before → ${categorizedNullLevelCount} after.
- Null-level POS arrays use this order: \`${CANONICAL_WORD_TYPE_ORDER.join(", ")}\`.
- Tier 1 tabs are always shown: ${TIER_ONE_WORD_TYPES.join(", ")}.
- Tier 2 threshold: ${WORD_TYPE_THRESHOLD}; each tab is shown only when its eligible null-level count meets the threshold.
- Type evidence and CVDICT-only insertions require at least one Han character; non-Han candidates are reported per type. Evidence-rule hit totals count raw predicate matches before this eligibility filter.
- New CVDICT and Wiktionary IDs are counted by source; skipped candidates missing a required source reading or Vietnamese gloss are reported separately from HSK, non-Han, ambiguity, and collision skips.

| Type | Exact-source candidates | Newly categorized existing null-level IDs | New IDs (CVDICT / Wiktionary / total) | Distinct eligible IDs | Skipped HSK | Skipped non-Han | Skipped ambiguous | Skipped collisions | Tier 2 tab |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
${wordTypeLines}

### Candidate source matches (count; up to three raw keys)

| Type | CC-CEDICT exact | CVDICT exact | CVDICT unique fallback | Wiktionary facts |
|---|---|---|---|---|
${sourceCandidateLines}

### Evidence-rule hits (distinct source keys; up to three samples)

| Rule | Hits | Sample keys |
|---|---:|---|
${ruleHitLines}

### HSK POS storage counts and display mapping

HSK POS arrays remain raw HSK codes and are not mixed with canonical keys.

| Stored HSK code | Words |
|---|---:|
${hskPosLines}

| HSK code | Display/canonical label | Browse type |
|---|---|---|
| N | noun | — |
| V | verb | — |
| Adj | adjective | — |
| Adv | adverb | adverb |
| M | measure word | classifier |
| Conj | conjunction | conjunction |
| Pron | pronoun | — |
| Prep | preposition | preposition |
| Aux (AUX) | particle | particle |
| Num | numeral | — |
| Suffix | suffix | — |
| Intj (INTJ) | interjection | interjection |
| Prefix (PREFIX) | prefix | — |
| Phonetic (PHONETIC) | onomatopoeia | onomatopoeia |
| CL | classifier | classifier |

### Pinned Wiktionary revisions

| Key | Revision | Source |
|---|---:|---|
${wiktionaryFactLines}

## Tatoeba examples

- Selected Mandarin sentences: ${tatoeba.sentences} (${tatoeba.direct} direct cmn→vie, ${tatoeba.viaEnglish} via cmn→eng→vie).
- Pinyin alignment: ${tatoeba.alignedSentences} aligned; ${tatoeba.fallbackSentences} use run-based fallback.
- Words with examples: ${tatoeba.wordsWithExamples}; HSK words with examples: ${hskWithExamples}.
- Attachments: ${tatoeba.attachmentsBeforeCap} before the per-word cap, ${tatoeba.attachmentsAfterCap} after the cap of 10.
- Matching-word ties use ascending word ID order for deterministic TypeScript results; source-file-order prototype assignments can differ.

| HSK band | Words with examples | Words in band |
|---|---:|---:|
${hskBandLines}

- Sentence/translation attribution and source export hashes: \`data/sources/tatoeba/SOURCE.md\`.
- Licence: CC BY 2.0 FR.

## HSK terms without a CC-CEDICT entry (${noMeaning.length})

Imported without meanings.

${noMeaning.map((l) => `- ${l}`).join("\n")}

## Import discrepancies (${discrepancies.length})

${discrepancies.map((l) => `- ${l}`).join("\n")}
`;
  writeFileSync(path.join(__dirname, "..", "docs", "import-log.md"), log);
  await prisma.importRun.create({
    data: {
      startedAt,
      finishedAt: new Date(),
      hskCommit: HSK_COMMIT,
      cedictDate: cedict.date,
      counts: {
        hskPerLevel: dbCount,
        words: wordCount,
        wordsBeforeWordTypes: baseWordCount,
        nullLevelTypedWordsBeforeWordTypes: baselineNullLevelTypedCount,
        nullLevelTypedWordsAfterWordTypes: categorizedNullLevelCount,
        wordsWithVi: viCount,
        wordsWithViBeforeWordTypes: baseWordsWithViCount,
        examples: exampleCount,
        examplesBeforeWordTypes: baselineExampleCount,
        wordSenses: senseCount,
        wordSensesBeforeWordTypes: baselineSenseCount,
        wordRelations: relationCount,
        wordRelationsBeforeWordTypes: baselineRelationCount,
        importedWordSenses,
        importedWordRelations: wiktionaryRelations.length,
        hskPosCodes: hskPosCounts,
        wordTypes: {
          canonicalOrder: CANONICAL_WORD_TYPE_ORDER,
          tierOne: TIER_ONE_WORD_TYPES,
          tierTwo: TIER_TWO_WORD_TYPES,
          tierTwoThreshold: WORD_TYPE_THRESHOLD,
          perType: wordTypeCounts,
          ruleHits: wordTypeRuleHits,
          newIdsBySource: {
            cvdict: newCvdictCount,
            wiktionary: newWiktionaryCount,
          },
        },
        tatoeba: {
          sentences: tatoeba.sentences,
          direct: tatoeba.direct,
          viaEnglish: tatoeba.viaEnglish,
          alignedSentences: tatoeba.alignedSentences,
          fallbackSentences: tatoeba.fallbackSentences,
          attachmentsBeforeCap: tatoeba.attachmentsBeforeCap,
          attachmentsAfterCap: tatoeba.attachmentsAfterCap,
          wordsWithExamples: tatoeba.wordsWithExamples,
          hskWordsWithExamples: hskWithExamples,
          hskWordsByBand: hskWordsWithExamples,
        },
      },
      discrepancies,
    },
  });
  console.log(`HSK terms per level: ${JSON.stringify(dbCount)} total ${total}; words ${wordCount}; with vi ${viCount}`);
  console.log(`Word types: ${JSON.stringify(wordTypeCounts)}`);
  console.log(`Tatoeba sentences ${tatoeba.sentences} (${tatoeba.direct} direct); words ${tatoeba.wordsWithExamples}; attachments ${tatoeba.attachmentsBeforeCap} before cap, ${tatoeba.attachmentsAfterCap} after cap; HSK ${hskWithExamples}`);
  await prisma.$disconnect();
  if (!ok || total !== 11092) {
    console.error("Row counts do not match the source.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
