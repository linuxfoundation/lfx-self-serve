# Quickstart: Create CLA Group wizard

How to check the feature while building it and before it is handed to QA. Scenario numbers for the QA Story ([lfx-self-serve#6707](https://github.com/linuxfoundation/lfx-self-serve/issues/6707)) are assigned there.

## Before you start

- Work in the worktree of branch `feat/issue-6716`.
- The flag `project-lens-cla-m4-enabled` must be on for your user on the environment you test.
- You need two DEV users: one who is LF staff and may create CLA Groups on the test project, and one project admin who is not LF staff.
- Name every test CLA Group `zz-test-<date>-<n>` so it can be found and removed afterwards. Names are unique across EasyCLA, so never reuse one.

## Checks that need no browser

```bash
yarn format && yarn lint && yarn check-types
yarn workspace lfx-one-ui test:server   # route and service specs
yarn workspace @lfx-one/shared test     # rules in project-cla-wizard.utils
yarn workspace lfx-one-ui test:app      # page and step specs
yarn build                              # catches server-side rendering mistakes
```

## Server routes on DEV, before any screen exists

With a signed-in session of the LF staff user, call the four routes for a test project (`<uid>` is its v2 id):

1. `GET /api/projects/<uid>/easycla/cla-group-wizard`: the project name, an `ok` entity, two templates, and the project rows.
2. `GET .../cla-group-wizard/name-check?name=<an existing CLA Group name>`: `taken`. A new name: `available`.
3. `POST .../cla-group-wizard/previews/icla` with a template id and an e-mail: a PDF that shows the project name, the entity name and the e-mail. This also confirms the upstream call needs no `Accept` header.
4. `POST .../cla-groups`: `201` with the new id, and the CLA Group shows in `GET .../cla-groups` at once.

Repeat 1 to 4 as the project admin who is not LF staff: every call answers `403` and nothing is created.

## Screens on DEV

| #   | Do                                                                                                              | Expect                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | LF staff, project with no projects under it and no CLA Group: complete the wizard with both CLA types           | Success message; lands on the new CLA Group's Repositories tab; the CLA Group is in the list and in the Activity Log |
| 2   | Open the same project in PCC                                                                                    | Same name, description, CLA types, template and project                                                              |
| 3   | Step 1: each invalid name and description of the spec's copy table; an existing name                            | The listed message; Next disabled                                                                                    |
| 4   | Step 1: tick only one CLA type                                                                                  | The warning for that type; step 2 previews only that type                                                            |
| 5   | Step 2: pick each template, enter an e-mail, change it                                                          | Previews appear and refresh; the documents show the right names and e-mail; Download saves them                      |
| 6   | Step 2 on a project whose legal entity has no formal name                                                       | Cannot continue; legal guidance shown                                                                                |
| 7   | Step 3 on a project group where one project has a CLA Group                                                     | That project shows "Already in ..."; the Project Group row cannot be ticked, with the note                           |
| 8   | Step 3 on a top-level project group with no CLA Groups: tick the Project Group                                  | Confirmation; the new CLA Group holds only the project group itself                                                  |
| 9   | Step 3: tick one project, then try a sibling                                                                    | The sibling is locked with the reason; unticking frees it                                                            |
| 10  | Create a CLA Group for a child project from its parent's page and, for another child, from the child's own page | Both show the same parent in PCC and the same GitHub organizations list                                              |
| 11  | Type something, then use the breadcrumb, the browser's back button and a reload                                 | A confirmation each time; nothing is created                                                                         |
| 12  | Project admin who is not LF staff opens the wizard's address                                                    | The staff-only message; no step shown                                                                                |
| 13  | LF staff while impersonating                                                                                    | The wizard is not offered                                                                                            |
| 14  | Connect a repository to the CLA Group of check 1 and open a test pull request                                   | The EasyCLA check runs                                                                                               |

Browsers for check 5: Chrome, Firefox and Safari, because the preview uses the browser's own PDF display.

## After testing

List the `zz-test-` CLA Groups you created in the pull request or the QA evidence, so they can be removed.
