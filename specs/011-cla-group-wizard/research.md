# Research: Create CLA Group wizard in the Project Lens

**Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Sources read: the M4 prototype, PCC's wizard (`lfx-pcc`, `apps/v1-frontend/src/app/modules/tools/cla/create-cla-group`), the EasyCLA backend (`easycla`, `cla-backend-go` on `dev`), the ACS policy file for EasyCLA (`acs-cli`, `services/11-cla-service.yaml`), this repository on `main` (497918e4aa), and production data in the Snowflake mirror (synced 2026-12-28).

## R1. Which projects can be ticked together

- **Decision**: PCC's rule on two levels. The user ticks the project itself or one project directly under it; at the top (a project directly under The Linux Foundation, or without a parent) both together. Only ticked projects are sent. Refined by R18.
- **Rationale**: the 74 production CLA Groups with enrolled projects have these shapes: 62 hold one project directly under their parent, 8 hold only the parent, 4 hold the parent plus some of its projects, and none holds sibling projects without the parent. PCC's wizard disables the siblings of a ticked project, and EasyCLA refuses to enroll a project into a CLA Group that already holds a sibling, unless the parent has a CLA Group of its own. Every creation that can be reconstructed from the event log and the record dates (53 CLA Groups since March 2021) was the parent alone, one project under it, or, once, both. One foundation has a CLA Group of its own next to five CLA Groups of its projects, so ticking the parent must not enroll its projects.
- **Alternatives considered**: PCC's three levels (no production CLA Group was created for a project two levels below the page; the only such projects were enrolled later); the prototype's multi-select with "Project Group" meaning all projects (a shape EasyCLA does not allow today).

## R2. Where the wizard lives and who can open it

- **Decision**: a new page at `/project/easycla/cla-groups/new`, declared before `project/easycla/cla-groups/:claGroupId`, with the same `canMatch` (flag) and `canActivate` (project) guards as the two existing pages, `projectClaCreateGuard` from [lfx-self-serve#7876](https://github.com/linuxfoundation/lfx-self-serve/pull/7876), and a leave guard. The page works only when the project's stage is Active and `projectClaCreateState` answers `enabled` (LF staff, `claGroupView` and `claGroupCreate`, not impersonating). The guard sends everyone else back to the EasyCLA page; the page's own no-access state stays as the second check.
- **Rationale**: `GET /access` already returns `permissions.claGroupCreate` and `isLfStaff`, so the page needs no new read to decide. `new` cannot clash with a CLA Group id, which is a UUID.
- **Alternatives considered**: a dialog over the list page (three steps with PDF previews do not fit a dialog, and the prototype draws a page).

## R3. Server routes and their gate

- **Decision**: four routes under the existing router (`/api/projects/:projectUid/easycla`), all behind an LF staff middleware (`requireProjectClaGroupCreateLfStaff`, a variant of the existing one with the wizard's message) and, first thing in each service method, the ACS check `cla_group:view` and `cla_group_create:create` on the project, as the GitLab routes do. Contracts in [contracts/wizard-server-routes.md](./contracts/wizard-server-routes.md).

  | Route                                      | Purpose                                                                                                |
  | ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
  | `GET /cla-group-wizard`                    | Everything the wizard shows before the user types: project name, legal entity, templates, project rows |
  | `GET /cla-group-wizard/name-check?name=`   | Is the name free                                                                                       |
  | `POST /cla-group-wizard/previews/:claType` | The preview PDF of one CLA type                                                                        |
  | `POST /cla-groups`                         | Create                                                                                                 |

- **Rationale**: the router already applies the flag, the impersonation block and the project scope to every route, so new routes inherit them. LF staff is read once per request (`ProjectClaAccessService.isLfStaff`). The preview is a `POST` because its body carries an e-mail address, which must stay out of URLs and logs. The name check is a `GET`, like the Mentorship program name check.
- **Alternatives considered**: separate reads for templates, entity and project rows (three round trips before step 1 for data that is small and needed together); a `GET` preview with query parameters (puts the e-mail in the URL).

## R4. Legal entity name

- **Decision**: the server walks from the project along `legal_parent_uid` until it reaches a project whose `legal_entity_type` is `Incorporated Entity` or `Series LLC`, and uses that project's `legal_entity_name`. At most five hops. No such project, or an empty name, blocks step 2.
- **Rationale**: this is PCC's `findLegalParent`. Reading the project's own `legal_entity_name` is wrong for sub-projects: for a project of type `Subproject` the field holds the project's own name, and the real entity is the legal parent (for example The Linux Foundation). Checked in Salesforce for all 87 projects enrolled in a production CLA Group: all resolve to a named entity (60 are their own entity, 26 one hop, 1 two hops). Of the 1,373 Active projects, 1,361 resolve; the 12 that do not are internal allocations and unofficial sub-projects. The lens's project data carries the same three fields with the same values (five projects sampled, among them `tlf`).
- **Alternatives considered**: EasyCLA's `GET /v4/project-info/{sfid}` (returns the entity of the project itself, no legal parent); asking the user to type the entity name (PCC and the prototype show it read-only for legal reasons).
- **Risk**: the legal parent is read with the user's token. If a legal parent is not visible to the user, the walk ends and step 2 is blocked with the legal guidance. A legal parent that could not be read for another reason is an outage and answers 502, so it is never shown as a missing legal entity. Legal parents are foundations and LF entities, which are public.

## R5. The parent a CLA Group is filed under

- **Decision**: EasyCLA's `foundation_sfid` is the parent of the topmost ticked project, or that project itself when it has no parent or its parent is The Linux Foundation (slug `tlf`) or the hidden root (slug `ROOT`). The table is in the data model.
- **Rationale**: from a project's own page PCC sends that project's parent, or the project itself under The Linux Foundation. EasyCLA treats a project whose parent is The Linux Foundation as the top of its own tree, and never accepts The Linux Foundation itself. In production, 72 of 75 enrolled projects sit directly under the parent their CLA Group is filed under, and GitHub organizations are listed by that parent. PCC differs in one untried case: a project under a mid-level page is filed under the page's parent, two levels up. Filing it under its own parent gives the same data as creating it from its own page.
- **Alternatives considered**: PCC's behaviour in the untried case (a shape production does not have, and different data for the same project depending on the page); always the project itself (EasyCLA would then treat every CLA Group of a sub-project as foundation-level).

## R6. Project rows and "taken"

- **Decision**: rows are the project and its direct children, read from the query service inside the EasyCLA service (as the Mentorship service reads its project list), kept when their stage is Active. Their Salesforce ids are resolved in one batch (`resolveV1MappingBatch`, key `project.uid.<uid>`). "Taken" comes from EasyCLA's CLA Group list for the project (`GET /v4/foundation/{sfid}/cla-groups`), which the lens already reads and which lists the CLA Groups of the project and of the projects under it, with their project lists and names. The list is not complete: it leaves out the CLA Group of a project EasyCLA's own project summary does not show (found on DEV on 2026-12-30), and it still answers `200` when one of its later reads fails. So `GET /v4/foundation-mapping?foundationSFID=` is read as well: it is the table EasyCLA's enrollment check reads, has every project filed under the wizard's project, and carries no names. A row is `unavailable` only when the lookup confirms it has no Salesforce id; a lookup that times out fails the request, so a network problem never locks a valid project.
- **Rationale**: `ProjectService.getChildProjects` keeps only projects the caller can write in Self Serve, and EasyCLA rights are ACS roles, not Self Serve roles. There is no lookup from a Salesforce id back to a project uid, so the lens resolves forward for the rows it shows.
- **Alternatives considered**: `GET /v4/foundation-mapping` alone (no CLA Group names, and it sees only CLA Groups filed under this project).
- **Limit**: a child project the user's token cannot see in the query service is not listed.

## R7. CLA Group list must skip the gateway cache

- **Decision**: the list route (`GET /cla-groups`), the wizard context and create read a fresh list. The CLA Group membership check, which runs on every `/cla-groups/:claGroupId/...` route, reads the cached list first and a fresh one only when the CLA Group is not in it.
- **Rationale**: after a create the user lands on the new CLA Group's page, whose route first checks that the CLA Group is in the project's list. A cached list would answer "not in this project". EasyCLA's list read is heavy (it also counts signatures per CLA Group), so skipping the cache on all 21 routes behind the check would cost every request.
- **Alternatives considered**: skipping the cache on every read of the list (found in review: too wide); skipping it only after a create (the server cannot know a create just happened in another request).

## R8. Name and description rules

- **Decision**: one pure function per field in `packages/shared`, used by the browser and the server, with PCC's check copied as it is: first character `[\w\p{L}]`, then `[\w\s\p{L}()\[\]\.]` and the character range from `+` to `_`, flags `iu`; name 2 to 100 characters, description 2 to 256 or empty. Values are trimmed first.
- **Rationale**: the ticket asks for PCC's messages, and a name PCC accepts must be accepted here. PCC's pattern contains `+-_` inside a character class, which is a range (U+002B to U+005F), so it accepts more punctuation than the message names. The range is written explicitly (`+-_`) with a comment, so the linter and the next reader do not "fix" it.
- **Alternatives considered**: the stricter rule the message describes (would refuse names PCC and EasyCLA accept).

## R9. Name check

- **Decision**: the server forwards the trimmed name to EasyCLA `POST /v4/cla-group/validate` and answers `available` or `taken`, with EasyCLA's message for `taken`. EasyCLA also answers "not valid" when its own lookup failed, so only its "already exists" message counts as taken; anything else is an outage. The browser asks 300 ms after the last keystroke, only for a name that passes R8, and keeps the states idle, checking, available, taken and unavailable (with Retry).
- **Rationale**: EasyCLA's check is case-insensitive and covers every CLA Group in every project. The state model is the one the Mentorship wizard uses for its program name.
- **Alternatives considered**: no live check, relying on the create refusal (the user would learn about a taken name only after two more steps).

## R10. Preview

- **Decision**: the server builds the template values itself (project name and entity name from R4, the e-mail from the request), calls EasyCLA `POST /v4/template/preview?template_for=<type>` with `gatewayFetchBinary`, and answers the PDF bytes with `Cache-Control: no-store`. The browser asks for every chosen type in parallel, one second after the template or the e-mail last changed, drops stale answers, and shows each PDF in an `<iframe>` from a blob address with an "Open in a new tab" link next to it. "Download Reviewed Template" saves the same blobs as `ccla.pdf` and `icla.pdf`.
- **Rationale**: names never come from the browser, so a preview cannot show an entity the project does not have. The module already proxies a PDF this way for the Company Lens review copy. EasyCLA generates a preview in about five seconds, and the gateway timeout is 30 seconds. The app has no PDF viewer and no Content-Security-Policy that restricts frames; an iframe needs no new dependency.
- **Alternatives considered**: a PDF library such as the one PCC uses (a new runtime dependency for one screen); no inline preview, only links (the prototype shows the documents on the page).
- **To confirm on DEV**: the preview route answers a PDF although the gateway helper sends no `Accept` header (the endpoint declares `application/pdf` as its only response type), and the frame renders in Chrome, Firefox and Safari.

## R11. Template values

- **Decision**: the server reads the full template list (`GET /v4/template`) and fills each template's own `metaFields` by `templateVariable`: `PROJECT_NAME`, `PROJECT_ENTITY_NAME`, `CONTACT_EMAIL`. A template with any other variable is not offered.
- **Rationale**: EasyCLA matches fields on both `name` and `templateVariable` and refuses a template whose fields are not all filled. Both templates in EasyCLA today ("Apache Style", "ASWF 2020 v2.1") have exactly these three.
- **Alternatives considered**: hard-coding the three field names as PCC does (breaks silently if a template is added).

## R12. Create

- **Decision**: the server rebuilds the wizard context, validates the request against it (rules of R1 and R8, template offered, e-mail valid, every picked project a free row), and sends PCC's payload to EasyCLA `POST /v4/cla-group` with the user's own token: `cla_group_name`, `cla_group_description`, `icla_enabled`, `ccla_enabled`, `ccla_requires_icla: false`, `foundation_sfid` (R5), `project_sfid_list`, `template_fields`.
- **Rationale**: the Active-project rule and the selection rule are the lens's own, as in PCC, so the server applies them too and a request made directly gets the same answer as the screen. One create call also generates and stores the documents and enrolls the projects; PCC makes no second call.
- **Alternatives considered**: checking the picks only in the browser (the screen and the route could then disagree).

## R13. What can go wrong on create

- **Decision**:

  | EasyCLA answers                          | The lens answers                            | The user sees                                                                    |
  | ---------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------- |
  | 400 naming an existing CLA Group name    | 409 `EASYCLA_CLA_GROUP_NAME_TAKEN`          | The name is already used; check the CLA Groups list before choosing another name |
  | 400 naming an already enrolled project   | 409 `EASYCLA_CLA_GROUP_PROJECT_TAKEN`       | A project was added to another CLA Group in the meantime; step 3 reloads         |
  | Any other 400, 409 or 422                | same status, `EASYCLA_REJECTED`, fixed copy | PCC's generic create error                                                       |
  | 401 or 403                               | 403 `EASYCLA_FORBIDDEN`                     | No permission                                                                    |
  | 5xx, timeout, network                    | 502 or 504 `EASYCLA_UNAVAILABLE`            | Not responding; check the CLA Groups list before trying again                    |
  | 200 without a document for a chosen type | 201 with `missingDocuments`                 | The CLA Group opens with a warning naming the missing document                   |

- **Rationale**: EasyCLA's refusal texts can print project ids and the whole project tree, so they are never relayed. EasyCLA's create is not one transaction: a failure after the projects were enrolled leaves the CLA Group in place while the caller gets an error, and the retry is then refused as a duplicate name. In `template/service.go` a failed document generation returns no error (`return err` returns the outer, empty error), so a CLA Group can be created without a document; the response then carries no address for it.
- **Alternatives considered**: retrying on the server (a retry after a half-finished create produces the duplicate-name refusal and hides what happened).

## R14. Leaving the wizard

- **Decision**: a route leave guard (`canDeactivate`) that asks for confirmation when something was typed, as the Mentorship wizard does, and a `beforeunload` handler for reload and tab close while something was typed. Cancel and the breadcrumb navigate away and let the guard ask.
- **Rationale**: both patterns exist in the app. One place asks the question, so the cancel text is shown once.

## R15. Stepper

- **Decision**: a small presentational stepper component in the module, modelled on the Mentorship enroll stepper, with the prototype's title and sub-title per step.
- **Rationale**: the Mentorship stepper is typed to its own steps and has no sub-titles. It is 70 lines; a shared generic stepper is a refactor of another product's screen.
- **Alternatives considered**: PrimeNG's `p-stepper` (the styling rule asks for wrappers, and none exists).

## R16. Permissions needed upstream

- **Decision**: no ACS change.
- **Rationale**: the four EasyCLA calls map to ACS resources `template` (`view_all`), `template_preview` (`create`), `cla_group_validate` (`create`) and `cla_group_create` (`create`). The roles that hold `cla_group_create` hold the others.

## R18. The project row when projects under it have CLA Groups

- **Decision**: a top-level project itself cannot be ticked once a project under it has a CLA Group, as in the prototype. Below the top the project stays free: it is filed under its parent, so nothing becomes foundation-level, and its parent's page offers the same CLA Group. The project and a project under it can be ticked together only at the top.
- **Rationale**: EasyCLA decides "foundation-level" per parent, not per CLA Group: it is on as soon as any CLA Group filed under a parent holds that parent. Turning it on later changes how the existing CLA Groups under it behave: which projects can be added to them, and at which level CLA Manager roles are handled from then on. Seven production foundations have several CLA Groups and none at this level. The reverse order is safe and exists in production (a foundation's own CLA Group first, CLA Groups of its projects later). Below the top, a pair of the project and its child would be filed under a third project, which no production CLA Group is.
- **Alternatives considered**: PCC's behaviour, which allows both (kept the risk for seven foundations); a warning instead of a block (the effect is on other CLA Groups, which the user creating this one may not manage).
- **Source**: code reading by an independent review, not reproduced on DEV. Worth one DEV test before the rule is relaxed.

## R19. Leftover records

- **Finding**: three production projects have a record in EasyCLA's project mapping without a CLA Group. EasyCLA's list does not show them, and its create refuses them.
- **Decision**: no special handling. The refusal is shown as "project taken". Removing the three records is a support task outside this feature.

## R17. Delivery

- **Decision**: four pull requests, each one reviewable on its own: (0) this spec folder; (1) shared rules and server routes with their tests and the architecture note; (2) the page with steps 1 and 2; (3) step 3, create and leaving. The user documentation is [lfx-self-serve#6718](https://github.com/linuxfoundation/lfx-self-serve/issues/6718).
- **Rationale**: the repository asks for pull requests under 1,000 changed lines. The server part can be tested on DEV with a script before any screen exists.
