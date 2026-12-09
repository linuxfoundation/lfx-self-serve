<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Project Lens EasyCLA — server module

Internal note for the server routes behind EasyCLA in the Project Lens (#6709). Not Help Center copy.

## Routes

Mounted at `/api/projects/:projectUid/easycla`, where `:projectUid` is the v2 project id.

| Route                         | Answers                                          |
| ----------------------------- | ------------------------------------------------ |
| `GET /cla-groups`             | The project's CLA Groups (`ProjectClaGroupList`) |
| `GET /cla-groups/:claGroupId` | One CLA Group of the project (`ProjectClaGroup`) |

Every request passes three steps, in this order:

1. **Impersonation.** While impersonating, any method other than `GET` or `HEAD` is refused with **403 `IMPERSONATION_READ_ONLY`** before anything else runs. EasyCLA records the acting user on what it changes, so an impersonated change would be attributed to the wrong person. The block covers the whole router, so write routes added later inherit it.
2. **Project scope.** The uid is converted to the Salesforce project id with `ProjectService.getProjectSfidByUid` (the v1 mapping lookup). No mapping, an answer that is not a Salesforce id, or a failed lookup all answer **404 `EASYCLA_PROJECT_UNAVAILABLE`**, which the lens shows as "EasyCLA is not available". The lookup cannot tell a missing mapping from an outage.
3. **CLA Group membership** (routes with `:claGroupId`). The group must appear in EasyCLA's CLA Group list for the project's Salesforce id; otherwise **404 `EASYCLA_CLA_GROUP_NOT_IN_PROJECT`**. EasyCLA still authorizes the call itself.

## Who can do what

EasyCLA decides, from the caller's v1 (ACS) roles on the project, as it does for PCC. The routes send the signed-in user's own API gateway token, and during impersonation the impersonated user's token on reads. No machine token is used. Self Serve's own Manage and View project roles grant nothing here, and the routes do not read `project-lens-cla-m4-enabled`; the menu and access task (#6710) adds that check.

## Errors

| Upstream answer                        | Route answer | Code                                   |
| -------------------------------------- | ------------ | -------------------------------------- |
| 401 or 403                             | 403          | `EASYCLA_FORBIDDEN`                    |
| 404                                    | 404          | `EASYCLA_NOT_FOUND`                    |
| 400, 409 or 422                        | same         | `EASYCLA_REJECTED` (EasyCLA's message) |
| 5xx, network failure or malformed body | 502          | `EASYCLA_UNAVAILABLE`                  |
| Timeout                                | 504          | `EASYCLA_UNAVAILABLE`                  |

The upstream body is dropped from every mapped error, because the gateway's 403 names the user and the error handler logs any body an error still carries. A rejection relays only EasyCLA's parsed message, as the client message. Codes and copy live in `PROJECT_CLA_ERROR_CODES` and `PROJECT_CLA_ERROR_MESSAGES` (`packages/shared/src/constants/cla.constants.ts`).

The CLA Group payload carries no template PDF addresses. Downloads are limited to LF staff in the lens, and the task that adds them owns that check.
