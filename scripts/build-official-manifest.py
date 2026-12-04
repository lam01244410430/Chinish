"""Builds data/official-papers.json from the official files fetched by scripts/fetch-official-papers.sh.

Maintainer tool, run once per new paper: python3 scripts/build-official-manifest.py <download dir>
Needs pymupdf and ffprobe. The app itself only reads the committed JSON.
"""
import json, math, re, subprocess, sys
from pathlib import Path
import pymupdf

SRC = Path(sys.argv[1])
ZH = "一二三四五六"
KINDS = {"听": "listening", "阅": "reading", "书": "writing", "写": "writing"}
FILL = {1: 3, 2: 3, 3: 5, 4: 5, 5: 5, 6: 5}  # minutes given to fill in the answer sheet after listening
RESOURCE_PAGE = "https://www.chinesetest.cn/godownload.do"
# The published key of the HSK 3.0 level 2 sample numbers the writing answers 54-63, the paper numbers the
# questions 51-60. The pinyin printed with questions 56-60 (de, kě, hǎo, xué, xǐ) matches key 59-63 (的 可 好 学 洗).
KEY_SHIFT = {("hsk3-2", "writing"): -3}
HSK3_ZIP = "https://hsk-sample-1409982902.cos.ap-beijing.myqcloud.com/HSK3.0.zip"


def text(pdf, pages=None):
    doc = pymupdf.open(pdf)
    return [doc[i].get_text() for i in (pages or range(doc.page_count))]


def minutes(mp3):
    out = subprocess.run(["ffprobe", "-v", "0", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp3)], capture_output=True, text=True)
    return float(out.stdout) / 60


def parse_key(body):
    """Answer key text -> [(kind, part, number, value)]"""
    rows, kind, part = [], None, 0
    for line in body.splitlines():
        line = line.strip()
        head = re.match(r"^[一二三]、\s*(.)", line)
        if head and head.group(1) in KINDS:
            kind, part = KINDS[head.group(1)], 0
            continue
        if re.match(r"^第.部分", line):
            part += 1
            continue
        if kind is None:
            continue
        if rows and not re.match(r"\d|（", line) and line and rows[-1][0] == kind and not re.search(r"[。？！）A-G√×]$", rows[-1][3]):
            rows[-1] = (*rows[-1][:3], rows[-1][3] + line)  # a long reference answer wraps onto the next line
            continue
        for m in re.finditer(r"(?<![\d\w])(\d{1,3})[．.]\s*(.+?)(?=\s+\d{1,3}[．.]|$)", line):
            rows.append((kind, max(part, 1), int(m.group(1)), m.group(2).strip()))
    return rows


def question(value, letters):
    if value in ("√", "×"):
        return {"t": "tf", "key": "T" if value == "√" else "F"}
    if re.fullmatch(r"[A-G]", value):
        return {"t": "choice", "letters": letters, "key": value}
    if re.fullmatch(r"[A-C]{3}", value):  # put three sentences in order
        return {"t": "order", "key": value}
    if re.fullmatch(r"[\u4e00-\u9fff]", value):  # write one character
        return {"t": "char", "key": value}
    return {"t": "text"} if value == "（略）" else {"t": "text", "ref": value}


def build(pid, standard, level, title, pdf, key_text, question_pages, after_pages, audio, cover, source):
    rows = [(k, p, n + KEY_SHIFT.get((pid, k), 0), v) for k, p, n, v in parse_key(key_text)]
    spec = re.findall(r"(听力|阅读|书写|写作)（(\d+) *题，约?(\d+) *分钟）", cover.replace("\n", ""))
    sections, number = [], 0
    for name, count, mins in spec:
        kind, count, mins = KINDS[name[0]], int(count), int(mins)
        items = []
        mine = {n: (p, v) for k, p, n, v in rows if k == kind}
        parts = {}
        for n, (p, v) in mine.items():
            if re.fullmatch(r"[A-G]", v):
                parts[p] = max(parts.get(p, "C" if level <= 3 else "D"), v)
        for n in range(number + 1, number + count + 1):
            if n in mine:
                p, v = mine[n]
                base = "C" if level <= 3 else "D"
                # Parts with a shared option list offer at least A-E at levels 5-6 and A-F below.
                top = parts.get(p, base)
                shared = max(top, "E" if level >= 5 else "F")
                letters = "ABCDEFG"[: "ABCDEFG".index(shared if top > base else base) + 1]
                items.append({"n": n, **question(v, letters)})
            else:
                items.append({"n": n, "t": "text"})  # no reference answer published
        number += count
        if kind == "listening":
            # The recording runs longer than the nominal time; candidates then get time to fill in the sheet.
            mins = math.ceil(minutes(audio)) + FILL[level]
        sections.append({"kind": kind, "minutes": mins, "items": items})
    assert all(n <= number for _, _, n, _ in rows), pid
    assert len({n for _, _, n, _ in rows}) == len(rows), pid
    return {
        "id": pid, "standard": standard, "level": level, "title": title, "source": source,
        "pages": question_pages, "afterPages": after_pages, "sections": sections,
    }


papers = []
codes = ["H10901", "H20901", "H31001", "H41001", "H51001", "H61001"]
for level, code in enumerate(codes, 1):
    pdf = SRC / "h2" / f"{code}.pdf"
    pages = text(pdf)
    first_after = next(i for i, t in enumerate(pages) if "卷听力材料" in t[:120])
    key_from = next(i for i, t in enumerate(pages) if "卷答案" in t[:120])
    papers.append(build(
        f"hsk2-{level}", "2.0", level, f"新汉语水平考试 HSK（{ZH[level - 1]}级）{code}", pdf, "\n".join(pages[key_from:]),
        first_after, len(pages) - first_after, SRC / "h2" / "x" / f"{code}.mp3", pages[0],
        {"page": RESOURCE_PAGE, "pdf": f"https://www.chinesetest.cn/userfiles/file/HSK/level{level}/{code}.pdf",
         "audio": f"https://www.chinesetest.cn/userfiles/file/HSK/level{level}/{code}.rar"},
    ))
for level in range(1, 7):
    name = f"HSK（{ZH[level - 1]}级）样卷"
    pdf = SRC / "h3" / "HSK" / f"{name}.pdf"
    pages, key = text(pdf), text(SRC / "h3" / "HSK" / f"{name}答案.pdf")
    papers.append(build(
        f"hsk3-{level}", "3.0", level, f"中文水平考试 {name}", pdf, "\n".join(key), len(pages), len(key),
        SRC / "h3" / "HSK" / "音频" / f"{name}.mp3", pages[0],
        {"page": "https://www.chinesetest.cn/news/51336724?lang=cn", "zip": HSK3_ZIP, "pdf": f"HSK/{name}.pdf",
         "key": f"HSK/{name}答案.pdf", "audio": f"HSK/音频/{name}.mp3"},
    ))

out = Path(__file__).resolve().parent.parent / "data" / "official-papers.json"
out.write_text(json.dumps(papers, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
for p in papers:
    print(p["id"], p["pages"], p["afterPages"], [(s["kind"], s["minutes"], len(s["items"]), "".join(sorted({q["t"][0] for q in s["items"]})), sum("key" in q for q in s["items"])) for s in p["sections"]])
