// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, linkedSignal, makeStateKey, PLATFORM_ID, signal, Signal, TransferState } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, isPlatformBrowser, NgClass } from '@angular/common';
import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { PopoverModule } from 'primeng/popover';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import { ToastMessageComponent } from '@components/toast-message/toast-message.component';
import {
  Committee,
  CommitteeInvite,
  CommitteeMember,
  CommitteePermissionLevel,
  CommitteeTab,
  CommitteeUser,
  getCommitteeCategorySeverity,
  MembershipTagDisplay,
  PollStatus,
  TagSeverity,
} from '@lfx-one/shared';
import {
  AcceptInviteOrganizationDialogData,
  AcceptInviteOrganizationDialogResult,
  CommitteeEngagementResponse,
  CommitteeEngagementWindow,
  CommitteeJoinApplication,
  CommitteeOrganizationReference,
  GroupEditLink,
  GroupsIOMailingList,
  Meeting,
  PendingInvitation,
  ProjectContext,
  Survey,
  TabConfigEntry,
  Vote,
} from '@lfx-one/shared/interfaces';
import {
  COMMITTEE_BACK_PATHS,
  COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW,
  COMMITTEE_MEMBER_DATA_ISSUES_FLAG,
  COMMITTEE_VALID_TABS,
  VOTE_INVITATION_COUNT_REFRESH_MS,
  WG_ENGAGEMENT_METRICS_FLAG,
} from '@lfx-one/shared/constants';
import {
  canManageCommitteeMembers,
  canViewCommitteeRoster,
  committeeRequiresOrganization,
  committeeRouteIdMatches,
  findPendingInvitationForCommittee,
  getGroupCommands,
  getGroupEditLink,
  hasMeetingEnded,
  invitationRequiresOrganization,
} from '@lfx-one/shared/utils';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { CommitteeService } from '@services/committee.service';
import { CommitteeJoinApplicationSessionService } from '@services/committee-join-application-session.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { InvitationAcceptFlowService } from '@services/invitation-accept-flow.service';
import { InvitationService } from '@services/invitation.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { resolveEntityWriteSlug } from '@shared/utils/write-access.util';
import { DocumentService } from '@services/document.service';
import { SurveyService } from '@services/survey.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { CategoryAvatarColorPipe } from '@pipes/category-avatar-color.pipe';
import { InitialsPipe } from '@pipes/initials.pipe';
import { InvitationSubtextPipe } from '@pipes/invitation-subtext.pipe';
import { JoinModeLabelPipe } from '@pipes/join-mode-label.pipe';
import { CharterDialogComponent } from '../components/charter-dialog/charter-dialog.component';
import { DescriptionDialogComponent } from '../components/description-dialog/description-dialog.component';
import { MessageService } from 'primeng/api';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  firstValueFrom,
  map,
  merge,
  Observable,
  of,
  startWith,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';
import { committeeJoinErrorMessage, committeeLeaveErrorMessage, getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { syncEntityProjectContext } from '@shared/utils/entity-project-context.util';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { restoreMeLensOnBrowserBack } from '@shared/utils/restore-me-lens.util';
import { JoinApplicationDialogResult } from '@lfx-one/shared/interfaces';
import { AcceptInviteOrganizationDialogComponent } from '@components/accept-invite-organization-dialog/accept-invite-organization-dialog.component';
import { JoinApplicationDialogComponent } from '../components/join-application-dialog/join-application-dialog.component';

import { CommitteeAboutComponent } from '../components/committee-about/committee-about.component';
import { CommitteeChannelsCardComponent } from '../components/committee-channels-card/committee-channels-card.component';
import { CommitteeDocumentsComponent } from '../components/committee-documents/committee-documents.component';
import { CommitteeMeetingsComponent } from '../components/committee-meetings/committee-meetings.component';
import { CommitteeMembersComponent } from '../components/committee-members/committee-members.component';
import { CommitteeOverviewComponent } from '../components/committee-overview/committee-overview.component';
import { CommitteeSettingsTabComponent } from '../components/committee-settings-tab/committee-settings-tab.component';
import { CommitteeSurveysComponent } from '../components/committee-surveys/committee-surveys.component';
import { CommitteeVotesComponent } from '../components/committee-votes/committee-votes.component';

/** Window before a declined invite is actually sent upstream, during which the user can undo. */
const INVITE_DECLINE_UNDO_MS = 5000;

/** Dedicated toast key so the inline undo template renders only for this component's decline toast. */
const INVITE_TOAST_KEY = 'committee-view-invite';

/**
 * Bounded retry window for an authorization denial on the *initial* committee read, sized to
 * absorb the FGA propagation lag after an invite accept. Same 400 ms cadence as
 * `refreshCommitteeAfterMembershipChange`, fewer attempts because nothing is on screen yet and a
 * genuine denial is waiting behind it. Counts retries after the immediate first read, so the
 * worst-case added delay is ATTEMPTS * INTERVAL — keep that product at or under 1.5 s.
 */
const ACCESS_RETRY_ATTEMPTS = 3;
const ACCESS_RETRY_INTERVAL_MS = 400;

const ROLE_DESCRIPTIONS: Record<string, string> = {
  Chair: 'Leads the group and facilitates decisions',
  'Vice Chair': 'Supports the Chair; acts in their absence',
  Lead: 'Leads the technical direction of the group',
  Secretary: 'Manages group records and communications',
  Treasurer: 'Oversees group finances and reporting',
  Director: 'Serves on the governing board',
  'TAC/TOC Representative': 'Represents the group on the advisory council',
  'Developer Seat': 'Represents the developer community in governance',
  'LF Staff': 'Linux Foundation staff supporting the group',
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function buildTooltipHtml(title: string, bullets: string[]): string {
  const items = bullets.map((b) => `<div class="flex gap-1"><span>•</span><span>${b}</span></div>`).join('');
  return `<div><strong>${escapeHtml(title)}</strong><div class="flex flex-col gap-0.5 pl-2 mt-1">${items}</div></div>`;
}

@Component({
  selector: 'lfx-committee-view',
  imports: [
    ButtonComponent,
    CardComponent,
    MessageComponent,
    TagComponent,
    RouteLoadingComponent,
    ToastMessageComponent,
    DatePipe,
    NgClass,
    PopoverModule,
    SkeletonModule,
    ToastModule,
    TooltipModule,
    CategoryAvatarColorPipe,
    InitialsPipe,
    InvitationSubtextPipe,
    JoinModeLabelPipe,
    CommitteeAboutComponent,
    CommitteeChannelsCardComponent,
    CommitteeDocumentsComponent,
    CommitteeMeetingsComponent,
    CommitteeMembersComponent,
    CommitteeOverviewComponent,
    CommitteeSettingsTabComponent,
    CommitteeSurveysComponent,
    CommitteeVotesComponent,
  ],
  providers: [DialogService],
  templateUrl: './committee-view.component.html',
  styleUrl: './committee-view.component.scss',
})
export class CommitteeViewComponent {
  // -- Injections --
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly committeeService = inject(CommitteeService);
  private readonly mailingListService = inject(MailingListService);
  private readonly meetingService = inject(MeetingService);
  private readonly composer = inject(MeetingComposerService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly userService = inject(UserService);
  private readonly lensService = inject(LensService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly surveyService = inject(SurveyService);
  private readonly voteService = inject(VoteService);
  private readonly documentService = inject(DocumentService);
  private readonly invitationService = inject(InvitationService);
  private readonly joinApplicationSession = inject(CommitteeJoinApplicationSessionService);
  private readonly invitationAcceptFlow = inject(InvitationAcceptFlowService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly transferState = inject(TransferState);

  private readonly navBackLabel: string | null = this.router.getCurrentNavigation()?.extras?.state?.['backLabel'] ?? null;
  /**
   * True when the user arrived from a Me Lens list — My Groups (table anchor and card grid link) or the
   * Surveys and Votes group links — used to show a context-transition notice.
   * Reads an explicit `fromMeLens` boolean from navigation state rather inferring it from the display label, so renaming the label
   * can never silently suppress the notice (addresses GH review on coupling to a label literal).
   */
  protected readonly fromMeLens: boolean = this.router.getCurrentNavigation()?.extras?.state?.['fromMeLens'] === true;
  /**
   * List route the back button and browser back return to. Set by the page that linked here (e.g. `/surveys`)
   * through navigation state; anything outside `COMMITTEE_BACK_PATHS` falls back to the Groups list.
   */
  protected readonly backPath: string = this.resolveBackPath(this.router.getCurrentNavigation()?.extras?.state?.['backPath']);
  // The foundation or project a meetings list was scoped to, so Back restores it even after the group page switched to a sub-project.
  private readonly backProject: string | null = this.resolveBackProject(this.router.getCurrentNavigation()?.extras?.state?.['backProject']);
  private readonly backLens: 'foundation' | 'project' | null = this.resolveBackLens(this.router.getCurrentNavigation()?.extras?.state?.['backLens']);

  // Set when a server-side read is denied and the terminal decision is left to the client. Only
  // one read is ever in flight (switchMap), so a plain field is enough.
  private deferredToClient = false;

  // Carries the server's 403 across the hydration boundary: the browser boots a *new* component
  // instance, so a plain field (like `deferredToClient` above) doesn't survive to tell the
  // client's first read that the server was denied. Without this, a client-side 200 that still
  // lacks `my_role` looks identical to an ordinary visitor's read and never starts the membership
  // catch-up poll (Copilot).
  private readonly ssrDeniedCommitteeKey = makeStateKey<string>('committee-view-ssr-denied-committee-uid');

  public meetingsTimeFilter = signal<'upcoming' | 'past'>('upcoming');

  private readonly committeeId: Signal<string | null> = this.initCommitteeId();
  // Reactive so it updates when navigating to another committee with a different ?tab=.
  private readonly initialTab: Signal<CommitteeTab | null> = this.initInitialTab();

  // -- Writable signals --
  public loading = signal<boolean>(true);
  // Tracks any in-flight committee fetch (initial OR silent refresh). Distinct from
  // `loading`, which only gates the full-page spinner on the initial fetch.
  public committeeRefreshing = signal<boolean>(false);
  public error = signal<boolean>(false);
  public errorType = signal<'not-found' | 'access-denied' | 'server-error' | null>(null);
  // True while an initial-load denial is being retried. The denial is provisional until the
  // window is exhausted, so the view shows "finalizing access" rather than the error state.
  public accessFinalizing = signal<boolean>(false);
  public refresh = signal(0);
  // Consumed once by readCommitteeToleratingPropagation's next read, then reset — set via
  // refreshCommittee({ skipCache: true })/refreshMembers({ skipCache: true }) when a caller needs a
  // guaranteed-fresh committee payload (role/voting fields) rather than a 10s-cached hit, e.g. after
  // a reverse mailing-list sync changes committee membership (copilot, #4911 review).
  private skipCacheOnNextRefresh = signal(false);
  private readonly projectWriterRetry = signal(0);
  public membersRefresh = signal(0);
  public membersLoading = signal<boolean>(true);
  public readonly membersError = signal(false);
  private readonly membersLoadedFor = signal<string | null>(null);
  public readonly membersReady = computed(
    () =>
      !this.membersLoading() &&
      !this.membersError() &&
      !!this.committeeId() &&
      this.membersLoadedFor() === this.committee()?.uid &&
      committeeRouteIdMatches(this.committeeId(), this.committee()) &&
      canViewCommitteeRoster(this.committee())
  );
  public invitesLoading = signal<boolean>(true);
  public applicationsLoading = signal<boolean>(true);
  // Votes and surveys are pre-fetched here so the tab badge counts are available before the user
  // first opens those tabs. votesRefresh/surveysRefresh increment to trigger a re-fetch (e.g.
  // after a delete from the child component).
  public votesLoading = signal<boolean>(true);
  public surveysLoading = signal<boolean>(true);
  private readonly votesRefresh = signal(0);
  private readonly surveysRefresh = signal(0);
  // Documents are only counted (not fetched) so the tab badge is available before the tab is opened;
  // the tab itself loads the rows when it is. documentsRefresh re-counts after a document is added.
  public documentCountLoading = signal<boolean>(true);
  private readonly documentsRefresh = signal(0);
  // Set by the invitation-count poll before it bumps votesRefresh (GH-4078) and consumed by the next
  // initVotes fetch, which then runs silently: no badge-hiding votesLoading, no error toast, and a
  // failure keeps the current rows instead of emptying the Votes tab.
  private votesRefreshSilent = false;
  // Committee whose fetch produced the current rawVotes(), so a failed silent poll only keeps rows it owns.
  private votesCommitteeUid: string | undefined;
  // Confirmed deadline from committee-votes' voteExtended output, held until rawVotes() reflects a
  // deadline at least as new (self-healing, mirrors votes-table's own extendedDeadlines overlay) — this
  // must live here rather than in CommitteeVotesComponent because @switch destroys that component on
  // every tab switch, which previously dropped the override and let the stale pre-extension deadline
  // reappear once the user returned to the Votes tab (per @audigregorie, GH-3823 review).
  private readonly extendedVoteOverrides = signal<Map<string, Pick<Vote, 'end_time' | 'end_time_timezone'>>>(new Map());
  // Confirmed `ended` status from committee-votes' voteClosed output, held for the same reason as extendedVoteOverrides and
  // dropped once rawVotes() reports the vote as no longer active.
  private readonly closedVoteOverrides = signal<Map<string, Pick<Vote, 'status' | 'early_end_time'>>>(new Map());
  public joiningOrLeaving = signal(false);
  // Blocks the join/apply CTA while the org-prefetch is running and while the dialog
  // is open (signal stays true until .finally() resolves when the dialog closes) so a
  // second tap can't open a parallel resolveCurrentEmployer() + dialog pair.
  protected readonly resolvingOrg = signal(false);
  // Engagement rollup (LFXV2-1705): shared window state so the Members table and the Overview
  // summary stay in sync across tab switches (tab panels unmount in the @switch below).
  // linkedSignal, not signal: resets to the default window whenever committeeId() changes, the same
  // way the adjacent activeTab linkedSignal resets per-committee state — otherwise Angular's reuse
  // of this component instance across /groups/:id navigations would carry the previous committee's
  // window selection (e.g. 'ytd') into a different committee's first render.
  public engagementWindow = linkedSignal<{ id: string | null }, CommitteeEngagementWindow>({
    source: () => ({ id: this.committeeId() }),
    computation: (source, previous) => {
      if (previous && previous.source.id === source.id) {
        return previous.value;
      }
      return COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW;
    },
  });
  // Starts true, not false: toObservable's effect that drives initEngagement's pipeline runs
  // asynchronously, so a false initial value would let the first render (and any render during a
  // committee-navigation gap) fall through the loading check and either show the "unavailable"
  // state or a stale previous committee's engagement() before the pipeline's first tick sets this.
  // Matches every sibling loader in this file/committee-overview.component.ts (membersLoading,
  // documentsLoading, etc.), all of which start true for the same reason (Cursor Bugbot, LFXV2-1705).
  public engagementLoading = signal<boolean>(true);

  // -- Computed / toSignal --
  public committee: Signal<Committee | null> = this.initializeCommittee();
  public members: Signal<CommitteeMember[]> = this.initializeMembers();
  /** Feature flag: member data-issue UI (ops#2098). Defaults false; off means no banner, tags, filter or count request. */
  public readonly memberDataIssuesEnabled: Signal<boolean> = this.featureFlagService.getBooleanFlag(COMMITTEE_MEMBER_DATA_ISSUES_FLAG, false);
  /** Members committee-service flags with a data issue (ops#2098); writers only, 0 until the backend ships. */
  public memberDataIssueCount: Signal<number> = this.initializeMemberDataIssueCount();
  /** Set by the data-issue banner link; the Members tab applies its "Needs attention" filter and clears it. */
  public applyNeedsAttentionFilter = signal(false);
  public memberDataIssueBannerText: Signal<string> = computed(() => {
    const count = this.memberDataIssueCount();
    return `${count === 1 ? '1 member needs' : `${count} members need`} attention — their details don't meet this group's rules.`;
  });
  // Pending invites share the members refresh trigger so adding/revoking refreshes both.
  public invites: Signal<CommitteeInvite[]> = this.initializeInvites();
  public applications: Signal<CommitteeJoinApplication[]> = this.initializeApplications();
  // Pre-fetched so tab badge counts are available before the user visits each tab. The child
  // components receive these as inputs and emit refresh outputs to trigger re-fetches here.
  private readonly rawVotes: Signal<Vote[]> = this.initVotes();
  // Overlays extendedVoteOverrides onto rawVotes so the extension survives committee-votes being
  // destroyed/recreated on tab switches (per @audigregorie, GH-3823 review).
  public votes: Signal<Vote[]> = computed(() => {
    const overrides = this.extendedVoteOverrides();
    const closed = this.closedVoteOverrides();
    if (overrides.size === 0 && closed.size === 0) return this.rawVotes();
    return this.rawVotes().map((vote) => {
      const override = overrides.get(vote.uid);
      const closedOverride = closed.get(vote.uid);
      return override || closedOverride ? { ...vote, ...override, ...closedOverride } : vote;
    });
  });
  public surveys: Signal<Survey[]> = this.initSurveys();
  public documentCount: Signal<number | null> = this.initDocumentCount();
  // Feature flag: engagement metrics UI (LFXV2-1705). Defaults false, so SSR and an unreachable
  // LaunchDarkly both fail closed — flag off means zero engagement UI and zero engagement fetches.
  public readonly engagementMetricsEnabled: Signal<boolean> = this.featureFlagService.getBooleanFlag(WG_ENGAGEMENT_METRICS_FLAG, false);
  public engagement: Signal<CommitteeEngagementResponse | null> = this.initEngagement();

  // Membership identity comes from server-enriched fields on the committee record,
  // resolved via the username-tagged membership query so visibility doesn't depend
  // on the caller's authenticated email matching their member row.
  public myRole: Signal<string | null> = computed(() => this.committee()?.my_role ?? null);
  public myMemberUid: Signal<string | null> = computed(() => this.committee()?.my_member_uid ?? null);
  // Track the committee request itself (initial + silent refresh) so the join/leave CTA
  // doesn't flash the wrong state in the window between a join action and the refreshed
  // committee response carrying the new my_role.
  public myRoleLoading: Signal<boolean> = computed(() => this.loading() || this.committeeRefreshing());
  public isVisitor: Signal<boolean> = computed(() => this.myRole() === null && !this.myRoleLoading());
  /**
   * Role-only visitor check for privacy-gated inputs (Email column, votes/surveys fetch,
   * channels card, About tab). Deliberately excludes `myRoleLoading()` so the boundary is
   * based solely on known role state and cannot fail open during a silent refresh when
   * `committeeRefreshing()` is true. Also excludes `canReview()` so auditors (committee#auditor)
   * are not treated as visitors and retain access to private mailing lists and the Email column.
   * Before the initial data arrives (myRole() === null), this correctly fails closed —
   * privacy-gated UI stays in visitor mode until a non-null role is confirmed.
   */
  public isVisitorForPrivacy: Signal<boolean> = computed(() => this.myRole() === null && !this.canEdit() && !this.canReview());
  /** True when the visitor submitted an application for the current committee this session. */
  public hasPendingApplication: Signal<boolean> = computed(() => {
    const uid = this.committee()?.uid;
    return !!uid && this.joinApplicationSession.pendingCommitteeUids().has(uid);
  });

  // Pending invitation for THIS committee, surfaced from the shared cross-surface cache so a user
  // landing on a group they were invited to can accept/decline right here. Excludes invites already
  // resolved this session, and is suppressed once the user is a member (my_role populated).
  public readonly inviteToastKey = INVITE_TOAST_KEY;
  public pendingInvitation: Signal<PendingInvitation | null> = computed(() => {
    const committee = this.committee();
    if (!committee?.uid || !this.isVisitor()) {
      return null;
    }
    return findPendingInvitationForCommittee(this.invitationService.pendingInvitations(), this.invitationService.resolvedInviteUids(), committee.uid);
  });

  // When the committee 403s and committee() is null, pendingInvitation() returns null because it
  // requires committee.uid. This signal resolves the same invite using the route :id directly so
  // the error state can surface the accept flow without a loaded committee record.
  public pendingInvitationFromRoute: Signal<PendingInvitation | null> = this.initPendingInvitationFromRoute();

  // Deferred-decline timers keyed by invite UID (committee UID stored alongside since the invite is
  // out of the cache by the time the timer/destroy flush fires). Mirrors the dashboard/My Groups UX.
  private readonly pendingDeclines = new Map<string, { committeeUid: string; timerId: ReturnType<typeof setTimeout> }>();

  public categorySeverity: Signal<TagSeverity> = computed(() => {
    const category = this.committee()?.category;
    return getCommitteeCategorySeverity(category || '');
  });

  public backLabel: Signal<string> = computed(() => this.navBackLabel ?? 'Groups');

  public canEdit: Signal<boolean> = computed(() => !!this.committee()?.writer);

  /**
   * Project-writer access, which is what `writerGuard` requires for the edit wizard — `committee.writer`
   * alone also covers committee-only writers, whom the guard redirects with an access-denied notice.
   * Same project lookup as the wizard's own access check, and only probed for committee writers.
   * Tagged with the committee uid it was fetched for: this view is reused across `/groups/:id`
   * navigations, so an untagged result from the previous group would stay visible until the next
   * lookup settles.
   */
  private readonly projectWriter: Signal<{ uid: string; writer: boolean; failed: boolean; attempt: number } | null> = toSignal(
    combineLatest([toObservable(this.committee), toObservable(this.projectWriterRetry)]).pipe(
      map(([committee, attempt]) =>
        committee?.writer
          ? { uid: committee.uid, key: resolveEntityWriteSlug(committee, this.projectContextService.activeContext()?.slug ?? null), attempt }
          : null
      ),
      distinctUntilChanged((previous, next) => previous?.uid === next?.uid && previous?.key === next?.key && previous?.attempt === next?.attempt),
      switchMap((target) => {
        if (!target) {
          return of(null);
        }
        if (!target.key) {
          // Missing project context is not a transient lookup failure; retrying cannot supply it.
          return of({ uid: target.uid, writer: false, failed: false, attempt: target.attempt });
        }
        return this.projectService.getProject(target.key, false, { strictWriter: true }).pipe(
          map((project) => ({ uid: target.uid, writer: project?.writer === true, failed: project === null, attempt: target.attempt })),
          catchError(() => of({ uid: target.uid, writer: false, failed: true, attempt: target.attempt }))
        );
      })
    ),
    { initialValue: null }
  );

  /** Link to the full edit wizard (type, name, parent, settings, members); null unless the viewer can actually open it. */
  public editLink: Signal<GroupEditLink | null> = computed(() => {
    const committee = this.committee();
    const access = this.projectWriter();
    return committee?.uid && this.canEdit() && access?.uid === committee.uid && access.writer ? getGroupEditLink(committee) : null;
  });

  /** The weekly brief email share requires project-writer access server-side (`NOT_PROJECT_WRITER`), not just committee-writer access. */
  public canShareWeeklyBriefByEmail: Signal<boolean> = computed(() => {
    const committee = this.committee();
    const access = this.projectWriter();
    return !!committee?.uid && this.canEdit() && !this.shareAccessLoading() && access?.uid === committee.uid && access.writer;
  });

  /** True while the project-writer lookup for the current committee is unresolved, so the card can hold back its denial hint. */
  public shareAccessLoading: Signal<boolean> = computed(() => {
    const committee = this.committee();
    const access = this.projectWriter();
    return !!committee?.uid && this.canEdit() && (access?.uid !== committee.uid || access.attempt !== this.projectWriterRetry());
  });

  /** A failed lookup grants nothing, but must not be presented as a confirmed permission denial. */
  public shareAccessError: Signal<boolean> = computed(() => {
    const access = this.projectWriter();
    return this.canEdit() && !this.shareAccessLoading() && access?.uid === this.committee()?.uid && access?.failed === true;
  });

  /** Non-writer members may send invites in invite_only groups (LFXV2-2690). */
  public canSendMemberInvites: Signal<boolean> = computed(() => {
    const committee = this.committee();
    if (!committee || this.canEdit() || this.isVisitor() || this.myRoleLoading()) return false;
    return committee.join_mode === 'invite_only';
  });

  public canReview: Signal<boolean> = computed(() => {
    if (this.canEdit()) return false;
    return this.isCallerInAuditorList(this.committee()?.auditors);
  });

  // "Can this user read committee engagement data" (LFXV2-1705): the BFF computes the full
  // `committee#auditor` relation into `committee().auditor` (GH-2407) — see initCanAccessEngagement.
  public readonly canAccessEngagement: Signal<boolean> = this.initCanAccessEngagement();

  public myPermission: Signal<CommitteePermissionLevel> = computed(() => {
    if (this.canEdit()) return 'manage';
    if (this.canReview()) return 'review';
    return 'member';
  });

  /** Resolved membership status label, severity, and icon for display in the group header. Null while loading. */
  public membershipStatus: Signal<MembershipTagDisplay | null> = computed(() => {
    if (this.myRoleLoading()) return null;
    if (this.canEdit()) return { label: 'Manager', severity: 'info', icon: 'fa-light fa-user-gear' };
    if (this.canReview()) return { label: 'Auditor', severity: 'secondary', icon: 'fa-light fa-user-magnifying-glass' };
    const role = this.myRole();
    if (role !== null) {
      return { label: role === 'None' ? 'Member' : role, severity: 'success', icon: 'fa-light fa-user-check' };
    }
    if (this.hasPendingApplication()) return { label: 'Application Pending', severity: 'warn', icon: 'fa-light fa-user-clock' };
    return { label: 'Not a Member', severity: 'secondary', icon: 'fa-light fa-user' };
  });

  /** HTML tooltip content explaining what the current membership role allows. */
  public membershipTooltipHtml: Signal<string> = computed(() => {
    const status = this.membershipStatus();
    if (!status) return '';
    const { label } = status;
    switch (label) {
      case 'Manager':
        return buildTooltipHtml('Manager', [
          'Manage group members and their roles',
          'Edit group settings and information',
          'Create and manage meetings',
          'Full access to all group content',
        ]);
      case 'Auditor':
        return buildTooltipHtml('Auditor', [
          'View all group content and discussions',
          'Access the full member roster',
          'Cannot modify settings or manage members',
        ]);
      case 'Application Pending':
        return buildTooltipHtml('Application Pending', ['Your request to join is under review', 'You will be notified when approved or declined']);
      case 'Not a Member':
        return buildTooltipHtml('Not a Member', ['Join this group to access member-only content', 'Participate in meetings, votes, and discussions']);
      default: {
        const roleDesc = ROLE_DESCRIPTIONS[label];
        const bullets = [
          ...(roleDesc ? [roleDesc] : []),
          'Attend meetings and view discussions',
          'Participate in votes and surveys',
          'Access member-only content',
        ];
        return buildTooltipHtml(label, bullets);
      }
    }
  });

  public hasChannels: Signal<boolean> = computed(() => {
    const c = this.committee();
    // Visitors only see public mailing lists — don't show the card wrapper when a visitor
    // would land on an empty card (private-only lists, no chat channel, no website).
    // Use isVisitorForPrivacy() (role-only) so a silent refresh does not temporarily
    // expose private lists while committeeRefreshing() is true.
    const visibleListCount = this.isVisitorForPrivacy() ? this.associatedMailingLists().filter((ml) => ml.public).length : this.associatedMailingLists().length;
    return visibleListCount > 0 || !!(c?.chat_channel || c?.website) || this.canEdit();
  });

  // -- Associated mailing lists (rich objects filtered by ml.committees[]) --
  public associatedMailingLists: Signal<GroupsIOMailingList[]> = this.initAssociatedMailingLists();

  // -- Sub-groups --
  public subGroupsLoading = signal(true);
  public subGroups: Signal<Committee[]> = this.initSubGroups();

  // -- Parent group --
  public parentGroup: Signal<Committee | null> = this.initParentGroup();

  // -- Upcoming meetings (About tab's cadence card and Overview's next-meeting display both
  // consume this; fetched once here and passed down to both to avoid a duplicate round-trip). --
  public meetingsLoading = signal(true);
  public upcomingMeetings: Signal<Meeting[]> = this.initUpcomingMeetings();
  // Client-side filter matching the predicate committee-meetings uses: only meetings where at least
  // one occurrence is non-cancelled and non-ended (for recurring), or the meeting itself hasn't
  // ended (for one-time). This is what the Meetings tab's "Upcoming" view actually shows, so the
  // badge count is guaranteed to match the tab list.
  public upcomingMeetingsFiltered: Signal<Meeting[]> = computed(() =>
    this.upcomingMeetings().filter((m) => {
      if (m.occurrences?.length) {
        return m.occurrences.some((o) => o.status !== 'cancel' && !hasMeetingEnded(m, o));
      }
      return !hasMeetingEnded(m);
    })
  );

  // -- Tab visibility signals --
  // Same rule the BFF roster endpoint enforces (basic_profile, writer or auditor), plus the
  // invite-only path for members who can send invites while the roster stays hidden.
  public isMembersTabVisible: Signal<boolean> = computed(() => canViewCommitteeRoster(this.committee()) || this.canEdit() || this.canSendMemberInvites());
  public isVotesTabVisible: Signal<boolean> = computed(() => !!this.committee()?.enable_voting);

  // -- Visitor gating --
  public isMemberOrAdmin: Signal<boolean> = computed(() => !this.isVisitor() || this.canEdit());

  public readonly tabConfig: TabConfigEntry[] = [
    { key: 'overview', label: 'Overview', icon: 'fa-gauge', visible: () => true },
    { key: 'about', label: 'About', icon: 'fa-circle-info', visible: () => true },
    {
      key: 'members',
      label: 'Members',
      icon: 'fa-users',
      // isMembersTabVisible() already encodes the full access rule (canViewCommitteeRoster
      // covers BASIC_PROFILE + writer + auditor; canEdit and canSendMemberInvites add invite_only
      // and admin scenarios). Using it directly here ensures BASIC_PROFILE visitors see the tab
      // even though isMemberOrAdmin() is false for them (GH-2988).
      visible: () => this.isMembersTabVisible(),
      // Use the actual roster length for callers who have roster access (including admin/writers):
      // total_members may under-count when the current user is an admin who isn't also a regular
      // member — the backend counts roster members but may not include all manager entries.
      // Show null while loading so the badge only appears once the count is known.
      badge: () => {
        if (this.membersLoading() || this.membersError()) return null;
        if (canViewCommitteeRoster(this.committee())) return this.members().length;
        // Invite-only members who can send invites but whose roster is hidden fall back to
        // the server-computed total (the roster wasn't fetched, so members() is always []).
        return this.committee()?.total_members ?? null;
      },
    },
    {
      key: 'votes',
      label: 'Votes',
      icon: 'fa-check-to-slot',
      visible: () => this.isMemberOrAdmin() && this.isVotesTabVisible(),
      badge: () => (this.votesLoading() ? null : this.votes().length),
    },
    {
      // Visitors see the Meetings tab when the group's calendar is marked public.
      key: 'meetings',
      label: 'Meetings',
      icon: 'fa-calendar',
      visible: () => this.isMemberOrAdmin() || !!this.committee()?.calendar?.public,
      // Derived from upcomingMeetingsFiltered (a proper computed() signal) so the badge count
      // always equals the length of the list passed to the Meetings tab.
      badge: () => (this.meetingsLoading() ? null : this.upcomingMeetingsFiltered().length),
    },
    {
      key: 'surveys',
      label: 'Surveys',
      icon: 'fa-chart-simple',
      visible: () => this.isMemberOrAdmin(),
      badge: () => (this.surveysLoading() ? null : this.surveys().length),
    },
    // Visitors can see the Documents tab — committee#viewer FGA (the same check that gates the
    // group page itself) also governs /committees/:id/folders, /links, and committee_document
    // query-service resources, so a viewer of a public committee already has read access to all
    // three document sub-types. No separate document-level visibility flag exists in the model.
    {
      key: 'documents',
      label: 'Documents',
      icon: 'fa-folder-open',
      visible: () => true,
      badge: () => (this.documentCountLoading() ? null : this.documentCount()),
    },
    { key: 'settings', label: 'Settings', icon: 'fa-gear', visible: () => this.canEdit() || this.canReview() },
  ];

  public visibleTabs = computed(() =>
    this.tabConfig.filter((tab) => tab.visible()).map((tab) => ({ ...tab, label: typeof tab.label === 'function' ? tab.label() : tab.label }))
  );

  // -- Tab state --
  public activeTab = linkedSignal<{ id: string | null; visible: TabConfigEntry[] }, CommitteeTab>({
    source: () => ({ id: this.committeeId(), visible: this.visibleTabs() }),
    computation: ({ id, visible }, previous) => {
      if (previous && previous.source.id === id && visible.some((t) => t.key === previous.value)) {
        return previous.value;
      }
      return 'overview';
    },
  });

  public constructor() {
    this.initAutoSelectInitialTab();
    // The group page survives tab switches; cancellation completion must not depend on the Votes tab's outputs.
    this.voteService.voteCancellationCompleted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onVotesRefreshed());

    // Re-fetch votes while a just-opened vote still shows "Counting invitations…" (GH-4078) so its
    // real participation count appears without a manual reload; stops once the carrier window ends.
    // A tick that lands while a foreground fetch is loading is skipped so it never cancels that fetch;
    // the poll re-arms once its rows arrive.
    toObservable(this.rawVotes)
      .pipe(
        switchMap((votes) => (this.voteService.hasVotesAwaitingInvitationCount(votes) ? timer(VOTE_INVITATION_COUNT_REFRESH_MS) : EMPTY)),
        filter(() => !this.votesLoading()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.votesRefreshSilent = true;
        this.votesRefresh.update((v) => v + 1);
      });

    // Self-healing eviction for extendedVoteOverrides (mirrors votes-table's own extendedDeadlines
    // pattern): once rawVotes() reflects a deadline at least as new as the override, drop it rather
    // than keep shadowing a now-accurate search-index row indefinitely.
    toObservable(this.rawVotes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((votes) => {
        const closed = this.closedVoteOverrides();
        if (closed.size > 0) {
          const nextClosed = new Map(closed);
          for (const vote of votes) {
            if (vote.status !== PollStatus.ACTIVE) nextClosed.delete(vote.uid);
          }
          if (nextClosed.size !== closed.size) this.closedVoteOverrides.set(nextClosed);
        }
        const overrides = this.extendedVoteOverrides();
        if (overrides.size === 0) return;
        const next = new Map(overrides);
        let changed = false;
        for (const vote of votes) {
          const override = next.get(vote.uid);
          if (override && new Date(vote.end_time).getTime() >= new Date(override.end_time).getTime()) {
            next.delete(vote.uid);
            changed = true;
          }
        }
        if (changed) {
          this.extendedVoteOverrides.set(next);
        }
      });

    // Populate the shared invitation cache once in the browser so a direct landing on an invited
    // group (e.g. via the email link) can surface the Accept/Decline banner. Browser-only: the
    // banner is an interactive surface and the list is per-user.
    if (isPlatformBrowser(this.platformId)) {
      this.invitationService.loadPendingInvitations().pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe();
    }

    syncEntityProjectContext(this.committee, this.projectContextService, this.router, this.destroyRef);
    restoreMeLensOnBrowserBack(this.router, this.lensService, this.destroyRef, this.fromMeLens, this.backPath);

    bindLfxDocumentTitle(computed(() => this.committee()?.name));

    toObservable(this.committee)
      .pipe(
        filter((committee): committee is Committee => !!committee?.uid && !!committee.my_role),
        map((committee) => committee.uid),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((committeeUid) => {
        this.joinApplicationSession.clearPending(committeeUid);
      });

    // When a visitor lands on a group with application join-mode, check the server for an
    // existing pending application so the CTA reflects the real state on first load (not
    // just what's recorded in sessionStorage for this browser session). Browser-only:
    // SSR cannot make authenticated user-scoped API calls for this secondary enrichment.
    //
    // Implementation note: we observe a *computed trigger* rather than toObservable(this.committee)
    // directly. In initializeCommittee(), `committee` emits its value *before* finalize() runs and
    // clears `loading`. If we filtered on this.committee() directly, myRoleLoading() would still be
    // true at filter time (finalize hasn't fired yet), so the predicate would fail and the fetch
    // would never happen. The computed signal re-evaluates whenever ANY of committee, myRole, or
    // myRoleLoading changes — including when loading settles — so the pipeline fires once the full
    // visitor state is confirmed.
    if (isPlatformBrowser(this.platformId)) {
      const applicationCheckTrigger = computed(() => {
        const committee = this.committee();
        // Emit the committee UID only when loading has settled and the caller is confirmed visitor.
        const isVisitorReady = this.myRole() === null && !this.myRoleLoading();
        if (!committee?.uid || committee.join_mode !== 'application' || !isVisitorReady) {
          return null;
        }
        return committee.uid;
      });

      toObservable(applicationCheckTrigger)
        .pipe(
          filter((uid): uid is string => !!uid),
          distinctUntilChanged(),
          switchMap((uid) =>
            this.committeeService.getMyApplication(uid).pipe(
              // getMyApplication already converts 404 → null; any other error is re-thrown.
              // Use EMPTY so transient 5xx / network failures do not emit and therefore
              // do not trigger clearPending (which would re-enable Apply-to-Join prematurely).
              catchError(() => EMPTY),
              map((application) => ({ uid, application }))
            )
          ),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(({ uid, application }) => {
          if (application?.status === 'pending') {
            this.joinApplicationSession.markPending(uid);
          } else {
            // null = no pending application (rejected / withdrawn / never applied).
            // Clear any stale session marker so the Apply-to-Join CTAs are re-enabled.
            this.joinApplicationSession.clearPending(uid);
          }
        });
    }

    // Flush any deferred decline on destroy so navigating away still commits it.
    this.destroyRef.onDestroy(() => {
      for (const inviteUid of [...this.pendingDeclines.keys()]) {
        this.flushDecline(inviteUid);
      }
    });
  }

  // -- Public methods --
  public goBack(): void {
    if (this.fromMeLens) {
      this.lensService.setLens('me');
    }
    if (this.backProject && this.backLens) {
      // Restore the lens first: the flat route redirects by the active lens, and the group page may have moved it.
      this.lensService.setLens(this.backLens);
      this.router.navigate([this.backPath], { queryParams: { project: this.backProject } });
      return;
    }
    this.router.navigate([this.backPath]);
  }

  /**
   * Settings saved. Normally a plain refetch by the route id — but a rename regenerates `sso_group_name`
   * for public / SSO groups, so a page opened through the old vanity slug would refetch a slug that no
   * longer resolves. Move to the stable UID route first; the param change drives the refetch.
   */
  public onSettingsSaved(): void {
    const committee = this.committee();
    if (committee?.uid && this.committeeId() !== committee.uid) {
      // Set unconditionally, not just on the refreshMembers() path below — a reverse sync can
      // add/remove committee members within the 10s detail-cache TTL, and the route param change
      // below drives its own refetch (readCommitteeToleratingPropagation) that would otherwise
      // replay that stale cache instead of seeing post-sync state (dealako/cursor, #4911 review).
      this.skipCacheOnNextRefresh.set(true);
      // The route id change resets activeTab to Overview; `?tab=` is what the auto-select restores it from, and an explicit value also overrides a stale deep-linked tab.
      void this.router.navigate(getGroupCommands(committee) ?? ['/groups', committee.uid], {
        queryParams: { tab: this.activeTab() },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      return;
    }
    // committeeUpdated fires from both a Settings save and a reverse sync (mailing list →
    // committee) via openSyncPreviewDialog's committeeChanged gate — a save already evicts the
    // detail cache server-side (updateCommittee), but a reverse sync can add/remove committee
    // members within the 10s detail-cache TTL, so skipCache guarantees role-gated UI and the
    // Settings form see the post-sync state instead of a stale cached read (copilot, dealako,
    // #4911 review).
    this.refreshMembers({ skipCache: true });
  }

  public retryShareAccessCheck(): void {
    if (this.shareAccessError()) {
      this.projectWriterRetry.update((attempt) => attempt + 1);
    }
  }

  public refreshCommittee(options?: { skipCache?: boolean }): void {
    if (options?.skipCache) {
      this.skipCacheOnNextRefresh.set(true);
    }
    // Set synchronously here, not only inside initializeCommittee's async switchMap below (which
    // still sets it too, on the actual refetch) -- closes a race where refreshMembers() bumps
    // membersRefresh() (read by initEngagement's engagementKey) in the same synchronous call, but
    // that pipeline and this one are two independently-scheduled toObservable-driven effects with no
    // ordering guarantee between them. Without this, engagementKey could re-evaluate and fire a real
    // engagement fetch before myRoleLoading() picked up committeeRefreshing()=true, wasting a request
    // that then gets cancelled via EMPTY once roleLoading does catch up -- without engagementLoading
    // ever clearing, leaving skeletons over still-valid data for the whole refresh window (Cursor
    // Bugbot).
    this.committeeRefreshing.set(true);
    this.refresh.update((v) => v + 1);
  }

  public refreshMembers(options?: { skipCache?: boolean }): void {
    this.membersLoading.set(true);
    this.membersLoadedFor.set(null);
    this.membersRefresh.update((v) => v + 1);
    // The caller's role lives on the committee payload (not the members list), so any
    // member-mutation that triggers a members refresh must also refetch the committee
    // — otherwise role-gated UI (CTAs, banners, tabs) keeps a stale `my_role` until the
    // user navigates away and back. Cheap: the committee GET is a single round-trip.
    this.refreshCommittee(options);
  }

  /** Data-issue banner link: open the Members tab with its "Needs attention" filter applied. */
  public showMembersNeedingAttention(): void {
    this.activeTab.set('members');
    this.applyNeedsAttentionFilter.set(true);
  }

  public retryMembers(): void {
    this.membersLoadedFor.set(null);
    this.membersLoading.set(true);
    this.membersRefresh.update((value) => value + 1);
  }

  public onMembersRefreshed(): void {
    this.refreshMembers();
  }

  public onVotesRefreshed(): void {
    this.votesRefresh.update((v) => v + 1);
  }

  /** committee-votes' voteExtended output (relayed from votes-table) — held in parent-owned state so the
   *  confirmed deadline survives the Votes tab being destroyed/recreated on tab switches (per
   *  @audigregorie, GH-3823 review). */
  public onVoteClosed(vote: Vote): void {
    this.closedVoteOverrides.update((map) => new Map(map).set(vote.uid, { status: PollStatus.ENDED, early_end_time: vote.early_end_time }));
  }

  public onVoteExtended(vote: Vote): void {
    this.extendedVoteOverrides.update((map) => new Map(map).set(vote.uid, { end_time: vote.end_time, end_time_timezone: vote.end_time_timezone }));
  }

  public onDocumentsChanged(): void {
    this.documentsRefresh.update((v) => v + 1);
  }

  public onSurveysRefreshed(): void {
    this.surveysRefresh.update((v) => v + 1);
  }

  public onEngagementWindowChange(window: CommitteeEngagementWindow): void {
    this.engagementWindow.set(window);
  }

  public handleTabNavigation(tabWithContext: string): void {
    const [tab, context] = tabWithContext.split(':');
    if (!COMMITTEE_VALID_TABS.includes(tab as CommitteeTab)) {
      return;
    }
    this.activeTab.set(tab as CommitteeTab);
    if (tab === 'meetings' && (context === 'past' || context === 'upcoming')) {
      this.meetingsTimeFilter.set(context);
    }
  }

  public openEditDescription(): void {
    const ref = this.dialogService.open(DescriptionDialogComponent, {
      header: 'Edit Description',
      width: '560px',
      modal: true,
      closable: true,
      draggable: false,
      data: { mode: 'edit', description: this.committee()?.description || '' },
    });
    ref?.onClose.pipe(take(1)).subscribe((newDescription: string | undefined) => {
      if (newDescription !== undefined) {
        this.saveDescription(newDescription);
      }
    });
  }

  public saveDescription(description: string): void {
    const committee = this.committee();
    if (!committee) {
      return;
    }
    this.committeeService.updateCommittee(committee.uid, { description }).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Description updated' });
        this.refreshCommittee();
      },
      error: (err: HttpErrorResponse) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: getHttpErrorDetail(err, 'Failed to update description. Please try again.') });
      },
    });
  }

  public openEditCharter(): void {
    const ref = this.dialogService.open(CharterDialogComponent, {
      header: this.committee()?.charter?.url ? 'Edit Charter' : 'Add Charter',
      width: '560px',
      modal: true,
      closable: true,
      draggable: false,
      data: { url: this.committee()?.charter?.url || '' },
    });
    ref?.onClose.pipe(take(1)).subscribe((newUrl: string | undefined) => {
      if (newUrl !== undefined) {
        this.saveCharter(newUrl);
      }
    });
  }

  public saveCharter(url: string): void {
    const committee = this.committee();
    if (!committee) {
      return;
    }
    // Guard against stamping a removal when there was nothing to remove: an empty save against a
    // charter that was never set would otherwise still write `{ url: '' }`, flipping the About
    // card from "never set" to "set, then removed" for no reason.
    if (url === (committee.charter?.url ?? '')) {
      return;
    }
    this.committeeService.updateCommittee(committee.uid, { charter: { url } }).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Charter updated' });
        this.refreshCommittee();
      },
      error: (err: HttpErrorResponse) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: getHttpErrorDetail(err, 'Failed to update charter. Please try again.') });
      },
    });
  }

  public async handleJoinRequest(): Promise<void> {
    const committee = this.committee();
    if (!committee || this.joiningOrLeaving() || this.resolvingOrg()) {
      return;
    }

    const joinMode = committee.join_mode;
    const requiresOrg = committeeRequiresOrganization(committee);

    if (joinMode === 'open') {
      let organization: CommitteeOrganizationReference | undefined;
      if (requiresOrg) {
        this.resolvingOrg.set(true);
        const result = await this.openOrganizationDialog(committee.name).finally(() => this.resolvingOrg.set(false));
        if (!result?.organization) {
          return;
        }
        if (!committeeRouteIdMatches(this.committeeId(), committee)) {
          return;
        }
        organization = result.organization;
      }
      this.joiningOrLeaving.set(true);
      this.committeeService
        .joinCommittee(committee.uid, organization)
        .pipe(finalize(() => this.joiningOrLeaving.set(false)))
        .subscribe({
          next: () => {
            this.messageService.add({ severity: 'success', summary: 'Joined', detail: `You have joined "${committee.name}"` });
            this.refreshCommitteeAfterMembershipChange();
          },
          error: (err: HttpErrorResponse) => {
            const detail = committeeJoinErrorMessage(err, committee.name);
            this.messageService.add({ severity: 'error', summary: 'Unable to Join', detail, life: 6000 });
          },
        });
    } else if (joinMode === 'application') {
      if (this.hasPendingApplication()) {
        return;
      }
      let organization: CommitteeOrganizationReference | undefined;
      if (requiresOrg) {
        this.resolvingOrg.set(true);
        const result = await this.openOrganizationDialog(committee.name).finally(() => this.resolvingOrg.set(false));
        if (!result?.organization) {
          return;
        }
        if (!committeeRouteIdMatches(this.committeeId(), committee)) {
          return;
        }
        organization = result.organization;
      }
      this.openApplicationDialog(committee.uid, committee.name, organization);
    } else {
      // closed — no self-service action available
      this.messageService.add({ severity: 'info', summary: 'Contact Admin', detail: 'Contact a group admin to request membership.' });
    }
  }

  public handleLeaveRequest(): void {
    const committee = this.committee();
    if (!committee || this.joiningOrLeaving()) {
      return;
    }
    this.joiningOrLeaving.set(true);
    this.committeeService
      .leaveCommittee(committee.uid)
      .pipe(finalize(() => this.joiningOrLeaving.set(false)))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Left', detail: `You have left "${committee.name}"` });
          this.refreshCommitteeAfterLeave();
        },
        error: (err: HttpErrorResponse) => {
          const detail = committeeLeaveErrorMessage(err, committee.name);
          this.messageService.add({ severity: 'error', summary: 'Unable to Leave', detail, life: 6000 });
        },
      });
  }

  public onAcceptInvite(invite: PendingInvitation): void {
    const committeeName = this.committee()?.name ?? invite.committee_name ?? 'this group';
    const requiresOrganization = invitationRequiresOrganization(invite);

    if (!requiresOrganization) {
      this.invitationService.markResolved(invite.uid);
    }

    this.invitationAcceptFlow
      .accept({
        committeeUid: invite.committee_uid,
        inviteUid: invite.uid,
        committeeName,
        organization: invite.organization,
        enable_voting: invite.enable_voting,
        business_email_required: invite.business_email_required,
        inviteRequiresOrganization: requiresOrganization,
      })
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (requiresOrganization) {
            this.invitationService.markResolved(invite.uid);
          }
          this.invitationService.forgetResolved(invite.uid);
          this.messageService.add({ severity: 'success', summary: 'Joined', detail: `You've joined "${committeeName}"` });
          this.refreshCommitteeAfterMembershipChange();
        },
        error: () => {
          if (!requiresOrganization) {
            this.invitationService.unmarkResolved(invite.uid);
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Accept',
            detail: `Couldn't accept the invitation to "${committeeName}". Please try again.`,
            life: 6000,
          });
        },
      });
  }

  public onDeclineInvite(invite: PendingInvitation): void {
    // Optimistic + deferred-undo: hide the banner now, only send the decline after the undo window.
    this.invitationService.markResolved(invite.uid);

    const timerId = setTimeout(() => {
      this.pendingDeclines.delete(invite.uid);
      this.sendDecline(invite.committee_uid, invite.uid);
    }, INVITE_DECLINE_UNDO_MS);
    this.pendingDeclines.set(invite.uid, { committeeUid: invite.committee_uid, timerId });

    this.messageService.add({
      key: INVITE_TOAST_KEY,
      severity: 'info',
      summary: 'Invitation declined',
      data: { uid: invite.uid },
      life: INVITE_DECLINE_UNDO_MS,
      closable: true,
    });
  }

  public onUndoDecline(inviteUid: string): void {
    const pending = this.pendingDeclines.get(inviteUid);
    // Timer already fired -> the decline is committed upstream; restoring would lie to the user.
    if (!pending) {
      this.messageService.clear(INVITE_TOAST_KEY);
      return;
    }
    clearTimeout(pending.timerId);
    this.pendingDeclines.delete(inviteUid);
    this.invitationService.unmarkResolved(inviteUid);
    this.messageService.clear(INVITE_TOAST_KEY);
  }

  public navigateToParentGroup(): void {
    const parent = this.parentGroup();
    if (parent?.uid) {
      this.router.navigate(['/', 'groups', parent.uid]);
    }
  }

  public navigateToParentProject(): void {
    const c = this.committee();
    if (!c?.project_uid || !c.project_slug) return;
    const context: ProjectContext = {
      uid: c.project_uid,
      name: c.project_name || c.foundation_name || c.project_slug,
      slug: c.project_slug,
    };
    if (c.is_foundation) {
      this.projectContextService.setFoundation(context);
      this.lensService.setLens('foundation');
      this.router.navigate(['/foundation/overview']);
    } else {
      this.projectContextService.setProject(context);
      this.lensService.setLens('project');
      this.router.navigate(['/project/overview']);
    }
  }

  public navigateToSubGroup(subGroup: Committee): void {
    this.router.navigate(['/', 'groups', subGroup.uid]);
  }

  // -- Private methods --

  /**
   * Refreshes committee + members after join/accept. The membership query index can lag
   * the upstream write, so poll until `my_role` surfaces before giving up.
   */
  private refreshCommitteeAfterMembershipChange(): void {
    const committeeId = this.committee()?.uid ?? this.committeeId();
    this.refreshMembers();

    if (!committeeId) {
      return;
    }

    let pollSucceeded = false;

    // skipCache: every poll must read fresh — a cached pre-membership payload (10s detail TTL
    // vs this 2.4s window) would replay through all six attempts and never surface my_role.
    timer(400, 400)
      .pipe(
        take(6),
        exhaustMap(() => this.committeeService.getCommittee(committeeId, { skipCache: true, auditor: true }).pipe(catchError(() => of(null)))),
        filter((committee) => !!committee?.my_role),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          pollSucceeded = true;
          this.refreshMembers();
        },
        error: () => {
          if (!pollSucceeded && !this.committee()?.my_role) {
            this.refreshMembers();
          }
        },
        complete: () => {
          if (!pollSucceeded && !this.committee()?.my_role) {
            this.refreshMembers();
          }
        },
      });
  }

  /**
   * Polls until the committee payload confirms the leave has propagated (my_role gone), then
   * refreshes members and committee. Sets committeeRefreshing immediately so role-gated UI
   * stays hidden for the whole polling window — mirrors refreshCommitteeAfterMembershipChange.
   */
  private refreshCommitteeAfterLeave(): void {
    const committeeId = this.committee()?.uid ?? this.committeeId();

    // Hide role-gated UI while we wait for the backend to confirm the leave.
    this.committeeRefreshing.set(true);
    this.membersRefresh.update((v) => v + 1);

    if (!committeeId) {
      this.committeeRefreshing.set(false);
      return;
    }

    let pollSucceeded = false;

    // skipCache: same reasoning as refreshCommitteeAfterMembershipChange — the 10s detail-cache
    // TTL would replay stale my_role across all attempts otherwise.
    timer(400, 400)
      .pipe(
        take(6),
        exhaustMap(() => this.committeeService.getCommittee(committeeId, { skipCache: true, auditor: true }).pipe(catchError(() => of(null)))),
        filter((committee) => committee !== null && !committee.my_role),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          pollSucceeded = true;
          this.refreshMembers();
        },
        complete: () => {
          if (!pollSucceeded) {
            this.committeeRefreshing.set(false);
            this.refreshMembers();
          }
        },
      });
  }

  /** Cancels the deferred timer and fires the upstream decline immediately (destroy flush). */
  private flushDecline(inviteUid: string): void {
    const pending = this.pendingDeclines.get(inviteUid);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timerId);
    this.pendingDeclines.delete(inviteUid);
    this.sendDecline(pending.committeeUid, inviteUid);
  }

  private sendDecline(committeeUid: string, inviteUid: string): void {
    this.invitationService
      .declineInvitation(committeeUid, inviteUid)
      .pipe(take(1))
      .subscribe({
        next: () => this.invitationService.forgetResolved(inviteUid),
        error: () => {
          this.invitationService.unmarkResolved(inviteUid);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Decline',
            detail: `Couldn't decline the invitation. Please try again.`,
            life: 6000,
          });
        },
      });
  }

  private openApplicationDialog(committeeUid: string, committeeName: string, organization?: CommitteeOrganizationReference): void {
    if (this.joiningOrLeaving()) {
      return;
    }

    this.joiningOrLeaving.set(true);

    const ref = this.dialogService.open(JoinApplicationDialogComponent, {
      header: 'Request to Join',
      width: '520px',
      modal: true,
      closable: true,
      dismissableMask: false,
      data: { committeeName },
    }) as DynamicDialogRef;

    // PrimeNG DynamicDialog fires destroy() — not close() — when the user dismisses via the
    // header X button (onDialogHide path). In that case onClose never emits. Merge onDestroy
    // as a null fallback so joiningOrLeaving is always reset on every dismiss path.
    merge(ref.onClose, ref.onDestroy.pipe(map(() => null as JoinApplicationDialogResult | null)))
      .pipe(takeUntilDestroyed(this.destroyRef), take(1))
      .subscribe((result: JoinApplicationDialogResult | null) => {
        if (!result) {
          this.joiningOrLeaving.set(false);
          return;
        }

        this.committeeService
          .submitApplication(committeeUid, result.message, organization)
          .pipe(finalize(() => this.joiningOrLeaving.set(false)))
          .subscribe({
            next: () => {
              this.joinApplicationSession.markPending(committeeUid);
              this.messageService.add({
                severity: 'success',
                summary: 'Application Submitted',
                detail: `Your request to join "${committeeName}" has been submitted. An admin will review it shortly.`,
                life: 8000,
              });
            },
            error: (err: HttpErrorResponse) => {
              const upstream = err.error?.message as string | undefined;
              let detail: string;
              if (err.status === 409) {
                this.joinApplicationSession.markPending(committeeUid);
                detail = 'You already have a pending application for this group.';
              } else {
                detail = upstream ?? `Failed to submit your request for "${committeeName}". Please try again.`;
              }
              this.messageService.add({ severity: 'error', summary: 'Unable to Submit', detail, life: 6000 });
            },
          });
      });
  }

  private async openOrganizationDialog(committeeName: string): Promise<AcceptInviteOrganizationDialogResult | null> {
    // Pre-fill from the user's profile work experiences — same pre-resolution the invite
    // accept flow uses so the user doesn't have to re-enter an org they've already set.
    // takeUntilDestroyed cancels the observable if the component is destroyed while the
    // profile/domain lookup (≤4 s worst case — 2 s for the work-experiences GET + 2 s for
    // the CDP domain resolve) is still in flight, preventing dangling subscriptions.
    // We track destruction explicitly because firstValueFrom's defaultValue: null causes
    // the await to resolve successfully even when takeUntilDestroyed completed early due
    // to component teardown — without this guard the dialog would open over a new route.
    let destroyed = false;
    const cleanupDestroyListener = this.destroyRef.onDestroy(() => {
      destroyed = true;
    });

    const prefillOrg = await firstValueFrom(this.invitationAcceptFlow.resolveCurrentEmployer().pipe(takeUntilDestroyed(this.destroyRef)), {
      defaultValue: null,
    });

    cleanupDestroyListener();
    if (destroyed) {
      return null;
    }

    const ref = this.dialogService.open(AcceptInviteOrganizationDialogComponent, {
      header: 'Confirm Company',
      width: '32rem',
      modal: true,
      closable: true,
      data: { committeeName, organization: prefillOrg } satisfies AcceptInviteOrganizationDialogData,
    });
    if (!ref) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      // Same PrimeNG destroy()-vs-close() issue: X button fires onDestroy, not onClose.
      // Merge onDestroy as a null fallback so resolvingOrg is always cleared on dismiss.
      merge(ref.onClose, ref.onDestroy.pipe(map(() => null as AcceptInviteOrganizationDialogResult | null)))
        .pipe(take(1))
        .subscribe((result: AcceptInviteOrganizationDialogResult | null) => resolve(result ?? null));
    });
  }

  // -- Private initializer functions --
  private initPendingInvitationFromRoute(): Signal<PendingInvitation | null> {
    return computed(() => {
      if (this.errorType() !== 'access-denied') {
        return null;
      }
      return findPendingInvitationForCommittee(this.invitationService.pendingInvitations(), this.invitationService.resolvedInviteUids(), this.committeeId());
    });
  }

  private initCommitteeId(): Signal<string | null> {
    return toSignal(this.route.paramMap.pipe(map((params) => params.get('id'))), { requireSync: true });
  }

  private initInitialTab(): Signal<CommitteeTab | null> {
    return toSignal(
      this.route.queryParamMap.pipe(
        map((params) => {
          const tab = params.get('tab');
          return tab && COMMITTEE_VALID_TABS.includes(tab as CommitteeTab) ? (tab as CommitteeTab) : null;
        })
      ),
      { requireSync: true }
    );
  }

  private initAutoSelectInitialTab(): void {
    const navigationKey = computed(() => ({ id: this.committeeId(), tab: this.initialTab() }));
    const selectionSnapshot = computed(() => ({
      id: this.committeeId(),
      committeeMatches: committeeRouteIdMatches(this.committeeId(), this.committee()),
      roleLoading: this.myRoleLoading(),
      membersLoading: this.membersLoading(),
      tabs: this.visibleTabs(),
    }));
    // Bridge one coherent snapshot in the injection context, not separately scheduled signals.
    const selectionSnapshot$ = toObservable(selectionSnapshot);
    toObservable(navigationKey)
      .pipe(
        switchMap(({ id, tab }) => {
          if (!id || !tab) return EMPTY;
          return selectionSnapshot$.pipe(
            filter((snapshot) => snapshot.id === id && snapshot.committeeMatches && !snapshot.roleLoading && !snapshot.membersLoading),
            take(1),
            filter((snapshot) => snapshot.tabs.some((entry) => entry.key === tab)),
            map(() => tab)
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((tab) => {
        if (this.activeTab() === 'overview') {
          this.activeTab.set(tab);
        }
      });
  }

  private initializeCommittee(): Signal<Committee | null> {
    return toSignal(
      combineLatest([this.route.paramMap, toObservable(this.refresh)]).pipe(
        switchMap(([params]) => {
          const committeeId = params?.get('id');
          if (!committeeId) {
            this.errorType.set('not-found');
            this.error.set(true);
            this.loading.set(false);
            return of(null);
          }

          this.error.set(false);
          this.errorType.set(null);

          // Only show full loading spinner on initial load, not on silent refreshes.
          // `committeeRefreshing` flips for both, so role-based UI (CTAs, banners) stays
          // accurate during silent refreshes after join/leave actions.
          if (!this.committee()) {
            this.loading.set(true);
          }
          this.committeeRefreshing.set(true);
          this.accessFinalizing.set(false);
          this.deferredToClient = false;

          // `this.committee()` holds the *previous* committee until this switchMap's read emits, so
          // navigating between groups (e.g. a parent/subgroup link) would otherwise misread a still-
          // loading different group as a silent refresh and skip the retry window (Cursor Bugbot).
          // Vanity `/groups/<slug>` routes keep the slug in the param while `committee.uid` is the
          // UUID — treat slug and UID as the same committee (GH-2072).
          const isInitialLoad = !committeeRouteIdMatches(committeeId, this.committee());

          return this.readCommitteeToleratingPropagation(committeeId, isInitialLoad).pipe(
            finalize(() => {
              // On the server a denial leaves the spinner up: the terminal call belongs to the
              // client, which re-fetches after hydration.
              if (!this.deferredToClient) {
                this.loading.set(false);
              }
              this.committeeRefreshing.set(false);
            })
          );
        })
      ),
      { initialValue: null }
    );
  }

  /**
   * Reads the committee, treating an authorization denial as provisional rather than terminal —
   * but only on the initial load (`isInitialLoad`). A silent refresh (e.g. after `handleLeaveRequest`
   * calls `refreshCommittee()`) reaches this same pipeline with a committee already on screen; a 403
   * there is far more likely a real, deliberate access change than propagation lag, and retrying it
   * would flash "Finalizing your access" — copy aimed at users who just joined — over an intentional
   * leave (Cursor Bugbot).
   *
   * Accepting an invite writes the membership before the `committee:{uid}#member` FGA tuple is
   * applied, so a cold arrival can be denied for a few hundred milliseconds. Retrying briefly
   * absorbs that window; the denial only becomes terminal once the window is exhausted.
   *
   * Resolves on any non-403. It deliberately does not wait for `my_role` the way the sibling poll
   * does — the committee read is available to non-members, and an auditor or viewer legitimately
   * has no role, so requiring one would strand them in the retry.
   *
   * Two properties this relies on, both load-bearing:
   * - It runs inside the `refresh`-driven pipeline, so Try Again re-engages a full window rather
   *   than a single read, and `switchMap` cancels any window still in flight. That re-engagement
   *   is what carries the guarantee past this bounded window.
   * - Authenticated responses are not transfer-cached (`authentication.interceptor.ts:37-45` sets
   *   `withCredentials` and a `Cookie` header, and `app.config.ts` does not set
   *   `includeRequestsWithAuthHeaders`), so the client always re-fetches after hydration and gets
   *   its own window. Enabling that option would suppress the re-fetch and silently weaken this.
   *
   * A 403 with a known pending invite for this group is an *expected* denial, not propagation lag —
   * it resolves immediately (skipping the window) so `pendingInvitationFromRoute` can render
   * Accept/Decline right away instead of behind a misleading "Finalizing" flash (Cursor Bugbot).
   */
  private readCommitteeToleratingPropagation(committeeId: string, isInitialLoad: boolean): Observable<Committee | null> {
    // Consumed once per read, not per retry attempt — every retry inside attemptRead below shares
    // this same captured value, so a skipCache request still skips cache across its retry window.
    const skipCache = this.skipCacheOnNextRefresh();
    this.skipCacheOnNextRefresh.set(false);
    const attemptRead = (retriesLeft: number, deniedBefore: boolean): Observable<Committee | null> =>
      this.committeeService.getCommittee(committeeId, { skipCache, auditor: true }).pipe(
        tap((committee) => {
          this.accessFinalizing.set(false);
          // Authorization cleared but the membership index hasn't caught up. Hand that second,
          // separate wait to the mechanism already built for it instead of widening this retry.
          if (deniedBefore && committee && !committee.my_role) {
            this.refreshCommitteeAfterMembershipChange();
          }
        }),
        catchError((err: HttpErrorResponse) => {
          const status = err?.status;

          // Only an authorization denial on the initial load is provisional; everything else
          // (including a 403 on a silent refresh) keeps its existing immediate, terminal handling.
          if (status !== 403 || !isInitialLoad) {
            this.applyCommitteeLoadError(status);
            return of(null);
          }

          const hasPendingInvite = !!findPendingInvitationForCommittee(
            this.invitationService.pendingInvitations(),
            this.invitationService.resolvedInviteUids(),
            committeeId
          );
          if (hasPendingInvite) {
            this.applyCommitteeLoadError(status);
            return of(null);
          }

          if (!isPlatformBrowser(this.platformId)) {
            this.deferredToClient = true;
            this.transferState.set(this.ssrDeniedCommitteeKey, committeeId);
            return of(null);
          }

          if (retriesLeft > 0) {
            if (!this.accessFinalizing()) {
              this.accessFinalizing.set(true);
              console.info('[committee-view] access retry window engaged', { committee_uid: committeeId });
            }
            return timer(ACCESS_RETRY_INTERVAL_MS).pipe(switchMap(() => attemptRead(retriesLeft - 1, true)));
          }

          console.warn('[committee-view] access retry window exhausted', { committee_uid: committeeId });
          this.applyCommitteeLoadError(status);
          return of(null);
        })
      );

    // If the server was denied, seed the client's first attempt as "already denied once" so a 200
    // that still lacks `my_role` starts the membership catch-up poll instead of looking like an
    // ordinary visitor's read.
    const deniedByServer = isInitialLoad && this.consumeSsrDeniedFlag(committeeId);
    return attemptRead(ACCESS_RETRY_ATTEMPTS, deniedByServer);
  }

  /** One-shot: clears the flag on read so a later navigation to the same id doesn't reuse it. */
  private consumeSsrDeniedFlag(committeeId: string): boolean {
    if (!isPlatformBrowser(this.platformId) || !this.transferState.hasKey(this.ssrDeniedCommitteeKey)) {
      return false;
    }
    const deniedUid = this.transferState.get(this.ssrDeniedCommitteeKey, '');
    this.transferState.remove(this.ssrDeniedCommitteeKey);
    return deniedUid === committeeId;
  }

  private applyCommitteeLoadError(status: number | undefined): void {
    // Every terminal exit from the retry window must clear this itself: `accessFinalizing` can
    // already be true from an earlier retry in the same window, and the template checks it before
    // `error()`, so a stale true here would strand the page on "Finalizing your access" forever
    // (Cursor Bugbot).
    this.accessFinalizing.set(false);
    if (status === 403) {
      this.errorType.set('access-denied');
    } else if (status === 404) {
      this.errorType.set('not-found');
    } else {
      this.errorType.set('server-error');
    }
    this.error.set(true);
    this.messageService.add({
      severity: 'error',
      summary: 'Error',
      detail: status === 404 ? 'Group not found' : 'Failed to load group details',
    });
  }

  private initializeMembers(): Signal<CommitteeMember[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.membersRefresh)]).pipe(
        switchMap(([committee]) => {
          this.membersLoadedFor.set(null);
          this.membersError.set(false);
          // Skip the roster fetch when member_visibility hides it from this caller (server enforces too)
          if (!committee?.uid || !canViewCommitteeRoster(committee)) {
            this.membersLoading.set(false);
            return of([]);
          }

          this.membersLoading.set(true);

          return this.committeeService.getCommitteeMembers(committee.uid, new HttpParams().set('require_complete', 'true')).pipe(
            tap(() => this.membersLoadedFor.set(committee.uid)),
            catchError(() => {
              this.membersError.set(true);
              return of([]);
            }),
            finalize(() => this.membersLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initializeMemberDataIssueCount(): Signal<number> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.membersRefresh), toObservable(this.memberDataIssuesEnabled)]).pipe(
        // startWith(0) clears the previous group's count while the new one loads, since this view is reused across /groups/:id.
        switchMap(([committee, , enabled]) =>
          enabled && committee?.uid && canManageCommitteeMembers(committee)
            ? this.committeeService.getCommitteeMemberDataIssueCount(committee.uid).pipe(startWith(0))
            : of(0)
        )
      ),
      { initialValue: 0 }
    );
  }

  private initializeInvites(): Signal<CommitteeInvite[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.membersRefresh)]).pipe(
        switchMap(([committee]) => {
          // Writers need pending invites for direct-add stale-invite cleanup even in closed mode;
          // the Pending Invitations card is hidden separately in committee-members.
          if (!committee?.uid || !canManageCommitteeMembers(committee)) {
            this.invitesLoading.set(false);
            return of([] as CommitteeInvite[]);
          }

          this.invitesLoading.set(true);

          return this.committeeService.getCommitteeInvites(committee.uid).pipe(
            // Only pending invites belong on the roster — accepted ones are already members,
            // and declined/revoked ones shouldn't block re-inviting. Status casing varies
            // upstream, so compare case-insensitively.
            map((invites) => invites.filter((invite) => (invite.status ?? '').toLowerCase() === 'pending')),
            catchError(() => of([] as CommitteeInvite[])),
            finalize(() => this.invitesLoading.set(false))
          );
        })
      ),
      { initialValue: [] as CommitteeInvite[] }
    );
  }

  private initializeApplications(): Signal<CommitteeJoinApplication[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.membersRefresh)]).pipe(
        switchMap(([committee]) => {
          if (!committee?.uid || !canManageCommitteeMembers(committee) || committee.join_mode !== 'application') {
            this.applicationsLoading.set(false);
            return of([] as CommitteeJoinApplication[]);
          }

          this.applicationsLoading.set(true);

          return this.committeeService.getCommitteeApplications(committee.uid).pipe(
            catchError(() => of([] as CommitteeJoinApplication[])),
            finalize(() => this.applicationsLoading.set(false))
          );
        })
      ),
      { initialValue: [] as CommitteeJoinApplication[] }
    );
  }

  private initCanAccessEngagement(): Signal<boolean> {
    // linkedSignal holds the last settled value through myRoleLoading() windows (silent refresh,
    // same-committee navigation gaps); eligibility is the server's `committee#auditor` field (GH-2407).
    return linkedSignal<{ committeeId: string | null; loading: boolean; eligible: boolean | undefined }, boolean>({
      source: () => {
        const committee = this.committee();
        const committeeId = this.committeeId();
        // committeeId() updates synchronously on navigation while committee() still holds the
        // previous group until initializeCommittee's async pipeline resolves — reading
        // committee().auditor in that gap would leak the previous group's grant onto the new
        // group's URL. Treat a route mismatch as unknown (fail closed), same as an omitted field.
        const matches = committeeRouteIdMatches(committeeId, committee);
        return {
          committeeId,
          loading: this.myRoleLoading() || !matches,
          // Tri-state on purpose: the server omits the field when its check fails, and the shared
          // Committee contract defines `undefined` as "unknown", never a denial.
          eligible: matches ? committee?.auditor : undefined,
        };
      },
      computation: (source, previous) => {
        const holdPrevious = previous && previous.source.committeeId === source.committeeId ? previous.value : false;
        if (source.loading) {
          return holdPrevious;
        }
        // Unknown (field omitted — not requested or a failed check): hold the last settled
        // same-committee value through it; closed only when there is no prior value, so a
        // transient FGA failure mid-refresh can't hide engagement from a verified caller.
        if (source.eligible === undefined) {
          return holdPrevious;
        }
        return source.eligible;
      },
    });
  }

  private initEngagement(): Signal<CommitteeEngagementResponse | null> {
    // One combined computed (not combineLatest over separate toObservable() sources) so the fields
    // — recomputed in the same signal flush — can't glitch through an inconsistent intermediate
    // tick that fires then immediately cancels a request (same reasoning as
    // committee-overview.component.ts's initDocuments). distinctUntilChanged only dedupes a
    // same-tuple re-emission — it does NOT suppress a silent refresh: like initDocuments, a
    // committee refresh flips roleLoading true then false through the tuple, which intentionally
    // cancels-and-refetches engagement (every refreshCommittee caller is membership/role-affecting,
    // so fresh rollups are wanted). The endpoint is Valkey-cached server-side but no-store on the
    // browser, so each such emission is a real round trip. membersRefresh is in the tuple so a
    // roster mutation (member added/removed) refetches engagement too — otherwise the members-tab
    // At-Risk count (client-joined against the fresh roster) and the overview card's server
    // summary could diverge until the next window switch.
    const engagementKey = computed(() => ({
      // The route's committee id updates synchronously on navigation (toSignal({requireSync:true})
      // on route.paramMap); `committee()` — and therefore `uid` below — only catches up once the
      // async committee fetch resolves. Comparing the two detects the in-between window where
      // engagement()/engagementLoading still reflect the PREVIOUS committee (Cursor Bugbot).
      // Vanity URLs keep a slug in the route while `uid` is the UUID (GH-2072).
      routeCommitteeId: this.committeeId(),
      uid: this.committee()?.uid ?? null,
      ssoGroupName: this.committee()?.sso_group_name,
      window: this.engagementWindow(),
      // FeatureFlagService.providerReady() — not initialized(), which only confirms user context was
      // applied to the LaunchDarkly client, not that the provider has actually streamed real flag
      // values yet (dealako). engagementMetricsEnabled() is a plain computed() that reads its
      // LaunchDarkly default (false) until the provider is ready, and the Overview card's template
      // gate reads that same signal directly (synchronous). This async switchMap pipeline lags a tick
      // behind, so without flagResolved below, the transient pre-ready false could get treated as a
      // genuine "flag off" terminal state, then flash the unavailable UI once the real (true) value
      // resolves and the template gate opens before this pipeline's next emission catches up (Cursor
      // Bugbot).
      flagResolved: this.featureFlagService.providerReady(),
      enabled: this.engagementMetricsEnabled(),
      roleLoading: this.myRoleLoading(),
      // Server-computed committee#auditor via canAccessEngagement (GH-2407) — not raw isVisitor(),
      // which only means "not a roster member" and would wrongly block non-roster writers/auditors.
      notEligible: !this.canAccessEngagement(),
      refresh: this.membersRefresh(),
    }));
    return toSignal(
      toObservable(engagementKey).pipe(
        // Suppress emissions entirely while there's no committee yet (matches initDocuments'
        // identical filter-before-switchMap shape) — the pipeline must not touch engagementLoading
        // at all during this phase, so it stays at its `true` initial value. Setting it `false` from
        // inside switchMap's old `!uid` branch fired on this very first tick (before the committee
        // fetch resolves), clearing the loading state prematurely and letting the unavailable/em-dash
        // states flash once the page's own spinner drops but before the real engagement fetch had a
        // chance to run (Cursor Bugbot).
        filter((key): key is typeof key & { uid: string } => key.uid !== null),
        distinctUntilChanged(
          (a, b) =>
            a.routeCommitteeId === b.routeCommitteeId &&
            a.uid === b.uid &&
            a.ssoGroupName === b.ssoGroupName &&
            a.window === b.window &&
            a.flagResolved === b.flagResolved &&
            a.enabled === b.enabled &&
            a.roleLoading === b.roleLoading &&
            a.notEligible === b.notEligible &&
            a.refresh === b.refresh
        ),
        switchMap(({ routeCommitteeId, uid, ssoGroupName, window, flagResolved, enabled, roleLoading, notEligible }) => {
          // SSR (or an unreachable LaunchDarkly client that never initializes) fails closed to the
          // flag's default and stays that way forever — terminal immediately, no reason to wait.
          if (!isPlatformBrowser(this.platformId)) {
            this.engagementLoading.set(false);
            return of(null);
          }
          // Flag hasn't resolved a real value yet -- hold rather than treat the transient
          // pre-init default as a genuine "flag off" terminal state (see flagResolved comment above).
          if (!flagResolved) {
            return EMPTY;
          }
          // Flag resolved and genuinely off: the gated UI renders nothing, so a request would be
          // pure waste.
          if (!enabled) {
            this.engagementLoading.set(false);
            return of(null);
          }
          // Navigated to a different committee, but `committee()` (and thus `uid`) hasn't caught up
          // yet: `engagement()` still holds the PREVIOUS committee's data while `engagementWindow`
          // has already reset (linkedSignal keyed on committeeId, same tick as the route change) —
          // rendering that stale payload under the reset window pills would show mismatched
          // committee/window data with no loading indicator. Clear immediately (not EMPTY, which
          // would preserve it) and show the skeleton. Distinct from an ordinary same-committee
          // roleLoading refresh below, where the still-valid prior data should keep rendering.
          // Vanity slugs must not be treated as a different committee than the loaded UID (GH-2072).
          if (!committeeRouteIdMatches(routeCommitteeId, { uid, sso_group_name: ssoGroupName })) {
            this.engagementLoading.set(true);
            return of(null);
          }
          // Role still resolving (e.g. mid silent-refresh) — hold current state rather than fire a
          // request that the eligibility check below might immediately invalidate.
          if (roleLoading) {
            return EMPTY;
          }
          // Not eligible per canAccessEngagement: skip the guaranteed-403 fetch entirely, matching
          // initDocuments' "don't issue a GET nothing will display" precedent. The Overview card is
          // gated on the same canAccessEngagement value (passed down as an input), so nothing would
          // render this response anyway.
          if (notEligible) {
            this.engagementLoading.set(false);
            return of(null);
          }
          this.engagementLoading.set(true);
          // Errors (including the expected 403 for non-auditor members) resolve to null inside the
          // service — the tabs degrade to their "attendance unavailable" states, roster unaffected.
          // tap on emission, not finalize: finalize also fires when switchMap cancels this in-flight
          // request (e.g. roleLoading flips true mid-refresh), which would clear engagementLoading
          // while engagement() still holds stale data — a visible flicker to the unavailable state on
          // every silent role refresh. Mirrors initDocuments' identical reasoning in
          // committee-overview.component.ts.
          return this.committeeService.getCommitteeEngagement(uid, window).pipe(tap(() => this.engagementLoading.set(false)));
        })
      ),
      { initialValue: null }
    );
  }

  private initSubGroups(): Signal<Committee[]> {
    return toSignal(
      toObservable(this.committee).pipe(
        filter((c): c is Committee => !!c?.uid),
        switchMap((c) => {
          this.subGroupsLoading.set(true);
          return this.committeeService.getChildCommittees(c.uid).pipe(
            catchError(() => of([])),
            finalize(() => this.subGroupsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  private initParentGroup(): Signal<Committee | null> {
    return toSignal(
      toObservable(this.committee).pipe(
        switchMap((c) => {
          if (!c?.parent_uid) {
            return of(null);
          }
          return this.committeeService.fetchCommittee(c.parent_uid).pipe(catchError(() => of(null)));
        })
      ),
      { initialValue: null }
    );
  }

  private initAssociatedMailingLists(): Signal<GroupsIOMailingList[]> {
    return toSignal(
      toObservable(this.committee).pipe(
        filter((c): c is Committee => !!c?.uid),
        switchMap((c) => {
          return this.mailingListService.getMailingListsByCommittee(c.uid).pipe(catchError(() => of([])));
        })
      ),
      { initialValue: [] }
    );
  }

  private initUpcomingMeetings(): Signal<Meeting[]> {
    const committeeUid$ = toObservable(this.committee).pipe(
      filter((c): c is Committee => !!c?.uid),
      map((c) => c.uid),
      // A refresh (e.g. a description save) re-emits a new Committee object with the same uid —
      // skip the redundant meetings round-trip when the id itself hasn't changed.
      distinctUntilChanged()
    );

    // The composer opens as a drawer over this page and closes back onto it instead of navigating, so
    // this list is what the organizer looks at straight after creating or editing a meeting from the
    // Meetings tab. `combineLatest` needs both sources before it emits, so the counter's replayed
    // value is folded into the first fetch rather than doubling it — including on a mount that comes
    // after earlier saves, where the replay is already non-zero.
    return toSignal(
      combineLatest([committeeUid$, toObservable(this.composer.saveCount)]).pipe(
        switchMap(([uid]) => {
          this.meetingsLoading.set(true);
          // Not skip_registrants: this list is now shared with the Meetings tab, which needs
          // full registrant data on each meeting (see committee-meetings.component.ts).
          return this.meetingService.getMeetingsByCommittee(uid).pipe(
            catchError((err) => {
              console.error('Failed to load committee meetings:', err);
              return of([]);
            }),
            finalize(() => this.meetingsLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /**
   * Pre-fetches votes for this committee so the Votes tab badge count is available before the
   * user first opens the tab. Only fetches when the committee has voting enabled and the current
   * user has some form of access (member role or writer). Mirrors initializeMembers' pattern of
   * reading access state from the committee object to avoid signal timing issues.
   */
  private initVotes(): Signal<Vote[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.votesRefresh)]).pipe(
        switchMap(([committee]) => {
          const silent = this.votesRefreshSilent;
          this.votesRefreshSilent = false;
          // Only fetch if voting is enabled and the user has access (member or admin, not visitor).
          if (!committee?.uid || !committee.enable_voting || (!committee.my_role && !committee.writer)) {
            this.votesLoading.set(false);
            return of([]);
          }
          if (!silent) this.votesLoading.set(true);
          return this.voteService.getVotesByCommittee(committee.uid).pipe(
            // mergeRecentlyCreatedVotes (GH-4007) inserts a just-created/cloned vote that is missing
            // from the page entirely while the search index catches up — scoped to this committee so
            // a vote created elsewhere can't leak in. getVotesByCommittee is unpaginated (returns the
            // full list in one call), so isFirstPage defaults true with no duplication risk.
            //
            // Runs on the RAW fetched rows, before the opened-overlay (Copilot/dealako, GH-4007 round
            // 4): the created-carrier's eviction check reads `vote.status`, and if the opened overlay
            // ran first it would see an already-rebadged Active row and evict the carrier while the
            // index is still actually lagging — losing the new vote again once it converges.
            map((votes) => this.voteService.mergeRecentlyCreatedVotes(votes, { committeeUid: committee.uid })),
            // Optimistic merge (GH-2730): overlay just-opened votes' known-active status over stale
            // index rows — same transformation the child component previously applied.
            map((votes) => this.voteService.mergeRecentlyOpenedVotes(votes)),
            tap(() => (this.votesCommitteeUid = committee.uid)),
            catchError(() => {
              // A failed background poll keeps the current rows without a toast; the new array re-arms
              // the poll so it retries while the carrier window is still live (GH-4078). The rows are
              // kept only when they were fetched for this same committee, so a poll can never surface
              // another committee's votes (keyed on the fetch, not each row's committee_uid, because a
              // multi-committee vote carries only its primary committee there).
              if (silent) return of(this.votesCommitteeUid === committee.uid ? [...this.rawVotes()] : []);
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load votes. Please try again.' });
              return of([]);
            }),
            finalize(() => this.votesLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /**
   * Pre-fetches surveys for this committee so the Surveys tab badge count is available before the
   * user first opens the tab. Only fetches when the user has member or admin access.
   */
  private initSurveys(): Signal<Survey[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.surveysRefresh)]).pipe(
        switchMap(([committee]) => {
          // Only fetch when the user has access (member or admin, not a visitor).
          if (!committee?.uid || (!committee.my_role && !committee.writer)) {
            this.surveysLoading.set(false);
            return of([]);
          }
          this.surveysLoading.set(true);
          return this.surveyService.getSurveysByCommittee(committee.uid, 'last_modified_at.desc').pipe(
            catchError(() => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load surveys. Please try again.' });
              return of([]);
            }),
            finalize(() => this.surveysLoading.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /**
   * Counts this committee's documents so the Documents tab badge is available before the user first
   * opens the tab. Uses the query service count endpoint, so no document rows are fetched. Resolves to
   * null on failure, which keeps the badge hidden.
   */
  private initDocumentCount(): Signal<number | null> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.documentsRefresh)]).pipe(
        switchMap(([committee]) => {
          if (!committee?.uid) {
            this.documentCountLoading.set(false);
            return of(null);
          }
          this.documentCountLoading.set(true);
          return this.documentService.getCommitteeDocumentCount(committee.uid).pipe(finalize(() => this.documentCountLoading.set(false)));
        })
      ),
      { initialValue: null }
    );
  }

  /** Case-insensitive email OR username match against an auditor list (committee-scoped or inherited). */
  private isCallerInAuditorList(auditors: CommitteeUser[] | undefined): boolean {
    const email = this.userService.user()?.email?.toLowerCase();
    const username = this.userService.viewerUsername()?.toLowerCase();
    if (!email && !username) return false;
    return auditors?.some((u) => (email && u.email?.toLowerCase() === email) || (username && u.username?.toLowerCase() === username)) ?? false;
  }

  /** Accepts a `backProject` navigation-state value only when it looks like a project slug. */
  private resolveBackProject(value: unknown): string | null {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
  }

  /** Accepts a `backLens` navigation-state value only for the two lenses a scoped list can be on. */
  private resolveBackLens(value: unknown): 'foundation' | 'project' | null {
    return value === 'foundation' || value === 'project' ? value : null;
  }

  /** Accepts a `backPath` navigation-state value only when it is an allowed list route. */
  private resolveBackPath(requested: unknown): string {
    return typeof requested === 'string' && COMMITTEE_BACK_PATHS.includes(requested) ? requested : '/groups';
  }
}
