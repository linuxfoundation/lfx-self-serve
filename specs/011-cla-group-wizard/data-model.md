# Data Model: Create CLA Group wizard in the Project Lens

**Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Nothing is stored in Self Serve. The wizard holds its entries in the page until Finish, and EasyCLA stores the CLA Group. All types below go to `packages/shared/src/interfaces/cla.interface.ts`, all values to `packages/shared/src/constants/cla.constants.ts`, and the pure rules to `packages/shared/src/utils/project-cla-wizard.utils.ts`. What only the page uses (the page-state types, the row locks, the screen copy, the two debounce times) is added with the page, not with the server routes.

## Types sent between the browser and the server

### `ProjectClaWizardContext` (answer of `GET /cla-group-wizard`)

| Field         | Type                                  | Meaning                                                                                                                    |
| ------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `projectUid`  | `string`                              | The project the wizard was opened on                                                                                       |
| `projectName` | `string`                              | Shown read-only in step 2 and printed on the CLA                                                                           |
| `topLevel`    | `boolean`                             | The project has no parent, or its parent is The Linux Foundation. A CLA Group that holds it is then at Project Group level |
| `entity`      | `ProjectClaWizardEntity`              | The legal entity, or why it is missing                                                                                     |
| `templates`   | `ProjectClaWizardTemplate[]`          | Templates the lens can fill, in EasyCLA's order                                                                            |
| `rows`        | `ProjectClaWizardProjectRow[]`        | The project first, then its Active direct projects by name                                                                 |
| `blocked`     | `ProjectClaWizardBlockReason \| null` | Set when no row can be ticked                                                                                              |

### `ProjectClaWizardEntity`

A discriminated union on `status`:

| `status`       | Extra fields               | Meaning                                                        |
| -------------- | -------------------------- | -------------------------------------------------------------- |
| `ok`           | `name: string`             | The formal name of the legal entity                            |
| `missing-name` | `legalProjectName: string` | The legal entity was found but has no formal name              |
| `not-found`    | none                       | No Incorporated Entity or Series LLC on the legal parent chain |

### `ProjectClaWizardTemplate`

| Field         | Type     | Source in EasyCLA |
| ------------- | -------- | ----------------- |
| `id`          | `string` | `ID`              |
| `name`        | `string` | `Name`            |
| `description` | `string` | `description`     |

### `ProjectClaWizardProjectRow`

| Field            | Type                                                       | Meaning                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `projectUid`     | `string`                                                   | The row's project                                                                                                                                                        |
| `name`           | `string`                                                   | Project name                                                                                                                                                             |
| `level`          | `0 \| 1`                                                   | 0 is the project the wizard was opened on                                                                                                                                |
| `activeChildren` | `number \| null`                                           | Active projects directly under the row (the "Total Projects" column). Counted for level 0 only; `null` for the rows under it                                             |
| `state`          | `'free' \| 'taken' \| 'unavailable' \| 'children-covered'` | `taken`: already in a CLA Group. `unavailable`: no match in EasyCLA. `children-covered`: level 0 of a top-level project only, a project under it already has a CLA Group |
| `claGroupName`   | `string \| null`                                           | Set for `taken`                                                                                                                                                          |

Salesforce ids never leave the server.

### `ProjectClaWizardBlockReason`

`'project-in-cla-group'` (the project is itself taken and no row under it is free), `'projects-in-cla-groups'` (the project itself is `children-covered` and every row under it is taken) or `'no-active-projects'` (no row is free for another reason).

### `ProjectClaNameCheck` (answer of the name check)

| Field     | Type                     | Meaning                       |
| --------- | ------------------------ | ----------------------------- |
| `status`  | `'available' \| 'taken'` |                               |
| `message` | `string \| null`         | EasyCLA's message for `taken` |

### `ProjectClaPreviewRequest` (body of the preview)

| Field          | Type     | Rule                           |
| -------------- | -------- | ------------------------------ |
| `templateId`   | `string` | One of the context's templates |
| `contactEmail` | `string` | Valid e-mail after trimming    |

### `ProjectClaGroupCreate` (body of create)

| Field          | Type       | Rule                                                            |
| -------------- | ---------- | --------------------------------------------------------------- |
| `name`         | `string`   | `claGroupNameError` returns nothing                             |
| `description`  | `string`   | Empty, or `claGroupDescriptionError` returns nothing            |
| `iclaEnabled`  | `boolean`  | At least one of the two is `true`                               |
| `cclaEnabled`  | `boolean`  |                                                                 |
| `templateId`   | `string`   | One of the context's templates                                  |
| `contactEmail` | `string`   | Valid e-mail after trimming                                     |
| `projectUids`  | `string[]` | One or two distinct uids that `claWizardSelectionError` accepts |

### `ProjectClaGroupCreated` (answer of create)

| Field              | Type                       | Meaning                                                                           |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------- |
| `claGroupId`       | `string`                   | The new CLA Group                                                                 |
| `missingDocuments` | `ProjectClaTemplateType[]` | Chosen CLA types for which EasyCLA returned no document. Empty in the normal case |

## Page state (browser only)

| Type                          | Values                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProjectClaWizardStep`        | `'details' \| 'template' \| 'projects'`                                                                                                                    |
| `ProjectClaWizardPageState`   | `loading`, `not-active`, `no-access`, `unavailable`, `blocked` (with the reason), `refused` (with the reason the server wrote), `ready` (with the context) |
| `ProjectClaNameLookupStatus`  | `'idle' \| 'checking' \| 'available' \| 'taken' \| 'unavailable'`                                                                                          |
| `ProjectClaPreviewState`      | per CLA type: `idle`, `loading`, `ready` (blob address), `failed`                                                                                          |
| `ProjectClaWizardSubmitPhase` | `'idle' \| 'submitting' \| 'done'`                                                                                                                         |

The form is one reactive `FormGroup`: `name`, `description`, `iclaEnabled`, `cclaEnabled`, `templateId`, `contactEmail`, and `projects`, a form record with one boolean control per row (the app's checkbox wrapper needs a form control).

## Pure rules (`project-cla-wizard.utils.ts`)

| Function                                   | Input                                            | Output                                                                                                                |
| ------------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `claGroupNameError(value)`                 | the trimmed name                                 | `null`, or one of `required`, `first-character`, `length`, `characters`                                               |
| `claGroupDescriptionError(value)`          | the trimmed description                          | `null`, or `first-character`, `length`, `characters`                                                                  |
| `claTypeWarning(icla, ccla)`               | the two checkboxes                               | `null`, `none`, `ccla-only`, `icla-only`                                                                              |
| `claWizardRowLock(row, context, ticked)`   | one row, the context, the ticked uids            | `null`, `taken`, `unavailable`, `children-covered`, `sibling-ticked`, `other-level-ticked`                            |
| `claWizardSelectionError(context, ticked)` | the context, the ticked uids                     | `null`, or `empty`, `unknown-project`, `not-free`, `siblings`, `both-levels`                                          |
| `claWizardIsGroupLevel(context, ticked)`   | the context, the ticked uids                     | `boolean`: the level 0 row is ticked, its `activeChildren` is above 0, and `topLevel` is `true` (comes with the page) |
| `claWizardFilingParent(context, ticked)`   | the context, the ticked uids                     | `'project'` or `'parent'`: which project the CLA Group is filed under (see below)                                     |
| `claWizardBlockReason(rows)`               | all rows                                         | `ProjectClaWizardBlockReason \| null`                                                                                 |
| `claLegalEntityOf(chain)`                  | the project and its legal parents, nearest first | `ProjectClaWizardEntity`                                                                                              |

The contact e-mail is checked with the app's existing `isValidEmail`. Filling a template's fields and finding a missing document work on EasyCLA's own shapes, so they live with the server code (`project-cla-group-create.service.ts`), not here.

Selection rule (`claWizardSelectionError`): every ticked uid is a `free` row; at most one ticked row has `level` 1; the level 0 row and a level 1 row are ticked together only when `topLevel` is `true`.

Filing parent (`claWizardFilingParent`):

| Ticked                                       | `topLevel` | Filed under                                                                  |
| -------------------------------------------- | ---------- | ---------------------------------------------------------------------------- |
| the level 0 row, alone or with a level 1 row | `true`     | the project itself (`project`)                                               |
| the level 0 row                              | `false`    | the project's parent (`parent`)                                              |
| only a level 1 row                           | either     | the project the wizard was opened on (`project`), which is that row's parent |

Name and description rule: first character matches `[\w\p{L}]`; every character matches `[\w\s\p{L}()\[\]\.+-_]`; flags `iu`; name 2 to 100 characters; description 2 to 256.

## What the server sends to EasyCLA on create

| EasyCLA field                  | Value                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cla_group_name`               | `name`, trimmed                                                                                                                                               |
| `cla_group_description`        | `description`, trimmed; left out when empty                                                                                                                   |
| `icla_enabled`, `ccla_enabled` | as chosen                                                                                                                                                     |
| `ccla_requires_icla`           | always `false`                                                                                                                                                |
| `foundation_sfid`              | the Salesforce id of the filing parent (`claWizardFilingParent`). `topLevel` is `true` when the project has no parent or its parent's slug is `tlf` or `ROOT` |
| `project_sfid_list`            | the Salesforce ids of the ticked rows                                                                                                                         |
| `template_fields.TemplateID`   | `templateId`                                                                                                                                                  |
| `template_fields.MetaFields`   | the template's own fields, filled: `PROJECT_NAME` = project name, `PROJECT_ENTITY_NAME` = entity name, `CONTACT_EMAIL` = e-mail                               |

## New constants

| Name                                           | Value                                                                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PROJECT_CLA_GROUP_NAME_MIN` / `_MAX`          | 2 / 100                                                                                                                                                                   |
| `PROJECT_CLA_GROUP_DESCRIPTION_MAX`            | 256                                                                                                                                                                       |
| `PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS`           | 300                                                                                                                                                                       |
| `PROJECT_CLA_PREVIEW_DEBOUNCE_MS`              | 1000                                                                                                                                                                      |
| `PROJECT_CLA_LEGAL_ENTITY_TYPES`               | `['Incorporated Entity', 'Series LLC']`                                                                                                                                   |
| `PROJECT_CLA_WIZARD_ERRORS`                    | the texts the server sends for the wizard routes: staff only, legal entity missing, selection not allowed, name taken, project taken, create failed, create not confirmed |
| `PROJECT_CLA_LEGAL_PARENT_MAX_HOPS`            | 5                                                                                                                                                                         |
| `PROJECT_CLA_TEMPLATE_VARIABLES`               | `PROJECT_NAME`, `PROJECT_ENTITY_NAME`, `CONTACT_EMAIL`                                                                                                                    |
| `PROJECT_CLA_WIZARD_STEPS`                     | the three steps with title and sub-title                                                                                                                                  |
| `PROJECT_CLA_WIZARD_COPY`                      | every text of the spec's copy table and the dialogs; the staff-only note is `PROJECT_CLA_CREATE_COPY.staffOnly`                                                           |
| `PROJECT_CLA_ERROR_CODES.claGroupNameTaken`    | `EASYCLA_CLA_GROUP_NAME_TAKEN`                                                                                                                                            |
| `PROJECT_CLA_ERROR_CODES.claGroupProjectTaken` | `EASYCLA_CLA_GROUP_PROJECT_TAKEN`                                                                                                                                         |

## Server-only types (`apps/lfx-one/src/server/types/cla.types.ts`)

`EasyClaTemplate` gains `description` and `metaFields` (`name`, `description`, `templateVariable`, `value`). New: `EasyClaGroupCreateInput` (the table above), `EasyClaGroupValidation` (`valid`, `validation_errors`). The create answer is the existing `EasyClaGroupSummary`.
