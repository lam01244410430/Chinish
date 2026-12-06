/**
 * Before/after profiler for dictionary search (plan item 7).
 * Run against the Oregon LOCAL test DB only:
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/chinish \
 *   AUTH_SECRET=test-secret-for-ci-repro-only AUTH_TRUST_HOST=true CI=true \
 *   pnpm exec tsx scripts/profile-dictionary.ts
 * Reports p50/p95 of searchWords / segmentSentence over 25 timed calls
 * after 5 warmups, plus the pg_indexes state for the word table.
 */
import { db } from "@/server/db";
import { searchWords, segmentSentence } from "@/server/search";

const CASES: { name: string; query: string; page?: number }[] = [
  { name: "你好 exact", query: "你好" },
  { name: "學習 traditional", query: "學習" },
  { name: "学 one-char broad", query: "学" },
  { name: "sentence as broad", query: "你好，我正在学习中文。" },
  { name: "nihao", query: "nihao" },
  { name: "ni3hao3", query: "ni3hao3" },
  { name: "xin chào", query: "xin chào" },
  { name: "hello", query: "hello" },
  { name: "the broad", query: "the" },
  { name: "zzzzqqqqxxxx", query: "zzzzqqqqxxxx" },
  { name: "%_ escaped", query: "%_" },
  { name: "the page 2", query: "the", page: 2 },
  { name: "the page 9999", query: "the", page: 9999 },
];

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)]!;
}

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const start = performance.now();
  const value = await fn();
  return { ms: performance.now() - start, value };
}

async function main() {
  const countRows = await db.$queryRaw<{ count: bigint }[]>`SELECT count(*) AS count FROM word`;
  const count = countRows[0]?.count ?? 0n;
  const indexes = await db.$queryRaw<{ indexname: string; indexdef: string }[]>`
    SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'word' ORDER BY indexname`;
  const version = await db.$queryRaw<{ version: string }[]>`SELECT version() AS version`;
  console.log(`db: ${version[0]?.version}`);
  console.log(`words: ${count}`);
  console.log(`indexes (${indexes.length}): ${indexes.map((i) => i.indexname).join(", ")}`);

  for (const c of CASES) {
    for (let i = 0; i < 5; i++) await searchWords(c.query, c.page ?? 1);
    const times: number[] = [];
    let total = 0;
    let items = 0;
    for (let i = 0; i < 25; i++) {
      const { ms, value } = await timed(() => searchWords(c.query, c.page ?? 1));
      times.push(ms);
      total = value.total;
      items = value.items.length;
    }
    times.sort((a, b) => a - b);
    console.log(
      `${c.name}: total=${total} items=${items} p50=${percentile(times, 50).toFixed(2)}ms p95=${percentile(times, 95).toFixed(2)}ms`,
    );
  }

  const sentence = "你好，我正在学习中文。";
  for (let i = 0; i < 5; i++) await segmentSentence(sentence);
  const segTimes: number[] = [];
  let segments = 0;
  for (let i = 0; i < 25; i++) {
    const { ms, value } = await timed(() => segmentSentence(sentence));
    segTimes.push(ms);
    segments = value.length;
  }
  segTimes.sort((a, b) => a - b);
  console.log(
    `segmentSentence: tokens=${segments} p50=${percentile(segTimes, 50).toFixed(2)}ms p95=${percentile(segTimes, 95).toFixed(2)}ms`,
  );
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
