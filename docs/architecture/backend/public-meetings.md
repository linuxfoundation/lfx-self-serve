# Public Meetings Architecture

## 📊 Overview

The public meetings feature allows unauthenticated users to access specific meeting pages, enabling broader participation while maintaining security through optional passcode protection and server-side API authentication.

## 🏗 Architecture Components

### Public Meeting Routes

The system exposes public endpoints that bypass user authentication:

- **Public API Endpoint**: `/public/api/meetings/:id` - Returns meeting and project data
- **Public Past-Meeting Endpoint**: `/public/api/meetings/past/:id` - Tiered `full_access` past-meeting detail
- **Self-Registration Endpoint**: `POST /public/api/meetings/register` - Registers the caller for a public, non-restricted meeting. Mounted on the same optional-auth router, but the handler requires a session of its own — see [Self-Registration Contract](#self-registration-contract-post-publicapimeetingsregister)
- **Frontend Route**: `/meetings/:id` - Displays the meeting page without authentication
- **Access Control**: Meeting visibility levels and optional passcode protection

### Controller Architecture

**Location**: `apps/lfx-one/src/server/controllers/public-meeting.controller.ts`

The public meeting controller handles:

1. **Request Validation**: Validates meeting IDs and parameters
2. **M2M Token Generation**: Creates server-side authentication tokens
3. **Data Fetching**: Retrieves meeting and project information
4. **Access Control**: Enforces visibility rules and passcode requirements
5. **Response Formatting**: Returns appropriate data based on meeting visibility

### Meeting Visibility Levels

The system supports different visibility configurations:

- **PUBLIC**: Fully accessible without authentication or passcode
- **PRIVATE**: Requires passcode for access, limited data exposure
- **RESTRICTED**: Not accessible through public endpoints (future)

## 🔐 Security Architecture

### M2M Authentication for Backend Calls

Public endpoints use machine-to-machine tokens for backend API authentication:

1. **Token Generation**: Server generates M2M token for each request
2. **Token Injection**: Bearer token added to internal API calls
3. **API Authentication**: Backend services receive authenticated requests
4. **User Transparency**: End users don't need authentication

**Implementation**: `apps/lfx-one/src/server/utils/m2m-token.util.ts`

### Passcode Protection

For private meetings:

- **Passcode Validation**: Compares provided passcode with stored Zoom configuration
- **Limited Data Exposure**: Returns only essential project information when passcode-protected
- **Error Handling**: Returns authentication errors for invalid passcodes

### Self-Registration Contract (`POST /public/api/meetings/register`)

The one registrant **write** served from the `/public/api` surface. Being mounted there is not what
decides its auth: the router is `auth: 'optional'`, but the handler rejects an anonymous caller before
any shape check, so the reader of the response is always an authenticated self-registrant.

**Authentication.** `registerForPublicMeeting` requires both `req.oidc.isAuthenticated()` and
`req.bearerToken` — a refresh failure can leave the session flag true with no user token captured, and
this route has to post _as the caller_. It answers `AuthenticationError` first so a prober is told to
sign in rather than walked through the route's field rules. The M2M token this controller mints covers
only the meeting lookup that decides whether the meeting is public and unrestricted; it is swapped back
before the write, which travels under the registrant's own bearer token.

**Inbound allowlist.** `toSelfRegistration` rebuilds the payload key by key from `unknown` rather than
spreading `req.body` — the route mounts the handler bare, with no express-validator. Non-string values
are dropped, free text is trimmed and truncated to `PUBLIC_REGISTRATION_FIELD_MAX_LENGTH`, and the three
identifiers (`meeting_id`, `email`, `occurrence_id`) are trimmed but _rejected_ rather than truncated
when over-length, so an unusable value can never become a different valid-looking one. `host` is forced
to `false` and `committee_uid` is dropped: neither is the caller's to assert.

**Upstream write allowlist.** `MeetingService.addMeetingRegistrantSelf` posts to
`/itx/meetings/:id/registrants/self` with only `first_name`, `last_name`, and the optional `org`,
`job_title` and `occurrence`. It deliberately sends neither `email` nor `username` — the meeting service
reads the registrant's identity off their JWT, which is the whole point of the `self` endpoint. An empty
or missing upstream body falls back to the submitted payload rather than reporting a registrant with
every field blank.

**Response allowlist.** The reply is narrowed to `PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS`
(`packages/shared/src/constants/meeting-registrant.constants.ts`): `uid`, `meeting_id`, `email`,
`first_name`, `last_name`, `host`, `job_title`, `org_name`, `occurrence_id`, `avatar_url`, `created_at`,
`updated_at`. Everything else the upstream row carries — committee attribution, attendance, and the
`created_by` / `updated_by` audit objects, which are nested users rather than identifier strings — is
withheld. The narrowing is about what a person may learn from registering themselves, not about who
reached the endpoint.

The client types the same response off that constant via `PublicMeetingRegistrationResponse`
(`packages/shared/src/interfaces/meeting.interface.ts`), so a server-side narrowing cannot drift from a
client that still believes it holds a full `MeetingRegistrant`. Every key is optional because the
response omits what upstream did not return rather than stating it as `undefined`. Adding a key to the
allowlist is therefore a deliberate two-sided contract change, and it is asserted in
`public-meeting.controller.spec.ts`.

### Anonymous Past-Meeting Response Allowlist (`GET /public/api/meetings/past/:id`)

`getPublicPastMeetingById` returns three response tiers after the existing access checks:

- **Authenticated full access**: the enriched past-meeting detail is returned unchanged. Organizer identity (`organizers`, `created_by`, `owner`) is authenticated-visible (LFXV2-2802).
- **Anonymous full access**: only fields named in `PUBLIC_ANONYMOUS_PAST_MEETING_KEYS` (`packages/shared/src/constants/public-past-meeting.constants.ts`) are returned. A session without a captured user bearer token, such as an optional-auth refresh failure, also uses this tier.
- **Non-full access**: the existing basic UI projection is retained. Anonymous callers still have organizer identity stripped before this projection; authenticated callers can retain `created_by` and `owner`.

Authenticated full-access responses also carry `participant_count`, `attended_count` and `individual_registrants_count`, organizers included, counted on the server from the deduped participants, so neither the join page nor the ended-meeting drawer loads the participant list for its attendance stats (#6978). Organizers and the people on the participant list (the `/api/past-meetings/:uid/participants` gate) also get the host participants as `roster_hosts` for the organizer chip. A failed or partial participant read leaves all of these out rather than understating them. The read asks for 1,000 records per page (#6979).

The meetings-list drawer, whose past row already carries both counts, sends `include=hosts` (`PUBLIC_PAST_MEETING_INCLUDE_HOSTS`) instead, and the response then carries `roster_hosts` and no count fields (#6979). The hosts come from `MeetingService.getPastMeetingHosts`: `v1_past_meeting_participant` filtered on `host:true`, 1,000 per page, strict, under the M2M token like the count walk. They go to organizers and to the viewers `MeetingService.isCallerPastMeetingParticipant` finds on the participant rows with one email-or-username lookup, the same gate as a page read of `/api/past-meetings/:uid/participants`, so no roster scan runs. A failed read leaves `roster_hosts` out. Like the live `include`, the value is comma-separated and unknown values are ignored.

`GET /api/past-meetings/:uid/participants` accepts an optional `page_size` (an integer from 1 to `PAST_MEETING_PARTICIPANTS_PAGE_SIZE_MAX`; anything else is a 400). With it the endpoint reads one query-service page instead of every page, for an avatar row, and checks a non-organizer caller against the index (`isUserPastMeetingParticipant`) because that page may not hold their own row.

The anonymous full-access contract is an allowlist rather than a strip list: a new upstream field reaches anonymous callers only after it is named in the list. The server projection is typed by `PublicAnonymousPastMeeting`; absent upstream fields are omitted. Meeting display fields and the public meeting `password` remain available, while organizer identities, Zoom configuration, session data and platform meeting IDs are excluded. Past-meeting responses never expose the host key in any tier.

## 📁 Frontend Implementation

### Public Meeting Component

**Location**: `apps/lfx-one/src/app/modules/meetings/meeting.component.ts`

The Angular component handles:

1. **Meeting Display**: Shows meeting details and join options
2. **Authentication Status**: Works for both authenticated and unauthenticated users
3. **Passcode Handling**: Manages passcode input for private meetings
4. **Registration Flow**: Handles meeting registration when required
5. **Error States**: Displays appropriate messages for access restrictions

### Route Configuration

The meeting routes are configured to allow public access:

```typescript
// apps/lfx-one/src/app/app.routes.ts
{
  path: 'meetings/:id',
  loadComponent: () => import('./modules/meetings/meeting.component').then(m => m.MeetingComponent),
}
```

## 🔄 Request Flow

```text
┌──────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Browser    │────▶│  Public Meeting  │────▶│   M2M Token     │
│              │     │   Controller     │     │   Generator     │
└──────────────┘     └──────────────────┘     └─────────────────┘
                              │                         │
                              │                         │
                              ▼                         ▼
                     ┌──────────────────┐     ┌─────────────────┐
                     │ Meeting Service  │◀────│  Auth Provider  │
                     │   (with M2M)     │     │ (Auth0/Authelia)│
                     └──────────────────┘     └─────────────────┘
                              │
                              ▼
                     ┌──────────────────┐
                     │   Backend API    │
                     │   (LFX Service)  │
                     └──────────────────┘
```

## 🔧 Configuration

### Environment Variables

The public meetings feature requires:

- **M2M Authentication**: M2M_AUTH_CLIENT_ID, M2M_AUTH_CLIENT_SECRET
- **API Configuration**: LFX_V2_SERVICE endpoint
- **Auth Provider**: M2M_AUTH_ISSUER_BASE_URL, M2M_AUTH_AUDIENCE

### Middleware Integration

The auth middleware allows public meeting routes to bypass user authentication:

**Location**: `apps/lfx-one/src/server/middleware/auth.middleware.ts`

- Uses `DEFAULT_ROUTE_CONFIG` with an explicit allowlist for public prefixes: `/public/api/meetings` (API) and SPA route `/meetings/:id`
- Bypasses only user–session auth for those allowlisted routes; server-to-server (M2M) calls still require auth
- Applies standard authentication to all other routes (avoid loose regexes like `/meeting.*`)

## 📊 Data Flow

### Public Meeting Request

1. **User Access**: User navigates to `/meetings/:id`
2. **Route Analysis**: Auth middleware allows access with optional authentication
3. **Component Load**: Angular loads meeting component
4. **API Call**: Component requests meeting data from `/public/api/meetings/:id`
5. **M2M Auth**: Server generates M2M token for backend calls
6. **Data Fetch**: Controller retrieves meeting and project data
7. **Access Check**: Validates meeting visibility and passcode if required
8. **Response**: Returns appropriate data based on access level

### Response Structure

The API returns different data based on meeting visibility:

**Public Meetings**:

- Full meeting details
- Complete project information
- Registration options
- Join meeting capabilities

**Private Meetings (with passcode)**:

- Full meeting details after validation
- Limited project information (name, slug, logo)
- Registration restricted based on configuration

### Join-page fields (#6978)

The legacy join page and the redesigned meeting page opt into `GET /public/api/meetings/:id?include=join_page` through `MeetingPageDataService` and the optional third `getPublicMeeting` argument (`PUBLIC_MEETING_INCLUDE_JOIN_PAGE`; default `null`, no opt-in). The meetings-list details drawer, when its row lacks `can_view_guests` or the viewer picks another date of a recurring meeting, and the page, when its first read did not name the shown date (#7450), send the narrower `include=guest_facts` instead, which returns only `registrant_count`, `roster_hosts` and `can_view_guests` and skips the viewer-RSVP read and the series-timeline scan; `join_page` wins when both are sent. Like other `include` queries, this accepts a comma-separated string and ignores unknown values; arrays/objects do not opt in. Calendar dialogs and other default callers do not wait for hosts, RSVPs or timeline. Without opt-in, the pre-existing count for non-organizer invitees (including fallback invitees) is preserved; organizers do not trigger a count read.

`getMeetingById` removes the `registrant_count` ITX puts on the meeting before any enrichment, because it counts the whole series and can differ from the guest list (#7738). The field is therefore set only by the BFF's count query. It is unset for every other viewer (not invited, signed out, or an organizer without `include`) and when that query fails.

On full-access tiers (public and unrestricted, invited by email or username, organizer, and signed-in email/verified-alias fallback), opted-in responses carry the fields below. The stateless `resolveFullAccessExtras` in `meeting.helper.ts` receives the controller's service instance and explicit M2M/viewer tokens, and runs its reads alongside parent-project and organizer identity enrichment. The timeline uses the request's established M2M identity. Each enrichment fails independently: its field is left unset, a warning is logged, and the client falls back to its old request. Password-only and anonymous-private responses retain their allowlists, with none of these fields. The opted-in timeline remains in the SSR/TransferState meeting payload, not a separate normal-load `/occurrences` request.

| Field              | Who gets it                                                                                                                                      | Source                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registrant_count` | Organizers and invitees                                                                                                                          | Query-service count (M2M)                                                                                                                             |
| `roster_hosts`     | Organizers, or email/username invitees (including primary-email fallback) when `isMeetingAttendeeListShared`; never verified-alias-only invitees | `getMeetingHostCandidates`: `v1_meeting_registrant` filtered on `meeting_id` and `host:true` (M2M), projected to name, username, email and avatar     |
| `can_view_guests`  | Every opted-in full-access response: true for organizers and for the `roster_hosts` invitees, false otherwise                                    | Computed in `resolveFullAccessExtras` (no read), the same gate as `/my-meeting-registrants`; clients offer the guest list only when it is not `false` |
| `my_rsvps`         | `join_page` only: invitees with a session, when invite responses are on, including verified-alias-only invitees                                  | `getMeetingRsvpsForRegistrants` over the viewer's registrant rows from the invitation lookup, under the viewer's own token, as `/rsvp/me` reads them  |
| `series_timeline`  | `join_page` only: recurring meetings on any full-access tier                                                                                     | `buildSeriesTimeline`, the same body `GET /public/api/meetings/:id/occurrences` returns                                                               |

The host gate preserves `/my-meeting-registrants`' email/username invitation boundary: verified-alias-only admission still grants full meeting detail, own RSVP, count and timeline, but not host identities, and `can_view_guests: false` stops the clients offering a guest list `/my-meeting-registrants` would return empty. `buildSeriesTimeline` also lives in `meeting.helper.ts` and serves the existing `/occurrences` endpoint without changing its behavior.

**`occurrence_id` (#7449).** The endpoint takes an optional `occurrence_id` query parameter (Unix seconds or milliseconds), with or without `include`. With it, `registrant_count` covers that date's guests: those invited to every date, plus those invited to that date alone, the same rows the guest-list endpoints return for the date. `MeetingService.getMeetingRegistrantCount` computes it from three parallel count-only queries (all guests, minus guests scoped to any date, plus guests scoped to this date), so no guest rows are read. Three are needed because series-wide rows carry no `occurrence` in the index and the query service has no "field is missing" filter; `DATE_SCOPED_REGISTRANT_QUERY` selects the date-scoped rows with a date range on `occurrence` instead. If any count fails or is incomplete (`has_more`), the field is left unset like the other enrichments. An id that cannot be parsed counts only the guests invited to every date. Without the parameter, or when it is blank or repeated, the count covers the whole series with one query, as before. The other fields ignore it.

`GET /api/meetings/:id/rsvp/me` and the RSVP save's confirmation poll also use `getMeetingRsvpsForRegistrants`: one `v1_meeting_rsvp` query tagged with the meeting, with `filters_or` on the caller's registrant ids (batched by `QUERY_SERVICE_FILTERS_OR_BATCH_SIZE`), instead of reading every RSVP on the meeting.

## 🎯 Use Cases

### Supported Scenarios

1. **Open Community Meetings**: Public meetings accessible to everyone
2. **Protected Meetings**: Private meetings with passcode sharing
3. **Meeting Discovery**: Users can access meeting details without account
4. **Quick Join**: Direct meeting access without authentication overhead
5. **SEO Benefits**: Public meeting pages indexed by search engines

### Limitations

- **No User Tracking**: Cannot track individual attendees without authentication
- **Limited Personalization**: No user-specific features for public access
- **Registration Constraints**: Some registration types may require authentication

## 🔒 Security Considerations

1. **Data Exposure**: Only non-sensitive meeting data exposed publicly
2. **Rate Limiting**: Public endpoints protected against abuse
3. **Input Validation**: Strict validation of meeting IDs and parameters
4. **Passcode Security**: Passcodes validated server-side only
5. **M2M Token Scope**: Limited permissions for public endpoint tokens

## 📄 Related Documentation

- **[Public Meeting Join Page](../frontend/public-meeting-join.md)** — Frontend component architecture, join flows, attachment/member gating, and guest-join form behavior.
