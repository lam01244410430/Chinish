# Chinish admin dashboard

## Architecture

- The authenticated workspace is `src/app/(management)/admin/`; `/admin` is the overview, not the learner's `/dashboard`. The shell uses official shadcn Radix components in `src/components/admin/ui/`. The public redirect destination `/admin/access-denied` is deliberately outside the guarded layout.
- `src/lib/admin-modules.ts` is the navigation and route registry. `[module]/page.tsx` serves localized placeholders until the module owner adds a static route segment. A static route wins over the dynamic placeholder.
- `src/components/admin/data-table.tsx` accepts TanStack Table v8 column definitions and one page of DTOs (`columns`, `data`, `empty`, `label`, `getRowId`). Define render callbacks inside a client component, not in props crossing a Server Component boundary. Own the DB query, URL filters and pagination on the server. The audit page is the working example.
- `SignupChart` uses the shadcn `ChartContainer` and Recharts. Overview counts are real: user rows, completed lesson attempts (`completedAt` set, not necessarily passed), review log rows, all started exam attempts, pending contributions, and word/sense/example/HSK term rows. The chart groups signups by UTC calendar day for the last 14 days, including today; no rows on a day means zero. This is not traffic or device analytics.

## Add a module or page

1. Own the static directory for your existing module key, e.g. `src/app/(management)/admin/dictionary/page.tsx`. Put supporting UI in `src/components/admin/<module>/` and server code in `src/server/`. Only change the shared route registry and permission union if adding a genuinely new domain.
2. Before fetching or mutating anything, authorize on the server. A page calls `await requireAdminPage("dictionary", "/admin/dictionary")` from `src/lib/admin-page.ts`. Apply the same check in nested pages; the layout can be reused across navigations and is not your security boundary. Return only the fields consumed by the UI.
3. Server actions call `await requirePermission("dictionary")`; Route Handlers use `respond(async () => { await requirePermission("dictionary"); … })` from `src/server/api.ts`, validate input (typically with Zod), and return private, non-cacheable responses for admin data. Never take the actor ID, role or permission from the browser.
4. Keep module copy in `messages/{vi,en,zh}.json` and add focused tests in the repo's existing Vitest and Playwright suites. Coordinate any Prisma migration or change to shared APIs with the foundation owner.

## Permission API

Use `src/server/admin-auth.ts`: `requirePermission(domain)` returns the authenticated actor `{ id, name, email, role }` or throws `ApiError` (401 invalid/missing session user; 403 denied). `requireAdmin()` requires effective `ADMIN`. Roles and status are read from PostgreSQL, not JWT claims. `hasPermission` in `src/lib/admin-permissions.ts` is a pure check suitable for hiding UI, not an alternative to server authorization. `requirePermissionForUser` in `src/server/admin-access.ts` is an internal service guard for an already-authenticated actor ID; never call it with an ID supplied by a client.

| Effective role | Access |
|---|---|
| `USER` | No admin access |
| `MODERATOR` | Workspace and community only; `/admin` redirects here |
| `ADMIN` | All current domains |
| Any role with `SUSPENDED` account | None; cannot sign in or use an existing token on protected routes |

Bootstrap the first admin by setting `CHINISH_ADMIN_USER_IDS` to a comma-separated list of existing active user IDs in the server environment; restart the runtime if required by the host. This is an environment grant, not a stored role. `CHINISH_MODERATOR_USER_IDS` remains a moderator fallback. Effective privileges are the higher of the stored role and environment grants; suspending a user overrides both. Remove IDs from the environment to revoke the fallback. Pages redirect guests to login and denied actors to an explanation; legacy moderation URLs keep their 404 for unauthorized visitors and redirect permitted visitors to `/admin/community` (preserving queue status/cursor).

## Audit log API

Use `logAdminAction(event, tx)` from `src/server/admin-audit.ts` in the same Prisma transaction as a successful change:

```ts
const actor = await requirePermission("dictionary");
await db.$transaction(async (tx) => {
  // Validate and apply the change with tx.
  await logAdminAction({
    actorId: actor.id,
    action: "dictionary.word.update",
    targetType: "word",
    targetId: wordId,
    metadata: { changedFields: ["simplified"] },
  }, tx);
});
```

Use stable domain-prefixed action identifiers and stable target IDs. Do not log passwords, emails, tokens, exam answer keys, raw request payloads or unnecessary learner content in metadata. The database sets the actor relation to null if the account is deleted, leaving the action and target intact. The current moderation service writes `community.moderate` on a successful decision only. There is no public create/edit/delete API for audit records.

`GET /api/admin/audit` and `/admin/audit` use the same filters: `actor` (ID or name/email substring), `action` (action identifier substring), `from`/`to` (inclusive UTC dates in `YYYY-MM-DD`), `page` (25 records per page, newest first). The response is `{ rows, hasNext }` and intentionally excludes raw metadata. A row's `moderationDecision` is an allowlisted status for `community.moderate` or `null` when unavailable. Add translated display labels for new actions in the audit namespace; keep identifier values stable for filtering.

## UI rules

- Use official registry components (from repo root: `pnpm dlx shadcn@latest add <component>`). Review diffs before accepting CLI global changes. Components are in `src/components/admin/ui`; imports of `cn` should point to `@/lib/admin-utils`. Keep admin primitives out of the learner pages.
- Map colors to semantic tokens in `src/app/globals.css`, for example `bg-card`, `text-foreground`, `text-muted-foreground`, `text-primary`, `border-border` and `--admin-chart`. Use `bg-admin-muted`, not the public site's `bg-muted`. Avoid raw color literals in components. Tokens apply to the admin body and its portals only while a `[data-admin]` workspace is mounted; the admin theme cookie is scoped to `/admin`.
- Use next-intl in all three locales, including placeholders, menu labels, accessible names, errors, empty states and date/number formats. Keep mobile layouts readable and tables scrollable horizontally.

## Module ownership

| Owner | Pages / contract |
|---|---|
| Foundation | Overview, workspace shell, Settings placeholder, auth guards, audit sink/viewer, and Paid placeholder. Paid is not an entitlement surface; no plans or checkout. |
| Accounts & community | `users`, `community`: roles/status and moderation. Preserve the legacy moderator fallback and record mutations. |
| Dictionary & imports | `dictionary`, `imports`: words, senses, examples, relations, provenance, import runs; see [Dictionary administration](admin-dictionary.md) for HSK assignment and import protection. |
| Learning, games & review | `learning`, `games`: HSK units, lessons, exercise types, SRS; do not treat offline app activity as web activity. |
| Exams & official assets | `exams`: attempts, catalog/manifests and private Blob assets; do not expose protected answer keys. |
| Android/release operations | `android`: APK/OTA and pack inventory/publishing; device-local records have no admin API. |
| Analytics & release QA | `leaderboard`, overview metric coordination and end-to-end validation. Preserve learner opt-in and use real metrics only. |

Run `pnpm db:setup` against local PostgreSQL, then `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e tests/e2e/admin.spec.ts tests/e2e/contributions.spec.ts`. For the optional screenshot run, set `ADMIN_SCREENSHOT_DIR` to an existing writable directory.

### Leaderboard visibility

`showOnLeaderboard` records the learner's consent. `leaderboardHidden` is a separate audited admin override across the three XP/streak boards and the HSK mock-exam board. Hiding does not change consent, progress, or access to the learner's private XP insertion rank. Removing the override restores eligibility only if the learner is still opted in. Diagnostics flag records for review; they do not hide users automatically.

The public HSK podium keeps the homepage's 500-attempt query limit. The admin HSK tab shows that same podium and, separately, the full eligible ranking, which may differ once the public query limit is reached.
