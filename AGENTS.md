# AGENTS.md

Guidance for AI coding agents working in this repository.

> For a cross-repo task or a "where does X live" question, invoke `/lfx-skills:lfx`. It routes to the owning repo and its guidance. If it is not installed: `/plugin marketplace add linuxfoundation/lfx-skills`, then `/plugin install lfx-skills@lfx-skills`.

LFX One is a Turborepo monorepo: an Angular 20 SSR app with stable zoneless change detection, and the Express.js server behind it.

- `apps/lfx-one/src/app/` — the Angular app. Feature code in `modules/`, shared code in `shared/`, PrimeNG-free components in `shared/uikit/`
- `apps/lfx-one/src/server/` — the Express SSR server, a thin proxy to the upstream microservices
- `apps/lfx-one/e2e/` — Playwright specs
- `packages/shared/` — types, constants, enums, utilities and validators, imported as `@lfx-one/shared/*`
- `docs/architecture/` — how things work ([index](docs/architecture/README.md)); `docs/user/` — the published user docs

Where new code goes: [`docs/architecture/placement.md`](docs/architecture/placement.md).

## Domain language

Use these naturally — do not paraphrase:

- **PCC** — Project Control Center
- **ED** — Executive Director
- **Admin Mode** — privileged view variant for EDs and admins
- **Affiliation** — contributor's company/org link
- **L2** — second-level navigation pattern
- **Personas** — Contributor, Maintainer, ED, Board Member

When a feature affects multiple personas differently, flag it explicitly.

**User-facing copy says "company", never "organization" or "Org Lens"** (foundations, universities and LF itself included). Glossary: `.claude/rules/copy-terminology.md`; enforced in CI by `check-company-copy.mjs`.

## Commands

Run from the repo root. Use `yarn`, not `npx`: the repo pins Yarn 4.x, and `npx` can resolve the wrong binary. Node.js 22.13+ (or 23.4+). First-time setup, env vars and local auth problems: `/setup`.

| Command                   | Purpose                                                        |
| ------------------------- | -------------------------------------------------------------- |
| `yarn start`              | Dev server on :4200. It hot-reloads, so don't restart it       |
| `yarn check-types`        | Type-check only                                                |
| `yarn lint`               | Lint and auto-fix (`lint:check` for no fixes)                  |
| `yarn format`             | Prettier (`format:check` for no writes)                        |
| `yarn build`              | Production build; the only local check that catches SSR errors |
| `yarn test`               | All unit tests                                                 |
| `yarn e2e`                | Playwright, all browsers                                       |
| `yarn check:company-copy` | User-facing copy check                                         |

While working, run the narrowest test that covers the change, then the wider suite once at the end. `/verify` has single-file commands and how to prove a change in the running app.

## Conventions

Path-scoped rules in `.claude/rules/` load when you open a matching file. If your tool does not load them, read the ones that match your change.

For feature and bug-fix work, follow the `/self-serve-dev` skill (`.claude/skills/self-serve-dev/SKILL.md`): check the upstream API first, then build shared types, backend and frontend in that order.

### Code

- Every source file needs the MIT license header (`./check-headers.sh`).
- Shared interfaces, reusable constants and enums live in `@lfx-one/shared`: types in `interfaces/`, runtime values in `constants/`. Don't declare them inside `apps/lfx-one/`.
- PrimeNG is used only through the LFX wrapper components, and wrapper types follow PrimeNG's own component interface.
- Import standalone components directly, not through barrels.
- Reference `lfxColors` scales, never brand hex values.
- Guard browser-only APIs with `isPlatformBrowser`.
- Never nest ternaries. Stack vertically with `flex + flex-col + gap-*`, not `space-y-*`.
- When you fully replace a component, delete the old file and create the new one. Otherwise edit in place.

### Server and auth

- Use the user's bearer token (`req.bearerToken`). M2M tokens are only for requests with no session, or a single privileged upstream call after the route has authorized the user. Never overwrite `req.bearerToken` with an M2M token; pass it as a per-call override. Rules: `.claude/rules/server-rules.md`.
- `apps/lfx-one/src/server/middleware/auth.middleware.ts` is the authoritative list of which routes are public, optional-auth or protected. Read it rather than assuming.
- Check the upstream service's API contract before writing a proxy call. Never ship mock data or placeholder endpoints.

### Commits and PRs

Read `.claude/rules/commit-workflow.md` before creating a branch, commit, issue or PR. The essentials:

- Header: `type(scope): description`, lowercase, **at most 72 characters** (commitlint rejects longer). Types: `feat, fix, docs, style, refactor, perf, test, build, ci, revert`. `chore` is not allowed.
- Commit with `git commit --signoff -S`; DCO sign-off and GPG signature are both required. Missing sign-off: `/dco`.
- No AI co-author trailers.
- Track work in a GitHub Issue, never Jira. Branch as `<type>/issue-<number>` or `<type>/<repo>-<number>`, and reference the issue in the commit and PR body, not the PR title.
- One concern per PR, under about 1000 changed lines.
- Pre-commit checks headers, fixture data, formatting, lint and types across the repo. If it fails, fix the cause and retry.
- `.claude/hooks/guard-protected-files.sh` lists the protected files (this one included). Changing one needs code-owner review.

## Design source of truth

Design lives as HTML in a separate GitHub design repo, generated via Cowork sessions. **Not Figma.**

When implementing from a design:

1. Fetch the HTML from the design repo at the specified commit
2. Treat the markup as the visual spec — markup-faithful conversion expected
3. Convert to Angular component preserving structure
4. Add what HTML doesn't capture:
   - ARIA roles, focus management
   - Signals / `@Input` / state
   - Interactive states: hover, active, loading, error, empty
   - Responsive breakpoints
   - SSR safety (see `.claude/rules/ssr-safety.md`)

The HTML is the **visual** spec. Behavior needs explicit input.

For local auth issues (Authelia at `auth.k8s.orb.local`, broken cookies, client-secret fetch, session inspection), invoke the `/setup` skill.

## Pre-PR review

> **IMPORTANT — follow this exactly.** When the implementation is complete
> and committed and you are about to open a PR:
>
> 1. **Review once.** Load `/lfx-skills:lfx-pre-pr-review` with the Skill
>    tool and follow it: it tells you how to launch the reviewers. You run
>    **one** review round of the whole branch and land **all accepted
>    findings in exactly one fix commit** (none if there is nothing to fix).
>    Do not work from memory: **load the skill before launching the
>    reviewers**.
> 2. **Preflight.** Run the `Preflight` value below and make it pass. It is
>    deterministic checks, not a review: fix what it reports in its own
>    commit(s), as many as it takes, and rerun it — never the reviewers.
> 3. **Open the PR.** From then on there are **no local reviews of any
>    kind** — iterate only on the PR's bot and human feedback, still running
>    tests and checks. Where a `PR driver` is named below, load that skill and
>    follow it for that iteration instead of `/lfx-skills:lfx-pr-resolve`.

- KB review skill: `/lfx-self-serve-learnings-review`
- Preflight: `/lfx-self-serve-pr-readiness origin/main`, then `/preflight`

## Post-PR review

Once the PR exists, never run a local review of any kind (see **Pre-PR review** above). PR iteration uses Copilot and every other configured GitHub code-review agent/bot.

1. After every push, wait for the configured GitHub reviewers to finish reviewing the current head, then enumerate every unresolved review thread. Collect compatible feedback into a batch rather than making one-comment-at-a-time commits.
2. Work in an isolated background task when safe so the developer can continue. Never allow two writers to edit the same worktree or race commits or pushes; otherwise handle the feedback synchronously.
3. Verify every finding against the current head, actual runtime/API contracts, repository guidance, and approved PR scope. Never assume a bot is correct and never silently ignore a finding.
4. For a genuine in-scope issue, make the smallest focused fix and validate it. Otherwise, tell the developer why and post an evidence-backed rebuttal. Escalate architecture, security, ownership, and excluded-surface questions instead of guessing.
5. Comment before resolving every thread. For a fix, cite the fix commit and validation evidence; for a rebuttal, give the reason and evidence. Every thread must end fixed-and-explained or rebutted-and-explained.
6. Group compatible fixes into one signed/DCO commit, push, wait for reviews on the new head, and repeat until no unresolved actionable threads remain and required checks are green.
7. Do not merge as part of this automated iteration. Merge only after a separate explicit human instruction.

**A PR you did not author:** no local review and no writes. Summarise its open review threads and CI state. Don't commit, push, comment or resolve anything unless the user explicitly asks.

## Documentation currency

Before treating the implementation as complete (and so before the single **Pre-PR review** above):

- **User docs:** if the change adds, removes or visibly changes a feature, update the matching `docs/user/` articles in the same PR. Read `.claude/rules/user-docs.md` for how, and for the module-to-section table. Otherwise state "No user docs impact" in the PR.
- **Internal docs:** if a convention, contract or workflow changed, update this file, `.claude/rules/` and the affected architecture docs in the same PR. Checklist: `docs/reviews/docs-checklist.md`.
- **Build:** `yarn build` passes. Don't call the work done before it does.
