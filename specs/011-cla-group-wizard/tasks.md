# Tasks: Create CLA Group wizard in the Project Lens

**Input**: Design documents from `/specs/011-cla-group-wizard/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. The repository asks for them, and every user story has an independent test in the spec.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 to US6 from spec.md
- **PR n**: the pull request the task belongs to (plan.md, Delivery)

## Rules for every task

- **EasyCLA code only.** Outside the EasyCLA files, exactly two lines are added: one route entry in `apps/lfx-one/src/app/app.routes.ts` (T021) and one export line in `packages/shared/src/utils/index.ts` (T006). Shared helpers and services (`gatewayFetch`, `gatewayFetchBinary`, `resolveV1MappingBatch`, `fetchAllQueryResources`, `MicroserviceProxyService`, `ProjectService.getProjectById`, `downloadFromUrl`) are called as they are. If a task seems to need a change in one of them, stop and ask.
- **Copy the module's patterns.** Server: the `POST /gitlab/groups` route end to end (controller validation with `ServiceValidationError.forField`, `logger.startOperation` and `logger.success`, no `logger.error` in a `catch`, ACS check first thing in the service with `acsForbidden`, `gatewayFetch` with `redactResponseBodyFromLogs`, errors through a mapper that drops the upstream body). Browser: page state as a discriminated union with `toSignal` and `@switch`, reactive forms with the `lfx-*` wrappers, copy from one `..._COPY` constant, `data-testid` on every interactive element, `ChangeDetectionStrategy.OnPush`, no `effect()`, no bare `.subscribe()`.
- **Types and values** go to `packages/shared` (`interfaces/cla.interface.ts`, `constants/cla.constants.ts`), never into `apps/lfx-one`.
- **Every new file** starts with the MIT license header. Test data is synthetic (`.example` addresses, ids like `00000000-0000-4000-8000-000000000001`, `a0900000000TestAAA`).
- **Commits**: `git commit --signoff -S`, type `feat(easycla)`, `test(easycla)` or `docs(easycla)`, no co-author trailer (the repository's commit rule).
- **Before each pull request**: `yarn format`, `yarn lint`, `yarn check-types`, the tests of the touched workspace, `yarn build`, then `/lfx-self-serve-pr-readiness origin/main`. The description says "No user docs impact: the Project Lens EasyCLA page is behind the `project-lens-cla-m4-enabled` flag and is not documented yet."

## Phase 1: Setup

- [x] T001 Spec Kit documents under `specs/011-cla-group-wizard/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`, `checklists/requirements.md`, `tasks.md`)
- [x] T002 Commit `specs/011-cla-group-wizard/` on branch `feat/issue-6716` and open PR 0, `docs(easycla): spec and plan for the create cla group wizard`. Documents only · PR 0

---

## Phase 2: Foundational, shared rules and the four server routes

**Purpose**: everything every story's screen calls. One pull request, branch `feat/issue-6716-wizard-server` from `main`.

**⚠️ No screen task starts before T019 passes on DEV.**

As built: the four routes live in a new `apps/lfx-one/src/server/services/project-cla-group-create.service.ts` with its own spec, not in `project-cla.service.ts`. What only the page uses (page-state types, row locks, screen copy, debounce times) moved to pull request 2, so pull request 1 adds nothing unused.

### Shared types, copy and rules

- [x] T003 [P] Add the wizard types of data-model.md to `packages/shared/src/interfaces/cla.interface.ts`: `ProjectClaWizardContext`, `ProjectClaWizardEntity`, `ProjectClaWizardTemplate`, `ProjectClaWizardProjectRow`, `ProjectClaWizardBlockReason`, `ProjectClaNameCheck`, `ProjectClaPreviewRequest`, `ProjectClaGroupCreate`, `ProjectClaGroupCreated`, and the result types of the shared rules. The page-state types come with T020 · PR 1
- [x] T004 [P] Add the constants of data-model.md to `packages/shared/src/constants/cla.constants.ts`: the limits, the two text patterns, `PROJECT_CLA_LEGAL_ENTITY_TYPES`, `PROJECT_CLA_LEGAL_PARENT_MAX_HOPS`, `PROJECT_CLA_TEMPLATE_VARIABLES`, `claGroupNameTaken` and `claGroupProjectTaken` in `PROJECT_CLA_ERROR_CODES`, and `PROJECT_CLA_WIZARD_ERRORS` with the messages the server answers. The screen copy, the steps, the route and the debounce times come with T020 · PR 1
- [x] T005 Write the table tests first, in `packages/shared/src/utils/project-cla-wizard.utils.spec.ts`, one `describe` per function of data-model.md "Pure rules". Cover: every name and description row of the copy table, names PCC accepts although the message does not name the character (`a/b`, `a:b`), a name starting with `_` and with a non-Latin letter; every selection combination for `topLevel` true and false; every row of the filing-parent table; the legal entity as the project itself, one hop, two hops, no formal name, none found, and more than five hops; a template with an unknown variable; a missing ICLA and a missing CCLA address · PR 1
- [x] T006 Implement the functions in `packages/shared/src/utils/project-cla-wizard.utils.ts` until T005 passes, and export the file from `packages/shared/src/utils/index.ts` next to the other `project-cla-*` lines. Write the character range of PCC's pattern as `+-_` with a comment that it is PCC's range and must stay (research.md R8) · PR 1
- [x] T007 [P] In `apps/lfx-one/src/server/types/cla.types.ts`: extend `EasyClaTemplate` with `description` and `metaFields`, add `EasyClaGroupCreateInput` and `EasyClaGroupValidation` · PR 1

### Gate

- [x] T008 Add `canCreateClaGroups(req, projectSfid)` to `apps/lfx-one/src/server/services/project-cla-access.service.ts`, after the pattern of `canConnectGitlabGroups`, with cases in `project-cla-access.service.spec.ts` · PR 1
- [x] T009 Add `requireProjectClaGroupCreateLfStaff` to `apps/lfx-one/src/server/middleware/require-project-cla-scope.middleware.ts`, a copy of `requireProjectClaActivityLfStaff` that passes `PROJECT_CLA_WIZARD_ERRORS.staffOnly` (the text of `PROJECT_CLA_CREATE_COPY.staffOnly`) · PR 1

### Route 1, wizard context

- [x] T010 In `apps/lfx-one/src/server/services/project-cla.service.ts`: give `listClaGroupSummaries` a `fresh` flag that skips the gateway cache, used by the list route; make `requireProjectClaGroup` read the cached list first and a fresh one on a miss; cases in `project-cla.service.spec.ts` and `project-clas.route.spec.ts` (research.md R7) · PR 1
- [x] T011 In a new `apps/lfx-one/src/server/services/project-cla-group-create.service.ts` (class `ProjectClaGroupCreateService`) add private loaders for the context and for the server-only data create and preview need (Salesforce ids per row, the parent's Salesforce id, EasyCLA's template records). Order: `canCreateClaGroups` or a 403; the project by `projectService.getProjectById(req, uid, false)`; refuse a stage that is not Active and the slugs `tlf` and `ROOT`; then in parallel the parent (for `topLevel`), the legal parent chain (at most `PROJECT_CLA_LEGAL_PARENT_MAX_HOPS` reads; a parent the caller cannot see ends the chain, any other failed read is a 502), `GET /v4/template`, the direct children by `MicroserviceProxyService` and `fetchAllQueryResources` (`type: 'project'`, `parent: project:<uid>`, `failOnPartial: true`; keep stage Active, drop `ROOT`), and a fresh `listClaGroupSummaries`. Resolve the children's Salesforce ids with `resolveV1MappingBatch` (key `project.uid.<uid>`): a confirmed miss is `unavailable`, no answer is a 502. Build rows, `children-covered` and `blocked` with the shared rules. Add public `getWizardContext` that returns only the `ProjectClaWizardContext` · PR 1
- [x] T012 Cases for T011 in `apps/lfx-one/src/server/services/project-cla-group-create.service.spec.ts`: contracts/wizard-server-routes.md, test case 2, plus ACS refused (403, no upstream call) and ACS unreadable (502) · PR 1
- [x] T013 Add `getClaGroupWizard` to `apps/lfx-one/src/server/controllers/project-clas.controller.ts` and `GET /cla-group-wizard` with `requireProjectClaGroupCreateLfStaff` to `apps/lfx-one/src/server/routes/project-clas.route.ts`; cases in `project-clas.route.spec.ts`: flag off, not LF staff, the service's 403 and 502, the happy path with `Cache-Control: no-store` · PR 1

### Route 2, name check

- [x] T014 Add `checkName` to `project-cla-group-create.service.ts` (ACS check, `POST /v4/cla-group/validate` with `{ cla_group_name }`; `valid: true` gives `available`; `valid: false` with an "already exists" message gives `taken` with that message; any other answer is a 502, and a name EasyCLA's pattern refuses a 400), a controller method that trims `name` and refuses it with `claGroupNameError` before the service is called, and `GET /cla-group-wizard/name-check` in `project-clas.route.ts`; cases in the service and route specs (contract test case 3) · PR 1

### Route 3, preview

- [x] T015 Add `getTemplatePreview` to `project-cla-group-create.service.ts`: load the project, its entity and the templates, refuse an entity that is not `ok` and a template that is not offered, fill the template's own fields (project and entity names from the context, never from the request), call `gatewayFetchBinary` with `method: 'POST'`, the body and `template_for`, and answer 502 when the bytes do not start with `%PDF`. Controller method: `:claType` is `icla` or `ccla`, body validated, headers as in contracts/wizard-server-routes.md, the e-mail in no log call. Route `POST /cla-group-wizard/previews/:claType`. Cases in the service and route specs (contract test case 4), and add the path to the spec's list of write paths refused while impersonating · PR 1

### Route 4, create

- [x] T016 Add `createClaGroup` to `project-cla-group-create.service.ts`: build the context; refuse with `claWizardSelectionError`, an entity that is not `ok`, a template that is not offered; build the payload of data-model.md with `claWizardFilingParent`; one `gatewayFetch` `POST /v4/cla-group`; map errors with a new `toClaGroupCreateError` (the table of contracts/wizard-server-routes.md; never EasyCLA's own text); answer `ProjectClaGroupCreated` with `missingClaDocuments` · PR 1
- [x] T017 Add the controller method (body rules in the contract's order, `201`, success log with project uid, CLA Group id, CLA types, number of projects and whether a document is missing; never the name, description or e-mail) and `POST /cla-groups` with `requireProjectClaGroupCreateLfStaff` to `project-clas.route.ts` · PR 1
- [x] T018 Cases for T016 and T017 in `project-cla-group-create.service.spec.ts` and `project-clas.route.spec.ts`: contract test cases 5 and 6, and the path in the list of write paths refused while impersonating · PR 1

### Close the pull request

- [ ] T019 (architecture note and pull request 1 are done, lfx-self-serve#7872; the DEV run is still open) Add the four routes to the table of `docs/architecture/backend/easycla-project-lens.md` and a section "Create a CLA Group" (gate, context, name check, preview, create, the cache change), in the style of the GitLab section. Run the checks, open PR 1, then run quickstart.md "Server routes on DEV" with the LF staff user and the project admin and write the result in the pull request, including whether the preview answers a PDF as called · PR 1

**Checkpoint**: a CLA Group can be created on DEV by calling the routes, and the same calls answer 403 for a user who is not LF staff.

---

## Phase 3: User Story 2, only LF staff can use the wizard (P1)

**Goal**: the page exists, loads its data, and shows nothing of the wizard to anyone who may not create.

**Independent Test**: open `/project/easycla/cla-groups/new?project=<slug>` as LF staff (the stepper shows), as a project admin (sent back to the EasyCLA page, where Create is disabled with the staff-only note), on an archived project and while impersonating.

Branch `feat/issue-6716-wizard-steps` from `main` after PR 1 merges.

- [ ] T020 [US2] Add the page-only types, constants and rules that tasks T003, T004 and T006 left for the page (`ProjectClaWizardStep`, `ProjectClaWizardPageState`, `ProjectClaNameLookupStatus`, `ProjectClaPreviewState`, `ProjectClaWizardSubmitPhase`, `PROJECT_CLA_WIZARD_COPY`, `PROJECT_CLA_WIZARD_STEPS`, the two debounce times, `claTypeWarning`, `claWizardRowLock`, `claWizardIsGroupLevel`, with table tests). `PROJECT_CLA_WIZARD_ROUTE` is on `main` already and is imported. Add `getClaGroupWizard`, `checkClaGroupName`, `getClaGroupTemplatePreview` (`responseType: 'blob'`) and `createClaGroup` to `apps/lfx-one/src/app/shared/services/project-easycla.service.ts`, with cases in `project-easycla.service.spec.ts` (addresses, encoding, body) · PR 2
- [ ] T021 [US2] Add the route `project/easycla/cla-groups/new` to `apps/lfx-one/src/app/app.routes.ts`, directly before the `:claGroupId` entry, with the same `title`, `data`, `runGuardsAndResolvers`, `canMatch` and `canActivate`, `projectClaCreateGuard` added to `canActivate`, a lazy `loadComponent`, and `canDeactivate: [(component) => component.canLeave()]` · PR 2
- [ ] T022 [P] [US2] Create the presentational stepper `apps/lfx-one/src/app/modules/project-easycla/project-cla-group-create/components/project-cla-wizard-stepper/project-cla-wizard-stepper.component.{ts,html}` after `mentorship/admin/enroll-program/components/enroll-stepper`, with title and sub-title per step from `PROJECT_CLA_WIZARD_STEPS` and `aria-current="step"` · PR 2
- [ ] T023 [US2] Create the page `apps/lfx-one/src/app/modules/project-easycla/project-cla-group-create/project-cla-group-create.component.{ts,html}`: the state load of contracts/wizard-ui.md "Page states" after the pattern of `project-easycla.component.ts` (project from `ProjectContextService`, stage, `getAccess`, `projectClaCreateState(access, userService.impersonating()) === 'enabled'`, then the context, `retry()` with `refreshAccess`), the breadcrumb, the title, the stepper, the form group of data-model.md, the `step` signal, and `canLeave()` that returns `true` for now. The sidebar moves the lens to a picked project before the route asks `canLeave()`, so from T038 on the page keeps its own project while it has entries or a create runs · PR 2
- [ ] T024 [P] [US2] Add the wizard's error-to-copy helpers to `apps/lfx-one/src/app/modules/project-easycla/project-easycla.utils.ts` (failure state of the page, name-check failure, preview failure, create answers by code and status) with cases in `project-easycla.utils.spec.ts` · PR 2
- [ ] T025 [US2] `project-cla-group-create.component.spec.ts`: one case per page state with an empty-template subclass, after `project-easycla.component.spec.ts` · PR 2

**Checkpoint**: the page shows the right state for each of the four users of the independent test.

---

## Phase 4: User Story 3, name, description and CLA types are checked as in PCC (P2)

**Goal**: step 1 with PCC's rules and messages and the live name check.

**Independent Test**: each invalid value of the copy table shows its message and keeps Next disabled; an existing name is refused.

- [ ] T026 [US3] Create `.../project-cla-group-create/components/project-cla-wizard-details-step/project-cla-wizard-details-step.component.{ts,html}`: the two fields with their tips (`lfx-input-text`, message under the field with `[invalid]` and `[describedBy]`), messages from `claGroupNameError` and `claGroupDescriptionError`, the name lookup after `enroll-details-step.component.ts` (`toSignal`, `timer(PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS)`, `switchMap`, the five states, Retry), "Valid CLA Group Name", the two `lfx-checkbox`es with `claTypeWarning`, an input for a name refused on Finish, and one output with "can continue" · PR 2
- [ ] T027 [US3] `project-cla-wizard-details-step.component.spec.ts`: each message, each lookup state, a late answer for an older name is ignored, the name refused on Finish clears on the next keystroke, the "can continue" conditions · PR 2
- [ ] T028 [US3] Wire step 1 into `project-cla-group-create.component.{ts,html}`: Go Back navigates to `PROJECT_EASYCLA_LIST_ROUTE` with the project's slug, Next goes to step 2 · PR 2

**Checkpoint**: step 1 passes quickstart checks 3 and 4.

---

## Phase 5: User Story 4, review the template and the generated documents (P2)

**Goal**: step 2 with the read-only names, the legal guidance and the previews.

**Independent Test**: pick each template, enter an e-mail, and the previews show the project name, entity name and e-mail; a project without a formal entity name cannot continue.

- [ ] T029 [US4] Create `.../components/project-cla-wizard-template-step/project-cla-wizard-template-step.component.{ts,html}`: the support note, `lfx-select` from `context.templates` with the description under it, the two read-only fields, the legal guidance with its two links, the entity-missing state, the e-mail field with helper and message, and the buttons of contracts/wizard-ui.md "Step 2" · PR 2
- [ ] T030 [US4] In the same component add the previews: one request per chosen CLA type, in parallel, `PROJECT_CLA_PREVIEW_DEBOUNCE_MS` after the template or e-mail last changed, `switchMap` so a stale answer is dropped, the states of `ProjectClaPreviewState`, an `<iframe>` per ready preview from a blob address (browser only; a comment states why the address is trusted, as `email-body-preview.component.ts` does), "Open in a new tab", Retry on failure, "Download Reviewed Template" through `downloadFromUrl` as `ccla.pdf` and `icla.pdf`, and release of every blob address when it is replaced and on destroy · PR 2
- [ ] T031 [US4] `project-cla-wizard-template-step.component.spec.ts`: no request until the template and e-mail are valid; a new request after a change; a stale answer dropped; previews discarded when a CLA type is unticked; failure and Retry; the entity-missing state disables the e-mail and Next; the Next conditions; blob addresses released · PR 2
- [ ] T032 [US4] Wire step 2 into the page (Go Back to step 1 with entries kept; Next disabled until step 3 exists), run the checks and open PR 2 · PR 2

**Checkpoint**: steps 1 and 2 pass quickstart checks 3 to 6 on DEV, in Chrome, Firefox and Safari for check 5.

---

## Phase 6: User Story 5, choose the projects the CLA Group covers (P2)

**Goal**: step 3 with the accepted selection rule.

**Independent Test**: on a top-level project group where one project has a CLA Group, that project shows as taken, the Project Group row is locked with its note, and ticking one project locks its siblings.

Branch `feat/issue-6716-wizard-finish` from `main` after PR 2 merges.

- [ ] T033 [US5] Create `.../components/project-cla-wizard-projects-step/project-cla-wizard-projects-step.component.{ts,html}`: the intro (the single-project sentence when there is one row), `lfx-table` with Name, Total Projects and Select, the "Project Group" mark, one `lfx-checkbox` per row on the `projects` form record, the single row ticked and fixed, each row enabled or disabled from `claWizardRowLock` with its text (taken with the CLA Group name, not available in EasyCLA, sibling, other level), the "Project Group level CLA Group isn't available" note, and Go Back and Finish · PR 3
- [ ] T034 [US5] `project-cla-wizard-projects-step.component.spec.ts`: each lock and its text; tick and untick frees the siblings; the pair is allowed when `topLevel` and locked otherwise; `children-covered`; the single row; Finish enabled only with a valid selection · PR 3

**Checkpoint**: step 3 passes quickstart checks 7 and 9.

---

## Phase 7: User Story 1, create a CLA Group for a project (P1) 🎯

**Goal**: Finish creates the CLA Group and lands on it. This story is the whole path, so it completes last; it needs Phases 2 to 6.

**Independent Test**: quickstart checks 1 and 2: create on a project with no projects under it, land on the Repositories tab, see the CLA Group in the list, the Activity Log and PCC.

- [ ] T035 [US1] In `project-cla-group-create.component.{ts,html}`: wire step 3 and enable Next on step 2; `onFinish()` asks the "Foundation Level CLA group" confirmation through `ConfirmationService` when `claWizardIsGroupLevel` (with `<p-confirmDialog />` in the template, as `project-github-repositories.component.html` has), sets the submit phase, sends one `createClaGroup` with `take(1)` and without `takeUntilDestroyed`, and on `201` without missing documents shows the success toast, calls `refreshAccess`, and navigates to `/project/easycla/cla-groups/<id>` with `tab=repositories` and the project's slug · PR 3
- [ ] T036 [US1] Cases in `project-cla-group-create.component.spec.ts`: the confirmation only at Project Group level; Cancel returns to step 3 without a request; a second Finish sends nothing; the request body from the form and the ticked rows; the toast and the navigation · PR 3

**Checkpoint**: quickstart checks 1, 2, 8 and 10 pass on DEV.

---

## Phase 8: User Story 6, cancel, leave and recover from a failure (P3)

**Goal**: no entry is lost by accident, and every create answer tells the user what to do.

**Independent Test**: fill steps 1 and 2, go back and forward, cancel; force each create answer of contracts/wizard-ui.md "Finish" with a mocked service.

- [ ] T037 [US6] In `project-cla-group-create.component.ts`: handle the other create answers of contracts/wizard-ui.md "Finish": missing documents (navigate, warning toast, no success toast), `EASYCLA_CLA_GROUP_NAME_TAKEN` (step 1 with the message under the name), `EASYCLA_CLA_GROUP_PROJECT_TAKEN` (reload the context, stay on step 3, message above the table; the `blocked` state when no project is left to pick), `EASYCLA_REJECTED` for a selection that is no longer allowed (the same reload, with the selection text), `403`, the generic error, and the "check the CLA Groups list" message for `502` and `504` · PR 3
- [ ] T038 [US6] In the same component: `canLeave()` after `enroll-program.component.ts` (`true` after a successful create and when nothing was typed, `false` while the request runs, otherwise the cancel question with No and Yes), and a `beforeunload` handler added in the browser while something was typed and removed on destroy, after `account-unsaved-changes.service.ts` · PR 3
- [ ] T039 [US6] Cases in `project-cla-group-create.component.spec.ts` for T037 and T038, and that Go Back keeps the entries of every step · PR 3
- [ ] T040 [US6] Run the checks and open PR 3 · PR 3

**Checkpoint**: quickstart checks 11 to 13 pass on DEV.

---

## Phase 9: Polish

- [ ] T041 Run all 14 checks of quickstart.md on DEV with the LF staff user and the project admin, and list the `zz-test-` CLA Groups created
- [ ] T042 Add the Story E scenarios to the QA plan of [lfx-self-serve#6707](https://github.com/linuxfoundation/lfx-self-serve/issues/6707) from quickstart.md
- [ ] T043 The entry buttons of [lfx-self-serve#6858](https://github.com/linuxfoundation/lfx-self-serve/issues/6858) are on `main` and use `PROJECT_CLA_WIZARD_ROUTE`: confirm both open the wizard once the page is there

---

## Dependencies & Execution Order

- **Phase 2 blocks everything.** Inside it: T003, T004 and T007 in parallel; T005 before T006; T008 and T009 before T011; T010 and T011 before T012 to T018; T014, T015 and T016 each need T011.
- **Phase 3** needs PR 1 merged. T022 and T024 in parallel with T020 and T021; T023 needs T020 to T022; T025 needs T023.
- **Phases 4 and 5** need Phase 3 and are independent of each other until they are wired into the page (T028, T032).
- **Phase 6** needs PR 2 merged. **Phase 7** needs Phase 6. **Phase 8** needs Phase 7.
- Stories are ordered by what they need, not by priority: User Story 1 (P1) is the complete path and can only finish when the three steps exist.

## Parallel Example: Phase 2

```text
T003 types            (cla.interface.ts)
T004 constants, copy  (cla.constants.ts)
T007 upstream types   (cla.types.ts)
then T005 → T006, then T008 and T009, then T010 → T011
```

## Implementation Strategy

1. **PR 0**: the documents, so the review of the approach does not wait for code.
2. **PR 1**: rules first (pure, fast to test), then the four routes one by one, each with its specs. Stop and check on DEV (T019). The server alone already proves the whole create path.
3. **PR 2**: the page behind the flag, with steps 1 and 2. Reachable by its address only.
4. **PR 3**: step 3, Finish and leaving. The wizard is complete; the entry buttons and the guard are on `main` already ([lfx-self-serve#7876](https://github.com/linuxfoundation/lfx-self-serve/pull/7876)).

Each pull request is opened after the one before it has merged, not stacked on it.

|                     | Tasks        | Count  |
| ------------------- | ------------ | ------ |
| Setup               | T001, T002   | 2      |
| Foundational (PR 1) | T003 to T019 | 17     |
| US2 (PR 2)          | T020 to T025 | 6      |
| US3 (PR 2)          | T026 to T028 | 3      |
| US4 (PR 2)          | T029 to T032 | 4      |
| US5 (PR 3)          | T033, T034   | 2      |
| US1 (PR 3)          | T035, T036   | 2      |
| US6 (PR 3)          | T037 to T040 | 4      |
| Polish              | T041 to T043 | 3      |
| **Total**           |              | **43** |
