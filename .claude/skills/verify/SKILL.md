---
name: verify
description: >
  Prove a Self Serve change works: which test to run for which file, how to run
  a single spec, and how to check a visible change in the running app. Use after
  implementing a change and before calling it done, or when asked to run, test
  or confirm a change.
---

# Verify a Change

Pick the cheapest check that would fail if the change were wrong. Run it, and report what you saw.

## 1. Tests for what changed

Run from the repo root. On a clean checkout, first run `yarn workspace @lfx-one/shared build` and `yarn workspace lfx-one-ui docs:build`: app specs import output from both.

| Changed                    | One spec file                                                                                                | Whole half                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `apps/lfx-one/src/server/` | `yarn workspace lfx-one-ui test:server src/server/<path>.spec.ts`                                            | `yarn workspace lfx-one-ui test:server`                                     |
| `apps/lfx-one/src/app/`    | `NODE_OPTIONS=--max-old-space-size=8192 yarn workspace lfx-one-ui test:app --include=src/app/<path>.spec.ts` | `NODE_OPTIONS=--max-old-space-size=8192 yarn workspace lfx-one-ui test:app` |
| `packages/shared/`         | `yarn workspace @lfx-one/shared test <file name>`                                                            | `yarn workspace @lfx-one/shared test`                                       |

The app half compiles the Angular project first, even for one spec, and needs CI's heap size. Without `NODE_OPTIONS=--max-old-space-size=8192` it can fail with `The expression evaluated to a falsy value: (compilation)`, which is not a problem in your code. Allow a minute or two.

Run the one-file form while you work and the whole half once at the end. Don't repeat a suite that already passed on the same code. CI runs the unit suites but not Playwright, so run the affected e2e specs yourself for a user-visible or major change (section 3).

For a bug fix, write the failing test first and watch it fail for the reported reason. For any new test, break the code it covers and confirm it goes red.

## 2. The running app, for anything a user sees

Unit tests do not prove that a page renders, a route resolves or a permission applies.

1. Check whether something already serves `http://localhost:4200` (`curl -sI http://localhost:4200`). If so, confirm it is running **this** checkout before trusting it: another worktree may own the port. Never stop a server you did not start.
2. Otherwise start it in the background with `yarn start`. It needs `apps/lfx-one/.env`; if that is missing, stop and point the user to `/setup`.
3. Sign-in only works on port 4200, because that is the registered Auth0 callback. If another checkout holds 4200, use a mocked spec on a different port (`E2E_PORT`) or ask the user.
4. Open the affected page and exercise the change: the main path, then the loading, empty and error states it touches. Check phone width if layout changed, and each persona the change treats differently.
5. Check the browser console and the server log for new errors.

The app talks to the **shared dev environment**. Don't create, edit, delete, email or invite real records there to test a change unless the user agreed to that specific action. Prefer reads, or a spec that mocks the route.

## 3. End-to-end specs

```bash
yarn workspace lfx-one-ui e2e e2e/<name>.spec.ts --project=chromium --reporter=list
```

This starts the dev server if none is running, and signs in with `TEST_USERNAME` and `TEST_PASSWORD` from `apps/lfx-one/.env`. With neither set, specs that need a login are skipped and the run still exits green, so check the skipped count before calling it a pass. With only one set, the run fails. After adding or renaming a spec, run `yarn workspace lfx-one-ui e2e:check-collection`, which needs no browser or secrets.

## 4. SSR

`yarn start` hides SSR-only failures. If the change touches browser APIs, a new third-party import or server rendering, run `yarn build`.

## Report

Say what you ran and what it showed. Name anything you could not check (no `.env`, no test login, port in use) and what remains unproven. A skipped check is not a pass.
