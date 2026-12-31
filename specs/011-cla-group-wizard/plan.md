# Implementation Plan: Create CLA Group wizard in the Project Lens

**Branch**: `feat/issue-6716` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/011-cla-group-wizard/spec.md`

The spec directory name and the git branch are independent.

## Summary

A new page in the EasyCLA section of the Project Lens lets LF staff create a CLA Group in three steps: name and CLA types, template with generated previews, projects. The server gains four routes next to the existing EasyCLA routes: wizard context, name check, preview and create. They call the EasyCLA endpoints PCC calls today, with the signed-in user's own token. EasyCLA does not change.

The rules that decide what the user may enter (name, description, which projects can be ticked together, which parent the CLA Group is filed under) are pure functions in `packages/shared`, used by the page and by the server, so a request made directly gets the same answer as the screen.

Details: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).

## Technical Context

**Language/Version**: TypeScript ~5.9.3 on Node 22 (`lfx-self-serve` monorepo: `apps/lfx-one` Angular 20.3 with server-side rendering and an Express 4 server layer, `packages/shared`)
**Primary Dependencies**: Angular 20 (signals, reactive forms, `ChangeDetectionStrategy.OnPush`), PrimeNG 20.4 through the `lfx-*` wrappers (`ConfirmationService`, `MessageService`), the existing `gatewayFetch` and `gatewayFetchBinary` helpers, `resolveV1MappingBatch`, the query service through `MicroserviceProxyService` and `fetchAllQueryResources`. All of them are used as they are; none is changed. No new runtime dependency
**Storage**: N/A. Nothing is stored in Self Serve; EasyCLA stores the CLA Group
**Testing**: Vitest 4 (`test:server` for route and service specs, `ng test` for page and step specs, `packages/shared` for the rules). No Playwright spec: the EasyCLA Project Lens module has none, and the earlier M4 pull requests added none
**Target Platform**: `lfx-one` on the LFX v2 cluster; browsers Chrome, Firefox and Safari (the preview uses the browser's own PDF display)
**Project Type**: Web application: Angular frontend plus Express server layer, one repository
**Performance Goals**: wizard context in one request; a preview within 15 seconds; create answers within 30 seconds in 95% of attempts (a target to measure on DEV, not a limit: the gateway's 30 second timeout applies to each upstream call, so a slow attempt can take longer)
**Constraints**: LF staff only, on every route; no machine token; EasyCLA's refusal texts are never relayed; the e-mail address stays out of URLs and logs; nothing is created while impersonating; behind the existing M4 flag; pull requests under about 1,000 changed lines
**Scale/Scope**: one page with three step components, four server routes, about ten pure rules. Used a few times a year: production has 83 CLA Groups, six to eight new ones per year

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

This repository has no Spec Kit constitution. Its binding rules are `AGENTS.md`, `.claude/rules/` and `docs/reviews/frontend-checklist.md`, and they are the gates here.

| Gate                                                                        | How the plan meets it                                                                                                                                                                              |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared types and constants live in `@lfx-one/shared`                        | All new types, copy and limits go to `cla.interface.ts` and `cla.constants.ts`; rules to a new shared utils file                                                                                   |
| User token by default, no machine token on protected routes                 | Every upstream call uses the signed-in user's gateway token                                                                                                                                        |
| The server is a thin proxy that matches the upstream contract               | Upstream shapes were read from EasyCLA's swagger and handlers ([research.md](./research.md) R9 to R13)                                                                                             |
| Logging: one `startOperation` per route, no `logger.error` in controllers   | Follows the module's existing write route                                                                                                                                                          |
| Wrappers, not raw PrimeNG or raw inputs; reactive forms only; no `effect()` | Form fields use `lfx-input-text`, `lfx-select`, `lfx-checkbox`; the row checkboxes of step 3 are `lfx-checkbox` on a form record with one control per row; state through `toSignal` and `computed` |
| No `<p-dialog>`; confirmations through `ConfirmationService`                | Cancel, leave and Project Group confirmations                                                                                                                                                      |
| Server-side rendering safety                                                | Blob addresses, `beforeunload` and the frame are created in the browser only                                                                                                                       |
| License header on every source file; synthetic test data only               | All new files; fixtures use `.example` addresses and synthetic ids                                                                                                                                 |
| Pull request under about 1,000 changed lines, one subject each              | Four pull requests, see Delivery                                                                                                                                                                   |
| User documentation for visible changes                                      | As the earlier M4 pull requests: "No user docs impact" while the page is behind the flag. The article is [lfx-self-serve#6718](https://github.com/linuxfoundation/lfx-self-serve/issues/6718)      |

**Result: PASS.** One note: the page shows PDFs in an `<iframe>` from a blob address, which needs a trusted resource address. The blob is built from the page's own server answer after its type is checked, and the reason is written in the component, as the e-mail preview component does.

**Post-Phase-1 re-check: PASS.** No storage, no new dependency, no new flag, no ACS change.

## Project Structure

### Documentation (this feature)

```text
specs/011-cla-group-wizard/
├── plan.md
├── spec.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── wizard-server-routes.md   # browser ↔ server ↔ EasyCLA
│   └── wizard-ui.md              # page states, steps, tests
├── checklists/
│   └── requirements.md
└── tasks.md                      # created by /speckit-tasks
```

### Source Code (repository touched)

Only `linuxfoundation/lfx-self-serve`. Base: `main`.

```text
packages/shared/src/
├── interfaces/cla.interface.ts                  # wizard types
├── constants/cla.constants.ts                   # copy, limits, steps, two error codes
├── utils/project-cla-wizard.utils.ts            # NEW rules
└── utils/project-cla-wizard.utils.spec.ts       # NEW

apps/lfx-one/src/server/
├── routes/project-clas.route.ts                 # four routes
├── routes/project-clas.route.spec.ts
├── middleware/require-project-cla-scope.middleware.ts   # requireProjectClaGroupCreateLfStaff
├── controllers/project-clas.controller.ts       # four handlers, input parsing
├── services/project-cla-group-create.service.ts      # NEW: context (incl. the child-project read), name check, preview, create
├── services/project-cla-group-create.service.spec.ts # NEW
├── services/project-cla.service.ts              # the CLA Group list skips the cache
├── services/project-cla.service.spec.ts
├── services/project-cla-access.service.ts       # canCreateClaGroups
├── services/project-cla-access.service.spec.ts
└── types/cla.types.ts                           # upstream shapes

apps/lfx-one/src/app/
├── app.routes.ts                                # project/easycla/cla-groups/new, before :claGroupId
├── shared/services/project-easycla.service.ts   # four client methods
├── shared/services/project-easycla.service.spec.ts
└── modules/project-easycla/
    ├── project-easycla.utils.ts                 # error-to-copy for the wizard
    └── project-cla-group-create/                # NEW
        ├── project-cla-group-create.component.{ts,html,spec.ts}      # page, state, create, leave guard
        └── components/
            ├── project-cla-wizard-stepper/                           # presentational
            ├── project-cla-wizard-details-step/                      # step 1, name lookup
            ├── project-cla-wizard-template-step/                     # step 2, previews
            └── project-cla-wizard-projects-step/                     # step 3, table

docs/
└── architecture/backend/easycla-project-lens.md # routes table and a "Create a CLA Group" section
```

**Outside the EasyCLA module, two lines only**: one route entry in `apps/lfx-one/src/app/app.routes.ts`, next to the two existing EasyCLA entries, and one export line in `packages/shared/src/utils/index.ts`. Every other touched file is EasyCLA code. Shared helpers and services are called, never changed.

**Structure Decision**: an addition to the existing EasyCLA Project Lens module on both sides. No new module or router, and one new service class (`ProjectClaGroupCreateService`), so the module's main service does not grow. The page is modelled on the Mentorship enroll wizard (stepper, live name check, leave guard) and the server routes on the module's existing write routes.

## Design in short

1. **One context read.** `GET /cla-group-wizard` answers everything the three steps need. The page holds it for the session of the wizard and reloads it only after a "project taken" answer.
2. **Names come from the server.** The project name and the legal entity name are resolved on the server for the preview and for create; the browser only displays them.
3. **Rules are shared.** The page uses the rules to enable buttons and lock rows; the server uses the same functions to accept or refuse.
4. **One create call.** No retry on the server. The page disables Finish while the call runs and does not cancel it when the user leaves.
5. **Known upstream gaps are handled in the lens.** A document that was not generated is detected from the answer; a refusal after a half-finished create is explained by the "check the CLA Groups list" message.

## Delivery

| #   | Pull request                                                      | Contents                                                                                                                | Depends on |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------- |
| 0   | `docs(easycla)`: spec and plan for the create cla group wizard    | this spec folder (about 1,200 lines, documents only)                                                                    | none       |
| 1   | `feat(easycla)`: server routes for creating a cla group           | shared types, constants and rules with their specs, the four routes with specs, the cache change, the architecture note | none       |
| 2   | `feat(easycla)`: create cla group wizard, name and template steps | route entry, page shell and states, stepper, steps 1 and 2, client methods, specs                                       | 1          |
| 3   | `feat(easycla)`: create cla group wizard, projects and finish     | step 3, confirmation, create and its answers, leave guard                                                               | 2          |

Each pull request stays behind the M4 flag. After pull request 2 the page ends at a disabled Next on step 2 until pull request 3 merges. The entry buttons of [lfx-self-serve#6858](https://github.com/linuxfoundation/lfx-self-serve/issues/6858) are built first, as agreed there, so between pull requests 2 and 3 a tester with the flag on can open an unfinished wizard. That is accepted for the team; the rule is that the M4 flag is not turned on for users before pull request 3 has merged.

Pull requests 2 and 3 are opened one after the other, not stacked: a stacked pull request conflicts once its parent is squashed.

Order of work inside pull request 1: rules and their specs first (they need nothing else), then context, name check, preview, create. Quickstart's "Server routes on DEV" section is run before pull request 2 starts.

## Risks

| Risk                                                                                                                                                                 | Effect                                                                                                                                                               | What the plan does                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The preview route does not answer a PDF without an `Accept` header                                                                                                   | Step 2 unusable                                                                                                                                                      | Checked first on DEV (quickstart). A fix would need a change in the shared gateway helper, which is outside the module and is asked for first                                                                  |
| A browser does not show a PDF in a frame (mobile browsers)                                                                                                           | Empty preview box                                                                                                                                                    | "Open in a new tab" next to every preview; Download works                                                                                                                                                      |
| A legal parent is not readable with the user's token                                                                                                                 | Step 2 blocked for that project                                                                                                                                      | Blocked with the legal guidance; found in testing if it happens                                                                                                                                                |
| EasyCLA's create takes longer than the gateway's 30 second timeout for that call                                                                                     | Error although the CLA Group exists                                                                                                                                  | The message asks to check the list; the retry is refused as a duplicate name with the same advice                                                                                                              |
| EasyCLA's CLA Group list leaves out a CLA Group: a project its own project summary does not show, or one of its reads failed                                         | A project looks free. For a project under the wizard's project EasyCLA's create still refuses it; for the Project Group row of a top-level project nothing else does | The wizard also reads `GET /v4/foundation-mapping` for the project, the table EasyCLA's enrollment check reads. Left, and accepted: a CLA Group filed under another project, for a project the list leaves out |
| [lfx-self-serve#6858](https://github.com/linuxfoundation/lfx-self-serve/issues/6858) merged first, with the same address and its own guard (`projectClaCreateGuard`) | None                                                                                                                                                                 | The route uses that constant and guard; the page's own no-access state stays as the second check                                                                                                               |
| The Project Group lock (R18) rests on code reading                                                                                                                   | A rule stricter than PCC without a reproduced effect                                                                                                                 | Stated in the spec as a refinement; one DEV test before it is relaxed                                                                                                                                          |

## Complexity Tracking

| Constraint                                                                 | Why it arises                                                                                                                   | How the requirement is met instead                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| The server rebuilds the context on create                                  | The Active-project and selection rules are the lens's own                                                                       | One function builds the context for both routes; create costs the same reads as opening the wizard                                       |
| The EasyCLA service reads child projects itself                            | `ProjectService.getChildProjects` keeps only projects the caller can write in Self Serve, and changing it is outside the module | The same query-service read inside `project-cla.service.ts`, as the Mentorship service does for its project list                         |
| A PDF shown in a frame                                                     | The spec asks for a preview on the page, and the app shows no PDF inline anywhere yet                                           | New for the app. A frame from a blob address, with the reason for the trusted address written in the component, plus "Open in a new tab" |
| Stricter than PCC in two places (Project Group lock, pair only at the top) | PCC allows shapes production never used and one that changes other CLA Groups                                                   | Both are the prototype's or production's shape; listed as refinements in the spec                                                        |
| No shared stepper component                                                | The existing one belongs to Mentorship and has no sub-titles                                                                    | A 70-line presentational component in the module                                                                                         |
