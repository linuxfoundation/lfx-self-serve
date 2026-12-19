# Package Architecture

## Overview

The `@lfx-one/shared` package centralizes types, constants, utilities, enums, and validators used across the monorepo. It is the single source of truth for shared contracts between the Angular app (`apps/lfx-one`) and the Express SSR server.

## Package Organization

```text
packages/shared/src/
├── interfaces/       # TypeScript interfaces (.interface.ts suffix, one domain per file)
├── constants/        # Design tokens, API config, domain constants (.constants.ts)
├── enums/            # Shared string enumerations (.enum.ts)
├── utils/            # Browser-safe utility functions, generic + domain-specific (.utils.ts / .util.ts)
├── server/           # Server-only schema construction and form rendering; separate public entry point
├── validators/       # Angular reactive form validators (.validators.ts)
└── index.ts          # Main barrel export
```

Each subdirectory has its own `index.ts` barrel so consumers can import from a category path (`@lfx-one/shared/interfaces`, `@lfx-one/shared/utils`, etc.) without reaching into individual files. The canonical listing of what exists lives in the source tree — read `ls packages/shared/src/<dir>/` rather than chasing a doc enumeration.

## Import Patterns

```typescript
// Category imports — the default style
import { User, AuthContext, MeetingResponse } from '@lfx-one/shared/interfaces';
import { lfxColors, lfxFontSizes } from '@lfx-one/shared/constants';
import { MeetingType, VoteStatus } from '@lfx-one/shared/enums';
import { formatDate, stripHtml, isValidUrl } from '@lfx-one/shared/utils';
import { futureDateTimeValidator, editModeDateTimeValidator } from '@lfx-one/shared/validators';

// Express/server code only — never re-export this entry through the browser utils/root barrels.
import { envelopeSchema, renderMember360FormMessage } from '@lfx-one/shared/server';

// Deep imports into a specific file — use only when the category barrel doesn't
// re-export the symbol you need:
import { User } from '@lfx-one/shared/interfaces/auth.interface';
```

During development, TypeScript path mappings resolve `@lfx-one/shared/*` directly to `packages/shared/src/*`, so both the category form and the deep form hot-reload without a rebuild. Production builds go through `tsc` (see Build Process below).

Both forms resolve via the `apps/lfx-one/tsconfig.json` `paths` mapping above, not through `packages/shared/package.json`'s `exports` map — that map only declares `"./utils"` and `"./src/*"`, with no `"./utils/*"` wildcard for the deep form. This is a pre-existing divergence between the two resolution mechanisms (see GH-2381), not something to fix as part of a deep import.

### Non-Angular runtimes must avoid the `utils` barrel

`utils/form.utils.ts` and `utils/vote.utils.ts` both statically import `@angular/forms`, which pulls in `@angular/common`'s `PlatformLocation` and hits a JIT-compile path that throws when `@angular/compiler` isn't loaded. Angular's own build/dev-server pipeline always has the compiler available, so this is invisible from `apps/lfx-one/src/`. Playwright's plain Node/tsx runtime does not load the compiler, so importing anything from the `utils` barrel there — even a symbol that has nothing to do with forms — throws at import time.

**Rule: code that runs outside Angular's own runtime (Playwright specs/helpers under `apps/lfx-one/e2e/`, standalone Node scripts, etc.) must deep-import the specific `.utils.ts` file it needs, not `@lfx-one/shared/utils`,** even when the barrel already re-exports the symbol — this is a second sanctioned case for deep imports, alongside "the barrel doesn't re-export it."

The pure vote participation and result shaping live in `utils/vote-participation.utils.ts` and `utils/vote-results.utils.ts`, which import no `@angular/*` or `date-fns` and so load in plain Node; `vote.utils.ts` re-exports them, so existing imports are unchanged. `utils/vote-participation.fixtures.json` is the contract for the participation rules: its spec runs it here (inputs are the vote's count/status/time fields plus an optional `awaitingInvitationCount`, default false, for the counting state), and lfx-mcp#193 (Go) runs the same file rather than sharing code.

`@lfx-one/shared/server` is the separate public entry point for Node schema consumers. It exports validation and neutral document/ranking helpers without loading the browser `utils` barrel. The root and browser category barrels must not re-export it.

### Shared files have no import-time side effects

`packages/shared/package.json` declares `"sideEffects": false`. That tells the build (esbuild) that importing a shared file does nothing by itself, so a barrel (`@lfx-one/shared`, `@lfx-one/shared/utils`, `@lfx-one/shared/constants`) brings into a chunk only the files whose exports that chunk uses. Without the flag, every file a barrel re-exports went into the initial bundle as soon as one eager file imported the barrel (dozens do, among them `app.config.ts`, `app.routes.ts`, the route guards and `account-context.service.ts`), and the initial bundle sat at its 4 MB budget (linuxfoundation/lfx-self-serve#7522). Campaign-only code therefore stays in the lazy campaigns chunk even when the barrel re-exports it, and new shared code goes in the barrels as usual.

**Rule: a file in `packages/shared/src` does nothing at import time except compute its own exports.** No global registration, polyfills, `window`/`globalThis` writes or bare side-effect imports (`import './x'`): with `"sideEffects": false` the build may drop them. Code that needs such an effect runs it from the app (`main.ts`, a provider), not from `packages/shared`. Top-level values built from pure calls (`new Set(...)`, `.map(...)`, zod schemas) are fine.

Some campaign files are still deep-imported (`@lfx-one/shared/utils/<file>.utils`, `@lfx-one/shared/constants/<file>.constants`) and not re-exported, from before the flag was added. That still works; it is no longer needed to keep them out of the initial bundle.

## What Goes Where

### Interfaces (`interfaces/`)

All TypeScript interfaces **and type aliases** live in this package — **including component-specific prop interfaces** — so types are discoverable from one place and reusable without refactoring.

- File suffix: `.interface.ts`; one domain per file (e.g. `meeting.interface.ts` owns all meeting-shaped types).
- Prefer `interface` over union types where it makes the shape extensible.
- Add JSDoc for non-obvious fields (especially ones that mirror upstream Go/Goa API shapes).
- **Type aliases live here too, including derived aliases** such as `type Foo = (typeof BAR)[keyof typeof BAR]`. The alias belongs in the interface file even when the `BAR` constant it derives from lives in a constants file — import the constant into the `.interface.ts` to derive the alias. (The constant is used only in a type position via `typeof`, so the import is erased at compile time and creates no runtime dependency cycle.)

### Constants (`constants/`)

Design tokens, API endpoint config, and static lookup data (countries, timezones, t-shirt sizes, etc.).

- Use `as const` assertions for immutable values.
- Export **runtime values only** — `const`, `as const` objects, `Set`s, arrays. No `export type` / `export interface`; a type derived from a constant goes in the matching `.interface.ts` (see Interfaces above).
- Group by domain file. Subdirectories are allowed for large groupings (e.g. `meeting-templates/`).

### Enums (`enums/`)

Shared enumerations used on both sides of the wire.

- File suffix: `.enum.ts`.
- Prefer string enums so values are readable in logs, JSON payloads, and upstream filters.

### Utilities (`utils/`)

Pure functions, split into two groups:

- **Generic** — domain-free helpers: date/time formatting (timezone-aware via `date-fns-tz`), string manipulation, URL parsing, file type detection, HTML sanitization, Angular form helpers, color math.
- **Domain-specific** — helpers tied to a feature shape: meeting transformations and RSVP calculations, poll/vote/survey status derivation, project context helpers, committee/badge/reward logic, insights URL builders, marketing/flywheel computations, etc.

Conventions:

- File suffix: `.utils.ts` (or `.util.ts` for older single-purpose files).
- Keep functions pure — no side effects, no I/O.
- Security-sensitive utilities (URL validation, file type checking) should block dangerous inputs by default.
- Keep runtime dependencies minimal. Currently `date-fns`, `date-fns-tz`, `sanitize-html`, and `zod`.
  Member 360 uses `zod` only through `@lfx-one/shared/server` to mirror its upstream form and output schemas.
  Inferred interfaces use type-only imports; browser utilities (including the ranking policy) do not construct or re-export those schemas.
  `sanitize-html` is the exception that proves the rule: HTML sanitization has to PARSE rather
  than pattern-match, and three hand-rolled scanners preceded it. A pattern matcher cannot see
  `<image>`, unquoted `background=`, spliced tags or a mismatched close tag, and tightening one
  against them starts deleting ordinary copy instead. Note it reaches the browser bundle through
  the `utils` barrel -- tracked in #2845.

### Validators (`validators/`)

Reusable Angular reactive form validators, one file per domain.

- File suffix: `.validators.ts`.
- Export as standalone `ValidatorFn` functions (one per rule), grouped by domain in the file.
- Import path: `@lfx-one/shared/validators`.

```typescript
import { futureDateTimeValidator, editModeDateTimeValidator, voteOptionValidator } from '@lfx-one/shared/validators';
```

## Adding New Items

1. Find or create the right domain file in the appropriate subdirectory (e.g. `interfaces/meeting.interface.ts`).
2. Add the interface, constant, enum, util, or validator following the conventions above.
3. Export from that subdirectory's `index.ts` barrel.
4. Import via the category path (`@lfx-one/shared/interfaces`) from consuming code.

No rebuild is needed during development — path mappings resolve directly to source.

## Build Process

The package is built with plain `tsc` (no bundler). Outputs declarations alongside JS for downstream workspace consumers.

```bash
# From the repo root
yarn build           # builds everything including @lfx-one/shared
yarn check-types     # type-check only, no emit

# Or scoped
yarn workspace @lfx-one/shared build
yarn workspace @lfx-one/shared check-types
```

TypeScript targets ES2022 with strict mode and `moduleResolution: "bundler"`; see `packages/shared/tsconfig.json` for the canonical emit config.

`check-types` runs `tsc --noEmit -p tsconfig.spec.json`, which extends the emit config and drops the `**/*.spec.ts` exclusion so spec files are type-checked against the interfaces they claim to satisfy. The emit build (`yarn build` → plain `tsc`) still uses `tsconfig.json` and keeps `dist/` free of spec output. Without this spec pass, adding a required field to a shared interface would silently desync every fixture typed against it — the fixture's transpile-only Vitest run would still pass, and the drift would surface as a runtime assertion (or a stray `undefined`) instead of a compile error. See `packages/shared/tsconfig.spec.json` for the config and `docs/reviews/shared-and-sql-checklist.md` § 5a for the fixture-builder convention this pass enforces.

## Dependencies

- **Runtime** (within `packages/shared/`): `date-fns`, `date-fns-tz`, `sanitize-html`, `zod` — the runtime deps inside the shared package. Other repo-wide runtime deps live in the root `package.json`.
- **Peer**: `@angular/core`, `@angular/forms`, `rxjs`, `@fullcalendar/core`, `chart.js`, `snowflake-sdk` — see `packages/shared/package.json` for the canonical list and version ranges.

Keep runtime deps minimal. Prefer peer dependencies for framework-specific types so consumers control the version.

## Best Practices

- **File naming**: Use the canonical suffix (`.interface.ts`, `.constants.ts`, `.enum.ts`, `.utils.ts`, `.validators.ts`) so tooling and grep work consistently.
- **Interfaces everywhere**: Even component-specific prop types live here — no local `interface Foo {}` declarations inside `apps/lfx-one/`.
- **Types in `interfaces/`, values in `constants/`**: `export type` (including derived aliases like `(typeof CONST)[keyof typeof CONST]`) belongs in a `.interface.ts`; constants files export runtime values only.
- **Prefer `interface` over union types** for shapes you might extend.
- **Optional properties**: Use `?` for fields that may be undefined rather than `| undefined` in unions.
- **Pure utils**: Utilities should not import from `apps/lfx-one/` — the dependency direction is one-way (app depends on shared, not vice versa).
