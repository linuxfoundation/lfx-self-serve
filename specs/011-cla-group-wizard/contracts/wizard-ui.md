# Contract: wizard page

What the page shows and does, for the component specs and the end-to-end test. Texts are in the spec's copy table and live in `PROJECT_CLA_WIZARD_COPY`; the texts the server sends live in `PROJECT_CLA_WIZARD_ERRORS`.

## Route

`/project/easycla/cla-groups/new?project=<slug>`, declared before `project/easycla/cla-groups/:claGroupId`. Guards: `projectLensClaEnabledGuard` (`canMatch`), `projectQueryParamGuard` and `projectClaCreateGuard` (`canActivate`), and a leave guard that calls the page's `canLeave()` (`canDeactivate`). `projectClaCreateGuard` sends anyone for whom Create is not `enabled`, any project that is not Active and any failed read back to `/project/easycla?project=<slug>`, so the page's own `no-access` and `not-active` states are the second check.

## Page states

| State         | When                                                                                                                          | Shows                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `loading`     | first paint, and while access or context load                                                                                 | the module's CSS spinner                                                                            |
| `not-active`  | project stage is not Active                                                                                                   | the existing "only available for active projects" state                                             |
| `no-access`   | `projectClaCreateState` is not `enabled`                                                                                      | lock icon and "Only LF staff can create a CLA Group. Contact the LF staff member for this project." |
| `unavailable` | access or context failed                                                                                                      | the module's "not responding" state with Retry                                                      |
| `blocked`     | `context.blocked` is set                                                                                                      | the matching "Cannot create CLA Group" message and a link back to EasyCLA                           |
| `refused`     | the context answers `409 EASYCLA_REJECTED` with a reason (The Linux Foundation itself, or a project that is no longer Active) | "Cannot create CLA Group", the reason as the server wrote it, and a link back to EasyCLA; no Retry  |
| `ready`       | otherwise                                                                                                                     | breadcrumb, title, stepper, the current step                                                        |

## Layout in `ready`

- Breadcrumb "EasyCLA / Add new CLA Group"; the first item goes to the list page with the project's slug.
- Title "Add new CLA Group".
- Stepper with three steps; the current one is marked `aria-current="step"`, finished ones show a check.
- One step at a time (`@switch`), each its own component that receives the form.

## Step 1, details

| Element        | Behaviour                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLA Group Name | required; info tip; rule message under the field; "Valid CLA Group Name" when the name check answers `available`                                                                                                                          |
| Name check     | starts 300 ms after the last keystroke for a name that passes the rules; "checking" state; `taken` shows EasyCLA's message; `unavailable` shows a message with Retry; a `400` (EasyCLA refuses the name) shows a name error without Retry |
| Description    | optional; info tip; rule message under the field                                                                                                                                                                                          |
| CLA types      | two checkboxes, none ticked at start; warning for exactly one; error for none                                                                                                                                                             |
| Go Back        | leaves the wizard (the leave guard asks)                                                                                                                                                                                                  |
| Next           | enabled when the name passes the rules and is `available`, the description passes, and at least one type is ticked                                                                                                                        |

A name refused on Finish as already used returns the user to this step with the message under the field; it clears on the next keystroke.

## Step 2, template

| Element                                | Behaviour                                                                                                                                                                                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Support note                           | always shown                                                                                                                                                                                                                                       |
| Template                               | required select, placeholder "Select Template"; the template's description under it once picked                                                                                                                                                    |
| Project Name, Project Full Entity Name | read-only                                                                                                                                                                                                                                          |
| Legal guidance                         | always shown, with the mail link and the documentation link                                                                                                                                                                                        |
| Entity missing                         | when `entity.status` is not `ok`: a message naming the reason and the legal contact; Next and the e-mail field disabled                                                                                                                            |
| Project CLA contact email              | required; helper text; "Please enter a valid email" when invalid                                                                                                                                                                                   |
| Previews                               | one per chosen type, Corporate first; requested 1 s after the template or e-mail last changed; spinner while loading; "Preview available once all fields are provided." before; error message with Retry on failure; each with "Open in a new tab" |
| Download Reviewed Template             | saves the shown previews as `ccla.pdf` and `icla.pdf`                                                                                                                                                                                              |
| Go Back                                | step 1, entries kept                                                                                                                                                                                                                               |
| Next                                   | enabled when the template and e-mail are valid and every chosen type's preview is shown                                                                                                                                                            |

Changing the CLA types in step 1 discards previews that no longer apply. Blob addresses are released when replaced and when the page is destroyed.

## Step 3, projects

| Element                        | Behaviour                                                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intro                          | the step's sentence; for a project with no projects under it: "This CLA Group will cover <project>."                                                                                                       |
| Table                          | columns Name, Total Projects, Select; the project first, marked "Project Group" when it has rows under it. The Select column is an `lfx-checkbox` per row, bound to a form record with one control per row |
| Single row                     | ticked and fixed when it is the only row                                                                                                                                                                   |
| `taken` row                    | cannot be ticked; "Already in <CLA Group name>"                                                                                                                                                            |
| `unavailable` row              | cannot be ticked; "Not available in EasyCLA"                                                                                                                                                               |
| Sibling of a ticked row        | cannot be ticked; "Only one of these projects can be in a new CLA Group."; freed when the other is unticked                                                                                                |
| `children-covered` project row | cannot be ticked; the "Project Group level CLA Group isn't available" note under the table                                                                                                                 |
| Project row and a row under it | can be ticked together only when `topLevel`; otherwise ticking one locks the other with the sibling text                                                                                                   |
| Go Back                        | step 2, entries kept                                                                                                                                                                                       |
| Finish                         | enabled when the ticked rows are a valid selection (`claWizardSelectionError` answers nothing) and no create is running. After a reload of the context a ticked row that is no longer free is unticked     |

## Finish

1. When `claWizardIsGroupLevel` is true: confirmation "Foundation Level CLA group" with Cancel and Create Group. Cancel returns to step 3.
2. The create request runs once. Finish and Go Back are disabled and show progress. The request is not cancelled when the user leaves the page.
3. Result:

| Answer                                         | The page does                                                                                                                                                                                                  |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `201`, no missing document                     | toast "CLA group created successfully"; refreshes the cached access; goes to the new CLA Group with `tab=repositories`                                                                                         |
| `201` with missing documents                   | goes to the new CLA Group; warning toast naming the missing document and support; no success toast                                                                                                             |
| `409 EASYCLA_CLA_GROUP_NAME_TAKEN`             | step 1, message under the name                                                                                                                                                                                 |
| `409 EASYCLA_CLA_GROUP_PROJECT_TAKEN`          | reads the context again (the spinner shows meanwhile; the page keeps the entries and the step), then step 3 with the message above the table. If no project is left to pick, the `blocked` state shows instead |
| `409 EASYCLA_REJECTED` with the selection text | as for a taken project: reads the context again, which unticks the rows that are no longer free, then step 3 with "These projects cannot be in one new CLA Group." above the table                             |
| `403`                                          | the no-access message as a toast                                                                                                                                                                               |
| anything else                                  | the generic create error above the table, or the "check the CLA Groups list" message for `502` and `504`                                                                                                       |

## Leaving

- `canLeave()`: `true` after a successful create and when nothing was typed; `false` while a create is running; otherwise it asks "Are you sure you wish to cancel?" with No and Yes. Go Back on step 1 and the breadcrumb rely on this guard, so an untouched wizard leaves without a question. In the `blocked` state after such a reload the question is still asked, because the entries are still there.
- While something was typed, reload and tab close ask through the browser's own prompt.

## Test ids

`project-cla-wizard-...`: `-state-<kind>`, `-stepper`, `-name`, `-name-error`, `-name-valid`, `-description`, `-type-icla`, `-type-ccla`, `-type-warning`, `-template`, `-entity-missing`, `-email`, `-preview-icla`, `-preview-ccla`, `-download`, `-row-<uid>`, `-row-lock-<uid>`, `-back`, `-next`, `-finish`, `-create-error`.

## Tests

- Pure rules: table tests in `project-cla-wizard.utils.spec.ts` (every row of the copy table for names and descriptions; every selection combination).
- Page and steps: empty-template subclasses for state (page states, Next and Finish conditions, the name lookup states, preview requests and stale answers, each create answer, `canLeave`).
- No Playwright spec, as for the rest of the module. The full path is checked on DEV with [quickstart.md](../quickstart.md).
