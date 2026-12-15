import { NextResponse } from "next/server";
import { respond } from "@/server/api";

export async function respondPrivate<T>(handler: () => Promise<T>): Promise<NextResponse> {
  const response = await respond(handler);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
