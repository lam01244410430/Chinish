#!/usr/bin/env bash
# Downloads the official HSK papers listed in data/official-papers.json from chinesetest.cn and lays them out
# under data/official/<paper id>/ as page-NN.png (question pages), after-NN.png (transcript and key) and audio.mp3.
# The files are copyrighted by CTI (Source: www.chinesetest.cn) and are not committed to this repository.
# audio.mp3 is written last: the app treats a paper as installed once it is there.
# Needs: curl, unzip, unar, pdftoppm (poppler-utils).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${OFFICIAL_PAPERS_DIR:-data/official}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/official-papers.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

pages() { # pdf, first page, last page, output prefix
  pdftoppm -r 110 -png -f "$2" -l "$3" "$1" "$TMP/render"
  local i=1
  for f in $(ls "$TMP"/render-*.png 2>/dev/null | sort -V); do mv "$f" "$4-$(printf %02d $i).png"; i=$((i + 1)); done
}

codes=(H10901 H20901 H31001 H41001 H51001 H61001)
questionPages=($(node -e 'for (const p of require("./data/official-papers.json")) console.log(p.pages)'))
zh=(一 二 三 四 五 六)

for level in 1 2 3 4 5 6; do
  code=${codes[$((level - 1))]}
  dir="$OUT/hsk2-$level"; mkdir -p "$dir"
  if [ ! -f "$dir/audio.mp3" ]; then
    base="https://www.chinesetest.cn/userfiles/file/HSK/level$level/$code"
    curl -fsSL -o "$TMP/$code.pdf" "$base.pdf"
    curl -fsSL -o "$TMP/$code.rar" "$base.rar"
    n=${questionPages[$((level - 1))]}
    pages "$TMP/$code.pdf" 1 "$n" "$dir/page"
    pages "$TMP/$code.pdf" $((n + 1)) 999 "$dir/after"
    unar -q -f -o "$TMP/$code" "$TMP/$code.rar"
    mv "$(find "$TMP/$code" -name '*.mp3' | head -1)" "$dir/audio.mp3"
  fi
done

if [ ! -f "$OUT/hsk3-6/audio.mp3" ]; then
  curl -fsSL -o "$TMP/HSK3.0.zip" "https://hsk-sample-1409982902.cos.ap-beijing.myqcloud.com/HSK3.0.zip"
  unzip -qo -O UTF-8 "$TMP/HSK3.0.zip" 'HSK/*' -d "$TMP/hsk3"
  for level in 1 2 3 4 5 6; do
    name="HSK（${zh[$((level - 1))]}级）样卷"
    dir="$OUT/hsk3-$level"; mkdir -p "$dir"
    pages "$TMP/hsk3/HSK/$name.pdf" 1 999 "$dir/page"
    pages "$TMP/hsk3/HSK/${name}答案.pdf" 1 999 "$dir/after"
    cp "$TMP/hsk3/HSK/音频/$name.mp3" "$dir/audio.mp3"
  done
fi
du -sh "$OUT"
