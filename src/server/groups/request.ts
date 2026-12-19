import { badRequest } from "@/server/errors";
import { isAllowedOrigin } from "@/server/origin";

export function checkMutationOrigin(request: Request): void {
  if (!isAllowedOrigin(request.headers.get("origin"), process.env.AUTH_URL ?? process.env.NEXTAUTH_URL, request.url)) {
    throw badRequest("Unexpected request origin");
  }
}
