# Contract: wizard server routes

Browser ↔ Self Serve server, and Self Serve server ↔ EasyCLA. Types are in [data-model.md](../data-model.md).

All routes are mounted under `/api/projects/:projectUid/easycla`, where `:projectUid` is the v2 project id.

## Steps every route passes, in this order

1. Feature flag `project-lens-cla-m4-enabled` (existing): off answers `404 EASYCLA_PROJECT_LENS_DISABLED`.
2. Impersonation (existing): any method other than `GET` or `HEAD` answers `403 IMPERSONATION_READ_ONLY`.
3. Project scope (existing): no Salesforce id for the project answers `404 EASYCLA_PROJECT_UNAVAILABLE`.
4. **New, `requireProjectClaGroupCreateLfStaff`** (a variant of `requireProjectClaLfStaff` with the wizard's message): a caller who is not LF staff gets `403 EASYCLA_FORBIDDEN`.
5. **In the service, first thing** (as the GitLab routes do): the caller must hold ACS `cla_group:view` and `cla_group_create:create` on the project (`canCreateClaGroups`), the pair `projectClaCreateState` reads for the page. Refused answers `403 EASYCLA_FORBIDDEN`; an ACS read that fails answers `502 EASYCLA_UNAVAILABLE`. EasyCLA is not contacted before steps 4 and 5 pass.

Every answer carries `Cache-Control: no-store`. Errors use the module's shape (`code`, client message), and the upstream body is never relayed.

## `GET /cla-group-wizard`

Answers `200` with `ProjectClaWizardContext`.

How it is built:

| Part          | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projectName` | the v2 project                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `entity`      | the v2 project and its legal parents, by `claLegalEntityOf`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `templates`   | EasyCLA `GET /v4/template`, filtered by `fillClaTemplateFields`                                                                                                                                                                                                                                                                                                                                                                                                 |
| `topLevel`    | the v2 project has no parent, or its parent's slug is `tlf` or `ROOT`                                                                                                                                                                                                                                                                                                                                                                                           |
| `rows`        | the v2 project and its direct children with stage Active; Salesforce ids by one batch lookup (a row is `unavailable` only when the lookup confirms there is no id; a lookup without an answer fails the request); `taken` and `claGroupName` from EasyCLA `GET /v4/foundation/{projectSfid}/cla-groups` (cache skipped). The level 0 row of a top-level project is `children-covered` when it is not `taken` and that list holds a CLA Group of another project |
| `blocked`     | `claWizardBlockReason(rows)`                                                                                                                                                                                                                                                                                                                                                                                                                                    |

The project's stage must be Active, otherwise `409 EASYCLA_REJECTED` with the "only available for active projects" message. The Linux Foundation itself (slug `tlf` or `ROOT`) answers `409 EASYCLA_REJECTED`: EasyCLA never accepts it.

Errors: a v2 or EasyCLA read that fails answers `502 EASYCLA_UNAVAILABLE` (`504` on a timeout). EasyCLA answers `400` for some of its own failed reads (the template list, the CLA Group list); those are `502` here too, and their text is not relayed. A legal parent the caller cannot see (`403` or `404`) gives `entity.status: 'not-found'`, not an error; any other failed read of a legal parent is `502`.

## `GET /cla-group-wizard/name-check?name=<name>`

- `name` is trimmed and must pass `claGroupNameError`, otherwise `400` (field `name`), before EasyCLA is asked.
- Upstream: `POST /v4/cla-group/validate` with `{ "cla_group_name": "<name>" }`.
- Answers `200` with `ProjectClaNameCheck`: `available` when EasyCLA answers `valid: true`; `taken`, with EasyCLA's message, when it answers `valid: false` and the message says the name already exists. EasyCLA also answers `valid: false` when its own lookup failed; that, and any other answer, is `502 EASYCLA_UNAVAILABLE`, and its text is not relayed.
- A name EasyCLA's own pattern refuses answers `400` (field `name`), without EasyCLA's text.
- Errors: `502` or `504 EASYCLA_UNAVAILABLE`.

## `POST /cla-group-wizard/previews/:claType`

- `:claType` is `icla` or `ccla`, otherwise `400`.
- Body `ProjectClaPreviewRequest`. `templateId` must be an id and `contactEmail` a valid e-mail, otherwise `400` naming the field.
- The legal entity must be `ok` and the template one of the offered ones, otherwise `409 EASYCLA_REJECTED`.
- Upstream: `POST /v4/template/preview?template_for=<claType>` with `{ "TemplateID": ..., "MetaFields": [...] }`, where the project name and entity name come from the server, never from the request.
- Answers `200`, `Content-Type: application/pdf`, the PDF bytes, `Content-Disposition: attachment` with `icla.pdf` or `ccla.pdf`.
- Errors: `502` or `504 EASYCLA_UNAVAILABLE` with the preview-failed message. That includes EasyCLA's own `400`: the template and its values were checked before the call, so a refusal there is a document that could not be generated. An answer that is not a PDF (empty, or not starting with `%PDF`) answers `502`.
- The e-mail address is not logged.

## `POST /cla-groups`

- Body `ProjectClaGroupCreate`. Validated in this order, each failure `400` naming the field, before EasyCLA is asked: `name`, `description`, CLA types, `contactEmail`, `templateId`, `projectUids` (shape only).
- The server then rebuilds the context. Stage not Active, entity not `ok`, or `claWizardSelectionError` not empty answers `409 EASYCLA_REJECTED` with the matching message, or `409 EASYCLA_CLA_GROUP_PROJECT_TAKEN` when a picked project is `taken`.
- Upstream: `POST /v4/cla-group` with the payload of the data model, the signed-in user's own token.
- Answers `201` with `ProjectClaGroupCreated`.

Upstream answers:

| EasyCLA                                                                      | Route answers                                                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `200` with `cla_group_id`                                                    | `201`, `missingDocuments` from `missingClaDocuments`                                          |
| `200` without `cla_group_id`                                                 | `502 EASYCLA_UNAVAILABLE`                                                                     |
| `400` whose message says the name already exists                             | `409 EASYCLA_CLA_GROUP_NAME_TAKEN`                                                            |
| `400` whose message says a project is already enrolled or already associated | `409 EASYCLA_CLA_GROUP_PROJECT_TAKEN`                                                         |
| `400` saying the newly created CLA Group could not be loaded                 | `502 EASYCLA_UNAVAILABLE`, with the "check the CLA Groups list" message: the CLA Group exists |
| other `400`, `409`, `422`                                                    | same status, `EASYCLA_REJECTED`, the generic create message                                   |
| `401`, `403`                                                                 | `403 EASYCLA_FORBIDDEN`                                                                       |
| `5xx`, timeout, network                                                      | `502` or `504 EASYCLA_UNAVAILABLE`, with the "check the CLA Groups list" message              |

The route makes one upstream create call and never retries.

Logged on success: project uid, CLA Group id, the chosen CLA types, the number of projects, and whether a document is missing. Not logged: the name, the description, the e-mail.

## Changed existing behaviour

- `GET /cla-groups` skips the gateway cache, so a CLA Group shows in the list right after it is created. The CLA Group membership check of the other routes reads the cached list first and a fresh one on a miss, so the pages of a new CLA Group work at once without every request paying for an uncached list.
- `ProjectClaAccessService` gains `canCreateClaGroups(req, projectSfid)`.
- The four routes are served by a new `ProjectClaGroupCreateService` (`project-cla-group-create.service.ts`), so the module's main service does not grow.

## Test cases the route and service specs must hold

1. Each route: flag off `404`; impersonated `POST` `403`; not LF staff `403` with no upstream call; LF staff without the permission `403`; ACS unreadable `502`.
2. Context: a sub-project resolves its entity from the legal parent; a missing formal name gives `missing-name`; rows mark `taken` with the CLA Group name; a child with a confirmed missing Salesforce id is `unavailable`, and a lookup without an answer is `502`; archived children are left out; `blocked` for both reasons.
3. Name check: an invalid name `400` with no upstream call; `valid: false` with an "already exists" message gives `taken`; `valid: false` with any other message gives `502`.
4. Preview: names come from the server even when the body carries extra fields; the e-mail is absent from log calls; a non-PDF answer `502`.
5. Create: every body rule; the selection rule (two siblings refused; the project plus one child accepted at the top and refused elsewhere; the project refused when it is `children-covered`, which only a top-level project can be); the exact upstream payload, with `ccla_requires_icla: false` and the `foundation_sfid` of every row of the filing-parent table; each row of the upstream table; `missingDocuments` when an address is missing.
6. The same CLA Group for a child project is sent with the same `foundation_sfid` and `project_sfid_list` from the child's page and from its parent's page.
