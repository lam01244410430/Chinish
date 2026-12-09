import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { db } from "@/server/db";

// Bounded batch save-status lookup for the home history panel (Piece A):
// GET /api/review/cards/status?ids=<wordId>,… — at most 24 ids, only the
// caller's own cards, private + no-store. No history is logged here; the
// local history store stays on the device.
const WORD_ID = /^[0-9a-f]{16}$/;

export async function GET(request: Request) {
  return respond(async () => {
    const userId = await requireUser();
    const idsParam = new URL(request.url).searchParams.get("ids") ?? "";
    const ids = [...new Set(idsParam.split(",").map((id) => id.trim()).filter((id) => WORD_ID.test(id)))].slice(0, 24);
    const rows = ids.length
      ? await db.reviewCard.findMany({ where: { userId, wordId: { in: ids } }, select: { wordId: true } })
      : [];
    return NextResponse.json(
      { savedWordIds: rows.map((row) => row.wordId) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  });
}
