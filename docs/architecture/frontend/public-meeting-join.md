# Public Meeting Join Page

## 📊 Overview

The public meeting join page (`/meetings/:id`) is a public SSR route that allows both anonymous and authenticated users to view meeting details and join a meeting. It is the primary entry point for invite-link recipients who may not have an LFX account.

**Location:** `apps/lfx-one/src/app/modules/meetings/meeting-join/`

Key files:

- `meeting-join.component.ts` — signals, join flow logic, attachment/registrant gating
- `meeting-join.component.html` — template: badge row, content, join section, signed-out branch
- `../services/meeting-page-data.service.ts` — page-scoped `MeetingPageDataService`: the public meeting load (`{id}-{ms}` past ids, upcoming-then-past fallback), SSR seed and TransferState, password (`?password=` or router state), not-found and error routing, `?occurrence=` and the page clock. A server fetch that fails without a not-found status renders the loading skeleton and hands off to the browser, which retries a transient failure once (`retryTransientHttpError`) before showing the error (#5907). `refresh()` clears a shown error first, so a reload from the error view shows loading until it settles

**Backend contracts:** See [Public Meetings](../backend/public-meetings.md) for the server-side M2M auth, controller, and route allowlist details.

---

## 🔐 Access Model

### Current behavior

| Viewer                  | Meeting type                                   | What they see                                                                           |
| ----------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| Anonymous               | Public, non-restricted                         | Full title, time, recurrence, agenda; guest-join form                                   |
| Anonymous               | Private or restricted (valid password)         | Full title, time, recurrence, agenda; guest-join form                                   |
| Anonymous               | Private or restricted (missing/wrong password) | `→ /meetings/not-found`                                                                 |
| Anonymous               | Any                                            | No attachments, no members list                                                         |
| Authenticated (any)     | Any upcoming                                   | Full content; attachments if organizer/invited/member                                   |
| Authenticated organizer | Any upcoming                                   | Members drawer enabled                                                                  |
| Authenticated invitee   | Any upcoming                                   | Members drawer only when `isMeetingAttendeeListShared`; otherwise the "N invited" count |
| Any                     | Past meeting                                   | Tiered `full_access` gate — see [backend doc](../backend/public-meetings.md)            |

### Attachment gating

Attachments for upcoming meetings are fetched via a separate authenticated endpoint (`GET /api/meetings/:uid/attachments`), which is behind `authMiddleware`. The component-side gate in `initializeAttachments` additionally filters the fetch to authenticated sessions only — anonymous viewers never trigger the request, and the template shows "Sign in to view materials for this meeting" when the list is empty and the user is not authenticated.

### Members / registrants gating

The "Show Members" button is only rendered for `authenticated() && canViewGuests()`: organizers always, and invitees only when `isMeetingAttendeeListShared(meeting)` is true — `show_meeting_attendees` is on and the meeting isn't Board, which never shares its guest list even when a legacy row stores `true`. A restricted meeting shares it when the organizer opted in, the same composer rule (`COMPOSER_ATTENDEE_LOCK`) the BFF writes with (#5438). The roster fetch uses the same rule, matching `GET /api/meetings/:uid/my-meeting-registrants`, which returns `[]` to a non-organizer when the list isn't shared. When the viewer can't see the guests, the "N invited" count comes from `meeting.registrant_count` instead, which `GET /public/api/meetings/:id` sets for invitees from the query-service count endpoint. Anonymous viewers never see the functional button; the placeholder variant (shown when `meeting.show_meeting_attendees` is set) triggers a "Coming Soon" toast, not a real data fetch.

The roster loads on demand (#6978). `initializeRegistrants` fetches nothing until the viewer opens the guest drawer (Show Members, the invited count, or the RSVP card's Invite people, all through `openRegistrants()`, which sets `rosterRequested`), and roster refreshes stay idle until then; navigating to another meeting resets it. The request holds for the date it was opened on (#7197): `rosterRequested` is a `linkedSignal` keyed on meeting id and shown occurrence id, so another date starts from whether the drawer is open right then (`showRegistrants`, read `untracked` so closing the drawer keeps the current date loaded). `initializeRegistrants` takes the occurrence and the request as one combined input, so switching dates with the drawer closed emits once, already unrequested, and loads nothing until Show Members is opened there; a switch with the drawer open loads the new date. Until the roster loads, the invited count is `meeting.registrant_count`, the organizer chip resolves from `meeting.roster_hosts`, and the RSVP card shows only the invited count (`breakdownDeferred`). Without a count the button reads "Show guests" and the drawer header omits the number.

**The total is the shown date's (#7450).** On a recurring meeting a guest can be invited to one date only, so `MeetingPageDataService` sends a numeric `?occurrence=` value as `occurrence_id` on the meeting read, and `registrant_count` then counts that date's guests. The query param is a start time, which is also the date's id unless the date was moved. Once the meeting loads and `resolveOccurrence` names the shown date, `withShownDateTotal` compares the two ids. When they differ (no `?occurrence=`, a moved or cancelled date), it reads the meeting again with `include=guest_facts` and the shown id, takes only `registrant_count` from it, and emits the meeting once, so the first read's total never shows. A failed or restricted second read leaves the total unknown. A one-time meeting, a response without a total and the anonymous copy make one read. Both join pages share this service.

A guest added from the legacy page's drawer pads the count until the roster catches up (`optimisticAdditional`, compared with `rosterCountBeforeAdd`). Both reset when the shown date changes, before the new date's roster loads, so one date's roster size is never compared with another's. Both guest lists keep an add that is not indexed yet on the dates it was invited to (`isMeetingMessageGuestOfOccurrence`); whether **Add myself** is offered stays meeting-wide, so the legacy page passes `effectivelyInvited()` to the drawer as `selfInvited`, since the shown date's list can omit a viewer invited to another date. When the viewer removes their own row on a recurring meeting, the legacy guest list first reads the complete roster without a date, so `selfRemoved` also reports their registrations for other dates; if that read fails, nothing is removed.

---

## 🔄 Flows

### Flow 1 — Anonymous, public upcoming meeting

```text
User opens /meetings/:id (no ?password needed)
  ↓
GET /public/api/meetings/:id
  → Server: public + non-restricted short-circuit, returns full meeting
  ↓
Component renders: title, time, recurrence, agenda
  ↓
Signed-out branch: Sign In CTA + OR divider + guest-join form
  ↓
Anonymous submits name/email in guest-join form
  ↓
POST /public/api/meetings/:id/join-url  (x-meeting-password: <meeting.password>; email/name in body)
  → Server: validates password, checks join window, returns Zoom URL
  ↓
Browser opens Zoom
```

### Flow 2 — Anonymous, private/restricted upcoming meeting with valid password

```text
User opens /meetings/:id?password=<uuid>  (from invite link)
  ↓
GET /public/api/meetings/:id  (x-meeting-password: <uuid>)
  → Server: validateMeetingPassword passes, returns full meeting
  ↓
Component renders: title, time, recurrence, agenda
  ↓
Signed-out branch: Sign In CTA + OR divider + guest-join form
  ↓
Anonymous submits guest-join form
  → POST /public/api/meetings/:id/join-url with password
  → Server: validates password, returns Zoom URL
  ↓
Browser opens Zoom
```

### Flow 3 — Anonymous, restricted meeting (email confirmation required)

```text
User opens /meetings/:id?password=<uuid>
  ↓
GET returns meeting with restricted: true
  ↓
Guest-join form submission → POST /public/api/meetings/:id/join-url
  → Server: restrictedMeetingCheck — looks up registrant by email or username
    → If not found: 403 error displayed in red banner
    → If found: returns Zoom URL using registrant's stored email
  ↓
Browser opens Zoom
```

### Flow 4 — Anonymous, missing or wrong password on private/restricted

```text
User opens /meetings/:id  (no password, or wrong password)
  ↓
GET /public/api/meetings/:id → Server returns 400 (ServiceValidationError)
  ↓
Client catchError: status 400 → router.navigate(['/meetings/not-found'])
```

### Flow 5 — Authenticated organizer or invited user

```text
User opens /meetings/:id (with or without ?password)
  ↓
GET /public/api/meetings/:id
  → Server: silent login picks up session; addInvitedStatusToMeeting enriches meeting
  → Server: accessCheckService.addAccessToResource sets meeting.organizer
  ↓
Component renders: full content + attachments
  ↓
Join section: "Join Meeting" primary CTA (join URL pre-fetched via meetingService)
  ↓
Members drawer available if organizer || invited
```

### Flow 6 — Past meeting (any viewer)

Past meeting IDs are either a plain numeric ID (fallback after upcoming returns 404) or a `{meetingId}-{timestamp}` format from the occurrence. Access is governed by `checkPastMeetingAccess` — see [backend doc](../backend/public-meetings.md) for the full `full_access` tier logic.

The attendance stats (attended, absent, rate) come only from the `participant_count`, `attended_count`, and `individual_registrants_count` the public past-meeting response carries for every signed-in full-access viewer (#6978). When the response lacks them, because the server could not count, the page hides the attendance block rather than loading the participant list (#6979); the list loads only when someone opens the participants drawer. The organizer chip reads the response's `roster_hosts`. `/api/past-meetings/:uid/participants` returns rows only to organizers and the people on them.

---

## 🧭 Redesigned page behind `meetings-redesign`

`app.routes.ts` pairs `meetings/:id`: `MeetingPageComponent` (`modules/meetings/meeting-page/`) first, behind the `meetingPageRedesignGuard` CanMatch, then this legacy page unguarded.

- **Server decision.** `server.ts` evaluates `meetings-redesign` on `/meetings/:id`, `/meetings/not-found` and the public `/projects/:slug/calendar` (`resolveSsrFlags`), into `ServerRequestContext.flags`. A signed-in viewer is keyed like the browser's `FeatureFlagService` context, including impersonation. A signed-out visitor is one anonymous context, so they get the flag's fallthrough and reach the page only when it is on for everyone. The guard records its decision in TransferState (`MEETING_PAGE_REDESIGN_KEY`), and the browser's first match reuses it, so hydration never swaps pages. Later client navigations ask `FeatureFlagService`, except for a signed-out visitor, whose server answer (`MEETING_PAGE_ANONYMOUS_FLAG_KEY`) is kept for the visit instead of waiting on LaunchDarkly.
- **QA override.** Outside production the guard mirrors the `lfx-feature-flag-overrides` local storage entry into a cookie of the same name, which the server-side guard reads, so an override applies to SSR from the next full load.
- **Fallback rule.** The guard skips the page for `?action=` links and for the legacy page's navigations to its own URL. Once loaded, the page serves any meeting the viewer fully sees: upcoming, live (the live `full_access`) or ended (`{id}-{ms}` or the past fallback), organizers and hosts included. An ended date renders for every viewer, with what their access allows: signed out, the agenda without materials or tools; without access, the private notice. A passcode guest (no live `full_access`) renders without the date, which the server strips, and the server's `can_join` opens Join. A signed-out visitor gets Sign In and the guest join form ("Join as a guest"), which fetches `POST /public/api/meetings/:id/join-url` with the passcode header once the form is valid inside the join window. A series with no date left, or fully cancelled past its start, re-navigates the same URL with `MEETING_PAGE_LEGACY_STATE`, on the server too, and renders this page. `?password=` links follow the same rules, and Copy Link keeps the passcode the page loaded with.
- **Shared loading.** Both pages use `MeetingPageDataService` (one instance per page), and `MeetingPageComponent` hosts `MeetingDetailsBodyComponent` with a page `MeetingDetailsSource`: no dialog, no list, another date opens at its own `/meetings/...` URL, and the ⋯ menu offers the project calendar feed for a public meeting.
- **States.** `/meetings/not-found` is paired the same way: `MeetingPageNotFoundComponent` (same copy and reasons, Go to my meetings and Contact Support) behind the guard, then the legacy page; the redirect, its history entry and the 200 status are unchanged, and the server resolves the flag for that path too. A `?occurrence=` link to a cancelled date shows the date the page falls back to under a note; a series whose every date is cancelled shows its series fields under a note while its start is still ahead of the join window, else the legacy page. `getMeetingPageCancelledLink` names the cancelled date or series and `MEETING_PAGE_CANCELLED_COPY` holds the copy.
- **Chrome.** The page has its own sticky top bar (`MeetingPageTopBarComponent`: LF logo, the compact date, title and project once the page scrolls, My Meetings and the account menu, or Sign in and Create LFX account when signed out) and footer (`MeetingPageFooterComponent`), not the app header. Outside a drawer the details body renders as a page: an `h1`, the project leading the non-sticky actions row, and the tabs and side column sticking under the top bar through `--md-head`. `--mp-offset` moves the bar below the impersonation banner.
- **Public project calendar.** `projects/:projectSlug/calendar` is paired the same way: `PublicCalendarPageComponent` (`modules/meetings/public-calendar-page/`) behind `publicCalendarRedesignGuard`, then the legacy `PublicProjectCalendarComponent`. Both guards decide through `matchMeetingsRedesign`, keyed by their own TransferState key (`PUBLIC_CALENDAR_REDESIGN_KEY` here) and sharing the anonymous answer, so the two public pages follow one rollout. A navigation that only changes the calendar's query params keeps whichever page is showing.
- **Analytics.** The page sends its own deferred Plausible pageview once per meeting it shows. Segment skips the `NavigationEnd` of a hand-off to the legacy page (`MEETING_PAGE_LEGACY_STATE`), so a fallback visit is counted once.
- **Page flows.** As on the legacy page: Join opens Zoom by itself once, only when the join window was open at load and the URL has no `?zoom_redirect=false` or `?action=` (MD-100, MD-164), with a `Popup Blocked` toast when the browser blocks it. `Click here` after `NOT_REGISTERED_FOR_MEETING` opens the same guest form in place, with the viewer's name filled in. A cancel moves to the series' next date at `?occurrence=` and an edit to the date's new start (MD-097, MD-098), without a new history entry. The viewer's saved RSVP comes from the payload's `my_rsvps` (falling back to `GET /api/meetings/:id/rsvp/me`, see [Redesigned meeting details](#redesigned-meeting-details)), overlaid by answers saved on the page.

---

## 🧱 Component Structure

**Location:** `apps/lfx-one/src/app/modules/meetings/meeting-join/meeting-join.component.ts`

Key signals and their gating:

| Signal               | Type                            | Gate                                                                                                                                                                                                                 |
| -------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meeting`            | `Signal<Meeting & { project }>` | `MeetingPageDataService.load()`: `toSignal` of the `getPublicMeeting` / `getPublicPastMeeting` fallback chain                                                                                                        |
| `authenticated`      | `WritableSignal<boolean>`       | set from `UserService`                                                                                                                                                                                               |
| `password`           | `Signal<string\|null>`          | `MeetingPageDataService.password`: the URL `?password` query param, else the composer's router state                                                                                                                 |
| `attachments`        | `Signal<MeetingAttachment[]>`   | `initializeAttachments` — only fetches when `authenticated()`                                                                                                                                                        |
| `materialFiles`      | `Signal<MeetingAttachment[]>`   | filtered from `attachments`, after dropping materials scoped to other occurrences (`filterAttachmentsForOccurrence` against `currentOccurrence()`)                                                                   |
| `registrants`        | `Signal<MeetingRegistrant[]>`   | `initializeRegistrants` — requires `authenticated && (organizer\|\|invited\|\|optimisticInvited) && rosterRequested && !isPastMeeting`; empty `[]` on any other branch                                               |
| `rosterRequested`    | `WritableSignal<boolean>`       | set by `openRegistrants()` the first time the guest drawer opens; reset on navigation                                                                                                                                |
| `registrantsLoading` | `WritableSignal<boolean>`       | starts `true`; set by `initializeRegistrants` around the roster fetch, cleared via `finalize` (or immediately on the no-fetch branch, including before the drawer opens) so the RSVP card doesn't hang on a skeleton |
| `fetchedJoinUrl`     | `Signal<string\|undefined>`     | `initializeFetchedJoinUrl` — triggers on guest form submission                                                                                                                                                       |

**Occurrence-scoped materials.** A live meeting's attachments span the whole series, and each may carry an `occurrence_id` that scopes it to one date. `currentAttachments` drops those scoped to other dates (`filterAttachmentsForOccurrence` against `currentOccurrence()`), and `attachmentScopes` maps each remaining one to `'occurrence'` or `'series'` so the badges read a value rather than calling a method. On an upcoming recurring meeting, `attachmentOccurrence` (the shown occurrence) and `canScopeToOccurrence` (false once it is cancelled or past, where the service rejects a scope) are bound to the materials drawer's `[occurrence]` and `[canScopeToOccurrence]`: the first decides what the drawer lists and labels, the second whether it offers the scope picker and per-item switch. Reads stay on the Query Service and are filtered in the browser.

**The individual and committee counts are not read from the meeting object.** `getMeetingById` / `getPublicMeeting` no longer populate `individual_registrants_count` or `committee_members_count` — those fields are omitted from the response entirely (see [GH-1731](https://github.com/linuxfoundation/lfx-self-serve/issues/1731)). `registrant_count` on the public response is only ever the BFF's own count, for organizers and invitees; the count ITX puts on the meeting is dropped (#7738). The join page derives its own counts from the `registrants` roster once it has loaded (`totalInvitees`, `additionalRegistrantsCount`). Before that, and for an invitee who can't see the guests, `totalInvitees` reads `registrant_count`, which the response sets for organizers and invitees; it is `null` when the count is unavailable, and the page then shows no number. `reconcileOptimisticPad` reconciles an optimistic guest-add pad against the roster length once a refetch lands. See `packages/shared/src/utils/meeting.utils.ts` for the reconciliation logic and its documented count-delta heuristic limitations.

**Payload-seeded reads (#6978).** `MeetingPageDataService` passes `PUBLIC_MEETING_INCLUDE_JOIN_PAGE` as the optional third `getPublicMeeting` argument to request `include=join_page` (the fourth is the date its total counts), while the meetings-list drawer requests only its guest facts with `include=guest_facts` (see [Redesigned meeting details](#redesigned-meeting-details)); default callers such as the public calendar dialog do not opt in. On full-access tiers this returns `my_rsvps` (the viewer's own RSVPs, reusing the user-feed field) and `series_timeline` (the `/occurrences` body) — see the [backend doc](../backend/public-meetings.md#join-page-fields-6978). The legacy page selects the viewer's answer from `my_rsvps` plus answers saved in this session (`knownViewerRsvps`, which drops the payload after an in-place subject swap such as impersonation) and passes `knownViewerRsvps()` to both RSVP button groups as `knownRsvps`, so neither calls `GET /api/meetings/:id/rsvp/me`. The opted-in timeline is enriched on the server and transferred with the meeting payload. Browser-only navigation seeds from `series_timeline` and calls `/occurrences` only without it, or to refresh after an organizer reschedules or cancels a date. When a field is missing the page makes the old request. `roster_hosts` requires organizer or shared-list email/username invitation (including primary-email fallback), not verified-alias-only admission. `can_view_guests: false` marks the other viewers, so `canViewGuests` offers a verified-alias-only invitee the plain count rather than a Show Members button that opens an empty list, until they register on the page.

**Template structure:**

```html
<lfx-header>
  @if (meeting()) { badge row (Private / Ended / meeting-type / recurrence) copy-link button content row (title, context chips, date/time, occurrence nav) join
  section: @if (authenticated()) { signed-in branch } @else { signed-out branch: Sign In CTA + OR + guest-join form } agenda + materials section (gated:
  !(isPastMeeting && !fullAccess)) registrants drawer }</lfx-header
>
```

---

## Redesigned meeting details

> The `meetings-redesign` flag selects `MeetingPageComponent` for supported `/meetings/:id` visits; action links and unsupported states retain the legacy join page.

The redesigned page and meetings-list drawer share `MeetingDetailsBodyComponent`. `MeetingDetailsContext.guestsRequested` mounts the guest list and, on a meeting that takes RSVPs, enables the RSVP overview's roster read only when the viewer first opens **Guests** (or **Participants** for an ended date). Returning to Agenda keeps the mounted list and filters; a different meeting, date, ended state, or guest-list permission resets the request state. Opening directly on Guests loads immediately.

Before that visit, the Guests tab uses `registrant_count` and Organized by uses `roster_hosts` where supplied and permitted. On an ended date both read `MeetingDetailsContext.pastGuestFacts` instead: the `participant_count`, `attended_count` and `roster_hosts` of `getPublicPastMeeting` for the shown date, shared with the attendance card and read again after Reconcile Attendance (`participantsVersion`). Opening Participants does not discard or repeat that detail read. For the date the row names (`rowPastMeetingId`), a past-meeting row that already carries hosts and both counts, such as the redesigned past page's payload, supplies them without that read until a participant change. On the redesigned meeting page the row is that past detail itself (`MeetingDetailsSource.pastDetailSupplied`), so its counts supply the read even when it withholds `roster_hosts` from a viewer who is not on the rows. A list row that carries both counts but no hosts, such as a past feed row, reads `getPublicPastMeeting(id, 'hosts')` (`include=hosts`) and keeps its own counts, so the server reads only the host records (#6979). A date whose participants changed earlier in the session (`MeetingService.changedPastMeetingIds`, recorded by `refreshParticipants` and every Reconcile Attendance change) does the full read instead, because the reloaded feed row's attendance summary is cached for a minute and may still hold the counts from before the change. The tab falls back to the row's own `participant_count` or `attendance_summary.invited`, and Organized by to a genuine past row's `roster_hosts`, only for the date the row names. Live registrant hosts never stand in for past participant hosts while the past detail is pending, failed or withholds identities. Missing counts stay unknown rather than displaying zero. The RSVP overview shows the known invited total instead of fetching the roster for its breakdown and avatar grid. While `MeetingDetailsContext.guestTotalLoading` is true it shows a skeleton, and a visually hidden `role="status"` region that is always in the card gets the text "Loading invited total" 100ms later, since a region inserted together with its text can stay silent; **View guests** shows only when no total could be loaded (#7451). An invitee who cannot see the guest list gets the same overview slot whether or not the meeting takes RSVPs, once `registrant_count` is known and above 0: `MeetingDetailsToolsComponent.showRsvp` admits them, and without `canViewGuests` the "N invited" summary is plain text rather than a button, as on the join page, so it takes no focus, neither opens Guests nor reads the roster, and needs no reason for being unavailable (#7197). A guest-list viewer gets the slot with or without RSVPs (#7473): `showRsvp` admits every `canViewGuests` viewer. The overview's roster feeds only the RSVP breakdown, so without RSVPs it never reads the roster, for organizers too; once **Guests** opens, its "N invited" button reads `openedTotal`, the Guests tab's unfiltered `guestCount` (the tab badge's number) or else `registrant_count`, shows only while that total is above 0, and selecting it returns to **Guests**. `showDivider` drops the divider for a non-organizer when no total, breakdown or loading state follows it. **Invite people** keeps its existing editor flow.

`MeetingPageDataService` requests `include=join_page` for the redesigned page too. Its saved-answer source consumes `my_rsvps`, including an empty list, and falls back to `/rsvp/me` when absent or after the effective viewer changes. Session-confirmed answers still overlay the seed. Occurrence navigation consumes `series_timeline` when present and otherwise fetches `/occurrences`.

List rows and `GET /api/meetings/:id` do not carry the guest facts. `GET /api/meetings/:id` does return ITX's whole-series `registrant_count` (left out when it is 0). It can differ from the guest list, so the details ignore it and take the total only from the row and the guest facts (#7451). The public endpoint drops ITX's count, so when its own count fails the guest facts bring no number rather than ITX's (#7738). For an organizer or invitee `MeetingDetailsContext.initDatedMeeting` therefore also reads `getPublicMeeting(id, null, PUBLIC_MEETING_INCLUDE_GUEST_FACTS, occurrenceId)` (`include=guest_facts`, so the server skips the join page's own-RSVP read and timeline scan, which the drawer's occurrence nav fetches itself) and merges only `registrant_count`, `roster_hosts` and `can_view_guests` from a full-access response: the drawer shows the invited total and Meeting Hosts on open without loading the guest list. It skips the read only when the row already carries `can_view_guests` (the redesigned page's opted-in payload, which sets it alongside the hosts it permits), so a row with just a count still reads the hosts and eligibility. It keeps the row's data when the read fails. `canViewGuests` follows `can_view_guests: false` for non-organizers until they register in the drawer. A registration made in the drawer (`markRegistered`) reads the same `include=guest_facts` detail again, now and after 1s while the registration indexes, so the invited total includes the viewer; later reads overlay earlier facts, a failed read keeps them, and an opening read that lands after them only fills in the facts they lack. `refreshGuestTotal` triggers the same two reads after Add Myself and a partial Remove Myself (both through `refreshParticipants`, which also reloads an opened guest list), a guest removal and a full Remove Myself, and does nothing on an ended date, whose participants are counted separately. Guests invited in Edit meeting are saved before the details open or reload, so when `MeetingComposerService.savedRecently` reports a save of this meeting within `MEETING_RECENTLY_SAVED_WINDOW_MS`, the context adds a single read 1s after its opening one; a change made in the details cancels that added read, since the change reads the total itself, and leaves the opening one running (#7452). A newly created or duplicated meeting is not reported under its new id, so neither adds the read. An RSVP change adds or removes no guest, so it triggers no read (#7197). `guestTotalLoading` tracks all of these reads (the opening one, the one added after a recent save, and both reads after a registration or guest change) and is true while any of them runs and no total is known, so a known total stays on screen through a re-read (#7451).

On a recurring meeting those reads carry the shown date's `occurrence_id`, the id the guest list asks for (`totalOccurrenceId`), and run per date (#7450). Picking another date cancels the previous date's reads and reads the new one, for an organizer or invitee, even when the row supplied its own facts; an ended date is not read, since it counts participants. The total is tagged with its date and `meeting()` exposes `registrant_count` only while the tag matches the shown date. `guestTotalLoading` covers the gap, so the summary shows its skeleton, never the previous date's number, and **View guests** if the read fails. An invitee who cannot see the guest list gets the same skeleton in place of a total already shown, and no summary if the read fails. `roster_hosts` and `can_view_guests` stay from the previous date until the new read replaces them, so Organized by and the Guests tab do not flicker. A recurring row's own `registrant_count` is used only for the row's date and only when the row carries `can_view_guests`, which marks the page's own dated payload; any other row's count may cover the whole series. A one-time meeting sends no date and never re-reads on a date change.

On an ended date the drawer's attendance bar reads the counts the past row or meeting already carries for the date the row names (`rowPastMeetingId`), or else, and for any other date picked in the drawer, the shared public past detail's server-computed `participant_count` and `attended_count` when the viewer may see the guest list, and rereads them once when the Reconcile Attendance dialog closes after a change, rather than after every row action; a change reported after it closes rereads at once, and once the drawer is gone only the list behind it reloads (#6979). Viewers without guest-list permission retain the authenticated `GET /api/past-meetings/:uid` count read; they do not enable the host-facts read. A failed or partial participant read leaves the authenticated detail's count fields unset; the drawer hides unavailable attendance instead of substituting zero. A successful empty read still returns zero counts. When the viewer may see the guest list, the avatar row asks `/participants` for one page (`PAST_MEETING_PARTICIPANT_PREVIEW_SIZE`) and its View all button shows the full count. View all also appears when that count exceeds the people the page held, even when they fit in two rows, since the server merges each person's records within the page. For the same reason the row (the attendee grid's `partial` input) marks people attended but never absent: a person's attended record may sit on a later page. **Participants** loads everyone (#6978).

---

## 🛡 Server Contract

### GET `/public/api/meetings/:id`

**Location:** `apps/lfx-one/src/server/controllers/public-meeting.controller.ts` → `getMeetingById`

- No authentication required from the caller.
- **Public + non-restricted:** responds immediately with the full meeting object + slim project (name, slug, logo_url, uid, parent_uid). Password not checked.
- **Private or restricted:** unless the viewer is invited or an organizer, validates the `x-meeting-password` request header (`MEETING_PASSWORD_HEADER`) against `meeting.password` via `validatePassword` (`apps/lfx-one/src/server/utils/security.util.ts`). The page URL's `?password` is sent in that header; the server ignores a `password` query param on this request. Missing or wrong password → HTTP 400 (`ServiceValidationError`).
- Response always includes `meeting.password` — the client uses it to build copy-link and returnTo URLs.

### POST `/public/api/meetings/:id/join-url`

**Location:** `PublicMeetingController.postMeetingJoinUrl`

- Validates password unconditionally for all visibilities.
- Validates join-time window (`isWithinJoinWindow`).
- For restricted meetings: `restrictedMeetingCheck` looks up the registrant by email then username. Returns the registrant's stored email for the upstream join-link call.
- Returns `{ link: string }` — the Zoom join URL.
- **While impersonating**, the viewer joins as themselves, never as the impersonation target: the server ignores the body `email` and resolves the real session's email and username (`getRealEmail` / `getRealUsername`). On the client, `UserService.meetingJoinIdentity` supplies the email sent in the body and the display name (`uname`/`un`) that `buildJoinUrlWithParams` appends to the link — the operator's while impersonating, the signed-in user's otherwise. Don't pass `UserService.user()` to those, since it is the target during impersonation.

### GET `/public/api/meetings/past/:id`

No password check. `checkPastMeetingAccess` gates full vs. basic field response. See [backend doc](../backend/public-meetings.md).
