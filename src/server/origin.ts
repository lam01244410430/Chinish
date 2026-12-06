/**
 * Origin checks for browser POST routes (e.g. word contributions).
 *
 * The trusted origin comes from AUTH_URL (or NEXTAUTH_URL) when configured.
 * With neither set, the request's own origin is the trusted origin: the
 * browser's Origin header must match the origin the server itself serves.
 * A cross-site POST carries the attacker's origin instead, so it is still
 * rejected. This keeps the default setup (no auth URL configured) working
 * instead of rejecting every same-origin submission.
 *
 * Note: this assumes the server sees the public origin in the request URL,
 * which holds on Vercel and in local dev. Behind a proxy that rewrites the
 * Host header to an internal origin, set AUTH_URL explicitly.
 */
export function trustedAppOrigin(configured: string | undefined | null, requestUrl: string): string | null {
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  try {
    return new URL(requestUrl).origin;
  } catch {
    return null;
  }
}

/** True when the request's Origin header is absent (non-browser client) or matches the trusted app origin. */
export function isAllowedOrigin(origin: string | null, configured: string | undefined | null, requestUrl: string): boolean {
  if (!origin) return true;
  const trusted = trustedAppOrigin(configured, requestUrl);
  if (!trusted) return false;
  try {
    return new URL(origin).origin === trusted;
  } catch {
    return false;
  }
}
