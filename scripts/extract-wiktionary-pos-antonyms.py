#!/usr/bin/env python3
"""Extract POS + antonyms for Chinish headwords from a kaikki.org wiktextract
Chinese JSONL stream (English Wiktionary, CC BY-SA 4.0).

Usage:
  curl -s https://kaikki.org/dictionary/Chinese/kaikki.org-dictionary-Chinese.jsonl \
    | python3 scripts/extract-wiktionary-pos-antonyms.py \
        --words words.tsv --out data/sources/wiktionary-pos-antonyms.json.gz \
        --report /tmp/wiktionary-report.json

words.tsv columns: id, simplified, traditional, pinyin_numbered, pos_csv
(export from the dictionary DB; see docs/wiktionary-pos-antonyms.md).

Matching: exact hanzi only. The entry headword is matched against both
simplified and traditional spellings; non-alternative Simplified-Chinese /
Traditional-Chinese forms are matched against the corresponding script.
When a spelling matches several dictionary rows (homographs), the entry is
only applied to rows whose numbered pinyin equals the entry's Standard
Mandarin pinyin; otherwise the entry is skipped as ambiguous.
"""
import argparse
import collections
import gzip
import json
import re
import sys
import unicodedata

POS_MAP = {
    "noun": "noun",
    "verb": "verb",
    "adj": "adjective",
    "adv": "adverb",
    "pron": "pronoun",
    "prep": "preposition",
    "conj": "conjunction",
    "intj": "interjection",
    "particle": "particle",
    "num": "numeral",
    "classifier": "classifier",
    "prefix": "prefix",
    "suffix": "suffix",
    "idiom": "idiom",
    "proverb": "proverb",
    "onomatopoeia": "onomatopoeia",
}

# Existing DB POS values (HSK codes + canonical) normalised for comparison.
EXISTING_POS_MAP = {
    "n": "noun", "v": "verb", "adj": "adjective", "adv": "adverb",
    "pron": "pronoun", "prep": "preposition", "conj": "conjunction",
    "intj": "interjection", "int": "interjection", "aux": "particle",
    "num": "numeral", "m": "classifier", "cl": "classifier",
    "phonetic": "onomatopoeia",
}

TONE_MARKS = {"\u0304": "1", "\u0301": "2", "\u030c": "3", "\u0300": "4"}


def syllable_to_numbered(syllable):
    decomposed = unicodedata.normalize("NFD", syllable.lower())
    tone = "5"
    letters = []
    for ch in decomposed:
        if ch in TONE_MARKS:
            tone = TONE_MARKS[ch]
        elif ch == "\u0308":  # diaeresis: ü -> u:
            letters.append(":")
        elif unicodedata.category(ch) == "Mn":
            continue
        else:
            letters.append(ch)
    base = "".join(letters).replace("u:", "u:").strip("-")
    if not re.fullmatch(r"[a-z:]+", base):
        return None
    return base + tone


def entry_pinyin_numbered(entry):
    """Standard Mandarin pinyin from sounds, as concatenated numbered form."""
    candidates = []
    for sound in entry.get("sounds", []):
        pron = sound.get("zh_pron")
        tags = sound.get("tags", [])
        if not pron or "Pinyin" not in tags or "Mandarin" not in tags:
            continue
        score = 0
        if "Standard" in tags:
            score += 2
        if any(t not in ("Mandarin", "Standard", "Pinyin") for t in tags):
            score -= 1
        candidates.append((score, pron))
    if not candidates:
        return None
    candidates.sort(key=lambda c: -c[0])
    pron = candidates[0][1].split("(")[0].strip()
    parts = re.split(r"[\s'\-]+", pron)
    numbered = []
    for part in parts:
        if not part:
            continue
        converted = syllable_to_numbered(part)
        if converted is None:
            return None
        numbered.append(converted)
    return "".join(numbered) or None


def normalize_db_pinyin(pinyin):
    return re.sub(r"[\s\-]", "", pinyin.lower())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--words", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--report", required=True)
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--retrieved", required=True)
    args = parser.parse_args()

    rows = {}
    by_simp = collections.defaultdict(list)
    by_trad = collections.defaultdict(list)
    with open(args.words, encoding="utf-8") as fh:
        for line in fh:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            row_id, simp, trad, pinyin = parts[:4]
            pos_csv = parts[4] if len(parts) > 4 else ""
            existing = [
                EXISTING_POS_MAP.get(p.strip().lower(), p.strip().lower())
                for p in pos_csv.split(",") if p.strip()
            ]
            row = {
                "id": row_id, "simp": simp, "trad": trad,
                "pinyin": pinyin, "existing_pos": existing,
                "key": f"{trad}|{simp}[{pinyin}]",
            }
            rows[row_id] = row
            by_simp[simp].append(row)
            by_trad[trad].append(row)

    stats = collections.Counter()
    unmapped_pos = collections.Counter()
    derived_pos = {}          # row_id -> ordered [pos]
    raw_antonyms = []         # (source_row_id, antonym_spelling, mapped_pos)
    matched_row_ids = set()

    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            stats["json_errors"] += 1
            continue
        if entry.get("lang_code") != "zh":
            continue
        stats["entries_total"] += 1
        word = entry.get("word", "")
        simp_spellings = {word}
        trad_spellings = {word}
        for form in entry.get("forms", []):
            tags = form.get("tags", [])
            if "alternative" in tags:
                continue
            if "Simplified-Chinese" in tags:
                simp_spellings.add(form.get("form", ""))
            if "Traditional-Chinese" in tags:
                trad_spellings.add(form.get("form", ""))
        matched = {}
        for spelling in simp_spellings:
            for row in by_simp.get(spelling, []):
                matched[row["id"]] = row
        for spelling in trad_spellings:
            for row in by_trad.get(spelling, []):
                matched[row["id"]] = row
        if not matched:
            continue
        stats["entries_matched_spelling"] += 1
        matched_rows = list(matched.values())
        if len(matched_rows) > 1:
            pinyin = entry_pinyin_numbered(entry)
            filtered = [
                r for r in matched_rows
                if pinyin and normalize_db_pinyin(r["pinyin"]) == pinyin
            ]
            if not filtered:
                stats["entries_skipped_ambiguous"] += 1
                continue
            stats["entries_disambiguated_by_pinyin"] += 1
            matched_rows = filtered
        raw_pos = entry.get("pos", "")
        mapped_pos = POS_MAP.get(raw_pos)
        if mapped_pos is None:
            unmapped_pos[raw_pos] += 1
            stats["entries_unmapped_pos"] += 1
        for row in matched_rows:
            matched_row_ids.add(row["id"])
            if mapped_pos:
                pos_list = derived_pos.setdefault(row["id"], [])
                if mapped_pos not in pos_list:
                    pos_list.append(mapped_pos)
        antonym_words = []
        for item in entry.get("antonyms", []) or []:
            if isinstance(item, dict) and item.get("word"):
                antonym_words.append(item["word"])
        for sense in entry.get("senses", []) or []:
            for item in sense.get("antonyms", []) or []:
                if isinstance(item, dict) and item.get("word"):
                    antonym_words.append(item["word"])
        for antonym_word in antonym_words:
            stats["antonym_refs_total"] += 1
            for row in matched_rows:
                raw_antonyms.append((row["id"], antonym_word.strip(), mapped_pos))

    # Resolve antonyms now that all derived POS are known.
    pairs = set()
    for source_id, spelling, mapped_pos in raw_antonyms:
        if not spelling or spelling == rows[source_id]["simp"] or spelling == rows[source_id]["trad"]:
            stats["antonym_refs_self_or_empty"] += 1
            continue
        candidates = {}
        for row in by_simp.get(spelling, []):
            candidates[row["id"]] = row
        for row in by_trad.get(spelling, []):
            candidates[row["id"]] = row
        if not candidates:
            stats["antonym_refs_target_missing"] += 1
            continue
        candidate_rows = [r for r in candidates.values() if r["id"] != source_id]
        if not candidate_rows:
            stats["antonym_refs_self_or_empty"] += 1
            continue
        if len(candidate_rows) > 1 and mapped_pos:
            filtered = [
                r for r in candidate_rows
                if mapped_pos in r["existing_pos"]
                or mapped_pos in derived_pos.get(r["id"], [])
            ]
            if len(filtered) == 1:
                candidate_rows = filtered
                stats["antonym_refs_disambiguated_by_pos"] += 1
            else:
                stats["antonym_refs_ambiguous"] += 1
                continue
        elif len(candidate_rows) > 1:
            stats["antonym_refs_ambiguous"] += 1
            continue
        target_id = candidate_rows[0]["id"]
        pairs.add(tuple(sorted((source_id, target_id))))

    antonyms_by_row = collections.defaultdict(list)
    for a, b in pairs:
        antonyms_by_row[a].append(rows[b]["key"])
        antonyms_by_row[b].append(rows[a]["key"])

    entries = []
    for row_id in sorted(set(derived_pos) | set(antonyms_by_row),
                         key=lambda i: rows[i]["key"]):
        entry = {"key": rows[row_id]["key"]}
        if derived_pos.get(row_id):
            entry["pos"] = derived_pos[row_id]
        if antonyms_by_row.get(row_id):
            entry["antonyms"] = sorted(antonyms_by_row[row_id])
        entries.append(entry)

    total = len(rows)
    with_existing = sum(1 for r in rows.values() if r["existing_pos"])
    gaining = sum(
        1 for row_id, pos in derived_pos.items()
        if pos and not rows[row_id]["existing_pos"]
    )
    overlap = sum(
        1 for row_id, pos in derived_pos.items()
        if pos and rows[row_id]["existing_pos"]
    )
    report = {
        "source_url": args.source_url,
        "retrieved": args.retrieved,
        "dictionary_words": total,
        "words_with_pos_before": with_existing,
        "words_gaining_pos": gaining,
        "words_with_pos_after": with_existing + gaining,
        "words_pos_overlap_existing": overlap,
        "rows_matched": len(matched_row_ids),
        "rows_with_derived_pos": len(derived_pos),
        "antonym_pairs": len(pairs),
        "words_with_antonym": len(antonyms_by_row),
        "unmapped_pos_entries": dict(unmapped_pos.most_common()),
        "stats": dict(stats),
    }
    payload = {
        "source": "English Wiktionary via kaikki.org wiktextract",
        "sourceUrl": args.source_url,
        "license": "CC BY-SA 4.0",
        "attribution": (
            "Part-of-speech and antonym facts derived from English Wiktionary "
            "(Wiktionary contributors), extracted with wiktextract via "
            "kaikki.org; reused under CC BY-SA 4.0."
        ),
        "retrieved": args.retrieved,
        "entries": entries,
    }
    with gzip.open(args.out, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
    with open(args.report, "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
