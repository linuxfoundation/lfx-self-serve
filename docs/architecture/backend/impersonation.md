# User Impersonation

## Overview

User impersonation allows authorized LF staff to view the application as another user. This is a debugging and support tool — the impersonator sees the target user's dashboard, meetings, committees, and other data as if they were logged in as that user.

Impersonation uses Auth0's Custom Token Exchange (CTE) feature (RFC 8693) to obtain an access token with the target user's identity while keeping the impersonator's OIDC session intact.

**JIRA:** [LFXV2-1463](https://linuxfoundation.atlassian.net/browse/LFXV2-1463)

## Architecture

### Auth0 Infrastructure

The Auth0 side is managed in the `auth0-terraform` repo:

- **CTE Action** (`lfx_impersonation_token_exchange.js`) — validates the requestor, looks up the target user via Management API, and calls `api.authentication.setUserById()` to issue a new token
- **`can_impersonate` claim** — added to LFX v2 access tokens via `src/actions/custom_claims.js` for authorized impersonators (see Authorization below)
- **Token Exchange Profile** — maps the LFX v2 API `subject_token_type` to the impersonation CTE action
- **Auth Service Client** — the "LFX V2 Auth Service" client has `token_exchange` enabled with `allow_any_profile_of_type: ["custom_authentication"]`

### Authorization

The `can_impersonate` claim is granted in `src/actions/custom_claims.js` (`auth0-terraform`), and the authorization rule differs by tenant:

- **Production** — the user's per-client group list in `app_metadata` (`groups-<client_id>`) must include `lfx-self-serve-allowed-impersonators`.
- **Dev tenant** (`linuxfoundation-dev`) — any verified `@linuxfoundation.org` or `@contractor.linuxfoundation.org` email qualifies, since Auth0 groups are non-trivial to set up there.

### Token Exchange Flow

```text
┌──────────┐     ┌──────────────┐     ┌──────────────┐     ┌───────────┐     ┌─────────┐
│ Frontend  │     │ Express (us) │     │ Auth Service │     │   Auth0   │     │ Upstream│
│ (Angular) │     │              │     │   (NATS)     │     │   CTE     │     │  µsvc   │
└────┬─────┘     └──────┬───────┘     └──────┬───────┘     └─────┬─────┘     └────┬────┘
     │                  │                    │                   │                 │
     │ POST /api/impersonate                 │                   │                 │
     │  { targetUser: "jdoe" }               │                   │                 │
     │─────────────────>│                    │                   │                 │
     │                  │                    │                   │                 │
     │           Server checks:              │                   │                 │
     │            - can_impersonate claim     │                   │                 │
     │            - service configured       │                   │                 │
     │                  │                    │                   │                 │
     │                  │ NATS request       │                   │                 │
     │                  │  subject_token=    │                   │                 │
     │                  │   <user's JWT>     │                   │                 │
     │                  │  target_user=jdoe  │                   │                 │
     │                  │───────────────────>│                   │                 │
     │                  │                    │                   │                 │
     │                  │                    │ POST /oauth/token  │                 │
     │                  │                    │  grant_type=       │                 │
     │                  │                    │   token-exchange   │                 │
     │                  │                    │──────────────────>│                 │
     │                  │                    │                   │                 │
     │                  │                    │  { access_token }  │                 │
     │                  │                    │<──────────────────│                 │
     │                  │                    │                   │                 │
     │                  │  { access_token }   │                   │                 │
     │                  │<───────────────────│                   │                 │
     │                  │                   │                 │
     │           Store in appSession:       │                 │
     │            impersonationToken        │                 │
     │            impersonationUser         │                 │
     │            impersonator              │                 │
     │                  │                   │                 │
     │  200 OK          │                   │                 │
     │<─────────────────│                   │                 │
     │                  │                   │                 │
     │  Page reload     │                   │                 │
     │─────────────────>│                   │                 │
     │                  │                   │                 │
     │           Auth middleware:           │                 │
     │            req.bearerToken =         │                 │
     │             impersonation token      │                 │
     │                  │                   │                 │
     │                  │ Bearer <target>   │                 │
     │                  │──────────────────────────────────>│
     │                  │                   │              │
     │                  │          target user's data      │
     │                  │<─────────────────────────────────│
     │  Response        │                   │                 │
     │<─────────────────│                   │                 │
```

### Token Exchange via NATS

The CTE is performed by the **lfx-v2-auth-service** via NATS request-reply on subject `lfx.auth-service.impersonation.token_exchange`. The auth service handles all Auth0 client authentication (private key JWT, RFC 7523) internally — the UI server only sends the subject token and target user.

```typescript
// NATS request payload
{ subject_token: "<user's LFX v2 JWT>", target_user: "jdoe@example.com" }

// NATS response (success)
{ success: true, data: { access_token: "<target user's JWT>" } }

// NATS response (failure — documented Auth0 deny)
{ success: false, error: "target_user_not_found: Target user 'jdoe' not found" }

// NATS response (failure — current auth-service wrap when Auth0 returns HTTP 400)
{ success: false, error: "token exchange request failed: upstream returned status 400" }
```

`exchangeToken()` classifies those lookup-shaped strings as HTTP 404 `TARGET_USER_NOT_FOUND` with user-facing copy. Other `success: false` errors stay 400 `CTE_EXCHANGE_FAILED` with a generic message. Raw upstream text is kept on `errorBody.upstreamError` for logs (`getLogContext`). `toResponse()` does not forward that key, so it never becomes `upstreamCode`. The impersonation dialog maps `TARGET_USER_NOT_FOUND` to the locate copy and never renders the upstream string.

### User Search via NATS

The impersonation picker finds people through **lfx-v2-auth-service** on `lfx.auth-service.user.search` (`NatsSubjects.USER_SEARCH`), which searches Auth0 users by username (LFID), email or name, prefix-matched. This reaches every user with an LFID, not only committee members.

```typescript
// NATS request payload
{ subject_token: "<the admin's own access token>", query: "jane doe", limit: 10 }

// NATS response (success): email is present only when the identity provider has verified it
{ success: true, users: [{ user_id: "auth0|abc", username: "jdoe", name: "Jane Doe", email: "jane.doe@example.com" }] }

// NATS response (failure)
{ success: false, error: "user search is unavailable" }
```

The auth-service verifies `subject_token` itself (signature, issuer, expiry, audience and the `can_impersonate` claim) before it queries Auth0, and the search runs with the service's own credentials, so the token must be the **admin's own** and never a token for the user being impersonated. `searchUsers()` classifies the plain-text errors (`classifyImpersonationSearchFailure`) into 403 `IMPERSONATION_SEARCH_FORBIDDEN`, 400 `IMPERSONATION_SEARCH_INVALID`, 503 `IMPERSONATION_SEARCH_UNAVAILABLE` or 502 `IMPERSONATION_SEARCH_FAILED` with fixed public copy; the raw text stays on `errorBody.upstreamError` for logs. The query is free text that can hold a person's name or email, so it is never logged, and the route is a POST so the text travels in the body: a query string would be recorded by the request log (`reqSerializer` logs the URL), by the error handler's warn/error lines, by browser analytics (Datadog RUM resource URLs) and by traces. The service's own debug step logs only the query's length. The subject must be deployed in auth-service before the picker can list anyone beyond the recents. Until then the request fails and the dialog falls back to the recents alone.

Profile enrichment (fetching the target user's name and picture) also uses NATS via the `lfx.auth-service.user_metadata.read` subject — no direct Auth0 Management API calls are made from the UI server.

## Implementation Layers

### 1. Shared Interfaces

**`packages/shared/src/interfaces/impersonation.interface.ts`**

- `ImpersonationUser` — target user identity (`sub`, `email`, `username`, `name?`, `picture?`)
- `Impersonator` — real user identity (`sub`, `email`, `name`)
- `ImpersonationStartRequest`, `ImpersonationStartResponse`, `ImpersonationStatusResponse`
- `ImpersonationSuggestion` — a person the picker offers; `ImpersonationUserSearchResult` — one user in the auth-service search reply; `ImpersonationUserSearchResponse` — the `GET /api/impersonate/users` body

**`packages/shared/src/interfaces/auth.interface.ts`** — `AuthContext` has additional fields:

- `canImpersonate?: boolean` — whether the user has the `can_impersonate` claim
- `impersonating?: boolean` — whether an impersonation session is active
- `impersonator?: Impersonator` — the real user's identity during impersonation

### 2. Backend Service

**`apps/lfx-one/src/server/services/impersonation.service.ts`**

| Method                                                    | Purpose                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| `exchangeToken(req, targetUser, subjectToken?)`           | Performs CTE via NATS to `lfx-v2-auth-service`                   |
| `searchUsers(req, query, subjectToken, limit)`            | Searches users for the picker via NATS `user.search`             |
| `fetchTargetUserProfile(req, userId)`                     | Fetches target user's name/picture via NATS `user_metadata.read` |
| `startImpersonation(req, tokenResponse, claims, profile)` | Stores impersonation state in `appSession`                       |
| `stopImpersonation(req)`                                  | Clears impersonation state from `appSession`                     |
| `getImpersonationToken(req)`                              | Returns active impersonation token or null (clears if expired)   |
| `getImpersonationStatus(req)`                             | Returns current impersonation status                             |

### 3. API Endpoints

**`apps/lfx-one/src/server/routes/impersonation.route.ts`** — mounted at `/api/impersonate`

| Endpoint                        | Method | Purpose                                                              |
| ------------------------------- | ------ | -------------------------------------------------------------------- |
| `/api/impersonate`              | POST   | Start impersonation (body: `{ targetUser: "email-or-username" }`)    |
| `/api/impersonate/stop`         | POST   | Stop impersonation, clear session                                    |
| `/api/impersonate/status`       | GET    | Check current impersonation state                                    |
| `/api/impersonate/users/search` | POST   | Search users to impersonate (body: `{ q }`); needs `can_impersonate` |

**Switching users:** `POST /api/impersonate` is also accepted while a session is already active, which replaces the target without a stop in between (the banner's **Switch User** button). The controller resolves the impersonator's own token with `resolveRealAccessToken` and uses it both for the `can_impersonate` check and as the CTE `subject_token`. `req.bearerToken` is the current target's token at that point, so it must not be the subject. If the real token cannot be resolved the request fails with 403, and the new session never chains one target's token into another. The impersonation dialog's single search field (start and switch alike) uses `POST /api/impersonate/users/search` with `{ q }`, which searches through auth-service (see User Search via NATS above) with the same real token (`resolveImpersonatorToken`, shared with the controller above) as the `subject_token`, never the target's, so choosing who to impersonate is not limited to what the current target can see and works the same before and during an impersonation. It requires the `can_impersonate` claim, is limited per admin (`impersonationSearchRateLimiter`, keyed on the real admin's `sub`, 60 per minute per pod, answering 429 `RATE_LIMITED`), refuses a missing, non-string or over-long `q` with a validation error, and drops the people belonging to the signed-in admin and to the current `impersonationUser`, matched by username or email, as well as anyone without a username; the dialog is its only caller, and every other search stays in the target's context. A switch naming the user already being impersonated is refused with 409 `ALREADY_IMPERSONATING_TARGET`, decided after the exchange by comparing `sub` claims.

### 4. Auth Middleware Override

**`apps/lfx-one/src/server/middleware/auth.middleware.ts`**

In `extractBearerToken()`, the impersonation token is checked **before** the normal OIDC token extraction:

```typescript
if (impersonationToken && !expired) {
  req.bearerToken = impersonationToken; // All upstream calls use target's identity
  return { success: true, needsLogout: false };
}
// ... normal OIDC token extraction follows
```

This is the single choke point — every controller and service uses `req.bearerToken` for upstream API calls, so all microservices automatically see the target user's identity.

### 5. Identity Helpers

**`apps/lfx-one/src/server/utils/auth-helper.ts`**

Many controllers and services read the user's email/username from `req.oidc.user` for server-side filtering (e.g., "get my meetings"). During impersonation, `req.oidc.user` is still the real user. Four helpers resolve the correct identity:

| Helper                        | Returns                                                                                                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getEffectiveEmail(req)`      | Impersonated email, else the OIDC email (lowercased) only when `email_verified` is `true`                                                                       | Email-keyed lookups                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `getEffectiveUsername(req)`   | Impersonated username, else the OIDC LF username claim (Authelia local dev: `preferred_username`); null when absent — never `nickname`/`username`               | **Preferred** for identity references (LFID username, e.g. `jdoe`)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `getEffectiveLfUsername(req)` | Impersonated username while impersonating, else the OIDC LF username claim (`https://sso.linuxfoundation.org/claims/username`); `''` when that value is missing | Comparisons against an EasyCLA CCLA's CLA Manager list, which EasyCLA matches on this value exactly. No `nickname` / `username` / `preferred_username` fallback, so a session without the claim matches no list                                                                                                                                                                                                                                                                                               |
| `getEffectiveSub(req)`        | Impersonated sub or OIDC sub                                                                                                                                    | **`@deprecated`** for identity references generally — Auth0 sub (prefixed, e.g. <code>auth0&#124;jdoe</code>); a handful of illustrative (not exhaustive) callers remain, including incidental holdovers (badges' and CLA's auth-service lookups, mktg-agents' internal session-token binding) and a deliberate use for indefinitely-retained server log metadata (weekly-brief share/rating events) — see [`authentication.md`](./authentication.md#-identity-claims-username-vs-sub) for the full breakdown |

For the full `username` vs `sub` distinction and the `sub` → `username` migration, see [`authentication.md`](./authentication.md#-identity-claims-username-vs-sub).

These check `req.appSession['impersonationUser']` first, falling back to `req.oidc.user`. `isImpersonating(req)` (active-session predicate) rounds out the set. All controllers/services that filter by user identity use these helpers (meetings, events, committees, votes, surveys, mailing lists, documents, analytics, badges, persona detection).

**Real (non-effective) identity — the deliberate exception (LFXV2-3093):** three helpers do the opposite of the `getEffective*` family — they resolve the real impersonator's own identity, ignoring impersonation state entirely:

| Helper                        | Returns                                                                                                                                 | Notes                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getRealEmail(req)`           | The real user's OIDC email (lowercased), never the impersonation target's; `null` unless `email_verified` is `true`                     | Use only where the actual actor — not the target — must be attributed, or must act as themselves (an externally-visible, hard-to-retract action, or joining a meeting)                                                                                                                                                    |
| `getRealUsername(req)`        | The real user's OIDC LF username claim (Authelia local dev: `preferred_username`), never the impersonation target's; `null` when absent | Username counterpart of `getRealEmail`; `getEffectiveUsername`'s non-impersonating branch delegates to it                                                                                                                                                                                                                 |
| `resolveRealAccessToken(req)` | `Promise<string \| null>` — the real user's own bearer token, even while impersonating                                                  | Reads `req.oidc.accessToken` directly (never touched by the impersonation-token swap), refreshing it if expired since `extractBearerToken`'s own refresh step is skipped whenever impersonation is active; returns `null` (fail closed) if it can't be resolved — callers must never fall back to the impersonation token |

Current callers: `WeeklyBriefService.shareBrief()`'s mailing-list send and `WeeklyBriefController.generateBrief()`; `ImpersonationController.startImpersonation`, which seeds the token exchange when switching users (see § 3); and the meeting join path — `PublicMeetingController.postMeetingJoinUrl` — where the viewer joins as themselves and the client-supplied email (the target's, since SSR overrides the user) is ignored while impersonating.

**Profile & account settings — read-only during impersonation (LFXV2-2572):** The profile controller's **read** endpoints resolve identity through the effective helpers, so Profile pages and Account Settings show the _target_ user's data:

- `GET /api/profile`, `GET /api/profile/emails`, `GET /api/profile/linux-email` use `getEffectiveSub` / `getEffectiveEmail` / `getEffectiveUsername`.
- `GET /api/profile/identities`, `/work-experiences`, `/project-affiliations` resolve the target's `lfid` (via `resolveEffectiveLfid`). CDP **reads are preserved** — work history and CDP-listed / non-verified identities still display.
- **Individual enrollment & Linux.com add-on** (`EnrollmentService.getIndividualEnrollments` / `hasLinuxComAddon`) call the member-service `/me/memberships` through the API gateway. `req.apiGatewayToken` is the impersonator's (no CTE for the API-gateway audience), so during impersonation these reads pass `bearerToken: req.bearerToken` (the target's CTE token) to `gatewayFetch`, and `/me` resolves to the target. If that fetch fails, `getIndividualEnrollments` degrades to the standard (unenrolled) product card. The auto-renew write stays blocked; the enroll/renew CTAs and toggle render disabled.
- `GET /api/profile/developer` is **suppressed** (403) while impersonating — `req.bearerToken` is the target's live token and must never be surfaced to the impersonator.
- The Linux.com **forward target** still can't be read during impersonation (needs the impersonator's Flow-C management token); the claimed alias itself is shown from the target's `user_emails.read`.

**Events — visa letter download:** `GET /api/events/visa-letter` is open during impersonation. `VisaLetterService` passes the target's `req.bearerToken` to both the API gateway `/me` profile lookup and the `/users/{sfid}/visaletterrequests` fetch, so the PDF is the target's letter, never the impersonator's. Each impersonated download logs an INFO `generate_visa_letter` line with `impersonator_sub` / `target_sub` / `event_id`.

**Events — travel fund:** `POST /api/events/travel-fund-applications` is behind `blockDuringImpersonation` (**403 `IMPERSONATION_READ_ONLY`**): upstream would file the application against the operator's Salesforce record with the target's GitHub account. `GET /api/events/travel-fund-online-presence` stays open and shows the target's state: it reads the target's linked identities and profile `LinkedInID` with the target's `req.bearerToken` (since `req.apiGatewayToken` is the operator's). The primary-GitHub username fallback, which reads the session's own claims, is skipped while impersonating. The app disables **Connect GitHub** and **Submit Application** with a tooltip; the social-connect callback is already refused by `blockCallbackDuringImpersonation`.

Profile **writes** cannot act on the target (there is no CTE equivalent for the Auth0 Management API — they use the impersonator's Flow C management token), so they are blocked:

- Every mutating / Flow-C-initiating profile route is guarded by `blockDuringImpersonation` (`middleware/impersonation-readonly.middleware.ts`), returning **403 `IMPERSONATION_READ_ONLY`**.
- The same guard covers writes that upstream would apply to the target: `POST /api/mentorship/mentee/profile` creates or replaces a profile, so it is refused with the same 403 (see [Mentorship Mentee Registration](./mentorship-mentee-registration.md)).
- It also covers `PATCH /api/mentorship/mentee/profile`, which upstream would apply to the target's mentee profile, so an impersonated edit is refused with the same 403.
- It also covers `POST /api/mentorship/mentor/profile`, which would create the target's mentor profile, so it is refused with the same 403 (see [Mentorship Mentor BFF](./mentorship-mentor.md)).
- It also covers `PATCH /api/mentorship/mentor/profile`, which upstream would apply to the target's mentor profile, so an impersonated edit is refused with the same 403 (see [Profile and Mentoring History](./mentorship-mentor.md#profile-and-mentoring-history)).
- It also covers `POST /api/mentorship/mentor/requests`, which would ask to mentor a program as the target, so it is refused with the same 403 (see [Program requests](./mentorship-mentor.md#program-requests)).
- It also covers `POST /api/mentorship/mentor/requests/:requestId/withdraw`, which would withdraw one of the target's mentor requests, so it is refused with the same 403.
- It also covers `PUT /api/mentorship/mentor/applications/:applicationId/note`, which would save a reviewer note as the target, so it is refused with the same 403 (see [Reviewer notes](./mentorship-mentor.md#reviewer-notes)).
- It also covers `POST /api/mentorship/tasks` and `PATCH /api/mentorship/tasks/:taskId`, which would create or edit tasks as the target, so they are refused with the same 403 (see [Mentorship Task Writes](./mentorship-tasks.md)).
- It also covers `POST` and `DELETE /api/mentorship/mentee/tasks/:taskId/file`, which would change the target's submission file. `GET /api/mentorship/tasks/:taskId/file` is a read and stays open (see [Submission files](./mentorship-tasks.md#submission-files)).
- It also covers `PATCH /api/mentorship/mentor/tasks/:taskId/review`, which would approve or send back a mentee's task as the target, so it is refused with the same 403 (see [Task reviews](./mentorship-mentor.md#task-reviews)).
- The mentor reads stay open while impersonating: `GET /api/mentorship/mentor/profile`, `GET /api/mentorship/mentor/open-programs` and `GET /api/mentorship/mentor/requests` show the target's profile, picker and requests, and the app shows the server's 403 message when a write is refused.
- Flow C has a root-level twin (`/passwordless/callback` in `server.ts`) that Auth0 actually redirects to; social-link's callback lives only at `/social/callback` in `server.ts`, with no twin in the `/api` router. Both are redirect-only handlers outside the `/api` error-handler mount, so a `next(err)` there would render as raw JSON in a top-level navigation; they enforce the same guarantee in-handler via `ProfileController.blockCallbackDuringImpersonation`, redirecting to `<returnTo>?error=impersonation_read_only` before any code exchange or token mint (#1936). For social-link, `<returnTo>` is the allowlisted page that started the connect rather than a fixed path, so the redirect lands wherever the Add-identity dialog was opened from.
- `getIdentities` keeps its CDP read but skips the reconciliation **write** (the `cdpPostsQueued` create + auto-verify) via a `skipCdpMutations` flag (derived from `isImpersonating(req)` inside `reconcileIdentities`), so viewing a target's identities never mutates their CDP records.
- The frontend renders the corresponding edit affordances **visible but disabled** (gated on `userService.impersonating()`) and shows a read-only banner on the profile shell and Account Settings — except **Edit profile** and **Public profile settings**, which stay enabled and open their drawers in read-only impersonation mode (form disabled client-side, mutations still blocked with 403 `IMPERSONATION_READ_ONLY`).

### Voting ballots in Admin Mode (#4331)

These restrictions apply only while actively impersonating another user, not to EDs or admins acting as themselves. Vote-management permissions and aggregate results visibility are unchanged.

- `POST /api/votes/responses` and `PUT /api/votes/:uid/my-response` use `blockDuringImpersonation` and return **403 `IMPERSONATION_READ_ONLY`** before submission side effects. The PUT resolves the caller's own submitted ballot server-side; personalized-link updates go through `PUT /public/api/votes/link-responses`.
- `GET /api/votes/:uid/my-ballot` permits read-only inspection only when the vote is explicitly named (`pseudo_anonymity === false`), subject to the existing invitation/access checks. Pseudo-anonymous or unknown privacy returns **403 `IMPERSONATION_BALLOT_PRIVATE`** before fetching ballot content; a failed metadata lookup never grants access.
- During impersonation, `my-response` returns only invitation identifiers, participation status and removal state, never indexed answers, abstention, comments or submission times. Named content is available through the privacy-checked `my-ballot` endpoint.
- My Votes Review, the vote page and the Pending Actions inline ballot explain the privacy/read-only restriction instead of showing an editable empty ballot. Normal self-voting, including seeing one's own pseudo-anonymous ballot, is unaffected.

### Newsletter writes in Admin Mode

Creating, updating, deleting, sending, scheduling and test-sending a newsletter, cancelling a schedule, and deleting an opt-out all use `blockDuringImpersonation`, and return **403 `IMPERSONATION_READ_ONLY`** (#4358).

### Allowed while impersonating (LF staff)

Impersonation is limited to LF staff (in production, members of the Auth0 group named under eligibility in this document), and these formation admin writes are allowed so they can do that work while viewing as someone else. Mailing list and service create, edit and delete, and saving a brief edit, were never blocked and are listed here with them. Each route uses `auditImpersonatedWrite` in place of `blockDuringImpersonation`.

| Area                     | Routes                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formation lead and lists | `PUT /api/formations/:projectUid/sources`                                                                                                                                                                                                                                                                                        |
| Formation record         | `PUT /api/projects/:uid/formation-record`                                                                                                                                                                                                                                                                                        |
| Permissions and staff    | `POST /api/projects/:uid/permissions`, `PUT` and `DELETE /api/projects/:uid/permissions/:username`, `PUT /api/projects/:uid/staff`                                                                                                                                                                                               |
| Project documents        | `POST /api/projects/:uid/documents`, `POST .../documents/upload`, `PATCH` and `DELETE .../documents/:documentId`                                                                                                                                                                                                                 |
| Checklist items          | `POST /api/formations/:projectUid/items/:itemKey/assignment`, `POST .../status`, `PATCH /api/formations/:projectUid/items/:itemKey`                                                                                                                                                                                              |
| Mailing lists            | `POST /api/mailing-lists`, `PUT` and `DELETE /api/mailing-lists/:id`, `POST /api/mailing-lists/services`, `PUT` and `DELETE .../services/:id`, `POST /api/mailing-lists/:id/members`, `PUT` and `DELETE .../members/:memberId`, `PUT` and `DELETE .../artifacts/:artifactId`, `POST .../sync-apply`, `POST .../sync-apply/start` |
| Weekly brief             | `POST /api/committees/:committeeId/weekly-briefs/generate`, `POST .../share`, `PUT .../current`                                                                                                                                                                                                                                  |

**Who the write is attributed to.** Upstream services receive the target's token, so they record the person being viewed. The BFF log is the record of the staff member: each of these routes logs `impersonation_write` (see [Audit Trail](#audit-trail)). The weekly brief's generate and email additionally run upstream as the staff member; see [Weekly brief](#weekly-brief).

Mailing list member writes always need list writer access while impersonating: the self-service path (join, leave or change your own subscription) is closed, because the row would be the viewed person's own.

**Still refused, and why.** `blockDuringImpersonation` covers three cases:

1. Profile and account settings writes use the impersonator's own Auth0 management token, so they would change the staff member's account.
2. Writes that resolve identity through `getEffectiveUsername`/`getEffectiveSub` (brief rating, CLA signing, votes, payments and rewards) land in the target's account with no trace of the staff member.
3. External posts that carry no caller identity (Share to Slack) cannot be traced.

Also refused: `/api/project-applications` writes, newsletter and `newsletter-publications` writes, and every request other than `GET` or `HEAD` under `/api/projects/:projectUid/easycla`. Newsletter `generate`, `recipient-count`, `recipients` and `render-preview` are `POST` requests that save nothing, and stay open.

### Weekly brief

`POST /api/committees/:committeeId/weekly-briefs/generate` and `share` are **allowed** while impersonating (owner decision, 31 December 2026: impersonation is LF staff only), so the group page and the Dashboard's Formation status card keep **Generate**, **Regenerate** and **Email** enabled. Both run as the real staff member (LFXV2-3093): the writer check and the upstream writes use `resolveRealAccessToken`, the email's reply-to is `getRealEmail`, and a staff member without the access is refused even if the impersonated user has it. Which buttons are shown or enabled still follows the impersonated user's access, so the action needs both. Brief reads stay on the impersonated user.

Both routes use `auditImpersonatedWrite` (see [Allowed while impersonating](#allowed-while-impersonating-lf-staff)). The controller also writes an INFO line for each impersonated generate and email (`Weekly brief generation requested during impersonation`, `Weekly brief email accepted during impersonation`) with `committee_id` and no identities (a `sub` embeds a username); the `impersonation_write` line on the same request records who acted. The `share_weekly_brief_queued` service line names the committee and newsletter, not the caller.

`share-slack` and the rating routes use `blockDuringImpersonation`. Saving an edit (`PUT .../weekly-briefs/current`) is allowed, runs with the impersonated user's token, and uses `auditImpersonatedWrite`.

### Project Lens EasyCLA writes

Every request other than `GET` or `HEAD` under `/api/projects/:projectUid/easycla` is refused with **403 `IMPERSONATION_READ_ONLY`** before the project lookup, so write routes added to that router inherit the block (#6709).

### 6. SSR Handler

**`apps/lfx-one/src/server/server.ts`**

During SSR, the handler runs in this order:

1. Builds `auth.user` from the OIDC session (initially the real user)
2. Runs persona detection (`resolvePersonaForSsr`)
3. Populates `auth.canImpersonate` by decoding the `can_impersonate` claim from the access token
4. When an active impersonation session exists, overrides `auth.user` with the target user's claims (sub, email, username, SSO username claim, preferred_username, name, nickname, picture) and sets `auth.impersonating = true` + `auth.impersonator`
   - The claim payload is built by `buildImpersonationIdentityOverride()` (`apps/lfx-one/src/server/utils/auth-helper.ts`); the SSR handler here only applies it via `Object.assign(auth.user, ...)`
   - Every claim `FeatureFlagService`'s `targetingKey` chain reads must be overwritten in `buildImpersonationIdentityOverride()`, or a stale value from the impersonator's own session wins the fallback (LFXV2 #2316)
   - `given_name`/`family_name` (and the `first_name`/`last_name` alternates declared on `User`) are blanked rather than overwritten, since the impersonation session only stores the target's combined display name, not a first/last split — leaving them stale would otherwise leak the impersonator's real name into any consumer that reads either pair

Note that persona detection (step 2) resolves the **target** user's persona even though it runs **before** the `auth.user` override (step 4). It does so not because of ordering but because `resolvePersonaForSsr` reads identity through the `getEffective*` helpers, which consult `req.appSession['impersonationUser']` directly — independent of `auth.user`.

### 7. Frontend

**Components:**

- **Impersonation banner** (`shared/components/impersonation-banner/`, mounted in `main-layout` and `meeting-join`) — fixed yellow bar at the top showing who is being impersonated, with a "Switch User" button (reopens the impersonation dialog to swap targets in one request) and a "Stop Impersonating" button. The bar is a fixed 36px single line because the layouts offset content by exactly that height (`top-[36px]` / `pt-[36px]`, and `IMPERSONATION_BANNER_HEIGHT_PX` for computed offsets); on narrow screens lower-priority text hides, the email truncates and the button labels shorten instead of wrapping
- **Loading state** — starting, switching and stopping each end in a page reload. `ImpersonationService.transition` is set when the request begins and cleared only if it fails, so the banner replaces "Viewing as …" with a spinner and "Switching user..." / "Stopping impersonation..." (buttons disabled) until the reloaded page renders the new identity. The impersonation dialog likewise stays open through the reload, its action showing a spinner and the same message, and its close predicate refuses Escape, the backdrop and the × while the request runs, which covers starting from the navbar, where there is no banner. Clearing the state on success would drop the loading UI for the whole reload.
- **Impersonation trigger** (`navbar.component.html`) — user-secret icon in the navbar footer (visible only when `canImpersonate` is true), opens a dialog to enter a target email/username
- **Impersonation dialog** (`impersonation-dialog.component`) — a DS modal (`lfx-ui-modal`, 460px) opened through `UiModalService` by `ImpersonationDialogComponent.open()` from the navbar and from the banner (`switching`), with one `lfx-ui-combobox` for a name, email or username and one full-width action ("Start Impersonation" or "Switch User", led by the navbar trigger's `fa-user-secret` icon); the × in the header replaces Cancel. Matching recents (the browser's recent impersonations) lead the list, followed by people the search finds, in the order auth-service ranked them (an exact username or email first), from `ImpersonationService.searchUsers` through the route above; a result with no LFID `username` is left out because it cannot be exchanged. The search starts at three characters, since auth-service ignores shorter terms, and waits 250ms after the last keystroke (a cancellable timer, so rapid edits send one request); the list shows no rows while a search is pending, so a person from the previous query cannot be picked under new text. Below three characters only the recents are filtered. The typed text is sent as typed. Rows show a 32px avatar, the name with the typed part in weight 500, and the email. A pick shows the person's name in the field (falling back to their username, then email) with their username and email listed beneath it, and submits its `targetUser`, which also keys the rows (a recent reached by an exact email can have no username); editing the text away from the name drops the pick. While the list has nobody to pick, the field offers the typed text as a value of its own (`Use “…”`), so an admin can still reach someone the search does not list (for example an account with no LFID) by an exact email or username, and an unknown user fails with the locate copy. Enter does nothing while a search is pending, but leaving the field then keeps the typed text until the search returns: a listed person's exact email or username becomes a pick, an email that matches nobody listed stays as typed, and any other text is dropped if people are listed, since it is most likely a name. Kept text other than an email cannot be started before the search returns, so a name is never sent as an exact username. The action stays disabled until there is a pick or a typed value that can be started. Typed text matching the real admin's own username or email is refused in the dialog; while switching only the admin's email can be matched (the impersonator carries no username), and the current target is sent on for the server's 409. With the list open, Enter picks the highlighted row (the first match is highlighted once the search returns); with it closed, Enter starts. `POST /api/impersonate` is unchanged — it still receives one string

**Services:**

- `ImpersonationService` — frontend HTTP client for start/stop/status endpoints
- `UserService` — signals: `canImpersonate`, `impersonating`, `impersonator`

**Hydration:** `AppComponent` reads impersonation state from `AuthContext` via `TransferState` and populates `UserService` signals.

## Session Storage

All impersonation state is stored on `req.appSession`, which express-openid-connect backs with one of two storage modes:

```text
Default (SESSION_STORE_ENABLED unset/false):
┌─────────────────────────────────────────────────────┐
│  req.appSession (encrypted, chunked cookie)          │
│                                                     │
│  Primary OIDC Session (managed by library):         │
│    access_token, refresh_token, id_token            │
│                                                     │
│  Impersonation (manually stored):                   │
│    impersonationToken      — target user's JWT      │
│    impersonationExpiresAt  — expiry timestamp       │
│    impersonationUser       — { sub, email, ...}     │
│    impersonator            — { sub, email, name }   │
└─────────────────────────────────────────────────────┘

SESSION_STORE_ENABLED=true:
┌─────────────────────────────────────────────────────┐
│  req.appSession (Valkey-backed, keyed by opaque id)  │
│  Cookie carries only the session id — the same       │
│  fields above (access_token .. impersonator) live in  │
│  Valkey instead of the cookie.                        │
└─────────────────────────────────────────────────────┘
```

This works across replicas without sticky sessions regardless of session backend: by default the cookie holds the full encrypted session (cookie-based, no server-side store); with `SESSION_STORE_ENABLED=true` the cookie holds only an opaque session id and the data (including these impersonation fields) lives server-side in Valkey, keyed by that id (see [Runtime Configuration](../../runtime-configuration.md)).

## Environment Variables

No impersonation-specific environment variables are required. Both the token exchange and profile enrichment use NATS to communicate with the auth service. The only requirement is `NATS_URL`.

## Token Expiry

When the impersonation token expires, the auth middleware clears the session and falls through to the real user's token. The user is silently returned to their own identity. To re-impersonate, they must initiate a new session.

## Audit Trail

An allowed write (see [Allowed while impersonating](#allowed-while-impersonating-lf-staff)) is logged at INFO:

```text
impersonation_write: Write allowed during impersonation
  route: /api/projects/:uid/staff
  project_uid: <project uid>
  method: PUT
  action: staff
  outcome: allowed
  impersonator_sub: auth0|jsmith
  target_sub: auth0|jdoe
```

`route` is the matched route pattern, never the request path, and `project_uid` is present on project routes only. The line is written before the handler runs, so it records the attempt, not the result.

A write refused by `blockDuringImpersonation` is logged at WARN as `impersonation_readonly` with `route` (the matched route pattern, such as `/api/projects/:uid/permissions/:username`, or only the router's mount path for a `router.use` guard), `project_uid` on project routes, `method`, `action`, `outcome` and both `sub` values. These fields never hold the request path.

Some routes name a person in the path, by username or email: project permissions, company CLA managers, company access users, company people by username, user search by username, `PUT /api/profile/emails/:emailId/primary`, the public profile API, the public profile page (`/u/:username`) and the old `/profile/:username` link. `redactPersonPath` (`utils/redact-person-path.util.ts`) replaces that segment with `[person]` in every logged `url` and `originalUrl` (the request logger's `req.url` on every request log line, the SSR render error and the auth logout line) and in the auth middleware's `path`. A new route that names a person needs a pattern there (see [Logging and Monitoring](logging-monitoring.md)). Other log fields, such as the `path` on error lines, are not passed through it, and neither is a person path percent-encoded inside a query value (such as `returnTo`).

Every request made under impersonation is logged at DEBUG level with opaque identifiers:

```text
impersonation_request: Request under impersonation
  impersonator_sub: auth0|jsmith
  target_sub: auth0|jdoe
  path: /api/user/meetings
```

Impersonation start/stop events are logged at INFO level:

```text
impersonation_granted: Impersonation session started
  impersonator_sub: auth0|jsmith
  target_sub: auth0|jdoe
  previous_target_sub: null

impersonation_stopped: Impersonation session ended
```

A switch logs no `impersonation_stopped` for the replaced session. Its `impersonation_granted` carries `previous_target_sub` (the replaced target's `sub`, `null` for a fresh start), which is how the end of the earlier session is recorded:

```text
impersonation_granted: Impersonation session started
  impersonator_sub: auth0|jsmith
  target_sub: auth0|jother
  previous_target_sub: auth0|jdoe
```

## Limitations

1. **Profile viewing is impersonated but read-only (LFXV2-2572)** — Profile pages and Account Settings show the _target_ user's data during impersonation (including CDP work history/identities and the target's individual-enrollment + Linux.com add-on status, fetched with the target's bearer token). All profile writes are blocked (`403 IMPERSONATION_READ_ONLY`), the developer API token is suppressed, and CDP writes (including the `getIdentities` reconciliation create) are suppressed. Edit affordances render visible-but-disabled; editing would act on the real user's account, so it is disabled rather than allowed — except **Edit profile** and **Public profile settings**, which stay enabled and open their drawers in read-only impersonation mode (form disabled client-side, mutations still blocked with 403 `IMPERSONATION_READ_ONLY`). The Linux.com forward target is the one datum that can't be shown (needs the impersonator's Flow-C token). The Flow C and social-link root callbacks enforce the same block, but as a redirect (`?error=impersonation_read_only`) rather than a 403, since they sit outside the `/api` error-handler mount (#1936). Which component reports that error depends on where the flow started, because social-link's `returnTo` is caller-supplied (allowlisted in `ProfileController.allowedProfileReturnPaths`): `ProfileLayoutComponent` toasts it under `/profile`, and `ProfileCardComponent` toasts it on the mentorship registration form, which mounts under the main layout where that shell never renders. A page added to the allowlist has to read these codes itself.

2. **Write operations use the target's identity** — creating meetings, committees, or votes while impersonating will attribute them to the target user (via the bearer token). The `created_by_name` field on committees is an exception (uses the real user's name). Weekly-brief generate and email are exceptions: they are authorized and performed as the real user (`resolveRealAccessToken`/`getRealEmail`, LFXV2-3093); see [Weekly brief](#weekly-brief). Joining a meeting is another exception: the join-url and `.ics` join link resolve the real impersonator's identity (`getRealEmail`/`getRealUsername`), so the impersonator is never joined as the target.

3. **Local dev (Authelia) not supported** — CTE is an Auth0-specific feature. Impersonation won't work with the Authelia dev auth provider.

4. **Target user must exist in LFID connection** — the Auth0 CTE action looks up users in the `Username-Password-Authentication` connection only. Social-only or enterprise SSO users cannot be impersonated.

5. **Persona cookie stale during impersonation** — if the real user has a cached persona cookie, the first page load after starting impersonation may briefly show the wrong persona until the cookie is refreshed via NATS.

6. **No impersonation of impersonators** — if user A impersonates user B, user B's `can_impersonate` claim is not evaluated. Nested impersonation is not supported.

## Future Work

- **Impersonation audit dashboard** — a dedicated UI for reviewing impersonation logs
- **Session duration controls** — configurable max impersonation duration, auto-expiry notifications
- **Impersonation notifications** — optionally notify the target user when they are being impersonated
- **Allow-list management UI** — manage authorized impersonators without Terraform changes
- **Authelia dev support** — mock impersonation flow for local development
