#!/usr/bin/env bash
# Builds the full-data offline dictionary pack for the Android APK.
#
# The curated dictionary data is NEVER committed to this repo. It reaches
# the APK artifact through one of two external inputs:
#
#   1. Entries file (preferred for a reproducible release build):
#        CHINISH_DICTIONARY_INPUT=/abs/path/entries.ndjson.gz \
#        DATABASE_URL=postgresql://postgres:postgres@localhost:5433/chinish_offline \
#        pnpm data:offline:full
#      Seeds the isolated local database (CC-CEDICT/CVDICT/HSK/Tatoeba +
#      Wiktionary POS/antonyms), imports the external entries with
#      --apply --create-missing, then builds the pack including the
#      "chinish" word/example sources. The input file must live outside
#      the repo; the target database must be local.
#
#   2. Read-only production export (exact production counts):
#        CHINISH_PROD_DATABASE_URL=<production url> pnpm data:offline:full
#      scripts/build-offline.ts only SELECTs; nothing is written to
#      production. The URL is read from the environment and never printed.
#
# Without either input this script refuses to run: a plain
# `pnpm data:offline` against a seed database produces a seed-only pack
# (what CI builds), which must not ship as a full-data release.
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$(pwd -P)"

if [[ -n "${CHINISH_PROD_DATABASE_URL:-}" ]]; then
  echo "Building offline pack from read-only production export..."
  DATABASE_URL="$CHINISH_PROD_DATABASE_URL" pnpm data:offline
  cat mobile/www/generated/manifest.json
  exit 0
fi

input="${1:-${CHINISH_DICTIONARY_INPUT:-}}"
if [[ -z "$input" ]]; then
  echo "Set CHINISH_DICTIONARY_INPUT to the external entries file (ndjson, optionally gzipped)," >&2
  echo "or CHINISH_PROD_DATABASE_URL for a read-only production export." >&2
  exit 1
fi
if [[ ! -f "$input" ]]; then
  echo "Dictionary input not found: $input" >&2
  exit 1
fi
input="$(cd "$(dirname "$input")" && pwd -P)/$(basename "$input")"
case "$input" in
  "$repo"/*)
    echo "Dictionary input must live outside the repo (data is never committed): $input" >&2
    exit 1
    ;;
esac
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Set DATABASE_URL to an isolated local database, e.g." >&2
  echo "  postgresql://postgres:postgres@localhost:5433/chinish_offline" >&2
  exit 1
fi
case "$DATABASE_URL" in
  *@localhost:*|*@localhost/*|*@127.0.0.1:*|*@127.0.0.1/*) ;;
  *)
    echo "Refusing to seed/import into a non-local DATABASE_URL." >&2
    echo "For production data use CHINISH_PROD_DATABASE_URL (read-only export)." >&2
    exit 1
    ;;
esac

pnpm db:migrate
pnpm db:import
pnpm db:wiktionary
pnpm db:chinish-dictionary --input "$input" --apply --create-missing
pnpm data:offline
cat mobile/www/generated/manifest.json
