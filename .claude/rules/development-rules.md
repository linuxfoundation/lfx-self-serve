---
description: Shared package placement and testing rules
paths:
  - 'packages/shared/**'
  - 'apps/lfx-one/e2e/**'
  - '**/*.spec.ts'
  - '**/*.fixture.ts'
---

# Development Rules

## Shared Package

- All shared types, interfaces, and constants are centralized in `@lfx-one/shared` package
- Use TypeScript interfaces instead of union types for better maintainability
- Shared package uses direct source imports during development for hot reloading
- All interfaces, reusable constants, and enums should live in the shared package
- Types live in `interfaces/`, values live in `constants/`: `export type` (including derived aliases like `type Foo = (typeof BAR)[keyof typeof BAR]`) belongs in a `.interface.ts`; constants files export runtime values only. A derived alias goes in the interface file even when its source constant lives in `constants/` (import the constant to derive it)
- **No import-time side effects in `packages/shared/src`**: the package declares `"sideEffects": false`, so a file only computes its exports (no bare `import './x'`, no top-level `globalThis`/`window` writes or registration). See `docs/architecture/shared/package-architecture.md` § "Shared files have no import-time side effects"

## Testing

- **E2E tests use dual architecture** — both content-based (`*.spec.ts`) and structural (`*-robust.spec.ts`) tests
- **Always add `data-testid` attributes** when creating new components for reliable test targeting
- **Run the narrowest test that covers the change while you work, and the wider suite once at the end** — a single spec file first (commands in the `/verify` skill), then `yarn test:server` or `yarn test:app` for the half you touched. CI does not run Playwright, so also run the affected e2e specs for a user-visible or major change. Don't rerun a suite that already passed on unchanged code
- **Confirm a new test can fail** — break the code it covers and see it go red (`docs/architecture/testing/unit-testing.md` § "Verifying a test actually binds")
- **Use `data-testid` naming convention** — `[section]-[component]-[element]` for hierarchical structure
- **Test responsive behavior** — validate mobile, tablet, and desktop viewports appropriately
- **Never use real customer or personal data in fixtures** — organization names, account ids, emails, and company domains in tests must be synthetic (e.g. `acme-motors.example`, `vendor-corp.example`); take organization identities from `apps/lfx-one/e2e/fixtures/mock-data/synthetic-org.mock.ts`, whose invented account ids have the same shape the app validates. Copying a real payload from a bug report, support ticket or data query into a test is the most common way this leaks — redact it first. `check-fixture-emails.sh` (wired into `.husky/pre-commit` and CI) scans lines added to any file under `apps/lfx-one/e2e/` and any `*.spec.ts`/`*.fixture.ts`/`*.ndjson` file, and fails on: a denylisted organization name (any run of one to three words, compared case- and punctuation-insensitively, so `Acme Motors, Inc.`, `acme-motors` and `acmemotors.com` all match an `acmemotors` entry); a denylisted account id (exact, in its 18- or 15-character form); or an email address, or a quoted value of `website` or of any field or constant whose name ends in `domain` (e.g. `primaryDomain`, `SYNTHETIC_ORG_DOMAIN`), whose domain is not reserved (`.example`, `.test`, `.invalid`, `.localhost`, `example.com`/`.org`/`.net`). Both denylists store only SHA-256 hashes, so the script never names an organization or pairs an id with one. Editing a line that holds an old placeholder domain (e.g. `x.org`) flags it — switch it to a reserved domain in the same change. When an incident surfaces a real organization name or account id, add its hash to the script's denylists, as the script's comments describe (see #1674)
- When running tests to validate UI tests, use `reporter=list`
- **Code that runs outside Angular's own runtime must deep-import `@lfx-one/shared/utils/*.utils.ts`, never the `utils` barrel** — `form.utils.ts` and `vote.utils.ts` statically import `@angular/forms`, which throws at import time in a plain Node/tsx runtime with no `@angular/compiler` loaded (e.g. `apps/lfx-one/e2e/**`, standalone Node scripts). See `docs/architecture/shared/package-architecture.md` § "Non-Angular runtimes must avoid the `utils` barrel" (GH-2381)
- **`yarn e2e:check-collection` (from `apps/lfx-one`) is a cheap collection-integrity guard wired into CI** — it fails if any e2e spec throws while loading or collects zero tests, catching what the (currently disabled) full `yarn e2e` job would otherwise miss. See `docs/architecture/testing/e2e-testing.md` § "Collection Integrity Guard (CI)"
