# Chinish

## Official HSK papers

The official papers (chinesetest.cn) are not in this repository. To install them on a server:

```
./scripts/fetch-official-papers.sh   # needs curl, unzip, unar, pdftoppm; about 540 MB in data/official
```

Set `OFFICIAL_PAPERS_DIR` to keep them elsewhere. See `docs/hsk-exam-sources.md`.
On Vercel, the files live in a private Blob store; after `fetch-official-papers.sh`, run `BLOB_READ_WRITE_TOKEN=... pnpm official:upload` to upload them.

Vercel production builds run `prisma migrate deploy` before `next build`; preview builds do not run migrations.
