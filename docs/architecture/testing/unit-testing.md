# Unit Testing Architecture

Unit tests run under [Vitest](https://vitest.dev/) in **two halves** (three spec sets — see the
table below), because the two halves of this app run in two different places. Server code under `src/server/` is plain Node; app code
under `src/app/` is Angular components and services that need templates compiled and a DOM to
render into. One runner configuration cannot serve both without giving each half an environment
it does not want, so there are two — wired to the same `yarn test`.

| Half    | Specs                     | Runner                                 | Environment | Config                                |
| ------- | ------------------------- | -------------------------------------- | ----------- | ------------------------------------- |
| Server  | `src/server/**/*.spec.ts` | `vitest run`                           | `node`      | `vitest.config.ts`                    |
| Scripts | `scripts/**/*.spec.mjs`   | `vitest run`                           | `node`      | `vitest.config.ts`                    |
| App     | `src/app/**/*.spec.ts`    | `ng test` (`@angular/build:unit-test`) | `jsdom`     | `angular.json` + `tsconfig.spec.json` |

Build-time scripts under `scripts/` ride the server runner: they are plain Node with no Angular or
DOM involvement, so they need the same environment `src/server/` does. They are listed separately
only because the path does not fall under `src/`.

`*.integration.spec.ts` files ride the same server runner and need no separate configuration. They
exist where a unit test structurally cannot see the behaviour, such as socket or response-lifecycle
semantics that a substituted `Readable.from()` request does not have. Reach for one only when that is
the case — a fake is cheaper everywhere else.

```bash
yarn test          # local: server then app; root Turbo also runs shared tests
yarn test:server   # server only — fast, no Angular compile
yarn test:app      # app only
```

The app workspace's `yarn test` runs the two halves **serially and unconditionally** and exits with the worse of the two statuses,
rather than chaining them with `&&`. A failing server spec must not stop the app half from
running: the point of splitting them is that each half reports independently, and a local run that
shows only the first failure sends you back for a second round to discover the second. At the
repo root, Turbo also runs the shared package's tests. CI uses independent jobs instead of this
local wrapper.

That lives in `scripts/run-tests.mjs` rather than in the `package.json` script, because
`yarn run` executes scripts in **Yarn's own portable shell, not `sh`**. That shell has no `$?`
and no `$(( ))` — it globs the `?` (`No matches found: "?"`) and then hands `process.exitCode`
a `NaN`, which fails the run for a reason that has nothing to do with the tests. A one-liner
that works when pasted into your terminal can still be broken under `yarn test`, so verify
changes to it **through `yarn test`**, not by running the pieces by hand.

Keep the two sets disjoint. A server spec picked up by the Angular builder pays for a browser
environment it never uses; an app spec picked up by `vitest.config.ts` fails on the missing
template compiler.

## CI execution

The **Quality Checks** workflow (`.github/workflows/quality-check.yml`) runs these jobs
independently, so a failure in one does not prevent the others from reporting:

- Static Checks, as four parallel jobs:
  - `guards`: fixture-data, company-address and company-copy guards, plus the campaign spec
    growth warning. It installs no dependencies and is the only job that fetches full history.
  - `format`: `yarn format:check`, with a restored prettier cache (see
    [Prettier and tsc caches](#prettier-and-tsc-caches)).
  - `lint`: `yarn lint:check`, its three ESLint runs in sequence on an 8 GB heap. It has no cache.
  - `types`: `yarn check-types` (shared's `tsc`, then apps/lfx-one's `docs:build` and its four
    `tsc --noEmit` projects) with a restored `tsc --incremental` cache, then E2E collection (no
    browser execution).
- `build`: the full `yarn build`.
- `unit-tests`: a matrix with `fail-fast: false` of three server shards (Vitest `--shard=1/3`,
  `2/3` and `3/3`) and the shared package suite. Each server shard builds the shared package and
  runs `docs:build` first.
- `frontend-tests`: an app-spec matrix of shards 1–30, also with `fail-fast: false`. Each shard
  builds the shared package and runs `docs:build` before executing its app specs. A shard compiles
  only its own specs and skips type checking (`NG_BUILD_TYPE_CHECK=0`), so a type error in a spec
  fails the `types` job, not the shard (see [Running an app shard locally](#running-an-app-shard-locally)).

The final `quality-checks` job retains the check name **Code Quality Checks**. It runs with
`always()` and succeeds only when **every** required job succeeds; a skipped, cancelled, or
failed dependency cannot produce a green aggregate check.

### Incremental compiler caching

Angular's disk cache is enabled for both local development and CI through
`cli.cache.environment: "all"` in `apps/lfx-one/angular.json`. The production-build job
restores and saves **only** `apps/lfx-one/.angular/cache`. Its namespace includes the runner
OS/architecture, resolved Node version, dependency and build-configuration hash, and production
mode. Each successful source revision
gets a new cache key; the matching namespace can restore earlier incremental state. Angular still
validates the current source inputs.

Cache hits never skip a build or test command. Compiled application outputs, test results, and
Turbo task-success records are not persisted. In particular, restoring `.turbo` would need a
separate audit of environment hashing and validation semantics; compiler caching is not task caching.

Only successful main pushes, same-repository pull requests, and manual runs save caches. Fork
pull requests and merge-queue runs may restore accessible caches but do not save them. Compiler
caches can contain transformed source: keep deployment secrets and generated secret-bearing
configuration out of these jobs, and never consume PR-scoped caches from privileged deployment jobs.

The first production run populates the cache. Frontend shards do not transfer persistent caches:
benchmarking showed too little warm-compilation improvement to justify transfer/storage overhead.
Compare compilation and cache-transfer durations on later runs before extending cache persistence
to another job. From `apps/lfx-one`, `yarn ng cache info` reports
the effective setting and cache size; `yarn ng cache clean` clears this workspace's compiler state.

### Prettier and tsc caches

The `format` and `types` jobs restore and save per-file caches under `node_modules/.cache/`:

- **tsc, local and CI.** Each `tsc --noEmit` call in shared's and apps/lfx-one's `check-types`
  scripts passes `--incremental` and a `--tsBuildInfoFile` under `node_modules/.cache/tsc/`, so a
  local `yarn check-types` (including the pre-commit hook's) uses the same files as CI. Keep these
  flags on the command line, not in a tsconfig: the Angular builder and type-aware ESLint read those
  files too.
- **Prettier, CI only.** The `Check formatting` step appends `--cache --cache-strategy content` and
  a `--cache-location` under `node_modules/.cache/prettier/` to `yarn format:check`. The content
  strategy matters because a fresh checkout resets every mtime. The root script stays uncached on
  purpose (see below).

Both jobs follow the `build` job's Angular cache pattern: a key of a namespace plus `github.sha`,
`restore-keys` set to the namespace, and the same save rules. Each namespace hashes the runner
OS/architecture, the resolved Node version, `yarn.lock`, `.yarnrc.yml` and the root
`package.json`, plus the tool's own configuration. For prettier that is both `.prettierrc.js` and
both `.prettierignore` files. For tsc it is the workspace `package.json` files and every tsconfig
that `check-types` reads, including `.storybook/tsconfig*.json`. The prettier flags live in the
workflow file, which is not in the key, so bump the `prettier-ci-v1` prefix when they change.

Unlike the Angular cache, these caches hold per-file **results**. They are safe because each result
depends only on things the tool itself or the key checks:

- Prettier skips a file only when its content checksum and a hash of the prettier version, the Node
  version and the file's resolved options all match the stored entry. A file it reformats is
  dropped from the cache. Plugin versions are not in that hash, which is why `yarn.lock` is in the
  key.
- A **parse error** is the exception. Prettier 3.7 neither updates nor drops that file's entry, and
  then records the file's new checksum next to the old passing result, so the next run with the
  same cache passes the broken file. CI stays correct only because a failed run never saves. That
  is why the save step requires `success()`, why the check step must never get `continue-on-error`,
  and why local runs do not use this cache.
- `tsc` identifies each file by a hash of its content, re-checks every file whose content or
  dependencies changed, and replays the stored errors of files it does not re-check, syntax errors
  included. It discards a `.tsbuildinfo` written by another TypeScript version. After a compiler
  option change it keeps the stored state, but when the changed option can affect type errors (a
  `strict` flag, for example) it drops the stored errors and re-checks every file. When a file's declarations change, tsc re-checks its importers and every file
  that depends on one of them, directly or not. Almost every app file imports a `@lfx-one/shared`
  barrel, so a `packages/shared` change that touches a declaration (a new export, a changed
  signature, even a JSDoc edit) costs close to a cold check. Nearly every PR that touches shared
  does. That is correct, not a cache bug, and #6873 found no safe way around it.

A cold `tsc --noEmit` build stores each file's content hash as its signature. The first later edit
to a file is compared against that hash, so it re-checks everything that depends on the file even
when its declarations are unchanged. Building the cache with declaration emit avoids this, but
replays of recent PRs gained nothing from it, so CI does not do it (#6873).

ESLint has no cache and must not get one: lint is type-aware, and `eslint --cache` can report a
stale pass when a file's dependencies change but the file does not. To reset the local tsc cache,
delete `node_modules/.cache/tsc`.

### Running an app shard locally

From `apps/lfx-one`, after building `@lfx-one/shared` and running `yarn docs:build`:

```bash
node scripts/run-app-test-shard.mjs 1/4         # execute the first of four shards
node scripts/run-app-test-shard.mjs 1/4 --list  # print the partition without executing tests
```

The caller supplies those build prerequisites; the shard runner does not perform them. It
discovers `src/app/**/*.spec.ts` and assigns files deterministically using weighted greedy
balancing: checked-in historical timing weights in `scripts/frontend-test-durations.json` supply the
weights, with a one-second default for other or new specs. Every shard validates that the whole
plan is exhaustive, disjoint, and nonempty. Invalid arguments fail, as does a change to the
Angular test configuration's include/exclude discovery contract that the runner does not support.

Each run writes a temporary tsconfig under the OS temp directory and passes it with `--ts-config`.
It extends `tsconfig.spec.json`, lists only the shard's specs in `files`, keeps the rest of that
config's `include` (the `.d.ts` globs and `src/test-providers.ts`), and is deleted when the run
ends, including on `SIGINT` or `SIGTERM`. Without it, `tsconfig.spec.json`'s `src/app/**/*.spec.ts`
include makes Angular analyze every app spec in every shard, whatever `--include` selects (#6789).

CI also sets `NG_BUILD_TYPE_CHECK=0` on the shard step, which turns off semantic diagnostics in the
build: TypeScript type errors and Angular template type checking. Two consequences:

- A spec type error fails `Static Checks (types)`, whose `tsc --noEmit -p tsconfig.spec.json` covers
  every app spec. The frontend shard still fails on a syntax error, an unresolvable import or a
  failing assertion.
- Templates of test-host components declared inside spec files are no longer type-checked
  anywhere. App templates still are, by the production `build` job.

`NG_BUILD_TYPE_CHECK` is undocumented. `@angular/build` reads it in
`src/utils/environment-options.js` (`useTypeChecking`); re-check it on an Angular upgrade. A local
run type-checks unless you set the variable yourself.

A spec file is the smallest unit a shard can hold, and one file runs serially on one worker, so a
single long file sets the floor for its shard no matter how many shards exist. Keep each app spec
within the runtime budget below; split a longer one by top-level `describe` into
`<name>.component.<group>.spec.ts` files, with shared setup in a `<name>.spec-helper.ts` beside
them.

### Per-file runtime budget

After its specs finish, each shard reads Vitest's per-file lines
(`✓ lfx-one spec-app-….spec.js (74 tests) 5735ms`) and fails if a file breaks the budget
(`scripts/lib/check-spec-budget.mjs`, #5980):

| Rule                                                        | Budget | CI fails above |
| ----------------------------------------------------------- | -----: | -------------: |
| Total time per spec file                                    |   20 s |           40 s |
| Average per test, for files that run 3 s or longer in total | 150 ms |         300 ms |

- **Noise margin.** CI fails only at 2× a limit. Shards run files in parallel on a shared runner,
  and files with the same test count varied by up to 1.8× between two main runs (p90 1.48×); one
  unchanged file reached 2.06× its recorded time in a merge queue run. A tighter line would fail PRs
  that did not touch the file.
- **Pull requests only.** The budget fails pull request runs (and local runs). On merge queue and
  `main` runs a violation is a warning annotation, so a noisy runner never drops an unrelated PR from
  the queue; the PR that slowed a file is the one that gets stopped.
- **Ratchet baseline.** `scripts/spec-budget-baseline.json` lists every file whose time plus 25%
  headroom exceeded a budget on main run 45292906999, at that time plus 25%. A listed file is held
  to the larger of the budget and its own entry, so it fails only when it gets slower than it was:
  2.5× its recorded time once the noise margin applies. Nothing on main fails today.
- **Tighten, never loosen.** When you speed up a listed file, lower or delete its entry in the same
  PR. Do not raise an entry to make a slower spec pass. `--write-budget-baseline` on the refresh
  script below regenerates the whole file from one run (it accepts a single `--run`), which resets the ratchet; use it only when
  the budget itself changes.
- **Splitting a listed file.** The baseline is keyed by path, so the new files fall back to the
  budget. Delete the old entry and give each new file the old `msPerTest`, never more. Splitting
  does not lower the per-test cost, so without it a file listed for `msPerTest` fails as soon as it
  is split. A part also gets `seconds` only when its time plus 25% still exceeds the 20 s budget,
  measured on your pull request's own run and never above the old entry's `seconds`.

When a shard fails with `Spec runtime budget: <file> took …`:

1. Reproduce locally with `yarn ng test --watch=false --include=<file>` and look for the slow
   tests, usually full renders, real timers or a large `TestBed` setup repeated per test.
2. Move logic tests to the cheapest test that proves them (see
   [Choose the cheapest test](#choose-the-cheapest-test-that-proves-the-behaviour)): a pure function,
   then the state-only fixture, and a full render only for DOM behaviour. Replace real waits with
   fake timers.
3. If the file is simply large, split it by top-level `describe` as above.
4. If a runner was unusually slow, the other files in that shard will show it too; re-run the job.

The Static Checks `guards` job also **warns** (an annotation, never a failure) when a PR adds more
than 300 net lines to campaign specs (`modules/dashboards/campaigns/**/*.spec.ts`), or adds a
`TestBed.createComponent(` with no `STATE_ONLY` test, `StateOnly*` subclass or `*ComponentUnderTest()`
helper within 10 lines (`scripts/check-campaign-spec-growth.mjs`).

### Shard weights

`scripts/frontend-test-durations.json` holds the seconds of every spec that ran for 3 s or longer,
rounded to 0.1 s: the median of each spec's time across the last 4 green pushes to main.
`scripts/refresh-test-durations.mjs` rebuilds it from those runs' Frontend Tests job logs and reports
how far the weights moved (the summed change over the summed old weight, counting a file under 3 s as
one unit, as the planner does).

The median matters because runner speed alone varies a lot: weights built from a single run moved
past the old 20% threshold between two runs of the same code, while the median of 4 runs keeps that
noise well under the 25% threshold (#7638). The threshold catches broad slowdowns, such as many large
specs doubling or the whole suite running markedly slower. One spec getting slower barely moves the
total; the per-file runtime budget above catches that.

The **Frontend Test Weights** workflow (`.github/workflows/frontend-test-weights.yml`) runs it every
Monday and on demand. When the weights moved more than 25% it goes red, and its summary and
`frontend-test-durations` artifact hold the new file. It does not open the PR itself: a PR pushed
with `GITHUB_TOKEN` does not trigger the required Quality Checks, and commits here must be signed by
a person. `--run` downloads the job logs with `gh api --allow-escape-sequences`, so it needs gh
2.97.0 or later. To refresh, from `apps/lfx-one`, pass the same 4 runs (newest first; the workflow
summary prints the command):

```bash
node scripts/refresh-test-durations.mjs --run <newest-id> --run <id> --run <id> --run <id>          # report the drift only
node scripts/refresh-test-durations.mjs --run <newest-id> --run <id> --run <id> --run <id> --write  # rewrite the file
```

Then commit the file with `git commit -S --signoff` and open a `test(ci): …` PR. Refresh by hand too
after splitting or adding a large spec, so the plan stays balanced before the next scheduled run.
The new files exist only on your branch, so pass `--run` your pull request's own green Quality
Checks run; the file's note then names the branch rather than main.

Execution still uses the Angular unit-test builder, with the shard's temporary `--ts-config`, an
explicit `--include` per assigned file and `--watch=false`, not vanilla Vitest. The Angular builder does not support native
sharding. This CI partitioning leaves the local `yarn test` wrapper unchanged.

## The app-side builder

App specs go through the **`@angular/build:unit-test`** builder rather than a hand-rolled Vite +
Angular plugin setup. The builder is released by the Angular team alongside the framework and
carries the framework's compatibility contract — not a promise that the two resolve to the same
version (`@angular/build` is 20.3.42 here against a 20.3.34 framework; they are independent
packages) — and it reuses the application build (`buildTarget: lfx-one:build:development`) —
which is what makes `templateUrl`, `styleUrls`, and the `@lfx-one/shared/*` path aliases resolve
in specs exactly as they do in the app. Nothing about the module graph is re-described in a
second config file, so nothing about it can drift.

> The builder prints `NOTE: The "unit-test" builder is currently EXPERIMENTAL` on every run.
> That is expected. The API surface used here is small — `buildTarget`, `tsConfig`, `runner`,
> `providersFile`, `include` — and all of it is the documented shape.

### Why `apps/lfx-one` runs Vitest 4 under Angular 20

The builder does not bundle Vitest. It imports Vitest's Node API from the workspace, so the
version it runs against is a real compatibility constraint, not a formality.
`@angular/build@20.x` declares `"vitest": "^3.1.1"`, and support for Vitest 4 first appears in
`@angular/build@21.x`.

Both workspaces are on **`vitest: ^4.1.12`** anyway. Vitest 3 depends on `tinypool` 1.x, which
has no patched release for its critical advisories, so staying on Vitest 3 would have kept those
Dependabot alerts open until the Angular 21 upgrade. The move was validated by running the whole
app suite on Vitest 4.1.12 (about 13,300 specs), not a sample.

Expect yarn to print a peer warning that `vitest` 4.1.12 doesn't satisfy what `@angular/build`
requests. That warning is known and intended, so don't silence it with `packageExtensions` or
`peerDependencyRules`; it stays visible until the upgrade removes it. The remaining risk is a
later 20.x patch of `@angular/build` that relies on a Vitest 3 internal, such as the runner or
pool API. **If a `@angular/build` bump breaks `yarn test:app` with an unfamiliar runner error,
check this mismatch first.**

The Angular 21 upgrade, where the builder's peer range covers Vitest 4 and this section goes
away, is tracked in linuxfoundation/lfx-self-serve-ops#1199.

`browsers` is deliberately **omitted**, which selects jsdom on Node. That keeps unit tests free
of a browser download and a browser's startup cost; real-browser coverage is the E2E suite's job
(see [E2E Testing](./e2e-testing.md)), and duplicating it here would buy nothing.

## Zoneless change detection

This application is zoneless (`provideZonelessChangeDetection()` in `src/app/app.config.ts`) and
**zone.js is not a dependency**. A TestBed left on the default zone-based scheduler would either
fail to boot or — worse — pass under change-detection semantics the application does not use.

So the provider is installed once, for every spec, via `providersFile`:

```ts
// apps/lfx-one/src/test-providers.ts
export default [provideZonelessChangeDetection()];
```

A spec cannot forget it, and no spec needs to repeat it. Keep that file to providers that are
true of _every_ spec — anything one spec needs (an HTTP testing backend, a router harness, a fake
service) belongs in that spec, where a reader can see it.

The practical consequence for writing specs: **`await fixture.whenStable()`, not
`fixture.detectChanges()`**. Setting an input and awaiting stability is what lets the zoneless
scheduler flush, and it is also the assertion that it flushed at all.

```ts
fixture.componentRef.setInput('selectedFilter', 'kubecon');
await fixture.whenStable();

expect(pill('kubecon').getAttribute('aria-pressed')).toBe('true');
```

### Fast tests without changing scheduling semantics

Use virtual time for deliberate debounce and retry delays, rather than shortening production
timeouts or waiting for them in real time. In RxJS debounce tests, selectively fake `Date`,
`setInterval`, and `clearInterval`; leave Angular's timeout/animation-frame scheduling real.
Flush the Angular effect that schedules the debounce **before** advancing time, then render and
await stability. Preserve intermediate assertions that intentionally run before the debounce fires.

Retry-budget tests must advance both timers and `Date`, because elapsed-time guards read the
clock. Attach the promise's rejection assertion before asynchronous timer advancement so a
rejection cannot become unhandled. Keep boundary cases and read-count assertions intact. Destroy
fixtures or reset TestBed before restoring real timers, and clear pending virtual timers in teardown.

Expensive module initialization can be shared within a fixed-configuration suite while stdout
spies, mutable state, environment restoration, and filesystem scratch directories remain isolated
per test.

### Choose the cheapest test that proves the behaviour

A full render of a large component costs hundreds of milliseconds per test; a pure function costs
well under one. Pick the first of these that can prove what the test is about:

1. **A pure function.** Rule logic (validation, payload building, draft mapping) belongs in
   `packages/shared/src/utils/` or a plain function beside the component, tested as table rows.
2. **An empty-template subclass** for state on a component: form validity, computed signals,
   request payloads, draft and persistence state. The subclass keeps the real inputs, forms,
   services, signals and effects, and `detectChanges()` still runs the same change-detection and
   effect cycles; only the DOM is gone.
3. **A full render** only for DOM behaviour: rendered text, aria, focus, child bindings, lazy
   panels, handoffs, and anything that queries `nativeElement` or `debugElement`.

The recipe for step 2, as the campaign implementation tab does it in
`implementation-tab.spec-helper.ts` (#5980):

```ts
@Component({ selector: 'lfx-implementation-tab-state-only', template: '', providers: [DialogService] })
export class StateOnlyImplementationTab extends ImplementationTabComponent {}

// in the spec: mount through the helper, and mark each state-only test
trackStateOnlyTests();
beforeEach(async () => {
  fixture = TestBed.createComponent(tabComponentUnderTest());
  // …
});
it('refuses a malformed conversion action', STATE_ONLY, () => {
  /* assertions on signals and forms only */
});
```

The campaigns page has the same fixture in `campaigns.spec-helper.ts`: `StateOnlyCampaignsComponent`,
its own `STATE_ONLY`, `trackStateOnlyTests()` and `campaignsComponentUnderTest()`.

- **Subclass, never `TestBed.overrideTemplate` on the component itself.** TestBed drops overrides
  after each test, so the whole template recompiles every time (about 250 ms a test); the subclass
  compiles once. `@Component` metadata is not inherited, so redeclare any component-scoped
  `providers`.
- **A test on the empty template must not touch the DOM**, directly or through a helper.
- **An absence check is trivially true with no DOM.** A test asserting that something is _not_
  rendered (`querySelector(...)` is `null`, a count of zero) passes on the empty template whether or
  not the rule holds, so it stays on the full render even though it goes green on the subclass.
- **Prove the fixture runs the logic:** break a rule the state-only tests cover and confirm they
  fail before relying on them.

## Writing an app spec

```ts
// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { FilterPillsComponent } from './filter-pills.component';

describe('FilterPillsComponent', () => {
  let fixture: ComponentFixture<FilterPillsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FilterPillsComponent] }).compileComponents();
    fixture = TestBed.createComponent(FilterPillsComponent);
    fixture.componentRef.setInput('options', options);
    await fixture.whenStable();
  });
});
```

Conventions, all of which the existing specs follow:

- **Import vitest symbols explicitly** (`import { describe, expect, it } from 'vitest'`) rather
  than relying on globals — this matches the server specs and keeps a spec readable in isolation.
- **Components are standalone**, so they go in `imports`, not `declarations`.
- **Set signal inputs with `fixture.componentRef.setInput(...)`.** Assigning to the instance
  property does not work for `input()` signals.
- **Query by `data-testid`**, the same contract the E2E specs rely on
  (see [E2E Testing](./e2e-testing.md#data-testid-architecture)). A spec that queries by CSS class
  breaks on a Tailwind change that changed nothing a user can perceive.
- **License header on every spec file** — enforced by `license-header-check.yml`.

`src/app/**/*.spec.ts` is type-checked against `tsconfig.spec.json`. Locally, a type error fails
`yarn test` before any test executes. In CI the frontend shards skip that check, and the `types`
job's `yarn check-types` fails on it instead (see
[Running an app shard locally](#running-an-app-shard-locally)). The server specs' Vitest run is transpile-only, so they are
type-checked against `tsconfig.server-spec.json` instead. `yarn check-types` runs both passes.

`tsconfig.app.json` excludes every `*.spec.ts`. The specs are the largest block of TypeScript in
the app, and leaving them in the build program pushed `ng build`, `ng serve` and typed linting past
Node's default heap. Keep specs out of it. A new spec location needs to be covered by one of the
two spec configs and by the matching `parserOptions.project` override in `eslint.config.js`.
`yarn lint` / `lint:check` go through `scripts/run-eslint.mjs`, which lints in three processes:
the app (plus the stories, through the Storybook project), app specs, and server specs. One process
holding every program outgrows Node's default heap.
`scripts/release-build-inputs.spec.mjs` guards this.

The shared package's specs (`packages/shared/src/**/*.spec.ts`) get the same treatment through a
separate route: the Vitest runs are transpile-only (esbuild), so `packages/shared/tsconfig.spec.json`
carries the type-check pass and is what the package's `yarn check-types` runs (see
[Package Architecture](../shared/package-architecture.md#build-process)). Fixtures typed against
shared interfaces stay in sync at compile time rather than silently desyncing on a required-field
add; the fixture-builder convention is codified in
[shared-and-sql-checklist § 5a](../../reviews/shared-and-sql-checklist.md#5a-shared-spec-fixtures-use-typed-builders-not-as-cast-literals-should-fix).

Specs are also **linted like any other source file**. `**/*.spec.ts` used to sit in
`eslint.config.js`'s ignore list, which meant every spec in the repo was exempt from the rules
the code it tests must follow — a test file is the last place that should be, since a fake that
quietly breaks a rule is how a fake stops modelling the real thing. The exemption is gone.

## Verifying a test actually binds

A test that passes proves nothing on its own — a fake that short-circuits, or an assertion that
never reaches the code under test, passes just as green as a real one. **Before trusting a new
test, mutate the code it covers and confirm it fails, with a diagnostic that names the real
defect.** If the mutation stays green, the test is decorative and should be rewritten or deleted.

Watch for the failure mode where the _mutation itself_ silently doesn't apply — an edit whose
pattern matched nothing looks exactly like a non-binding test. Confirm the mutation landed
(`git diff`) before concluding anything from a green run.

The two specs added with this harness were each verified this way:

| Mutation                                           | Expected failure                        |
| -------------------------------------------------- | --------------------------------------- |
| `test-providers.ts` → `export default []`          | all 5 component tests (no scheduler)    |
| `[attr.aria-pressed]` → `false`                    | 2 tests (selection state)               |
| `[attr.aria-label]` drops the `fullLabel` fallback | 1 test (accessible name)                |
| `handleFilterChange(option.id)` → `option.label`   | 1 test (emits id, not label)            |
| `isTransientHttpError` drops `status === 0`        | 1 test (network drop no longer retried) |
| `retry({ count })` → `count - 1`                   | 1 test (attempt count)                  |
| retry delay always retries, ignoring the predicate | 1 test (401 must not be retried)        |

## What to unit test, and what not to

Unit tests are for logic that can be exercised without a running app: pure functions and policies
(`shared/utils/`), service transformation logic, and component input → DOM/output behaviour.

Anything that needs a real route, a real session, or a real upstream response belongs in the E2E
suite instead. A unit test that mocks its way to a full page is slower to write, weaker evidence,
and breaks on refactors that changed no behaviour.
