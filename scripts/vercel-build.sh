#!/bin/sh
set -eu

pnpm exec prisma generate

if [ "${VERCEL_ENV:-}" = "production" ]; then
  if [ -n "${DATABASE_URL_UNPOOLED:-}" ]; then
    echo "Using DATABASE_URL_UNPOOLED for production migrations."
  else
    echo "Using DATABASE_URL for production migrations."
  fi
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" pnpm exec prisma migrate deploy
fi

pnpm exec next build
