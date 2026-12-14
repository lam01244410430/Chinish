import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { currentUserId } from "./auth";
import { ApiError, unauthorized } from "./errors";

export async function requireUser(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw unauthorized();
  return id;
}

export async function respond<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    const result = await fn();
    return result instanceof NextResponse ? result : NextResponse.json(result);
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({
        error: {
          code: e.code,
          message: e.message,
          ...(e.details === undefined ? {} : { details: e.details }),
        },
      }, { status: e.status });
    }
    if (e instanceof ZodError || e instanceof SyntaxError) {
      return NextResponse.json({ error: { code: "bad_request", message: "Invalid request" } }, { status: 400 });
    }
    console.error(e);
    return NextResponse.json({ error: { code: "internal", message: "Something went wrong" } }, { status: 500 });
  }
}
