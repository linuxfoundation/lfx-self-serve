// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, DOCUMENT, isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  PLATFORM_ID,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type {
  BriefMetrics,
  LinkedInScheduleUpdateChange,
  LinkedInTargetingUpdateSubmission,
  RedditTargetingUpdateSubmission,
  BriefMetricsRow,
  CampaignBidChange,
  CampaignBidOutcome,
  CampaignConfirmedBid,
  CampaignBudgetChange,
  CampaignBudgetOutcome,
  CampaignBudgetPacingRead,
  CampaignIndexDoc,
  CampaignMonitorConnections,
  CampaignMonitorResponse,
  CampaignNegativeKeywordsRequestState,
  CampaignOptimizeFinding,
  CampaignOptimizeLever,
  CampaignPlatform,
  CampaignRow,
  CampaignServiceMetaAdStatusChange,
  CampaignToggleAction,
  CampaignToggleStatus,
  DateRangeOption,
  KeywordActionPlatform,
  KeywordActionType,
  KeywordMetrics,
  KeywordMetricsResponse,
  KeywordTargetingPlatform,
  LinkedInAccount,
  LinkedInActionItem,
  LinkedInMonitorResponse,
  MetaAccountOption,
  MetaActionItem,
  MetaAdAddAccess,
  MetaAdAddPanelRequest,
  MetaAdSetToggleOutcome,
  MetaAdSetToggleRequest,
  KeywordActionOutcome,
  MetaMonitorResponse,
  MicrosoftKeywordActionRequest,
  MonitorAccountPickerOption,
  NegativeKeywordCampaignPlatform,
  OptimizeActionItemView,
  OptimizeReportBackedPanelDef,
  OptimizeReportBackedPanelState,
  RedditAccountOption,
  RedditActionItem,
  RedditEntityPanelRequest,
  RedditEntityRowOutcome,
  RedditKeywordNegativeTarget,
  RedditMonitorResponse,
  ReportBackedMonitorPlatform,
  ReportBackedMonitorResponse,
  GoogleKeywordAddAdGroupOption,
} from '@lfx-one/shared/interfaces';
import {
  BID_WRITABLE_CAMPAIGN_PLATFORMS,
  BUDGET_WRITABLE_CAMPAIGN_PLATFORMS,
  CAMPAIGN_BID_BLOCKED_BUSY_REASON,
  CAMPAIGN_BID_BLOCKED_STALE_REASON,
  CAMPAIGN_BID_CONFLICT_MESSAGE,
  CAMPAIGN_BID_UNAVAILABLE_PLATFORM_REASON,
  CAMPAIGN_BID_UNAVAILABLE_UNPROVISIONED_REASON,
  CAMPAIGN_BUDGET_BLOCKED_AD_SET_REASON,
  CAMPAIGN_BUDGET_BLOCKED_OTHER_CHANGE_REASON,
  CAMPAIGN_BUDGET_BLOCKED_BID_REASON,
  CAMPAIGN_BUDGET_BLOCKED_PACING_CHECK_REASON,
  CAMPAIGN_BUDGET_BLOCKED_STALE_REASON,
  CAMPAIGN_BUDGET_BLOCKED_TOGGLE_REASON,
  CAMPAIGN_BUDGET_CONFLICT_MESSAGE,
  CAMPAIGN_BUDGET_UNAVAILABLE_PLATFORM_REASON,
  CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON,
  CAMPAIGN_BUDGET_X_LIFETIME_REASON,
  CAMPAIGN_FINDING_ALREADY_PAUSED_REASON,
  CAMPAIGN_NEGATIVE_KEYWORDS_UNAVAILABLE_UNPROVISIONED_REASON,
  CAMPAIGN_OPTIMIZE_LEVER_LABELS,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_TOGGLE_CONFLICT_MESSAGE,
  CAMPAIGN_TOGGLE_DONE_VERBS,
  CAMPAIGN_TOGGLE_FAILURE_MESSAGES,
  CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES,
  CAMPAIGN_TOGGLE_LABELS,
  CAMPAIGN_TOGGLE_PENDING_VERBS,
  ACCOUNT_MONITOR_METRICS_DISABLED_CODE,
  CAMPAIGN_UNAVAILABLE_DEFAULT_REASON,
  CAMPAIGN_UNAVAILABLE_DEPLOYMENT_REASON,
  CAMPAIGN_UNAVAILABLE_PLATFORM_REASON,
  CAMPAIGN_UNAVAILABLE_REASONS,
  DEFAULT_CAMPAIGN_BID_TYPE,
  KEYWORD_ACTION_OUTCOME_CLASSES,
  KEYWORD_ACTION_OUTCOME_LABELS,
  META_AD_SET_BLOCKED_BUSY_REASON,
  META_AD_SET_BLOCKED_STALE_REASON,
  META_AD_SET_UNCONFIRMED_MESSAGE,
  META_AD_UNCONFIRMED_MESSAGE,
  NO_META_AD_ADD_ACCESS,
  META_AD_SETS_CAMPAIGN_PLATFORM,
  META_AD_SETS_UNAVAILABLE_UNPROVISIONED_REASON,
  MONITOR_CUTOVER_MISMATCH_CODE,
  MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE,
  KEYWORD_TARGETING_CAMPAIGN_PLATFORMS,
  KEYWORD_TARGETING_UNAVAILABLE_UNPROVISIONED_REASON,
  NEGATIVE_KEYWORD_CAMPAIGN_PLATFORMS,
  PLATFORM_BRAND_COLORS,
  TOGGLEABLE_CAMPAIGN_PLATFORMS,
  campaignResumeAdoptedReason,
  campaignToggleAction,
  LINKEDIN_SCHEDULE_UPDATE_NOT_INDEXED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_NOT_OFFERED_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
  LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_PLATFORM,
  normalizeCampaignStatus,
} from '@lfx-one/shared/constants';
import {
  campaignActionItemLever,
  campaignBiddingSummary,
  linkedInBidCurrencyWanted,
  campaignMonitorActionItemManagedElsewhere,
  campaignMonitorManagedElsewhere,
  campaignMonitorProvenance,
  campaignEtagVersion,
  campaignLabelColumns,
  isGoogleDisplayTableCampaign,
  keywordActionKey,
  keywordIdentityKey,
  campaignScheduleUpdateCopy,
  campaignScheduleUpdatePlatform,
  campaignScheduleUpdateUnavailableReason,
  linkedInScheduleUpdateBlockedReason,
  linkedInTargetingUpdateBlockedReason,
  linkedInTargetingUpdatePayload,
  linkedInTargetingUpdateUnavailableReason,
  metaAdSetCampaignEligibility,
  metaAdAddAnswer,
  metaAdSetDirectionAllowed,
  monitorAccountPickerOptions,
  monitorAccountPickerSelection,
  redditAdCreativeAllowed,
  redditAdCreativeFailureOutcome,
  redditAdCreativeSuccessOutcome,
} from '@lfx-one/shared/utils';
import { googleBidStrategyOfferedFor } from '@lfx-one/shared/utils/campaign-google-bid-strategy.utils';
import { googleKeywordAddAdGroups, googleKeywordAddOfferedFor } from '@lfx-one/shared/utils/campaign-google-keyword-add.utils';
import { googleNegativesOfferedFor } from '@lfx-one/shared/utils/campaign-google-negatives.utils';
import { REDDIT_ENTITIES_BLOCKED_STALE_REASON } from '@lfx-one/shared/constants/campaign-reddit-entity-status.constants';
import {
  redditEntitiesBlockedReason,
  redditEntitiesOffered as redditEntitiesOfferedFor,
  redditEntitiesUnavailableReason,
  redditEntityCampaignEligibility,
  redditEntityDirectionAllowed,
  redditEntityFailureOutcome,
  redditEntityOutcomeTone,
  redditEntitySuccessOutcome,
  redditEntityValidatorAfter,
} from '@lfx-one/shared/utils/campaign-reddit-entity-status.utils';
import { AdsCurrencyPipe, AdsPctPipe, EventLabelPipe, PacingClassPipe, PriorityClassPipe, QualityScoreClassPipe } from '@pipes/campaign-optimization.pipe';
import { metaAdAddFailure, metaAdFailureOutcome, metaAdSetFailureOutcome, metaAdSetWriteLeftValidatorKnown } from '@shared/utils/campaign-ad-set-error.utils';
import { campaignBidFailureOutcome } from '@shared/utils/campaign-bid-error.utils';
import { linkedInScheduleUpdateFailureOutcome } from '@shared/utils/campaign-linkedin-schedule-update-error.utils';
import { linkedInTargetingUpdateFailureOutcome } from '@shared/utils/campaign-linkedin-targeting-update-error.utils';
import { redditTargetingUpdateFailureOutcome } from '@shared/utils/campaign-reddit-targeting-update-error.utils';
import {
  REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE,
  REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK,
  REDDIT_TARGETING_UPDATE_KEYWORD_BUSY_REASON,
  REDDIT_TARGETING_UPDATE_PLATFORM,
} from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import { redditTargetingUpdateUnavailableReason } from '@lfx-one/shared/utils/campaign-reddit-targeting-update.utils';
import { campaignBudgetFailureOutcome } from '@shared/utils/campaign-budget-error.utils';
import { isDailyOnlyBudgetPlatform, readCampaignBudgetPacing } from '@shared/utils/campaign-budget-pacing.utils';
import {
  classifyCampaignWriteFailure,
  isBffErrorEnvelope,
  isCampaignResumeRefusal,
  isImpersonationReadOnlyRefusal,
  readCampaignWriteErrorMessage,
} from '@shared/utils/campaign-write-error.utils';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { CampaignLinkedInBidCurrencyService } from '@services/campaign-linkedin-bid-currency.service';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { CampaignRemovedKeywordsService } from '@services/campaign-removed-keywords.service';
import { campaignNegativeKeywordsKey } from '@shared/utils/campaign-negative-keywords.utils';
import { CampaignService } from '@services/campaign.service';
import { MessageService } from 'primeng/api';
import { catchError, EMPTY, map, type Observable, of, skip, switchMap, take, type Subscription } from 'rxjs';

import { CampaignBidFormComponent } from '../campaign-bid-form/campaign-bid-form.component';
import { CampaignBudgetFormComponent } from '../campaign-budget-form/campaign-budget-form.component';
import { CampaignKeywordTargetingPanelComponent } from '../campaign-keyword-targeting-panel/campaign-keyword-targeting-panel.component';
import { CampaignGoogleConversionsByActionPanelComponent } from '../campaign-google-conversions-by-action-panel/campaign-google-conversions-by-action-panel.component';
import { CampaignGoogleSearchTermsPanelComponent } from '../campaign-google-search-terms-panel/campaign-google-search-terms-panel.component';
import { CampaignLiveMetricsComponent } from '../campaign-live-metrics/campaign-live-metrics.component';
import { CampaignNegativeKeywordsFormComponent } from '../campaign-negative-keywords-form/campaign-negative-keywords-form.component';
import { GoogleBidStrategyCardComponent } from '../google-bid-strategy-card/google-bid-strategy-card.component';
import { GoogleKeywordAddComponent } from '../google-keyword-add/google-keyword-add.component';
import { GoogleNegativesPanelComponent } from '../google-negatives-panel/google-negatives-panel.component';
import { CampaignSettingsDrawerComponent } from '../campaign-settings-drawer/campaign-settings-drawer.component';
import { LinkedInEndDateFormComponent } from '../linkedin-end-date-form/linkedin-end-date-form.component';
import { LinkedInTargetingUpdateFormComponent } from '../linkedin-targeting-update-form/linkedin-targeting-update-form.component';
import { RedditTargetingUpdateFormComponent } from '../reddit-targeting-update-form/reddit-targeting-update-form.component';
import { MetaAdSetsPanelComponent } from '../meta-ad-sets-panel/meta-ad-sets-panel.component';
import { RedditEntitiesPanelComponent } from '../reddit-entities-panel/reddit-entities-panel.component';
import { MicrosoftKeywordsTableComponent } from '../microsoft-keywords-table/microsoft-keywords-table.component';
import { RedditKeywordsTableComponent } from '../reddit-keywords-table/reddit-keywords-table.component';
import { OptimizationWriteStateService } from './optimization-write-state.service';

@Component({
  selector: 'lfx-optimization-tab',
  imports: [
    DecimalPipe,
    AdsCurrencyPipe,
    AdsPctPipe,
    CampaignBidFormComponent,
    CampaignBudgetFormComponent,
    CampaignGoogleConversionsByActionPanelComponent,
    CampaignGoogleSearchTermsPanelComponent,
    CampaignKeywordTargetingPanelComponent,
    CampaignLiveMetricsComponent,
    CampaignNegativeKeywordsFormComponent,
    GoogleBidStrategyCardComponent,
    GoogleKeywordAddComponent,
    GoogleNegativesPanelComponent,
    CampaignSettingsDrawerComponent,
    EventLabelPipe,
    LinkedInEndDateFormComponent,
    LinkedInTargetingUpdateFormComponent,
    RedditTargetingUpdateFormComponent,
    MetaAdSetsPanelComponent,
    RedditEntitiesPanelComponent,
    MicrosoftKeywordsTableComponent,
    NgTemplateOutlet,
    PacingClassPipe,
    PriorityClassPipe,
    QualityScoreClassPipe,
    RedditKeywordsTableComponent,
  ],
  templateUrl: './optimization-tab.component.html',
  styleUrl: './optimization-tab.component.scss',
})
export class OptimizationTabComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  // Per-campaign write state lives on the campaigns page so it survives a tab switch (#7533); see
  // `OptimizationWriteStateService`. A tab mounted without the page (a spec, a story) holds its own.
  private readonly writeState = inject(OptimizationWriteStateService, { optional: true }) ?? new OptimizationWriteStateService();
  // Provided at app root and rendered by `app.component`, OUTSIDE the `@switch` that owns this
  // tab. That is what makes it the right surface for a toggle outcome: the request now outlives
  // the component, so its result has to land somewhere the component's destruction cannot take
  // with it.
  private readonly messageService = inject(MessageService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly keywordTargetingService = inject(CampaignKeywordTargetingService);
  private readonly linkedInBidCurrencyService = inject(CampaignLinkedInBidCurrencyService);
  // Both serve the finding levers' focus hand-off: `afterNextRender` needs an injector outside the
  // constructor, and the editor it focuses is rendered by this template a tick after it opens.
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  /**
   * The zone a campaign's Created date is dated in: the viewer's own in the browser (`undefined`), and none
   * during a server render (`null`, shown as "—"), so the server's UTC day is never rendered (#4983).
   */
  private readonly labelTimeZone: null | undefined = isPlatformBrowser(inject(PLATFORM_ID)) ? undefined : null;

  /**
   * The campaigns this brief created, or `null` when the list has not been loaded.
   *
   * `null` and `[]` are deliberately different and must stay so: `null` is "we have not asked, or
   * the read failed", `[]` is "the index says this brief has none". Collapsing them would render
   * a confident "no campaigns" over a failed read — for campaigns that may be live and spending.
   *
   * NOT `campaigns`: that name is taken by the Google Ads monitor's own list on this component,
   * which is a different set from a different source. Two lists of campaigns under one name would
   * be a real ambiguity, not a naming nit.
   */
  public readonly briefCampaigns = input<CampaignIndexDoc[] | null>(null);

  /** True when an empty list may simply not be indexed yet, rather than genuinely empty. */
  public readonly campaignsPossiblyStale = input(false);

  /**
   * Negative keywords the brief generated from the event page, passed straight through to every
   * negative-keyword editor this tab opens.
   *
   * A suggestion the editor opens pre-filled with, never a value this tab sends: nothing leaves
   * until the operator presses that editor's own button. A Search campaign may already carry them
   * from its create (the Implement tab sends the same list, #4991); every other platform takes
   * negatives only here, after the campaign exists.
   *
   * `null` is a brief that carries none — generated before this shipped, or a generation that
   * produced nothing — and the editors open blank, as they did before this input.
   */
  public readonly suggestedNegativeKeywords = input<string[] | null>(null);

  /**
   * True when the campaign list READ FAILED, as opposed to never having been asked for.
   *
   * `briefCampaigns` is `null` for both, and rendering nothing for both makes an outage
   * indistinguishable from a fresh page — the failure-as-absence shape. This input is what lets
   * the tab say so, and offer the retry, for campaigns that may still be spending.
   */
  public readonly campaignsUnavailable = input(false);

  /**
   * Whether this deployment can service a pause/resume at all, reported by the server with the
   * list (`CampaignListResult.statusToggleEnabled`).
   *
   * The list read is ungated while the toggle route refuses every UUID unless
   * `LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE` is on. The chart now ships that flag `"true"`,
   * so the common case is enabled — but the flag is read per request from the environment, so a
   * values override or a not-yet-rolled chart still turns it off underneath this tab. Without
   * this the tab renders a row of controls whose every click 400s, which an operator reads as the
   * campaign refusing to stop rather than as a capability nobody enabled.
   *
   * Defaults to `false`: withholding a control for one request is cheap, offering a doomed one on
   * a spending campaign is not.
   */
  public readonly statusToggleEnabled = input(false);

  /** Emitted when the operator asks to re-read a failed campaign list; the parent owns the read. */
  public readonly retryCampaigns = output<void>();

  /** The project the campaigns belong to; the toggle is addressed per-project upstream. */
  public readonly projectSlug = input('');

  /** The brief the campaigns belong to; part of the campaign's upstream address. */
  public readonly briefId = input('');

  /**
   * Whether this deployment sends custom LinkedIn targeting (`CampaignListResult.linkedInTargetingEnabled`), which the
   * targeting change on LinkedIn rows needs (#7404): its editor searches the same facets, and the BFF answers 404 while off.
   */
  public readonly linkedInTargetingEnabled = input(false);

  /**
   * Whether LinkedIn rows offer **Change end date** (`CampaignListResult.linkedInScheduleUpdateEnabled`, #7462): the BFF
   * answers 404 while its flag is off.
   */
  public readonly linkedInScheduleUpdateEnabled = input(false);
  /**
   * Whether Reddit rows offer **Change end date** (`CampaignListResult.redditScheduleUpdateEnabled`, #7515): the BFF
   * answers 404 for a Reddit end-date change while its flag is off.
   */
  public readonly redditScheduleUpdateEnabled = input(false);
  /**
   * Whether Google Ads rows offer **Change end date**, with an optional start date (`CampaignListResult.googleScheduleUpdateEnabled`, #7548): the BFF
   * answers 404 for a Google Ads date change while its flag is off.
   */
  public readonly googleScheduleUpdateEnabled = input(false);
  /**
   * Whether Meta rows offer **Change end date** (`CampaignListResult.metaScheduleUpdateEnabled`, #7952): the BFF answers
   * 404 for a Meta end-date change while its flag is off.
   */
  public readonly metaScheduleUpdateEnabled = input(false);
  /** Whether a Reddit row's keyword-targeting panel offers **Add keywords** (`CampaignListResult.redditKeywordAddEnabled`, #7495). */
  public readonly redditKeywordAddEnabled = input(false);
  /** Whether Google Search rows offer **Add keywords** (`CampaignListResult.googleKeywordAddEnabled`, G28, #7543). */
  public readonly googleKeywordAddEnabled = input(false);
  /** Whether the ad set a Meta row was created with offers **Add ad** (`CampaignListResult.metaAdAddEnabled`, #7961), and with a video. */
  public readonly metaAdAdd = input<MetaAdAddAccess>(NO_META_AD_ADD_ACCESS);
  /** Whether Google Ads rows offer the **Bid strategy** card (`CampaignListResult.googleBidStrategyUpdateEnabled`, G27, #7572). */
  public readonly googleBidStrategyUpdateEnabled = input(false);
  /** Whether Google Search rows offer **Negatives** (`CampaignListResult.googleNegativeKeywordRemoveEnabled`, G29, #7573). */
  public readonly googleNegativeKeywordRemoveEnabled = input(false);
  /**
   * Whether Reddit rows offer **Ad groups**, to pause or resume one ad group or ad (`CampaignListResult.redditEntityStatusEnabled`,
   * #7524): the BFF answers 404 for its read and levers while the flag is off.
   */
  public readonly redditEntityStatusEnabled = input(false);
  /**
   * Whether ads in that panel offer **Change creative** (`CampaignListResult.redditAdCreativeUpdateEnabled`, #7566): the
   * BFF answers 404 for the change while its flag is off.
   */
  public readonly redditAdCreativeUpdateEnabled = input(false);
  /** Whether that change may use an image stored for the brief (`CampaignListResult.redditAssetUploadEnabled`). */
  public readonly redditAssetUploadEnabled = input(false);
  /**
   * Whether Reddit rows offer **Change targeting** (`CampaignListResult.redditTargetingUpdateEnabled`, #7525): the BFF
   * answers 404 for a Reddit targeting read or change while its flag is off. Independent of `linkedInTargetingEnabled`.
   */
  public readonly redditTargetingUpdateEnabled = input(false);
  /** Whether the Reddit targeting panel picks interests from Reddit's search (`CampaignListResult.redditTargetingLookupEnabled`). */
  public readonly redditTargetingLookupEnabled = input(false);

  /** Which Reddit rows have their targeting panel (`lfx-reddit-targeting-update-form`, #7525) open. */
  protected readonly redditTargetingEditorOpen = signal<Record<string, boolean>>({});
  /**
   * Which Reddit rows have a targeting change in flight (`changeRedditTargeting`). While set the panel cannot be closed
   * and the row's other writes wait, as for a LinkedIn targeting change.
   */
  protected readonly redditTargetingPending = this.writeState.redditTargetingPending;
  /**
   * The last failed or unconfirmed Reddit targeting change per row, kept here so a list refresh that rebuilds the panel
   * keeps it. A conflict lasts only while its row is conflicted: it is dropped wherever the row leaves
   * `conflictedCampaignIds` (`dropRedditTargetingConflicts`), so it can never come back over a later hold reason (#7537).
   */
  protected readonly redditTargetingOutcome = this.writeState.redditTargetingOutcome;
  /** How many Reddit targeting changes have landed per row: the open panel reloads the live targeting when it moves. */
  protected readonly redditTargetingSaves = this.writeState.redditTargetingSaves;
  /**
   * Each Reddit row offering **Change targeting**, by campaign id, with why it is unavailable (`''` when it is not):
   * only while the deployment turns it on. A computed, as the rows are, so the template reads no method.
   */
  protected readonly redditTargetingReasons = computed<Record<string, string>>(() => {
    const rows = this.campaignRows();
    if (!this.redditTargetingUpdateEnabled() || rows === null) return {};
    return Object.fromEntries(
      rows
        .filter((row) => row.campaign.platform === REDDIT_TARGETING_UPDATE_PLATFORM)
        .map((row) => [row.campaign.id, redditTargetingUpdateUnavailableReason(row.campaign, row.status)])
    );
  });
  /**
   * Why each Reddit row's targeting Save waits (`''` when it does not): the row is conflicted, another write on it
   * (status, budget, bid, ad sets, LinkedIn targeting, end date, or a Reddit ad group or ad) is still in flight, or a keyword write of the campaign
   * is held or in flight (`CampaignNegativeKeywordsService.isWriteHeld`): it takes the same ad-group targeting lock
   * upstream, so the two would collide with a 409.
   */
  protected readonly redditTargetingBlockedReasons = computed<Partial<Record<string, string>>>(() => {
    const reasons = this.redditTargetingReasons();
    const rows = this.campaignRows() ?? [];
    const pending = [
      this.togglePending(),
      this.budgetPending(),
      this.bidPending(),
      this.adSetPending(),
      this.linkedInTargetingPending(),
      this.schedulePending(),
      this.redditEntityPending(),
    ];
    const projectSlug = this.projectSlug();
    const ownPending = this.redditTargetingPending();
    return Object.fromEntries(
      rows
        .filter((row) => reasons[row.campaign.id] !== undefined)
        .map((row) => {
          const id = row.campaign.id;
          const rowReason = linkedInTargetingUpdateBlockedReason(
            row.conflicted,
            pending.some((p) => !!p[id])
          );
          // While this row's own change is out, the hold it took on the keyword levers is its own, not a reason.
          const keywordHeld = !ownPending[id] && this.negativeKeywordsService.isWriteHeld(projectSlug, id);
          return [id, rowReason || (keywordHeld ? REDDIT_TARGETING_UPDATE_KEYWORD_BUSY_REASON : '')];
        })
    );
  });

  /**
   * Per-campaign toggle state, keyed by campaign id.
   *
   * Keyed rather than a single flag because each row toggles independently: a single in-flight
   * boolean would disable every button while one request is out, and worse, an error on one row
   * would render against another.
   */

  /**
   * Holds the DIRECTION dispatched, not merely `true`.
   *
   * The template only asks "is this row busy?", but the live region has to say WHICH action is in
   * flight, and re-deriving that from the row would be a guess: `row.action` is computed from the
   * row's status, which is deliberately NOT updated optimistically, so it happens to still read
   * the dispatched direction today purely because the status has not moved yet. Recording what
   * was actually sent removes that dependency — the announcement states the direction the request
   * carries rather than one inferred from state the request has not yet changed.
   */
  protected readonly togglePending = this.writeState.togglePending;
  protected readonly toggleError = this.writeState.toggleError;

  /**
   * Budget-change state, per campaign id, for the same reason the toggle's is keyed: each row
   * changes independently, and one row's error must never render against another.
   *
   * The budget change is the toggle's sibling write on the same row. It sends the same validator
   * (`toggledEtag` first, else the indexed etag), writes the fresh one back to the same map, and a
   * 412 marks the same row conflicted — so the two controls can never disagree about whether the
   * row's etag is still good.
   */
  protected readonly budgetEditorOpen = signal<Record<string, boolean>>({});
  protected readonly budgetPending = this.writeState.budgetPending;
  /** The last non-success outcome per row; cleared when a new change is dispatched. */
  protected readonly budgetOutcome = this.writeState.budgetOutcome;
  /**
   * The amount and pacing this session CONFIRMED per row. The index carries no budget, so this is
   * the only budget the row can show, and the only pacing it can pre-select on the next change.
   */
  protected readonly confirmedBudget = this.writeState.confirmedBudget;
  /**
   * The CURRENT budget pacing of daily-only-platform rows (X), per campaign id, read from each
   * campaign's live settings when its editor first opens. The index carries no budget, and X takes
   * daily changes only, so a lifetime-budgeted X campaign is told so up front instead of being
   * offered a form whose every submit is a 409.
   */
  protected readonly budgetPacing = signal<Partial<Record<string, CampaignBudgetPacingRead>>>({});

  /**
   * Bid-change state, per campaign id: the budget editor's sibling write on the same row, sharing
   * its validator (`toggledEtag`), its 412 handling and its one-write-at-a-time rule.
   */
  protected readonly bidEditorOpen = signal<Record<string, boolean>>({});
  protected readonly bidPending = this.writeState.bidPending;
  /** The live-settings drawer: open or not, and the campaign it reads. A read only, so it holds no row state. */
  protected readonly settingsDrawerVisible = signal(false);
  protected readonly settingsCampaign = signal<CampaignIndexDoc | null>(null);
  /** The last non-success bid outcome per row; cleared when a new change is dispatched. */
  protected readonly bidOutcome = this.writeState.bidOutcome;
  /** The bid this session CONFIRMED per row. The index carries no bid, so this is the only one the row can show. */
  protected readonly confirmedBid = this.writeState.confirmedBid;

  /**
   * End-date state of LinkedIn (#7462) and Reddit (#7515) rows, per campaign id: the targeting change's sibling write on
   * the same row, sharing its validator (`toggledEtag`), its 412 handling and its one-write-at-a-time rule.
   */
  protected readonly scheduleEditorOpen = signal<Record<string, boolean>>({});
  protected readonly schedulePending = this.writeState.schedulePending;
  /** The last non-success end-date outcome per row; cleared when a new change is dispatched. */
  protected readonly scheduleOutcome = this.writeState.scheduleOutcome;
  /**
   * The end date of the row's last UNCONFIRMED change, kept here rather than in the panel so it survives a close and
   * reopen: re-sending it is a retry, which the panel lets through even once the date has passed (campaign-service then
   * records the end the platform already holds without writing).
   */
  protected readonly scheduleRetryDate = this.writeState.scheduleRetryDate;
  /** The start date sent with that unconfirmed change (Google Ads, #7548), re-sent with it on retry. */
  protected readonly scheduleRetryStartDate = this.writeState.scheduleRetryStartDate;

  /**
   * LinkedIn targeting-change state, per campaign id (#7404): the bid editor's sibling write on the same row, sharing
   * its validator (`toggledEtag`), its 412 handling and its one-write-at-a-time rule.
   */
  protected readonly linkedInTargetingEditorOpen = signal<Record<string, boolean>>({});
  protected readonly linkedInTargetingPending = this.writeState.linkedInTargetingPending;
  /** The last non-success targeting outcome per row; cleared when a new change is dispatched. */
  protected readonly linkedInTargetingOutcome = this.writeState.linkedInTargetingOutcome;

  /** Which Google Ads, Microsoft Advertising, Reddit and X rows have their negative-keyword editor open. */
  protected readonly negativesEditorOpen = signal<Record<string, boolean>>({});
  /** Which Reddit and X rows have their keyword-targeting panel open. */
  protected readonly targetingPanelOpen = signal<Record<string, boolean>>({});
  /** Google Search rows whose **Add keywords** panel is open (G28, #7543). */
  protected readonly googleKeywordAddOpen = signal<Record<string, boolean>>({});
  /** Google Ads rows whose **Bid strategy** card is open (G27, #7572). */
  protected readonly googleBidStrategyOpen = signal<Record<string, boolean>>({});
  /** Google Search rows whose **Negatives** panel is open (G29, #7573). */
  protected readonly googleNegativesOpen = signal<Record<string, boolean>>({});
  /**
   * Which rows' keyword-targeting removal is in flight, read from the root
   * `CampaignKeywordTargetingService` that owns it. While one runs the row's panel is held open, so
   * its per-keyword outcome is not hidden mid-removal.
   */
  protected readonly targetingPending: Signal<Record<string, boolean>> = this.initTargetingPending();
  /**
   * Which rows' negative-keyword request is in flight. Read from the root
   * `CampaignNegativeKeywordsService`, which owns the request, rather than reported by the editor:
   * a campaign-list re-read or a tab switch destroys the editor mid-flight, and a flag fed by its
   * output then stayed `true` forever, leaving Close dead and the disclosure disabled.
   */
  protected readonly negativesPending: Signal<Record<string, boolean>> = this.initNegativesFlag((request) => request.pending);
  /**
   * Rows whose last negative-keyword request has keywords not confirmed, stated on the row while
   * the editor is closed: they may already have been added, and the sticky toast can be dismissed.
   */
  protected readonly negativesUnconfirmed: Signal<Record<string, boolean>> = this.initNegativesFlag(
    (request) => !request.pending && (request.batchOutcome?.state === 'unconfirmed' || request.outcomeRows.some((row) => row.outcome === 'UNCONFIRMED'))
  );

  /**
   * Meta ad-set state, per campaign id. The ad-set status change is the toggle's sibling write on the
   * same row: it sends the row's freshest validator, the fresh one it returns replaces it (a pause or
   * resume of the recorded ad set bumps the row's version), a 412 marks the row conflicted, and the
   * row's other writes wait while it is out.
   */
  protected readonly adSetsPanelOpen = signal<Record<string, boolean>>({});
  /**
   * Reddit ad-group and ad state (#7524), per campaign id: which panels are open, the change in flight, how the last one
   * ended, and a token bumped after every change so the panel re-reads. The change is the ad-set change's sibling and
   * is sent HERE, not by the panel, so its lock, outcome and validator survive the panel (a list refresh or Close).
   */
  protected readonly redditEntitiesPanelOpen = signal<Record<string, boolean>>({});
  protected readonly redditEntityPending = this.writeState.redditEntityPending;
  protected readonly redditEntityOutcome = this.writeState.redditEntityOutcome;
  protected readonly redditEntitiesReload = this.writeState.redditEntitiesReload;
  /** The ad-set change in flight (which ad set, which action), per campaign id. One per campaign at a time. */
  protected readonly adSetPending = this.writeState.adSetPending;
  /** How the campaign's last ad-set change ended; replaced when a new one is dispatched. */
  protected readonly adSetOutcome = this.writeState.adSetOutcome;
  protected readonly refusedMetaAd = this.writeState.refusedMetaAd;
  /** Bumped per campaign after every ad-set change, confirmed or not, so its panel re-reads the ad sets. */
  protected readonly adSetsReload = this.writeState.adSetsReload;

  /** Bumped by Refresh to re-read the Microsoft keyword table, which owns its own read. */
  protected readonly microsoftKeywordsReload = signal(0);
  /** Bumped by Refresh to re-read the Reddit keyword table, which owns its own read. */
  protected readonly redditKeywordsReload = signal(0);
  /** The brief's Reddit campaign names by Reddit campaign id, for the Reddit keyword table's Campaign column. */
  protected readonly redditCampaignNames: Signal<Record<string, string>> = this.initRedditCampaignNames();
  /**
   * The brief's Reddit campaigns that offer negative keywords right now (the rows whose editor is
   * available), by Reddit campaign id, for the Reddit keyword table's "Add as negative". A Reddit id
   * held by more than one row maps to neither: the table must not choose between them.
   */
  protected readonly redditNegativeTargets: Signal<Record<string, RedditKeywordNegativeTarget> | null> = this.initRedditNegativeTargets();

  /**
   * The brief's metrics read, for its `action_items`: campaign-service's single-source rule
   * engine, whose items carry a stable `rule` token and the campaign's own id. Those two are what
   * let a finding be linked to the row control that resolves it, which the per-platform monitor
   * items below (prose only, keyed by name) cannot do.
   *
   * `null` until a read lands, and on a failed read — `briefMetricsState` says which. A failure is
   * never rendered as "no findings".
   */
  protected readonly briefMetrics = signal<BriefMetrics | null>(null);
  protected readonly briefMetricsState = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  /** Bumped by Refresh (and the findings retry) to re-read the brief's metrics. */
  private readonly briefMetricsReload = signal(0);
  /**
   * The brief-wide read's row per campaign id. Each campaign row's live counters render from its
   * `ok` row here with no read of their own; the row asks campaign-service itself only on Refresh,
   * or for a campaign this read could not measure.
   */
  protected readonly briefMetricsRowsById: Signal<Partial<Record<string, BriefMetricsRow>>> = this.initBriefMetricsRowsById();

  /**
   * Each monitor finding joined to the brief campaign row it is about, with its ONE lever decided.
   *
   * The lever comes from `campaignActionItemLever` — the shared rule→lever map gated on the same
   * platform sets the row controls use — and is then withheld when the campaign is not in the
   * loaded list, because there is no control to hand the operator.
   */
  protected readonly findings: Signal<CampaignOptimizeFinding[]> = this.initFindings();

  /** What the findings panel says when the read returned no items. Never an unqualified all-clear. */
  protected readonly findingsEmptyMessage: Signal<string> = this.initFindingsEmptyMessage();

  protected readonly platformLabels: Readonly<Record<string, string>> = Object.fromEntries(CAMPAIGN_PLATFORMS.map((p) => [p.id, p.label]));

  /**
   * The text of the visually-hidden `aria-live="polite"` region: which rows are CURRENTLY working.
   *
   * ONE ownership rule governs all four announcement sites, and stating it once is what stops the
   * three separate defects that came from patching them individually:
   *
   *   PENDING is owned by this region. OUTCOME is owned by the toast.
   *
   * Pending needs the region because the control that would otherwise carry it goes native
   * `disabled` in the same tick: a disabled button leaves the focus order, and screen readers do
   * not reliably announce an `aria-label`/`aria-busy` change on an unfocused, disabled element.
   * A live region is announced wherever focus happens to be, so it has no such dependency.
   *
   * Outcome belongs to the toast because `p-toast` is ITSELF a live region (`role="alert"`), and
   * the row additionally renders its failure text. Announcing an outcome here too would speak one
   * action twice — three times on the failure arm. The toast is also the only surface that
   * survives this component's destruction, which is what a mutation outliving its tab requires.
   *
   * DERIVED, not written. Every earlier bug here came from this being an imperatively-assigned
   * slot: a single string standing in for per-row state, so whichever response answered first
   * wiped a message still true of another row, and a late response from an abandoned brief could
   * wipe a live one. Computing it from `togglePending` — the same per-row map that drives the
   * buttons — makes those states unrepresentable rather than merely guarded: the region is a
   * function of which rows are working, so it can never disagree with them.
   *
   * Names every working campaign rather than "N campaigns working": with two rows in flight the
   * operator needs to know WHICH, and the count alone is exactly the information they lack.
   */
  protected readonly toggleAnnouncement = computed(() => {
    const pending = this.togglePending();
    const budgetPending = this.budgetPending();
    const bidPending = this.bidPending();
    const adSetPending = this.adSetPending();
    const redditEntityPending = this.redditEntityPending();
    const linkedInTargetingPending = this.linkedInTargetingPending();
    const redditTargetingPending = this.redditTargetingPending();
    const schedulePending = this.schedulePending();
    const rows = this.campaignRows();
    if (rows === null) {
      return '';
    }
    // Read off the delivered rows rather than a captured name, so the region cannot narrate a
    // campaign that is no longer in the list — the context-switch case, handled structurally
    // instead of by remembering to clear a slot.
    const working: string[] = [];
    for (const row of rows) {
      const direction = pending[row.campaign.id];
      if (direction) {
        working.push(`${CAMPAIGN_TOGGLE_PENDING_VERBS[direction]} ${row.campaign.campaign_name}`);
      }
      if (budgetPending[row.campaign.id]) {
        working.push(`Changing the budget of ${row.campaign.campaign_name}`);
      }
      if (bidPending[row.campaign.id]) {
        working.push(`Changing the bid of ${row.campaign.campaign_name}`);
      }
      if (adSetPending[row.campaign.id]) {
        working.push(`Changing an ad set of ${row.campaign.campaign_name}`);
      }
      if (redditEntityPending[row.campaign.id]) {
        working.push(`Changing an ad group or ad of ${row.campaign.campaign_name}`);
      }
      if (linkedInTargetingPending[row.campaign.id] || redditTargetingPending[row.campaign.id]) {
        working.push(`Changing the targeting of ${row.campaign.campaign_name}`);
      }
      if (schedulePending[row.campaign.id]) {
        working.push(`Changing the end date of ${row.campaign.campaign_name}`);
      }
    }
    return working.join(', ');
  });

  /**
   * The campaigns whose validator a 412 has refused and which no re-read has since advanced.
   *
   * Keyed per campaign, like the two above, and that is a correction rather than a preference.
   * The 412 itself is evidence about the LIST — it proves this view was read before a write it
   * did not see — but RESOLUTION is only ever proved per row: a refresh advances the rows the
   * index has caught up on and leaves the rest behind, because indexing is asynchronous. A single
   * boolean had to answer "is anything still conflicted?" from evidence about one row, and got it
   * wrong in both directions: any advancing row cleared the banner while other rows still held
   * dead validators, and there was no way to keep the warning up for the rows that had not moved.
   * Membership answers it exactly.
   *
   * Drives two things that must not disagree — the list-wide refresh affordance (via
   * `campaignsConflicted`) and the per-row disable — which is why both read this one set.
   * Deliberately an OFFER rather than an automatic re-read: reloading silently would replace the
   * rows under whoever is mid-click, the same class of surprise the stale-render fix on the parent
   * exists to prevent.
   */
  private readonly conflictedCampaignIds = this.writeState.conflictedCampaignIds;

  /**
   * Whether ANY row is still known to be conflicted.
   *
   * Derived rather than stored so the banner cannot disagree with the set that drives the row
   * controls — the disagreement being exactly the defect: a cleared flag hid the banner while
   * `toggledEtag` still held rejected validators for rows the refresh never advanced.
   */
  protected readonly campaignsConflicted = computed(() => this.conflictedCampaignIds().size > 0);

  /**
   * How many rows are conflicted, so the banner can scope its instruction to them.
   *
   * The banner told the operator to refresh "before pausing or resuming anything" while the
   * implementation disables only the conflicted rows — deliberately, since the other rows'
   * validators are untested rather than disproved. An instruction broader than the enforcement
   * leaves the operator unable to tell which campaign the warning is about.
   */
  protected readonly conflictedCount = computed(() => this.conflictedCampaignIds().size);

  /**
   * Whether any OTHER row is still actually usable — the precondition for saying so.
   *
   * The banner's reassurance that other campaigns can still be paused or resumed was written as
   * an unconditional sentence, which made it false in three ordinary shapes: a brief with only
   * the conflicted row, every row conflicted, and siblings already `unavailable` for a platform
   * or status reason. Recovery copy that asserts controls the operator cannot see is the same
   * defect as the over-broad instruction it replaced, pointed the other way.
   *
   * Derived from the rendered rows rather than a count, so it agrees with the buttons by
   * construction: a row is offerable exactly when it is not conflicted, its action is a real
   * direction, and it is not an adopted campaign's Resume — the rows the template renders usable
   * (`[disabled]` covers the first two, `aria-disabled` the adopted Resume).
   */
  protected readonly hasActionableSiblings = computed(() => {
    const rows = this.campaignRows();
    if (rows === null) {
      return false;
    }
    return rows.some((row) => !row.conflicted && !row.resumeAdopted && row.action !== 'unavailable');
  });

  /**
   * The status each campaign holds after any toggle this session, keyed by campaign id.
   *
   * Overlays the indexed status rather than replacing it. The index is asynchronous, so a row
   * re-read moments after a pause still reports the old status — showing that back to someone who
   * just paused a campaign reads as the pause having failed. The overlay is what the row renders
   * when present, and it is only ever set from a CONFIRMED response.
   */
  protected readonly toggledStatus = this.writeState.toggledStatus;

  /**
   * The FRESH etag each campaign returned from its last toggle this session, keyed by campaign id.
   *
   * Required for a second toggle of the same row to work at all. The row the user is looking at is
   * an immutable input carrying the etag as READ, which the first toggle invalidates the moment it
   * commits — campaign-service bumps the version and answers a replayed `If-Match` with 412. That
   * 412 surfaces as a generic failure that reads like a concurrent edit, so pause-then-resume, the
   * two-step interaction this feature exists for, would fail with a misleading cause.
   *
   * Only ever set from a CONFIRMED response, and only ever preferred over the row's own etag when
   * present — a toggle that returned no etag falls back to the indexed one rather than to ''.
   */
  protected readonly toggledEtag = this.writeState.toggledEtag;

  /**
   * Rows whose validator is UNKNOWN after an ad-set write that may have bumped the row's version
   * (any outcome but a confirmed one, a 412, or a pre-send refusal: see
   * `metaAdSetWriteLeftValidatorKnown`), keyed by campaign id, with the etag the write was SENT with.
   *
   * Such a row is held conflicted — the existing banner offers Refresh and every write on it waits —
   * until its etag is known again, from one of two sources:
   * - AUTHORITATIVE: the row read from campaign-service itself (`getCampaignRecord`), asked for as
   *   soon as the write answers and again on every Refresh. Its etag is adopted.
   * - The INDEX, only once it delivers an etag that DIFFERS from the one the write was sent with, on
   *   a list read that began after the hold. The index is asynchronous: an unchanged etag may just
   *   be the index lagging a write that bumped the row, so it never releases the hold.
   *
   * Release adopts the etag and nothing else: `toggledStatus` (a CONFIRMED status overlay) is kept,
   * and `clearConflictStateFor` skips held rows so the generic refresh path cannot release them early.
   */
  private readonly validatorHolds = this.writeState.validatorHolds;
  private monitorSub: Subscription | null = null;
  private keywordsSub: Subscription | null = null;
  private linkedInSub: Subscription | null = null;
  private redditSub: Subscription | null = null;

  protected readonly platformColors = PLATFORM_BRAND_COLORS;
  protected readonly dateRangeOptions: DateRangeOption[] = [7, 14, 30];

  protected readonly selectedDays = signal<DateRangeOption>(30);
  protected readonly loading = signal(false);
  protected readonly monitorData = signal<CampaignMonitorResponse | null>(null);
  protected readonly error = signal<string | null>(null);
  /** The Google read was refused for the caller's role (a 403, #4837). Retrying repeats the refusal, so no Retry is offered. */
  protected readonly errorRefused = signal(false);
  /**
   * The Google Ads monitor was refused because the customer is shared by every foundation
   * (`MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE`, lfx-self-serve-ops#54): a notice in place of the action
   * items and campaigns, with the project-scoped keyword sections still shown.
   */
  protected readonly googleRestricted = signal(false);

  protected readonly keywordsLoading = signal(false);
  protected readonly keywordsData = signal<KeywordMetricsResponse | null>(null);
  protected readonly keywordsError = signal<string | null>(null);
  protected readonly keywordsRestricted = signal(false);

  /** Google's action items, each with the project another project manages its campaigns under, if any (#7076). */
  protected readonly actionItems = computed(() => {
    const data = this.monitorData();
    // An item campaign-service tied to one campaign carries its id, which settles the owner even when sibling campaigns
    // share its name. Otherwise the item names campaigns by `shortName` (`toGoogleMonitorResponse`), joined the same way.
    const slug = this.activeFoundationSlug();
    const byId = new Map((data?.campaigns ?? []).map((c) => [c.campaignId, c]));
    const rows = (data?.campaigns ?? []).map((c) => ({ name: c.shortName, recordedProjectId: c.recordedProjectId }));
    return (data?.actionItems ?? []).map((item) => {
      const own = item.campaignId ? byId.get(item.campaignId) : undefined;
      return {
        ...item,
        managedUnder: own
          ? campaignMonitorManagedElsewhere(own.recordedProjectId, slug)
          : campaignMonitorActionItemManagedElsewhere(item.campaigns, rows, slug),
      };
    });
  });
  /**
   * The Google Ads picker (#7076): "Default account" (the server picks, as before) and every account campaign-service's
   * discovery lists. Empty, and not shown, when the list cannot be read (the cutover is off, or it is refused).
   */
  protected readonly googleAccountOptions = signal<MonitorAccountPickerOption[]>([]);
  protected readonly selectedGoogleAccountKey = signal<string>('');
  protected readonly campaigns = computed(() => this.monitorData()?.campaigns ?? []);
  protected readonly hasActionItems = computed(() => this.actionItems().length > 0);
  /** True when the Google monitor's amounts are a connected account's own, unnamed currency (#4807): printed without `$`. */
  protected readonly googleAmountsInAccountCurrency = computed(() => this.monitorData()?.amountsInAccountCurrency === true);
  /** The same for the Google keyword read, which campaign-service also reports unconverted. */
  protected readonly keywordAmountsInAccountCurrency = computed(() => this.keywordsData()?.amountsInAccountCurrency === true);
  /**
   * Google campaigns campaign-service could not read (#4526). It raises no action items for them, so
   * "no action items" is not an all-clear while any exists; the template says so instead.
   */
  protected readonly unreadCampaignCount = computed(() => this.campaigns().filter((c) => c.fetchFailed === true).length);
  protected readonly hasCampaigns = computed(() => this.campaigns().length > 0);
  protected readonly pulledAt = computed(() => this.monitorData()?.pulledAt ?? '');

  protected readonly highCount = computed(() => this.actionItems().filter((i) => i.priority === 'HIGH').length);
  protected readonly medCount = computed(() => this.actionItems().filter((i) => i.priority === 'MED').length);

  protected readonly wastedKeywords = computed<KeywordMetrics[]>(() => {
    const all = this.keywordsData()?.keywords ?? [];
    return all.filter((k) => k.spend > 0 && k.conversions === 0).sort((a, b) => b.spend - a.spend);
  });

  protected readonly lowQualityKeywords = computed<KeywordMetrics[]>(() => {
    const all = this.keywordsData()?.keywords ?? [];
    return all.filter((k) => k.qualityScore !== null && k.qualityScore <= 4).sort((a, b) => (a.qualityScore ?? 0) - (b.qualityScore ?? 0));
  });

  /**
   * The Display and Demand Gen campaigns, lowest CTR first (#7379): read from the name's channel token, so
   * Performance Max, Video and a name outside the convention are left out rather than listed as Display. On the campaign-service path (#4526) a row campaign-service
   * could not read carries zero placeholders, so it is left out rather than ranked as a 0% CTR, and a row
   * it could not pace shows "Unknown" with an empty bar rather than a measured 0%. The legacy read sets
   * neither flag, so its rows are unchanged.
   */
  protected readonly displayCampaigns = computed(() => {
    return this.campaigns()
      .filter((c) => isGoogleDisplayTableCampaign(c.adFormat) && c.fetchFailed !== true)
      .sort((a, b) => a.ctr - b.ctr)
      .map((c) => ({
        ...c,
        displayPacingPct: c.pacingUnknown === true ? 0 : Math.min(c.pacingPct, 100),
        displayPacingText: c.pacingUnknown === true ? 'Unknown' : `${c.pacingPct}%`,
        // Account-wide reads (#7076): which project created the campaign, or that it was created outside LFX.
        provenance: campaignMonitorProvenance(c.recordedProjectId),
      }));
  });

  /**
   * The brief's campaigns as the row renders them: indexed facts overlaid with what this session
   * CONFIRMED. `null` stays `null` — see `briefCampaigns` for why that must not become `[]`.
   *
   * A computed rather than template methods, because a template may only read signals, computed
   * values and pipes (frontend-checklist §4). Per-row template methods also re-ran on every change
   * detection pass for every row; this recomputes only when a toggle lands.
   */
  protected readonly campaignRows = computed<CampaignRow[] | null>(() => {
    const rows = this.briefCampaigns();
    if (rows === null) {
      return null;
    }
    const toggled = this.toggledStatus();
    const pending = this.togglePending();
    const latestEtags = this.toggledEtag();
    // Read here so the row's `describedBy` recomputes when an error appears or clears. Reading it
    // inside a template method instead was the frontend-checklist §4 violation this replaces.
    const toggleErrors = this.toggleError();
    const conflictedIds = this.conflictedCampaignIds();
    const budgetPending = this.budgetPending();
    const budgetPacing = this.budgetPacing();
    const bidPending = this.bidPending();
    const confirmedBids = this.confirmedBid();
    const adSetPending = this.adSetPending();
    const linkedInTargetingPending = this.linkedInTargetingPending();
    const redditTargetingPending = this.redditTargetingPending();
    const linkedInTargetingEnabled = this.linkedInTargetingEnabled();
    const schedulePending = this.schedulePending();
    const scheduleFlags = {
      linkedIn: this.linkedInScheduleUpdateEnabled(),
      reddit: this.redditScheduleUpdateEnabled(),
      google: this.googleScheduleUpdateEnabled(),
      meta: this.metaScheduleUpdateEnabled(),
    };
    const redditEntityStatusEnabled = this.redditEntityStatusEnabled();
    const redditEntityPending = this.redditEntityPending();
    const deploymentDisabled = !this.statusToggleEnabled();
    return rows.map((campaign) => {
      // Normalized HERE, once, rather than inside each consumer. `status` feeds three of them —
      // `campaignToggleAction`, `unavailableReasonFor`, and the rendered `status` field — and a
      // non-string from the unvalidated wire makes any `.toLowerCase()` throw INSIDE this
      // computed, blanking the whole campaigns section on every change-detection pass. Guarding
      // one consumer just moves the crash to the next one.
      // A row with a toggle IN FLIGHT renders the direction that request carries, not one derived
      // from a status that may change under it. `clearConflictStateFor` can drop this row's
      // `toggledStatus` mid-flight when a refresh proves the index advanced — correct for a
      // resting row, but for a busy one it flipped the label and `aria-label` from "Resume" to
      // "Pause" while the spinner still ran, so the control announced the opposite of what it was
      // doing and of what the live region was saying. The dispatched direction is the only honest
      // answer until the response lands.
      const pendingDirection = pending[campaign.id];
      const status = normalizeCampaignStatus(toggled[campaign.id] ?? campaign.status);
      // Three states, not two. `campaignToggleAction` derives them from the shared status sets, so
      // a status upstream refuses — `pending`, a partial orphan, or one added after this was
      // written — lands on `unavailable` rather than on the Resume button that would 409.
      // Deployment capability first, then platform, then status — in refusal strength order. A
      // flag-off deployment cannot toggle ANY row, so no status or platform makes a button work.
      // Platform then status for the same reason: each is sufficient on its own to refuse.
      // The platform support check is made HERE and fed into the action, rather than letting
      // `campaignToggleAction` decide from `campaign.platform` alone. That function treats an
      // ABSENT platform as "not asked" and answers on status only — correct for a status-only
      // caller, fail-OPEN for this one. `listBriefCampaigns` spreads index docs through
      // unvalidated, so a doc missing `platform` reaches here as `undefined`, earns a Pause or
      // Resume button, and every click 400s: the request omits `body.platform` and the controller
      // refuses it before dispatch. An unsupported platform is refused for the same reason one
      // click later. Deciding it from the row's own support check makes both cases fail closed,
      // exactly as a malformed status already does.
      const platformSupported = typeof campaign.platform === 'string' && TOGGLEABLE_CAMPAIGN_PLATFORMS.has(campaign.platform);
      // The dispatched direction wins while the request is out; otherwise derive it from status.
      const derivedAction = deploymentDisabled || !platformSupported ? 'unavailable' : campaignToggleAction(status, campaign.platform);
      const action: CampaignToggleAction = pendingDirection ?? derivedAction;
      // The platform reason wins when it applies, because it is the one the operator cannot act
      // on. A Microsoft row in `pending` is BOTH not-yet-created and not-supported-here; telling
      // them it "resolves itself once it finishes" would promise a button that never arrives.
      const platformUnsupported = !platformSupported;
      // This row's validator is known dead. A 412 refused the exact etag the next click would
      // send, and nothing since has proved the row advanced, so re-clicking reproduces the same
      // 412 deterministically — while the banner beside it tells the operator to refresh FIRST.
      // Scoped to the row that conflicted rather than the whole list: the other rows' validators
      // are untested, not disproved, and disabling them would withdraw controls from campaigns
      // that are spending on no evidence at all.
      const conflicted = conflictedIds.has(campaign.id);
      const budgetUnavailableReason = this.budgetUnavailableReasonFor(campaign, status, budgetPacing[campaign.id]);
      const bidUnavailableReason = this.bidUnavailableReasonFor(campaign, status);
      const negativeKeywordsOffered = typeof campaign.platform === 'string' && NEGATIVE_KEYWORD_CAMPAIGN_PLATFORMS.has(campaign.platform);
      const negativeKeywordsUnavailableReason = negativeKeywordsOffered ? this.negativeKeywordsUnavailableReasonFor(campaign, status) : '';
      const adSetsOffered = campaign.platform === META_AD_SETS_CAMPAIGN_PLATFORM;
      const adSetsUnavailableReason = adSetsOffered ? this.adSetsUnavailableReasonFor(campaign, status) : '';
      const adSetBusy = adSetPending[campaign.id] !== undefined;
      const redditEntitiesOffered = redditEntitiesOfferedFor(redditEntityStatusEnabled, campaign.platform);
      const redditEntityBusy = redditEntityPending[campaign.id] !== undefined;
      // One flag for "another targeting or end-date lever is out on this row" (LinkedIn targeting, or any platform's
      // end date), each blocking the other writes.
      // A Reddit targeting change (#7525) holds the same writes a LinkedIn one does.
      const scheduleBusy = !!schedulePending[campaign.id] || !!redditTargetingPending[campaign.id];
      const linkedInTargetingBusy = !!linkedInTargetingPending[campaign.id] || scheduleBusy;
      const schedulePlatform = campaignScheduleUpdatePlatform(campaign.platform, scheduleFlags);
      const scheduleUnavailableReason = schedulePlatform === null ? '' : campaignScheduleUpdateUnavailableReason(schedulePlatform, campaign, status);
      const linkedInTargetingOffered = linkedInTargetingEnabled && campaign.platform === LINKEDIN_TARGETING_UPDATE_PLATFORM;
      const linkedInTargetingUnavailableReason = linkedInTargetingOffered ? linkedInTargetingUpdateUnavailableReason(campaign, status) : '';
      const keywordTargetingOffered = typeof campaign.platform === 'string' && KEYWORD_TARGETING_CAMPAIGN_PLATFORMS.has(campaign.platform);
      const keywordTargetingUnavailableReason = keywordTargetingOffered ? this.keywordTargetingUnavailableReasonFor(campaign, status) : '';
      const confirmedBidAmount = this.currentConfirmedBid(campaign, confirmedBids[campaign.id]);
      // An adopted campaign is never resumed by campaign-service (409 `campaign_adopted`), so its
      // Resume is withheld up front. Only a literal `true`: absent (not adopted, or not recorded by
      // this deployment) keeps today's button, and upstream stays the authority.
      const resumeAdopted = action === 'resume' && campaign.adopted === true;
      return {
        campaign,
        // The bidding campaign-service RECORDED (#3299) — what the create asked for and the last bid
        // it set, not a live read of the platform. Empty when the index records neither.
        biddingSummary: this.biddingSummaryFor(campaign, confirmedBidAmount),
        confirmedBidAmount,
        status,
        action,
        conflicted,
        labels: campaignLabelColumns(campaign, this.labelTimeZone),
        unavailableReason: action === 'unavailable' ? this.unavailableReasonFor(status, deploymentDisabled, platformUnsupported) : '',
        toggleLabel: CAMPAIGN_TOGGLE_LABELS[action],
        describedBy: this.describedByFor(campaign.id, action, toggleErrors, resumeAdopted),
        resumeAdopted,
        resumeAdoptedReason: resumeAdopted ? campaignResumeAdoptedReason(this.platformLabels[campaign.platform] ?? 'the ad platform') : '',
        budgetAvailable: budgetUnavailableReason === '',
        budgetUnavailableReason,
        budgetBlockedReason: this.budgetBlockedReasonFor(
          conflicted,
          pendingDirection !== undefined,
          !!bidPending[campaign.id],
          adSetBusy,
          // A Reddit ad-group or ad change is "another change" on this row, as a LinkedIn targeting or end-date one is.
          linkedInTargetingBusy || redditEntityBusy,
          budgetPacing[campaign.id] === 'pending'
        ),
        budgetDailyOnly: isDailyOnlyBudgetPlatform(campaign.platform),
        bidAvailable: bidUnavailableReason === '',
        bidUnavailableReason,
        bidBlockedReason: this.bidBlockedReasonFor(
          conflicted,
          pendingDirection !== undefined || !!budgetPending[campaign.id] || adSetBusy || linkedInTargetingBusy || redditEntityBusy
        ),
        negativeKeywordsOffered,
        negativeKeywordsAvailable: negativeKeywordsOffered && negativeKeywordsUnavailableReason === '',
        negativeKeywordsUnavailableReason,
        googleKeywordAddOffered: googleKeywordAddOfferedFor(this.googleKeywordAddEnabled(), campaign.platform, campaign.variant),
        googleBidStrategyOffered: googleBidStrategyOfferedFor(this.googleBidStrategyUpdateEnabled(), campaign.platform, campaign.platform_campaign_id),
        googleNegativesOffered: googleNegativesOfferedFor(this.googleNegativeKeywordRemoveEnabled(), campaign.platform, campaign.variant),
        adSetsOffered,
        adSetsAvailable: adSetsOffered && adSetsUnavailableReason === '',
        adSetsUnavailableReason,
        // From the row's own status, not the overlay-free index: a confirmed pause leaves it `paused`, still toggleable.
        adSetEligibility: metaAdSetCampaignEligibility(status),
        // Busy only while ANOTHER write is out: the panel itself shows its own pending ad set.
        adSetsBlockedReason: this.adSetsBlockedReasonFor(
          conflicted,
          pendingDirection !== undefined || !!budgetPending[campaign.id] || !!bidPending[campaign.id] || linkedInTargetingBusy || redditEntityBusy
        ),
        redditEntitiesOffered,
        redditEntitiesUnavailableReason: redditEntitiesOffered ? redditEntitiesUnavailableReason(campaign, status) : '',
        // Busy only while ANOTHER write is out: the panel shows its own change in flight.
        redditEntitiesBlockedReason: redditEntitiesBlockedReason(
          conflicted,
          pendingDirection !== undefined || !!budgetPending[campaign.id] || !!bidPending[campaign.id] || adSetBusy || linkedInTargetingBusy
        ),
        redditEntityEligibility: redditEntityCampaignEligibility(status),
        negativeKeywordsPlatform: negativeKeywordsOffered ? (campaign.platform as NegativeKeywordCampaignPlatform) : null,
        keywordTargetingOffered,
        keywordTargetingAvailable: keywordTargetingOffered && keywordTargetingUnavailableReason === '',
        keywordTargetingUnavailableReason,
        keywordTargetingPlatform: keywordTargetingOffered ? (campaign.platform as KeywordTargetingPlatform) : null,
        linkedInTargetingOffered,
        linkedInTargetingUnavailableReason,
        latestEtag: latestEtags[campaign.id] ?? campaign.etag,
        linkedInTargetingBlockedReason: linkedInTargetingUpdateBlockedReason(
          conflicted,
          pendingDirection !== undefined || !!budgetPending[campaign.id] || !!bidPending[campaign.id] || adSetBusy || scheduleBusy
        ),
        schedulePlatform,
        scheduleDomKey: schedulePlatform === null ? '' : campaignScheduleUpdateCopy(schedulePlatform).domKey,
        scheduleUnavailableReason,
        scheduleBlockedReason: linkedInScheduleUpdateBlockedReason(
          conflicted,
          pendingDirection !== undefined ||
            !!budgetPending[campaign.id] ||
            !!bidPending[campaign.id] ||
            adSetBusy ||
            !!linkedInTargetingPending[campaign.id] ||
            !!redditTargetingPending[campaign.id] ||
            redditEntityBusy
        ),
      };
    });
  });

  protected readonly hasWastedKeywords = computed(() => this.wastedKeywords().length > 0);
  /** Each Google campaign's ad groups, by its Google id, from the keyword read (G28): what **Add keywords** offers. */
  protected readonly googleKeywordAddAdGroupsByCampaign = computed(() => {
    const keywords = this.keywordsData()?.keywords ?? [];
    const out: Record<string, GoogleKeywordAddAdGroupOption[] | undefined> = {};
    for (const id of new Set(keywords.map((keyword) => keyword.campaignId))) {
      out[id] = googleKeywordAddAdGroups(keywords, id);
    }
    return out;
  });
  /**
   * How many keyword pauses and removals are running per Google campaign (by Google id), counted in the root service when
   * each is sent and released when it settles, so neither a report reload nor a tab switch drops the hold (G28).
   */
  protected readonly googleKeywordActionRunning = this.keywordTargetingService.googleKeywordActionsRunning;
  /** Google campaigns (by Google id) with an **Add keywords** running, whatever brief or list is loaded (G28). */
  protected readonly googleKeywordAddPending = this.keywordTargetingService.googleAddsPendingByPlatformId;
  /** Whether **Pause All** must wait: a keyword in the selection belongs to a campaign with an add running (G28). */
  protected readonly wastedKeywordsHeld = computed(() => this.wastedKeywords().some((kw) => !!this.googleKeywordAddPending()[kw.campaignId]));
  protected readonly lowQualityKeywordsHeld = computed(() => this.lowQualityKeywords().some((kw) => !!this.googleKeywordAddPending()[kw.campaignId]));
  /**
   * True when the keyword set was capped upstream, so "no wasted keywords" covers only the
   * returned slice.
   *
   * `=== true` rather than truthiness: the field is optional because the legacy path issues a
   * bare LIMIT with no probe for a further row, so absence means UNKNOWN, not complete.
   * Qualifying every legacy response would be its own false statement.
   */
  protected readonly keywordsPartial = computed(() => this.keywordsData()?.truncated === true);
  /**
   * Completeness was never established: `truncated` is absent, which the contract defines as
   * UNKNOWN rather than complete.
   *
   * Kept distinct from `keywordsPartial` because the two license different sentences. An
   * unqualified "all keywords with spend are generating conversions" is a claim about EVERY
   * keyword, and making it over a set nobody proved complete hides exactly the waste it says is
   * absent. Reporting unknown as truncated would be its own false statement, so the template
   * gets a third arm rather than folding this into either boolean.
   */
  protected readonly keywordsCompletenessUnknown = computed(() => this.keywordsData()?.truncated === undefined);
  /** How many keywords were actually examined, for the qualified all-clear. */
  protected readonly keywordsExamined = computed(() => this.keywordsData()?.keywords.length ?? 0);
  protected readonly hasLowQualityKeywords = computed(() => this.lowQualityKeywords().length > 0);
  protected readonly hasDisplayCampaigns = computed(() => this.displayCampaigns().length > 0);

  // LinkedIn optimization. With the monitor cutover on, the project's own connection's account comes first (#7076).
  protected readonly linkedInAccountOptions = signal<Pick<LinkedInAccount, 'accountId' | 'label'>[]>([]);
  protected readonly selectedLinkedInAccountKey = signal<string>('');
  protected readonly linkedInLoading = signal(false);
  protected readonly linkedInData = signal<LinkedInMonitorResponse | null>(null);
  protected readonly linkedInError = signal<string | null>(null);
  protected readonly linkedInActionItems = computed<OptimizeActionItemView<LinkedInActionItem>[]>(() => this.withManagedUnder(this.linkedInData()));

  // Reddit optimization
  protected readonly redditAccountOptions = signal<RedditAccountOption[]>([]);
  protected readonly selectedRedditAccountKey = signal<string>('');
  protected readonly redditLoading = signal(false);
  protected readonly redditData = signal<RedditMonitorResponse | null>(null);
  protected readonly redditError = signal<string | null>(null);
  protected readonly redditActionItems = computed<OptimizeActionItemView<RedditActionItem>[]>(() => this.withManagedUnder(this.redditData()));

  // Meta optimization
  private metaSub: Subscription | null = null;

  protected readonly metaAccountOptions = signal<MetaAccountOption[]>([]);
  protected readonly selectedMetaAccountKey = signal<string>('');
  protected readonly metaLoading = signal(false);
  protected readonly metaData = signal<MetaMonitorResponse | null>(null);
  protected readonly metaError = signal<string | null>(null);
  protected readonly metaActionItems = computed<OptimizeActionItemView<MetaActionItem>[]>(() => this.withManagedUnder(this.metaData()));

  /**
   * The Microsoft Ads and X panels (#7076), shown only with the monitor cutover on and a connected account: each picker
   * offers the connection's account and, on X, every account X's discovery lists. Microsoft has no account list.
   */
  protected readonly reportBackedPanels = signal<Readonly<Record<ReportBackedMonitorPlatform, OptimizeReportBackedPanelState>>>({
    microsoft: { options: [], selected: '', loading: false, data: null, error: null },
    twitter: { options: [], selected: '', loading: false, data: null, error: null },
  });
  protected readonly reportBackedActionItems = computed<Readonly<Record<ReportBackedMonitorPlatform, OptimizeActionItemView<RedditActionItem>[]>>>(() => ({
    microsoft: this.withManagedUnder(this.reportBackedPanels().microsoft.data),
    twitter: this.withManagedUnder(this.reportBackedPanels().twitter.data),
  }));
  /**
   * Whether a Microsoft/X read could not check every campaign: no report has finished yet, or some rows were unread.
   * Such a panel never shows the all-clear, since its unread campaigns raised no action items.
   */
  protected readonly reportBackedUnchecked = computed<Readonly<Record<ReportBackedMonitorPlatform, boolean>>>(() => {
    const unchecked = (data: ReportBackedMonitorResponse | null): boolean =>
      !!data && (!data.metricsAsOf || data.campaigns.some((c) => c.fetchFailed === true));
    const panels = this.reportBackedPanels();
    return { microsoft: unchecked(panels.microsoft.data), twitter: unchecked(panels.twitter.data) };
  });
  /** The two report-backed panels, in render order, with their names. */
  protected readonly reportBackedPanelList: readonly OptimizeReportBackedPanelDef[] = [
    { key: 'microsoft', label: 'Microsoft Ads', icon: 'fa-brands fa-microsoft', color: PLATFORM_BRAND_COLORS['microsoft-ads'] },
    { key: 'twitter', label: 'X Ads', icon: 'fa-brands fa-x-twitter', color: PLATFORM_BRAND_COLORS['twitter-ads'] },
  ];
  private readonly reportBackedSubs: Partial<Record<ReportBackedMonitorPlatform, Subscription>> = {};
  /** The project's own connections (`/monitor/connections`), or null while unknown or with the monitor cutover off. */
  private readonly ownConnections = signal<CampaignMonitorConnections['platforms'] | null>(null);
  /** The LinkedIn, Reddit and Meta accounts this app lists, as each read answers; null until it does. */
  private readonly listedAccounts = signal<Readonly<Record<'linkedin' | 'reddit' | 'meta', MonitorAccountPickerOption[] | null>>>({
    linkedin: null,
    reddit: null,
    meta: null,
  });
  /** The account-picker reads of the current foundation; cancelled on a foundation switch. */
  private pickerSubs: Subscription[] = [];
  /**
   * The LinkedIn/Reddit/Meta pickers the operator has changed by hand. Until then a picker follows its first entry, so
   * the connection's account wins whichever of the list and connections reads answers first.
   */
  private readonly pickedByHand = new Set<'linkedin' | 'reddit' | 'meta'>();
  /**
   * Whether the connections read has answered (or failed). The LinkedIn/Reddit/Meta pickers select nothing before it,
   * so their first read is already the connection's account, whichever read answers first.
   */
  private connectionsSettled = false;

  protected readonly actionInProgress = signal<Record<string, boolean>>({});
  protected readonly actionResults = signal<Record<string, KeywordActionOutcome>>({});
  /**
   * Keywords a confirmed REMOVE deleted on this page, by `keywordIdentityKey`. Recorded when the
   * response lands, from the action that request carried, and never cleared by a re-read: Microsoft's
   * keywords come from a finished saved report, which can still list a keyword after it is gone, and
   * offering Pause/Remove on it again would act on nothing. Held by a root service scoped by the
   * campaigns page, because this tab is destroyed on every tab switch.
   */
  private readonly removedKeywordsService = inject(CampaignRemovedKeywordsService);
  protected readonly removedKeywords = this.removedKeywordsService.removed;
  /**
   * Label and colour per outcome state, as lookup maps so the template does no work.
   *
   * The three states are not two with a variant: an UNCONFIRMED action may already have applied,
   * and a retried REMOVE is irreversible, so it must never read as "Failed".
   */
  protected readonly OUTCOME_LABEL = KEYWORD_ACTION_OUTCOME_LABELS;
  protected readonly OUTCOME_CLASS = KEYWORD_ACTION_OUTCOME_CLASSES;

  protected readonly activeFoundationSlug = computed(() => this.projectSlug());

  public constructor() {
    // Runs in the component's injection context, which is what `toObservable` requires and what
    // lets `takeUntilDestroyed()` bind this component's `DestroyRef` without retaining the
    // subscription by hand. Deliberately not `ngOnInit` — `toObservable` would throw there.
    this.initConflictClearOnRefresh();
    this.initBriefMetricsLoad();
    this.initLinkedInBidCurrencyReads();

    // skip(1) drops the emission toObservable fires immediately on subscribe — ngOnInit already
    // runs the initial load, so only later foundation switches should reach
    // loadForActiveFoundation() again.
    toObservable(this.activeFoundationSlug)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.loadForActiveFoundation());
  }

  public ngOnInit(): void {
    this.loadForActiveFoundation();
  }

  /**
   * Pause or resume one campaign on its ad platform.
   *
   * The write this whole tab exists to reach. It changes money-affecting state on a third party:
   * a success means the ad platform itself moved, not that a row was updated.
   *
   * The ETag is taken from the row the user is looking at, never cached from an earlier render —
   * the server sends it as `If-Match`, and a 412 means someone else moved this campaign since the
   * list was read. That refusal is the point: it stops a pause being applied on the strength of a
   * stale view.
   */
  protected toggleCampaign(row: CampaignRow): void {
    const campaign = row.campaign;
    // A budget change in flight on this row holds the same validator; a toggle sent alongside it
    // would race it to the same `If-Match` and one of the two would 412.
    if (this.rowWriteInFlight(campaign.id)) {
      return;
    }
    // An adopted campaign's Resume is `aria-disabled`, not `disabled`, so it stays focusable and a
    // click still lands here. It does nothing: the reason is already stated beside the button.
    if (row.resumeAdopted) {
      return;
    }
    // The template disables the button for these rows, so reaching here means the DOM and the
    // computed disagreed. Refuse rather than spend a round trip on a 409 the status already
    // predicted — and never send a direction that was never offered.
    if (row.action === 'unavailable') {
      this.toggleError.update((e) => ({ ...e, [campaign.id]: row.unavailableReason }));
      return;
    }
    // Same fail-closed reasoning for a row whose validator a 412 already rejected. The template
    // disables it, so this arm is only reachable if the DOM and the computed disagree — but the
    // request it would send is KNOWN to fail, and the existing conflict message already names the
    // remedy, so it is restated rather than replaced by a second wording for one condition.
    if (row.conflicted) {
      this.toggleError.update((e) => ({ ...e, [campaign.id]: CAMPAIGN_TOGGLE_CONFLICT_MESSAGE }));
      return;
    }
    // The FRESH etag first: the row is an immutable input holding the etag as read, which this
    // session's own earlier toggle already invalidated. Replaying it earns a 412 that reads as
    // someone else's concurrent edit.
    const etag = this.toggledEtag()[campaign.id] ?? campaign.etag ?? '';
    if (etag === '') {
      // No validator means the server would answer 428. Say so here rather than spending a round
      // trip to be told, and name the cause — a row indexed before etags were carried.
      this.toggleError.update((e) => ({ ...e, [campaign.id]: 'This campaign cannot be changed until it is re-indexed.' }));
      return;
    }

    // Narrowed to the two DIRECTIONS here, once. `row.action` is still typed with `'unavailable'`
    // even though the guard above returned for it, and the error handler below reads a per-
    // direction message map — so pinning the direction in a local is what lets that lookup be
    // total instead of cast.
    const direction: Exclude<CampaignToggleAction, 'unavailable'> = row.action;
    const status: CampaignToggleStatus = direction === 'pause' ? 'PAUSED' : 'ACTIVE';
    this.togglePending.update((p) => ({ ...p, [campaign.id]: direction }));
    this.toggleError.update((e) => {
      const next = { ...e };
      delete next[campaign.id];
      return next;
    });

    // Captured at DISPATCH, compared on the response arms. A switch away from this brief while the
    // request is out makes both arms writes about a context that is gone.
    const dispatchedIn = this.writeState.contextGeneration;
    // Captured at DISPATCH too, and for a different reason than `dispatchedIn`: the toast arm
    // below runs after this component may be gone, so it cannot read `campaign.campaign_name`
    // off a signal or an input at that point without reaching into a destroyed view.
    const campaignName = campaign.campaign_name;

    // Deliberately NOT `takeUntilDestroyed`. This is a state-changing mutation against live ad
    // spend, and `lfx-optimization-tab` renders inside `@case ('optimization')` on the parent —
    // so a tab switch DESTROYS this component. Tying the request to component lifetime meant the
    // XHR was aborted mid-flight: the operator clicked Pause, saw "Working", switched tab, and
    // the pause they believed they had submitted was cancelled with nothing shown. If it had not
    // yet committed upstream, the campaign kept spending.
    //
    // `docs/reviews/frontend-checklist.md` §6 is "No bare .subscribe()", and it lists
    // `takeUntilDestroyed()`, `take(1)` and `firstValueFrom` as equally acceptable ways to bound
    // a subscription. It does NOT mandate tying a mutation to the view. `take(1)` satisfies it
    // and completes the subscription on the first emission, so nothing leaks: an HttpClient
    // request is a finite, self-completing observable, and the only thing `takeUntilDestroyed`
    // added here was the abort.
    //
    // Writes made after destruction are inert — signal writes on a dead view render nothing —
    // and the `dispatchedIn` guard already discards responses that outlived their context. What
    // is NOT inert is the toast: `MessageService` is provided at app root and rendered by
    // `app.component`, which outlives the tab, so the outcome reaches the operator wherever they
    // navigated to.
    this.campaignService
      .updateCampaignStatus({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: campaign.id,
        platform: campaign.platform as CampaignPlatform,
        status,
        etag,
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          // Announced BEFORE the context guard, and that ordering is the point. The guard below
          // discards writes aimed at rows that are no longer on screen — but the mutation itself
          // still LANDED, and the operator who asked for it is entitled to know that whether or
          // not they are still looking at this brief. The toast is the only surface that survives
          // both a context switch and this component's destruction.
          this.announceToggleOutcome(direction, campaignName, result.serviceStatus ?? result.newStatus);
          // A response that outlived its context writes nothing. Its campaign id belongs to the
          // abandoned brief, and the maps it would write are keyed by id alone — so the overlay
          // would render against whichever row of the NEW list happens to share that id.
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.togglePending.update((p) => this.omitKeys(p, [campaign.id]));
          this.afterRowWriteSettled(campaign.id);
          // `serviceStatus` is what the SERVICE reports, which is not always what was requested:
          // pausing a `created_degraded` campaign pauses it upstream while deliberately leaving
          // the row's status unchanged. Rendering the request back would claim a transition the
          // service declined to record.
          this.toggledStatus.update((t) => ({ ...t, [campaign.id]: result.serviceStatus ?? result.newStatus }));
          // The toggle bumped the row's version upstream, so the etag this row was read with is
          // now stale. Keeping the fresh one is what makes the NEXT toggle possible: without it
          // pause-then-resume replays a dead validator and fails with a 412 that names the wrong
          // cause. Absent on the legacy per-platform path, which has no row — fall through to the
          // indexed etag there rather than storing ''.
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [campaign.id]: result.etag as string }));
            // Recorded when a list read is already in flight: this validator was minted after
            // that read began, so it outruns whatever the read is about to deliver.
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(campaign.id);
            }
          }
        },
        // The error is BOUND, not discarded. An argument-less handler is structurally incapable of
        // telling a 412 from a 500 or a dropped connection, so every failure got the same "try
        // again" — including the one failure for which retrying provably cannot work.
        error: (err: unknown) => {
          // Branched on the HTTP STATUS, not on the error `code`. The BFF's error middleware
          // writes the upstream status verbatim (`res.status(error.statusCode)`), so a 412 raised
          // by campaign-service's If-Match check arrives here as an `HttpErrorResponse` with
          // `status === 412`. Its `code` field is the generic `'CLIENT_ERROR'` that every 4xx
          // carries, so branching on that would fire on 405 and 409 too.
          //
          // Computed ABOVE the context guard because the toast below needs it. A failure the
          // operator caused is still theirs to hear about after they switch tabs — otherwise the
          // pause they think they submitted fails in silence, which is the whole defect.
          //
          // Classified by the SAME `classifyCampaignWriteFailure` the budget, bid and negative-keyword
          // levers use, so all four agree: a 412 is a conflict, and any 4xx a definite refusal, only
          // in the BFF's `{ error, code }` envelope; anything else (no answer, a proxy's own 4xx or
          // 5xx, campaign-service's "unconfirmed") may have reached the platform and is never
          // reported as "it is still running".
          const outcome = classifyCampaignWriteFailure(err, {
            conflict: CAMPAIGN_TOGGLE_CONFLICT_MESSAGE,
            unconfirmed: CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES[direction],
            failureFallback: CAMPAIGN_TOGGLE_FAILURE_MESSAGES[direction],
          });
          const conflict = outcome.state === 'conflict';
          // A definite failure keeps the per-direction copy, which states which way it left the row,
          // except a refused resume (its message already says so, and says where to resume instead)
          // and the impersonation refusal (#7508), which retrying cannot get past.
          let message = CAMPAIGN_TOGGLE_FAILURE_MESSAGES[direction];
          if (outcome.state !== 'failed' || isCampaignResumeRefusal(err) || isImpersonationReadOnlyRefusal(err)) {
            message = outcome.message;
          }
          this.announceToggleFailure(campaignName, message, outcome.state === 'unconfirmed' ? 'warn' : 'error');
          // Same guard as the success arm, and it matters more here: a 412 landing after a switch
          // would re-arm the conflict banner for a brief that was never conflicted, and add an id
          // that is not in the new list — so no delivery could ever clear it, because the per-row
          // clear only removes ids a delivered row advanced. That is a permanently latched banner,
          // the exact defect this PR set out to remove.
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.togglePending.update((p) => this.omitKeys(p, [campaign.id]));
          this.afterRowWriteSettled(campaign.id);
          // Deliberately NOT optimistic: nothing about the row's status is changed on failure, so
          // the button still offers the action that did not happen. Claiming the pause landed
          // would be the expensive lie here — someone would stop watching a campaign that is
          // still spending.
          this.toggleError.update((e) => ({ ...e, [campaign.id]: message }));
          // A 412 also makes the LIST stale, not just this row: it is the index's proof that the
          // campaign moved under someone else's write. Surfacing the existing re-read affordance
          // is why the copy can send the operator to a refresh — without it the message would name
          // a remedy the tab does not offer. Deliberately an OFFER rather than an automatic
          // re-fetch: a silent reload would swap the rows out from under whoever is mid-click.
          if (conflict) {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(campaign.id);
              return next;
            });
          }
        },
      });
  }

  /** Opens the live-settings drift drawer for one row's campaign. */
  protected openSettingsDrawer(row: CampaignRow): void {
    this.settingsCampaign.set(row.campaign);
    this.settingsDrawerVisible.set(true);
  }

  /** Opens or closes one row's budget editor. A change in flight keeps it open. */
  protected toggleBudgetEditor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.budgetPending()[id]) {
      return;
    }
    if (this.budgetEditorOpen()[id]) {
      this.closeBudgetEditor(id);
      return;
    }
    if (!row.budgetAvailable) {
      return;
    }
    this.budgetEditorOpen.update((open) => ({ ...open, [id]: true }));
    this.readBudgetPacing(row);
  }

  protected closeBudgetEditor(campaignId: string): void {
    if (this.budgetPending()[campaignId]) {
      return;
    }
    this.budgetEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** The editor's Cancel: closes it and returns focus to the row's disclosure button. */
  protected cancelBudgetEditor(campaignId: string): void {
    if (this.budgetPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-budget-edit-${campaignId}`, `campaign-budget-panel-${campaignId}`);
    this.closeBudgetEditor(campaignId);
  }

  /**
   * Hands the operator the ONE control that resolves a monitor finding, reusing that control's
   * own method and guards rather than a second copy of its logic.
   *
   * - `budget` opens the row's editor (or leaves it open) and focuses its amount. It never submits:
   *   the change still needs the operator's own Save.
   * - `pause_resume` runs the row toggle's own `toggleCampaign`, so the pending, conflict, platform
   *   and deployment guards are the toggle's, unchanged — and only to PAUSE an active campaign.
   * - `keywords` moves focus to the keyword actions of the campaign's platform (Google or Microsoft).
   */
  protected resolveFinding(finding: CampaignOptimizeFinding): void {
    const row = finding.row;
    if (row === null || finding.leverBlockedReason !== '') {
      return;
    }
    switch (finding.lever) {
      case 'budget':
        this.openBudgetEditorFor(row);
        return;
      case 'pause_resume':
        // Pause only: a finding never resumes spend, whatever the row's toggle offers right now.
        if (row.action === 'pause') {
          this.toggleCampaign(row);
        }
        return;
      case 'keywords':
        // The keyword table of the campaign's own platform: Microsoft keywords are their own table.
        this.focusAfterRender(row.campaign.platform === 'microsoft-ads' ? 'optimization-microsoft-keywords' : 'optimization-wasted-keywords');
        return;
      case 'none':
        return;
    }
  }

  protected reloadFindings(): void {
    this.briefMetricsReload.update((n) => n + 1);
  }

  /**
   * Change one campaign's budget on its ad platform.
   *
   * The toggle's sibling, and deliberately built the same way: the row's freshest validator is
   * sent as `If-Match`, the fresh one the response returns replaces it for the NEXT write on the
   * row (budget or toggle), a 412 marks the row conflicted, and a response that outlives its
   * (project, brief) writes nothing but the toast.
   *
   * The amount goes out exactly as the operator typed it, in the ad account's own currency. Every
   * refusal upstream owns — the platform's minimum, a shared budget, a pacing mismatch, a currency
   * or provenance problem — comes back as its own message and is shown verbatim. An outcome nobody
   * could confirm is reported as such and never retried here: the change may already be applied,
   * and only the operator, looking at the ad platform, can tell.
   */
  protected changeCampaignBudget(row: CampaignRow, change: CampaignBudgetChange): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    // The template withholds the editor for these rows; reaching here means the DOM and the
    // computed disagreed, so refuse rather than send a change upstream would refuse anyway.
    if (!row.budgetAvailable) {
      this.budgetOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: row.budgetUnavailableReason } }));
      return;
    }
    if (row.conflicted) {
      this.budgetOutcome.update((o) => ({ ...o, [id]: { state: 'conflict', message: CAMPAIGN_BUDGET_CONFLICT_MESSAGE } }));
      return;
    }
    // The FRESH etag first, for the reason `toggleCampaign` gives: an earlier write this session
    // (a toggle or a budget change) already invalidated the one the row was read with.
    const etag = this.toggledEtag()[id] ?? campaign.etag ?? '';
    if (etag === '') {
      this.budgetOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: 'This campaign cannot be changed until it is re-indexed.' } }));
      return;
    }

    this.budgetPending.update((p) => ({ ...p, [id]: true }));
    this.budgetOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;

    // `take(1)`, not `takeUntilDestroyed`, for the toggle's reason: a tab switch destroys this
    // component, and aborting a budget write mid-flight would leave its outcome unknown with
    // nothing shown. The toast carries the outcome past the component.
    this.campaignService
      .updateCampaignBudget({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: id,
        budget: change.budget,
        budgetType: change.budgetType,
        etag,
        // A wording hint for the BFF only (an X refusal explained in X's terms); never sent upstream.
        // `budgetAvailable` already proved the platform is one of BUDGET_WRITABLE_CAMPAIGN_PLATFORMS.
        platform: campaign.platform as CampaignPlatform,
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.announceBudgetSuccess(campaignName, result.budget, result.budgetType);
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.budgetPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.confirmedBudget.update((c) => ({ ...c, [id]: { budget: result.budget, budgetType: result.budgetType } }));
          this.returnFocusToDisclosure(`campaign-budget-edit-${id}`, `campaign-budget-panel-${id}`);
          this.budgetEditorOpen.update((open) => this.omitKeys(open, [id]));
          // The change bumped the row's version upstream. Without the fresh etag the next write on
          // this row — another budget change, or a pause — would replay a dead validator and 412.
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(id);
            }
          }
        },
        error: (err: unknown) => {
          const outcome = campaignBudgetFailureOutcome(err);
          this.announceBudgetFailure(campaignName, outcome);
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.budgetPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.budgetOutcome.update((o) => ({ ...o, [id]: outcome }));
          // Same evidence as the toggle's 412: this view was read before a write it never saw, so
          // the row's validator is dead for BOTH controls until a refresh proves it advanced.
          if (outcome.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(id);
              return next;
            });
          }
        },
      });
  }

  /** Opens or closes one row's bid editor. A change in flight keeps it open. */
  protected toggleBidEditor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.bidPending()[id]) {
      return;
    }
    if (this.bidEditorOpen()[id]) {
      this.closeBidEditor(id);
      return;
    }
    if (!row.bidAvailable) {
      return;
    }
    this.bidEditorOpen.update((open) => ({ ...open, [id]: true }));
  }

  protected closeBidEditor(campaignId: string): void {
    if (this.bidPending()[campaignId]) {
      return;
    }
    this.bidEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** The editor's Cancel: closes it and returns focus to the row's disclosure button. */
  protected cancelBidEditor(campaignId: string): void {
    if (this.bidPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-bid-edit-${campaignId}`, `campaign-bid-panel-${campaignId}`);
    this.closeBidEditor(campaignId);
  }

  /**
   * Opens or closes one row's negative-keyword editor (Google Ads, Microsoft Advertising, Reddit or X). A request in flight keeps it open,
   * but does not keep a CLOSED one shut: after a remount the editor shows the request's progress.
   */
  protected toggleNegativesEditor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.negativesEditorOpen()[id]) {
      this.closeNegativesEditor(id);
      return;
    }
    if (!row.negativeKeywordsAvailable) {
      return;
    }
    this.negativesEditorOpen.update((open) => ({ ...open, [id]: true }));
  }

  protected closeNegativesEditor(campaignId: string): void {
    if (this.negativesPending()[campaignId]) {
      return;
    }
    this.negativesEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** Opens or closes one Reddit or X row's keyword-targeting panel. The panel itself refuses to close mid-removal. */
  protected toggleTargetingPanel(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.targetingPanelOpen()[id]) {
      this.closeTargetingPanel(id);
      return;
    }
    if (!row.keywordTargetingAvailable) {
      return;
    }
    this.targetingPanelOpen.update((open) => ({ ...open, [id]: true }));
  }

  /** Opens or closes one Google Search row's **Add keywords** panel (G28). Uses the negative-keyword lever's live-row rule. */
  protected toggleGoogleKeywordAdd(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.googleKeywordAddOpen()[id]) {
      this.closeGoogleKeywordAdd(id);
      return;
    }
    if (!row.negativeKeywordsAvailable) {
      return;
    }
    this.googleKeywordAddOpen.update((open) => ({ ...open, [id]: true }));
  }

  protected closeGoogleKeywordAdd(campaignId: string): void {
    this.googleKeywordAddOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** Opens or closes one Google Search row's **Negatives** panel (G29). Uses the negative-keyword lever's live-row rule. */
  protected toggleGoogleNegatives(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.googleNegativesOpen()[id]) {
      this.closeGoogleNegatives(id);
      return;
    }
    if (!row.negativeKeywordsAvailable) {
      return;
    }
    this.googleNegativesOpen.update((open) => ({ ...open, [id]: true }));
  }

  protected closeGoogleNegatives(campaignId: string): void {
    this.googleNegativesOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** Opens or closes one Google Ads row's **Bid strategy** card (G27). */
  protected toggleGoogleBidStrategy(campaignId: string): void {
    if (this.googleBidStrategyOpen()[campaignId]) {
      this.closeGoogleBidStrategy(campaignId);
      return;
    }
    this.googleBidStrategyOpen.update((open) => ({ ...open, [campaignId]: true }));
  }

  protected closeGoogleBidStrategy(campaignId: string): void {
    this.googleBidStrategyOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  protected closeTargetingPanel(campaignId: string): void {
    if (this.targetingPending()[campaignId]) {
      return;
    }
    this.targetingPanelOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** The row note's Dismiss: forgets one campaign's settled negative-keyword result. */
  protected dismissNegativesResult(campaignId: string): void {
    this.negativeKeywordsService.dismiss(this.projectSlug(), this.briefId(), campaignId);
  }

  /** Opens or closes one Meta row's ad-set panel. A change in flight keeps it open. */
  protected toggleAdSetsPanel(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.adSetsPanelOpen()[id]) {
      this.closeAdSetsPanel(id);
      return;
    }
    if (!row.adSetsAvailable) {
      return;
    }
    this.adSetsPanelOpen.update((open) => ({ ...open, [id]: true }));
  }

  protected closeAdSetsPanel(campaignId: string): void {
    if (this.adSetPending()[campaignId]) {
      return;
    }
    this.adSetsPanelOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /** The panel's Close: closes it and returns focus to the row's "Ad sets" disclosure, as the budget and bid editors do. */
  protected cancelAdSetsPanel(campaignId: string): void {
    if (this.adSetPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-ad-sets-edit-${campaignId}`, `campaign-ad-sets-panel-${campaignId}`);
    this.closeAdSetsPanel(campaignId);
  }

  /** Opens or closes one Reddit row's ad-group panel (#7524). A change in flight keeps it open. */
  protected toggleRedditEntitiesPanel(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.redditEntitiesPanelOpen()[id]) {
      this.cancelRedditEntitiesPanel(id);
      return;
    }
    if (row.redditEntitiesUnavailableReason !== '') {
      return;
    }
    this.redditEntitiesPanelOpen.update((open) => ({ ...open, [id]: true }));
  }

  /** The panel's Close: closes it and returns focus to the row's "Ad groups" disclosure. */
  protected cancelRedditEntitiesPanel(campaignId: string): void {
    if (this.redditEntityPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-reddit-entities-edit-${campaignId}`, `campaign-reddit-entities-panel-${campaignId}`);
    this.redditEntitiesPanelOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /**
   * Pause or resume one Reddit ad group or ad (#7524), or clear LFX's pause of it: the change the panel confirmed. A
   * request carrying `creative` changes that ad's creative instead (#7566), on the same row state and validator rules.
   *
   * Built like the Meta ad-set change, on the same row state: the row's freshest validator goes out as `If-Match`
   * (never the panel's list ETag), one write per row at a time, and the pending change and its outcome are kept here,
   * so a list refresh or a closed panel neither strands the row nor drops an "unconfirmed, check Reddit Ads Manager"
   * result. What the answer means for the validator is `redditEntityValidatorAfter`: a confirmed change's ETag is
   * adopted, a 412 marks the row conflicted, and an unknown or partial outcome HOLDS the row until campaign-service's
   * own row is read (`holdUnknownValidator`), so the row's other writes never send a dead validator. NEVER retried;
   * the panel re-reads its list after every answer.
   */
  protected changeRedditEntityStatus(row: CampaignRow, request: RedditEntityPanelRequest): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    const settle = (outcome: { state: RedditEntityRowOutcome['state']; message: string }): RedditEntityRowOutcome => ({
      ...outcome,
      entityId: request.id,
      tone: redditEntityOutcomeTone(outcome.state),
    });
    // The panel disables these; reaching here means the DOM and the computed disagreed, so nothing is sent.
    if (row.conflicted) {
      this.redditEntityOutcome.update((o) => ({ ...o, [id]: settle({ state: 'conflict', message: REDDIT_ENTITIES_BLOCKED_STALE_REASON }) }));
      return;
    }
    const allowed = request.creative
      ? redditAdCreativeAllowed(row.redditEntityEligibility)
      : redditEntityDirectionAllowed(row.redditEntityEligibility, request.status);
    if (!allowed) {
      this.redditEntityOutcome.update((o) => ({ ...o, [id]: settle({ state: 'failed', message: row.redditEntityEligibility.reason }) }));
      return;
    }
    const etag = this.toggledEtag()[id] ?? campaign.etag ?? '';
    if (etag === '') {
      this.redditEntityOutcome.update((o) => ({ ...o, [id]: settle({ state: 'failed', message: 'This campaign cannot be changed until it is re-indexed.' }) }));
      return;
    }

    this.redditEntityPending.update((p) => ({ ...p, [id]: request }));
    this.redditEntityOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;
    const finish = (outcome: RedditEntityRowOutcome, httpStatus: number, answerEtag: string | null): void => {
      this.announceRedditEntityOutcome(campaignName, request, outcome);
      if (dispatchedIn !== this.writeState.contextGeneration) {
        return;
      }
      this.redditEntityPending.update((p) => this.omitKeys(p, [id]));
      this.redditEntityOutcome.update((o) => ({ ...o, [id]: outcome }));
      // Bumped even with the panel closed: the outcome is kept for it, and its next read must follow this change.
      this.redditEntitiesReload.update((tokens) => ({ ...tokens, [id]: (tokens[id] ?? 0) + 1 }));
      const effect = redditEntityValidatorAfter(outcome.state, httpStatus);
      if (effect === 'adopt' && answerEtag !== null) {
        this.toggledEtag.update((e) => ({ ...e, [id]: answerEtag }));
        if (this.writeState.listReadInFlight) {
          this.writeState.etagsWrittenDuringRead.add(id);
        }
      } else if (effect === 'conflict') {
        this.conflictedCampaignIds.update((ids) => new Set(ids).add(id));
      } else if (effect === 'hold' || effect === 'adopt') {
        // `adopt` without an ETag: the version may have moved, so it is unknown too.
        this.holdUnknownValidator(id, etag);
      }
    };

    const failure = (err: unknown): { status: number; code: string | null; message: string | null; enveloped: boolean } => {
      const body: unknown = err instanceof HttpErrorResponse ? err.error : undefined;
      const enveloped = isBffErrorEnvelope(body);
      return {
        status: err instanceof HttpErrorResponse ? err.status : 0,
        code: enveloped ? (body as { code: string }).code : null,
        message: readCampaignWriteErrorMessage(body) ?? null,
        enveloped,
      };
    };

    // An ad's creative change (#7566): the same row state and validator rules, its own call and words. Never retried:
    // each attempt authors another post, so an unconfirmed answer holds the row until it is read again.
    if (request.creative) {
      this.campaignService
        .changeRedditAdCreative(this.projectSlug(), id, request.id, { ...request.creative, briefId: this.briefId(), etag })
        .pipe(take(1))
        .subscribe({
          next: (result) => {
            const answerEtag = typeof result?.etag === 'string' && result.etag !== '' ? result.etag : null;
            finish(settle(redditAdCreativeSuccessOutcome(request, result)), 200, answerEtag);
          },
          error: (err: unknown) => {
            const answer = failure(err);
            finish(settle(redditAdCreativeFailureOutcome(answer)), answer.status, null);
          },
        });
      return;
    }

    // `take(1)`, not `takeUntilDestroyed`: a tab switch must not abort a write on a live campaign; the toast carries the outcome.
    this.campaignService
      .updateRedditEntityStatus(this.projectSlug(), id, request.kind, request.id, { briefId: this.briefId(), status: request.status, etag })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const outcome = redditEntitySuccessOutcome(request, result);
          const answerEtag = typeof result?.etag === 'string' && result.etag !== '' ? result.etag : null;
          finish(settle(outcome), 200, answerEtag);
        },
        error: (err: unknown) => {
          const answer = failure(err);
          finish(settle(redditEntityFailureOutcome(answer)), answer.status, null);
        },
      });
  }

  /**
   * Pause or resume one ad set of a Meta campaign.
   *
   * Built like the budget and bid changes, on the same row state: the row's freshest validator goes
   * out as `If-Match`, the one the response returns replaces it (a change to the recorded ad set
   * bumps the row's version), a 412 marks the row conflicted, and a response that outlives its
   * (project, brief) writes nothing but the toast. One write per row at a time.
   *
   * NEVER retried. Whatever the answer, the panel re-reads the ad sets so the operator sees what
   * Meta holds now: after a 412 (nothing was changed), after an unconfirmed outcome (it may or may
   * not have been applied), and after a 409 that says the status WAS changed. After a PAUSE that
   * came back unconfirmed, the panel shows campaign-service's advice to re-read
   * `deliberately_paused`, and what the re-read shows.
   *
   * A request that carries an `ad` changes that ONE ad instead (`toggle-meta-ad-status`): the same
   * row state, validator, lock and re-read, with the ad's own words and failure classifier.
   */
  protected changeMetaAdSetStatus(row: CampaignRow, request: MetaAdSetToggleRequest): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    const outcomeOf = (state: MetaAdSetToggleOutcome['state'], message: string): MetaAdSetToggleOutcome => ({
      state,
      message,
      adSetId: request.adSetId,
      adSetName: request.adSetName,
      requestedStatus: request.status,
      ...(request.ad ? { adId: request.ad.id } : {}),
    });
    // The template disables the toggles for these rows; reaching here means the DOM and the
    // computed disagreed, so refuse rather than send a change upstream would refuse anyway.
    if (!row.adSetsAvailable) {
      this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf('failed', row.adSetsUnavailableReason) }));
      return;
    }
    if (row.conflicted) {
      this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf('conflict', META_AD_SET_BLOCKED_STALE_REASON) }));
      return;
    }
    // The campaign's state refuses this direction (e.g. a resume under `created_degraded`): upstream
    // would answer 409, so nothing is sent. The panel disables such an action; this is the backstop.
    if (!metaAdSetDirectionAllowed(row.adSetEligibility, request.status)) {
      this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf('failed', row.adSetEligibility.reason) }));
      return;
    }
    const etag = this.toggledEtag()[id] ?? campaign.etag ?? '';
    if (etag === '') {
      this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf('failed', 'This campaign cannot be changed until it is re-indexed.') }));
      return;
    }

    this.adSetPending.update((p) => ({ ...p, [id]: { adSetId: request.adSetId, kind: request.kind, ...(request.ad ? { adId: request.ad.id } : {}) } }));
    this.adSetOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;
    const verb = request.status === 'PAUSED' ? 'Paused' : 'Resumed';
    const unconfirmed = (message: string): void => {
      this.announceAdSetFailure(campaignName, request, 'unconfirmed', message);
      if (dispatchedIn !== this.writeState.contextGeneration) {
        return;
      }
      this.adSetPending.update((p) => this.omitKeys(p, [id]));
      this.afterRowWriteSettled(id);
      this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf('unconfirmed', message) }));
      this.bumpAdSetsReload(id);
      this.holdUnknownValidator(id, etag);
    };

    // `take(1)`, not `takeUntilDestroyed`, for the toggle's reason: a tab switch destroys this
    // component, and aborting a write on a live ad set would leave its outcome unknown with nothing
    // shown. The toast carries the outcome past the component.
    const params = { projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: id, adSetId: request.adSetId, status: request.status, etag };
    const ad = request.ad;
    const write$: Observable<CampaignServiceMetaAdStatusChange> = ad
      ? this.campaignService.updateMetaAdStatus({ ...params, adId: ad.id })
      : this.campaignService.updateMetaAdSetStatus(params);
    write$.pipe(take(1)).subscribe({
      next: (result) => {
        // A 2xx counts as applied only when it answers THIS request: the same ad set, the same
        // status, and an outcome campaign-service defines. Anything else proves nothing about what
        // Meta holds, so it takes the unconfirmed path: no success toast, and its etag is not
        // adopted (it may not be this row's).
        const answers =
          !!result &&
          result.ad_set_id === request.adSetId &&
          (ad === undefined || result.ad_id === ad.id) &&
          result.requested_status === request.status &&
          (result.outcome === 'APPLIED' || result.outcome === 'ALREADY_IN_STATE');
        if (!answers) {
          unconfirmed(ad ? META_AD_UNCONFIRMED_MESSAGE : META_AD_SET_UNCONFIRMED_MESSAGE);
          return;
        }
        const already = result.outcome === 'ALREADY_IN_STATE';
        const message = this.adSetSuccessMessage(request, already, verb);
        this.messageService.add({ severity: 'success', summary: `${ad ? 'Ad' : 'Ad set'} changed in ${campaignName}`, detail: message, life: 5000 });
        if (dispatchedIn !== this.writeState.contextGeneration) {
          return;
        }
        this.adSetPending.update((p) => this.omitKeys(p, [id]));
        this.afterRowWriteSettled(id);
        this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf(already ? 'already' : 'applied', message) }));
        this.bumpAdSetsReload(id);
        // A pause or resume of the recorded ad set bumped the row's version. Without the fresh
        // etag the next write on this row would replay a dead validator and 412.
        if (result.etag) {
          this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
          if (this.writeState.listReadInFlight) {
            this.writeState.etagsWrittenDuringRead.add(id);
          }
        }
      },
      error: (err: unknown) => {
        const failure = ad ? metaAdFailureOutcome(err) : metaAdSetFailureOutcome(err);
        if (failure.state === 'unconfirmed') {
          unconfirmed(failure.message);
          return;
        }
        this.announceAdSetFailure(campaignName, request, failure.state, failure.message);
        if (dispatchedIn !== this.writeState.contextGeneration) {
          return;
        }
        this.adSetPending.update((p) => this.omitKeys(p, [id]));
        this.afterRowWriteSettled(id);
        this.adSetOutcome.update((o) => ({ ...o, [id]: outcomeOf(failure.state, failure.message) }));
        // Re-read, never retry: the operator decides from what Meta now holds.
        this.bumpAdSetsReload(id);
        // Same evidence as the toggle's 412: this view's validator is dead for every control on the row.
        if (failure.state === 'conflict') {
          this.conflictedCampaignIds.update((ids) => {
            const next = new Set(ids);
            next.add(id);
            return next;
          });
        } else if (!metaAdSetWriteLeftValidatorKnown(err)) {
          // A 409 that says the status WAS changed, a definite 503 that settled the record, any
          // 5xx: each may have bumped the row's version, so its validator is unknown too.
          this.holdUnknownValidator(id, etag);
        }
      },
    });
  }

  /**
   * Add one ad to an ad set of a Meta campaign (#7961), on the same row state, lock, validator and re-read as
   * `changeMetaAdSetStatus`. NEVER retried: a repeat adds another ad. A confirmed add adopts the answer's etag.
   * An add that did not finish, may have happened or answered without an etag holds the row until its validator is read
   * again. A refused ad is kept, so the form can start from it after a refresh.
   */
  protected addMetaAd(row: CampaignRow, { adSetId, adSetName, ad }: MetaAdAddPanelRequest): void {
    const { id, campaign_name: campaignName, etag: indexedEtag } = row.campaign;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    const setOutcome = (state: MetaAdSetToggleOutcome['state'], message: string): void =>
      this.adSetOutcome.update((o) => ({
        ...o,
        [id]: { state, message, adSetId, adSetName, requestedStatus: ad.activate ? 'ACTIVE' : 'PAUSED', added: true },
      }));
    // The panel disables Add ad for these rows; refuse here too rather than send what upstream would refuse.
    if (!row.adSetsAvailable || !metaAdSetDirectionAllowed(row.adSetEligibility, 'ACTIVE')) {
      setOutcome('failed', row.adSetsUnavailableReason || row.adSetEligibility.reason);
      return;
    }
    if (row.conflicted) {
      setOutcome('conflict', META_AD_SET_BLOCKED_STALE_REASON);
      return;
    }
    const etag = this.toggledEtag()[id] ?? indexedEtag ?? '';
    if (etag === '') {
      setOutcome('failed', 'This campaign cannot be changed until it is re-indexed.');
      return;
    }

    this.adSetPending.update((p) => ({ ...p, [id]: { adSetId, kind: 'add' } }));
    this.adSetOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    /** Ends the add in the panel and re-reads the ads. False when the view has moved to another brief, where only the toast is due. */
    const settle = (state: MetaAdSetToggleOutcome['state'], message: string): boolean => {
      if (dispatchedIn !== this.writeState.contextGeneration) {
        return false;
      }
      this.adSetPending.update((p) => this.omitKeys(p, [id]));
      this.afterRowWriteSettled(id);
      setOutcome(state, message);
      this.refusedMetaAd.update((r) => (state === 'failed' || state === 'conflict' ? { ...r, [id]: { ...ad, adSetId } } : this.omitKeys(r, [id])));
      this.bumpAdSetsReload(id);
      return true;
    };
    const mayExist = (state: 'incomplete' | 'unconfirmed', message: string): void => {
      const summary = state === 'incomplete' ? `Ad added, but not finished, in ${campaignName}` : `New ad not confirmed in ${campaignName}`;
      this.messageService.add({ severity: 'warn', summary, detail: message, sticky: true });
      if (settle('unconfirmed', message)) {
        this.holdUnknownValidator(id, etag);
      }
    };

    // `take(1)`, not `takeUntilDestroyed`, as for a status change: a tab switch must not abort a live write.
    this.campaignService
      .addMetaAd(this.projectSlug(), id, { ...ad, briefId: this.briefId(), etag })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const answer = metaAdAddAnswer(ad, adSetName, result);
          if (answer.state !== 'added') {
            mayExist(answer.state, answer.message);
            return;
          }
          this.messageService.add({ severity: 'success', summary: `Ad added in ${campaignName}`, detail: answer.message, life: 5000 });
          if (!settle('applied', answer.message)) {
            return;
          }
          const fresh = result.etag;
          if (!fresh) {
            this.holdUnknownValidator(id, etag);
            return;
          }
          this.toggledEtag.update((e) => ({ ...e, [id]: fresh }));
          if (this.writeState.listReadInFlight) {
            this.writeState.etagsWrittenDuringRead.add(id);
          }
        },
        error: (err: unknown) => {
          const failure = metaAdAddFailure(err);
          if (failure.state === 'incomplete' || failure.state === 'unconfirmed') {
            mayExist(failure.state, failure.message);
            return;
          }
          this.messageService.add({ severity: 'error', summary: `Ad not added in ${campaignName}`, detail: failure.message, sticky: true });
          if (!settle(failure.state, failure.message)) {
            return;
          }
          if (failure.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => new Set(ids).add(id));
          } else if (!metaAdSetWriteLeftValidatorKnown(err)) {
            this.holdUnknownValidator(id, etag);
          }
        },
      });
  }

  /**
   * Change one campaign's manual max CPC bid on its ad platform.
   *
   * The budget change's sibling, built the same way and on the same row state: the freshest
   * validator goes out as `If-Match`, the fresh one the response returns replaces it for the next
   * write on the row (bid, budget or toggle), a 412 marks the row conflicted, and a response that
   * outlives its (project, brief) writes nothing but the toast. One write per row at a time, since
   * every write needs the same validator.
   *
   * The bid goes out exactly as typed, in the ad account's own currency. Upstream's refusals are
   * shown verbatim — including its neutral 409 when the campaign is not on a manual per-click bid.
   * An outcome nobody could confirm is reported as possibly applied and never retried here.
   */
  protected changeCampaignBid(row: CampaignRow, change: CampaignBidChange): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    if (!row.bidAvailable) {
      this.bidOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: row.bidUnavailableReason } }));
      return;
    }
    if (row.conflicted) {
      this.bidOutcome.update((o) => ({ ...o, [id]: { state: 'conflict', message: CAMPAIGN_BID_CONFLICT_MESSAGE } }));
      return;
    }
    const etag = this.toggledEtag()[id] ?? campaign.etag ?? '';
    if (etag === '') {
      this.bidOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: 'This campaign cannot be changed until it is re-indexed.' } }));
      return;
    }

    this.bidPending.update((p) => ({ ...p, [id]: true }));
    this.bidOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;

    // `take(1)`, not `takeUntilDestroyed`, for the toggle's reason: a tab switch must not abort a
    // write against live spend. The toast carries the outcome past the component.
    this.campaignService
      .updateCampaignBid({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: id,
        bid: change.bid,
        bidType: DEFAULT_CAMPAIGN_BID_TYPE,
        etag,
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.announceBidSuccess(campaignName, result.bid);
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.bidPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.confirmedBid.update((c) => ({ ...c, [id]: { bid: result.bid, version: campaignEtagVersion(result.etag) } }));
          this.readLinkedInBidCurrency(campaign);
          this.returnFocusToDisclosure(`campaign-bid-edit-${id}`, `campaign-bid-panel-${id}`);
          this.bidEditorOpen.update((open) => this.omitKeys(open, [id]));
          // The change bumped the row's version upstream; the next write on the row needs this one.
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(id);
            }
          }
        },
        error: (err: unknown) => {
          const outcome = campaignBidFailureOutcome(err);
          this.announceBidFailure(campaignName, outcome);
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.bidPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.bidOutcome.update((o) => ({ ...o, [id]: outcome }));
          if (outcome.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(id);
              return next;
            });
          }
        },
      });
  }

  /** Opens or closes one LinkedIn row's targeting panel (#7404). A change in flight keeps it open. */
  protected toggleLinkedInTargetingEditor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.linkedInTargetingPending()[id]) {
      return;
    }
    if (this.linkedInTargetingEditorOpen()[id]) {
      this.linkedInTargetingEditorOpen.update((open) => this.omitKeys(open, [id]));
      return;
    }
    if (!row.linkedInTargetingOffered || row.linkedInTargetingUnavailableReason !== '') {
      return;
    }
    this.linkedInTargetingEditorOpen.update((open) => ({ ...open, [id]: true }));
  }

  /** Opens or closes one Reddit row's targeting panel (#7525). The panel owns its read; this tab owns the write. */
  protected toggleRedditTargetingEditor(campaignId: string): void {
    if (this.redditTargetingPending()[campaignId]) {
      return;
    }
    if (this.redditTargetingEditorOpen()[campaignId]) {
      this.redditTargetingEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
      return;
    }
    if (this.redditTargetingReasons()[campaignId] !== '') {
      return;
    }
    this.dismissRedditTargetingOutcome(campaignId);
    this.redditTargetingEditorOpen.update((open) => ({ ...open, [campaignId]: true }));
  }

  /** The Reddit panel's Cancel: closes it and returns focus to the row's disclosure button. */
  protected cancelRedditTargetingEditor(campaignId: string): void {
    if (this.redditTargetingPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-rd-targeting-edit-${campaignId}`, `campaign-rd-targeting-panel-${campaignId}`);
    this.redditTargetingEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /**
   * Clears a Reddit row's kept outcome when its panel reloads the live targeting, except a conflict: a targeting read
   * re-reads neither the row's status nor its validator, so only the row leaving the conflicted set ends it (Refresh
   * campaigns, a released validator hold, or a complete list without the row; see `dropRedditTargetingConflicts`).
   */
  protected dismissRedditTargetingOutcome(campaignId: string): void {
    if (this.redditTargetingOutcome()[campaignId]?.state === 'conflict') {
      return;
    }
    this.redditTargetingOutcome.update((o) => this.omitKeys(o, [campaignId]));
  }

  /**
   * Changes a Reddit campaign's communities, interests or locations (#7525) on the row's guarded write path, as
   * `changeLinkedInTargeting` does: one write per row, the If-Match is the ETag of the live read the panel holds (the
   * panel refuses to send once the row's ETag is past that read), and the fresh ETag comes back into `toggledEtag`. For the
   * same (project, brief) the pending flag always clears and the ETag is always adopted, even when a list refresh rebuilt
   * or closed the panel, and the outcome lives here so it survives that too; a (project, brief) change already reset them.
   */
  protected changeRedditTargeting(row: CampaignRow, submission: RedditTargetingUpdateSubmission): void {
    const id = row.campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    const unavailable = this.redditTargetingReasons()[id];
    if (unavailable === undefined || unavailable !== '') {
      this.redditTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: unavailable || REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK } }));
      return;
    }
    if (row.conflicted) {
      this.redditTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'conflict', message: REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE } }));
      return;
    }
    if (submission.etag === '') {
      this.redditTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: REDDIT_TARGETING_UPDATE_FAILURE_FALLBACK } }));
      return;
    }
    const projectSlug = this.projectSlug();
    // Holds the campaign on every keyword lever (negatives, keyword add and removal all read the reservation) for the
    // write's life, and refuses while one of them is out: both take Reddit's ad-group targeting lock.
    if (!this.negativeKeywordsService.reserve(projectSlug, id)) {
      this.redditTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: REDDIT_TARGETING_UPDATE_KEYWORD_BUSY_REASON } }));
      return;
    }

    this.redditTargetingPending.update((p) => ({ ...p, [id]: true }));
    this.redditTargetingOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = row.campaign.campaign_name;

    // `take(1)`, not `takeUntilDestroyed`: a tab switch must not abort a write against live spend.
    this.campaignService
      .updateRedditCampaignTargeting({
        projectSlug,
        briefId: this.briefId(),
        campaignId: id,
        etag: submission.etag,
        redditTargeting: submission.redditTargeting,
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: 'success',
            summary: `Targeting changed for ${campaignName}`,
            detail: 'Reddit now targets the communities, interests and locations you saved.',
            life: 5000,
          });
          // Released whatever the context: the hold is keyed by (project, campaign), not by this tab. The change moved
          // the ad group's targeting, so every open keyword panel's revision is stale.
          this.negativeKeywordsService.release(projectSlug, id);
          this.keywordTargetingService.invalidateRevision(projectSlug, id);
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.redditTargetingPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
            // The status confirmed at that version goes with it, as on a toggle: another manager may have resumed or
            // paused the campaign since this tab read it (#7537).
            if (result.serviceStatus) {
              this.toggledStatus.update((t) => ({ ...t, [id]: result.serviceStatus }));
            }
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(id);
            }
          }
          this.redditTargetingSaves.update((n) => ({ ...n, [id]: (n[id] ?? 0) + 1 }));
        },
        error: (err: unknown) => {
          const outcome = redditTargetingUpdateFailureOutcome(err);
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Targeting change not confirmed for ${campaignName}` : `Targeting not changed for ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
          this.negativeKeywordsService.release(projectSlug, id);
          // An unconfirmed change (no answer, any 5xx) may have applied, so the keyword revisions are stale as after a success.
          if (outcome.state === 'unconfirmed') {
            this.keywordTargetingService.invalidateRevision(projectSlug, id);
          }
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.redditTargetingPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.redditTargetingOutcome.update((o) => ({ ...o, [id]: outcome }));
          if (outcome.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(id);
              return next;
            });
          }
        },
      });
  }

  /** The panel's Cancel: closes it and returns focus to the row's disclosure button. */
  protected cancelLinkedInTargetingEditor(campaignId: string): void {
    if (this.linkedInTargetingPending()[campaignId]) {
      return;
    }
    this.returnFocusToDisclosure(`campaign-li-targeting-edit-${campaignId}`, `campaign-li-targeting-panel-${campaignId}`);
    this.linkedInTargetingEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /**
   * Replaces a LinkedIn campaign's whole targeting and locations (#7404), built like the bid change on the same row
   * state, except for the If-Match: the ETag of the live targeting read the panel opened on (#7505), so a write on the
   * campaign since that read is a 412 rather than an overwrite. The fresh ETag comes back into `toggledEtag`, a 412 marks
   * the row conflicted, and a response that outlives its (project, brief) writes nothing but the toast.
   */
  protected changeLinkedInTargeting(row: CampaignRow, submission: LinkedInTargetingUpdateSubmission): void {
    const { change, etag } = submission;
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    if (!row.linkedInTargetingOffered || row.linkedInTargetingUnavailableReason !== '') {
      this.linkedInTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: row.linkedInTargetingUnavailableReason } }));
      return;
    }
    if (row.conflicted) {
      this.linkedInTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'conflict', message: LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE } }));
      return;
    }
    const payload = linkedInTargetingUpdatePayload(change);
    if (payload === null) {
      this.linkedInTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK } }));
      return;
    }
    if (etag === '') {
      this.linkedInTargetingOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: LINKEDIN_TARGETING_UPDATE_FAILURE_FALLBACK } }));
      return;
    }

    this.linkedInTargetingPending.update((p) => ({ ...p, [id]: true }));
    this.linkedInTargetingOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;

    // `take(1)`, not `takeUntilDestroyed`, for the toggle's reason: a tab switch must not abort a write against live
    // spend. The toast carries the outcome past the component.
    this.campaignService
      .updateCampaignTargeting({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: id, ...payload, etag })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: 'success',
            summary: `Targeting changed for ${campaignName}`,
            detail: 'LinkedIn now targets the audience and locations you saved.',
            life: 5000,
          });
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.linkedInTargetingPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.returnFocusToDisclosure(`campaign-li-targeting-edit-${id}`, `campaign-li-targeting-panel-${id}`);
          this.linkedInTargetingEditorOpen.update((open) => this.omitKeys(open, [id]));
          // The change bumped the row's version upstream; the next write on the row needs this one.
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(id);
            }
          }
        },
        error: (err: unknown) => {
          const outcome = linkedInTargetingUpdateFailureOutcome(err);
          this.messageService.add({
            severity: outcome.state === 'unconfirmed' ? 'warn' : 'error',
            summary: outcome.state === 'unconfirmed' ? `Targeting change not confirmed for ${campaignName}` : `Targeting not changed for ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.linkedInTargetingPending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.linkedInTargetingOutcome.update((o) => ({ ...o, [id]: outcome }));
          if (outcome.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(id);
              return next;
            });
          }
        },
      });
  }

  /** Opens or closes one row's end-date panel (#7462). A change in flight keeps it open. */
  protected toggleScheduleEditor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (this.schedulePending()[id]) {
      return;
    }
    if (this.scheduleEditorOpen()[id]) {
      this.scheduleEditorOpen.update((open) => this.omitKeys(open, [id]));
      return;
    }
    if (row.schedulePlatform === null || row.scheduleUnavailableReason !== '') {
      return;
    }
    this.scheduleEditorOpen.update((open) => ({ ...open, [id]: true }));
  }

  /** The panel's Cancel: closes it and returns focus to the row's disclosure button. */
  protected cancelScheduleEditor(row: CampaignRow): void {
    const campaignId = row.campaign.id;
    if (this.schedulePending()[campaignId]) {
      return;
    }
    const key = row.scheduleDomKey;
    this.returnFocusToDisclosure(`campaign-${key}-end-date-edit-${campaignId}`, `campaign-${key}-end-date-panel-${campaignId}`);
    this.scheduleEditorOpen.update((open) => this.omitKeys(open, [campaignId]));
  }

  /**
   * Changes a campaign's end date (#7462) on any platform that offers it, built like the targeting change on the same row
   * state: the row's freshest validator goes as If-Match, the fresh one comes back into `toggledEtag`, a 412 marks the
   * row conflicted, and a response that outlives its (project, brief) writes nothing but the toast.
   */
  protected changeSchedule(row: CampaignRow, change: LinkedInScheduleUpdateChange): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (this.rowWriteInFlight(id)) {
      return;
    }
    const platform = row.schedulePlatform;
    if (platform === null || row.scheduleUnavailableReason !== '') {
      this.scheduleOutcome.update((o) => ({
        ...o,
        [id]: { state: 'failed', message: row.scheduleUnavailableReason || LINKEDIN_SCHEDULE_UPDATE_NOT_OFFERED_MESSAGE },
      }));
      return;
    }
    const copy = campaignScheduleUpdateCopy(platform);
    const key = row.scheduleDomKey;
    if (row.conflicted) {
      this.scheduleOutcome.update((o) => ({ ...o, [id]: { state: 'conflict', message: copy.conflictMessage } }));
      return;
    }
    const etag = this.toggledEtag()[id] ?? campaign.etag ?? '';
    if (etag === '') {
      this.scheduleOutcome.update((o) => ({ ...o, [id]: { state: 'failed', message: LINKEDIN_SCHEDULE_UPDATE_NOT_INDEXED_MESSAGE } }));
      return;
    }

    this.schedulePending.update((p) => ({ ...p, [id]: true }));
    this.scheduleOutcome.update((o) => this.omitKeys(o, [id]));
    const dispatchedIn = this.writeState.contextGeneration;
    const campaignName = campaign.campaign_name;

    // `take(1)`, not `takeUntilDestroyed`, for the toggle's reason: a tab switch must not abort a write against live
    // spend. The toast carries the outcome past the component.
    this.campaignService
      .updateCampaignSchedule({
        projectSlug: this.projectSlug(),
        briefId: this.briefId(),
        campaignId: id,
        endDate: change.endDate,
        etag,
        platform,
        ...(change.startDate === undefined ? {} : { startDate: change.startDate }),
      })
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: 'success',
            // Neutral on delivery and on whether the platform was written: a retry may only record an end it already held.
            summary: result.startDate === undefined ? `End date saved for ${campaignName}` : `Dates saved for ${campaignName}`,
            detail:
              result.startDate === undefined
                ? `The campaign's end date on ${copy.platformName} is ${result.endDate} (${copy.dateZone}).`
                : `The campaign's flight on ${copy.platformName} runs ${result.startDate} to ${result.endDate} (${copy.dateZone}).`,
            life: 5000,
          });
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.schedulePending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.scheduleRetryDate.update((r) => this.omitKeys(r, [id]));
          this.scheduleRetryStartDate.update((r) => this.omitKeys(r, [id]));
          // A save can land after a tab switch destroyed this view; there is then no disclosure to focus.
          if (!this.destroyRef.destroyed) {
            this.returnFocusToDisclosure(`campaign-${key}-end-date-edit-${id}`, `campaign-${key}-end-date-panel-${id}`);
          }
          this.scheduleEditorOpen.update((open) => this.omitKeys(open, [id]));
          // The change bumped the row's version upstream; the next write on the row needs this one.
          if (result.etag) {
            this.toggledEtag.update((e) => ({ ...e, [id]: result.etag as string }));
            if (this.writeState.listReadInFlight) {
              this.writeState.etagsWrittenDuringRead.add(id);
            }
          }
        },
        error: (err: unknown) => {
          const outcome = linkedInScheduleUpdateFailureOutcome(err, platform);
          this.messageService.add({
            severity: outcome.state === 'failed' ? 'error' : 'warn',
            // A 412 can follow a platform write (campaign-service's row write lost a version race), so it is not "not changed".
            summary: outcome.state === 'failed' ? `End date not changed for ${campaignName}` : `End date change not confirmed for ${campaignName}`,
            detail: outcome.message,
            sticky: true,
          });
          if (dispatchedIn !== this.writeState.contextGeneration) {
            return;
          }
          this.schedulePending.update((p) => this.omitKeys(p, [id]));
          this.afterRowWriteSettled(id);
          this.scheduleOutcome.update((o) => ({ ...o, [id]: outcome }));
          // The inert field and disabled buttons can drop focus to the page during the save: put it back on the field,
          // but only if it is still lost and the panel is still open.
          const active = this.document.activeElement;
          if (!this.destroyRef.destroyed && this.scheduleEditorOpen()[id] && (!active || active === this.document.body)) {
            this.focusAfterRender(`campaign-${key}-end-date-${id}`);
          }
          // The latest attempt that may have reached the platform is the one to retry: an unconfirmed outcome, or a 412,
          // which can also follow a platform write. Kept through later definite refusals (a busy 409 during
          // campaign-service's cooldown): only a success or a context switch settles it.
          if (outcome.state === 'unconfirmed' || outcome.state === 'conflict') {
            this.scheduleRetryDate.update((r) => ({ ...r, [id]: change.endDate }));
            const sentStart = change.startDate;
            this.scheduleRetryStartDate.update((r) => (sentStart === undefined ? this.omitKeys(r, [id]) : { ...r, [id]: sentStart }));
          }
          if (outcome.state === 'conflict') {
            this.conflictedCampaignIds.update((ids) => {
              const next = new Set(ids);
              next.add(id);
              return next;
            });
          }
        },
      });
  }

  /** A pause/remove asked for on a Microsoft keyword row: the Google path, sent with `platform: 'microsoft-ads'`. */
  protected onMicrosoftKeywordAction(request: MicrosoftKeywordActionRequest): void {
    this.executeKeywordAction(request.keyword, request.action, 'microsoft-ads');
  }

  protected setDateRange(days: DateRangeOption): void {
    this.selectedDays.set(days);
    this.fetchData();
    this.fetchLinkedInOptimization();
    this.fetchRedditOptimization();
    this.fetchMetaOptimization();
    this.fetchReportBackedOptimization('microsoft');
    this.fetchReportBackedOptimization('twitter');
  }

  protected refresh(): void {
    // A refresh re-reads the platform, so settled negative-keyword results are stale; one still in
    // flight is kept by the service.
    this.negativeKeywordsService.clearSettled(this.projectSlug(), this.briefId());
    this.keywordTargetingService.clearSettled(this.projectSlug(), this.briefId());
    this.reloadFindings();
    this.microsoftKeywordsReload.update((n) => n + 1);
    this.redditKeywordsReload.update((n) => n + 1);
    this.fetchData();
    this.fetchLinkedInOptimization();
    this.fetchRedditOptimization();
    this.fetchMetaOptimization();
    this.fetchReportBackedOptimization('microsoft');
    this.fetchReportBackedOptimization('twitter');
  }

  protected fetchData(): void {
    this.monitorSub?.unsubscribe();
    this.keywordsSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.googleRestricted.set(false);
    const days = this.selectedDays();

    this.monitorSub = this.campaignService
      .getMonitorData(this.activeFoundationSlug(), days, true, this.selectedGoogleAccountKey() || null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.monitorData.set(data);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          // A picked account refused by a pod with the cutover off (a mixed rollout): read the default account instead.
          // The picker stays, so the account can be picked again once the deployment settles.
          if (this.selectedGoogleAccountKey() && (err as { error?: { code?: unknown } | null } | null)?.error?.code === MONITOR_CUTOVER_MISMATCH_CODE) {
            this.selectedGoogleAccountKey.set('');
            this.monitorData.set(null);
            this.fetchData();
            return;
          }
          if ((err as { error?: { code?: unknown } | null } | null)?.error?.code === MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE) {
            this.googleRestricted.set(true);
            this.monitorData.set(null);
            return;
          }
          // `extractErrorMessage`, not `err?.error?.message`. BaseApiError.toResponse serialises
          // the operator-facing text as `{ error: string }` (`BaseApiError.toResponse`), so `.error.message`
          // is undefined for every error this path produces and the operator got Angular's generic
          // "Http failure response for <url>" instead of the actionable upstream reason. The same
          // reading already exists in `toTransportOutcome`; these loaders never got it (Copilot).
          this.errorRefused.set(err instanceof HttpErrorResponse && err.status === 403);
          this.error.set(extractErrorMessage(err, 'Failed to load optimization data'));
        },
      });

    this.keywordsLoading.set(true);
    this.keywordsData.set(null);
    this.keywordsError.set(null);
    this.keywordsRestricted.set(false);
    this.keywordsSub = this.campaignService
      .getKeywords(this.activeFoundationSlug(), days)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.keywordsData.set(data);
          this.keywordsLoading.set(false);
        },
        error: (err) => {
          if ((err as { error?: { code?: unknown } | null } | null)?.error?.code === MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE) {
            this.keywordsData.set(null);
            this.keywordsRestricted.set(true);
            this.keywordsLoading.set(false);
            return;
          }
          // `extractErrorMessage`, not `err?.error?.message`. BaseApiError.toResponse serialises
          // the operator-facing text as `{ error: string }` (`BaseApiError.toResponse`), so `.error.message`
          // is undefined for every error this path produces and the operator got Angular's generic
          // "Http failure response for <url>" instead of the actionable upstream reason. The same
          // reading already exists in `toTransportOutcome`; these loaders never got it (Copilot).
          this.keywordsError.set(extractErrorMessage(err, 'Failed to load keyword data'));
          this.keywordsLoading.set(false);
        },
      });
  }

  /** The Google Ads picker (#7076): read the picked account, or the server's default for "Default account". */
  protected onGoogleAccountChange(event: Event): void {
    this.selectedGoogleAccountKey.set((event.target as HTMLSelectElement).value);
    // The previous account's action items must not stay up under the new pick while it loads.
    this.monitorData.set(null);
    this.fetchData();
  }

  /** The Microsoft/X picker (#7076): read the picked account's action items. */
  protected onReportBackedAccountChange(panel: ReportBackedMonitorPlatform, event: Event): void {
    this.patchReportBackedPanel(panel, { selected: (event.target as HTMLSelectElement).value, data: null });
    this.fetchReportBackedOptimization(panel);
  }

  /** Reads one Microsoft/X panel's picked account, account-wide (#7076). Nothing to read without a picked account. */
  protected fetchReportBackedOptimization(panel: ReportBackedMonitorPlatform): void {
    const accountKey = this.reportBackedPanels()[panel].selected;
    if (!accountKey) return;
    this.reportBackedSubs[panel]?.unsubscribe();
    this.patchReportBackedPanel(panel, { loading: true, error: null });
    const read =
      panel === 'microsoft'
        ? this.campaignService.getMicrosoftMonitorData(this.activeFoundationSlug(), accountKey, this.selectedDays(), true)
        : this.campaignService.getTwitterMonitorData(this.activeFoundationSlug(), accountKey, this.selectedDays(), true);
    this.reportBackedSubs[panel] = read.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => this.patchReportBackedPanel(panel, { data, loading: false }),
      error: (err: unknown) => {
        // A shared-account refusal (X stays root-only) or metrics switched off upstream is not a failure to retry:
        // the panel is hidden, as Monitor shows a notice rather than an error for both.
        const body = (err as { error?: { code?: unknown; upstreamCode?: unknown } | null } | null)?.error;
        if (body?.code === MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE || body?.upstreamCode === ACCOUNT_MONITOR_METRICS_DISABLED_CODE) {
          this.patchReportBackedPanel(panel, { options: [], selected: '', data: null, loading: false, error: null });
          return;
        }
        this.patchReportBackedPanel(panel, {
          data: null,
          loading: false,
          error: extractErrorMessage(err, `Failed to load ${panel === 'microsoft' ? 'Microsoft Ads' : 'X Ads'} data`),
        });
      },
    });
  }

  protected setLinkedInAccount(key: string): void {
    this.selectedLinkedInAccountKey.set(key);
    this.fetchLinkedInOptimization();
  }

  protected onLinkedInAccountChange(event: Event): void {
    this.pickedByHand.add('linkedin');
    this.setLinkedInAccount((event.target as HTMLSelectElement).value);
  }

  protected fetchLinkedInOptimization(): void {
    const accountKey = this.selectedLinkedInAccountKey();
    if (!accountKey) return;
    this.linkedInSub?.unsubscribe();
    this.linkedInLoading.set(true);
    this.linkedInError.set(null);
    this.linkedInSub = this.campaignService
      .getLinkedInMonitorData(this.activeFoundationSlug(), accountKey, this.selectedDays(), null, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.linkedInData.set(data);
          this.linkedInLoading.set(false);
        },
        error: (err: unknown) => {
          const httpErr = err as { error?: { message?: string }; message?: string };
          this.linkedInError.set(extractErrorMessage(httpErr, 'Failed to load LinkedIn data'));
          this.linkedInLoading.set(false);
        },
      });
  }

  protected linkedInPriorityClass(p: LinkedInActionItem['priority']): string {
    if (p === 'HIGH') return 'bg-red-100 text-red-700';
    if (p === 'MED') return 'bg-amber-100 text-amber-700';
    return 'bg-blue-100 text-blue-700';
  }

  protected setRedditAccount(key: string): void {
    this.selectedRedditAccountKey.set(key);
    this.fetchRedditOptimization();
  }

  protected onRedditAccountChange(event: Event): void {
    this.pickedByHand.add('reddit');
    this.setRedditAccount((event.target as HTMLSelectElement).value);
  }

  protected fetchRedditOptimization(): void {
    const accountKey = this.selectedRedditAccountKey();
    if (!accountKey) return;
    this.redditSub?.unsubscribe();
    this.redditLoading.set(true);
    this.redditError.set(null);
    this.redditSub = this.campaignService
      .getRedditMonitorData(this.activeFoundationSlug(), accountKey, this.selectedDays(), null, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.redditData.set(data);
          this.redditLoading.set(false);
        },
        error: (err: unknown) => {
          const httpErr = err as { error?: { message?: string }; message?: string };
          this.redditError.set(extractErrorMessage(httpErr, 'Failed to load Reddit data'));
          this.redditLoading.set(false);
        },
      });
  }

  protected redditPriorityClass(p: RedditActionItem['priority']): string {
    if (p === 'HIGH') return 'bg-red-100 text-red-700';
    if (p === 'MED') return 'bg-amber-100 text-amber-700';
    return 'bg-blue-100 text-blue-700';
  }

  protected setMetaAccount(key: string): void {
    this.selectedMetaAccountKey.set(key);
    this.fetchMetaOptimization();
  }

  protected onMetaAccountChange(event: Event): void {
    this.pickedByHand.add('meta');
    this.setMetaAccount((event.target as HTMLSelectElement).value);
  }

  protected fetchMetaOptimization(): void {
    const accountKey = this.selectedMetaAccountKey();
    if (!accountKey) return;
    this.metaSub?.unsubscribe();
    this.metaLoading.set(true);
    this.metaError.set(null);
    this.metaSub = this.campaignService
      .getMetaMonitorData(this.activeFoundationSlug(), accountKey, this.selectedDays(), null, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.metaData.set(data);
          this.metaLoading.set(false);
        },
        error: (err: unknown) => {
          const httpErr = err as { error?: { message?: string }; message?: string };
          this.metaError.set(extractErrorMessage(httpErr, 'Failed to load Meta data'));
          this.metaLoading.set(false);
        },
      });
  }

  /**
   * Pause or remove one keyword. `platform` is sent only for Microsoft Advertising: a Google
   * request keeps the exact body it always had (the BFF defaults an absent platform to Google).
   * The action state is keyed by `keywordActionKey`, so a Microsoft id cannot collide with a Google one.
   */
  protected executeKeywordAction(
    kw: Pick<KeywordMetrics, 'campaignId' | 'adGroupId' | 'criterionId'>,
    action: KeywordActionType,
    platform: KeywordActionPlatform = 'google-ads'
  ): void {
    // An **Add keywords** to the same Google campaign is running (G28): one keyword write at a time.
    if (platform === 'google-ads' && this.googleKeywordAddPending()[kw.campaignId]) return;
    if (platform === 'google-ads') this.keywordTargetingService.holdGoogleKeywordAdd([kw.campaignId]);
    // The project this request is sent from: a removal is recorded only if the page is still there.
    const sentFrom = this.projectSlug();
    const key = keywordActionKey(platform, kw.adGroupId, kw.criterionId);
    this.actionInProgress.update((map) => ({ ...map, [key]: true }));
    const item = { campaignId: kw.campaignId, adGroupId: kw.adGroupId, criterionId: kw.criterionId, action };

    this.campaignService
      .executeKeywordActions(this.activeFoundationSlug(), {
        action,
        keywords: [platform === 'google-ads' ? item : { ...item, platform }],
      })
      // `take(1)`, NOT `takeUntilDestroyed` -- the same call the campaign toggle above makes, for
      // the same reason. This component lives inside `@case ('optimization')`, so switching tab
      // DESTROYS it and `takeUntilDestroyed` would abort the request mid-flight. A keyword REMOVE
      // is irreversible and may already have applied upstream, so aborting loses the outcome of a
      // mutation that happened. `take(1)` still bounds the subscription -- an HttpClient request
      // is finite and self-completing -- it just does not cancel it.
      //
      // The signal writes below become inert once this component is gone, which is harmless. The
      // toast is what carries the outcome across the tab switch, because MessageService is
      // provided at app root.
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.actionInProgress.update((map) => ({ ...map, [key]: false }));
          if (platform === 'google-ads') this.keywordTargetingService.releaseGoogleKeywordAdd([kw.campaignId]);
          const result = res.results[0];
          const outcome: KeywordActionOutcome = { ...this.positionalOutcome(result), action };
          this.actionResults.update((map) => ({
            ...map,
            [key]: outcome,
          }));
          // `removedKeywords` derives from the outcome's own `action`, the one source of truth for
          // what this response answered.
          if (outcome.action === 'remove' && outcome.state === 'done') {
            const identity = keywordIdentityKey(platform, kw.campaignId, kw.adGroupId, kw.criterionId);
            this.removedKeywordsService.markRemoved(sentFrom, identity);
          }
          this.announceKeywordOutcome(action, 1, outcome.state, outcome.message);
        },
        error: (err) => {
          this.actionInProgress.update((map) => ({ ...map, [key]: false }));
          if (platform === 'google-ads') this.keywordTargetingService.releaseGoogleKeywordAdd([kw.campaignId]);
          const outcome: KeywordActionOutcome = { ...this.toTransportOutcome(err), action };
          this.actionResults.update((map) => ({
            ...map,
            [key]: outcome,
          }));
          this.announceKeywordOutcome(action, 1, outcome.state, outcome.message);
        },
      });
  }

  protected bulkKeywordAction(keywords: KeywordMetrics[], action: KeywordActionType): void {
    // A campaign in the selection has an **Add keywords** running (G28): nothing is sent, and the button says why.
    if (keywords.length === 0 || keywords.some((kw) => !!this.googleKeywordAddPending()[kw.campaignId])) return;
    const campaignIds = keywords.map((kw) => kw.campaignId);
    this.keywordTargetingService.holdGoogleKeywordAdd(campaignIds);
    const items = keywords.map((kw) => ({ campaignId: kw.campaignId, adGroupId: kw.adGroupId, criterionId: kw.criterionId, action }));
    const keys = keywords.map((kw) => `${kw.adGroupId}-${kw.criterionId}`);

    this.actionInProgress.update((map) => {
      const updated = { ...map };
      for (const key of keys) updated[key] = true;
      return updated;
    });

    this.campaignService
      .executeKeywordActions(this.activeFoundationSlug(), { action, keywords: items })
      // `take(1)` for the same reason as the single-keyword path: a tab switch destroys this
      // component, and aborting a BULK remove mid-flight is worse -- the fan-out is sequential
      // upstream, so a cancelled request can leave part of the selection already mutated with no
      // outcome shown anywhere.
      .pipe(take(1))
      .subscribe({
        next: (res) => {
          this.actionInProgress.update((map) => {
            const updated = { ...map };
            for (const key of keys) updated[key] = false;
            return updated;
          });
          this.keywordTargetingService.releaseGoogleKeywordAdd(campaignIds);
          this.actionResults.update((map) => {
            const updated = { ...map };
            for (let i = 0; i < keys.length; i++) {
              // `?? false` here marked every unmatched key "Failed" -- across the WHOLE
              // selection when the array came back short. Positional absence is unconfirmed.
              updated[keys[i]] = this.positionalOutcome(res.results[i]);
            }
            return updated;
          });
          // Summarised for the toast: the per-row detail lives in the table, which an operator
          // who switched tabs cannot see. Reports the worst state in the batch, because a
          // partially-unconfirmed bulk REMOVE is the case that needs acting on.
          const outcomes = keys.map((_, i) => this.positionalOutcome(res.results[i]).state);
          // UNCONFIRMED OUTRANKS FAILED, which is the opposite of the intuitive ordering and is
          // the same rule the error arm states twenty lines below: a definite failure did NOT
          // apply, so retrying it is safe; an unconfirmed row MAY have applied, so retrying can
          // duplicate an irreversible REMOVE. A batch carrying both was summarised as "Remove
          // failed", which invites exactly that retry (Copilot).
          const worst = (['unconfirmed', 'failed', 'done'] as const).find((state) => outcomes.includes(state)) ?? 'done';
          // The COUNT must describe the state it is paired with. `keys.length` is the whole
          // selection, so one unconfirmed row in a batch of ten announced "10 unconfirmed" --
          // overstating an irreversible-REMOVE hazard by the size of the selection, and telling
          // the operator to check nine rows that are fine (dealako, #1923 round 7).
          const worstCount = outcomes.filter((state) => state === worst).length;
          this.announceKeywordOutcome(
            action,
            worstCount,
            worst,
            worst === 'done'
              ? 'All rows in the selection completed.'
              : 'Some rows did not complete. Open the Optimize tab to see which, and check the platform before retrying.'
          );
        },
        error: (err) => {
          this.actionInProgress.update((map) => {
            const updated = { ...map };
            for (const key of keys) updated[key] = false;
            return updated;
          });
          this.keywordTargetingService.releaseGoogleKeywordAdd(campaignIds);
          // Classified the same way as the single-keyword path. A dropped, timed-out or 5xx bulk
          // response says NOTHING about whether the mutations applied -- and it covers every
          // keyword in the selection, so rendering "Failed" here invites an operator to re-run a
          // bulk REMOVE that may already have gone through. `toActionOutcome(false, msg)` reads
          // the MESSAGE for an unconfirmed marker, which a transport failure never carries: the
          // request died before campaign-service could describe its own outcome.
          const outcome = this.toTransportOutcome(err);
          this.actionResults.update((map) => {
            const updated = { ...map };
            for (const key of keys) updated[key] = outcome;
            return updated;
          });
          this.announceKeywordOutcome(action, keys.length, outcome.state, outcome.message);
        },
      });
  }

  /**
   * Whether a failed action's outcome is UNKNOWN rather than known-failed.
   *
   * The BFF deliberately surfaces campaign-service's unconfirmed message instead of flattening it,
   * because that is the one distinction a caller must act on — and rendering every non-success as
   * "Failed" threw it away right at the end. A retried REMOVE is irreversible, so an operator told
   * "Failed" about a change that may already have applied is being invited to run it twice.
   *
   * Matched on the message because that is what the wire carries; `success` alone cannot express
   * three states.
   *
   * TWO producers reach here, and an earlier version recognised only one. The BFF writes its own
   * text when the returned outcomes do not match what was asked ("confirmation did not match"),
   * while campaign-service reports its own ambiguity in its own words — "UNCONFIRMED (... the
   * changes may have been applied ...)" from the Google Ads client, or "is unconfirmed" from the
   * service layer — and that message passes through the BFF verbatim. Missing the second meant
   * a genuine upstream ambiguity still rendered as "Failed", which is the exact retry-an-
   * irreversible-REMOVE hazard this exists to prevent.
   *
   * Matched case-insensitively on the WORD, not a full sentence, so a wording tweak upstream
   * cannot silently re-collapse the states.
   */

  /** Whether any write on the row is in flight: one write per row at a time, so each sends the freshest validator. */
  private rowWriteInFlight(id: string): boolean {
    return !!(
      this.togglePending()[id] ||
      this.budgetPending()[id] ||
      this.bidPending()[id] ||
      this.adSetPending()[id] ||
      this.linkedInTargetingPending()[id] ||
      this.redditTargetingPending()[id] ||
      this.schedulePending()[id] ||
      this.redditEntityPending()[id]
    );
  }

  /**
   * Build the stored outcome, classifying it ONCE at the point of storage.
   *
   * The template must not call this: the repo's frontend checklist allows only signal reads,
   * computeds and pipes there, precisely so logic does not re-run per row per change detection.
   * Deriving here also means every write site gets the same classification for free, rather than
   * each one remembering to.
   */

  /**
   * Classify a browser-to-BFF failure, which carries no structured result to read.
   *
   * The BFF may already have dispatched the mutation when the connection dropped, timed out, or
   * returned a 5xx — so the outcome is UNKNOWN, not failed. Reporting `failed` for a
   * spend-affecting pause/remove tells the operator nothing happened and invites a retry of a
   * change that may have applied; on a REMOVE that is irreversible.
   *
   * Only a 4xx the BFF produced BEFORE dispatching is a definite failure: those are validation
   * refusals (a bad payload, too many rows), and a request refused at the boundary never
   * reached the platform. 0 (network), 408 (timeout) and 5xx are all unconfirmed.
   */
  private toTransportOutcome(err: unknown): KeywordActionOutcome {
    const e = err as { status?: number; error?: { error?: string; message?: string } | string; message?: string };
    const status = typeof e?.status === 'number' ? e.status : 0;
    // `error.error` FIRST: BaseApiError.toResponse serialises the operator-facing text as
    // `{ error: string }`, not `{ message: string }` (`BaseApiError.toResponse`). Reading only `.message`
    // dropped every actionable 4xx -- "adGroupId must be numeric", a permission refusal -- and
    // rendered Angular's generic "Http failure response for <url>" in the row instead, which
    // tells the operator nothing they can act on. `.message` and a plain-string body are kept as
    // fallbacks so a non-BaseApiError shape still surfaces something.
    const body = e?.error;
    const message = (typeof body === 'string' ? body : body?.error || body?.message) || e?.message || 'Action failed';
    const definitelyRefused = status >= 400 && status < 500 && status !== 408;
    if (definitelyRefused) {
      return { success: false, message, state: 'failed' };
    }
    return {
      success: false,
      message: `${message} — this may or may not have been applied; check the platform before retrying.`,
      state: 'unconfirmed',
    };
  }

  /**
   * The outcome for ONE positional entry of a keyword-action response.
   *
   * A MISSING entry is unconfirmed, never failed. The response is positional -- the client zips
   * `results[i]` onto the list it sent -- so a 2xx whose array is short says nothing about
   * whether that mutation applied. Rendering "Failed" there invites a retry of a REMOVE that may
   * already have run, and Google cannot re-enable a removed criterion.
   *
   * Shared by the single and bulk paths deliberately: both read positionally, and the bulk one is
   * the more dangerous of the two because one short array covers an entire selection.
   */
  private positionalOutcome(result: { success: boolean; message: string } | undefined): KeywordActionOutcome {
    if (!result) {
      return {
        success: false,
        message: 'The change was sent but no outcome came back for it. Check the keyword in the platform before retrying.',
        state: 'unconfirmed',
      };
    }
    return this.toActionOutcome(result.success, result.message);
  }

  private toActionOutcome(success: boolean, message: string): KeywordActionOutcome {
    if (success) {
      return { success, message, state: 'done' };
    }
    return { success, message, state: this.isUnconfirmed({ success, message }) ? 'unconfirmed' : 'failed' };
  }

  private isUnconfirmed(result: { success: boolean; message: string }): boolean {
    if (result.success) {
      return false;
    }
    const message = result.message.toLowerCase();
    // "could not be confirmed" is the Microsoft wording (`MICROSOFT_KEYWORD_ACTION_OUTCOME_UNCONFIRMED`).
    return message.includes('unconfirmed') || message.includes('confirmation did not match') || message.includes('could not be confirmed');
  }

  private loadForActiveFoundation(): void {
    // Stale account selections belong to the previous foundation — drop them so the
    // "pick first account" logic below re-runs for the new foundation's accounts.
    this.selectedLinkedInAccountKey.set('');
    this.selectedRedditAccountKey.set('');
    this.selectedMetaAccountKey.set('');
    // Also drop the previous foundation's account CATALOGS, not just the selection — otherwise the
    // dropdowns keep offering the old foundation's accounts for the whole in-flight window (or
    // forever, if the refetch below fails), and a pick there pairs the NEW foundation's project
    // with an account from ANOTHER foundation. Mirrors `implementation-tab.component.ts`'s
    // `loadLinkedInAccounts`, which clears its own catalog at the start of its reload for the same
    // reason.
    this.linkedInAccountOptions.set([]);
    this.redditAccountOptions.set([]);
    this.metaAccountOptions.set([]);
    // Clear the previous foundation's optimization data too — otherwise it stays on screen,
    // attributed to the new foundation, until the new fetch resolves (mirrors
    // `monitoring-tab.component.ts`'s `loadForActiveFoundation`).
    //
    // Also cancel any in-flight per-platform monitor fetch for the OLD foundation — clearing the
    // signal above isn't enough on its own. If the new foundation has no accounts for a platform,
    // `fetchLinkedInOptimization`/etc never runs again to replace the subscription, so a late
    // response from the old foundation's request would otherwise land after the clear and put
    // that foundation's data back on screen under the new one.
    //
    // The unsubscribe cancels the fetch but also prevents its `next`/`error` handler from ever
    // firing — those handlers are the only place the loading flag gets cleared. Clear it
    // explicitly here too, or a foundation with zero accounts for a platform leaves that panel
    // spinning forever.
    this.linkedInSub?.unsubscribe();
    this.redditSub?.unsubscribe();
    this.metaSub?.unsubscribe();
    this.linkedInLoading.set(false);
    this.redditLoading.set(false);
    this.metaLoading.set(false);
    this.linkedInData.set(null);
    this.redditData.set(null);
    this.metaData.set(null);

    // The template gates its loading placeholder on `!monitorData()`, so the aggregate signal
    // needs clearing too — otherwise action items/campaigns from the OLD foundation render under
    // the new one until the new fetch resolves (or indefinitely if it fails).
    this.monitorData.set(null);
    this.googleRestricted.set(false);
    // The previous foundation's Google pick must not reach the new foundation's read below.
    this.selectedGoogleAccountKey.set('');

    this.fetchData();

    this.loadAccountPickers();
  }

  /**
   * Reads what the ad-account pickers offer (#7076): the LinkedIn, Reddit and Meta accounts this app lists, the
   * project's own connections (their account first in each picker, and the Microsoft/X panels' only source), Google's
   * account discovery, and X's. Each answers on its own; a picker selects its first entry, and reads it, once it has one.
   *
   * Each request is stamped with the slug it was made for: a foundation switch fires new requests before the previous
   * ones resolve, and `takeUntilDestroyed` alone does not cancel them (the component survives the switch), so a slower
   * answer for the OLD foundation must not overwrite the new one's.
   */
  private loadAccountPickers(): void {
    for (const sub of this.pickerSubs) {
      sub.unsubscribe();
    }
    this.pickerSubs = [];
    this.pickedByHand.clear();
    this.connectionsSettled = false;
    // Re-chosen once the reads answer, and read again then, even when the same account comes back first.
    this.selectedLinkedInAccountKey.set('');
    this.selectedRedditAccountKey.set('');
    this.selectedMetaAccountKey.set('');
    this.ownConnections.set(null);
    this.listedAccounts.set({ linkedin: null, reddit: null, meta: null });
    this.googleAccountOptions.set([]);
    this.selectedGoogleAccountKey.set('');
    for (const panel of ['microsoft', 'twitter'] as const) {
      this.reportBackedSubs[panel]?.unsubscribe();
      this.patchReportBackedPanel(panel, { options: [], selected: '', loading: false, data: null, error: null });
    }
    const slug = this.activeFoundationSlug();
    const current = (): boolean => slug === this.activeFoundationSlug();
    const listError = (platform: 'linkedin' | 'reddit' | 'meta', err: unknown): void => {
      if (!current()) return;
      const httpErr = err as { error?: { message?: string }; message?: string };
      const label = { linkedin: 'LinkedIn', reddit: 'Reddit', meta: 'Meta' }[platform];
      const target = { linkedin: this.linkedInError, reddit: this.redditError, meta: this.metaError }[platform];
      const selected = { linkedin: this.selectedLinkedInAccountKey, reddit: this.selectedRedditAccountKey, meta: this.selectedMetaAccountKey }[platform];
      // The connection's account may already be selected and read: a failed list then only means fewer entries.
      if (selected()) {
        console.warn(`Optimize: the ${label} account list failed; the picker keeps the connection account`, err);
        return;
      }
      target.set(extractErrorMessage(httpErr, `Failed to load ${label} accounts`));
    };
    this.pickerSubs.push(
      this.campaignService
        .getLinkedInAccounts(slug)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (accounts) => {
            if (current())
              this.setListedAccounts(
                'linkedin',
                accounts.map((a) => ({ key: a.accountId, label: a.label }))
              );
          },
          error: (err: unknown) => listError('linkedin', err),
        }),
      this.campaignService
        .getRedditAccounts(slug)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (accounts) => {
            if (current()) this.setListedAccounts('reddit', accounts);
          },
          error: (err: unknown) => listError('reddit', err),
        }),
      this.campaignService
        .getMetaAccounts(slug)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (accounts) => {
            if (current()) this.setListedAccounts('meta', accounts);
          },
          error: (err: unknown) => listError('meta', err),
        }),
      // Cutover off, or a read that fails: no connection accounts, and the pickers keep their listed ones.
      this.campaignService
        .getMonitorConnections(slug)
        .pipe(
          catchError((err: unknown) => {
            console.warn('Optimize: monitor connections unavailable; the pickers keep their listed accounts', err);
            return of(null);
          }),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((result) => {
          if (!current()) return;
          this.connectionsSettled = true;
          if (result?.viaCampaignService !== true) {
            this.refreshListedPickers();
            return;
          }
          this.ownConnections.set(result.platforms ?? {});
          this.refreshListedPickers();
          this.setReportBackedPicker('microsoft', null);
          this.setReportBackedPicker('twitter', null);
          // X's discovery, only once the cutover is known on: a 404 while X creation is off, or a refusal, adds nothing.
          this.pickerSubs.push(
            this.campaignService
              .getTwitterAdsAccounts(slug)
              .pipe(
                catchError((err: unknown) => {
                  console.warn('Optimize: X account list unavailable; the X picker offers the connection account only', err);
                  return of(null);
                }),
                takeUntilDestroyed(this.destroyRef)
              )
              .subscribe((accounts) => {
                if (current() && accounts) this.setReportBackedPicker('twitter', accounts.accounts);
              })
          );
        }),
      // 404 while the cutover is off and 403 for a caller it refuses: no Google picker, and the server keeps choosing.
      this.campaignService
        .getGoogleAdsAccounts(slug)
        .pipe(
          catchError((err: unknown) => {
            console.warn('Optimize: Google Ads account list unavailable; no Google picker', err);
            return of(null);
          }),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((accounts) => {
          if (current() && accounts && accounts.length > 0) this.googleAccountOptions.set(monitorAccountPickerOptions(null, accounts, true));
        })
    );
  }

  private setListedAccounts(platform: 'linkedin' | 'reddit' | 'meta', accounts: MonitorAccountPickerOption[]): void {
    this.listedAccounts.update((all) => ({ ...all, [platform]: accounts }));
    this.refreshListedPickers();
  }

  /**
   * The LinkedIn, Reddit and Meta pickers from what has answered so far: the connection's account, then the listed ones
   * (`monitorAccountPickerOptions`). A picker the operator has not changed follows its first entry, the connection's
   * account once known; a hand-picked one is kept while still offered. A new selection is read.
   */
  private refreshListedPickers(): void {
    if (!this.connectionsSettled) return;
    const connections = this.ownConnections();
    const listed = this.listedAccounts();
    const own = (platform: 'linkedin' | 'reddit' | 'meta'): MonitorAccountPickerOption | null => {
      const connection = connections?.[platform];
      return connection?.state === 'connected' && connection.accountId ? { key: connection.accountId, label: connection.label || connection.accountId } : null;
    };
    const pick = (
      platform: 'linkedin' | 'reddit' | 'meta',
      selected: WritableSignal<string>,
      setOptions: (options: MonitorAccountPickerOption[]) => void,
      fetch: () => void
    ): void => {
      if (listed[platform] === null && own(platform) === null) return;
      const options = monitorAccountPickerOptions(own(platform), listed[platform]);
      setOptions(options);
      const previous = selected();
      const next = this.pickedByHand.has(platform) ? monitorAccountPickerSelection(options, previous) : (options[0]?.key ?? '');
      selected.set(next);
      if (next && next !== previous) fetch();
    };
    pick(
      'linkedin',
      this.selectedLinkedInAccountKey,
      (options) => this.linkedInAccountOptions.set(options.map((o) => ({ accountId: o.key, label: o.label }))),
      () => this.fetchLinkedInOptimization()
    );
    pick(
      'reddit',
      this.selectedRedditAccountKey,
      (options) => this.redditAccountOptions.set(options),
      () => this.fetchRedditOptimization()
    );
    pick(
      'meta',
      this.selectedMetaAccountKey,
      (options) => this.metaAccountOptions.set(options),
      () => this.fetchMetaOptimization()
    );
  }

  /** One Microsoft/X picker (#7076): only a connected panel offers accounts, its own first; it reads its first entry once it has one. */
  private setReportBackedPicker(panel: ReportBackedMonitorPlatform, listed: readonly MonitorAccountPickerOption[] | null): void {
    const connection = this.ownConnections()?.[panel];
    if (connection?.state !== 'connected' || !connection.accountId) return;
    const options = monitorAccountPickerOptions({ key: connection.accountId, label: connection.label || connection.accountId }, listed);
    const previous = this.reportBackedPanels()[panel].selected;
    const selected = monitorAccountPickerSelection(options, previous);
    this.patchReportBackedPanel(panel, { options, selected });
    if (selected && selected !== previous) this.fetchReportBackedOptimization(panel);
  }

  private patchReportBackedPanel(panel: ReportBackedMonitorPlatform, patch: Partial<OptimizeReportBackedPanelState>): void {
    this.reportBackedPanels.update((all) => ({ ...all, [panel]: { ...all[panel], ...patch } }));
  }

  /** A monitor read's action items, each with the project another project manages its campaign under, if any (#7076). */
  private withManagedUnder<T extends { campaignName: string }>(
    data: { actionItems: T[]; campaigns: { campaignName: string; recordedProjectId?: string | null }[] } | null
  ): OptimizeActionItemView<T>[] {
    if (!data) return [];
    const rows = data.campaigns.map((c) => ({ name: c.campaignName, recordedProjectId: c.recordedProjectId }));
    return data.actionItems.map((item) => ({
      ...item,
      managedUnder: campaignMonitorActionItemManagedElsewhere([item.campaignName], rows, this.activeFoundationSlug()),
    }));
  }

  private initBriefMetricsRowsById(): Signal<Partial<Record<string, BriefMetricsRow>>> {
    return computed(() => {
      const byId: Partial<Record<string, BriefMetricsRow>> = {};
      for (const row of this.briefMetrics()?.rows ?? []) {
        byId[row.campaign_id] = row;
      }
      return byId;
    });
  }

  /**
   * Reads the brief's metrics for its action items, once per (project, brief) and on Refresh.
   *
   * `switchMap`, so a read for an abandoned brief is cancelled rather than landing over the new
   * one. Errors are caught INSIDE the switch so one failed read does not end the stream and leave
   * every later context unread.
   */
  private initBriefMetricsLoad(): void {
    toObservable(computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), reload: this.briefMetricsReload() })))
      .pipe(
        switchMap(({ projectSlug, briefId }) => {
          this.briefMetrics.set(null);
          // Both are preconditions of the route; the BFF refuses either empty with a 400.
          if (projectSlug === '' || briefId === '') {
            this.briefMetricsState.set('idle');
            return EMPTY;
          }
          this.briefMetricsState.set('loading');
          return this.campaignService.getBriefMetrics(projectSlug, briefId).pipe(
            map((metrics): BriefMetrics | null => metrics),
            catchError((error: unknown) => {
              console.error('Failed to load brief metrics for the Optimize tab findings:', error);
              return of(null);
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((metrics) => {
        this.briefMetrics.set(metrics);
        this.briefMetricsState.set(metrics === null ? 'error' : 'loaded');
      });
  }

  /**
   * Per campaign id of THIS (project, brief), whether its negative-keyword request matches `test`.
   * The root service holds every scope's requests; only this tab's are read back.
   */
  private initNegativesFlag(test: (request: CampaignNegativeKeywordsRequestState) => boolean): Signal<Record<string, boolean>> {
    return computed(() => {
      const prefix = campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), '');
      const flags: Record<string, boolean> = {};
      for (const [key, request] of Object.entries(this.negativeKeywordsService.requests())) {
        if (key.startsWith(prefix) && test(request)) {
          flags[key.slice(prefix.length)] = true;
        }
      }
      return flags;
    });
  }

  /** Per campaign id of THIS (project, brief), whether its keyword-targeting removal is in flight. */
  private initTargetingPending(): Signal<Record<string, boolean>> {
    return computed(() => {
      const prefix = campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), '');
      const flags: Record<string, boolean> = {};
      for (const [key, removal] of Object.entries(this.keywordTargetingService.removals())) {
        if (key.startsWith(prefix) && removal.pending) {
          flags[key.slice(prefix.length)] = true;
        }
      }
      return flags;
    });
  }

  private initRedditCampaignNames(): Signal<Record<string, string>> {
    return computed(() => {
      const names: Record<string, string> = {};
      for (const campaign of this.briefCampaigns() ?? []) {
        if (campaign.platform === 'reddit-ads' && typeof campaign.platform_campaign_id === 'string' && campaign.platform_campaign_id !== '') {
          names[campaign.platform_campaign_id] = campaign.campaign_name;
        }
      }
      return names;
    });
  }

  private initRedditNegativeTargets(): Signal<Record<string, RedditKeywordNegativeTarget> | null> {
    return computed(() => {
      // `null` while the campaign list is (re)loading: unknown, not empty. The keyword table waits it out
      // rather than reading an in-flight reload as every campaign leaving the negative-keyword lever.
      // A FAILED read is not loading, and nothing will end the wait, so it offers no campaign: a waiting
      // add then says "Not sent" and releases its campaign instead of holding it until a retry.
      const rows = this.campaignRows();
      if (rows === null) {
        return this.campaignsUnavailable() ? {} : null;
      }
      const targets: Record<string, RedditKeywordNegativeTarget> = {};
      const ambiguous = new Set<string>();
      for (const row of rows) {
        const redditId = row.campaign.platform_campaign_id;
        if (row.negativeKeywordsPlatform !== 'reddit-ads' || !row.negativeKeywordsAvailable || typeof redditId !== 'string' || redditId === '') {
          continue;
        }
        if (Object.hasOwn(targets, redditId) || ambiguous.has(redditId)) {
          ambiguous.add(redditId);
          delete targets[redditId];
          continue;
        }
        targets[redditId] = { campaignId: row.campaign.id, campaignName: row.campaign.campaign_name };
      }
      return targets;
    });
  }

  private initFindings(): Signal<CampaignOptimizeFinding[]> {
    return computed(() => {
      const items = this.briefMetrics()?.action_items ?? [];
      const rowsById = new Map((this.campaignRows() ?? []).map((row) => [row.campaign.id, row]));
      const budgetPending = this.budgetPending();
      return items.map((item) => {
        const row = rowsById.get(item.campaign_id) ?? null;
        // The row's platform when the row is known: it is what the control itself is gated on.
        const lever: CampaignOptimizeLever = row === null ? 'none' : campaignActionItemLever(item.rule, row.campaign.platform);
        const campaignName = row?.campaign.campaign_name ?? 'A campaign not in the list below';
        let leverLabel = '';
        let leverBlockedReason = '';
        if (row !== null && lever === 'budget') {
          leverLabel = CAMPAIGN_OPTIMIZE_LEVER_LABELS.budget;
          leverBlockedReason = row.budgetAvailable ? '' : row.budgetUnavailableReason;
          if (leverBlockedReason === '' && budgetPending[row.campaign.id]) {
            leverBlockedReason = 'A budget change for this campaign is in progress.';
          }
        } else if (row !== null && lever === 'pause_resume' && row.action === 'resume') {
          // A `zero_delivery` finding only ever offers PAUSE. Offering the row's current toggle
          // label meant that once the finding had paused the campaign it offered "Resume", and one
          // more click restarted spend on a campaign flagged for delivering nothing. The lever
          // stays `pause_resume` (NOT `none`, which renders "No control for this in LFX One" over a
          // row that has one): still labelled Pause, disabled with the already-paused reason, and
          // `resolveFinding` refuses a blocked finding and only ever toggles a row offering Pause.
          leverLabel = CAMPAIGN_TOGGLE_LABELS.pause;
          leverBlockedReason = CAMPAIGN_FINDING_ALREADY_PAUSED_REASON;
        } else if (row !== null && lever === 'pause_resume') {
          // `pause`, or `unavailable` (shown disabled with the row's reason): the label is always
          // Pause, never the row's toggle word.
          leverLabel = CAMPAIGN_TOGGLE_LABELS.pause;
          // Any write on the row blocks Pause, the same one-write-at-a-time rule `resolveFinding` enforces.
          leverBlockedReason = this.toggleBlockedReasonFor(row, this.rowWriteInFlight(row.campaign.id));
        } else if (lever === 'keywords') {
          leverLabel = CAMPAIGN_OPTIMIZE_LEVER_LABELS.keywords;
        }
        return {
          key: `${item.campaign_id}-${item.rule}`,
          item,
          row,
          campaignName,
          platformLabel: this.platformLabels[item.platform] ?? item.platform,
          lever,
          leverLabel,
          leverAriaLabel: leverLabel === '' ? '' : `${leverLabel} ${campaignName}`,
          leverBlockedReason,
        };
      });
    });
  }

  private initFindingsEmptyMessage(): Signal<string> {
    return computed(() => {
      const metrics = this.briefMetrics();
      if (metrics === null) {
        return '';
      }
      const total = metrics.rows.length;
      // Unreadable rows raise no items, so an empty list only covers the rows that were measured.
      if (metrics.ok_count < total) {
        return `Monitor flagged nothing on the ${metrics.ok_count} of ${total} campaigns it could measure. The others raise no findings until they can be read.`;
      }
      return "Monitor flagged nothing on this brief's campaigns.";
    });
  }

  /**
   * Called wherever a write on a row settles (campaign toggle, budget, bid, end date, LinkedIn targeting, Meta ad set,
   * Reddit ad group or ad), in the same synchronous step that clears its pending state. Bumps the row's Reddit panel
   * reload token, so an open panel reads its list again and drops an open confirmation: one built on the old list could
   * otherwise send a stale change (a Clear LFX pause that would now resume a paused entity). Bumped whether or not THIS
   * tab has the panel open: the write may settle after a tab switch destroyed the tab that sent it, and the token is
   * shared (`OptimizationWriteStateService`), so a panel the rebuilt tab opened meanwhile re-reads too (#7533). A
   * closed panel does not read, so the bump costs nothing there.
   */
  private afterRowWriteSettled(campaignId: string): void {
    this.redditEntitiesReload.update((tokens) => ({ ...tokens, [campaignId]: (tokens[campaignId] ?? 0) + 1 }));
  }

  /**
   * Clears conflict state for the rows a re-read proves have moved on.
   *
   * Without this the 412 recovery path does not recover. `campaignsConflicted` latched `true` on
   * the error arm of `toggleCampaign` and nothing ever set it back, so the banner telling the
   * operator to refresh survived the refresh it asked for. The component is not destroyed by that
   * refresh either — it lives under the parent's `@case ('optimization')`, and
   * `retryCampaigns` → `retryBriefCampaigns()` → `loadBriefCampaigns()` stays on the Optimize tab
   * and only re-pushes the `briefCampaigns` input.
   *
   * A `toObservable` bridge rather than an `effect`, per frontend-checklist §5 ("No effect() — use
   * `toObservable()` with RxJS pipes instead"). Not a style preference here: the knowledge-base
   * pattern `frontend-state-and-timing/effect-resets-on-identity-equal-input` describes this exact
   * hazard — an effect re-running on an input that is identity-different but semantically equal,
   * and resetting state that was still valid. That is precisely what an eventually-consistent
   * re-read hands this component, so the shape the rule prescribes is also the correct one.
   *
   * Keyed on the ETAG CHANGING, not on a new array arriving, and that is the whole correctness
   * argument. `listBriefCampaigns` reads the QUERY SERVICE index (`/query/resources`, type
   * `campaign`) and derives each etag from the indexed `version`, while a toggle writes through
   * campaign-service, which bumps that version immediately. Indexing is asynchronous — the server
   * file says so where it sets `possiblyStale` — so the two are skewed by design. A re-read
   * moments after a 412 can therefore hand back a NEW ARRAY carrying the SAME version that was
   * just rejected. Treating delivery as proof of freshness would clear the warning and the cached
   * validator on that array, and the next click would replay the same dead etag: the original
   * defect wearing a different hat.
   *
   * So each row is judged on its own evidence. A row whose delivered etag differs from the one it
   * was last delivered with has demonstrably advanced in the index, and the session state held
   * against it is obsolete. A row whose etag is unchanged has proved nothing, and its state — the
   * cached validator included — is left exactly as it was.
   *
   * `null` is skipped rather than treated as a clear: it is the parent's in-flight/failed state,
   * not delivered data. On a re-read that FAILS the parent stays at `null` with
   * `campaignsUnavailable`, and clearing there would drop the warning while the condition it
   * describes still holds.
   */
  private initConflictClearOnRefresh(): void {
    // A context change abandons the conflict, rather than carrying it into a list it was never
    // about. `campaignsConflicted` is evidence that THIS brief's rows were read before a write
    // this view did not see; switching foundation or brief makes it evidence about a context no
    // longer on screen. The delivery-based clear below cannot reach that case: the parent's
    // foundation-switch path sets `briefCampaigns` to `null` and, when the new foundation has no
    // brief, `loadBriefCampaigns` early-returns without ever dispatching a read — so no list is
    // ever delivered, and the component stays mounted under `@case ('optimization')` showing the
    // previous foundation's banner over a context that was never conflicted.
    //
    // Keyed on (project, brief) because either alone is insufficient: a foundation switch changes
    // the project while the brief id may be blank on both sides, and a restore can change the
    // brief within one project. The etag bookkeeping is reset with it — those validators and the
    // baseline they are compared against belong to the abandoned list, and judging the next
    // context's first delivery against them would compare ids across two different briefs.
    toObservable(computed(() => `${this.projectSlug()}\u0000${this.briefId()}`))
      .pipe(takeUntilDestroyed())
      .subscribe((context) => {
        // The write state outlives this tab (#7533), so the context is remembered with it rather than skipped once: the
        // first (project, brief) and a tab rebuilt for the same one keep it; only leaving it resets.
        if (!this.writeState.enterContext(context)) {
          return;
        }
        // Anything still in flight belongs to the context being abandoned.
        this.writeState.contextGeneration++;
        // Cleared HERE rather than left to the late response arms, which now return early: a row
        // stranded at `pending` renders "Working" on a disabled button forever, because the
        // response that would have cleared it belongs to a context that no longer exists.
        this.togglePending.set({});
        this.conflictedCampaignIds.set(new Set<string>());
        this.toggleError.set({});
        this.toggledEtag.set({});
        // `toggledStatus` goes too, unlike on a refresh. There it is what the service CONFIRMED
        // for rows still on screen; here those rows are gone, and keeping it would overlay one
        // brief's confirmed statuses onto another brief's ids if they ever collide.
        this.toggledStatus.set({});
        // The budget state belongs to the abandoned rows for the same reasons.
        this.budgetEditorOpen.set({});
        this.budgetPending.set({});
        this.budgetOutcome.set({});
        this.confirmedBudget.set({});
        this.budgetPacing.set({});
        this.bidEditorOpen.set({});
        this.bidPending.set({});
        this.bidOutcome.set({});
        this.confirmedBid.set({});
        this.linkedInTargetingEditorOpen.set({});
        this.scheduleEditorOpen.set({});
        this.schedulePending.set({});
        this.scheduleOutcome.set({});
        this.scheduleRetryDate.set({});
        this.scheduleRetryStartDate.set({});
        this.linkedInTargetingPending.set({});
        this.linkedInTargetingOutcome.set({});
        this.redditTargetingEditorOpen.set({});
        this.redditTargetingPending.set({});
        this.redditTargetingOutcome.set({});
        this.redditTargetingSaves.set({});
        // Negative-keyword requests are keyed by (project, brief, campaign) in the root service, and
        // the campaigns page (which stays mounted across tabs) scopes them; see `setScope`.
        this.negativesEditorOpen.set({});
        this.adSetsPanelOpen.set({});
        this.adSetPending.set({});
        this.redditEntitiesPanelOpen.set({});
        this.redditEntityPending.set({});
        this.redditEntityOutcome.set({});
        this.redditEntitiesReload.set({});
        this.adSetOutcome.set({});
        this.refusedMetaAd.set({});
        this.adSetsReload.set({});
        this.validatorHolds.clear();
        this.targetingPanelOpen.set({});
        this.googleKeywordAddOpen.set({});
        this.googleBidStrategyOpen.set({});
        this.writeState.googleBidStrategyPending.set({});
        this.writeState.googleBidStrategyOutcome.set({});
        this.googleNegativesOpen.set({});
        this.writeState.lastDeliveredEtags = {};
        this.writeState.hasDeliveredList = false;
        this.writeState.etagsWrittenDuringRead.clear();
        this.writeState.listReadInFlight = false;
      });

    toObservable(this.briefCampaigns)
      .pipe(takeUntilDestroyed())
      .subscribe((rows) => {
        if (rows === null) {
          // The parent has begun a read. Everything written from here until rows land is
          // concurrent with it.
          this.writeState.listReadInFlight = true;
          // A read that begins after a hold may answer it (if its etag moved), and a Refresh is also
          // the operator's cue to ask campaign-service again for the authoritative row.
          for (const [id, hold] of this.validatorHolds) {
            hold.readStarted = true;
            this.confirmValidator(id);
          }
          return;
        }
        const readWasInFlight = this.writeState.listReadInFlight;
        this.writeState.listReadInFlight = false;
        // The index releases a hold only when its etag is PAST the one the write was sent with, on a
        // read that began after THIS hold was created (`readStarted` is per hold, so a read begun for
        // an earlier, released hold never answers a newer one). An unchanged — or older — etag may be
        // the index lagging the write.
        for (const row of rows) {
          const hold = this.validatorHolds.get(row.id);
          if (hold?.readStarted && this.indexedEtagIsPast(row.etag, hold.preWriteEtag)) {
            this.releaseValidatorHold(row.id, hold.id, null);
          }
        }

        const delivered: Record<string, string | undefined> = {};
        for (const row of rows) {
          delivered[row.id] = row.etag;
        }

        // The first list is a baseline: there is no prior delivery to compare against, and no
        // stale state behind it to clear.
        if (!this.writeState.hasDeliveredList) {
          this.writeState.hasDeliveredList = true;
          this.writeState.lastDeliveredEtags = delivered;
          this.writeState.etagsWrittenDuringRead.clear();
          return;
        }

        // Only rows whose indexed etag actually changed. An unchanged etag means the index has not
        // caught up with the write that caused the 412, so this row's cached validator is still
        // the best one available and its conflict is still live.
        //
        // And only when the index is not BEHIND a validator this session confirmed. A confirmed
        // write (a pause, a budget or bid change) leaves its etag in `toggledEtag` and its status in
        // `toggledStatus`; an index that moved since the last delivery but is still older than that
        // etag has not caught up with it, and clearing on it would replace a confirmed "paused"
        // with the index's older "active" and offer Pause on a paused campaign.
        //
        // An unchanged etag still counts as advanced when it is provably NEWER by version than the
        // cached validator. A write that answers after a rebuilt tab already took a newer list as its
        // baseline (list "5" first, then the write's "4") caches an obsolete validator; without this,
        // every later refresh at "5" would match the baseline and never clear it (#7533).
        const cachedEtags = this.toggledEtag();
        const advanced = rows
          .filter(
            (row) =>
              row.etag !== undefined &&
              (row.etag !== this.writeState.lastDeliveredEtags[row.id] || this.indexedEtagIsAhead(row.etag, cachedEtags[row.id])) &&
              !this.indexedEtagIsBehind(row.etag, cachedEtags[row.id])
          )
          .map((row) => row.id);
        // MERGED over the previous baseline rather than replacing it, so a row this delivery
        // OMITTED keeps the etag it was last seen at.
        //
        // A wholesale replace erased the baseline for absent rows, and an absent row is not the
        // rare case: `possiblyStale` deliveries include the empty list the index returns before it
        // has caught up, and a refusal answers `[]` outright. Sequence that broke: a 412 conflicts
        // `c-1` at `"3"` → a stale empty refresh drops `c-1` from the baseline → the next refresh
        // returns `c-1` still at `"3"` → it compares against `undefined`, counts as "advanced",
        // and clears the conflict plus the cached validator. The row's rejected etag would then be
        // re-offered as if a re-read had proved it good, which is the opposite of what happened.
        //
        // Keyed on the union, so a row that genuinely disappears keeps a harmless stale entry
        // rather than corrupting the next comparison; `conflictedCampaignIds` is what tracks
        // whether it still matters, and the absence rule below already prunes that.
        this.writeState.lastDeliveredEtags = { ...this.writeState.lastDeliveredEtags, ...delivered };
        // A row whose validator was minted while this very read was in flight keeps it: the write
        // that produced it is newer than the read, so the indexed etag is the older of the two.
        const concurrent = this.writeState.etagsWrittenDuringRead;
        this.writeState.etagsWrittenDuringRead = new Set<string>();
        // ...unless the index is provably PAST that validator by version. Then the read is newer than the write, whatever
        // the marker says: the marker can be stale when a read finished while the tab was gone (#7533), and keeping the
        // older validator over a newer baseline would leave it there for good.
        const newerThanCached = new Set(rows.filter((row) => this.indexedEtagIsAhead(row.etag, cachedEtags[row.id])).map((row) => row.id));
        const superseded = readWasInFlight ? advanced.filter((id) => !concurrent.has(id) || newerThanCached.has(id)) : advanced;

        if (superseded.length > 0) {
          this.clearConflictStateFor(superseded);
        }

        // A conflicted row that is no longer IN the list is cleared too.
        //
        // `superseded` is by construction a subset of the delivered rows, so on its own it can
        // only ever clear a conflict the operator can still see. A row that a 412 conflicted and
        // that was then deleted or archived upstream never appears in another delivery, so it
        // never entered `advanced`, never reached `clearConflictStateFor`, and kept
        // `campaignsConflicted()` true — a banner offering a Refresh that provably cannot dismiss
        // it, because the row it is about will never come back. That is the same latched-banner
        // defect this component was rewritten to remove, narrowed to a row that left.
        //
        // Gated on `!campaignsPossiblyStale()`, and that gate is the whole safety argument.
        // Absence is only evidence of removal when the delivery is a COMPLETE, current picture:
        //
        //   - A failed read never reaches here at all — `loadBriefCampaigns` sets `briefCampaigns`
        //     to `null` on its error arm, and `null` is handled above as "read in flight". So a
        //     failure can never present as an empty list. That is what stops this from becoming
        //     "the read broke, therefore everything is resolved".
        //   - `possiblyStale` is the server's own statement that the list may be incomplete: it is
        //     set when the index returned nothing (which may only mean "not indexed yet") and on a
        //     refusal, which answers `[]` with the flag rather than an error. Treating absence
        //     from THAT list as proof a campaign is gone would clear a live conflict on the
        //     strength of a lagging index.
        //
        // So conflicts survive a stale or failed delivery and are only dropped by a list that is
        // both successful and complete. Intersecting rather than deleting per id keeps this
        // total: any conflicted id absent from a trustworthy full list goes, however it got there.
        if (!this.campaignsPossiblyStale()) {
          const unlisted = [...this.conflictedCampaignIds()].filter((id) => !(id in delivered));
          this.conflictedCampaignIds.update((ids) => {
            const stillListed = new Set<string>();
            for (const id of ids) {
              if (id in delivered) {
                stillListed.add(id);
              }
            }
            // Same identity-preserving contract as `clearConflictStateFor`: returning a new Set
            // when nothing changed would re-fire `campaignsConflicted` and every computed reading
            // it on every delivery.
            return stillListed.size === ids.size ? ids : stillListed;
          });
          this.dropRedditTargetingConflicts(unlisted);
          // A held row that a complete list no longer carries is gone: nothing is left to hold.
          for (const id of [...this.validatorHolds.keys()]) {
            if (!(id in delivered)) {
              this.validatorHolds.delete(id);
            }
          }
        }
      });
  }

  /**
   * Narrates a keyword action to the toast, which is the surface that SURVIVES a tab switch.
   *
   * `lfx-optimization-tab` renders inside `@case ('optimization')`, so leaving the tab destroys
   * it and every signal these handlers write becomes inert. `MessageService` is provided at app
   * root, so this is the only channel that still reaches an operator who has moved on -- the same
   * reasoning the campaign toggle above already runs on.
   *
   * `sticky` for anything that is not a clean success: an unconfirmed or failed REMOVE is
   * irreversible and still spending, which is not something to let time out on its own.
   */
  private announceKeywordOutcome(action: KeywordActionType, count: number, outcome: 'done' | 'failed' | 'unconfirmed', detail: string): void {
    const noun = count === 1 ? 'keyword' : `${count} keywords`;
    if (outcome === 'done') {
      this.messageService.add({ severity: 'success', summary: `${action === 'pause' ? 'Paused' : 'Removed'} ${noun}`, detail, life: 5000 });
      return;
    }
    this.messageService.add({
      severity: outcome === 'unconfirmed' ? 'warn' : 'error',
      summary: `${action === 'pause' ? 'Pause' : 'Remove'} ${outcome === 'unconfirmed' ? 'not confirmed' : 'failed'} for ${noun}`,
      detail,
      sticky: true,
    });
  }

  /**
   * Narrates a CONFIRMED toggle: live region for the in-page reader, toast for everyone else.
   *
   * The toast exists because the request now outlives this component. `take(1)` replaced
   * `takeUntilDestroyed` so a pause is not aborted by a tab switch, which means the response can
   * arrive when this tab is gone — and a result nobody can see is barely better than the abort it
   * replaced. `MessageService` renders from `app.component`, above the `@switch`, so it lands.
   *
   * `reportedStatus` is what the SERVICE said, not what was requested, for the same reason the
   * row overlay reads it: pausing a `created_degraded` campaign pauses it upstream while leaving
   * the row's status alone. The announcement states the direction that was confirmed, so it
   * cannot promise a transition the service declined to record.
   */
  private announceToggleOutcome(direction: Exclude<CampaignToggleAction, 'unavailable'>, campaignName: string, reportedStatus: string): void {
    // The outcome goes to the toast ALONE. `p-toast` is itself a live region (`role="alert"`), so
    // announcing the completion in the local region too would speak one action twice. The region
    // retires this row's message on its own, because it is computed from `togglePending` and the
    // response arm removes this row's entry — no clear to write, and none to forget.
    const summary = `${CAMPAIGN_TOGGLE_DONE_VERBS[direction]} ${campaignName}`;
    this.messageService.add({ severity: 'success', summary, detail: `Campaign status is now ${normalizeCampaignStatus(reportedStatus)}.`, life: 5000 });
  }

  /**
   * Narrates a FAILED toggle to the same two surfaces.
   *
   * `sticky` rather than timed: this is the arm that says a pause did NOT happen on a campaign
   * that is still spending money. A message that disappears on its own is the wrong affordance
   * for that — the operator has to dismiss it, which is the acknowledgement the failure warrants.
   */
  private announceToggleFailure(campaignName: string, message: string, severity: 'warn' | 'error' = 'error'): void {
    // Same single-surface rule. The row's inline failure text is now a plain `aria-describedby`
    // target rather than a `role="alert"`, so this failure is announced exactly once — by the
    // toast — and the inline copy remains readable on demand as the button's description.
    this.messageService.add({ severity, summary: campaignName, detail: message, sticky: true });
  }

  /**
   * Drops the session state held against rows a re-read proved have moved.
   *
   * Scoped to the ids whose indexed etag actually changed, rather than wiping the maps. Two
   * separate defects made that necessary, and both are about a row whose state is still valid at
   * the moment a list arrives:
   *
   *   1. The index is eventually consistent, so an unchanged etag is not evidence the row moved —
   *      see `clearConflictOnRefresh`. Those rows keep their cached validator.
   *   2. A toggle can ANSWER inside the parent's `null` window. `loadBriefCampaigns` sets the
   *      input to `null` on entry and to the fetched array on the response arm, so a request
   *      dispatched before the refresh can land between the two and write a genuinely fresh
   *      `toggledEtag` — minted by campaign-service, and therefore AHEAD of whatever the index
   *      returns. A wholesale clear discarded it and sent the older indexed etag on the next
   *      click. Per-row scoping alone does not fix that, because such a row's indexed etag may
   *      well have changed too, so the in-flight guard below is what protects it.
   *
   * `toggledStatus` is dropped for these ids too, and the reason is the same evidence that got
   * them into this list. An earlier revision kept it unconditionally, reasoning that the overlay
   * exists because the index LAGS a toggle, so clearing it would re-expose the lag: a campaign
   * paused seconds ago, re-read before the index caught up, would render as running. That is
   * correct — for a row whose etag did NOT advance, which is exactly the row this function never
   * receives.
   *
   * An id reaches here only when its indexed etag CHANGED and was not excluded as a write
   * concurrent with the read, which is positive proof the index has caught up past the version
   * this session wrote. At that point the delivered row is the authority and the overlay is the
   * stale one. Keeping it inverted the bug it was written to prevent: this session pauses at v4,
   * another actor resumes at v5, the refresh adopts v5's etag and clears the conflict — and the
   * row went on rendering `paused` and offering Resume, a confident falsehood about a campaign
   * that is spending. The overlay must not outlive the evidence that justified it.
   *
   * NOT gated on `togglePending`, and that was re-checked rather than assumed after a reviewer
   * raised the in-flight window. A toggle still OUTSTANDING has no entry in either map to protect:
   * `toggleCampaign` deletes that row's `toggleError` before dispatch and writes `toggledEtag`
   * only on a response arm. A toggle that ANSWERS inside the window is the real hazard, and a
   * pending check cannot see it either — the success arm sets `togglePending` to `false` BEFORE
   * writing `toggledEtag`, so the row is already not-pending when the rows land. That case is
   * handled where the evidence actually is, by `etagsWrittenDuringRead`. A `togglePending` guard
   * was written here twice and removed twice: no mutation could make it fail, because every
   * interleaving it would catch is either empty or already covered.
   */
  private clearConflictStateFor(campaignIds: string[]): void {
    // A row held on an unknown validator is released only by `releaseValidatorHold`, never by a
    // refresh that merely saw its indexed etag move against the previous delivery.
    const clearable = campaignIds.filter((id) => !this.validatorHolds.has(id));
    if (clearable.length === 0) {
      return;
    }

    // Only the rows that actually advanced leave the conflicted set. Setting a single flag false
    // here was the defect two reviewers found independently: with `c-1` conflicted, a refresh that
    // still returns `c-1`'s rejected version but a newer one for `c-2` proves nothing about `c-1`,
    // yet cleared the banner and its Refresh control while `c-1` still held a dead validator and
    // per-row copy telling the operator to refresh. Membership is per-row evidence, so the banner
    // now survives exactly as long as some row remains unproven.
    this.conflictedCampaignIds.update((ids) => {
      if (!clearable.some((id) => ids.has(id))) {
        return ids;
      }
      const next = new Set(ids);
      for (const id of clearable) {
        next.delete(id);
      }
      return next;
    });
    this.toggleError.update((errors) => this.omitKeys(errors, clearable));
    this.toggledEtag.update((etags) => this.omitKeys(etags, clearable));
    // Dropped alongside the etag, never independently: the two are one claim about one version,
    // and clearing the validator while keeping the status it was minted with is what let the row
    // render a stale `paused` over a newer authoritative row.
    this.toggledStatus.update((statuses) => this.omitKeys(statuses, clearable));
    // A budget 412's message goes with the conflict it reported. Any OTHER outcome stays: an
    // unconfirmed change is not resolved by the index moving, which may only reflect it, and the
    // operator still has to verify it in the ad platform.
    const conflictOutcomes = clearable.filter((id) => this.budgetOutcome()[id]?.state === 'conflict');
    this.budgetOutcome.update((outcomes) => this.omitKeys(outcomes, conflictOutcomes));
    const bidConflictOutcomes = clearable.filter((id) => this.bidOutcome()[id]?.state === 'conflict');
    this.bidOutcome.update((outcomes) => this.omitKeys(outcomes, bidConflictOutcomes));
    const adSetConflictOutcomes = clearable.filter((id) => this.adSetOutcome()[id]?.state === 'conflict');
    this.adSetOutcome.update((outcomes) => this.omitKeys(outcomes, adSetConflictOutcomes));
    const redditEntityConflictOutcomes = clearable.filter((id) => this.redditEntityOutcome()[id]?.state === 'conflict');
    this.redditEntityOutcome.update((outcomes) => this.omitKeys(outcomes, redditEntityConflictOutcomes));
    const targetingConflictOutcomes = clearable.filter((id) => this.linkedInTargetingOutcome()[id]?.state === 'conflict');
    this.linkedInTargetingOutcome.update((outcomes) => this.omitKeys(outcomes, targetingConflictOutcomes));
    this.dropRedditTargetingConflicts(clearable);
    const scheduleConflictOutcomes = clearable.filter((id) => this.scheduleOutcome()[id]?.state === 'conflict');
    this.scheduleOutcome.update((outcomes) => this.omitKeys(outcomes, scheduleConflictOutcomes));
  }

  /** Opens one row's budget editor for a finding (leaving it open if it already is) and focuses it. */
  private openBudgetEditorFor(row: CampaignRow): void {
    const id = row.campaign.id;
    if (!row.budgetAvailable) {
      return;
    }
    if (!this.budgetEditorOpen()[id]) {
      this.budgetEditorOpen.update((open) => ({ ...open, [id]: true }));
    }
    this.readBudgetPacing(row);
    this.focusAfterRender(`campaign-budget-amount-${id}`);
  }

  /**
   * Focuses an element by id once the pending render has drawn it.
   *
   * `getElementById` rather than a `#id` selector: campaign ids are UUIDs, which may begin with a
   * digit and are then not valid CSS id selectors. `afterNextRender` never runs on the server.
   */
  private focusAfterRender(elementId: string): void {
    // A write can settle after a tab switch destroyed this tab (#7533); there is no view left to focus.
    if (this.destroyRef.destroyed) {
      return;
    }
    afterNextRender(
      () => {
        this.document.getElementById(elementId)?.focus();
      },
      { injector: this.injector }
    );
  }

  /**
   * Returns focus to a row's editor disclosure once its panel closes, so a keyboard user is not
   * dropped to the top of the page. Only when focus is still in the panel (or was lost to the body):
   * a save that lands after the operator moved on must not pull focus back.
   */
  private returnFocusToDisclosure(disclosureId: string, panelId: string): void {
    const active = this.document.activeElement;
    if (active && active !== this.document.body && !this.document.getElementById(panelId)?.contains(active)) {
      return;
    }
    this.focusAfterRender(disclosureId);
  }

  /**
   * Why the row's toggle cannot be used right now, or `''` — the same conditions its own button is
   * disabled on, so the finding's lever and the row control can never disagree.
   */
  private toggleBlockedReasonFor(row: CampaignRow, busy: boolean): string {
    if (row.action === 'unavailable') {
      return row.unavailableReason;
    }
    if (row.conflicted) {
      return CAMPAIGN_TOGGLE_CONFLICT_MESSAGE;
    }
    if (busy) {
      return 'A change to this campaign is in progress.';
    }
    return '';
  }

  /** A copy of `source` without the given keys. Returns `source` itself when nothing is dropped. */
  private omitKeys<T>(source: Record<string, T>, keys: string[]): Record<string, T> {
    if (!keys.some((key) => key in source)) {
      return source;
    }
    const next = { ...source };
    for (const key of keys) {
      delete next[key];
    }
    return next;
  }

  /**
   * The bid this session confirmed for the row, while it is still the newest thing known about the
   * row's bid. The index is asynchronous, so right after a change it still holds the old bid — the
   * confirmed one wins only while the indexed version is STRICTLY OLDER than the version the write
   * returned. At that version the index has caught up with this write; past it, someone may have
   * changed the bid since. Either way the indexed value wins. Either version unparseable: the confirmed bid stands, as it did before versions
   * were compared. `confirmedBid` itself is cleared only when the project or brief changes.
   */
  private currentConfirmedBid(campaign: CampaignIndexDoc, confirmed: CampaignConfirmedBid | undefined): number | null {
    if (confirmed === undefined) {
      return null;
    }
    const indexed = campaignEtagVersion(campaign.etag);
    if (confirmed.version !== null && indexed !== null && indexed >= confirmed.version) {
      return null;
    }
    return confirmed.bid;
  }

  /**
   * The row's recorded-bidding line. A current confirmed bid (see `currentConfirmedBid`) wins and
   * reads as manual — the bid lever succeeds only on a manual per-click strategy. Otherwise the
   * indexed `bidding_strategy` / `max_cpc_bid`.
   */
  private biddingSummaryFor(campaign: CampaignIndexDoc, confirmedBidAmount: number | null): string {
    if (confirmedBidAmount !== null) {
      return campaignBiddingSummary(campaign.platform, 'manual', confirmedBidAmount, this.linkedInBidCurrencyService.currencies()[campaign.id]);
    }
    return campaignBiddingSummary(
      campaign.platform,
      campaign.bidding_strategy,
      campaign.max_cpc_bid,
      this.linkedInBidCurrencyService.currencies()[campaign.id]
    );
  }

  /**
   * Why a row's toggle is disabled, in the order the reasons OVERRIDE one another.
   *
   * Deployment first, then platform, then status — strongest refusal wins, because a row can be
   * refused for several reasons at once and only the most fundamental one is actionable. A
   * `pending` Microsoft row on a flag-off deployment is all three; telling that operator it
   * "resolves itself once it finishes" would promise a button that no amount of waiting produces.
   *
   * Ordered `if`s rather than a chained ternary: the repo forbids nested ternaries, and the
   * precedence is the whole point of this function rather than an incidental shape.
   */
  private unavailableReasonFor(status: string, deploymentDisabled: boolean, platformUnsupported: boolean): string {
    if (deploymentDisabled) {
      return CAMPAIGN_UNAVAILABLE_DEPLOYMENT_REASON;
    }
    if (platformUnsupported) {
      return CAMPAIGN_UNAVAILABLE_PLATFORM_REASON;
    }
    // `status` arrives normalized from `campaignRows`; no `.toLowerCase()` here, which is
    // exactly the call that threw on a non-string wire value.
    return CAMPAIGN_UNAVAILABLE_REASONS[status] ?? CAMPAIGN_UNAVAILABLE_DEFAULT_REASON;
  }

  /**
   * Why a row cannot offer the budget editor at all, or `''` when it can.
   *
   * Platform first: a platform without budget-write support upstream is refused whatever the
   * campaign's state. Then provisioning: with no `platform_campaign_id` there is no budget on the
   * platform to change, which upstream refuses with 409. A removed campaign has nothing to change.
   * NOT gated on the toggle's deployment flag or its status sets — the budget route has neither,
   * and a paused campaign's budget is still changeable.
   */
  private budgetUnavailableReasonFor(campaign: CampaignIndexDoc, status: string, pacing: CampaignBudgetPacingRead | undefined): string {
    if (typeof campaign.platform !== 'string' || !BUDGET_WRITABLE_CAMPAIGN_PLATFORMS.has(campaign.platform)) {
      return CAMPAIGN_BUDGET_UNAVAILABLE_PLATFORM_REASON;
    }
    if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
      return CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON;
    }
    if (status === 'deleted') {
      return CAMPAIGN_UNAVAILABLE_REASONS['deleted'];
    }
    // A daily-only platform (X) reporting a lifetime budget: every change upstream accepts is daily,
    // so each submit would be a 409. `pacing` is only ever set for daily-only platforms.
    if (pacing === 'lifetime') {
      return CAMPAIGN_BUDGET_X_LIFETIME_REASON;
    }
    return '';
  }

  /** Why an available budget editor cannot submit right now, or `''`. Stale validator first. */
  private budgetBlockedReasonFor(
    conflicted: boolean,
    togglePending: boolean,
    bidPending: boolean,
    adSetPending: boolean,
    otherChangePending: boolean,
    pacingPending: boolean
  ): string {
    if (conflicted) {
      return CAMPAIGN_BUDGET_BLOCKED_STALE_REASON;
    }
    if (togglePending) {
      return CAMPAIGN_BUDGET_BLOCKED_TOGGLE_REASON;
    }
    if (bidPending) {
      return CAMPAIGN_BUDGET_BLOCKED_BID_REASON;
    }
    if (adSetPending) {
      return CAMPAIGN_BUDGET_BLOCKED_AD_SET_REASON;
    }
    if (otherChangePending) {
      return CAMPAIGN_BUDGET_BLOCKED_OTHER_CHANGE_REASON;
    }
    if (pacingPending) {
      return CAMPAIGN_BUDGET_BLOCKED_PACING_CHECK_REASON;
    }
    return '';
  }

  /**
   * Reads a daily-only-platform row's CURRENT budget pacing from its live settings, once per
   * session: X takes daily budget changes only, and the index carries no budget, so without this a
   * lifetime-budgeted X campaign would be offered a form whose every submit is a 409.
   *
   * A pure read of the settings readback (never persisted, no mutating call). While it is out the
   * form cannot submit. `lifetime` withholds the editor with its reason; `daily` lets it submit. A
   * failed read or an unreported pacing is `unknown` and does NOT block: upstream still refuses a
   * campaign it cannot write, and its refusal is shown in full. `unknown` is re-read on the next
   * opening, since a failure may have been transient.
   *
   * Bound to the tab's `DestroyRef`, unlike the mutations: it changes nothing upstream, so leaving
   * the tab cancels the read rather than letting it write `budgetPacing` after teardown.
   */
  private readBudgetPacing(row: CampaignRow): void {
    const campaign = row.campaign;
    const id = campaign.id;
    if (!isDailyOnlyBudgetPlatform(campaign.platform)) {
      return;
    }
    const known = this.budgetPacing()[id];
    if (known === 'pending' || known === 'daily' || known === 'lifetime') {
      return;
    }
    this.budgetPacing.update((p) => ({ ...p, [id]: 'pending' }));
    const askedIn = this.writeState.contextGeneration;
    readCampaignBudgetPacing(this.campaignService.getCampaignSettings(this.projectSlug(), this.briefId(), id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((pacing) => {
        if (askedIn === this.writeState.contextGeneration) {
          this.budgetPacing.update((p) => ({ ...p, [id]: pacing }));
        }
      });
  }

  /**
   * Reads the bid currency of every delivered LinkedIn row that records a bid (#7397). A bridge from
   * the input, not an `effect`, per frontend-checklist §5; each campaign is read once while the page stays on its project.
   */
  private initLinkedInBidCurrencyReads(): void {
    // Queued reads for a brief this tab no longer shows are dropped, so they neither run after the tab
    // closes nor hold up the next brief's rows.
    this.destroyRef.onDestroy(() => this.linkedInBidCurrencyService.setVisibleBrief(null));
    toObservable(this.briefCampaigns)
      .pipe(takeUntilDestroyed())
      .subscribe((campaigns) => {
        this.linkedInBidCurrencyService.setVisibleBrief(this.briefId());
        for (const campaign of campaigns ?? []) {
          if (linkedInBidCurrencyWanted(campaign)) {
            this.readLinkedInBidCurrency(campaign);
          }
        }
      });
  }

  /**
   * The bid currency of one LinkedIn row (#7397), read once per campaign through the page-scoped
   * cache, so a return to this tab does not repeat the live LinkedIn reads. Until a currency is read the
   * line claims none ("currency not read"), never USD by default.
   */
  private readLinkedInBidCurrency(campaign: CampaignIndexDoc): void {
    if (campaign.platform === 'linkedin-ads') {
      this.linkedInBidCurrencyService.read(this.projectSlug(), this.briefId(), campaign.id);
    }
  }

  /** Why a Meta row's ad-set panel cannot be opened, or `''`. Only asked for offered rows. */
  private adSetsUnavailableReasonFor(campaign: CampaignIndexDoc, status: string): string {
    if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
      return META_AD_SETS_UNAVAILABLE_UNPROVISIONED_REASON;
    }
    if (status === 'deleted') {
      return CAMPAIGN_UNAVAILABLE_REASONS['deleted'];
    }
    return '';
  }

  /** Why an open ad-set panel cannot change an ad set right now, or `''`. Stale validator first. */
  private adSetsBlockedReasonFor(conflicted: boolean, otherWritePending: boolean): string {
    if (conflicted) {
      return META_AD_SET_BLOCKED_STALE_REASON;
    }
    if (otherWritePending) {
      return META_AD_SET_BLOCKED_BUSY_REASON;
    }
    return '';
  }

  /**
   * Why a row cannot offer the bid editor at all, or `''` when it can. Platform first (Microsoft,
   * Reddit, Meta and X only), then provisioning, then a removed campaign. Whether the campaign's bid
   * STRATEGY takes a manual bid cannot be known here; upstream answers that with a 409.
   */
  private bidUnavailableReasonFor(campaign: CampaignIndexDoc, status: string): string {
    if (typeof campaign.platform !== 'string' || !BID_WRITABLE_CAMPAIGN_PLATFORMS.has(campaign.platform)) {
      return CAMPAIGN_BID_UNAVAILABLE_PLATFORM_REASON;
    }
    if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
      return CAMPAIGN_BID_UNAVAILABLE_UNPROVISIONED_REASON;
    }
    if (status === 'deleted') {
      return CAMPAIGN_UNAVAILABLE_REASONS['deleted'];
    }
    return '';
  }

  /** Why an available bid editor cannot submit right now, or `''`. Stale validator first. */
  private bidBlockedReasonFor(conflicted: boolean, otherWritePending: boolean): string {
    if (conflicted) {
      return CAMPAIGN_BID_BLOCKED_STALE_REASON;
    }
    if (otherWritePending) {
      return CAMPAIGN_BID_BLOCKED_BUSY_REASON;
    }
    return '';
  }

  /** Why a Reddit or X row's keyword-targeting panel is disabled, or `''`. Only asked for offered rows. */
  private keywordTargetingUnavailableReasonFor(campaign: CampaignIndexDoc, status: string): string {
    if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
      return KEYWORD_TARGETING_UNAVAILABLE_UNPROVISIONED_REASON;
    }
    if (status === 'deleted') {
      return CAMPAIGN_UNAVAILABLE_REASONS['deleted'];
    }
    return '';
  }

  /** Why a row's negative-keyword editor is disabled, or `''`. Only asked for offered rows. */
  private negativeKeywordsUnavailableReasonFor(campaign: CampaignIndexDoc, status: string): string {
    if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') {
      return CAMPAIGN_NEGATIVE_KEYWORDS_UNAVAILABLE_UNPROVISIONED_REASON;
    }
    if (status === 'deleted') {
      return CAMPAIGN_UNAVAILABLE_REASONS['deleted'];
    }
    return '';
  }

  /**
   * Narrates a confirmed budget change to the toast, which survives a tab switch.
   *
   * States the amount as the platform accepted it, in the account's own currency and without a
   * currency symbol: this app does not know the account's currency, and printing `$` would be a
   * claim it cannot back.
   */
  private announceBudgetSuccess(campaignName: string, budget: number, budgetType: CampaignBudgetChange['budgetType']): void {
    this.messageService.add({
      severity: 'success',
      summary: `Budget changed for ${campaignName}`,
      detail: `New ${budgetType} budget: ${budget} in the ad account's currency.`,
      life: 5000,
    });
  }

  /**
   * Narrates a budget change that did not succeed. Sticky in every case: a refusal leaves a
   * campaign spending at the old amount, and an unconfirmed change needs checking in the platform.
   *
   * UNCONFIRMED is a warning, not an error, and its summary says the change may already be applied
   * — the distinction the operator has to act on before trying again.
   */
  private announceBudgetFailure(campaignName: string, outcome: CampaignBudgetOutcome): void {
    if (outcome.state === 'unconfirmed') {
      this.messageService.add({
        severity: 'warn',
        summary: `Budget change not confirmed for ${campaignName}`,
        detail: `It may already be applied. ${outcome.message}`,
        sticky: true,
      });
      return;
    }
    this.messageService.add({ severity: 'error', summary: `Budget not changed for ${campaignName}`, detail: outcome.message, sticky: true });
  }

  /**
   * Narrates a confirmed bid change to the toast. No currency symbol: the bid is in the ad
   * account's own currency, which this app does not know.
   */
  private announceBidSuccess(campaignName: string, bid: number): void {
    this.messageService.add({
      severity: 'success',
      summary: `Bid changed for ${campaignName}`,
      detail: `New max cost-per-click bid: ${bid} in the ad account's currency.`,
      life: 5000,
    });
  }

  /** Narrates a bid change that did not succeed. Sticky; UNCONFIRMED is a warning that says it may have applied. */
  private announceBidFailure(campaignName: string, outcome: CampaignBidOutcome): void {
    if (outcome.state === 'unconfirmed') {
      this.messageService.add({
        severity: 'warn',
        summary: `Bid change not confirmed for ${campaignName}`,
        detail: `It may have applied. ${outcome.message}`,
        sticky: true,
      });
      return;
    }
    this.messageService.add({ severity: 'error', summary: `Bid not changed for ${campaignName}`, detail: outcome.message, sticky: true });
  }

  /**
   * Narrates an ad-set change that did not succeed, sticky, with a title that never claims more than
   * the answer proves:
   * - `unconfirmed`: "not confirmed" — it may have applied.
   * - `conflict` (412): "not changed" — a stale validator is refused before anything is sent.
   * - `failed`: NEUTRAL. It covers definite refusals but also campaign-service's 409s saying the
   *   status WAS changed on Meta while the campaign row moved, so "not changed" could be false. The
   *   detail (campaign-service's own sentence) says which.
   */
  private announceAdSetFailure(campaignName: string, request: MetaAdSetToggleRequest, state: MetaAdSetToggleOutcome['state'], message: string): void {
    const noun = request.ad ? 'Ad' : 'Ad set';
    const name = request.ad?.name ?? request.adSetName;
    if (state === 'unconfirmed') {
      this.messageService.add({ severity: 'warn', summary: `${noun} change not confirmed: ${name} (${campaignName})`, detail: message, sticky: true });
      return;
    }
    if (state === 'conflict') {
      this.messageService.add({ severity: 'error', summary: `${noun} not changed: ${name} (${campaignName})`, detail: message, sticky: true });
      return;
    }
    this.messageService.add({ severity: 'error', summary: `${noun} change needs attention: ${name} (${campaignName})`, detail: message, sticky: true });
  }

  /** What a confirmed ad-set change says. A record re-send changed nothing on Meta; say what it did instead. */
  private adSetSuccessMessage(request: MetaAdSetToggleRequest, already: boolean, verb: string): string {
    const name = request.ad?.name ?? request.adSetName;
    if (request.kind === 'record' && already) {
      return request.status === 'PAUSED'
        ? `Recorded ${name}'s deliberate pause; nothing was sent to Meta.`
        : `Cleared ${name}'s deliberate-pause record; nothing was sent to Meta.`;
    }
    if (already) {
      return `${name} was already ${request.status === 'PAUSED' ? 'paused' : 'active'}; nothing was sent to Meta.`;
    }
    return `${verb} ${name}.`;
  }

  /** A Reddit ad-group or ad change's toast, which outlives the tab: sticky unless it took. */
  private announceRedditEntityOutcome(campaignName: string, request: RedditEntityPanelRequest, outcome: RedditEntityRowOutcome): void {
    let noun = request.kind === 'ad_group' ? 'Ad group' : 'Ad';
    if (request.creative) {
      noun = 'Ad creative';
    }
    if (outcome.state === 'applied' || outcome.state === 'already') {
      this.messageService.add({ severity: 'success', summary: `${noun} changed in ${campaignName}`, detail: outcome.message, life: 5000 });
      return;
    }
    if (outcome.state === 'unconfirmed' || outcome.state === 'partial') {
      this.messageService.add({
        severity: 'warn',
        summary: `${noun} change not confirmed: ${request.name} (${campaignName})`,
        detail: outcome.message,
        sticky: true,
      });
      return;
    }
    // `failed` stays neutral, as for ad sets: the detail (campaign-service's own sentence) says what happened.
    const summary =
      outcome.state === 'conflict'
        ? `${noun} not changed: ${request.name} (${campaignName})`
        : `${noun} change needs attention: ${request.name} (${campaignName})`;
    this.messageService.add({ severity: 'error', summary, detail: outcome.message, sticky: true });
  }

  /**
   * Hold a row whose validator is unknown after an ad-set write (see `validatorHolds`): conflicted,
   * so the banner offers Refresh and its writes wait, and ask campaign-service for the row at once.
   * `preWriteEtag` is the etag the write was sent with: the index releases the hold only past it.
   */
  private holdUnknownValidator(campaignId: string, preWriteEtag: string): void {
    this.validatorHolds.set(campaignId, { id: ++this.writeState.holdSequence, preWriteEtag, readStarted: false, latestRead: 0 });
    this.conflictedCampaignIds.update((ids) => {
      const next = new Set(ids);
      next.add(campaignId);
      return next;
    });
    this.confirmValidator(campaignId);
  }

  /**
   * Read the held row from campaign-service itself and adopt its etag. A read, not a retry of the
   * write. A failure, or an answer for another campaign or without an etag, keeps the hold: the
   * index (past the pre-write etag) and the operator's Refresh still release it.
   */
  private confirmValidator(campaignId: string): void {
    const hold = this.validatorHolds.get(campaignId);
    if (hold === undefined) {
      return;
    }
    // Captured at START: which hold this read is for, and its place among that hold's reads.
    const askedIn = this.writeState.contextGeneration;
    const holdId = hold.id;
    const readId = ++this.writeState.recordReadSequence;
    hold.latestRead = readId;
    this.campaignService
      .getCampaignRecord(this.projectSlug(), this.briefId(), campaignId)
      .pipe(take(1))
      .subscribe({
        next: (result) => {
          const etag = result?.campaign?.etag;
          const current = this.validatorHolds.get(campaignId);
          // Ignored unless it answers the hold it was started for, and is that hold's LATEST read: an
          // older or overlapping read may carry an older etag, and a hold released and replaced since
          // is a different hold with a different pre-write etag.
          if (askedIn !== this.writeState.contextGeneration || current?.id !== holdId || current.latestRead !== readId || result?.campaign?.id !== campaignId) {
            return;
          }
          if (typeof etag === 'string' && etag !== '') {
            const status = typeof result.campaign.status === 'string' && result.campaign.status !== '' ? result.campaign.status : null;
            this.releaseValidatorHold(campaignId, holdId, { etag, status });
          }
        },
        error: () => {
          // Kept held; the Refresh banner remains the way out.
        },
      });
  }

  /**
   * Release hold `holdId` (and only that hold). `authoritative` is campaign-service's own row: its
   * etag becomes the row's validator and its status supersedes the confirmed status overlay. `null`
   * means the index delivered an etag past the pre-write one, so the cached validator is dropped in
   * its favour and the overlay is left to the refresh path, which drops it only once the index has
   * caught up with it.
   */
  private releaseValidatorHold(campaignId: string, holdId: number, authoritative: { etag: string; status: string | null } | null): void {
    if (this.validatorHolds.get(campaignId)?.id !== holdId) {
      return;
    }
    this.validatorHolds.delete(campaignId);
    if (authoritative !== null) {
      this.toggledEtag.update((etags) => ({ ...etags, [campaignId]: authoritative.etag }));
      const status = authoritative.status;
      if (status !== null) {
        this.toggledStatus.update((statuses) => ({ ...statuses, [campaignId]: status }));
      }
      if (this.writeState.listReadInFlight) {
        this.writeState.etagsWrittenDuringRead.add(campaignId);
      }
    } else {
      this.toggledEtag.update((etags) => this.omitKeys(etags, [campaignId]));
    }
    this.conflictedCampaignIds.update((ids) => {
      if (!ids.has(campaignId)) {
        return ids;
      }
      const next = new Set(ids);
      next.delete(campaignId);
      return next;
    });
    this.dropRedditTargetingConflicts([campaignId]);
  }

  /**
   * Drops the kept Reddit targeting conflict of rows that just left `conflictedCampaignIds`; any other outcome stays, as
   * for the other levers.
   */
  private dropRedditTargetingConflicts(campaignIds: string[]): void {
    this.redditTargetingOutcome.update((o) =>
      this.omitKeys(
        o,
        campaignIds.filter((id) => o[id]?.state === 'conflict')
      )
    );
  }

  /**
   * Whether an indexed etag is PAST `reference`: newer by version when both are campaign-service
   * `"<version>"` etags, else merely different (the opaque fallback, as before versions were read).
   */
  private indexedEtagIsPast(indexed: string | undefined, reference: string): boolean {
    if (typeof indexed !== 'string' || indexed === '' || indexed === reference) {
      return false;
    }
    const indexedVersion = campaignEtagVersion(indexed);
    const referenceVersion = campaignEtagVersion(reference);
    return indexedVersion === null || referenceVersion === null ? true : indexedVersion > referenceVersion;
  }

  /** Whether an indexed etag is provably OLDER than a validator this session confirmed. Unorderable is not behind. */
  private indexedEtagIsBehind(indexed: string | undefined, confirmed: string | undefined): boolean {
    const indexedVersion = campaignEtagVersion(indexed);
    const confirmedVersion = campaignEtagVersion(confirmed);
    return indexedVersion !== null && confirmedVersion !== null && indexedVersion < confirmedVersion;
  }

  /** Whether an indexed etag is provably NEWER than a validator this session confirmed. Unorderable is not ahead. */
  private indexedEtagIsAhead(indexed: string | undefined, confirmed: string | undefined): boolean {
    const indexedVersion = campaignEtagVersion(indexed);
    const confirmedVersion = campaignEtagVersion(confirmed);
    return indexedVersion !== null && confirmedVersion !== null && indexedVersion > confirmedVersion;
  }

  private bumpAdSetsReload(campaignId: string): void {
    this.adSetsReload.update((tokens) => ({ ...tokens, [campaignId]: (tokens[campaignId] ?? 0) + 1 }));
  }

  /**
   * The button's `aria-describedby`, or null when there is nothing to point at.
   *
   * Computed per row inside `campaignRows` and carried ON the row, NOT called from the template:
   * `docs/reviews/frontend-checklist.md` §4 permits only signal reads, computed values and pipes
   * in bindings, and as a template method this also re-ran for every row on every change
   * detection pass while reading `toggleError()` internally.
   *
   * A helper rather than an inline expression because up to three ids combine (the row's error, its
   * unavailable reason, an adopted campaign's Resume reason), which inline would mean nested
   * ternaries in a template — the construct this repo forbids. Several may be present at once (a
   * disabled row can still hold an error from a click that raced the status), and
   * `aria-describedby` takes a LIST, so each is named rather than one silently shadowing another.
   * A dangling reference to an element that renders conditionally is worse than none, so each id
   * is included only when its element is actually drawn.
   *
   * `static` in spirit — it reads no signals, so the computed above owns the reactivity.
   */
  private describedByFor(campaignId: string, action: CampaignToggleAction, toggleErrors: Record<string, string>, resumeAdopted: boolean): string | null {
    const ids: string[] = [];
    if (toggleErrors[campaignId]) {
      ids.push(`campaign-error-${campaignId}`);
    }
    if (action === 'unavailable') {
      ids.push(`campaign-unavailable-${campaignId}`);
    }
    if (resumeAdopted) {
      ids.push(`campaign-resume-adopted-${campaignId}`);
    }
    return ids.length > 0 ? ids.join(' ') : null;
  }
}
