# State Management

## 🎯 Angular Signals Architecture

The application uses Angular Signals as the primary state management solution, providing reactive programming without the complexity of RxJS for simple data flows.

## 🔄 Service-Based State Pattern

### Core Pattern

```typescript
@Injectable({ providedIn: 'root' })
export class DataService {
  // Private state signals
  private readonly dataSignal = signal<Data[]>([]);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  // Public readonly signals
  public readonly data = this.dataSignal.asReadonly();
  public readonly loading = this.loadingSignal.asReadonly();
  public readonly error = this.errorSignal.asReadonly();

  // Computed signals for derived state
  public readonly activeData = computed(() => this.dataSignal().filter((item) => item.is_active));

  public readonly dataCount = computed(() => this.dataSignal().length);

  // Actions that update state
  public updateData(newData: Data[]): void {
    this.dataSignal.set(newData);
  }

  public setLoading(loading: boolean): void {
    this.loadingSignal.set(loading);
  }

  public setError(error: string | null): void {
    this.errorSignal.set(error);
  }
}
```

### Benefits

- **Reactive Updates**: Components automatically re-render when signals change
- **Type Safety**: Full TypeScript support with proper typing
- **Performance**: Efficient change detection without Zone.js
- **Simplicity**: Easier to understand than RxJS for simple state
- **Debugging**: Clear state flow and mutations

### Vote cancellation lifetime

`VoteService.cancelVote()` owns pending vote IDs and a non-ref-counted write subscription. Destroying the initiating table or switching group tabs cannot abort an initiated cancellation or reset its duplicate in-flight guard. The surviving Project/Foundation Votes dashboard and group page subscribe to `voteCancellationCompleted$` with their own destruction scopes; success, cancellation 404 and `409 VOTE_DELETE_ENDED` refresh those hosts. The table keeps confirmation and toast presentation. Draft deletion uses the existing `deleteVote()` flow unchanged.

Before an ended-state refresh, `markVoteEnded()` reconciles the recently-created and recently-opened carriers without restarting their TTLs and records a confirmed-ended override independently of those windows. A stale ACTIVE index row cannot reopen that vote in the UI or put it back into Active results. A real indexed ENDED row retires the override; internally overlaid rows do not count as index convergence. The cancellation-only 404 path evicts both carriers and cached detail; confirming ENDED also invalidates cached detail so the next detail navigation re-reads the server. A locally confirmed ended row is checked against unfiltered inputs and Close overrides, so the group Active filter cannot hide its explanation. Completion refreshes the dashboard's current lens even after switching to Me, without enabling cancellation there. These guards are in-memory concurrency control, not cross-tab or server-side idempotency.

### Meetings home self-invite confirmation

The feature-flagged meetings home keeps successful self-invites in viewer/feed-scoped `MeetingsHomeStore` state until the feed confirms their registration IDs. An empty UID list means the write succeeded without returning an ID; removed IDs cannot confirm a re-add. `MeetingDetailsSource` forwards both that state and `retrySelfInvites` to the drawer, so a stale drawer roster cannot duplicate an invitation. Index-dependent RSVP and resend actions wait for confirmation; row removal can use a saved UID.

A stale first refresh gets bounded upcoming-feed refreshes at approximately 1, 5 and 15 seconds, with the gaps defined by `MEETING_SELF_INVITE_RECONCILIATION_DELAYS_MS`. Confirmation, removal, viewer/feed changes and store destruction stop the scheduled work. Exhaustion leaves the invitation explicitly syncing rather than clearing confirmed state: the row menu and RSVP area expose **Refresh invitation**, and a toast also offers it. An explicit retry refreshes immediately and starts another bounded window; no unbounded polling or invitation write retry occurs.

### Vote summary send lifetime

`VoteSummarySendService` owns each initiated summary POST independently of its dialog. It retains the reviewed preview and the pending, successful, or failed attempt per vote in memory. **Hide while sending** closes only the view: the host's `onClose` event cannot dismiss a pending attempt, so reopening observes the same request without another preview or POST and other table actions remain usable. Successful detailed results and ambiguous errors remain inspectable until explicit dismissal through the footer **Close** or header **X**. The host's `onClose` event clears settled attempts; destroying the view during navigation does not. Clear pre-send rejections are dismissed after the dialog reports them, permitting a new attempt. The dialog observes a per-vote computed attempt through `toObservable` with `takeUntilDestroyed`, so another vote's map updates do not repeat result transitions or move focus.

Attempts belong to the `sub` observed in `UserService.user`, matching the app's existing user-scoped cache pattern. Reads reject a different observed subject synchronously; a lifecycle-managed `toObservable` subscription clears the cache on observed identity changes, and late responses cannot overwrite another subject's attempt. Dialogs also close on observed subject changes. No recipient data is written to browser storage; a full reload discards the cache. Explicit impersonation transitions reload the page, but automatic server-side impersonation expiry or another tab's session change may not immediately synchronize this tab's user signal. Restoring an already-authorized in-memory attempt does not revalidate the server session or writer access; new preview and send requests still enforce server-side access checks. Legacy successful responses without per-voter details and ambiguous failures use the retained earlier preview, explicitly labelled as review-based rather than confirmed send-time outcomes.

The summary preview and send routes set `Cache-Control: private, no-store` before their handlers and the send write limiter, preventing HTTP caches from storing their recipient-bearing responses. The header remains on handler and limiter error outcomes. This is distinct from the explicitly retained in-memory attempt: the service owns that application state, not an HTTP response cache.

The client waits at most `VOTE_SUMMARY_SEND_TIMEOUT_MS` (five minutes) for the POST. Deadline expiry settles the retained attempt as an error and shows review-based Unconfirmed results, unlocking dismissal without retrying the write. It does not prove that server-side email sending has stopped; reopening before explicit dismissal restores those same results and duplicate-send warnings.

### Committee member import run lifetime

`CommitteeMemberImportService` (root-scoped) owns each confirmed Members-tab CSV import following the same pattern. CSV reading, preview validation, table filters, downloads and focus stay in `ImportMembersDialogComponent`; once the user confirms, the service runs the existing synchronous bulk route chunk by chunk, with the pause, retry, stop and pending-invitation cleanup rules, and retains one immutable `MemberImportRun` snapshot (`@lfx-one/shared/interfaces`) per group. The dialog only projects that snapshot. Its chunk subscriptions, per-run stop subjects and cooldown timers belong to the service, never to a view's `DestroyRef`. `start` is refused while a run is retained for the same group, `retry` resubmits only unsent and still-retryable rows of that run, and only a settled run can be dismissed. Each run keeps `baselineMemberCount` from the pre-import roster and `reconciliationTarget` (baseline plus every confirmed addition across attempts); retries never rebase the baseline.

The create and edit wizards save their staged CSV rows through the same pipeline with `runStaged` (#5529). On **Done** or **Update Group**, `CommitteeManageComponent` starts one wizard run per notification choice, after manual additions. The run uses the same chunk size, pauses, uncertain-outcome resubmission and per-row invitation cleanup (each staged row carries its own `pendingInviteUids`). A wizard run is stored under its own `storeKey` (`wizard:<runId>`, with `origin: 'wizard'`), not the group UID. It never appears in `getRun` or `summaries`, never emits `settlements$` or a toast, and neither blocks nor is blocked by a Members-tab run for the same group. It still counts toward the leave warning. Once the run settles, its rows are emitted once to the wizard and the run is discarded. Server cooldown deadlines are retained separately by group for the observed subject, so later notification groups and manual wizard saves cannot send bulk requests before the deadline; expiry is checked before each chunk, and ownership cleanup discards the deadlines. The wizard reports added and skipped rows (already a member, or a duplicate in the same request) as saved and leaves every other row staged for retry. A saved row is promoted out of the staged list only when its member record is available; otherwise it stays staged and a retry skips it again. An already-member result that follows an unconfirmed attempt (`unconfirmedAddition`) is reported separately, because that save may have created the member; as on the Members tab, its pending invitations are not revoked automatically, and the wizard asks the user to review them. The wizard retains uncertain outcomes by target group and normalized email across manual saves, seeds the next run with that uncertainty, and clears it when a confirmed addition arrives or the row is promoted or removed. An unconfirmed addition keeps that marker while it stays staged, even after a successful lookup when the members step is unmounted and cannot promote it. Confirmed additions are tracked separately until promotion or removal, so a later already-member response does not falsely say their CSV details were not applied. Both added and already-member results preserve the returned member UID, allowing the wizard to look up a missing member body before promotion. These independent lookups use `COMMITTEE_INVITE_CONCURRENCY` as a bounded concurrency limit; bulk writes and notification groups remain sequential. The wizard pins the initiating subject before the edit's group update and across the whole member flush; each queued member write, notification group, invitation and manual-add cleanup checks that owner before sending. The wizard records every settled row's confirmed or uncertain marker before scheduling lookups, so losing ownership during those lookups cannot drop the retry history of buffered rows. CSV reconciliation still checks the owner before each row and on lookup success or failure; ownership loss makes those results unsuccessful, retaining the staged rows and preventing successful completion navigation. A missing subject, or an identity change mid-run, completes the run without rows, so every row stays staged and later writes are not sent.

The internal `paused` phase is an automatic retry wait, not a user-controlled pause: the dialog, Members-tab banner and legacy Groups-table entries keep their **Importing** label and spinner, while the redesigned Groups List view keeps its **Importing** label without a spinner. During the wait, the dialog and Members-tab banner also show "Waiting for the service. We'll retry automatically." Stopping and settled states retain their distinct labels.

Runs belong to the observed `UserService.user` `sub`. Reads, newly scheduled chunks, resumed pauses, invitation cleanup and late responses all check the run ID and subject synchronously. An observed identity change discards every run, ends pauses and retires cooldown timers, and an open import dialog closes without a result. A request that was already sent may still commit upstream; the change only prevents later writes and stops the late response being recorded. Rows, file names and reports stay in memory only; a reload discards them.

This tab's explicit impersonation start, switch or stop also makes `viewerSubject` unavailable as soon as `ImpersonationService.transition` is set, before the session-changing request completes or reload begins. The same ownership guards hide runs and prevent later chunks, retries, invitation cleanup and late-response notifications synchronously; the owner observer discards all retained runs and retires their timers. The import leave-warning handler does not block an impersonation reload, even before its listener is removed. A failed transition does not restore discarded reports. This guard does not synchronize automatic server-side impersonation expiry or another tab's session changes with this tab's user signal; the backend still authorizes every request.

Views only detach (#5731). **Continue in background**, Close, Escape and navigation close the dialog without stopping or dismissing its run. The dialog handles Escape itself (PrimeNG ignores `closeOnEscape` on a dialog that is not `closable`): it hides a running import or a report and is ignored while a file is chosen or previewed; backdrop clicks stay disabled so a preview is not lost by accident, and cancelling a preview still happens before any write. **Stop import** is the only control that ends a run early. `CommitteeMemberImportDialogService` (root-scoped) opens every Members-tab view: `openNew` shows a preview only when no run is retained for the group, and `openRun` reattaches (`attach: true`) without a file, snapshots or a write; a reattached view uses the run's retained `rules`, not the group's current settings. A reattached view, or one whose run is revoked or dismissed elsewhere, closes instead of falling back to a preview whose rows could be sent again. The opener deduplicates double clicks and open views per group, abandons pending opens on `NavigationStart`, and releases dialog handles on close or destroy. The runner does not import the opener, so there is no dependency cycle. The wizard's import dialog is collect-only and never starts a run itself; its tagged rows (`importSource: 'csv'`) are saved by a wizard run when the user selects Done or Update Group.

Retained runs surface on the group's Members tab (a banner with confirmed counts, **View progress** or **View report**, and **Dismiss report**, and the toolbar entry becomes **View import progress** or **View import report**) and beneath the API member count in both legacy Groups-table layouts and the redesigned Groups List view; the My Groups card view has no entry, and its counts are only reconciled. Status surfaces read `summaries`, a counts-only `MemberImportRunSummary` projection with no row data. Reopening and the Groups-table entry first confirm manager access with `getCommitteeDetail(uid, { strictWriter: true })` and `canManageCommitteeMembers`. That read sends `GET /api/committees/:id?strict_writer=true`, which resolves `writer` with `checkSingleAccessStrict` and fails instead of answering `writer: false` when the access check cannot complete; it always goes to the network and never reads or replaces the detail cache. The opener does not use `getCommittee`, which would replace the page's current group, and does not trust a row's `writer`, which My Groups rows lack. Probes run only for shown groups with retained runs, are shared while in flight by group, owner and run ID (including reopen checks), and are cancelled when no surface observes them. Fresh subscriptions mark access pending immediately; cached authorization applies only to the same owner and run ID. Results are recorded only while the same subject still retains the same run. A pending or failed probe reveals nothing. A transient failure, including a failed access check, keeps the results for a later attempt. A 403, a 404, or `writer: false` from a completed check revokes the run: it schedules no further write, discards the retained details and closes its view. The backend still authorizes every write.

Each settled attempt is announced exactly once through `settlements$` (`runId:attempt` identity), independently of any view, and with one root toast that names the group and distinguishes complete, partly complete, finished without additions (all skipped), failed (nothing added), stopped and unknown outcomes; the toast never opens a view or navigates. A Members tab refreshes once per run/attempt after its roster is ready and polls only while that roster is below the run's retained `reconciliationTarget`; changing the group or owner, or destroying the view, cancels the import loop. The legacy Groups dashboard and redesigned Groups store refresh in place without replacing loaded rows with skeletons or empty fallbacks on a failed same-scope silent refresh (using error-propagating list reads and status-only logs), then run one bounded loop (`MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS` refetches, `MEMBER_IMPORT_RECONCILE_INTERVAL_MS` apart) shared by every grouped table, until indexed totals reach every pending target, and then refreshes again. A subject, lens or project change, or leaving the page, cancels the loop. Counts are never raised optimistically. Views that mount later reconcile retained settled summaries after their initial data loads. Every settled attempt refreshes once, including skipped-only recovery after an unconfirmed write response; the retained target only determines whether further polling is needed. Per-scope/run/attempt guards prevent refreshes from restarting the bounded loop, and the attempt limit counts completed refetches rather than timer ticks discarded during a slow request. Settlement notifications are never replayed. Closing a settled report only hides it; only explicit dismissal clears it and permits a new import, after a warning when rows are retryable or unknown, and dismissal never undoes additions. While any run is writing, the runner installs a browser-guarded `beforeunload` warning and removes it when none remain. This is a best-effort warning, not recovery: refreshing or closing the tab interrupts the import, although requests already sent may still commit.

## 👤 User State Management

### UserService Pattern

```typescript
@Injectable({ providedIn: 'root' })
export class UserService {
  // Authentication state
  private readonly authenticatedSignal = signal<boolean>(false);
  private readonly userSignal = signal<User | null>(null);

  // Public readonly signals
  public readonly authenticated = this.authenticatedSignal.asReadonly();
  public readonly user = this.userSignal.asReadonly();

  // Computed user information
  public readonly userDisplayName = computed(() => {
    const user = this.userSignal();
    return user ? `${user.given_name} ${user.family_name}` : '';
  });

  public readonly userInitials = computed(() => {
    const user = this.userSignal();
    if (!user) return '';

    const firstInitial = user.given_name?.charAt(0) || '';
    const lastInitial = user.family_name?.charAt(0) || '';
    return `${firstInitial}${lastInitial}`.toUpperCase();
  });

  // Actions
  public setAuthenticated(authenticated: boolean): void {
    this.authenticatedSignal.set(authenticated);
  }

  public setUser(user: User | null): void {
    this.userSignal.set(user);
  }

  public logout(): void {
    this.authenticatedSignal.set(false);
    this.userSignal.set(null);
  }
}
```

Personal meeting caches key on `UserService.meetingFeedIdentity`, which combines the effective user's `sub` with `UserService.viewerUsername` (the canonical-first LFID with an alias-only fallback), so a subject swap is caught even when the LFID claim is absent or unchanged. Login/logout and impersonation changes tear down upcoming, past, and latest-past replay chains before a new consumer fetches data. The meeting dashboard and the join page's organizer RSVP lookup also reconnect on this identity and clear the previous subject's data while the replacement request is pending. `viewerUsername` alone remains the LFID used for filters, display, and organizer checks. Lens transitions clear personal rows once when leaving Me, without allowing later inactive personal emissions to erase Foundation/Project results.

Uploaded-avatar resets prefer the effective user's stable `sub`, falling back to the canonical-first LFID when absent. Successful RSVP controls also record confirmations in root-scoped `UserService`, keyed by the effective subject captured when the write started and the meeting (`sub`, then LFID/email fallback). `getUserMeetings()` overlays these confirmations on indexed rows, so Foundation/Project-to-Me route destruction and a stale lazy refetch cannot discard a successful write. It checks replay ownership before reuse, keeping another subject isolated even when aliases are unchanged. Writes outside Me still defer the personal refetch; failed writes are never retained. Newer applicable indexed responses win according to the existing timestamp rules; when a newer indexed `my_rsvp` from an indexed registration fully covers a retained answer (`isRsvpSupersededBy`: the same row, an all-dates answer, or a fully covering scoped answer for the same registration), the personal-feed reconciliation retires that retained answer so a later enrichment outage cannot resurface it. A single-date answer covers only the same normalized date; a following-range answer covers a single date or following range anchored at or after its normalized anchor. Partial overlaps and scoped answers from another live registration do not retire that registration's confirmation, which the organizer overview still needs while its roster is stale. A late canonical claim still refreshes feeds and ownership comparisons without dropping the same subject's avatar or confirmations. For an unresolved recurring date, the root personal-feed overlay filters retained/indexed candidates to all-date responses before selecting the newest answer, so a newer date-scoped answer cannot hide an older all-date confirmation.

Meeting cards reset their local confirmed RSVPs and optimistic post-registration state when either the meeting ID or `meetingFeedIdentity` changes. Foundation/Project rows can lack `my_registrant_ids`, so registration checks alone cannot isolate those local confirmations after login/logout or impersonation. Same-subject service-owned confirmations remain available after a canonical LFID change; local state does not reset when both the meeting ID and viewer identity are unchanged.

The BFF personal feed likewise prefers all-date history before reducing an unresolved recurring meeting to `my_rsvp`. It retains the legacy aggregate fallback only when no all-date answer exists; personal response filters still reject that date-scoped fallback. The join page and RSVP controls request `rsvp_scope=all` on the existing current-user RSVP lookup when their recurring date is unresolved, so the BFF selects only the effective user's all-date responses before choosing the newest answer (or returns `null` without one). Resolved-date and default aggregate lookups keep their existing precedence.

Registration lifetime also bounds retained responses. The personal-feed BFF enriches `my_registrant_ids` from its existing active-registration lookup (`[]` means no active registration; absent means enrichment unavailable), and `my_rsvps` from the same lookup lists the RSVPs of those active registrations with the same `[]`/absent meaning. Without an active registration the RSVP write cannot resolve a registrant, so the dashboard keeps meetings with `[]` out of Needs response; absent IDs stay eligible, because a retained confirmed write during an outage already proves a live registration. `UserService` reconciles retained and indexed candidates against those IDs and records ended registration UIDs per effective subject and meeting. Fully completed card/page removals clear root confirmations under the captured subject and discard local history; RSVP controls reject supplied, fetched, retained, and late write acknowledgements for ended registrations. Re-registration can retain responses only for the new registration, while a failed removal leaves the previous response intact. A complete removal also advances a per-subject, per-meeting registration generation; RSVP controls capture it before each write, so an acknowledgement for a write submitted before the removal ends its registration even when the removal could not name that registration's ID. Answers from every live registration stay retained (`retainConfirmedRsvp`): a newer scoped answer keeps an older all-dates answer covering the other dates, and only a newer all-dates answer supersedes them. Confirmation order beats stored timestamps: an acknowledgement (scoped or all-dates) whose timestamp is not later than every retained answer is stamped just after the newest one, so it still wins when a superseded answer resurfaces from the card or roster index, and RSVP controls use that retained copy. Card and join-page organizer overviews receive the same retained answers (filtered by `isMeetingRsvpCurrent`) and apply each by date, so an occurrence switch or remount does not drop a successful write; when a roster is present, a confirmed answer whose registration has no roster row yet is added as its own guest row so counts and previews include it.

`GET /api/user/past-meetings?include=artifacts` also sets `has_recording` (a recording with a share URL) with that URL as `recording_share_url`, and `has_ai_summary` (a summary with content that is approved or needs no approval, or awaits approval and the viewer is an organizer) from batched user-token lookups on the recording and summary indexes, plus `has_transcript` from one project-tagged user-token transcript lookup; other `include` values are ignored, and without it the response and its latency are unchanged. A failed lookup leaves the flag absent, except `has_transcript`, which is `false`.

`DELETE /api/meetings/:uid/registrants/self` returns `200` with `MeetingRegistrationRemovalResult`: `removed_registrant_ids` contains only successful upstream deletions and `remaining_registrant_ids` contains the caller's rows whose deletion failed. The BFF resolves indexed IDs from the session and accepts an optional non-empty `registrant_id` query hint for a just-saved registration that is not indexed yet. It deduplicates the hint with the complete lookup, then deletes each candidate through the caller-token self endpoint; the meeting wrapper checks ownership and ITX checks meeting binding independently of the index. The client also supplies an optional `x-lfx-removal-source` header (`meeting-card`, `meeting-join`, `meetings-home` or `email-link`, the last for the remove-yourself link in invite emails and calendar events that opens the meeting page with `?action=leave`) that the BFF only logs as `source`. A missing or unrecognised value is logged as `unknown`; the header is never used for authorization and is not forwarded upstream. The success log records the `removed_registrant_ids` and never the removing user's `username` or `email`, so removals can be matched to the upstream service's own logs and registrant records without putting personal data in durable logs. On partial removal it also reads raw RSVP history under the caller's token and returns `remaining_rsvps` restricted to the surviving IDs and meeting. An empty history is known-empty; an omitted field means history was unavailable (or removal was complete). History lookup failure cannot undo successful deletions or turn their result into a failed removal. `clearConfirmedMeetingRsvps` ends only the deleted IDs and preserves the registration generation and surviving confirmations, so a survivor's in-flight RSVP acknowledgement stays valid. It merges recovered history without stamping it as a new write and keeps the newer copy of a matching RSVP row. The active personal feed therefore immediately reselects the survivor's applicable response even after a fresh page load; the card controls and join-page status use the same retained history with their date guards. The card and join page remain invited, warn that removal is incomplete, and lazily invalidate the personal replay for its next consumer. The join page refreshes meeting data; the card instead retains each distinct confirmed deletion across partial retries, avoiding stale detail counts. Card-confirmed guest-count adjustments are separate from the Guests drawer's own delta. The drawer receives saved registrants, removed IDs, and that signed adjustment, merges saved rows by real UID or fallback email/invitation scope until indexing acknowledges them, permanently retires each acknowledged confirmation, and filters confirmed deletions before emitting counts. Known deleted rows are excluded before acknowledging saved writes, so a stale old registration cannot retire a new re-invitation; opening it cannot erase a successful card add or removal. `MeetingSelfInviteService` owns a viewer/meeting-scoped in-flight guard from subscription through settlement. Card profile/roster resolution and drawer self-invitation submissions share that guard, including manually entered guests matching the viewer. Submission guarding, successful self-add acknowledgement, and drawer self-removal acknowledgement (including surviving self registrations) match the resolved guest identity or the session's known email/canonical LFID using the existing case-insensitive guest-viewer matcher. This matching remains available when the meeting-invitation email preference lookup fails; it does not select a replacement delivery address, guess ownership of unknown aliases, or enable automatic Add myself while the preference is unknown. Pending state suppresses duplicate requests in either direction and survives closing the drawer; completion, errors and unsubscription release only the captured viewer/meeting key. It is an in-memory concurrency guard, not cross-tab or server-side idempotency. When an `already-listed` result follows a card-confirmed removal, its matching `registrants` rows identify the new UIDs: the card retains its original count baseline, excludes deleted/already-retained UIDs, and adds each new row exactly once rather than applying the old removal delta to a replacement backend count. When backend count fields are absent, fetched roster length replaces the baseline rather than retaining a delta it has already acknowledged. The organizer overview receives the same confirmed additions/removals, filters deleted RSVP history, and reuses the drawer's reconciled roster once loaded; a pending guest does not hide other RSVP-only preview people or become an accepted response. Self-removal does not emit a meeting-deletion event: the dashboard's existing removal signal hides non-organizers without destroying the retained organizer card, and the personal feed is invalidated lazily. This does not persist local count adjustments across unrelated navigation or page reloads. Empty or synthetic UIDs are never sent as removal hints. A successful no-UID create remains invited with explicit syncing feedback and retryable self-removal; a 404 while its identity is pending prompts a later retry through the existing lookup, never another invitation POST. Only a result with no remaining IDs marks the meeting registration removed.

Fresh acknowledgements bridge registration-index lag too: before a newly confirmed registration first appears in indexed metadata, an older or empty registration list cannot invalidate its successful write. Once its UID has appeared, a later missing/replaced UID invalidates that registration's retained responses. Explicit successful removal always ends the registration immediately, even before its first indexed appearance.

For the personal feed, `my_rsvp: null` confirms no response, whereas absent `my_rsvp` means the prerequisite lookup was unavailable. The dashboard keeps unknown rows in All meetings but excludes them from response-specific membership and counts. Otherwise-valid local confirmations still bridge an enrichment outage; an outage alone does not invalidate a registration.

### Personal data reuse (#6983)

A page that shows the same personal data in several places, or a user who moves between pages, reuses one recent copy instead of asking again.

- **Pending actions.** Root `PendingActionsService.getPendingActions(projectSlug?, projectUid?, persona?)` shares one `GET /api/user/pending-actions` per scope (`''` for the Me lens, `<slug>|<uid>` for a project) for `PENDING_ACTIONS_CACHE_TTL_MS` (60 seconds). `persona` is sent but does not split the cache. A failed request emits `[]` and is not kept. `invalidate()` drops every scope; the writes that change what is pending call it on success: `VoteService.submitMyResponse`, `updateMyResponse` and `submitLinkResponse`, a current `MeetingRsvpService` RSVP, `InvitationService` accept and decline, `CommitteeService` `approveApplication` and `rejectApplication`, and a successful `MeetingSelfRemovalService.remove$()` (complete or partial). The five dashboards also call it before a forced refresh (`handleActionClick`, `handleVoteSubmitted`), so a refresh never reuses the cached list. The service resolves `HttpClient` and `UserService` lazily on the first browser fetch: those write services are injected by many components, and an eager dependency would make every one of their specs provide both.
- **Emails and identities.** `UserService.getUserEmails()` and `getIdentities()` each share one replay for `USER_PROFILE_DATA_CACHE_TTL_MS` (60 seconds), drop it on failure (a guarded `dropIfCurrent`, so a stale response cannot drop a newer request), and are cleared together by `clearProfileDataCaches()`. An email or identity write can change either list, so `refreshUserIdentities` (and therefore a successful `setPrimaryEmail`) clears both, and `rejectIdentity` and `verifyAndLinkEmail` clear both on failure as well as success. Consumers must not mutate the shared `EmailManagementData`.
- **Browser-only fetching.** The account settings email section, profile affiliations and the mentorship profile card fetch only in the browser and render their loading state on the server. These reads are credentialed, so Angular's HTTP transfer cache cannot hand a server-rendered copy to the browser (see [lens-system.md](./lens-system.md)); fetching on the server would only make the page ask twice. `PendingActionsService` returns `EMPTY` on the server for the same reason.
- **User change.** Every cache above is personal. `PendingActionsService` and `UserService` clear them when `UserService.meetingFeedIdentity` changes (login, logout, impersonation), so one user never sees another's cached copy.
- **Salesforce ID.** My Events no longer asks the browser to look up the user's Salesforce ID before enabling **New Letter Application** or **New Funding Application**. The server resolves it from the user's own token when a travel fund or visa letter request is submitted, and answers `422` with `SALESFORCE_ID_NOT_FOUND_ERROR` when it is missing. The dialogs then raise the keyed, sticky Contact Support toast (`MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY`) that the My Events page renders.

## 🧩 Component Integration

### Signal Consumption

```typescript
@Component({
  selector: 'lfx-user-profile',
  template: `
    @if (userService.authenticated()) {
      <div class="user-profile">
        <lfx-avatar [image]="userService.user()?.picture" [label]="userService.userDisplayName()" [shape]="'circle'"> </lfx-avatar>

        <div class="user-info">
          <h3>{{ userService.user()?.name }}</h3>
          <p>{{ userService.user()?.email }}</p>
        </div>
      </div>
    } @else {
      <div>Please log in</div>
    }
  `,
})
export class UserProfileComponent {
  public readonly userService = inject(UserService);
}
```

### Local Component State

```typescript
@Component({
  selector: 'lfx-project-list',
  template: `
    @if (loading()) {
      <div>Loading projects...</div>
    } @else if (error()) {
      <div class="error">{{ error() }}</div>
    } @else {
      <div class="project-grid">
        @for (project of filteredProjects(); track project.id) {
          <lfx-project-card [title]="project.name" [description]="project.description"> </lfx-project-card>
        }
      </div>
    }

    <lfx-button [label]="'Load More'" [loading]="loading()" (onClick)="loadMoreProjects()"> </lfx-button>
  `,
})
export class ProjectListComponent {
  private readonly projectService = inject(ProjectService);

  // Local state
  private readonly filterSignal = signal<string>('');

  // Service state
  public readonly projects = this.projectService.projects;
  public readonly loading = this.projectService.loading;
  public readonly error = this.projectService.error;

  // Computed state
  public readonly filteredProjects = computed(() => {
    const filter = this.filterSignal().toLowerCase();
    const projects = this.projects();

    if (!filter) return projects;

    return projects.filter((project) => project.name.toLowerCase().includes(filter) || project.description.toLowerCase().includes(filter));
  });

  // Actions
  public updateFilter(filter: string): void {
    this.filterSignal.set(filter);
  }

  public loadMoreProjects(): void {
    this.projectService.loadMoreProjects();
  }
}
```

## 🔄 Data Flow Patterns

### Unidirectional Data Flow

```text
User Action → Component Method → Service Action → Signal Update → UI Update
```

### Example Flow

1. User clicks "Load Projects" button
2. Component calls `projectService.loadProjects()`
3. Service sets `loading.set(true)`
4. Service makes HTTP request
5. On success: `projects.set(data)`, `loading.set(false)`
6. On error: `error.set(message)`, `loading.set(false)`
7. Components automatically re-render with new state

## 📡 Async State Management

### HTTP Requests with Signals

```typescript
@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);

  private readonly projectsSignal = signal<Project[]>([]);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  public readonly projects = this.projectsSignal.asReadonly();
  public readonly loading = this.loadingSignal.asReadonly();
  public readonly error = this.errorSignal.asReadonly();

  public async loadProjects(): Promise<void> {
    this.loadingSignal.set(true);
    this.errorSignal.set(null);

    try {
      const projects = await firstValueFrom(this.http.get<Project[]>('/api/projects'));
      this.projectsSignal.set(projects);
    } catch (error) {
      this.errorSignal.set('Failed to load projects');
      console.error('Error loading projects:', error);
    } finally {
      this.loadingSignal.set(false);
    }
  }
}
```

### Signal + RxJS Integration (when needed)

```typescript
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly dataSignal = signal<RealtimeData[]>([]);

  public readonly data = this.dataSignal.asReadonly();

  constructor() {
    // Use RxJS for complex async operations
    this.setupRealtimeConnection();
  }

  private setupRealtimeConnection(): void {
    const websocket$ = webSocket<RealtimeData>('ws://localhost:8080');

    websocket$
      .pipe(
        takeUntilDestroyed() // Angular 16+ pattern
      )
      .subscribe({
        next: (data) => {
          // Update signal from RxJS stream
          this.dataSignal.update((current) => [...current, data]);
        },
        error: (error) => {
          console.error('WebSocket error:', error);
        },
      });
  }
}
```

## 🎛 State Composition

### Combining Multiple Services

```typescript
@Component({
  selector: 'lfx-dashboard',
  template: `
    <div class="dashboard">
      @if (userService.authenticated()) {
        <div class="welcome">Welcome, {{ userService.user()?.name }}!</div>

        @if (projectService.loading()) {
          <div>Loading projects...</div>
        } @else {
          <div class="stats">
            <div>Total Projects: {{ projectService.projectCount() }}</div>
            <div>Active Projects: {{ projectService.activeProjectCount() }}</div>
          </div>
        }
      }
    </div>
  `,
})
export class DashboardComponent {
  public readonly userService = inject(UserService);
  public readonly projectService = inject(ProjectService);

  constructor() {
    // Load data when component initializes
    if (this.userService.authenticated()) {
      this.projectService.loadProjects();
    }
  }
}
```

## 🔧 Advanced Patterns

### Signal-to-RxJS State Bridges

Use `toObservable()` with lifecycle-managed RxJS subscriptions for state-changing work. Reserve `effect()` for simple logging/debugging, as required by the [frontend review checklist](../../reviews/frontend-checklist.md#5-no-effect-should-fix).

```typescript
import { inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

export class ComponentWithFilterSync {
  private readonly filterSignal = signal<string>('');
  private readonly projectService = inject(ProjectService);

  public constructor() {
    toObservable(this.filterSignal)
      .pipe(
        filter((value) => !!value),
        takeUntilDestroyed()
      )
      .subscribe((value) => this.projectService.filterProjects(value));
  }
}
```

### Cross-Component Communication

```typescript
// Event bus service for complex component communication
@Injectable({ providedIn: 'root' })
export class EventBusService {
  private readonly eventsSignal = signal<AppEvent[]>([]);

  public readonly events = this.eventsSignal.asReadonly();

  public emit(event: AppEvent): void {
    this.eventsSignal.update((events) => [...events, event]);
  }

  public clear(): void {
    this.eventsSignal.set([]);
  }
}
```

## 📊 Best Practices

1. **Keep signals simple**: Use signals for straightforward state, RxJS for complex async operations
2. **Use readonly signals**: Expose only readonly versions of signals from services
3. **Computed signals for derived data**: Always compute derived state instead of storing it
4. **Service-based state**: Keep state in services, not components
5. **Single responsibility**: Each service should manage one domain of state
6. **Error handling**: Always handle loading and error states
7. **Type safety**: Use proper TypeScript interfaces for all state
8. **Performance**: Use computed signals to avoid unnecessary recalculations

## Marketing OS asset-run handoff

An explicit `?mode=new` opens Sources for review, never a generation or a
questions-token consumption. Scalar prefill comes from the writer-gated durable
last-intake snapshot, this user's scoped same-visit inputs, then completed device-run
inputs, choosing the first present value per field before honestly labelled defaults.
An explicit blank wins over lower-priority values; each field labels its actual origin.
An unavailable history read is distinct from no history; denied access suppresses
private fallback and Start. Recorded blank fields remain blank. Project, effective
subject and explicit entry-mode changes cancel the previous reads and reset the form; SSR never
reads private browser history or starts a history request. Once Generate is accepted, its
entry-only mode is consumed with replaceUrl. Sources state stays latched for that visit;
the scoped internal URL clear does not reset or cancel the attempt. Reload restores saved
questions or polls the accepted writing attempt, never issuing another Generate. Back, catalog tiles and
dependency links clear this entry-only mode instead of transferring it to another agent.

Edit exposes the registered intake controls in place. Start alone prepares or
submits a fresh run, resolving dependency documents again, and removes fresh mode
from the asset handoff URL. Sources stay read-only above research/questions once
started. Dependency blockers and recovery controls remain visible with the editor collapsed.
Fresh sessions never reset document-history numbering: envelope identity is retained separately,
while local history stays monotonic; regenerate-via-generate intakes still send priorVersion.
Uploaded payloads are reused only from an owned same-visit draft when no shared snapshot exists.
The shared scalar/count DTO cannot bind local bytes to a recorded run, so equal values/counts
never establish upload provenance; a shared snapshot requires reattachment or explicit omission.
The same-visit cache outlives successful attempt cleanup, not an application reload. Missing
source counts require reattachment or an explicit choice to continue without them,
never a false kept-file claim. No uploaded content is added to browser persistence.
The explicit omission action is PROVISIONAL pending design sign-off, alongside the Family row Run affordance.

The run route owns living-asset intake, the research/writing feed and questions,
not the result or a feedback form. Direct no-answers runs, questions runs and
restored accepted attempts stay there through checking and receipt-less readiness.
Only the private attempt's exact stored-revision receipt lands with `revision=`;
recorded terminal failures open the document page's failed run card. Navigation
recovery retries only its saved destination, never Generate or answers. An active-conflict handoff restores its scoped request before opening the guard, so a successful recheck can follow that request's exact receipt. A recheck timeout or non-transient read error clears running/navigation flags and returns to the editable intake without another automatic start.
A partial Guild stream cannot distinguish writing from another research/questions
round; model starts or completions alone never authorize a landing. The producer
can label no-questions writing retroactively once an unambiguous finalize confirms
it. Agent writing markers remain a contract follow-up in marketing-os-agents'
[self-serve follow-ups](https://github.com/linuxfoundation/marketing-os-agents/blob/main/docs/self-serve-follow-ups.md).

**The server is the only run-state authority on every shared surface.** Browser attempts
are recovery hints, never evidence that a run is writing, waiting or complete. First
observation gates the page behind one neutral, layout-shaped skeleton; no intake,
old document or local questions appear first. Recorded state wins on open, focus and
visibility return. A private questions block can continue only for the matching server
run/questions turn; a `questions` row that omits its block (a reader the BFF could not
verify, or a non-writer poll) keeps the held block, and only a visible newer round or
another recorded state retires it (`mktgRunHoldsQuestions`). Capability-only agents without a document-run contract are not
promoted into public run-state evidence. Documents labels use only the recorded state. The shared
visibility poller pauses hidden work, re-reads on focus and keeps live lists/documents
fresh while idle as well as running. Selected closed-run detail requests carry the
opaque `run` query so a discarded/superseded marker can render safe navigation copy
instead of a blank page. No browser cache or actor identifier substitutes for server facts.

`MktgRunProgressComponent` owns living-document public detail/body reads and their
one retry policy: uniform jitter in [base, min(cap, base·2^n)] (AWS "Full Jitter" offset to a floor at the reader's
base interval, by the operator's ruling; cf. Google Cloud truncated exponential backoff), that never stops (a denied read is latched instead). The document view consumes its read cycles headlessly for living runs: only the
failed card renders there, and an active `?run=` replaces to the run page. The
run page owns one asset heading, one status line and the progress steps. A server-observed discarded/superseded marker cancels the document receiver matching private stream; late results cannot replace that closed view.
One-off receivers keep their generating presentation and use the same visible/focus lifetime for reads. A living run-page `?run=` reader always measures public progress, including when a matching private attempt exists. Public landing opens the current
document without selecting or claiming an exact revision: completed runs leave
`runs[]` without a public completion receipt. Public kit questions carrying a writer-visible `pendingQuestions` block reuse the
shared questions UI. The route shows a neutral `lfx-mktg-skeleton` until the first server read,
never an intake-form flash. Recorded state wins over private recovery on load,
focus and visibility return; questions are reconciled every ten seconds without
resetting unsent edits. A private block uses its owner-token continuation only
while the server still reports that questions turn, never also
posting publicly. LinkedIn pending recovery uses the same headless observer
before restoring its creator-only questions; writing or a stored revision opens
its document instead. Other writers submit
`project`, `questionsId` and answers to `/api/mktg-agents/runs/:runId/answers`
without any session capability. An accepted answer resumes public progress;
403 retains a reason-bearing waiting notice without retries. A scoped 409
`MKTG_RUN_ANSWERED` retires the submitted questions block, shows the server's
safe display name (or Someone on your team), resumes writing progress without
resending, and keeps the sent draft read-only under the notice (`locked` questions block: every
box disabled, no Send, the stepper still browsable) until a newer block, another run or leaving.
The same conflict learnt at read time, from a poll that shows the held block moved to writing,
storing or completed while this browser's own send is not open, is heard the same way when the
form was typed (an answer differs, trimmed, from what it opened with): the notice names nobody
("Someone on your team"), or "another window" when this profile's stored attempt shows the block
answered there (the sibling window's accepted send reaches shared storage, never this window's
memory copy, so the attempt store reads storage for that look, and the save that retires the held
block carries the stored answered round forward rather than erasing it), and the typed draft stays
below; an untouched form moves on to Writing quietly. While either form's own send is open, a poll
changes nothing: the server claims the block before it replies, so the reply, or its 409, settles
it. A poll that finds the run already completed (or absent from a complete, non-unavailable read
that lists runs) says "the asset is ready" instead of "the agent is writing"; a line heard while
writing says the same once the document view sees its run landed, since a line must be true when
read, and the document view scopes the remembered line as the reader does: gone once the run closed
without landing (failed, discarded, superseded), once it asks a newer round, or once the page
follows another run, which means a `run=` selection naming one or a genuinely newer run (still
active, or started after the notice's); an older or failed row in the history is not one, and the
run page likewise makes the run it follows the remembered one. The
notice travels with the kept block (`MktgRunAnsweredNotice.kept`): the progress
reader draws the block directly under its line on both pages, and the document the run landed on
shows the same line with the draft beside the produced revision. One notice text builder serves
both paths and both forms, public and private. Identifier-like names are not echoed. A genuinely new server questions
block remains answerable; other 409/412 responses refresh the current row. The waiting state
checks on its own (`MKTG_RUN_POLL.questionsIntervalMs`), on the run page and on the document card
alike, and keeps a held block through polls that omit it. The run page, the document card and view, the Documents
list and the comments panel offer no Refresh button and no re-read Retry (the run-again Retry, which starts a new
attempt, stays), and neither do the Kit home, the Family page and its details, the framework's Downstream panel, the
rebuild progress panel, the run page's dependency check and the LinkedIn first load. A connection failure is one
behaviour everywhere: (A) on an open page, the one grey `role="status"` line in the spot being checked, the loaded
content still usable; (B) on a screen opened while the server cannot be reached, the same line over the loading
skeleton. Only a FINAL refusal (400, 404…) is a red `role="alert"` one-liner that names what is not available
(`MKTG_NOT_AVAILABLE_TEXT`), with no Retry. A refused access names the access needed instead on the page-level reads
only: the Documents list, the document view and run progress on a 401/403, the Kit and Family pages on a 403 (a 401
there shows the Kit's not-available line), and the LinkedIn first load as its no-access state on either; family
details, Downstream and the dependency check show their not-available line for any final refusal, a 401/403 included. A failed user ACTION may still offer "Try
again": a new export, a run, and a rebuild start that could not reach the server. One-shot reads (family details,
Downstream, the dependency check, the LinkedIn first load) keep trying through `readUntilReachable`, which runs the
read on the shared poller and completes on the first good read; the rebuild chain keeps its own sequential loop and
borrows the poller's backoff and wakes (`pollBackoffDelayMs`, `pollWake`), and a step deadline that passes during an
outage waits for the next good read. On the button-free surfaces a failed
or partial read shows one plain line (`MKTG_POLL_RETRYING_TEXT`) while the shared visibility poller
(`createVisibilityPoll`) retries with uniform jitter in [base, min(cap, base·2^n)] (cap `MKTG_POLL_MAX_BACKOFF_MS`),
pausing while the tab is hidden and reading at once on tab return, window focus or reconnect; a 401/403 is a plain
line whose scope the reader latches (the poller's wakes get `EMPTY` for it) — the run progress reader, the agent-run
persistence watch, the comments service, the Documents list and detail and the document view's stored-report read
all do; the Kit and Family pages poll at `MKTG_RUN_POLL.intervalMs`, back off to the same cap while the read fails
(`MktgKitService.retrying`) and the Kit service latches only a 403 — and any other final failure is a plain line. Successful Send resumes normal polling. One-off answers remain creator-only.
Catalog/intakes own membership/routing.
Framework, kit and boilerplates renderers, exports and dependency sidecars stay
on the document view. Revision workflows, not the retired inline feedback form,
own changes; the existing asset-store current pointer remains authoritative.
The Markdown-era README outcome note was dropped with the Markdown result
surface; it was not moved to About. Source/gap information in asset views remains.

The BFF records a private session-keyed start before acknowledging generation.
Documents reads require the resolved project's writer grant and reconcile those
starts through each agent's schema/hash-validated result path. Public progress
contains an opaque run id, never a Guild session, owner token or starter identity.
A persistence receipt names the exact recorded revision. Turn identity, not a
resettable envelope version, renews an attempt; retries preserve its original
Started date and poll the same session without starting generation. Only a
successful Guild lookup can spend the writing deadline; unresolved questions
pause it. A refusal or a completed idle agent runtime with no valid asset fails
immediately, with its reply rendered as plain text. Reasoning MIME is excluded
before activity, questions, envelope or reply extraction. No new worker, bucket
or atomic-write guarantee is introduced; concurrent completion keeps the
existing revision writer's CAS publication and current-pointer semantics.

Client drafts and pending attempts are subject/project/agent-bound, including a
draft saved before the first POST and the acknowledged answers block saved before
polling. A failed answers poll resumes that bookkeeping; it never repeats the
answers POST. A failed navigation retries its saved destination only. Project or
effective-user changes cancel the handoff and clear displayed progress. Public
selected-run ids travel from Started-run links through the asset view to Retry,
so two failed sessions of one living document cannot share a retry target.

Initial navigation discovers runs of all ages. Timer reads are bounded; private
coverage is materialized into validated public rows, never serialized as skipped
ids or counts. Window-skipped unfinished snapshots are last-known and unavailable.
Clients retain missing same-scope rows while unavailable and keep checking on the
capped jittered backoff, with no stop and no manual refresh; a healthy read resets
it. One stale row can make the project's progress unknown and retain another
completed run's last-known row until a healthy read. Known stored-current metadata is not changed.
Transient reads retain the last same-scope asset/list with a warning; auth,
permission and scope changes fail closed. A first run can have zero revisions and
progress only. Other browsers can read writer-authorized progress, not creator
session capabilities. A restored owned attempt can check questions without another
POST; missing memory-only files require reattachment and explicit Generate.

A stored-revision count or newest write is not an approved-current selection.
Generation receipts identify the produced revision; they do not move an approval
pointer. Client `document`/`persisted` events carry the selected outcome's explicit
location (or `null` until its receipt arrives) and accepted attempt. Cached history
order never selects a handoff revision; receipt-less recovery retains that attempt's
session, capability and prior-version hint, not a newer cached run's. The asset-store item's single approved-current pointer and its chip/state
are the authority for current status, never a separate run/list-derived flag.

## Asset comment client

`MktgDocumentCommentsService` owns one selected document revision's comment list.
The view selects its project/agent/document/revision scope and clears selection
on departure. Instantiating the client or reopening a stored view never POSTs.
Readonly signals distinguish loading, measured empty, load failure and save
failure. A transient same-scope refresh retains the last measured list; access
denials clear it. Effective-subject/project changes immediately hide old data
and cancel outstanding requests. Scope generations reject a deferred old action
even after navigating away and back to the same revision. A successful add
cancels a pre-save GET so it cannot overwrite the acknowledged snapshot.

The client retains each field's browser-memory form and opaque request ID across
tab-host destruction, keyed by effective viewer and document revision; changing
that scope discards old drafts. The composer handles explicit save retries. The
client never automatically retries a POST or invents an ID.
Comment forms are memory-only and all HTTP is browser-gated; no sources,
sessions, attribution IDs or agent handles are added to the comment request.
Redraft recovery separately retains its opaque send nonce after the 24-hour
capability TTL. Expired session capabilities are removed; a read-only, creator-bound
ledger check is required before automatic cleanup, which is allowed only for a
completed/failed (including released) send. Unknown/non-terminal state and failed
reconciliation retain the frozen IDs; restoring a view never POSTs.

The framework document view adds data-keyed comment controls inside the existing
field wrappers. Stored JSON order owns array anchors, not a goal's business ID.
Stored Brand Kits opt into string passage pins in their screen chapters (never SVG
bytes, generated sample text or the printed book). The BFF captures passage text
from the immutable stored key for `brand_kit_revise_form`; the browser sends only
that key and comment. Boilerplates pin each original `bp[index].t` length and send
the selected asset's comments through the same redraft flow. FAQ pins each answer
at `faq[g][1][q][1]`, including null answers, both in its group and on the Needs an
answer tab. An answer supplied in a comment is published by the agent as Notes;
the next revision's content determines which questions still need an answer.
Framework, Kit, Boilerplates and FAQ keep Comments, Revisions and About together in the right-hand column
at 1280px and 1440px; at 390px the details follow the asset below. The main layout's
800px host-container threshold and each asset's inner container grids remain intact.
The side panel uses one empty-comments instruction (Send and its reason appear only with open comments after a successful read), revision labels limited to version/state/date plus the Current pill, hover/focus Make current help rather than a footnote, and About rows for Agent and Stored only.
Run previews and legacy/unreadable assets do not opt in. Shared labels name palette entries, voice attributes,
boilerplate lengths and FAQ group/question positions identically in pins and the panel.
The controls appear on hover/focus, and stay visible on hover-less devices; threads
and a wrapper-based composer pin beneath their field. Disabled hosts have no
layout box; the extra hover groups use display:contents until controls are shown.
Inner grids respond to each asset's own container rather than viewport width;
Framework and Kit containment is screen-only to preserve print positioning.
The shared contract-specific label util gives pins and the panel the same human
field caption, including original array position and goal/audience title. Closing
a composer restores its Comment button's focus; successful adds announce politely.
An in-flight comment save outlives its field/tab host; the retained per-field form
and nonce survive that host's replacement. A matching ACK clears only its submitted
text, never newer edits made while that response was pending.
The Comments panel shows only read errors; save errors belong to the composer.
The Comments panel owns
selection/lifetime and lists the same server threads beside revision history.
A shared thread component renders author/date/field/status as text only. Form
validation uses the shared text cap; failed saves retain text and the opaque
request ID, while changed text or a revision change starts a different draft.
No source report fields or print surfaces are made editable. Send freezes the
selected open IDs/nonce in subject-and-revision-bound private TTL recovery before
POST. Unknown ACK restoration never auto-submits; retry reuses that exact intent.
Only primary BFF allow-listed answers clear unaccepted intent: 400 VALIDATION_ERROR,
404 NOT_FOUND, or 409 MKTG_REDRAFT_COMMENTS_BUSY / MKTG_RUN_ACTIVE / MKTG_REDRAFT_REQUEST_FAILED.
A 409 whose validated body names the run that holds the document is not an error
but one `elsewhere` event: "<name> already sent these — the agent is redrafting."
for MKTG_REDRAFT_COMMENTS_BUSY ("You already sent these…" for the viewer's own
send in another window), and the starter and start time for MKTG_RUN_ACTIVE. The
panel shows the line and the document page repeats it as a toast and opens that
run on its run page (the guard's "Open it" navigation); a send with no recorded
run yet only shows the line. An unvalidated body names nobody and stays the plain
"not accepted" rejection.
Other 4xx, code-less 5xx and transport failures retain the nonce and permit creator
release. Post-session server failures are always uncertain, not definitive 4xx. The ACK supplies the authoritative stored
prior version for polling and exact version comparison, not legacy display metadata.
Known ACKs use the existing run observer and bounded receipt retry, without fake
intake answers, another poller, or a Generate fallback. Only the exact scoped new
Draft receipt lands; approved current is not inferred or changed. Landing preserves
the reader's tab, with the submitted kit passage's registered chapter taking
precedence when it differs. That chapter is UI-only context, frozen for the send;
it is not added to revise requests or persistence receipts. A 409 on an explicit
release means the start is still active. Release is offered only for an unaccepted
intent whose response proved uncertainty, transport failure or expiry; accepted
attempts offer re-observe Retry instead. An unknown release is idempotent success
with no ledger write. Identity/navigation cancellation hides stale feeds. Disabled
Send controls explain missing source, empty/over-cap comments or unread state; counts
appear only after successful reads, and run messages use a persistent live region.
Description idrefs bind declaratively through the shared button wrapper, with a
CDK-generated per-instance reason id. The feed starts only after an accepted
attempt or nonempty activity, never merely because a primary POST is pending.
