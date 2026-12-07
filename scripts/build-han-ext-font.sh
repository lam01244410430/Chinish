#!/usr/bin/env bash
# Requires fontTools and brotli for WOFF2 output; install with `pip install --user brotli`.
# Source: Plangothic Project release V2.9.5795, upstream commit 43ca26e348e62dd5de7fe68ad602ad1847948246.
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_DIR="$ROOT_DIR/src/app/fonts"
FONT_OUTPUT="$OUTPUT_DIR/chinish-han-ext.woff2"
CSS_OUTPUT="$OUTPUT_DIR/chinish-han-ext.css"
SOURCE_URL="https://github.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project/releases/download/V2.9.5795/PlangothicP1-Regular.ttf"
SOURCE_SHA256="550b5d0775b15405946b18f4843df439a51e69508d7e6778d94c1f7a53dc5ad6"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v pyftsubset >/dev/null || { echo "Install fontTools with: pip install --user fonttools" >&2; exit 1; }
python3 -c 'import brotli; import fontTools' || {
  echo "Install WOFF2 support with: pip install --user brotli" >&2
  exit 1
}

curl --fail --location --silent --show-error --retry 3 "$SOURCE_URL" \
  --output "$TEMP_DIR/PlangothicP1-Regular.ttf"
printf '%s  %s\n' "$SOURCE_SHA256" "$TEMP_DIR/PlangothicP1-Regular.ttf" | sha256sum --check --status || {
  echo "Downloaded Plangothic P1 asset does not match the pinned release asset" >&2
  exit 1
}

python3 - "$ROOT_DIR/src/data/hanzi-tree.json" "$ROOT_DIR/data/hanzi-tree-overrides.json" "$TEMP_DIR/text.txt" "$TEMP_DIR/unicode-range.txt" <<'PY'
import json
import sys
from pathlib import Path

tree_path, overrides_path, text_path, range_path = map(Path, sys.argv[1:])
codepoints = set()

def collect(text):
    codepoints.update(ord(char) for char in text if ord(char) > 0xFFFF)

for path in (tree_path, overrides_path):
    for key, entry in json.loads(path.read_text(encoding="utf-8")).items():
        collect(key)
        if isinstance(entry, dict):
            collect(entry.get("d", ""))
            collect(entry.get("r", ""))

if not codepoints:
    raise SystemExit("No supplementary-plane codepoints found in Hanzi tree data")

text_path.write_text("".join(map(chr, sorted(codepoints))), encoding="utf-8")

ranges = []
start = previous = None
for codepoint in sorted(codepoints):
    if start is None:
        start = previous = codepoint
    elif codepoint == previous + 1:
        previous = codepoint
    else:
        ranges.append((start, previous))
        start = previous = codepoint
ranges.append((start, previous))

def format_range(start, end):
    return f"U+{start:X}" if start == end else f"U+{start:X}-{end:X}"

range_path.write_text(", ".join(format_range(start, end) for start, end in ranges), encoding="utf-8")
print(f"Subsetting {len(codepoints)} supplementary-plane codepoints")
PY

pyftsubset "$TEMP_DIR/PlangothicP1-Regular.ttf" \
  --text-file="$TEMP_DIR/text.txt" \
  --flavor=woff2 \
  --layout-features='*' \
  --name-IDs='*' \
  --output-file="$TEMP_DIR/chinish-han-ext.woff2"

mkdir -p "$OUTPUT_DIR"
python3 - "$TEMP_DIR/chinish-han-ext.woff2" "$FONT_OUTPUT" "$CSS_OUTPUT" "$TEMP_DIR/unicode-range.txt" <<'PY'
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

font_path, output_path, css_path, range_path = map(Path, sys.argv[1:])
font = TTFont(font_path)
name_table = font["name"]
replacements = {
    1: "Chinish Han Ext",
    4: "Chinish Han Ext Regular",
    6: "ChinishHanExt-Regular",
    16: "Chinish Han Ext",
    17: "Regular",
}

for name_id, value in replacements.items():
    records = [record for record in name_table.names if record.nameID == name_id]
    if records:
        for record in records:
            record.string = value.encode(record.getEncoding())
    else:
        name_table.setName(value, name_id, 3, 1, 0x409)

font.save(output_path)
unicode_range = range_path.read_text(encoding="utf-8")
css_path.write_text(
    '@font-face {\n'
    '  font-family: "Chinish Han Ext";\n'
    '  src: url("./chinish-han-ext.woff2") format("woff2");\n'
    '  font-style: normal;\n'
    '  font-weight: 400;\n'
    '  font-display: swap;\n'
    f'  unicode-range: {unicode_range};\n'
    '}\n',
    encoding="utf-8",
)
PY

echo "Wrote $FONT_OUTPUT ($(stat -c '%s' "$FONT_OUTPUT") bytes)"
echo "Wrote $CSS_OUTPUT"
