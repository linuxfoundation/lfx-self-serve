<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Project Lens EasyCLA — server module

Internal note for the server routes behind EasyCLA in the Project Lens (#6709, #6710). Not Help Center copy.

## Routes

Mounted at `/api/projects/:projectUid/easycla`, where `:projectUid` is the v2 project id.

| Route                                                                       | Answers                                                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /access`                                                               | What the caller may do in EasyCLA (`ProjectClaAccess`)                  |
| `GET /cla-groups`                                                           | The project's CLA Groups (`ProjectClaGroupList`)                        |
| `GET /cla-groups/:claGroupId`                                               | One CLA Group of the project (`ProjectClaGroupDetail`)                  |
| `GET /github/organizations`                                                 | The project's GitHub organizations (`ProjectGithubOrganizationList`)    |
| `POST /github/organizations`                                                | Adds a GitHub organization to the project (`ProjectGithubOrganization`) |
| `DELETE /github/organizations/:organizationName`                            | Disassociates a GitHub organization from the project                    |
| `DELETE /github/repositories/:repositoryId`                                 | Stops enforcing the CLA on a repository                                 |
| `POST /cla-groups/:claGroupId/github/repositories`                          | Enforces the CLA on repositories for the CLA Group                      |
| `PUT /cla-groups/:claGroupId/github/organizations/:organizationName/config` | Saves an organization's auto-enable and branch protection settings      |
| `GET /gitlab/groups`                                                        | The project's GitLab groups (`ProjectGitlabGroupList`)                  |
| `POST /gitlab/groups`                                                       | Connects a GitLab group to the project (`ProjectGitlabGroup`)           |
| `PUT /cla-groups/:claGroupId/gitlab/repositories`                           | Turns CLA enforcement on or off for GitLab repositories                 |
| `PUT /cla-groups/:claGroupId/gitlab/groups/:groupId/config`                 | Saves a GitLab group's auto-enable and branch protection settings       |
| `DELETE /gitlab/groups?fullPath=<path>`                                     | Disassociates a GitLab group from the project, by its full path         |
| `GET /cla-groups/:claGroupId/gerrit/instances`                              | The CLA Group's Gerrit instances (`ProjectGerritInstanceList`)          |
| `DELETE /cla-groups/:claGroupId/gerrit/instances/:gerritId`                 | Unlinks a Gerrit instance from the CLA Group                            |
| `GET /cla-groups/:claGroupId/icla/signatures`                               | A page of the CLA Group's signed ICLAs (`ProjectIclaSignaturePage`)     |
| `PUT /cla-groups/:claGroupId/icla/users/:userId/invalidate`                 | Invalidates a contributor's ICLA, with a reason                         |
| `GET /cla-groups/:claGroupId/icla/signatures/:signatureId/document`         | LF staff: the link to one signed ICLA PDF (`ProjectClaDownloadLink`)    |
| `GET /cla-groups/:claGroupId/icla/pdfs`                                     | LF staff: the link to a zip of the signed ICLA PDFs                     |
| `GET /cla-groups/:claGroupId/icla/csv`                                      | LF staff: the signed ICLAs as a CSV attachment                          |

Every request passes these steps, in this order:

1. **Feature flag.** `project-lens-cla-m4-enabled` is evaluated for the caller keyed by LFID username, with the verified email as a context attribute so a targeting rule on `email` matches as it does in the browser (both are the impersonated user's while impersonating). Off, or LaunchDarkly not reachable, answers **404 `EASYCLA_PROJECT_LENS_DISABLED`** before any other step. The browser route `/project/easycla` and its menu entry read the same flag.
2. **Impersonation.** While impersonating, any method other than `GET` or `HEAD` is refused with **403 `IMPERSONATION_READ_ONLY`** before anything else runs. EasyCLA records the acting user on what it changes, so an impersonated change would be attributed to the wrong person. The block covers the whole router, so write routes added later inherit it.
3. **Project scope.** The uid is converted to the Salesforce project id with `ProjectService.getProjectSfidByUid` (the v1 mapping lookup). No mapping, an answer that is not a Salesforce id, or a failed lookup all answer **404 `EASYCLA_PROJECT_UNAVAILABLE`**, which the lens shows as "EasyCLA is not available". The lookup cannot tell a missing mapping from an outage.
4. **CLA Group membership** (routes with `:claGroupId`). The group must appear in EasyCLA's CLA Group list for the project's Salesforce id; otherwise **404 `EASYCLA_CLA_GROUP_NOT_IN_PROJECT`**. EasyCLA still authorizes the call itself.

## Who can do what

EasyCLA decides, from the caller's v1 (ACS) roles on the project, as it does for PCC. The routes send the signed-in user's own API gateway token, and during impersonation the impersonated user's token on reads. No machine token is used. Self Serve's own Manage and View project roles grant nothing here.

`GET /access` asks ACS what PCC asks, so the lens shows and hides actions the same way:

- **Permissions.** One `POST user-service /me/permissions/checks` with PCC's EasyCLA checks on the project's Salesforce id (`PROJECT_CLA_PERMISSION_CHECKS`, each `resource:action:project:<sfid>`), returned by name. An answer ACS leaves out is `false`. If the call fails the route answers **502 `EASYCLA_UNAVAILABLE`**, so the page offers a retry instead of reading the failure as no access.
- **LF staff.** `GET user-service /me/permissions?role=lf-staff`; `true` when ACS returns any permission for the role, as PCC reads it. A failed read is `false`. This is the ACS role, not the OpenFGA `team:lf-staff` check the rest of Self Serve uses.

Both reads use the impersonated user's token while impersonating, and fail rather than answer for the impersonator when that token is missing.

The menu shows EasyCLA only when the flag is on, the project's v2 `stage` is `Active`, and `claGroupView` (`cla_group:view`) is allowed. ACS grants that check to exactly the v1 project roles that can use EasyCLA in PCC. The Active rule is applied in the lens only, as PCC does; EasyCLA authorizes every call regardless.

## Errors

| Upstream answer                        | Route answer | Code                                   |
| -------------------------------------- | ------------ | -------------------------------------- |
| 401 or 403                             | 403          | `EASYCLA_FORBIDDEN`                    |
| 404                                    | 404          | `EASYCLA_NOT_FOUND`                    |
| 400, 409 or 422                        | same         | `EASYCLA_REJECTED` (EasyCLA's message) |
| 5xx, network failure or malformed body | 502          | `EASYCLA_UNAVAILABLE`                  |
| Timeout                                | 504          | `EASYCLA_UNAVAILABLE`                  |

The upstream body is dropped from every mapped error, because the gateway's 403 names the user and the error handler logs any body an error still carries. A rejection relays only EasyCLA's parsed message, as the client message. Codes and copy live in `PROJECT_CLA_ERROR_CODES` and `PROJECT_CLA_ERROR_MESSAGES` (`packages/shared/src/constants/cla.constants.ts`).

## CLA Group detail and template PDFs

`GET /cla-groups/:claGroupId` answers `ProjectClaGroupDetail`: the CLA Group plus its template.

- **Custom template.** `customTemplate` is `true` when EasyCLA has no template ID for the group, which is how PCC tells a custom template. It is set on the list too.
- **Template name.** Read from EasyCLA `GET /v4/template` (any signed-in user may read it) and matched on the template ID. A custom template has no name. A failed lookup leaves the name empty and the request still succeeds.
- **Template PDFs.** `iclaPdfUrl` and `cclaPdfUrl` are set only when the caller holds the ACS `lf-staff` role (the same read as `/access`), and only for an `https` address. Everyone else, and a failed staff read, gets `null`. Template PDF addresses are returned to LF staff only, because PDF downloads in the lens are LF staff only (epic #6700).

The list route never carries PDF addresses.

## GitHub organizations

EasyCLA keeps GitHub organizations per project, not per CLA Group, so these routes hang off the project, not a CLA Group. The lens shows them on a CLA Group's Repositories tab.

- **List.** `GET /github/organizations` reads EasyCLA `GET /v4/project/{projectSFID}/github/organizations`. When the project is in a CLA Group under a foundation, EasyCLA answers every organization under that foundation. `installed` is `false` when EasyCLA reports `no_connection`, which means the EasyCLA GitHub App is not installed on the organization, and when the status is missing or one the BFF does not recognize. `connection_failure` stays `installed: true`, because the app is installed but EasyCLA could not read the organization's repositories from GitHub. The lens shows that row as "Can't read repositories", without a repository count, and offers Install so an owner can reinstall the app.
- **Add.** `POST /github/organizations` takes `{ organizationName }`, checks it against GitHub's organization name rule (`400` otherwise, before EasyCLA is asked), and sends it to EasyCLA with auto-enable and branch protection off, as PCC does. A refusal (`400` or `409`, for a name GitHub does not know or one already in a project) is relayed as `EASYCLA_REJECTED` with EasyCLA's message, which the lens maps to PCC's copy.
- **Install.** There is no callback. The lens opens the EasyCLA GitHub App for its environment (`environment.urls.easyclaGithubApp`) in a new tab and reloads the list whenever the install dialog closes.
- **Repositories.** Each organization carries its `repositories`, from the same read. `ownership` compares the repository's project in EasyCLA with this project: `available` (none), `this-project` or `other-project`. Another project's id is never sent to the browser, and `claGroupId` is set only for `this-project`. `reachable` is `false` when EasyCLA reports `connection_failure` for the repository. The read skips the gateway cache, so the list shows a write the user just made.
- **Configure address.** `configureUrl` is EasyCLA's `installationURL`, kept only when it is an `https://github.com/` address.
- **Enforce.** `POST /cla-groups/:claGroupId/github/repositories` takes `{ organizationName, githubIds }` (1 to 500 GitHub repository ids, decimal strings) for a CLA Group of the project, and sends them to EasyCLA `POST /v4/project/{projectSFID}/github/repositories` with that CLA Group. `DELETE /github/repositories/:repositoryId` takes EasyCLA's repository id (a UUID); EasyCLA refuses a repository that belongs to another project.
- **Settings.** `PUT /cla-groups/:claGroupId/github/organizations/:organizationName/config` takes `{ autoEnabled, branchProtectionEnabled }`. It re-reads the organization (`404` if the project does not have it), and sends the path's CLA Group as the auto-enable CLA Group only when auto-enable is being turned on. Otherwise it keeps the organization's existing auto-enable CLA Group, so saving branch protection never moves auto-enable from another CLA Group.
- **Disassociate.** `DELETE /github/organizations/:organizationName` re-reads the list first. While any repository of the organization is enforced, by this project or another, it answers **409 `EASYCLA_ORG_HAS_ENFORCED_REPOSITORIES`** without calling EasyCLA, as PCC refuses the same case. Otherwise it calls EasyCLA `DELETE /v4/project/{projectSFID}/github/organizations/{organizationName}`.

The lens offers the list with `githubOrganizationsView` and Add and Install with `githubOrganizationsCreate`, both from `GET /access`. Enforce switches need both `githubRepositoriesCreate` and `githubRepositoryRemove`, as in PCC; Disassociate needs `githubOrganizationRemove`; settings and Configure follow `githubOrganizationsCreate`. EasyCLA authorizes each call itself.

A repository owned by another project, or enforced by another CLA Group of this project, is shown locked with the reason. Turning off the header switch unenforces this CLA Group's repositories one request at a time and stops at the first failure.

A confirmed enforce, unenforce, settings save or disassociate runs to completion and reports its result even if the user leaves the GitHub tab. A reopened tab for the same project offers no switch or Disassociate until the write settles and a list requested after it arrives; a list requested earlier does not unlock it, even if it lands later. Enforcing or unenforcing a whole organization counts as one write across all its requests. Writes are tracked per project, so a write in one project does not lock another.

## GitLab groups

EasyCLA keeps GitLab groups per project, like GitHub organizations, and calls them organizations. The lens shows them on the GitLab sub-tab of a CLA Group's Repositories tab.

- **List.** `GET /gitlab/groups` first checks ACS `gitlab_organizations:view_all` (as the impersonated user while impersonating) and answers `403 EASYCLA_FORBIDDEN` when it is refused, or `502 EASYCLA_UNAVAILABLE` when it cannot be read, so an ACS outage stays retryable. It then reads EasyCLA `GET /v4/project/{projectSFID}/gitlab/organizations`, skipping the gateway cache. For a project under a foundation, EasyCLA answers every group in the foundation, each with its owning `project_sfid`. An answer with no `list` means no groups, and a group EasyCLA holds by ID with no full path is skipped. `installed` is `false` for `no_connection` and for a status the BFF does not recognize. `connection_failure` stays `installed: true`; the lens shows it as "Can't read projects" and offers Install so an owner can authorize the app again.
- **Connect.** `POST /gitlab/groups` takes `{ groupUrl }`, which must be a `https://gitlab.com/<path>` address (`400` otherwise, before EasyCLA is asked). The BFF first checks ACS `gitlab_organizations:create` and answers `403 EASYCLA_FORBIDDEN` when it is refused, or `502` when it cannot be read, without contacting EasyCLA. It then reads the list; a timeout on that read answers `502`, since nothing was written. If the project already has the group, the route answers it without asking EasyCLA again, because EasyCLA's add overwrites an existing group's settings. Otherwise the BFF sends the group's full path with auto-enable and branch protection off, as PCC does. EasyCLA answers the whole list, so the route answers the group it just connected, and `502` when that list does not hold the group under the requested project. A refusal (`400` or `409`, for example a group already in another project) is relayed as `EASYCLA_REJECTED` with fixed copy (`gitlabGroupRejectionCopy`), never EasyCLA's own text, which can name the project that owns the group. EasyCLA can take longer than the gateway allows to connect a group it cannot authorize; the route then answers `504`, and the lens reloads the list to see whether the group was added.
- **Install.** Connecting is an authorization on GitLab. Each group carries EasyCLA's `installation_url`, a GitLab authorize link with a one-time state. The BFF passes it on as `installUrl` only when it is a `https://gitlab.com/oauth/authorize` address, only to a caller ACS lets create GitLab groups (`gitlab_organizations:create`), only for a group whose `project_sfid` is the requested project (`ownedByProject`; the lens offers no Install for other projects' groups), and never while impersonating, because opening it authorizes the group. The lens opens it in a new tab and reloads the list whenever the install dialog closes. GitLab then shows EasyCLA's own success page; there is no callback to the lens.

- **Enforce.** `PUT /cla-groups/:claGroupId/gitlab/repositories` takes `{ gitlabIds, enforced }` (1 to 500 GitLab repository ids, decimal strings) for a CLA Group of the project. The BFF checks ACS `gitlab_repositories:update`, then re-reads the list. An id that is not a repository of one of this project's groups answers `404`, and a repository owned by another project or enforced by another CLA Group answers `409 EASYCLA_REJECTED` with the lock reason, both without calling EasyCLA. Repositories already in the requested state are skipped; the rest go to EasyCLA `PUT /v4/project/{projectSFID}/gitlab/repositories` as `enroll` or `unenroll` with that CLA Group.
- **Settings.** `PUT /cla-groups/:claGroupId/gitlab/groups/:groupId/config` takes `{ autoEnabled, branchProtectionEnabled }`. The BFF checks ACS `gitlab_organizations_configure:update`, re-reads the group (`404` if this project does not own it), and calls EasyCLA `PUT /v4/project/{projectSFID}/gitlab/group/{groupID}/config`. As for GitHub, the path's CLA Group becomes the auto-enable CLA Group only when auto-enable is being turned on.
- **Disassociate.** `DELETE /gitlab/groups?fullPath=<path>` is keyed by the group's full path, as PCC is, because a group that is not authorized yet has no GitLab id. The BFF checks ACS `gitlab_organization_delete:remove`, then re-reads the list and answers `404` unless this project owns a group with exactly that path. While any of its repositories is enforced it answers **409 `EASYCLA_ORG_HAS_ENFORCED_REPOSITORIES`** without calling EasyCLA; EasyCLA's own refusal for the same case gets the same answer. Otherwise it calls EasyCLA `DELETE /v4/project/{projectSFID}/gitlab/organization?organization_full_path=<path>`.

The lens offers the list with `gitlabOrganizationsView`, Connect and Install with `gitlabOrganizationsCreate`, Enforce switches with `gitlabRepositoriesUpdate`, Settings with `gitlabOrganizationsConfigure`, and Disassociate with `gitlabOrganizationDelete`, all from `GET /access`. The BFF checks the same permissions on its routes, answering `403 EASYCLA_FORBIDDEN` when one is refused and `502` when it cannot be read, and EasyCLA authorizes each call itself as well. A confirmed enforce, settings save or disassociate runs to completion and reports its result even if the user leaves the GitLab tab. After a write, and in a reopened tab for the same project, the switches, Additional settings and Disassociate stay disabled until the write settles and a list requested after it arrives; a list requested earlier does not unlock them, even if it lands later. A write in another project does not lock it.

## Gerrit instances

EasyCLA keeps Gerrit instances per CLA Group and project, so these routes hang off a CLA Group. The lens shows them on the Gerrit sub-tab of a CLA Group's Repositories tab.

- **List.** `GET /cla-groups/:claGroupId/gerrit/instances` first checks ACS `gerrits:view_all` (as the impersonated user while impersonating) and answers `403 EASYCLA_FORBIDDEN` when it is refused, or `502 EASYCLA_UNAVAILABLE` when it cannot be read. It then reads EasyCLA `GET /v4/cla-group/{claGroupID}/project/{projectSFID}/gerrits`, skipping the gateway cache. EasyCLA answers every instance of the CLA Group, each with its owning `projectSFID` and the repositories it reads from the Gerrit host. `ownedByProject` is `true` when that project is the requested one. An instance without a name is left out. EasyCLA omits the repository list when it could not read the instance's host; `repositoriesReadable` is then `false` and the lens says so, while a host with no repositories reads as empty. A repository counts as CLA-enabled only when EasyCLA says `true`. `url` is kept only when it is an `https` address.
- **Unlink.** `DELETE /cla-groups/:claGroupId/gerrit/instances/:gerritId` takes EasyCLA's Gerrit id (a UUID, `400` otherwise). The BFF checks ACS `gerrit:remove` first and answers `403` or `502` as for the list, without contacting EasyCLA. It then calls EasyCLA `DELETE /v4/cla-group/{claGroupID}/project/{projectSFID}/gerrits/{gerritID}`, which refuses an instance of another project or CLA Group. A refusal is relayed as `EASYCLA_REJECTED` with fixed copy, never EasyCLA's own text, which can name another project. The lens asks for confirmation first and reloads the list afterwards. A confirmed unlink runs to completion and reports its result even if the user leaves the Gerrit tab; a reopened tab offers no Unlink until it settles, then reloads.
- **Add.** There is no add route. Gerrit instances are hosted by the LF and set up by support, so the lens shows a contact-support note instead.

The lens offers the list with `gerritsView`, the contact-support note with `gerritsCreate`, and Unlink with `gerritRemove`, all from `GET /access`, and never Unlink while impersonating or on another project's instance. The BFF checks view and remove on its routes, and EasyCLA authorizes each call itself as well.

## ICLA signatures

- **List.** `GET /cla-groups/:claGroupId/icla/signatures` first checks ACS `project_signatures:view_all` and answers `403 EASYCLA_FORBIDDEN` when it is refused, or `502 EASYCLA_UNAVAILABLE` when it cannot be read. It then reads EasyCLA `GET /v4/cla-group/{claGroupID}/icla/signatures?signed=true`, skipping the gateway cache. `signed=true` alone returns active and invalidated ICLAs and leaves out ones never signed; with neither `signed` nor `approved` EasyCLA returns active ICLAs only. Each page holds up to 25 rows. EasyCLA pages forward only and gives no total, so `nextKey` is passed back for the next page and is `null` on the last one; it must be a UUID (`400` otherwise). A row without a signature or user id is left out. An ICLA is `invalidated` when EasyCLA has it unapproved or carries an invalidation date. Its reason is EasyCLA's free-text note, or a label for EasyCLA's reason code when there is no note. A CLA Group with ICLA disabled answers an empty page.
- **Search.** `searchTerm` (trimmed, at most 100 characters, `400` otherwise) is passed to EasyCLA, which matches it, case-insensitively and anywhere in the value, against the name, email, LF username, GitHub username and DocuSign name. A search term is often an email address, so it is redacted from logged and RUM URLs (`SEARCH_TEXT_PARAMS` in `credential-redaction.utils.ts`) and from the inbound trace span, and the outbound EasyCLA span is not recorded when it carries one (`otel.mjs`). The route's operation log records only whether a search was made.
- **Invalidate.** `PUT /cla-groups/:claGroupId/icla/users/:userId/invalidate` takes the contributor's EasyCLA user id (a UUID) and `{ reason }`, 5 to 500 characters after trimming, checked before the CLA Group lookup so an invalid reason answers `400` without EasyCLA being asked. Other body fields are ignored. The BFF checks ACS `project_signatures:view_all` as for the list, then calls EasyCLA `PUT /v4/cla-group/{claGroupID}/user/{userID}/icla` with the reason as EasyCLA's free-text `note` and no reason code. EasyCLA authorizes the caller itself, records who invalidated the ICLA and when, and emails the contributor that their ICLA is no longer valid. The email does not include the reason. EasyCLA answers every refusal with `400`, including an ICLA already invalidated, so a refusal is relayed as `EASYCLA_REJECTED` with fixed copy. Refused while impersonating, as every write is.
- **Downloads.** The signed document, the signed PDFs zip and the CSV export are LF staff only (the same `lf-staff` read as `/access`), as template PDFs are; anyone else gets `403 EASYCLA_FORBIDDEN` before the CLA Group lookup, so EasyCLA is never asked. The role is read once per request. The signed document first reads `GET /v4/signatures/id/{signatureID}` and answers `404 EASYCLA_NOT_FOUND` unless the signature's CLA Group (`projectID`) is the route's `:claGroupId`; only then does it read `GET /v4/signatures/{signatureID}/signed-document`. The zip reads `GET /v4/signatures/project/{claGroupID}/icla/pdfs`; each answers `{ url }`, and only an `https` address is returned (`502` otherwise). The CSV reads `GET /v4/signatures/project/{claGroupID}/icla/csv` and is served as `text/csv` with an attachment name built from the CLA Group name. Every ICLA read route answers `Cache-Control: no-store`.
