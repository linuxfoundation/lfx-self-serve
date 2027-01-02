---
description: General development rules — shared package conventions, license headers, testing, formatting, layout patterns
paths:
  - '*'
---

# Development Rules

## Starting New Work

Before starting any new feature or task, always start from the latest `main`:

```bash
git checkout main
git pull
git checkout -b <type>/issue-<issue-number>    # GitHub Issue in this repo
git checkout -b <type>/<repo>-<issue-number>   # GitHub Issue in a sibling product repo
```

If you already have a working branch, ensure it's rebased on the latest `main` before proceeding.

## Shared Package

- All shared types, interfaces, and constants are centralized in `@lfx-one/shared` package
- Use TypeScript interfaces instead of union types for better maintainability
- Shared package uses direct source imports during development for hot reloading
- All interfaces, reusable constants, and enums should live in the shared package
- Types live in `interfaces/`, values live in `constants/`: `export type` (including derived aliases like `type Foo = (typeof BAR)[keyof typeof BAR]`) belongs in a `.interface.ts`; constants files export runtime values only. A derived alias goes in the interface file even when its source constant lives in `constants/` (import the constant to derive it)
- **No import-time side effects in `packages/shared/src`**: the package declares `"sideEffects": false`, so a file only computes its exports (no bare `import './x'`, no top-level `globalThis`/`window` writes or registration). See `docs/architecture/shared/package-architecture.md` § "Shared files have no import-time side effects"

## AI Service

- **AI Service Integration**: a Claude model via LiteLLM proxy for AI generation features (meeting agendas and newsletter content). The model is the `AI_MODEL` env var (chart `environment.AI_MODEL`), read by `getAiModel()` in `apps/lfx-one/src/server/helpers/ai-model.helper.ts` and falling back to `AI_MODEL` in `packages/shared/src/constants/ai.constants.ts` — so a model swap is an argocd values change, not a release. It must be one of the short names the proxy publishes — never a provider-prefixed Bedrock id nor a bare inference-profile id (#4333; `ai.constants.spec.ts` rejects both spellings of a Bedrock routing id in the default, though a well-formed name the proxy does not publish still passes). Send sites never set `temperature` themselves: they spread `getAiSamplingParams()`, which sends it only to a family `AI_SAMPLING_COMPATIBILITY` allows. Claude Opus 4.7 or later, any 5-series Claude model, and any unknown name get no sampling parameter, because those reject `temperature`/`top_p`/`top_k` with a `400` (#4460)
- **AI Environment Variables**: `AI_PROXY_URL` and `AI_API_KEY` required for AI functionality; `AI_MODEL` optional
- **M2M Environment Variables**: `M2M_AUTH_CLIENT_ID`, `M2M_AUTH_CLIENT_SECRET` for machine-to-machine auth

## Authentication: User Tokens vs M2M Tokens

**Default: Prefer user bearer tokens.** The vast majority of endpoints must use the authenticated user's bearer token (`req.bearerToken` from the OIDC session). This is the normal auth flow — do NOT reach for M2M tokens unless you are in a public endpoint context or performing an explicit privileged upstream call that cannot be made with a user token.

**M2M tokens represent the application, not a user.** They should be used only for:

- **Public-facing endpoints where no user session exists** (e.g. the anonymous reads behind a public meeting page — the meeting itself, its occurrences, a past meeting, a join URL)
  - Being mounted under `/public/api` is not the test; having no session is. `POST /public/api/meetings/register` sits on that surface and still requires a session and the caller's own bearer token, because it registers the caller **as themselves** and upstream reads their identity off their token. It uses an M2M token only for the meeting lookup that decides whether the meeting is public and unrestricted — the privileged-upstream-call case below, not this one
- **Explicit privileged upstream calls** from an authenticated route, _after_ the route has validated the user's access/authorization in-app, and only for the specific upstream request that requires application-level credentials (e.g. certain meeting registrant or invitation checks)

In the authenticated-route case, always:

- Keep enforcing user-level authorization and checks in-app
- Limit the M2M token usage to the minimal upstream call scope
- Pass the M2M token as `{ bearerToken: m2mToken }` via the `ApiRequestOptions` parameter that `MicroserviceProxyService.proxyRequest` / `proxyRequestWithResponse` and most service methods accept — never mutate `req.bearerToken` directly. A save/swap/restore on `req.bearerToken` races any other work in flight on the same request and is easy to leave unrestored on an exception path; `ApiRequestOptions.bearerToken` scopes the override to the single call (see `packages/shared/src/interfaces/api.interface.ts`, and `linuxfoundation/lfx-self-serve#1903`)

**Do NOT use M2M tokens when:**

- Replacing the user's identity or permissions for normal in-app operations
- Building a new protected API endpoint (`/api/...`) where user identity and permissions should drive behavior
- Skipping or weakening per-user authorization checks because "the service has M2M access"
- Attributing user actions in a way that cannot be tied back to the initiating user in audit logs

**Why this matters:** M2M tokens lose all user identity, permissions, and audit trail. Misusing them (for example, instead of user tokens for normal authenticated flows, or by mutating the shared `req.bearerToken` instead of scoping the override to one call) means the backend cannot reliably enforce per-user authorization, and audit logs cannot attribute actions to the correct user.

## External Microservice Repos

When building or modifying API integrations, always check the upstream microservice repo to verify the actual API contract before writing proxy calls or defining interfaces.

See the `/lfx` skill's `references/repo-map.md` for the upstream microservice repo list (each entry includes the owning repo path, ownership scope, and default peers).

- These are Go microservices using the Goa framework, API contracts are in `design/` (Goa DSL) and `gen/http/` (generated OpenAPI specs)
- To check the API contract, read the OpenAPI spec: `gh api repos/linuxfoundation/<repo>/contents/gen/http/openapi3.yaml --jq '.content' | base64 -d`
- To browse the Goa DSL definitions: `gh api repos/linuxfoundation/<repo>/contents/design --jq '.[].name'`
- The LFX One backend is a thin proxy layer, request/response shapes must match upstream

## Code Quality

- **License headers are required on all source files** — run `./check-headers.sh` to verify
- **Pre-commit hooks enforce license headers** — commits will fail without proper headers
- Always run `yarn format` from the root of the project to ensure formatting is done after all changes
- Always run `yarn lint` before `yarn build` to validate linting
- Always run `yarn build` to validate that changes compile correctly
- Do not nest ternary expressions
- Always use `flex + flex-col + gap-*` instead of `space-y-*`

## Testing

- **E2E tests use dual architecture** — both content-based (`*.spec.ts`) and structural (`*-robust.spec.ts`) tests
- **Always add `data-testid` attributes** when creating new components for reliable test targeting
- **Run `yarn e2e` before major changes** to ensure all tests pass consistently
- **Use `data-testid` naming convention** — `[section]-[component]-[element]` for hierarchical structure
- **Test responsive behavior** — validate mobile, tablet, and desktop viewports appropriately
- **Never use real customer or personal data in fixtures** — organization names, account ids, emails, and company domains in tests must be synthetic (e.g. `acme-motors.example`, `vendor-corp.example`); take organization identities from `apps/lfx-one/e2e/fixtures/mock-data/synthetic-org.mock.ts`, whose invented account ids have the same shape the app validates. Copying a real payload from a bug report, support ticket or data query into a test is the most common way this leaks — redact it first. `check-fixture-emails.sh` (wired into `.husky/pre-commit` and CI) scans lines added to any file under `apps/lfx-one/e2e/` and any `*.spec.ts`/`*.fixture.ts`/`*.ndjson` file, and fails on: a denylisted organization name (any run of one to three words, compared case- and punctuation-insensitively, so `Acme Motors, Inc.`, `acme-motors` and `acmemotors.com` all match an `acmemotors` entry); a denylisted account id (exact, in its 18- or 15-character form); or an email address, or a quoted value of `website` or of any field or constant whose name ends in `domain` (e.g. `primaryDomain`, `SYNTHETIC_ORG_DOMAIN`), whose domain is not reserved (`.example`, `.test`, `.invalid`, `.localhost`, `example.com`/`.org`/`.net`). Both denylists store only SHA-256 hashes, so the script never names an organization or pairs an id with one. Editing a line that holds an old placeholder domain (e.g. `x.org`) flags it — switch it to a reserved domain in the same change. When an incident surfaces a real organization name or account id, add its hash to the script's denylists, as the script's comments describe (see #1674)
- When running tests to validate UI tests, use `reporter=list`
- **Code that runs outside Angular's own runtime must deep-import `@lfx-one/shared/utils/*.utils.ts`, never the `utils` barrel** — `form.utils.ts` and `vote.utils.ts` statically import `@angular/forms`, which throws at import time in a plain Node/tsx runtime with no `@angular/compiler` loaded (e.g. `apps/lfx-one/e2e/**`, standalone Node scripts). See `docs/architecture/shared/package-architecture.md` § "Non-Angular runtimes must avoid the `utils` barrel" (GH-2381)
- **`yarn e2e:check-collection` (from `apps/lfx-one`) is a cheap collection-integrity guard wired into CI** — it fails if any e2e spec throws while loading or collects zero tests, catching what the (currently disabled) full `yarn e2e` job would otherwise miss. See `docs/architecture/testing/e2e-testing.md` § "Collection Integrity Guard (CI)"

## Documentation Maintenance

When editing files in `docs/`:

- **Keep all explanations** — code examples, pattern demonstrations, config snippets, checklists, implementation steps, and cross-references are explanations, not clutter
- **Remove exhaustive per-item listings** — if the same pattern is repeated for every instance (e.g., listing every wrapper component's API individually), keep one representative example and summarize the rest
- **Remove true duplicates** — if the same code block or configuration appears twice in a file, keep the more detailed version
- **Replace stale status trackers** — "Implemented / Not Implemented" checklists go stale; replace with a concise summary of what's implemented
- **Remove aspirational schedules** — "Weekly/Monthly/Quarterly" maintenance schedules that aren't enforced by code don't belong in architecture docs
- **Remove stale version footers** — "Last Updated" dates go stale silently. This applies to footers in architecture docs; the `last_updated` front-matter field in `docs/user/` articles is maintained (see User Documentation Maintenance below)
- **Keep related documentation and external resource links** — cross-references help readers navigate the docs
- **Keep examples** — real-world examples are explanations, even if they demonstrate similar patterns; they show different use cases
- **Keep ops debugging commands only if architecture-relevant** — kubectl/snowsql commands belong in runbooks, not architecture docs
- **Remove specific benchmark numbers** — values like "Current: ~1.5MB ✅" go stale and are hard to maintain

## User Documentation Maintenance

The user-facing docs (`docs/user/<section>/<article>/index.md`, published at `/docs`) describe the app as users see it. They go stale silently, so **a change that alters what a user sees or can do updates the matching `docs/user/` article in the same PR.**

Update the docs when a change:

- **Adds a feature** — a new page, tab, wizard step, button, drawer, filter or setting a user can reach. Add or extend an article.
- **Removes a feature** — delete or trim every article, step and FAQ line that describes it.
- **Changes the UI a doc describes** — renamed buttons, tabs, labels or routes; a reordered or restructured flow (e.g. a form becoming a wizard); changed permissions, personas, lens access or feature-flag availability; or a visual change that leaves a screenshot or "you will see…" description wrong. A redesign of a page or shared component (e.g. a vote results drawer, the committee detail page, a dashboard card, a shared table or filter used across modules) means re-reading every section that covers it, even when no behavior changed.

Pure internal changes (refactors, types, tests, server-only changes with no visible effect) don't need a docs update.

How to do it:

1. **Find the affected articles** using the table below. A change in a shared component (`shared/components/`, layouts, navigation) can affect several sections, so also `grep -rn "<UI label or route>" docs/user/` and re-check every hit.
2. **Re-read each article against the new UI** and fix every step, label, route, persona or lens claim that no longer matches. Describe only what the code on your branch does; never document a flagged or dark-launched feature as generally available.
3. **Keep front-matter current** — bump `last_updated` on every article you touch, and keep every other front-matter field (`title`, `description`, `audience`, `product_area`, `tags`, `intercom_collection`) accurate. A new article goes in an existing topic directory (see [docs-portal.md](../../docs/architecture/frontend/docs-portal.md)).
4. **State it in the PR** — list the `docs/user/` files you updated, or write "No user docs impact" with a one-line reason.

Use a separate `docs(<section>)` commit for the docs change so it can be reviewed on its own.

| Code (`apps/lfx-one/src/app/modules/`)                                                        | Docs section (`docs/user/`)                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meetings`                                                                                    | `meetings/`                                                                                                                                                                                                 |
| `committees`, `groups`                                                                        | `committees/`                                                                                                                                                                                               |
| `votes`                                                                                       | `votes/`                                                                                                                                                                                                    |
| `surveys`                                                                                     | `surveys/`                                                                                                                                                                                                  |
| `mailing-lists`                                                                               | `mailing-lists/`                                                                                                                                                                                            |
| `documents`                                                                                   | `documents/`                                                                                                                                                                                                |
| `events`                                                                                      | `events/`                                                                                                                                                                                                   |
| `badges`                                                                                      | `badges/`                                                                                                                                                                                                   |
| `trainings`                                                                                   | `trainings/`                                                                                                                                                                                                |
| `crowdfunding`                                                                                | `crowdfunding/`                                                                                                                                                                                             |
| `mentorship`                                                                                  | `mentorship/`                                                                                                                                                                                               |
| `dashboards` (Me, Foundation, Project lens pages, Health Metrics)                             | `dashboards/`                                                                                                                                                                                               |
| `dashboards/social-listening`                                                                 | `social-listening/`                                                                                                                                                                                         |
| `dashboards/org`, Org lens pages (e.g. EasyCLA)                                               | `company/` (EasyCLA, Company Overview and the other Company Lens pages), except `dashboards/org/org-roi` (ROI Metrics, the Value drivers tab and its explanation), which goes to `roi/`                     |
| `dashboards/participating-orgs` (Project lens Participating Organizations page)               | `dashboards/`                                                                                                                                                                                               |
| `profile`, `public-profile`                                                                   | `profile/`, and `account/` for CLAs, identities, work history and individual enrollment                                                                                                                     |
| `account` (Account & Settings, behind the profile redesign flag)                              | `account/`                                                                                                                                                                                                  |
| `settings` (Me lens account settings), `transactions`                                         | `account/`                                                                                                                                                                                                  |
| `settings` (Project and Foundation lens Permissions page)                                     | `permissions/`                                                                                                                                                                                              |
| `meetups`, `newsletters`, `formations`, `akrites`, `invite`, `mktg-os-agents`, `marketing-os` | No section yet. If the change is user-visible, add an article under the closest existing topic, or propose a new topic in the PR. Topics are curated (see `docs-portal.md`), so do not create one silently. |
| `auth-error`, `not-found`, `unavailable`, `docs`                                              | None. System pages and the docs portal itself.                                                                                                                                                              |

The table lists every module under `modules/` today. A dark-launched or flagged feature is not documented until it is generally available (see step 2), except in an `index.<flag>.md` variant beside the article, which the page shows only to readers with that flag on; its text still ships in the public bundle, so keep it publishable (see [docs-portal.md](../../docs/architecture/frontend/docs-portal.md) § Flag-gated variants). When you add a module or move a feature between modules, update this table in the same PR.

## GitHub Issues

- Work owned by this repo is tracked as GitHub Issues on `linuxfoundation/lfx-self-serve`. Do **not** create Jira tickets.
- File new issues owned by this repo with `gh issue create`, set `--label` (e.g. `bug`), and optionally `--parent <epic-number>` when it belongs under an epic, and `--project "LFX Self Serve - Main Kanban Board"` so it lands on the board (that exact name — `gh` fails the whole create if the project title does not match).
- Reference GitHub Issues in branches as `issue-<issue-number>`, or as `<repo>-<issue-number>` (e.g. `lfx-mentorship-123`) for an issue in a sibling product repo, and in commits/PR bodies as `#<issue-number>` or the fully-qualified `org/repo#<issue-number>` path (e.g. `linuxfoundation/lfx-mentorship#123`) when the issue isn't in this repo (see `.claude/rules/commit-workflow.md`).
- Work on another product's feature that lands in this repo is tracked in that product's repo — file it there with `gh issue create --repo linuxfoundation/<repo>` rather than opening a duplicate here.
