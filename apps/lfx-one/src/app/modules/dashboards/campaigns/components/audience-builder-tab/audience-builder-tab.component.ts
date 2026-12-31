// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, output, PLATFORM_ID, Signal, signal } from '@angular/core';
import { outputFromObservable, takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { CampaignService } from '@services/campaign.service';
import {
  attachExceedsCombinedCap,
  buildCampaignSurveyAudiencePlan,
  campaignEventPageKey,
  campaignUpcomingEventDates,
  campaignUpcomingEventLabel,
  findCampaignUpcomingEvent,
} from '@lfx-one/shared/utils';
import { serverAuthoredMessage } from '@shared/utils/http-error.utils';
import {
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  of,
  pairwise,
  startWith,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';

import {
  AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS,
  AUDIENCE_ATTACH_MAX_LIST_IDS,
  AUDIENCE_BUILD_MODES,
  AUDIENCE_DESCRIBE_DEBOUNCE_MS,
  AUDIENCE_DESCRIBE_MAX_LIST_IDS,
  AUDIENCE_EDITION_YEAR_PATTERN,
  AUDIENCE_GUIDED_STEPS,
  AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH,
  AUDIENCE_REGISTRANTS_EVENTS_MAX,
  AUDIENCE_STANDARD_SUPPRESSION_GROUP_KEY,
  AUDIENCE_STANDARD_SUPPRESSION_NAME_PREFIX,
  AUDIENCE_INCLUSION_SUMMARY_MAX_LENGTH,
  AUDIENCE_LIST_TYPEAHEAD_DEBOUNCE_MS,
  AUDIENCE_OPT_IN_LOOKUP_EMPTY,
  AUDIENCE_OPT_IN_SIGNALS,
  AUDIENCE_PREVIEW_MAX_LIST_IDS,
  AUDIENCE_SIGNAL_INFO,
  AUDIENCE_SIGNAL_ORDER,
  AUDIENCE_STEP_TO_GUIDED,
  AUDIENCE_UNION_EXACT_CAP,
} from '@lfx-one/shared/constants';
import type {
  AudienceAttachExistingRequest,
  AudienceAttachExistingResult,
  AudienceBriefState,
  AudienceBuilderCapabilities,
  AudienceCardBucket,
  AudienceComposeMasterPartial,
  AudienceComposeMasterResult,
  AudienceComposedList,
  AudienceComposeUnattachedEvent,
  AudienceBuildMode,
  CampaignUpcomingEvent,
  AudienceStandardSuppressionToggle,
  AudienceCustomPreset,
  AudienceDiscoveredEvent,
  AudienceDiscoveredList,
  AudienceDiscoveryProgress,
  AudienceDiscoveryResult,
  AudienceDiscoverySSEEventType,
  AudienceGuidedFooterAction,
  AudienceGuidedStep,
  AudienceGuidedStepState,
  AudienceGuidedStepStatus,
  AudienceLastSentEmail,
  AudienceListBrief,
  AudienceListDescription,
  AudienceListNameConflict,
  AudienceListRef,
  AudienceListSearchResult,
  AudienceReadinessAction,
  AudienceReadinessNotice,
  AudienceSelectionSummaryItem,
  AudienceMasterListBrief,
  AudiencePendingReuseAttach,
  AudienceOptInLookup,
  AudiencePreviewCount,
  AudienceSignal,
  AudienceStandingExpansion,
  AudienceStartOverAction,
  AudienceStepKey,
  AudienceSuppressionList,
  AudienceSurveyRedraft,
  AudienceWriteDispatchContext,
  CampaignAudience,
  CampaignEmailStage,
  CampaignSurveyStage,
  SSEEvent,
} from '@lfx-one/shared/interfaces';

import { AudienceCardGridComponent } from '../audience-card-grid/audience-card-grid.component';
import { AudienceCustomBuilderComponent } from '../audience-custom-builder/audience-custom-builder.component';
import { AudienceLastSentComponent } from '../audience-last-sent/audience-last-sent.component';
import { AudienceMissingSignalsComponent } from '../audience-missing-signals/audience-missing-signals.component';
import { AudienceQaPanelComponent } from '../audience-qa-panel/audience-qa-panel.component';
import { AudienceReadinessBannerComponent } from '../audience-readiness-banner/audience-readiness-banner.component';
import { AudienceSelectionSummaryComponent } from '../audience-selection-summary/audience-selection-summary.component';
import { AudienceStepCardComponent } from '../audience-step-card/audience-step-card.component';
import { AudienceStepRailComponent } from '../audience-step-rail/audience-step-rail.component';
import { AudienceSuppressionGridComponent } from '../audience-suppression-grid/audience-suppression-grid.component';
import { AudienceSummaryBarComponent } from '../audience-summary-bar/audience-summary-bar.component';
import { CampaignEventPickerComponent } from '../campaign-event-picker/campaign-event-picker.component';

/**
 * The Audience tab: discover candidate HubSpot lists for an event, review and select them, apply
 * suppression, preview the union, compose a master list, and QA the result.
 *
 * Selection state lives here rather than in the children because the same set of ids drives both
 * the preview count and the compose request — splitting it across the grids would mean keeping two
 * copies in step. The children are presentational: they take `input()`s and emit `output()`s.
 *
 * The panel stays mounted while other Email tabs are shown, so none of this state is loaded in a
 * lifecycle hook: capabilities load on first activation, and everything else is user-initiated.
 */
@Component({
  selector: 'lfx-audience-builder-tab',
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    AudienceCardGridComponent,
    AudienceCustomBuilderComponent,
    AudienceSuppressionGridComponent,
    AudienceLastSentComponent,
    AudienceMissingSignalsComponent,
    AudienceQaPanelComponent,
    AudienceReadinessBannerComponent,
    AudienceSelectionSummaryComponent,
    AudienceStepCardComponent,
    AudienceStepRailComponent,
    AudienceSummaryBarComponent,
    CampaignEventPickerComponent,
  ],
  templateUrl: './audience-builder-tab.component.html',
  styleUrl: './audience-builder-tab.component.scss',
})
export class AudienceBuilderTabComponent {
  // === Services ===
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);

  // === Inputs ===
  public readonly projectSlug = input.required<string>();
  /** True while this tab is the selected Email tab. Gates the one automatic request. */
  public readonly active = input(false);
  /** Seeded from the brief's event details when it has them, so the field is rarely empty. */
  public readonly initialEventUrl = input('');
  /** The brief's event name and scraped dates: a year fallback for an edition discovery returned undated. */
  public readonly briefEventName = input('');
  public readonly briefEventDates = input('');
  /**
   * NEWSLETTER surface only: the brand whose previous issues are this send's precedent. When set,
   * the tab skips event discovery -- a newsletter has no event page -- and opens on "Use existing
   * lists", filled with the lists the brand's previous newsletters were sent to, beside the
   * standard suppressions every send keeps.
   */
  public readonly newsletterBrand = input('');
  /**
   * The email stage the operator picked, passed to the QA panel so a Post-Event send's audit sets
   * the current-registrants check aside (lfx-v2-campaign-service#244). Blank when none is known.
   */
  public readonly emailStage = input<CampaignEmailStage | ''>('');
  /**
   * SURVEY surface only: which asset the send promotes, and the text it is written from.
   *
   * Separate from `emailStage` rather than folded into it because the two are separate
   * vocabularies upstream -- `audienceQaStage` deliberately passes a survey stage as no stage at
   * all, since QA takes only the event stages -- so a survey send reaches this tab today with no
   * stage at all. These two carry what the audience is drafted from; both empty on every event
   * brief, which is what leaves the draft off.
   */
  public readonly surveyStage = input<CampaignSurveyStage | ''>('');
  /** The survey or report text pasted on Planning. Its first line names the campaign. */
  public readonly surveySourceText = input('');
  /**
   * The identity of the event the parent's brief is for (slug, then name, then URL), normalized.
   *
   * The advertised URL alone could not tell events apart: two briefs with no registration URL, or two
   * events sharing one, looked identical, so event A's lists survived into event B's brief. Falls
   * back to the URL when the parent passes no key.
   */
  public readonly eventKey = input('');
  /**
   * The brief a composed master should be attached to, empty when there is none yet.
   *
   * Empty does NOT disable compose, and that is deliberate rather than an omission. These routes
   * are project-scoped precisely so the builder can be used before any campaign exists -- the
   * exploratory path -- so refusing to compose without a brief would remove a supported use. What
   * an empty id changes is the OUTCOME, which the template states inline: the lists are created
   * but attached to nothing.
   */
  public readonly briefId = input('');
  /**
   * The brief's existing audience could not be READ back, as distinct from it having none.
   *
   * A failed read left `emailAudience` null, which is byte-identical to a brief that never had
   * one -- and this tab then offered compose, so an outage that hid an existing audience let the
   * operator create a SECOND HubSpot master list for the same brief. Compose is irreversible and
   * not idempotent, so a duplicate is real work to unpick.
   *
   * Gated the same way `suppressionFailed` is: an unverifiable absence is not an absence.
   */
  public readonly audienceReadFailed = input(false);
  /**
   * The brief's existing audience is still being READ.
   *
   * The same unknown as a failed read, for as long as the request takes: the parent opens this tab
   * on restore before the read returns, so a slow read let the operator write a second audience on
   * top of the one about to be revealed.
   */
  public readonly audienceReadPending = input(false);
  /**
   * The saved-audience lookup is switched OFF in this environment (the briefs flag is dark), so
   * the brief's audience cannot be verified at all. Gated like a failure, but not retryable: a retry
   * gets the same answer, so the copy must not offer one.
   */
  public readonly audienceReadUnavailable = input(false);
  /**
   * The send audience the parent already holds for this brief -- restored on reload, or recorded
   * by an earlier compose or attach.
   *
   * Without it a restored brief mounted a fresh builder: both read flags were false once the read
   * answered, `composeAttempted` was false, and compose was offered for a brief that already had a
   * built audience -- minting a second HubSpot master with nothing on screen saying one existed.
   * Compose now blocks on it until the operator explicitly asks to replace it.
   */
  public readonly existingAudience = input<CampaignAudience | null>(null);
  /**
   * The parent's brief-state generation, stamped onto an unattached-compose event at dispatch.
   *
   * A brief-less compose has no brief id to scope its warning by, so after a reset its late reply
   * was filed under the shared brief-less key and shown on the NEXT brief. The parent drops a
   * brief-less event whose scope no longer matches.
   */
  public readonly audienceScope = input(0);
  /**
   * The parent is STAGING a send, or its last stage is unresolved (a draft may still be created) --
   * either way a HubSpot draft may resolve this brief's audience.
   *
   * The other half of `audienceWriteInFlight`. Stage waits for an audience write, and this makes the
   * exclusion two-way: a compose or attach started while the create is on the wire could change
   * which audience that draft resolves to, and the create carries only the brief id.
   */
  public readonly stagingInFlight = input(false);
  /**
   * Why `briefId` is empty, when it is.
   *
   * The parent saves the brief on its own as this tab opens, so an empty id almost never means
   * "the plan was not saved". It means the save is still running, failed, produced a brief that
   * is not approved, or found a brief this session does not own (`'unopened'`). Telling the operator to save the plan on the Plan tab sent them to a step they
   * had already done, with no way to recover.
   */
  public readonly briefState = input<AudienceBriefState>('none');
  /** The parent's conflict-specific recovery for a failed save; replaces the generic failure copy. */
  public readonly briefSaveMessage = input('');

  // === Outputs ===
  /**
   * The composed master was recorded upstream as the brief's built send audience.
   *
   * Emitted with the audience row rather than a list id, so the parent can put it straight on the
   * signal that gates staging. The parent is not asked to re-read anything: the attach happened
   * inside the compose, and this row is the service's own record of it.
   */
  public readonly audienceAttached = output<CampaignAudience>();
  /**
   * The master list was created and NOT attached to a brief.
   *
   * Two different situations reach it -- no brief id was available, and a brief id was sent but
   * the recording failed -- and the parent renders the same reconcile warning for both, because
   * the operator's position is identical: a real HubSpot list exists that the send does not know
   * about. Carries the composed list itself rather than a flattened copy of three of its fields --
   * the parent renders the same name and HubSpot link this tab does, off the same shape.
   */
  public readonly audienceComposeUnattached = output<AudienceComposeUnattachedEvent>();
  /**
   * The operator is done here and wants the Implement tab. Emitted from beside the compose / attach
   * result, which sits at the bottom of a long panel — the parent's step bar is a screen away.
   */
  public readonly continueToEmail = output<void>();
  /** Re-read the brief's saved audience after a read that failed or could not run. */
  public readonly retryAudienceRead = output<void>();
  /**
   * Whether a write to the brief's send audience (compose or attach) is on the wire.
   *
   * The parent gates staging on it. `canStageEmail` read only the recorded audience, so during a
   * re-attach or a replacement compose Stage stayed enabled on the OLD audience -- and the draft it
   * cloned pointed at a list the operator was in the middle of replacing.
   */
  public readonly audienceWriteInFlight = outputFromObservable(
    toObservable(computed(() => this.composeOnWire() || this.attachInFlight())).pipe(distinctUntilChanged())
  );
  /** Save the brief again after the save the parent started on its own failed. */
  public readonly retryBrief = output<void>();

  // === Forms ===
  protected readonly eventUrlControl = new FormControl('', { nonNullable: true });
  /**
   * The url as a signal. Templates must not read `eventUrlControl.value` directly: this app is
   * zoneless, so a keystroke did not re-evaluate it and Generate stayed disabled until the field
   * lost focus (found in the browser test).
   *
   * Writable, not `toSignal(valueChanges)`: the control is reset with `emitEvent: false` on a
   * project or event change, which a valueChanges-fed signal never saw -- the buttons then judged a
   * stale URL. Every reset goes through `resetEventUrl`, which sets both.
   */
  protected readonly eventUrlValue = signal(this.eventUrlControl.value);
  /**
   * Whether the event is settled, so the tab shows it as one line with "Change" instead of asking
   * for it. True when the brief supplied the page or an event was picked or confirmed here; false
   * while the operator is choosing one. Typing in the field does not settle it, or the field
   * would be swapped for the summary on the first keystroke.
   */
  protected readonly eventSettled = signal(false);
  /** The event last picked from the list here, for the summary line's name and dates. */
  protected readonly pickedEvent = signal<CampaignUpcomingEvent | null>(null);
  private readonly upcomingEvents: Signal<readonly CampaignUpcomingEvent[]> = this.initUpcomingEvents();
  protected readonly showEventSummary = computed(() => this.eventSettled() && this.eventUrlValue().trim() !== '');
  /**
   * Whether the typed page can be kept as the event: an http(s) address. Anything else is not a
   * page that can be read, and must never reach the summary line's link.
   */
  protected readonly canUseTypedEvent = computed(() => campaignEventPageKey(this.eventUrlValue()) !== '');
  /**
   * The summary line's link target: the page when it is an http(s) address, else empty and the
   * line shows the text without a link. The scheme is checked here rather than left to Angular's
   * sanitizer, since the value can be typed by the operator.
   */
  protected readonly eventHref = computed(() => (this.canUseTypedEvent() ? this.eventUrlValue().trim() : ''));
  /**
   * What the summary line calls the event: the picked event's name, dates and place; else the
   * brief's own name and dates while the page is still the brief's; else what discovery read.
   * Empty when nothing names it, and the line then shows the page address alone.
   */
  protected readonly eventSummaryTitle = computed(() => {
    const key = campaignEventPageKey(this.eventUrlValue());
    const picked = this.pickedEvent();
    if (picked && campaignEventPageKey(picked.url) === key) {
      return campaignUpcomingEventLabel(picked);
    }
    // The listing knows the dates and place even when the brief does not carry them.
    const listed = findCampaignUpcomingEvent(this.upcomingEvents(), this.eventUrlValue());
    if (listed) {
      return campaignUpcomingEventLabel(listed);
    }
    if (key !== '' && key === campaignEventPageKey(this.initialEventUrl())) {
      return [this.briefEventName().trim(), this.briefEventDates().trim()].filter((part) => part !== '').join(' · ');
    }
    return this.identity()?.eventName || this.plannedEvent()?.eventName || '';
  });
  /**
   * The discovered event's dates as one short range (`Dec 7–9, 2026`). Dates that are not plain
   * days are shown as they came.
   */
  protected readonly identityDates = computed(() => {
    const dates = this.identity()?.eventDates ?? [];
    if (dates.length === 0) {
      return '';
    }
    return campaignUpcomingEventDates({ startDate: dates[0], endDate: dates[dates.length - 1] }) || dates.join(' – ');
  });
  /** The master list name, prefilled from the event once it is known; the operator can edit it. */
  protected readonly masterNameControl = new FormControl('', { nonNullable: true });
  /** "Or use an existing list" — the same typeahead as step 5, available in every mode. */
  protected readonly existingSearchControl = new FormControl('', { nonNullable: true });
  /**
   * Further editions whose current registrants the send suppresses, one per line: a co-located
   * event (OSS Japan beside ELC Asia) registers under its own edition name, and one list cannot
   * select both.
   */
  protected readonly extraEditionsControl = new FormControl('', { nonNullable: true });
  private readonly extraEditionsText = toSignal(this.extraEditionsControl.valueChanges, { initialValue: '' });
  /** The further editions sent as `currentRegistrantsEvents`: trimmed, with a year, not the main edition, no repeats. */
  protected readonly extraRegistrantsEvents = computed(() => {
    const main = this.registrantsEvent();
    const seen = new Set<string>();
    return this.extraEditionsText()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && line !== main && AUDIENCE_EDITION_YEAR_PATTERN.test(line) && line.length <= AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH)
      .filter((line) => !seen.has(line) && seen.add(line) !== undefined);
  });
  /** Lines typed under further editions that are too long to send: refused, not silently dropped. */
  protected readonly extraEditionsTooLong = computed(() =>
    this.extraEditionsText()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH)
  );
  protected readonly maxEditionLength = AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH;
  protected readonly maxExtraEditions = AUDIENCE_REGISTRANTS_EVENTS_MAX;
  /** More further editions than one write accepts. */
  protected readonly extraEditionsOverLimit = computed(() => this.extraRegistrantsEvents().length > AUDIENCE_REGISTRANTS_EVENTS_MAX);
  /** Whether the further editions field holds something a write would refuse or drop; compose and attach wait for it. */
  protected readonly extraEditionsInvalid = computed(() => this.extraEditionsTooLong().length > 0 || this.extraEditionsOverLimit());
  /**
   * The further editions the recorded write sent, and the ids of the lists upstream found or
   * created for them (the returned ids that were neither sent nor the standing list). They have no
   * grid row, so `selectionAttached` compares them by edition, not by id.
   */
  private readonly writtenExtraEditions = signal<{ key: string; ids: ReadonlySet<string>; heldRegistrants: boolean } | null>(null);
  /** Lines typed under further editions that carry no year, so they would select nobody. */
  protected readonly extraEditionsWithoutYear = computed(() =>
    this.extraEditionsText()
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !AUDIENCE_EDITION_YEAR_PATTERN.test(line))
  );
  /** The Exclusions step's own list search: any HubSpot list can be suppressed by hand. */
  protected readonly excludeSearchControl = new FormControl('', { nonNullable: true });
  protected readonly excludeSearching = signal(false);
  protected readonly excludeSearchResults = signal<readonly AudienceListSearchResult[]>([]);
  private excludeSearchSeq = 0;
  /** Each exclude-search result with its button state: already suppressed, already in the send, or offered. */
  protected readonly excludeSearchRows = computed(() => {
    const suppressed = this.manuallyExcludedIds();
    const included = this.includedIds();
    return this.excludeSearchResults().map((list) => {
      let label = 'Suppress';
      if (suppressed.has(list.listId)) {
        label = 'Suppressed';
      } else if (included.has(list.listId)) {
        label = 'In send list';
      }
      return { list, label, taken: label !== 'Suppress' };
    });
  });
  /** Whether the draft waiting on a start-over confirmation is the visitors-only one. */
  private pendingVisitorsOnly = false;
  /** The picked event waiting on a start-over confirmation. */
  protected readonly pendingPick = signal<CampaignUpcomingEvent | null>(null);
  protected readonly modeOptions = AUDIENCE_BUILD_MODES;

  // === Constants ===
  protected readonly unionExactCap = AUDIENCE_UNION_EXACT_CAP;

  // === State: discovery ===
  protected readonly discovering = signal(false);
  protected readonly discoveryError = signal<string | null>(null);
  protected readonly progressMessage = signal<string | null>(null);
  protected readonly inspected = signal<number | null>(null);
  protected readonly identity = signal<AudienceDiscoveredEvent | null>(null);
  /** The custom builder's current preset, set by a missing-signal "Create list". */
  protected readonly customPreset = signal<AudienceCustomPreset | null>(null);
  /** True while the custom builder is creating a list: a preset would reset it mid-create. */
  protected readonly customCreating = signal(false);
  /** Whether the custom builder's criteria form is open: work the tab cannot otherwise see. */
  protected readonly customEditing = signal(false);
  /** Bumped by every run reset so the custom builder starts over with it. */
  protected readonly customResetKey = signal(0);
  /**
   * A Discover or event-page draft that would start the tab over, waiting for the operator to
   * confirm. Both used to reset silently: Discover wiped hand-built work, and a draft from a
   * different event page mixed its event with the lists discovered for another.
   */
  protected readonly pendingStartOver = signal<AudienceStartOverAction | null>(null);
  /**
   * The two ways to set the audience. Build: describe a new list, or draft one from the event page
   * (both fill the same custom builder). Reuse: discover and use the lists that already exist.
   */
  protected readonly mode = signal<AudienceBuildMode>('build');
  /** Whether the Exclude / Review steps apply: a discovery ran, or a list was chosen any other way. */
  protected readonly showSelection = computed(() => this.hasDiscovered() || this.inclusion().size > 0);
  private readonly existingQuery = toSignal(this.existingSearchControl.valueChanges, { initialValue: '' });
  /** Results are shown under the existing-list box only while it holds a query. */
  protected readonly existingSearchActive = computed(() => this.existingQuery().trim().length > 0);
  protected readonly discoveredLists = signal<readonly AudienceDiscoveredList[]>([]);
  protected readonly missingSignals = signal<readonly AudienceSignal[]>([]);
  /** Lists discovery found but did not offer for inclusion (suppressions, masters, test lists). */
  protected readonly hiddenCount = signal(0);
  /** The event an Event Audience was planned from, for QA when discovery has not run. */
  protected readonly plannedEvent = signal<AudienceDiscoveredEvent | null>(null);

  /**
   * The event name the custom builder labels a list with when the operator fills criteria by hand.
   * Discovery's identity first, then the event-page plan, then the brief's own event name -- before,
   * a hand-filled list had no label at all unless Discover had run, although the brief already
   * named the event.
   */
  protected readonly builderEventName = computed(() => this.identity()?.eventName || this.plannedEvent()?.eventName || this.briefEventName().trim());
  /**
   * The event QA checks "this edition's registrants" against, with its year: edition names carry
   * one, and QA cannot run that check on a name without it. Discovery first, then an event plan.
   */
  protected readonly qaEventName = computed(() => {
    const briefName = this.briefEventName().trim();
    const event = this.identity() ?? this.plannedEvent() ?? (briefName ? { eventName: briefName, brandShort: '', eventDates: [] } : null);
    if (!event) {
      return '';
    }
    // Discovery can return no dates (a past event's page), so the brief's own dates are a
    // fallback -- only for the brief's event, never for a different one being explored.
    const sameEvent = this.briefEventName().trim().toLowerCase() === event.eventName.trim().toLowerCase();
    return withEventYear(event.eventName, sameEvent ? [...event.eventDates, this.briefEventDates()] : event.eventDates);
  });
  /**
   * The edition whose current registrants the send suppresses, or '' when its year is unknown:
   * the registration event records the edition WITH its year, so a name without one would build a
   * list that matches nobody.
   */
  protected readonly registrantsEdition = computed(() => {
    const name = this.qaEventName();
    return AUDIENCE_EDITION_YEAR_PATTERN.test(name) && name.length <= AUDIENCE_REGISTRANTS_EVENT_MAX_LENGTH ? name : '';
  });
  /** `<YYQN> - <event with year>` for the master list name field, or '' while no event is known. */
  protected readonly derivedMasterName = computed(() => {
    const name = this.qaEventName();
    if (name === '') {
      return '';
    }
    const event = this.identity() ?? this.plannedEvent();
    return [audienceQuarterCode([...(event?.eventDates ?? []), this.briefEventDates()]), name].filter((part) => part !== '').join(' - ');
  });
  /**
   * The edition the loaded suppression rows were requested for. The registrants row describes this
   * edition, so attach and compose send it rather than whatever the edition is by the time of the
   * click.
   */
  private readonly loadedRegistrantsEdition = signal('');
  /**
   * Whether a compose-partial's suppression is the project's shared standard list: that one is
   * reused by every email, so the banner must never call it an orphan to delete.
   */
  protected readonly partialSuppressionShared = computed(() => {
    const suppression = this.composePartial()?.suppression;
    if (!suppression) {
      return false;
    }
    // By id when the standing list is known; the name prefix (campaign-service's
    // `StandardSuppressionName`) only as a fallback for a portal whose standing list is not loaded.
    const standingId = this.standardList()?.listId;
    return (
      (standingId !== undefined && suppression.listId === standingId) || (suppression.name?.startsWith(AUDIENCE_STANDARD_SUPPRESSION_NAME_PREFIX) ?? false)
    );
  });
  /** Capabilities have answered; until then the tab is locked but says it is checking. */
  protected readonly capabilitiesKnown = computed(() => this.capabilities() !== null || this.capabilitiesFailed());
  protected readonly hasDiscovered = signal(false);
  /** The URL the current discovery ran for, so an edited field is compared by what it discovered. */
  private readonly discoveredEventUrl = signal('');
  /**
   * The page the lists on screen were discovered for, when the event URL field now names a
   * different one; '' otherwise. Opening "Use existing lists" does not run discovery again for an
   * edited URL (that would start the operator's work over), so the reuse panel has to say whose
   * lists it is showing: attaching them would otherwise put one event's lists on another's brief.
   */
  protected readonly staleDiscoveryUrl = computed(() => {
    const discovered = this.discoveredEventUrl();
    const typed = this.eventUrlValue().trim();
    return this.hasDiscovered() && discovered !== '' && typed !== '' && typed !== discovered ? discovered : '';
  });

  // === State: reuse ===
  protected readonly reuseLoading = signal(false);
  protected readonly lastSentEmails = signal<readonly AudienceLastSentEmail[]>([]);
  protected readonly existingMasterLists = signal<readonly AudienceMasterListBrief[]>([]);
  /** Masters this panel composed but could not record. See `rememberComposedMaster`. */
  private readonly composedMasterLists = signal<readonly AudienceMasterListBrief[]>([]);
  /**
   * What the reuse grid shows: this panel's own composed masters first, then the fetched ones, with
   * a fetched row winning on a shared id because it carries the portal's current size.
   */
  protected readonly reuseMasterLists = computed<readonly AudienceMasterListBrief[]>(() => {
    const fetched = this.existingMasterLists();
    const known = new Set(fetched.map((list) => list.listId));
    return [...this.composedMasterLists().filter((list) => !known.has(list.listId)), ...fetched];
  });

  // === State: suppression ===
  protected readonly suppressionLoading = signal(false);
  protected readonly suppressionLists = signal<readonly AudienceSuppressionList[]>([]);
  /**
   * The project's standing standard suppression list, null until it exists. An attach or compose
   * that applies every resolved standard row creates it when it is null, and reuses it otherwise.
   */
  protected readonly standardList = signal<AudienceComposedList | null>(null);
  /**
   * A reload asked for while a load was already on the wire. Skipping it lost the reload after an
   * attach or compose created a list, so the row kept its empty id; it runs when that load settles.
   */
  private suppressionReloadPending = false;
  /**
   * The rows of the last load that SUCCEEDED. A failed load empties `suppressionLists`, so the next
   * successful one is reconciled against these: a ticked registrants row it no longer carries must
   * still be found, or its old id goes up as a plain exclusion.
   */
  private lastLoadedSuppressionLists: readonly AudienceSuppressionList[] = [];
  /** The event page the last Build-tab draft was planned from; '' when none. */
  private readonly draftedEventUrl = signal('');
  /**
   * The resolved standard row ids from the last load that SUCCEEDED. A recorded write's standing
   * list is read back as these; a failed post-write reload empties `suppressionLists`, and mapping
   * the standing id through the empty current rows made the recorded audience stop matching.
   */
  private readonly recordedStandardIds = signal<readonly string[]>([]);
  /**
   * True when the suppression fetch FAILED, as distinct from a portal that has no suppression
   * lists. The two produced identical DOM before this existed -- an empty array renders the grid's
   * "No suppression lists resolved yet" arm either way -- so a transport failure read as a
   * verified absence and `canCompose` let the operator write a real list with no regulatory
   * exclusions. The service deliberately returns unresolved rows with an empty `ListID` rather
   * than dropping them for exactly this reason; a failed request bypassed that care entirely.
   */
  protected readonly suppressionFailed = signal(false);
  /**
   * Which discovery run the in-flight requests belong to.
   *
   * Every request here is scoped only to component DESTRUCTION (`takeUntilDestroyed`), not to
   * the run that launched it. Clearing state in `resetRunState` therefore does not stop event
   * A's replies from landing: a late preview count, compose banner, or suppression list writes
   * itself over event B's screen — including a "Master list created" state the operator never
   * triggered for this event.
   *
   * Incremented on every new run; each response checks the generation it was issued under and
   * discards itself if the run has moved on. A counter rather than `switchMap` because the
   * responses write to several independent signals and the cancellation must cover all of
   * them uniformly, including the reuse/suppression batch that a later run re-issues.
   */
  /**
   * True when the capabilities request itself FAILED, as opposed to answering "not configured".
   * Both fail closed — every write stays disabled either way — but they need different copy:
   * one is an administrator task, the other is "try again".
   */
  protected readonly capabilitiesFailed = signal(false);

  private runGeneration = 0;
  /**
   * `runGeneration` orders runs; these order requests WITHIN a run. A typeahead fires one request
   * per keystroke and a preview one per click, so two can be in flight against the same run — the
   * generation guard cannot separate them and a slow first reply would overwrite a fast second.
   */
  private searchSeq = 0;
  private existingSearchSeq = 0;
  /** Bumped per opt-in lookup, so a superseded one's reply is dropped. */
  private optInSeq = 0;
  /** The opt-in lookup's discovery stream, cancelled when a newer lookup or a run reset replaces it. */
  private optInSubscription: Subscription | null = null;
  /**
   * What the draft's opt-in lookup learned about its event page. The lookup is a full discovery of
   * that page, of which the Build view shows only the opt-in lists; kept, "Use existing lists" can
   * show the rest without scanning the same page a second time. Cleared with the run.
   */
  private draftDiscovery: { url: string; identity: AudienceDiscoveredEvent; result: AudienceDiscoveryResult } | null = null;
  /** The brand|event the no-discovery suppression rows were loaded for; '' is portfolio-wide. */
  private suppressionScope = '';
  /**
   * Every suppression row key loaded in this run. A rescope pre-ticks only rows NOT in here, so a
   * row the operator unticked stays unticked -- even when a failed reload cleared the rows between.
   */
  private readonly loadedSuppressionKeys = new Set<string>();
  /** Bumped per preset so choosing the same signal twice re-applies it. */
  private customPresetVersion = 0;
  /**
   * The survey stage and source text the audience draft was last applied for.
   *
   * Applying a draft starts the custom builder over, so it must happen once per distinct pair and
   * not on every tick: without this, leaving the tab and coming back re-emitted the same pair and
   * wiped criteria the operator had edited by hand.
   */
  private lastSurveyAudienceKey = '';
  /** The survey redraft `pendingStartOver === 'survey'` is asking about; applied only on confirm. */
  protected readonly pendingSurveyRedraft = signal<AudienceSurveyRedraft | null>(null);
  /**
   * The list-name spellings still to try after the one in the use-existing search, and the query they follow on from.
   *
   * A portal names its house list one of several ways, so a draft searches each spelling in turn until one finds a list.
   * Tied to the query it was set for: once the operator types their own, the remaining spellings are dropped.
   */
  private existingSearchFallbacks: { query: string; rest: readonly string[] } | null = null;
  private previewSeq = 0;
  private suppressionCountSeq = 0;
  /**
   * Whether a compose has been ATTEMPTED for this run, regardless of how it ended.
   *
   * Gating on composeResult/composePartial was not enough: an ordinary failure leaves both
   * null, so the same non-idempotent write re-enabled immediately. That matters most for the
   * case upstream reports as a plain 500 — an UNCONFIRMED HubSpot mutation, whose own message
   * says to check the portal before retrying, because a list may already exist. Clicking again
   * is exactly how the duplicate gets created. Cleared only by resetRunState.
   */
  protected readonly composeAttempted = signal(false);
  /** The event url a compose was attempted for, so re-discovering it cannot clear the latch. */
  private readonly composedEventUrl = signal('');
  /** Per-section reuse fetch failures — see AudienceLastSentComponent for why these are separate. */
  protected readonly mastersFailed = signal(false);
  /**
   * Separate from `reuseLoading`, which the last-sent request owns. The two run independently,
   * so clearing one shared flag when last-sent returned made the master section claim "no
   * master list has been built for this event yet" while its own request was still in flight —
   * indefinitely, if that request stalled.
   */
  protected readonly mastersLoading = signal(false);
  protected readonly emailsFailed = signal(false);

  // === State: manual search ===
  protected readonly searching = signal(false);
  protected readonly searchResults = signal<readonly AudienceListSearchResult[]>([]);
  /** The "use an existing list" box's own results: sharing Fill gaps' state showed one box the other's query. */
  protected readonly existingSearching = signal(false);
  protected readonly existingSearchResults = signal<readonly AudienceListSearchResult[]>([]);

  // === State: selection (id -> display name) ===
  private readonly inclusion = signal<ReadonlyMap<string, string>>(new Map());
  /**
   * Ticked suppression rows, keyed by the row KEY and holding its resolved list id. Several
   * standard terms can resolve to the same HubSpot list, so the key is the selection identity —
   * keying this by list id made those rows tick and untick as one. The ids are de-duplicated
   * where they are actually used (`excludeIds`), not where they are stored.
   */
  private readonly suppression = signal<ReadonlyMap<string, string>>(new Map());
  /**
   * Lists the operator marked as EXCLUSIONS from steps 2, 4 or 5 (list id -> name): their contacts
   * are kept off the send, exactly like a ticked suppression row. Kept apart from `suppression`
   * because that map is keyed by grid row and these lists have no row there.
   *
   * Mutually exclusive with `inclusion`: marking a list one way removes it from the other, so a list
   * can never be both included and excluded through these controls.
   */
  private readonly exclusion = signal<ReadonlyMap<string, string>>(new Map());
  /**
   * Whether this run's suppression rows have been pre-ticked yet. Seeded once per discovery run so a
   * row the operator unticked does not tick itself again on a later reload of the same run.
   */
  private readonly suppressionSeeded = signal(false);
  /**
   * Whether the operator has ticked or unticked the current-registrants row themselves this run. Until
   * they do, its tick follows the send's stage (see `followStageForRegistrantsSuppression`).
   */
  private registrantsSuppressionTouched = false;

  // === State: preview & compose ===
  protected readonly previewing = signal(false);
  protected readonly previewCount = signal<AudiencePreviewCount | null>(null);
  /** The exact suppression count, tagged with the exclusion selection it was computed for. */
  protected readonly suppressionCountResult = signal<{ key: string; count: AudiencePreviewCount } | null>(null);
  protected readonly suppressionCounting = signal(false);
  protected readonly suppressionCountError = signal<string | null>(null);
  protected readonly previewError = signal<string | null>(null);
  protected readonly composing = signal(false);
  protected readonly composeResult = signal<AudienceComposeMasterResult | null>(null);
  /** The composed master's id, handed to QA as its suggested target. Empty until a compose succeeds. */
  protected readonly composedMasterListId = computed(() => this.composeResult()?.master.listId ?? '');
  /**
   * The list the Quality check starts from: the one this email sends to, whether it was composed or
   * attached directly. Offering only the composed master left the field empty after the common
   * path, "Use these lists for this email", which composes nothing.
   */
  protected readonly qaListRef = computed(() => this.attachedListId() ?? this.composedMasterListId() ?? this.restoredMasterListId());
  /** The master of an audience restored with the brief, when it is built and this panel wrote nothing newer. */
  protected readonly restoredMasterListId = computed(() => {
    const existing = this.existingAudience();
    return existing !== null && existing.status === 'built' && existing.platformMasterListId ? existing.platformMasterListId : null;
  });
  protected readonly composePartial = signal<AudienceComposeMasterPartial | null>(null);
  /** What the last compose expected to create, so its result can say what it actually created. */
  private readonly composeDispatch = signal<AudienceWriteDispatchContext | null>(null);
  protected readonly composeError = signal<string | null>(null);

  // === Attach existing lists (no compose) ===
  /** The send / master list id an attach is in flight for; null when idle. */
  protected readonly attachingId = signal<string | null>(null);
  protected readonly attachResult = signal<AudienceAttachExistingResult | null>(null);
  /** What the last attach expected to create, so its result can say what it actually created. */
  private readonly attachDispatch = signal<AudienceWriteDispatchContext | null>(null);
  /**
   * The compose request the operator opened a confirmation for, as `writeRequestKey`; null when
   * none is open. Stored as the request rather than a flag so ANY change to what compose would send
   * -- a tick, a reload filling an id, a new edition -- withdraws the confirmation by itself.
   */
  private readonly composeConfirmedFor = signal<string | null>(null);
  /**
   * The same, for an attach that will create a list in HubSpot: `writeRequestKey|target`, where the
   * target is `selection`, `master:<id>` or `send:<id>`, so a confirmation names one attach only.
   */
  private readonly attachConfirmedFor = signal<string | null>(null);
  /** The step-4 reuse attach that confirmation is for; null for the step-6 selection. */
  private readonly pendingReuseAttach = signal<AudiencePendingReuseAttach | null>(null);
  /** The "combine into a master list" disclosure is open. Direct use is the default action. */
  protected readonly composeOpen = signal(false);
  /**
   * An event-page draft is in the builder, and the list it produced (created, or an existing one
   * reused in its place) once it has one. The draft's opt-in lists join Include only beside that
   * list, and only while it is still included (see `addPendingOptIns`).
   */
  private readonly eventDraftActive = signal(false);
  private readonly draftListId = signal<string | null>(null);
  /** Opt-in lists the operator took out after the draft added them; a re-draft of the page offers them instead. */
  private readonly optInsDeclined = new Set<string>();
  /**
   * The active draft's opt-in lookup has not settled. Attach and compose wait for it: either would
   * otherwise record the drafted list alone, and a compose then locked the opt-ins out for good.
   */
  protected readonly optInsSettling = computed(() => this.eventDraftActive() && this.optIns().status === 'loading');
  /** The existing opt-in lists an event draft joins to Include. See `lookUpOptIns`. */
  protected readonly optIns = signal<AudienceOptInLookup>(AUDIENCE_OPT_IN_LOOKUP_EMPTY);
  /**
   * The opt-in lookup as shown: an auto-added list the operator has since removed or excluded is
   * no longer "Added to Include", and is offered again instead.
   */
  protected readonly optInView = computed(() => {
    const lookup = this.optIns();
    const included = this.inclusion();
    const added = lookup.added.filter((list) => included.has(list.listId));
    const removed = lookup.added.filter((list) => !included.has(list.listId));
    // A locked selection (a compose ran) will never take the held picks: they are offered, not
    // shown as joining Include once the drafted list exists.
    if (this.selectionLocked()) {
      return { ...lookup, added, pending: [], others: [...removed, ...lookup.pending, ...lookup.others] };
    }
    return { ...lookup, added, others: [...removed, ...lookup.others] };
  });
  /**
   * The exclusion ids the last attach actually SENT, so a prior send is matched on its whole
   * selection rather than on its master list id.
   */

  /**
   * Which of the two audience writes recorded LAST.
   *
   * `attachedListId` preferred the attach result unconditionally, so attaching and then
   * composing showed the attached list while the brief recorded the composed one. The writes
   * are serialized, so exactly one is in flight at a time and "last" is unambiguous.
   */
  private readonly lastWriteWasAttach = signal<boolean>(false);
  protected readonly attachError = signal<string | null>(null);
  /**
   * A compose or attach refused 409 because a HubSpot list squats the name of a list it must find
   * or create (the standing standard list, or the edition's current registrants). A plain retry
   * gets the same 409, so both writes stay blocked until the operator says the list was renamed or
   * removed in HubSpot. Nothing was sent to: upstream resolves these lists before the master.
   */
  protected readonly listNameConflict = signal<AudienceListNameConflict | null>(null);
  /**
   * An attach is on the wire, from dispatch until its reply SETTLES -- whatever brief is on screen.
   *
   * Separate from `attachingId`, which is the spinner and is cleared on a brief switch so the new
   * brief does not show the old one's. Gating writes on the spinner released the guard while the
   * request was still running: switch A -> B -> A and a second attach for A could start, and if its
   * reply landed first the older one then overwrote the record with the earlier selection. Writes
   * are serialized on this instead, so there is never a second reply to arrive out of order.
   *
   * Released ONLY when the request settles (a `finalize` on the request itself), never by a reset:
   * a reset discards the reply, but the request is still being recorded upstream, and releasing
   * early let a context switch A -> B -> A start a second write against the first.
   */
  protected readonly attachInFlight = signal(false);
  /**
   * A compose request is on the wire, from dispatch until it settles -- unlike `composing`, which a
   * reset clears so the new context's UI is not stuck on a spinner.
   *
   * The HubSpot lists are still being created after a reset abandons the reply, so writes and
   * staging are held on THIS. Releasing the hold with `composing` let Stage unlock mid-compose and
   * clone a draft against the audience that compose was about to replace.
   */
  protected readonly composeOnWire = signal(false);
  /** The brief a compose was dispatched with, so its `recorded` result is not read as another brief's. */
  protected readonly composeBriefId = signal('');
  /** The parent's `audienceScope` at the last compose's dispatch -- which SEND it belonged to. */
  private readonly composeScope = signal(0);
  /**
   * Whether the last compose belonged to a different send than the one on screen.
   *
   * A compose WITH a brief is identified by that brief: re-proceeding from Plan resets the parent
   * (bumping its generation) yet resolves the same brief, and its recorded list is still this
   * email's. A compose with NO brief has only the generation: the plan save that follows fills
   * `briefId` for the same send, so comparing ids read that as another email and hid the recovery
   * this send still needs.
   */
  protected readonly composeForOtherSend = computed(() =>
    this.composeBriefId() !== '' ? this.composeBriefId() !== this.briefId() : this.composeScope() !== this.audienceScope()
  );

  /**
   * The confirmed master the last compose created and could NOT record, from either outcome that
   * leaves one: an unrecorded success, or a 502 partial whose attach failed after both lists
   * existed. Set in the one place both report it (`unattached` in `onComposeMaster`), so a new
   * outcome cannot be added that the recovery copy forgets -- reading `composeResult` alone missed
   * the partial, whose master IS in the reuse grid.
   */
  private readonly looseComposedMaster = signal<AudienceComposedList | null>(null);

  /** This send's compose left a master it could not record -- the loose list to reuse. */
  protected readonly looseComposeForThisSend = computed(() => this.looseComposedMaster() !== null && !this.composeForOtherSend());
  /**
   * Names for suppression lists added by "Copy selection" that are not rows of the standard
   * suppression grid. The suppression map stores key -> list id only, and the grid supplies names
   * for its own keys; these keys (`copied:<id>`) have no row there.
   */
  private readonly copiedSuppressionNames = signal<ReadonlyMap<string, string>>(new Map());
  /**
   * Set when a project switch abandoned a compose that was already running. The lists may exist
   * in the portal with nothing on screen naming them, so the next compose could duplicate them —
   * the operator has to be told to check HubSpot before trying again.
   */
  protected readonly composeStranded = signal(false);

  /**
   * Dismissed by the OPERATOR, never by a reset.
   *
   * A discovery cannot reconcile an abandoned HubSpot write, so clearing this warning on the
   * next run let it be dismissed implicitly — the operator could return to the original project
   * and compose duplicates having never seen it. It names the project it belongs to so it stays
   * meaningful after a switch, and only an explicit acknowledgement removes it.
   */
  protected readonly strandedProject = signal('');

  // === Computed Signals ===
  /**
   * Capabilities, fetched once per PROJECT once the tab is first shown for it.
   *
   * Previously `take(1)`, on the reasoning that the answer "cannot change within a session".
   * That holds for a tab switch — the panel is never destroyed, so a plain `switchMap` would
   * re-request needlessly — but NOT for a project switch: the campaigns component stays mounted
   * across `activeFoundationSlug` changes, so the first project's answer was cached forever and
   * the second project inherited it. A portal with no HubSpot connection then presented as
   * configured, and every write went to the new slug carrying the old portal's state.
   *
   * Keyed on the slug instead: `distinctUntilChanged` keeps the tab-switch economy (the slug
   * does not change when you leave and return) while a real project change refetches.
   */
  protected readonly capabilities = toSignal(
    combineLatest([toObservable(this.active), toObservable(this.projectSlug)]).pipe(
      filter(([active]) => active),
      map(([, slug]) => slug),
      distinctUntilChanged(),
      // Catch INSIDE the inner request, not on the outer pipe. An outer catchError emits its
      // fallback and COMPLETES the slug stream, so one failed capabilities call would leave the
      // tab degraded for the rest of the session — no later project switch could refetch. This
      // was introduced converting away from `take(1)`, where completing was the intent.
      // `startWith(null)` per slug: switchMap starts the new request, but toSignal keeps the
      // PREVIOUS project's value until the new one emits — so a project that answered
      // `hubspotConfigured: true` left every control enabled for the next project while it was
      // still unverified. Emitting null first makes the gap explicitly unknown, which
      // `degraded` already treats as closed.
      switchMap((slug) =>
        this.campaignService.getAudienceCapabilities(slug).pipe(
          // `tap` BEFORE `catchError`: it runs only on the success path. After it, it would
          // also run on the value catchError emits and immediately clear the flag that arm
          // had just set.
          // Cleared here AND on the switch below: `startWith(null)` makes the new project
          // `degraded` immediately, but this tap only runs once the new request settles — so an
          // outage on A kept the "could not be reached" banner up over B for the whole pending
          // window, including when B is merely unconfigured.
          tap(() => this.capabilitiesFailed.set(false)),
          catchError(() => {
            // Fail CLOSED, but do not claim to know WHY. A failed capabilities call can be a
            // gateway or campaign-service outage just as easily as an unconfigured portal;
            // reporting the latter sends the operator to fix credentials that are fine.
            this.capabilitiesFailed.set(true);
            return of<AudienceBuilderCapabilities>({ hubspotConfigured: false });
          }),
          startWith(null)
        )
      )
    ),
    { initialValue: null }
  );

  /** True when HubSpot credentials are absent — every write action is disabled and a banner shows. */
  /**
   * True whenever the portal is not KNOWN to be usable — which includes "not yet answered".
   *
   * `toSignal` starts at null and keeps project A's value while project B's request is in
   * flight, and `?.hubspotConfigured === false` read both as "fine". Writes were therefore
   * enabled before the first capability check returned — indefinitely if it stalled — and
   * briefly against a new project that may have no HubSpot connection at all. Only an explicit
   * `true` for the CURRENT project opens the panel.
   */
  protected readonly degraded = computed(() => this.capabilities()?.hubspotConfigured !== true);

  /**
   * Upstream's reason the connection is unusable, when it sends one. Preferred over the generic
   * "no credentials configured" copy: that sentence is only true for one of the two states
   * `hubspotConfigured: false` covers, and it sends an administrator to fix credentials that
   * may already exist.
   */
  /**
   * Selection controls are locked once a compose starts, not only when degraded. Compose
   * snapshots the list ids at request time, so a selection edited during or after the write
   * leaves the page implying that the rows now shown produced the master — when it was built
   * from an earlier set. `composeAttempted` (not `composing`) because the mismatch outlives the
   * request: the result banner is still on screen afterwards.
   */
  protected readonly selectionLocked = computed(() => this.degraded() || this.composeAttempted());

  /**
   * The event url a compose was attempted for, exposed so the template can disable Discover on a
   * re-run of it. A disabled button is better than a silent no-op: the refusal is visible, and
   * the composed result and its HubSpot link stay on screen beside it rather than being wiped.
   */
  protected readonly composedFor = this.composedEventUrl.asReadonly();

  protected readonly degradedDetail = computed(() => this.capabilities()?.detail?.trim() || null);

  // === State: what the selected lists mean ===
  /**
   * Plain-English descriptions of the selected lists' rules, by list id, as campaign-service
   * rendered them from HubSpot. Kept across selection changes, so unticking and re-ticking a list
   * costs nothing; cleared with the run state, because list ids are portal-scoped.
   */
  private readonly listDescriptions = signal<ReadonlyMap<string, AudienceListDescription>>(new Map());
  protected readonly describing = signal(false);
  protected readonly describeError = signal<string | null>(null);
  /** Re-runs the describe pipeline when the ids alone have not changed: a retry, or a batch past the per-request cap. */
  private readonly describeTick = signal(0);

  protected readonly inclusionIds = computed<ReadonlySet<string>>(() => new Set(this.inclusion().keys()));
  /** Ticked row KEYS — what the suppression grid checks against. */
  protected readonly suppressionKeys = computed<ReadonlySet<string>>(() => new Set(this.suppression().keys()));

  /**
   * The resolved list ids behind those rows, de-duplicated. A ticked current-registrants row whose
   * list does not exist yet holds '' and is sent as `currentRegistrantsEvent` instead.
   */
  protected readonly suppressionListIds = computed<ReadonlySet<string>>(() => new Set([...this.suppression().values()].filter((id) => id !== '')));

  /**
   * The edition whose current-registrants list attach or compose must CREATE: set only while that
   * row is ticked and its list does not exist yet. An existing list is ticked by id like any row.
   */
  protected readonly registrantsToCreate = computed(() => {
    const row = this.registrantsRow();
    return row !== null && row.willCreate === true && row.listId === '' ? this.loadedRegistrantsEdition() : '';
  });

  /** The ticked current-registrants row, existing or still to be created; null while unticked. */
  private readonly registrantsRow = computed(() => {
    const row = this.suppressionLists().find((list) => list.category === 'current_registrants');
    return row !== undefined && this.suppression().has(row.key) ? row : null;
  });

  /**
   * The edition sent as `currentRegistrantsEvent` whenever the registrants row is ticked -- an
   * existing list as much as one still to be created. Upstream checks that a reused registrants
   * list is the right kind and selects this edition; sending its id as a plain suppression id
   * skipped those checks.
   */
  protected readonly registrantsEvent = computed(() => (this.registrantsRow() === null ? '' : this.loadedRegistrantsEdition()));

  /** The existing registrants list id, which goes up as the edition rather than as a plain id. */
  protected readonly registrantsSentId = computed(() => {
    const row = this.registrantsRow();
    return this.registrantsEvent() !== '' && row !== null ? row.listId : '';
  });

  /** Ids of the resolved standard rows: what the project's standing standard list stands for. */
  private readonly standardRowIds = computed(() =>
    this.suppressionLists()
      .filter((list) => list.category === 'standard' && list.listId !== '')
      .map((list) => list.listId)
  );

  /**
   * Every resolved standard row is excluded, so upstream applies them through the standing list
   * (creating it when `standardList` is null) rather than one by one.
   */
  protected readonly standardApplied = computed(() => {
    const ids = this.standardRowIds();
    const excluded = new Set(this.excludeIds());
    return ids.length > 0 && ids.every((id) => excluded.has(id));
  });

  /** The next attach or compose creates the standing standard list: it applies and does not exist yet. */
  protected readonly standingWillCreate = computed(() => this.standardApplied() && this.standardList() === null);

  /**
   * The lists the next attach or compose CREATES in HubSpot, by name: the standing standard list
   * on first use, and the edition's current-registrants list while it does not exist yet.
   */
  protected readonly writeCreates = computed<readonly string[]>(() => this.createsFor([]));

  /** `writeCreates` as one phrase, for the confirmations. */
  protected readonly writeCreatesText = computed(() => this.writeCreates().join(' and '));

  /** What a direct attach does in HubSpot, for the line under "Use selected lists". */
  protected readonly directUseNote = computed(() => {
    const created = this.writeCreates();
    if (created.length > 0) {
      return `Also creates ${created.join(' and ')} in HubSpot, so it asks first.`;
    }
    return this.standardApplied()
      ? 'Nothing new is created in HubSpot; the shared standard suppression list is reused (refreshed if the standard lists changed).'
      : 'Nothing new is created in HubSpot.';
  });

  /** Everything an attach or compose would send, so a confirmation is tied to exactly that request. */
  private readonly writeRequestKey = computed(() =>
    JSON.stringify([
      // The target too: an email-stage switch keeps the selection, and a confirmation opened for one
      // email must not dispatch against the next.
      this.projectSlug(),
      this.briefId(),
      this.audienceScope(),
      [...this.inclusion().keys()].sort(),
      [...this.sentExcludeIds()].sort(),
      this.registrantsEvent(),
      this.extraRegistrantsEvents(),
      this.writeCreates(),
    ])
  );

  /** The compose confirmation is open, and still describes what compose would send. */
  protected readonly composeConfirming = computed(() => this.composeConfirmedFor() !== null && this.composeConfirmedFor() === this.writeRequestKey());

  /** The direct-attach confirmation is open, and still describes what the attach would send. */
  protected readonly attachConfirming = computed(() => this.attachConfirmedFor() === this.attachKey('selection'));

  /** The step-4 reuse attach awaiting confirmation, while it still describes what would be sent. */
  protected readonly reuseAttachConfirming = computed<AudiencePendingReuseAttach | null>(() => {
    const pending = this.pendingReuseAttach();
    return pending !== null && this.attachConfirmedFor() === this.attachKey(`${pending.kind}:${pending.id}|${pending.creates}`) ? pending : null;
  });

  /**
   * Whether the selection ON SCREEN is the one recorded as this email's audience. An attach leaves
   * the grids editable, so "an attach succeeded" is not "this is attached": after adding a list the
   * bar still read "Attached to this email" and hid "Review and attach".
   */
  protected readonly selectionAttached = computed(() => {
    const listId = this.attachedListId();
    if (listId === null) {
      return false;
    }
    const same = (a: Iterable<string>, b: ReadonlySet<string>): boolean => {
      const set = new Set(a);
      return set.size === b.size && [...set].every((id) => b.has(id));
    };
    const included = new Set(this.inclusion().keys());
    // The standing list and the standard rows it stands for are the same exclusion: both sides are
    // compared in row terms, as `AudienceLastSentComponent.emailRows` does, or a copied past send's
    // standing-list id beside a ticked standard row reads as a change after attaching it.
    const expansion = this.standingExpansion();
    const rows = (ids: Iterable<string>): string[] => [...ids].flatMap((id) => (expansion !== null && id === expansion.listId ? expansion.rowIds : [id]));
    // As `attachedMasterId` compares: a registrants list still to be created is a change too.
    const excluded = new Set(rows(this.comparableExcludeIds()));
    // Further editions have no grid row: they match by edition, and their lists' ids are set aside.
    if (!this.extraEditionsMatch()) {
      return false;
    }
    const recorded = (ids: Iterable<string>): string[] => this.withoutExtraEditionIds(rows(ids), excluded);
    const attached = this.attachResult();
    if (attached !== null && attached.master.listId === listId) {
      return same(this.attachedIncludeIds(), included) && same(recorded(this.attachedExclusions()), excluded);
    }
    const composed = this.composeResult();
    if (composed !== null && composed.master.listId === listId) {
      const exclusions = this.composedExclusions();
      return same(composed.sourceListIds, included) && (exclusions === null || same(recorded(exclusions), excluded));
    }
    return false;
  });

  /** The further editions as compared with the recorded write: sorted, so order is not a change. */
  private readonly extraEditionsKey = computed(() => JSON.stringify([...this.extraRegistrantsEvents()].sort()));

  /** Step 4's "Use for this email" note: whether its attach creates anything in HubSpot. */
  protected readonly reuseAttachNote = computed(() => {
    if (this.writeCreates().length > 0) {
      return `No master list is built, but it also creates ${this.writeCreatesText()} in HubSpot, so it asks first.`;
    }
    // A past send's own exclusions can complete the standard set while the standing list does not
    // exist yet, so "nothing is created" holds only once it does; that attach asks first.
    return this.standardList() === null
      ? "No master list is built. A past send's own exclusions can still create the project's shared standard suppression list; it asks first if so."
      : 'No master list is built and nothing new is created in HubSpot.';
  });

  /**
   * The compose confirmation's exclusion count, counted as upstream reports it afterwards: the
   * standard rows as the one standing list when they all apply, plus the registrants list.
   */
  protected readonly composeExcludeCount = computed(() => {
    const standard = new Set(this.standardRowIds());
    // A copied past send can carry the standing list's own id: it is the same one list.
    const standingId = this.standardList()?.listId;
    const sent = this.sentExcludeIds();
    const count = this.standardApplied() ? sent.filter((id) => !standard.has(id) && id !== standingId).length + 1 : sent.length;
    return count + (this.registrantsEvent() === '' ? 0 : 1) + this.extraRegistrantsEvents().length;
  });

  /** Every selected id, so a child can grey out an Add button for a list already in either set. */
  protected readonly selectedIds = computed<ReadonlySet<string>>(() => new Set([...this.inclusion().keys(), ...this.suppression().values()]));

  /** Ids suppressed by hand and ids in the send list, for the Exclusions search's buttons. */
  protected readonly manuallyExcludedIds = computed<ReadonlySet<string>>(() => new Set(this.exclusion().keys()));
  protected readonly includedIds = computed<ReadonlySet<string>>(() => new Set(this.inclusion().keys()));

  /** Lists suppressed by hand (searched or chosen elsewhere), shown as removable chips in Exclusions. */
  protected readonly manualExclusions = computed(() => [...this.exclusion()].map(([listId, name]) => ({ listId, name })));

  protected readonly inclusionEntries = computed(() => [...this.inclusion()].map(([listId, name]) => ({ listId, name })));

  /** Lists marked as exclusions from steps 2, 4 and 5, so each child can show its Exclude as on. */
  protected readonly exclusionIds = computed<ReadonlySet<string>>(() => new Set(this.exclusion().keys()));

  /**
   * At least one suppression list must stay ticked in step 3 before anything is composed or
   * attached. Sending with no suppression at all is the compliance failure that step exists to
   * prevent, so it is a hard gate rather than the amber hint it used to be.
   */
  protected readonly suppressionMissing = computed(
    () =>
      // The ids actually sent: ticked rows and lists added under "Suppress another list". The registrants
      // list goes up as an edition, not as a suppression id, so it does not count (`sentExcludeIds`).
      this.sentExcludeIds().length === 0
  );

  /**
   * Why `suppressionMissing` holds, in the operator's terms; '' when it does not.
   *
   * A ticked current-registrants row is sent as an edition (`registrantsEvent`), not as a
   * suppression list id, and the BFF requires at least one id -- so it cannot be the send's only
   * suppression. Asking to "select at least one" while that row was ticked read as a
   * contradiction.
   */
  protected readonly suppressionMissingMessage = computed(() => {
    if (!this.suppressionMissing()) {
      return '';
    }
    if (this.registrantsEvent() !== '') {
      return "The current-registrants list cannot be the send's only suppression: it is applied by edition beside the others. Keep at least one other suppression list ticked under Exclusions too.";
    }
    // Nothing to tick is a different problem from nothing ticked: telling the operator to select a
    // list when none resolves in this portal gave them an instruction they could not follow.
    return this.suppressionLists().some((list) => list.listId !== '')
      ? 'Select at least one suppression list under Exclusions first. Every send must keep at least one suppression list.'
      : 'No suppression list resolves in this HubSpot portal, and every send must keep at least one. Ask a HubSpot admin to create the hygiene lists.';
  });

  /**
   * The exact count cannot include a ticked current-registrants list that does not exist yet: it
   * has no id until an attach or compose creates it. The count is labelled so.
   */
  protected readonly suppressionCountOmitsRegistrants = computed(() => this.registrantsToCreate() !== '');
  /** The further editions' registrants lists are resolved by name on the write, so the count leaves them out. */
  protected readonly suppressionCountOmitsExtraEditions = computed(() => this.extraRegistrantsEvents().length > 0);

  /** The suppression count, only while it still describes the ticked exclusions. */
  protected readonly suppressionCount = computed(() => {
    const result = this.suppressionCountResult();
    return result && result.key === [...this.countedExcludeIds()].sort().join(',') ? result.count : null;
  });

  /**
   * The lists the exact count unions: what the send excludes. When every standard row applies and
   * the standing list exists, that list is counted beside them: it is only ever grown, so it can hold
   * older standard lists the current rows no longer name.
   */
  protected readonly countedExcludeIds = computed<readonly string[]>(() => {
    const standing = this.standardList();
    if (standing === null || !this.standardApplied()) {
      return this.excludeIds();
    }
    // The standing list AND the rows: the next attach or compose grows the standing list to cover a
    // newly resolved row, so until then the rows can hold contacts the standing list does not.
    return [standing.listId, ...this.excludeIds().filter((id) => id !== standing.listId)];
  });

  /**
   * More lists than one count can union. Shown as such rather than sent and refused, and never cut
   * down: a count over fewer lists would understate the suppression. The standing list cannot stand
   * in for the rows to save room, because the UI cannot see whether it already covers a newly
   * resolved row (it is grown by the next attach or compose).
   */
  protected readonly suppressionCountTooMany = computed(() => this.countedExcludeIds().length > AUDIENCE_PREVIEW_MAX_LIST_IDS);
  protected readonly previewMaxListIds = AUDIENCE_PREVIEW_MAX_LIST_IDS;

  /**
   * The exclusions actually sent: ticked suppression rows plus lists marked Exclude, minus inclusion.
   *
   * A list ticked on both sides is a contradiction the operator cannot see resolved anywhere else,
   * and HubSpot would apply both filters and return nobody. Inclusion wins because it is the
   * explicit intent — the suppression tick is a recommendation this component made. (An Exclude
   * mark cannot collide with inclusion: the two are kept mutually exclusive when set.)
   */
  protected readonly excludeIds = computed(() =>
    [...new Set([...this.suppressionListIds(), ...this.exclusion().keys()])].filter((id) => !this.inclusion().has(id))
  );

  /**
   * The exclusions a write SENDS as plain ids: `excludeIds` without the registrants list, which
   * goes up as `currentRegistrantsEvent` instead (see `registrantsEvent`).
   */
  protected readonly sentExcludeIds = computed(() => {
    const registrantsId = this.registrantsSentId();
    return registrantsId === '' ? this.excludeIds() : this.excludeIds().filter((id) => id !== registrantsId);
  });

  /**
   * Lists ticked on BOTH sides. Resolving this silently was the defect: `excludeIds` drops the
   * exclusion and both checkboxes stay ticked, so the panel states a GDPR or opt-out list will
   * be applied while the request omits it — and the send reaches contacts the operator believes
   * were suppressed. Surfaced and blocking instead, because which side should win is the
   * operator's call, not a rule this component can make on their behalf.
   */
  protected readonly conflictingIds = computed(() => [...this.suppressionListIds()].filter((id) => this.inclusion().has(id)));

  protected readonly conflictNames = computed(() =>
    // A conflict is identified by LIST id, and `suppression` is keyed by row key — so the name
    // comes from `inclusion`, which is keyed by list id. Looking it up in `suppression` first
    // would always miss and only appear to work because the fallback holds the same list.
    this.conflictingIds()
      .map((id) => this.inclusion().get(id) ?? id)
      .sort((a, b) => a.localeCompare(b))
  );

  /**
   * The count label as a COMPUTED rather than a template method call.
   *
   * `countLabel` is pure, but calling it from the template re-ran it on every change-detection
   * pass (`frontend-checklist.md` §4). The formatting logic stays in the method — which the
   * tests drive directly — and this just memoises it against the signal it reads.
   */
  protected readonly previewCountLabel = computed(() => {
    const count = this.previewCount();
    return count === null ? '' : this.countLabel(count);
  });

  /** The nine signal buckets, in report order, with empty ones dropped. */
  protected readonly buckets = computed<readonly AudienceCardBucket[]>(() => {
    const lists = this.discoveredLists();
    return AUDIENCE_SIGNAL_ORDER.map((signalKey) => ({
      signal: signalKey,
      label: AUDIENCE_SIGNAL_INFO[signalKey].label,
      description: AUDIENCE_SIGNAL_INFO[signalKey].description,
      accentClass: AUDIENCE_SIGNAL_INFO[signalKey].accentClass,
      lists: lists.filter((list) => list.signal === signalKey),
    }));
  });

  /**
   * Direct attach needs a brief to attach to and a usable HubSpot connection -- and no OTHER
   * write to this brief's audience already in flight.
   *
   * Compose and attach both record an audience against the same brief, and neither used to know
   * about the other: `canAttach` ignored `composing()` and `canCompose` ignored `attachingId()`.
   * Started together, the displayed selection and the RECORDED audience are decided by response
   * arrival order, so the operator can be looking at one list while the send points at another.
   *
   * Serialized rather than reconciled: there is no correct merge of two audiences for one brief,
   * and the second write is a real HubSpot record either way.
   */
  protected readonly canAttach = computed(
    () =>
      this.briefId() !== '' &&
      !this.degraded() &&
      !this.audienceUnknown() &&
      !this.stagingInFlight() &&
      !this.composing() &&
      !this.composeOnWire() &&
      !this.attachInFlight() &&
      // A custom create still landing would add its list after the attach recorded the selection.
      !this.customCreating() &&
      // A squatted list name answers every retry with the same 409 until it is fixed in HubSpot.
      this.listNameConflict() === null &&
      !this.optInsSettling() &&
      // A further edition that would be refused or dropped is a requested exclusion not applied.
      !this.extraEditionsInvalid()
  );

  /**
   * Whether the brief's existing audience is UNKNOWN -- its read is in flight, failed, or never ran.
   *
   * Every write to the brief's audience gates on this, not only compose. Gating compose alone left
   * attach and both reuse paths open, and each of those also records a send audience against the
   * brief -- on top of one the operator cannot see. `canAttach` carries it, so every path built on
   * that inherits it rather than having to remember it.
   */
  protected readonly audienceUnknown = computed(() => this.audienceReadFailed() || this.audienceReadPending() || this.audienceReadUnavailable());

  /**
   * The id of the existing audience the operator has explicitly chosen to REPLACE, if any.
   *
   * Keyed by audience id rather than a boolean, so the choice cannot outlive the audience it was
   * made about: a different brief, or a newer row for this one, needs its own decision.
   */
  protected readonly replaceRequestedFor = signal<string | null>(null);

  /**
   * The brief's existing audience, when it should be shown and should block compose.
   *
   * Not compared against `briefId`. The parent scopes `existingAudience` to the brief it is
   * addressing -- a brief switch clears it and every read is generation-guarded -- while `briefId`
   * is deliberately EMPTY for an unapproved restore. Matching the two let exactly that restore
   * through: a known audience, no prompt, and compose minting a second HubSpot master.
   */
  protected readonly blockingAudience = computed<CampaignAudience | null>(() => {
    const existing = this.existingAudience();
    // Not when it IS this panel's own write: the result block already states what the email sends
    // to, and offering "replace" there rendered a button that could not work beside a banner it
    // contradicted. Matched by list rather than by "a write happened" -- an audience that points
    // ELSEWHERE (one restored after this panel composed something unrecorded) must still be shown.
    if (existing === null || (existing.platformMasterListId !== undefined && existing.platformMasterListId === this.attachedListId())) {
      return null;
    }
    return this.replaceRequestedFor() === existing.id ? null : existing;
  });

  /**
   * Whether "Compose a replacement" can actually replace anything.
   *
   * Not while `briefId` is empty (an unapproved restore, before its re-approval lands): the compose
   * would go out with no brief, come back unrecorded, and leave the restored audience as the send
   * list -- the duplicate the replace prompt exists to prevent. Nor once this panel has composed:
   * `composeAttempted` blocks a second compose, so the button could not do what it says.
   */
  protected readonly canReplaceExisting = computed(() => this.briefId() !== '' && !this.composeAttempted());

  /** The list currently recorded as this email's send list by THIS panel, if any. */
  protected readonly attachedListId = computed(() => {
    const attached = this.attachResult();
    const composed = this.composeResult();
    // A compose is recorded against the brief it was DISPATCHED with. After the parent moves to
    // another brief the lists still exist, but they are not that brief's send list.
    const composedForThisBrief = composed?.recorded === true && this.composeBriefId() === this.briefId();

    // The LATER write wins, not attach unconditionally. Preferring the attach result meant that
    // after attaching and then composing, the panel showed the attached list while the brief
    // recorded the composed one. The two writes are now serialized, so "later" is unambiguous --
    // `lastWriteWasAttach` is set by whichever handler recorded last.
    if (attached && (!composedForThisBrief || this.lastWriteWasAttach())) {
      return attached.master.listId;
    }
    return composedForThisBrief && composed ? composed.master.listId : (attached?.master.listId ?? null);
  });

  /**
   * The suppression lists the send applies, for QA: what was recorded once the audience is
   * attached, otherwise what Exclude currently ticks.
   */
  protected readonly qaSendSuppressionIds = computed<readonly string[]>(() => {
    const listId = this.attachedListId();
    if (listId === null) {
      return this.excludeIds();
    }
    // The ids the attach RECORDED, standing list included as itself: expanding it into today's
    // standard rows (as `attachedExclusions` does for matching) would QA a different suppression
    // than the one the send applies. A recorded compose has its exclusions inside the master.
    const attached = this.attachResult();
    if (attached === null || attached.master.listId !== listId) {
      return [];
    }
    const includes = new Set(this.attachedIncludeIds());
    return [...new Set(attached.suppressionListIds)].filter((id) => !includes.has(id));
  });

  /**
   * The exclusions behind the current attachment, so a prior send can be matched on its FULL
   * selection rather than its master alone.
   *
   * Two sends can share master 501 with different exclusions, and comparing masters alone marked
   * both "Same lists used for this email" -- disabling both reuse buttons and leaving the operator
   * unable to pick the other send's suppressions.
   *
   * Read off the SAME result `attachedListId` reads, and off the attach arm only. Recording what
   * was SENT at dispatch time let a failed attach leave the master from the successful write beside
   * the exclusions from the failed one, describing a selection the brief does not have -- which is
   * the mismatch this is here to remove. Upstream returns what it persisted, so a successful attach
   * is the only thing that can move either half, and the two cannot disagree.
   */
  protected readonly attachedExclusions = computed<readonly string[]>(() => {
    const attached = this.attachResult();
    if (attached === null || this.attachedListId() !== attached.master.listId) {
      return [];
    }
    const includes = new Set(this.attachedIncludeIds());
    // The standing standard list stands for every resolved standard row, so it is compared as them.
    const standingId = attached.standardSuppression?.listId;
    const excluded = attached.suppressionListIds.flatMap((id) => (id === standingId ? this.recordedStandardIds() : [id]));
    return [...new Set(excluded)].filter((id) => !includes.has(id));
  });

  /**
   * The exclusions a recorded compose actually applied, from its result's `suppressionListIds`
   * with the standing list read as the standard rows it stands for; null when the compose is not
   * the recorded write or its upstream did not report them.
   */
  private readonly composedExclusions = computed<readonly string[] | null>(() => {
    const composed = this.composeResult();
    if (composed === null || composed.suppressionListIds === undefined || this.attachedListId() !== composed.master.listId) {
      return null;
    }
    const attached = this.attachResult();
    if (attached !== null && attached.master.listId === composed.master.listId && this.lastWriteWasAttach()) {
      return null;
    }
    const standingId = composed.suppression?.listId;
    return [...new Set(composed.suppressionListIds.flatMap((id) => (id === standingId ? this.recordedStandardIds() : [id])))];
  });

  /**
   * How the standing list reads in the standard rows, for step 4's "same lists" match: the recorded
   * exclusions are expanded this way, so a past send's own standing-list id must be too.
   */
  protected readonly standingExpansion = computed<AudienceStandingExpansion | null>(() => {
    const listId = this.attachResult()?.standardSuppression?.listId ?? this.composeResult()?.suppression?.listId ?? this.standardList()?.listId;
    return listId ? { listId, rowIds: this.recordedStandardIds() } : null;
  });

  /** The recorded audience's exclusions, whichever write recorded it, for matching a prior send. */
  protected readonly recordedExclusions = computed<readonly string[]>(() => this.composedExclusions() ?? this.attachedExclusions());

  /**
   * Every list the recorded audience sends to, so a prior send with several include lists can be
   * matched on all of them. An attach of several lists records them in `includeListIds`; a single
   * master (attached or composed) is just that one list.
   */
  protected readonly attachedIncludeIds = computed<readonly string[]>(() => {
    const listId = this.attachedListId();
    if (listId === null) {
      return [];
    }
    const attached = this.attachResult();
    if (attached !== null && attached.master.listId === listId) {
      const includes = attached.audience.includeListIds ?? [];
      return includes.length > 0 ? includes : [listId];
    }
    return [listId];
  });

  /**
   * What the last attach created in HubSpot, in the operator's terms.
   *
   * "No new list was created" was true only when neither list it may create was missing: an attach
   * that applies every standard row creates the standing list on first use, and one with a ticked
   * current-registrants row creates that edition's list.
   */
  protected readonly attachCreationText = computed(() => {
    const result = this.attachResult();
    const dispatch = this.attachDispatch();
    if (result === null || dispatch === null) {
      return '';
    }
    const created: string[] = [];
    if (result.standardSuppression && !dispatch.standingExisted) {
      created.push(`the project's shared standard suppression list "${result.standardSuppression.name}"`);
    }
    if (dispatch.registrantsName !== '') {
      created.push(`"${dispatch.registrantsName}"`);
    }
    if (created.length === 0) {
      return result.standardSuppression
        ? 'No new list was created in HubSpot; the shared standard suppression list was reused (its members are refreshed only when the standard lists change).'
        : 'No new list was created in HubSpot.';
    }
    return `Created ${created.join(' and ')} in HubSpot.`;
  });

  /**
   * What the last compose excluded and created, for its result banner; '' when nothing is known.
   * The excluded count is upstream's (`suppressionListIds`), never the ids sent.
   */
  protected readonly composeSuppressionText = computed(() => {
    const result = this.composeResult();
    const dispatch = this.composeDispatch();
    if (result === null) {
      return '';
    }
    const created: string[] = [];
    if (dispatch !== null && result.suppression && !dispatch.standingExisted) {
      created.push(`the project's shared standard suppression list "${result.suppression.name}"`);
    }
    if (dispatch !== null && dispatch.registrantsName !== '') {
      created.push(`"${dispatch.registrantsName}"`);
    }
    const excluded = result.suppressionListIds === undefined ? '' : `It excludes ${result.suppressionListIds.length} suppression list(s).`;
    const createdText = created.length === 0 ? '' : `Also created ${created.join(' and ')} in HubSpot.`;
    return [excluded, createdText].filter((part) => part !== '').join(' ');
  });

  /** Names for the recorded include lists, for the attach result banner. */
  protected readonly attachedIncludeNames = computed(() => {
    const names = this.listNameIndex();
    return this.attachedIncludeIds().map((listId) => names.get(listId) ?? `List ${listId}`);
  });

  /**
   * The master recorded as this email's send list, but only while the RECORD still matches what the
   * operator is now asking for.
   *
   * Matching on the master id alone kept "Use for this email" disabled after the step-3 ticks
   * changed: the button read "Used for this email" while the brief still held the OLD exclusions,
   * and there was no way to record the new ones. An attach records its exclusions, so it is matched
   * on both halves. A compose is matched on both halves too when its result carries
   * `suppressionListIds`, and on the master alone when an older upstream omits them.
   */
  protected readonly attachedMasterId = computed<string | null>(() => {
    const listId = this.attachedListId();
    const attached = this.attachResult();
    if (listId === null) {
      return null;
    }
    if (attached === null || attached.master.listId !== listId) {
      // A compose whose upstream reported what it excluded is matched on both halves too; one that
      // did not report them is matched on the master alone.
      const composed = this.composedExclusions();
      if (composed === null) {
        return listId;
      }
      if (!this.extraEditionsMatch()) {
        return null;
      }
      const requested = new Set(this.comparableExcludeIds().filter((id) => id !== listId));
      const recorded = new Set(this.withoutExtraEditionIds(composed, requested));
      return recorded.size === requested.size && [...requested].every((id) => recorded.has(id)) ? listId : null;
    }
    // Several lists attached directly: no single master is "the" send list, so none reads as used.
    if (this.attachedIncludeIds().length > 1) {
      return null;
    }
    if (!this.extraEditionsMatch()) {
      return null;
    }
    const requested = new Set(this.comparableExcludeIds().filter((id) => id !== listId));
    const recorded = new Set(this.withoutExtraEditionIds(this.attachedExclusions(), requested));
    return recorded.size === requested.size && [...requested].every((id) => recorded.has(id)) ? listId : null;
  });

  /**
   * `excludeIds` as compared with a recorded audience. A ticked registrants row whose list does not
   * exist yet has no id, so it changed nothing there and a recorded audience without it still read
   * as current -- leaving no way to record the new exclusion. Its edition stands in for the id.
   */
  protected readonly comparableExcludeIds = computed<readonly string[]>(() => {
    const edition = this.registrantsToCreate();
    return edition === '' ? this.excludeIds() : [...this.excludeIds(), `registrants:${edition}`];
  });

  /** Every list the draft's opt-in lookup found, for the size and link indexes. */
  private readonly optInLookupLists = computed<readonly AudienceDiscoveredList[]>(() => {
    const lookup = this.optIns();
    return [...lookup.added, ...lookup.pending, ...lookup.others];
  });

  /** Every list size this panel has seen, so the summary can total the selection's known reach. */
  private readonly sizeIndex = computed(() => {
    const sizes = new Map<string, number>();
    const note = (listId: string, size?: number) => {
      if (size !== undefined) {
        sizes.set(listId, size);
      }
    };
    this.discoveredLists().forEach((list) => note(list.listId, list.size));
    this.reuseMasterLists().forEach((list) => note(list.listId, list.size));
    this.suppressionLists().forEach((list) => note(list.listId, list.size));
    this.lastSentEmails().forEach((email) => [...email.includedLists, ...email.suppressionLists].forEach((list) => note(list.listId, list.size)));
    this.searchResults().forEach((list) => note(list.listId, list.size));
    // A Build-tab draft's opt-in lists come from its own lookup, never `discoveredLists`.
    this.optInLookupLists().forEach((list) => note(list.listId, list.size));
    return sizes;
  });

  /** Every HubSpot link this panel has seen, so selection chips can open the list they name. */
  private readonly urlIndex = computed(() => {
    const urls = new Map<string, string>();
    const note = (listId: string, url?: string) => {
      if (url) {
        urls.set(listId, url);
      }
    };
    this.discoveredLists().forEach((list) => note(list.listId, list.hubspotUrl));
    this.reuseMasterLists().forEach((list) => note(list.listId, list.hubspotUrl));
    this.suppressionLists().forEach((list) => note(list.listId, list.hubspotUrl));
    this.lastSentEmails().forEach((email) => [...email.includedLists, ...email.suppressionLists].forEach((list) => note(list.listId, list.hubspotUrl)));
    this.searchResults().forEach((list) => note(list.listId, list.hubspotUrl));
    this.optInLookupLists().forEach((list) => note(list.listId, list.hubspotUrl));
    return urls;
  });

  /** Every list name this panel has seen, so a recorded attach can name the lists it sends to. */
  private readonly listNameIndex = computed(() => {
    const names = new Map<string, string>();
    const note = (listId: string, name?: string) => {
      if (name) {
        names.set(listId, name);
      }
    };
    this.discoveredLists().forEach((list) => note(list.listId, list.name));
    this.reuseMasterLists().forEach((list) => note(list.listId, list.name));
    this.lastSentEmails().forEach((email) => [...email.includedLists, ...email.suppressionLists].forEach((list) => note(list.listId, list.name)));
    this.searchResults().forEach((list) => note(list.listId, list.name));
    this.inclusion().forEach((name, listId) => note(listId, name));
    return names;
  });

  /** Inclusion chips decorated with a link and size where one is known. */
  protected readonly inclusionChips = computed(() => {
    const urls = this.urlIndex();
    const sizes = this.sizeIndex();
    return this.inclusionEntries().map((entry) => {
      const size = sizes.get(entry.listId);
      return {
        ...entry,
        hubspotUrl: urls.get(entry.listId) ?? '',
        sizeText: size === undefined ? '' : size.toLocaleString('en-US'),
      };
    });
  });

  /**
   * Excluded lists with display names, for the review step — the grid alone cannot name copied ones.
   *
   * The standard rows are one chip, as they are one entry in the grid: a per-row chip let the
   * operator drop a single standard row, and the standing list then silently stopped applying.
   */
  protected readonly suppressionEntries = computed(() => {
    const rows = new Map(this.suppressionLists().map((row) => [row.key, row]));
    const copied = this.copiedSuppressionNames();
    const ticked = [...this.suppression()].filter(([, listId]) => !this.inclusion().has(listId));
    const standardCount = ticked.filter(([key]) => rows.get(key)?.category === 'standard').length;
    const standing = this.standardList();
    const entries = ticked
      .filter(([key]) => rows.get(key)?.category !== 'standard')
      .map(([key, listId]) => {
        const row = rows.get(key);
        return {
          key,
          listId,
          name: (row ? row.name || row.label : undefined) ?? copied.get(listId) ?? `List ${listId}`,
          hubspotUrl: this.urlIndex().get(listId) ?? '',
        };
      });
    if (standardCount === 0) {
      return entries;
    }
    const resolved = this.standardRowIds().length;
    const group = {
      key: AUDIENCE_STANDARD_SUPPRESSION_GROUP_KEY,
      listId: standing?.listId ?? '',
      name: standardCount === resolved ? `Standard suppressions (${standardCount})` : `Standard suppressions (${standardCount} of ${resolved})`,
      hubspotUrl: this.standardApplied() ? (standing?.hubspotUrl ?? '') : '',
    };
    return [group, ...entries];
  });

  /** Lists marked Exclude in steps 2, 4 and 5, for their own chip group in the review step. */
  protected readonly exclusionChips = computed(() => {
    const urls = this.urlIndex();
    const sizes = this.sizeIndex();
    return [...this.exclusion()].map(([listId, name]) => {
      const size = sizes.get(listId);
      return {
        listId,
        name,
        hubspotUrl: urls.get(listId) ?? '',
        sizeText: size === undefined ? '' : size.toLocaleString('en-US'),
      };
    });
  });

  /**
   * The audience already recorded on the brief, as the list ids the summary can describe, so an
   * operator who restores a brief can read what its attached audience means without rebuilding it.
   * Its master when it recorded no include ids; the standing suppression list among the exclusions
   * describes the standard lists it unions.
   */
  private readonly attachedAudienceIds = computed<{ includes: string[]; excludes: string[] }>(() => {
    const existing = this.existingAudience();
    if (existing === null || existing.status !== 'built') {
      return { includes: [], excludes: [] };
    }
    let includes = [...new Set(existing.includeListIds ?? [])];
    if (includes.length === 0 && existing.platformMasterListId) {
      includes = [existing.platformMasterListId];
    }
    const excludes = [...new Set(existing.suppressionListIds ?? [])].filter((id) => !includes.includes(id));
    return { includes, excludes };
  });

  /**
   * Every list the "What this audience means" panel describes: the included lists, then every list
   * the send excludes -- or, while nothing new is selected, the audience already attached.
   */
  private readonly describedIds = computed(() => {
    const ids = [...this.inclusion().keys(), ...this.excludeIds()];
    if (this.inclusion().size === 0) {
      const attached = this.attachedAudienceIds();
      ids.push(...attached.includes, ...attached.excludes);
    }
    return [...new Set(ids)];
  });

  /** The attached audience's include lists, for its summary while nothing new is selected. */
  protected readonly summaryAttachedIncludes = computed<AudienceSelectionSummaryItem[]>(() =>
    this.attachedAudienceIds().includes.map((id) => this.summaryItem(id, ''))
  );

  /** The attached audience's exclusions. */
  protected readonly summaryAttachedExcludes = computed<AudienceSelectionSummaryItem[]>(() =>
    this.attachedAudienceIds().excludes.map((id) => this.summaryItem(id, ''))
  );

  /** Names of the suppression rows by list id, for summary rows that are not otherwise named. */
  private readonly suppressionNameIndex = computed(() => {
    const names = new Map<string, string>();
    this.suppressionLists().forEach((row) => {
      if (row.listId !== '') {
        names.set(row.listId, row.name || row.label);
      }
    });
    return names;
  });

  /** The included lists, each with what it means once its description has arrived. */
  protected readonly summaryIncludes = computed<AudienceSelectionSummaryItem[]>(() =>
    [...this.inclusion()].map(([listId, name]) => this.summaryItem(listId, name))
  );

  /** The standard hygiene suppressions the send applies, shown as one group. */
  protected readonly summaryStandardExcludes = computed<AudienceSelectionSummaryItem[]>(() => {
    const standard = new Set(this.standardRowIds());
    return this.excludeIds()
      .filter((id) => standard.has(id))
      .map((id) => this.summaryItem(id, ''));
  });

  /** Every other list the send excludes: brand or event suppressions, current registrants, lists marked Exclude. */
  protected readonly summaryOtherExcludes = computed<AudienceSelectionSummaryItem[]>(() => {
    const standard = new Set(this.standardRowIds());
    return this.excludeIds()
      .filter((id) => !standard.has(id))
      .map((id) => this.summaryItem(id, this.exclusion().get(id) ?? ''));
  });

  /**
   * Headline numbers for the summary strip.
   *
   * The sum is an upper bound only when EVERY included list reported a size: overlap can only make
   * the union smaller. With any size withheld, the missing list can make the union arbitrarily
   * larger, so a partial sum is no bound at all and is shown without the `≤`, flagged as partial.
   * The same reasoning as `reportedMembershipsLabel` in the last-sent card.
   */
  protected readonly summary = computed(() => {
    const sizes = this.sizeIndex();
    const included = [...this.inclusion().keys()];
    const known = included.filter((id) => sizes.has(id));
    const reach = known.reduce((sum, id) => sum + (sizes.get(id) ?? 0), 0);
    let reachText = '—';
    if (known.length > 0) {
      const figure = reach.toLocaleString('en-US');
      reachText = known.length === included.length ? `≤ ${figure}` : figure;
    }
    // A preview of THIS selection is the exact union, which beats any sum of list sizes.
    const preview = this.previewCountLabel();
    return {
      included: included.length,
      reachText: preview === '' ? reachText : preview,
      reachLabel: this.reachLabel(preview !== '', known.length, included.length),
      reachPartial: preview === '' && known.length > 0 && known.length < included.length,
      reachKnownCount: known.length,
    };
  });

  // === State: guided steps ===
  /**
   * The guided step on screen. Placed once per context on the first unfinished step (see
   * `placeStep`), then moved only by the operator (rail, Back, Next) or by a step finishing with an
   * explicit act -- a list created, the audience attached. Never by a tick alone: the first list
   * ticked under Include would otherwise jump the operator away before the second.
   */
  protected readonly currentStep = signal<AudienceGuidedStep>('event');
  /** The steps this send has: a newsletter has no event page, so it has no Event step. */
  protected readonly guidedStepKeys = computed<readonly AudienceGuidedStep[]>(() =>
    AUDIENCE_GUIDED_STEPS.map((step) => step.key).filter((key) => key !== 'event' || this.newsletterBrand() === '')
  );
  /** Whether each guided step has what the next one needs. */
  protected readonly stepDone = computed<Record<AudienceGuidedStep, boolean>>(() => {
    const chosen = this.inclusion().size > 0;
    // An audience the brief already has counts as chosen: this panel's own attach or compose
    // (`attachedListId`), or one restored with the brief, which `attachedListId` deliberately does
    // not read (it is shown as a banner to replace, not as this panel's write). The operator may
    // change either, but nothing is missing, so the steps after stay open and the quality check
    // reachable for a restored audience.
    const recorded = this.attachedListId() !== null || this.restoredMasterListId() !== null;
    const reach = chosen || recorded;
    const exclude = reach && (!chosen || (this.suppressionSeeded() && !this.suppressionLoading() && !this.suppressionFailed() && !this.suppressionMissing()));
    return {
      // A page drafted or discovered from counts too: the operator chose it by using it.
      event: this.newsletterBrand() !== '' || this.showEventSummary() || this.discoveredEventUrl() !== '' || this.draftedEventUrl() !== '',
      reach,
      exclude,
      // A compose that could not be recorded (no saved brief) still made the lists, and its result
      // asks for the quality check: that step must be reachable then too.
      review: this.selectionAttached() || (!chosen && recorded) || this.composeResult() !== null,
      // The quality check is the last step and optional: it is never "done", only reached.
      qa: false,
    };
  });
  /** The first step still to do; the quality check when everything before it is done. */
  protected readonly firstIncompleteStep = computed<AudienceGuidedStep>(() => {
    const done = this.stepDone();
    return this.guidedStepKeys().find((key) => !done[key]) ?? 'qa';
  });
  /** The rail's view of the steps: status, summary and whether a click may go there. */
  protected readonly guidedSteps = computed<readonly AudienceGuidedStepState[]>(() => {
    const keys = this.guidedStepKeys();
    const done = this.stepDone();
    const current = this.currentStep();
    // The event is wanted, not required: without one, Who to reach drafts nothing from its page,
    // but the audience can still be built by hand or reused, so an unpicked event blocks nothing.
    // Every other unfinished step blocks the ones after it, which have nothing to show yet.
    const firstBlocking = keys.findIndex((key) => key !== 'event' && !done[key]);
    const lastReachable = firstBlocking === -1 ? keys.length : firstBlocking;
    return AUDIENCE_GUIDED_STEPS.filter((step) => keys.includes(step.key)).map((step, index) => ({
      ...step,
      status: this.stepStatus(step.key, current, done[step.key]),
      summary: this.stepSummary(step.key),
      reachable: done[step.key] || index <= lastReachable,
    }));
  });
  /** The sticky footer's one action for the step on screen. */
  protected readonly footerAction = computed<AudienceGuidedFooterAction>(() => {
    const done = this.stepDone();
    switch (this.currentStep()) {
      case 'event':
        // Never disabled: the event only feeds the draft, so the step may be left for later.
        return {
          kind: 'next',
          label: 'Next: who to reach',
          disabled: false,
          hint: done.event ? '' : 'Without an event nothing is drafted from its page; you can still build the audience by hand or reuse lists.',
        };
      case 'reach':
        return {
          kind: 'next',
          label: 'Next: exclusions',
          disabled: !done.reach,
          hint: done.reach ? '' : 'Create a list, or pick at least one existing list, to continue.',
        };
      case 'exclude':
        return { kind: 'next', label: 'Next: review and attach', disabled: !done.exclude, hint: done.exclude ? '' : this.excludeHint() };
      case 'review':
        if (done.review) {
          return { kind: 'continue', label: 'Continue to Implement', disabled: false, hint: '' };
        }
        if (this.attachingId() !== null) {
          // The attach the footer just started: the button is off while it runs, and the hint says
          // so rather than asking for a list that is already chosen.
          return { kind: 'attach', label: 'Use these lists for this email', disabled: true, hint: 'Attaching the lists to this email…' };
        }
        return {
          kind: 'attach',
          label: 'Use these lists for this email',
          disabled: !this.canUseSelectionDirectly(),
          hint: this.canUseSelectionDirectly() ? '' : this.attachUnavailableMessage() || this.directUseLimitMessage() || 'Choose at least one list first.',
        };
      default:
        return { kind: 'continue', label: 'Continue to Implement', disabled: false, hint: '' };
    }
  });
  /** The Back button's label: the previous step's name, or '' on the first step. */
  protected readonly backLabel = computed(() => {
    const keys = this.guidedStepKeys();
    const index = keys.indexOf(this.currentStep());
    const previous = index > 0 ? keys[index - 1] : null;
    return previous === null ? '' : `Back: ${this.guidedStepLabel(previous)}`;
  });
  /** Whether the guided step has been placed for this context yet. See `placeStep`. */
  private stepPlaced = false;
  /** The project and event page the tab last drafted from on its own, so it drafts each once. */
  private autoDraftedFor = '';

  /**
   * Everything pausing or limiting the tab, most urgent first, for the one readiness banner.
   * Warnings lead (they need the operator), then fixed limits, then waits that clear on their own.
   */
  protected readonly readinessNotices: Signal<readonly AudienceReadinessNotice[]> = this.initReadinessNotices();

  /**
   * Reusing EXISTING lists needs the same settled suppression read that composing does, and at
   * least one suppression ticked.
   *
   * Every attach path -- a master list, a past send's lists, or the step-6 selection -- sends the
   * step-3 ticks along with it, so all of them share this gate. `canUseSelectionDirectly` adds only
   * that there must be something selected.
   */
  protected readonly canUseExistingMaster = computed(
    () =>
      this.canAttach() &&
      !this.suppressionLoading() &&
      !this.suppressionFailed() &&
      !this.suppressionMissing() &&
      // The same conflict gate compose carries. Attach submits `excludeIds()`, which DROPS a list
      // ticked on both sides -- so the attachment silently lost a suppression the panel still
      // showed as applied.
      this.conflictingIds().length === 0
  );

  /**
   * The selected lists can be sent to as they are, with no master list combining them: a HubSpot
   * email takes several include lists, so a master is only needed when the operator wants one list
   * to reuse later.
   *
   * Gated on a settled suppression fetch, for the same fail-closed reason as `canCompose`: the
   * exclusions this attach records are the ones ticked from that fetch, so attaching while it is in
   * flight or failed records a send with no GDPR/CASL suppression.
   */
  protected readonly canUseSelectionDirectly = computed(() => this.canUseExistingMaster() && this.inclusion().size > 0 && this.directUseLimitMessage() === '');

  /**
   * Why direct use is off when the only obstacle is the selection's size; '' otherwise. Two bounds
   * apply, and offering the action past either only produced a failed attach: the per-array cap
   * (`listLimitMessage`, AUDIENCE_ATTACH_MAX_LIST_IDS selected or excluded), and campaign-service's
   * cap on include lists and suppressions together (AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS), which
   * applies only when several lists go up as include ids -- a single list is sent as the master,
   * which that cap does not cover -- and counts the exclusions the attach actually posts.
   */
  protected readonly directUseLimitMessage = computed(() => {
    const perArray = this.listLimitMessage();
    if (perArray !== '') {
      return perArray;
    }
    // A direct attach is also capped on both sides together (compose is not), so only this action
    // checks it, on what it posts: several lists as include ids, and `sentExcludeIds` (the
    // registrants list goes up as its edition, outside the count).
    const includes = this.inclusion().size;
    if (attachExceedsCombinedCap(includes > 1 ? includes : 0, this.sentExcludeIds().length)) {
      return `Select and exclude at most ${AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS} lists together. One attach can carry at most ${AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS}.`;
    }
    return '';
  });

  /**
   * Why a compose or a direct attach of the current selection would be refused by the BFF's
   * per-request cap: more than AUDIENCE_ATTACH_MAX_LIST_IDS lists selected, or excluded. '' when
   * within it. Both actions send these arrays, so both are gated on it; telling the operator to
   * compose instead steered them into a compose that failed the same way and then locked.
   */
  protected readonly listLimitMessage = computed(() => {
    if (this.inclusion().size > AUDIENCE_ATTACH_MAX_LIST_IDS) {
      return `Select at most ${AUDIENCE_ATTACH_MAX_LIST_IDS} lists. One request can carry at most ${AUDIENCE_ATTACH_MAX_LIST_IDS}.`;
    }
    if (this.excludeIds().length > AUDIENCE_ATTACH_MAX_LIST_IDS) {
      return `Exclude at most ${AUDIENCE_ATTACH_MAX_LIST_IDS} lists. One request can carry at most ${AUDIENCE_ATTACH_MAX_LIST_IDS}.`;
    }
    return '';
  });

  /**
   * Why "Use for this email" cannot run, in the operator's terms. Empty when it can.
   *
   * The brief half replaces the old fixed "Save the plan on the Plan tab first" text, which was
   * wrong in every case it was shown: the parent saves the brief itself when this tab opens.
   */
  protected readonly attachUnavailableMessage = computed(() => {
    if (this.briefId() === '') {
      return this.briefStateMessage();
    }
    if (this.suppressionLoading()) {
      return 'The suppression lists are still loading under Exclusions.';
    }
    if (this.optInsSettling()) {
      return "The draft's project and LF Newsletter opt-in lists are still being looked up.";
    }
    if (this.suppressionFailed()) {
      return 'The suppression lists under Exclusions could not be loaded. Reload them before attaching.';
    }
    if (this.suppressionMissing()) {
      return this.suppressionMissingMessage();
    }
    if (this.conflictingIds().length > 0) {
      return 'A list is ticked both to send to and to suppress. Untick one side first.';
    }
    return '';
  });

  /** The brief half of `attachUnavailableMessage`, also shown beside the step-6 actions. */
  protected readonly briefStateMessage = computed(() => {
    switch (this.briefState()) {
      case 'resolving':
        return 'Saving the plan for this email… Lists can be attached as soon as it is saved.';
      case 'unapproved':
        return 'The plan was saved but is not approved yet. Approve it on the Plan tab, then come back to attach lists.';
      case 'unopened':
        return 'This email already has a saved plan from an earlier session that was not opened here, so it was not saved over. Open it from the Plan tab: pick this email type, then re-enter the event URL to restore it. Lists can be attached once it is loaded.';
      case 'failed':
        return (
          this.briefSaveMessage() || 'Saving the plan for this email failed, so there is nothing to attach lists to yet. Use Retry at the top of this tab.'
        );
      default:
        return 'This email has no saved plan yet. Fill in the Plan tab and continue to save it, then come back to attach lists.';
    }
  });

  /**
   * Compose is a non-idempotent WRITE to a production portal, so this gate fails closed on
   * every state where the suppression context is not yet known to be complete.
   *
   * `suppressionFailed` alone was not enough. It is false in two other states that must also
   * block: while the fetch is still IN FLIGHT (the review pane renders as soon as discovery
   * returns, so there is a real window where an operator can compose before GDPR/CASL
   * exclusions have arrived), and when discovery produced no event identity, in which case
   * the fetch never ran at all — see `loadReuseAndSuppression`.
   *
   * It also blocks once a compose has already produced a result or a partial. The same
   * selection composing twice creates a duplicate master list, and the partial case is
   * explicitly the one the operator must reconcile by hand rather than retry.
   */
  protected readonly canCompose = computed(
    () =>
      !this.degraded() &&
      !this.composing() &&
      // An audience that could not be READ -- or has not been read YET -- is not an audience that
      // is absent. Composing on top of one creates a duplicate master list.
      !this.audienceUnknown() &&
      // A KNOWN existing audience blocks too, until replacing it is an explicit choice. Compose is
      // the one write here that creates something, so it is the one that must not run by default.
      this.blockingAudience() === null &&
      // The other half of the serialization above: an attach in flight is a write to this same
      // brief's audience, and the later reply would decide the record. `attachInFlight`, not the
      // spinner: the spinner is cleared on a brief switch while the request is still running.
      // Likewise a compose a reset abandoned is still being created upstream.
      !this.attachInFlight() &&
      !this.composeOnWire() &&
      // A custom create still landing would add its list after compose snapshotted the selection,
      // and composeAttempted would then stop the operator correcting it.
      !this.customCreating() &&
      // Not while the parent is staging a send against this brief's audience.
      !this.stagingInFlight() &&
      !this.suppressionFailed() &&
      !this.suppressionLoading() &&
      !this.composeAttempted() &&
      this.listNameConflict() === null &&
      !this.optInsSettling() &&
      !this.extraEditionsInvalid() &&
      // A stranded compose in THIS project is unreconciled work: lists may already exist under
      // a name the next compose would reuse. The warning alone did not stop it, so an operator
      // could compose without ever acknowledging it. Scoped to the affected project — composing
      // in an unrelated one is unaffected.
      this.strandedProject() !== this.projectSlug() &&
      this.conflictingIds().length === 0 &&
      // At least one suppression list, always. See `suppressionMissing`.
      !this.suppressionMissing() &&
      // Within the BFF's per-request cap, or the compose is refused and then locks. See `listLimitMessage`.
      this.listLimitMessage() === '' &&
      this.inclusion().size > 0
  );

  public constructor() {
    // Feeds `eventUrlValue` from typing; silent resets go through `resetEventUrl`.
    this.eventUrlControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => this.eventUrlValue.set(value));

    // The Exclusions search follows the selection lock like every other control of the step.
    toObservable(this.selectionLocked)
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((locked) => {
        for (const control of [this.excludeSearchControl, this.extraEditionsControl]) {
          if (locked) {
            control.disable({ emitEvent: false });
          } else {
            control.enable({ emitEvent: false });
          }
        }
      });
    // Prefill the master name, but never overwrite what the operator typed.
    toObservable(this.derivedMasterName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        if (!this.masterNameControl.dirty) {
          this.masterNameControl.setValue(name);
        }
      });
    // The edition gains its year only once the brief's dates arrive; rows loaded before then lack
    // the current-registrants row, so they are reloaded for the edition attach will now send.
    toObservable(this.registrantsEdition)
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reconcileRegistrantsEdition());

    // The stage can change after the rows were seeded (same event, another send).
    toObservable(this.emailStage)
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.followStageForRegistrantsSuppression());

    // SURVEY surface: draft the audience from the pasted source text, so the operator arrives at a
    // filled-in tab rather than an empty one. `active` is read here and not in the key, because the
    // key is what decides whether a draft has already been applied -- putting a leaving-and-
    // returning signal in it would re-apply the same draft over the operator's own edits.
    // `ready` is read for the same reason: a draft that arrives while the builder is disabled (degraded, or locked by a
    // compose) waits for it, and is applied once the builder can take it rather than behind its back.
    toObservable(
      computed(() => ({
        active: this.active(),
        // A create in flight is part of readiness too: `draftSurveyAudience` defers while one runs, and reading it here is
        // what reconsiders the deferred draft (or its redraft prompt) once the create finishes.
        ready: !this.selectionLocked() && !this.degraded() && !this.customCreating(),
        stage: this.surveyStage(),
        text: this.surveySourceText(),
      }))
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ active, ready, stage, text }) => this.draftSurveyAudience(active && ready, stage, text));

    // "What this audience means": once the selection settles, describe each selected list the tab
    // has not described yet -- one request for a burst of ticks, never one per tick. Read-only, and
    // only while this tab is the one on screen with a usable connection.
    // `degraded` is part of the source, not read on the side: capabilities usually land AFTER a
    // restored audience's ids, and read on the side the pipeline had already settled on "degraded,
    // nothing to ask" and never looked again -- the attached audience stayed undescribed.
    toObservable(
      computed(() => ({ ids: this.describedIds(), project: this.projectSlug(), active: this.active(), degraded: this.degraded(), tick: this.describeTick() }))
    )
      .pipe(
        debounceTime(AUDIENCE_DESCRIBE_DEBOUNCE_MS),
        map(({ ids, project, active, degraded }) => ({
          project,
          missing: active && project !== '' && !degraded ? ids.filter((id) => !this.listDescriptions().has(id)).slice(0, AUDIENCE_DESCRIBE_MAX_LIST_IDS) : [],
        })),
        switchMap(({ project, missing }) => {
          if (missing.length === 0) {
            this.describing.set(false);
            return of(null);
          }
          this.describing.set(true);
          this.describeError.set(null);
          return this.campaignService.describeAudienceLists(project, { listIds: missing }).pipe(
            map((lists) => ({ project, missing, lists })),
            catchError((httpErr: HttpErrorResponse) => {
              console.error('Failed to read what the selected lists contain:', httpErr);
              this.describeError.set(serverAuthoredMessage(httpErr, 'Could not read what the selected lists contain'));
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        this.describing.set(false);
        // A reply for a project no longer on screen describes another portal's ids.
        if (result === null || result.project !== this.projectSlug()) {
          return;
        }
        const next = new Map(this.listDescriptions());
        result.lists.forEach((description) => next.set(description.listId, description));
        // An id the service did not answer for is recorded as unreadable, so it is not asked for
        // again on every change; Retry clears it.
        result.missing
          .filter((id) => !next.has(id))
          .forEach((id) =>
            next.set(id, { listId: id, name: '', hubspotUrl: '', status: 'unreadable', summary: '', match: 'any', groups: [], complete: false })
          );
        this.listDescriptions.set(next);
        // More selected than one request carries: ask for the next batch.
        if (this.describedIds().some((id) => !next.has(id))) {
          this.describeTick.update((tick) => tick + 1);
        }
      });

    this.excludeSearchControl.valueChanges
      .pipe(
        map((value) => value.trim()),
        debounceTime(AUDIENCE_LIST_TYPEAHEAD_DEBOUNCE_MS),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((query) => this.onExcludeSearch(query));

    // Deduplicated per run, not per query alone: a reset (a foundation switch) clears the results, and the same house-list
    // spelling drafted again for the next foundation must search that portal rather than be dropped as a repeat.
    this.existingSearchControl.valueChanges
      .pipe(
        map((value) => ({ query: value.trim(), run: this.runGeneration })),
        debounceTime(AUDIENCE_LIST_TYPEAHEAD_DEBOUNCE_MS),
        distinctUntilChanged((a, b) => a.query === b.query && a.run === b.run),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ query }) => this.onExistingSearch(query));

    // The last NON-empty event key (see `eventKey`); used by the reset below. Declared here
    // because a project switch must clear it too: carried over, project A's last event made a
    // brief for project B's event read as a CHANGE, wiping work the operator started by hand in B.
    let lastEventKey = '';
    let lastAdvertisedUrl = '';

    // A project switch must drop the previous portal's audience state, not just refetch
    // capabilities. The campaigns component stays mounted across `activeFoundationSlug`
    // changes, so discovered lists, ticks, preview counts and compose banners all survived —
    // and HubSpot list ids are numeric and portal-scoped, so an id ticked in portal A can
    // collide with an unrelated list in portal B and compose it.
    //
    // `resetRunState` already invalidates in-flight replies via the run generation, so a
    // request issued for the old project cannot write after this either.
    toObservable(this.projectSlug)
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(([previousProject]) => {
        this.resetForNewContext(previousProject);
        // Cleared: the parent keeps its brief across a foundation switch, but that brief is the OLD
        // project's event, so remembering its key compared the new project's first brief against it
        // and wiped work discovered here for that very event. Work in the new project is exploratory
        // until its first brief arrives, and the first-brief rule keeps it only when it was discovered
        // for the URL that brief advertises -- a brief with no URL, or another URL, starts over.
        lastEventKey = '';
        lastAdvertisedUrl = '';
        this.capabilitiesFailed.set(false);
        // reset(), not setValue(''): the dirty flag is project-scoped state too. setValue leaves
        // the control dirty, and the `initialEventUrl` seed below only fires while it is pristine
        // — so typing in project A would silently suppress project B's advertised brief URL.
        this.resetEventUrl('');
      });

    // An attach result or error describes the brief it was made for. The parent swaps briefs
    // under a mounted panel, so without this the previous brief's "attached" banner and list id
    // read as the new brief's. Compose state is left alone: those lists exist regardless, and
    // `composeAttempted` must keep blocking a duplicate compose.
    toObservable(this.briefId)
      .pipe(distinctUntilChanged(), pairwise(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.attachingId.set(null);
        this.attachResult.set(null);
        this.attachError.set(null);
      });

    toObservable(this.initialEventUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((url) => {
        // Seed only; never overwrite a URL the operator has already typed.
        if (url && this.eventUrlControl.pristine) {
          this.eventUrlControl.setValue(url);
          // The brief already names the event, so it is shown rather than asked for again.
          this.eventSettled.set(true);
          // The event step is done before the operator sees it, so the flow opens past it. The
          // brief's page can land after the tab was first placed (the handoff sets both at once),
          // which left the flow parked on an Event step with nothing to do.
          this.stepPlaced = false;
          if (this.active() && !this.audienceReadPending()) {
            this.placeStep();
          }
        }
      });

    // A DIFFERENT event's brief arriving under this mounted panel starts it over, as a project
    // switch does. The parent hands Plan's next event to the same component, and the `briefId`
    // reset above clears only the attach state -- so event A's discovery, ticks and identity
    // survived, and a compose then sent A's lists (and A's event name into the list names) with
    // B's brief id. The same event re-proceeded, or another email stage for it, keeps the operator's
    // selection (how the event is identified is below).
    //
    // An EMPTY URL means "no brief right now", not "a different event", so it is skipped and the
    // comparison is against the last NON-empty one. Every stage change and every return to Plan
    // clears the brief first, so a plain previous/next pair saw A -> '' and wiped the same event's
    // work. From no event at all is not a change either: a brief arriving for an exploratory
    // session the operator started by hand is the same work.
    //
    // A discovery still STREAMING counts as work too: `hasDiscovered` turns true only on the final
    // frame, while `identity` and the lists land earlier, so B's brief arriving mid-stream let A's
    // frames finish under it.
    //
    // The work's event is the URL it was DISCOVERED for when the operator edited the field, and the
    // advertised URL only while it is pristine. Comparing advertised URLs alone missed an edit:
    // advertised A, discovered B by hand, A handed back -- "A -> A" -- and B's lists were composed
    // with A's brief.
    //
    // The EVENT is identified by `eventKey` (slug, then name, then URL), not by URL alone: two events
    // with no registration URL, or sharing one, otherwise looked identical.
    //
    // FAIL-SAFE where these disagree: a different event KEY always starts over, even when the
    // operator had discovered the incoming event's URL by hand. Two events can share a URL, and the
    // cost of a wrong guess is A's lists composed with B's brief; the cost of the reset is re-running
    // a discovery. Within the same key, a corrected advertised URL, or edited work discovered for a
    // different URL, also starts over. Only the FIRST brief after exploratory work keeps it, when
    // that work was discovered for the URL the brief advertises.
    toObservable(computed(() => ({ key: this.eventKey().trim().toLowerCase() || this.initialEventUrl(), url: this.initialEventUrl() })))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ key: nextKey, url: advertised }) => {
        if (nextKey === '') {
          return;
        }
        const previousKey = lastEventKey;
        const previousUrl = lastAdvertisedUrl;
        lastEventKey = nextKey;
        lastAdvertisedUrl = advertised;
        const differentEvent = this.isDifferentEvent(previousKey, nextKey, previousUrl, advertised);
        // Work started without discovery (a created, reused or searched list; a planned event; a
        // create in flight) belongs to its event as much as discovered lists do.
        const handWork = this.hasHandWork();
        if (handWork && differentEvent) {
          this.resetForNewContext(this.projectSlug());
          this.resetEventUrl(advertised);
          return;
        }
        if (!(this.hasDiscovered() || this.discovering())) {
          // No discovery yet, but a TYPED URL is work too: the seed below never overwrites a dirty
          // field, so a URL typed for event B survived into event C's brief and the next discovery
          // composed B's lists with C's brief id. Reseed it; nothing else exists to reset.
          // Only for a different EVENT: a later update to the same event's brief must not clobber
          // what the operator typed over the seed. For the FIRST brief (no key yet -- a first visit,
          // or just after a foundation switch) the first-brief rule decides: a typed URL is kept
          // only when that brief advertises it, the same rule discovered work is held to.
          const reseed = previousKey !== '' ? previousKey !== nextKey : differentEvent;
          if (reseed && this.eventUrlControl.dirty) {
            this.resetEventUrl(advertised);
          }
          return;
        }
        if (!differentEvent) {
          return;
        }
        this.resetForNewContext(this.projectSlug());
        this.resetEventUrl(advertised);
      });

    // Where to open the guided flow: on the first unfinished step, once the brief's own audience is
    // known. Before that, a restored audience would arrive under a tab already opened on "Who to
    // reach" and the operator would be asked for lists the email already has.
    toObservable(computed(() => ({ active: this.active(), settled: !this.audienceReadPending() })))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ active, settled }) => {
        if (active && settled) {
          this.placeStep();
        }
      });

    // Once the audience is attached the review step is done: move on to the quality check, so the
    // operator is not left on a step with nothing more to do. Only from Review: an attach made from
    // a past send under "Who to reach" is reviewed first.
    toObservable(this.selectionAttached)
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((attached) => {
        if (attached && this.currentStep() === 'review') {
          this.currentStep.set('qa');
        }
      });

    // The one draft the tab makes on its own: an EVENT email arriving with its event page, no
    // audience yet and nothing chosen is drafted from that page at once, so the operator reviews a
    // proposal rather than starting from a blank builder. Read-only: nothing is created until they
    // preview and confirm. Each project and page is drafted once; a draft the operator cleared is
    // not redone behind their back. The survey surface drafts from its own text instead.
    toObservable(
      computed(() => ({
        active: this.active(),
        // The event the brief supplied or the operator picked: never a page still being typed,
        // which would draft from every partial address along the way.
        url: this.eventSettled() ? this.eventUrlValue().trim() : '',
        project: this.projectSlug(),
        ready: this.capabilitiesKnown() && !this.degraded() && !this.selectionLocked() && !this.customCreating(),
        known: !this.audienceUnknown(),
        skip: this.newsletterBrand().trim() !== '' || this.surveySourceText().trim() !== '',
      }))
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ active, url, project, ready, known, skip }) => {
        if (!active || url === '' || project === '' || !ready || !known || skip) {
          return;
        }
        // Never over criteria filled in by hand: the draft applies a preset, which starts the
        // builder over. A plan the pick itself recorded is not hand work, or a picked event would
        // never be drafted (`hasHandWork`).
        if (
          this.existingAudience() !== null ||
          this.hasDiscovered() ||
          this.discovering() ||
          this.eventDraftActive() ||
          this.draftedEventUrl() !== '' ||
          this.customEditing() ||
          this.hasHandWork(true)
        ) {
          return;
        }
        const key = `${project}\n${url}`;
        if (this.autoDraftedFor === key) {
          return;
        }
        this.autoDraftedFor = key;
        this.onGenerateEventPlan();
      });

    // The newsletter path, in place of discovery. Runs when the tab is shown for a brand and nothing
    // has been discovered yet -- including after the event-key handler above reset the tab for a
    // different issue, which is what makes the new issue's precedent load.
    toObservable(computed(() => ({ brand: this.newsletterBrand().trim(), active: this.active(), project: this.projectSlug() })))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ brand, active, project }) => {
        if (brand === '' || !active || project === '' || this.hasDiscovered() || this.discovering()) {
          return;
        }
        this.startNewsletterAudience(brand);
      });

    // Disabling a reactive control has to go through the control, not a `[disabled]` binding on the
    // input: the binding fights the directive and Angular warns it can produce a
    // changed-after-checked error. Every other action here is a plain button, so this is the only
    // control that needs it.
    //
    // Locked only once the connection is KNOWN to be unusable. "Still checking" also reads as
    // degraded, and locking then silently swallowed a URL typed in the first seconds -- the box
    // looked editable and discarded every keystroke (found in the browser test). Typing a URL is
    // harmless; every action that uses it stays disabled until the check answers.
    toObservable(computed(() => this.capabilitiesKnown() && this.degraded()))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((degraded) => {
        if (degraded) {
          this.eventUrlControl.disable({ emitEvent: false });
        } else {
          this.eventUrlControl.enable({ emitEvent: false });
        }
      });
  }

  // === Protected Methods: discovery ===
  /**
   * The only way the stranded-compose warning clears: an explicit acknowledgement -- and only once
   * the abandoned request has SETTLED. While it is still on the wire the lists may not exist yet,
   * so "I have checked HubSpot" could be answered truthfully and then be wrong a moment later, and
   * clearing the marker re-permitted a compose that duplicates them.
   */
  protected onDismissStranded(): void {
    if (this.composeOnWire()) {
      return;
    }
    this.composeStranded.set(false);
    this.strandedProject.set('');
  }

  /**
   * An event was picked from the list: its page becomes the event page, as if it had been typed.
   * Work built for another event page (discovered lists, a selection, a draft) is cleared first, once
   * confirmed: kept, its lists would go out under the new event's registrants suppression and QA.
   */
  protected onEventPicked(event: CampaignUpcomingEvent, confirmed = false): void {
    // Not while a write or a custom create is on the wire: the reset below would discard its outcome
    // and release the duplicate-prevention latch mid-write, as `onDiscover` refuses for the same reason.
    // Nor while the selection is locked (degraded, or a compose attempted), as the picker and every
    // other event change are.
    if (this.selectionLocked() || this.composing() || this.composeOnWire() || this.attachInFlight() || this.customCreating()) {
      return;
    }
    // A draft still being planned is work for the old event too: its criteria sit in the builder
    // before any list exists.
    const otherEvent =
      event.url !== this.eventUrlControl.value.trim() &&
      (this.hasDiscovered() ||
        this.discovering() ||
        this.inclusion().size > 0 ||
        this.exclusion().size > 0 ||
        this.draftedEventUrl() !== '' ||
        this.eventDraftActive());
    if (otherEvent && !confirmed) {
      this.pendingPick.set(event);
      this.pendingStartOver.set('pick');
      return;
    }
    this.pendingPick.set(null);
    this.pendingStartOver.set(null);
    if (otherEvent) {
      this.resetRunState();
    }
    this.pickedEvent.set(event);
    // The picked event is the event the audience is for, so its current registrants can be
    // suppressed without first drafting from the event page.
    this.onEventPlanned({ eventName: event.name, brandShort: '', eventDates: [event.startDate, event.endDate].filter((d): d is string => !!d) });
    this.eventUrlControl.setValue(event.url);
    this.eventUrlControl.markAsDirty();
    this.eventSettled.set(true);
    // The event is settled: on to who to reach, without a second click.
    if (this.currentStep() === 'event') {
      this.currentStep.set('reach');
    }
  }

  /** Reopen the event choice. Nothing is cleared: the drafted or discovered work starts over only when a draft or discovery runs for the new page. */
  protected onChangeEvent(): void {
    this.eventSettled.set(false);
    this.currentStep.set('event');
  }

  /** Keep the page typed into the field as the event, when it is an http(s) address. */
  protected onUseTypedEvent(): void {
    if (this.canUseTypedEvent()) {
      this.eventSettled.set(true);
      if (this.currentStep() === 'event') {
        this.currentStep.set('reach');
      }
    }
  }

  // === Protected Methods: guided steps ===
  /** A step chosen on the rail. */
  protected onSelectStep(step: AudienceGuidedStep): void {
    if (!this.guidedStepKeys().includes(step)) {
      return;
    }
    this.currentStep.set(step);
    this.scrollTo('campaigns-audience-step-rail');
  }

  protected onStepBack(): void {
    const keys = this.guidedStepKeys();
    const index = keys.indexOf(this.currentStep());
    if (index > 0) {
      this.onSelectStep(keys[index - 1]);
    }
  }

  protected onStepNext(): void {
    const keys = this.guidedStepKeys();
    const index = keys.indexOf(this.currentStep());
    if (index >= 0 && index < keys.length - 1) {
      this.onSelectStep(keys[index + 1]);
    }
  }

  /** The footer's primary action: Next, the attach, or on to Implement. */
  protected onFooterAction(): void {
    const action = this.footerAction();
    if (action.disabled) {
      return;
    }
    switch (action.kind) {
      case 'next':
        this.onStepNext();
        return;
      case 'attach':
        this.onUseSelectionDirectly();
        return;
      default:
        this.continueToEmail.emit();
    }
  }

  /** A step's label, as the rail shows it. */
  protected guidedStepLabel(step: AudienceGuidedStep): string {
    return AUDIENCE_GUIDED_STEPS.find((entry) => entry.key === step)?.label ?? '';
  }

  /**
   * `confirmed` is true when the operator has accepted starting over (see `pendingStartOver`):
   * discovery resets the run, which wipes lists included, excluded, created or planned by hand.
   */
  protected onDiscover(confirmed = false, keepBuilder = false): void {
    const eventUrl = this.eventUrlControl.value.trim();
    // Not while an attach is on the wire, either. Discovery resets the run, which discards that
    // attach's reply -- so its outcome, success or error, would never be shown for the brief it was
    // recorded against. Likewise a custom create: the reset would discard even its success.
    if (this.degraded() || this.discovering() || this.attachInFlight() || this.customCreating() || eventUrl.length === 0) {
      return;
    }
    // Refused HERE rather than re-locking after the reset. `composeAttempted` is the
    // duplicate-prevention latch and resetRunState clears it, so a same-url rerun used to
    // rebuild an identical selection with compose live again. Restoring the latch afterwards
    // was worse: it re-locked grids whose contents, result banner and HubSpot link the reset
    // had already wiped, leaving untickable lists and a disabled Compose with no explanation.
    // Returning early keeps the composed result — and its link — on screen, which is the thing
    // the operator actually needs. A different url is a different event and still starts over.
    if (this.composeAttempted() && eventUrl === this.composedEventUrl()) {
      return;
    }
    // Discovering the very page the draft was made from adds that event's existing lists beside
    // the draft. One event still drives the draft, the registrants suppression and QA, so nothing
    // needs to start over and the drafted, created or picked lists stay as they are.
    const joinsDraft = !confirmed && this.joinsDraft(eventUrl);
    // Any other hand work is lost to the reset below, so it is wiped only once the operator says
    // so -- the same test the event-change reset uses.
    if (!confirmed && !joinsDraft && this.hasHandWork()) {
      this.pendingStartOver.set('discover');
      return;
    }
    this.pendingStartOver.set(null);

    if (joinsDraft) {
      const kept = this.draftDiscovery;
      if (kept !== null && kept.url === eventUrl) {
        // The draft's opt-in lookup already scanned this page: show what it found.
        this.discoveredEventUrl.set(eventUrl);
        this.discoveryError.set(null);
        this.identity.set(kept.identity);
        this.handleDiscoveryEvent({ type: 'discovered', data: kept.result });
        return;
      }
    } else {
      // Reset the PREVIOUS run first, then mark the new one active. The other order left
      // resetRunState clearing the `discovering` it had just been set to — so the spinner never
      // appeared and the Discover button stayed live, letting a second click launch an
      // overlapping SSE request against the same panel.
      this.resetRunState(!keepBuilder);
    }
    this.discoveredEventUrl.set(eventUrl);
    this.discovering.set(true);
    this.discoveryError.set(null);
    this.progressMessage.set('Starting discovery...');
    // Captured AFTER resetRunState, which has just incremented the generation — this stream
    // belongs to the run it starts. The SSE stream needed this most of all: it is the one that
    // repopulates identity and the discovered list ids, so a late frame from project A would
    // restore A's ids after the panel is scoped to project B, and the follow-up lookups would
    // then run against B carrying them.
    const run = this.runGeneration;

    this.campaignService
      .discoverAudience(this.projectSlug(), { eventUrl })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event: SSEEvent<AudienceDiscoverySSEEventType>) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.handleDiscoveryEvent(event);
        },
        error: (httpErr: HttpErrorResponse) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.discoveryError.set(serverAuthoredMessage(httpErr, 'Audience discovery failed'));
          this.discovering.set(false);
          this.progressMessage.set(null);
        },
        complete: () => {
          if (run !== this.runGeneration) {
            return;
          }
          this.discovering.set(false);
          this.progressMessage.set(null);
        },
      });
  }

  // === Protected Methods: selection ===
  protected onToggleDiscovered(listId: string): void {
    const list = this.discoveredLists().find((candidate) => candidate.listId === listId);
    this.dropExclusion(listId);
    this.toggle(this.inclusion, listId, list?.name ?? listId);
    this.reconcileOptInOwnership();
  }

  /** Step 2's Exclude: marks (or unmarks) a discovered list as an exclusion. */
  protected onToggleExclude(listId: string): void {
    const list = this.discoveredLists().find((candidate) => candidate.listId === listId);
    this.onExcludeList({ listId, name: list?.name ?? listId });
  }

  /**
   * Marks a list as an exclusion -- its contacts are kept off the send -- or unmarks it if it is
   * already one. Marking it removes it from the included lists: a list cannot be both.
   */
  protected onExcludeList(list: AudienceListRef): void {
    if (this.selectionLocked() || list.listId === '') {
      return;
    }
    const next = new Map(this.exclusion());
    if (next.has(list.listId)) {
      next.delete(list.listId);
    } else {
      next.set(list.listId, list.name);
      if (this.inclusion().has(list.listId)) {
        const inclusion = new Map(this.inclusion());
        inclusion.delete(list.listId);
        this.inclusion.set(inclusion);
      }
    }
    this.exclusion.set(next);
    this.invalidatePreview();
    this.reconcileOptInOwnership();
  }

  protected onRemoveExclusion(listId: string): void {
    if (this.selectionLocked()) {
      return;
    }
    this.dropExclusion(listId);
    this.invalidatePreview();
  }

  protected onToggleSuppression(key: string): void {
    const list = this.suppressionLists().find((candidate) => candidate.key === key);
    // Stored key -> resolved list id: the key is the selection identity, the id is what compose
    // and the conflict check need. An unresolved row cannot reach here (the grid refuses to emit
    // for an empty list id) except the current-registrants row whose list is created on attach,
    // stored as '' until a reload fills its id in.
    if (list !== undefined) {
      if (list.category === 'current_registrants') {
        this.registrantsSuppressionTouched = true;
      }
      this.toggle(this.suppression, key, list.listId);
    }
  }

  /** Ticks or unticks every resolved standard row at once: the grid shows them as one entry. */
  protected onToggleStandardSuppression(change: AudienceStandardSuppressionToggle): void {
    const rows = new Map(this.suppressionLists().map((list) => [list.key, list]));
    const next = new Map(this.suppression());
    change.keys.forEach((key) => {
      const row = rows.get(key);
      if (row === undefined || row.listId === '') {
        return;
      }
      // A list already included stays included, as when the rows are seeded.
      if (change.selected && !this.inclusion().has(row.listId)) {
        next.set(key, row.listId);
      } else if (!change.selected) {
        next.delete(key);
      }
    });
    this.suppression.set(next);
    this.invalidatePreview();
  }

  protected onAddListBrief(list: AudienceListBrief): void {
    this.add(list.listId, list.name);
  }

  protected onAddMasterList(list: AudienceMasterListBrief): void {
    this.add(list.listId, list.name);
  }

  /**
   * Ticks a past send's whole selection: every resolvable included list, and every suppression
   * list. A suppression list that is also a standard grid row is ticked THROUGH its grid key so
   * the grid shows it ticked; any other is stored under a `copied:` key with its name kept here.
   */
  protected onCopySelection(email: AudienceLastSentEmail): void {
    if (this.selectionLocked()) {
      return;
    }
    const inclusion = new Map(this.inclusion());
    email.includedLists.filter((list) => !list.missing).forEach((list) => inclusion.set(list.listId, list.name));
    const suppression = new Map(this.suppression());
    const copiedNames = new Map(this.copiedSuppressionNames());
    const alreadyExcluded = new Set(suppression.values());
    email.suppressionLists
      .filter((list) => !list.missing && !alreadyExcluded.has(list.listId))
      .forEach((list) => {
        const gridRow = this.suppressionLists().find((row) => row.listId === list.listId);
        if (gridRow) {
          suppression.set(gridRow.key, list.listId);
        } else {
          suppression.set(`copied:${list.listId}`, list.listId);
          copiedNames.set(list.listId, list.name);
        }
      });
    this.inclusion.set(inclusion);
    [...inclusion.keys()].forEach((listId) => this.dropExclusion(listId));
    this.suppression.set(suppression);
    this.copiedSuppressionNames.set(copiedNames);
    this.invalidatePreview();
  }

  /**
   * Attaches a past send's include lists directly -- however many it had, with no master list built
   * -- excluding that send's suppression lists AND whatever is ticked or marked Exclude here, so the
   * mandatory step-3 suppression always applies.
   */
  protected onUseSendLists(email: AudienceLastSentEmail, confirmed = false): void {
    const includes = email.includedLists.filter((list) => !list.missing).map((list) => list.listId);
    if (includes.length === 0 || !this.canUseExistingMaster()) {
      return;
    }
    // The past send's own exclusions join the request, and can complete the standard set.
    const extras = email.suppressionLists.map((list) => list.listId);
    if (!confirmed && this.askToConfirmReuse({ kind: 'send', id: email.emailId, label: `the lists of "${email.emailName}"`, creates: '' }, extras)) {
      return;
    }
    this.attachExisting(
      email.emailId,
      includes,
      email.suppressionLists.map((list) => list.listId),
      `Same lists as the earlier send "${email.emailName}"`
    );
  }

  /**
   * Attaches an existing master list, with whatever suppression is ticked in step 3.
   *
   * Gated on a SETTLED suppression read, like `canUseSelectionDirectly`. This path submits
   * `excludeIds()` -- the operator's ticked suppressions -- and while that lookup is pending or
   * failed the set is empty for a reason that has nothing to do with the operator's intent. It
   * would record a send audience with NO exclusions before anyone could review them.
   *
   * Prior-send reuse is gated the same way now: it adds the ticked suppressions to the earlier
   * send's own, so at least one must be ticked and the lookup must have settled.
   */
  protected onUseMasterList(list: AudienceMasterListBrief, confirmed = false): void {
    if (!this.canUseExistingMaster()) {
      return;
    }
    if (!confirmed && this.askToConfirmReuse({ kind: 'master', id: list.listId, label: `"${list.name}"`, creates: '' }, [])) {
      return;
    }
    this.attachExisting(list.listId, [list.listId], [], '');
  }

  /** Sends to every selected list directly, with the ticked suppression — no master list built. */
  protected onUseSelectionDirectly(confirmed = false): void {
    if (!this.canUseSelectionDirectly()) {
      return;
    }
    // "Nothing new is created" holds only when neither list attach may create is missing.
    if (!confirmed && this.writeCreates().length > 0) {
      this.pendingReuseAttach.set(null);
      this.attachConfirmedFor.set(this.attachKey('selection'));
      this.scrollTo('campaigns-audience-use-direct-cancel', true);
      return;
    }
    const entries = this.inclusionEntries();
    const names = entries.map((entry) => entry.name);
    // Bounded to what the BFF stores: a long run of list names otherwise failed the whole attach.
    const full = entries.length === 1 ? '' : `${entries.length} lists: ${names.join(', ')}`;
    const summary = full.length > AUDIENCE_INCLUSION_SUMMARY_MAX_LENGTH ? `${full.slice(0, AUDIENCE_INCLUSION_SUMMARY_MAX_LENGTH - 1)}…` : full;
    this.attachExisting(
      'selection',
      entries.map((entry) => entry.listId),
      [],
      summary
    );
  }

  protected onRemoveSuppression(key: string): void {
    if (this.selectionLocked()) {
      return;
    }
    const next = new Map(this.suppression());
    if (key === AUDIENCE_STANDARD_SUPPRESSION_GROUP_KEY) {
      // The standard rows go as one, as the grid's single toggle drops them.
      this.suppressionLists()
        .filter((list) => list.category === 'standard')
        .forEach((list) => next.delete(list.key));
    } else {
      next.delete(key);
    }
    this.suppression.set(next);
    this.invalidatePreview();
  }

  protected onAddSearchResult(list: AudienceListSearchResult): void {
    this.add(list.listId, list.name);
  }

  // === Protected Methods: custom audiences ===
  /** The event an event audience was planned from, so QA judges against it. */
  protected onEventPlanned(event: AudienceDiscoveredEvent): void {
    this.plannedEvent.set(event);
    if (this.inclusion().size > 0) {
      this.ensureSuppressionLoaded();
    }
  }

  /** A list the custom builder created joins Include like any hand-added list. */
  protected onCustomCreated(list: AudienceComposedList): void {
    this.add(list.listId, list.name);
    this.ensureSuppressionLoaded();
    this.settleDraftList(list.listId);
    this.advanceFromReach();
  }

  /** An existing list the builder suggested and the operator chose to reuse. */
  protected onCustomReuse(list: AudienceListSearchResult): void {
    this.add(list.listId, list.name);
    this.ensureSuppressionLoaded();
    // Reusing an existing list in place of the draft's is the draft's list existing, as a create is:
    // without this the held opt-ins waited forever with no way to add them.
    this.settleDraftList(list.listId);
    this.advanceFromReach();
  }

  /**
   * The event audience the model plans from the event page itself (the service reads it), so no
   * discovery is needed first. Not location-scoped unless the operator asks: the host city and
   * country are an explicit choice, never the default. It is drafted into the custom
   * builder, so the same review, property checks, preview and confirmation apply.
   */
  protected onGenerateEventPlan(confirmed = false, visitorsOnly = false): void {
    const url = this.eventUrlControl.value.trim();
    if (url === '' || this.degraded() || this.selectionLocked() || this.customCreating()) return;
    // Lists discovered for ANOTHER event page must not be mixed with this one: discovery's event
    // would keep driving QA and the registrants suppression while the draft planned a different
    // event. Drafting it starts over, once confirmed, so one event drives all three.
    // Build-only work counts too: a list created or reused for event A's draft must not stay in the
    // send once event B's draft takes over the registrants suppression and QA.
    const otherDiscovery = (this.hasDiscovered() || this.discovering()) && url !== this.discoveredEventUrl();
    const otherDraft = this.draftedEventUrl() !== '' && url !== this.draftedEventUrl() && this.hasHandWork();
    const otherEvent = otherDiscovery || otherDraft;
    if (otherEvent && !confirmed) {
      this.pendingVisitorsOnly = visitorsOnly;
      this.pendingStartOver.set('draft');
      return;
    }
    this.pendingStartOver.set(null);
    this.pendingVisitorsOnly = false;
    if (otherEvent) {
      // The preset below resets the builder itself; bumping its reset key as well would clear the
      // preset it is about to apply.
      this.resetRunState(false);
    }
    this.mode.set('build');
    this.draftedEventUrl.set(url);
    this.eventDraftActive.set(true);
    // A re-draft of the same page while the earlier draft's list is still included keeps that list
    // as the draft's list, and its opt-ins stay owned by it: dropped here, removing that list later
    // would leave the opt-ins alone in Include (a send to only the portfolio-wide newsletter list).
    const keptList = this.draftListId();
    // A visitors-only draft replaces an earlier draft of the page rather than joining it: kept, that
    // list's registrants and enrollees would still be in the send.
    if (visitorsOnly && keptList !== null && this.inclusion().has(keptList)) {
      const next = new Map(this.inclusion());
      next.delete(keptList);
      this.inclusion.set(next);
      this.invalidatePreview();
    }
    const keepDraft = !otherEvent && !visitorsOnly && keptList !== null && this.inclusion().has(keptList);
    const carried = keepDraft ? this.optIns().added : [];
    if (!keepDraft) {
      this.draftListId.set(null);
      this.optInsDeclined.clear();
    }
    if (visitorsOnly) {
      this.dropDraftOptIns();
    } else {
      this.lookUpOptIns(url, carried);
    }
    this.customPreset.set({
      version: ++this.customPresetVersion,
      eventUrl: url,
      request: visitorsOnly
        ? 'Visitors of the event page only. No past registrants, no education enrollees, no location limit. Anyone who registered for this edition is suppressed separately.'
        : "Event audience, not limited to any location: this event's own past registrants (its earlier editions only, never other events in the same place), " +
          "education enrollees limited to the brand's own courses, and visitors of the event page.",
    });
  }

  /**
   * Re-reads the suppression rows after a failed load, keeping the run, the ticks and any compose
   * lock. A failed reload after a compose otherwise left attach blocked with no way back short of
   * reloading the page: rediscovery of the same URL is refused once a compose ran.
   */
  protected onRetrySuppression(): void {
    if (this.suppressionFailed() && !this.suppressionLoading()) {
      this.reloadSuppressionRows();
    }
  }

  /** Looks the draft's opt-in lists up again after a failed lookup. The draft and its lists are untouched. */
  protected onRetryOptIns(): void {
    const url = this.draftedEventUrl();
    if (url === '' || this.optIns().status !== 'failed' || this.degraded()) return;
    this.lookUpOptIns(url, this.optIns().added);
  }

  /** Runs the Discover or draft the operator confirmed starting over for. */
  protected onConfirmStartOver(): void {
    const action = this.pendingStartOver();
    // The visitors-only choice belongs to the draft that asked; a confirmed Discover must not
    // leave it armed for the next Draft from event page.
    const visitorsOnly = this.pendingVisitorsOnly;
    const picked = this.pendingPick();
    const redraft = this.pendingSurveyRedraft();
    this.pendingVisitorsOnly = false;
    this.pendingPick.set(null);
    this.pendingSurveyRedraft.set(null);
    this.pendingStartOver.set(null);
    if (action === 'discover') {
      this.onDiscover(true);
    } else if (action === 'draft') {
      this.onGenerateEventPlan(true, visitorsOnly);
    } else if (action === 'pick' && picked !== null) {
      this.onEventPicked(picked, true);
    } else if (action === 'survey' && redraft !== null && !this.selectionLocked() && !this.customCreating()) {
      this.applySurveyAudience(redraft.stage, redraft.sourceText, true);
    }
  }

  protected onCancelStartOver(): void {
    this.pendingVisitorsOnly = false;
    this.pendingPick.set(null);
    this.pendingSurveyRedraft.set(null);
    this.pendingStartOver.set(null);
  }

  /**
   * The operator renamed or removed the squatting list in HubSpot. A 409 compose created no master,
   * so its latch is released too; the rows are reloaded so a standing list created before the
   * refusal, or a registrants list now free to create, shows as it is.
   */
  protected onNameConflictResolved(): void {
    const conflict = this.listNameConflict();
    if (conflict === null) {
      return;
    }
    this.listNameConflict.set(null);
    if (conflict.fromCompose) {
      this.composeAttempted.set(false);
      this.composedEventUrl.set('');
    }
    this.reloadSuppressionRows();
  }

  protected onSetMode(mode: AudienceBuildMode): void {
    // One event page field serves both modes in this layout, so there is no second input to refresh.
    this.mode.set(mode);
    if (mode === 'reuse') {
      this.discoverOnArrival();
    }
  }

  /** Arrow, Home and End keys move between the mode tabs, as the WAI-ARIA tabs pattern expects. */
  protected onModeKeydown(event: KeyboardEvent): void {
    const modes = this.modeOptions.map((option) => option.mode);
    const at = modes.indexOf(this.mode());
    let next = at;
    if (event.key === 'ArrowRight') next = (at + 1) % modes.length;
    else if (event.key === 'ArrowLeft') next = (at - 1 + modes.length) % modes.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = modes.length - 1;
    else return;
    event.preventDefault();
    // An arrow key only moves along the tab strip, and may be passing through on the way to
    // another tab. It never starts discovery (a paid run that resets the tab): a click or Enter
    // on the tab does, through `onSetMode`, and so does the Discover button.
    this.mode.set(modes[next]);
    this.scrollTo(`campaigns-audience-mode-${modes[next]}`, true);
  }

  /**
   * Takes the operator to a step a hint names, switching mode first when the step lives in the
   * other one. Hints used to say "under X above", which pointed at nothing in the other mode.
   */
  protected onGoToStep(step: AudienceStepKey): void {
    if (step === 'discover' || step === 'include' || step === 'reuse' || step === 'gaps') {
      this.mode.set('reuse');
    }
    // The section lives inside a guided step, which has to be the one open before it can be seen.
    this.currentStep.set(AUDIENCE_STEP_TO_GUIDED[step]);
    // Focus, not only scroll: from the summary bar at the bottom, keyboard and screen-reader users
    // otherwise kept their place there and tabbed out of the builder. Focusing scrolls it into view.
    this.scrollTo(`campaigns-audience-step-${step}`, true);
  }

  protected onReadinessAction(action: AudienceReadinessAction): void {
    if (action === 'retry-audience-read') this.retryAudienceRead.emit();
    else this.retryBrief.emit();
  }

  /** An opt-in list the lookup found but did not add (one per signal is added). */
  protected onAddOptIn(list: AudienceDiscoveredList): void {
    if (this.selectionLocked()) return;
    this.add(list.listId, list.name);
    this.ensureSuppressionLoaded();
  }

  /** Compose creates real HubSpot lists, so the first click asks; only the confirmation composes. */
  protected onRequestCompose(): void {
    if (!this.canCompose()) return;
    this.composeConfirmedFor.set(this.writeRequestKey());
    // The Compose button leaves the DOM as the confirmation replaces it, so focus moves into the
    // confirmation -- to Cancel, the safe default for a create that cannot be undone.
    this.scrollTo('campaigns-audience-compose-cancel', true);
  }

  protected onConfirmCompose(): void {
    if (!this.composeConfirming()) {
      return;
    }
    this.composeConfirmedFor.set(null);
    this.onComposeMaster();
  }

  protected onCancelCompose(): void {
    this.composeConfirmedFor.set(null);
    this.scrollTo('campaigns-audience-compose', true);
  }

  /** Direct attach that creates a list asks first, naming the lists, as compose does. */
  protected onConfirmUseSelection(): void {
    if (!this.attachConfirming()) {
      return;
    }
    this.attachConfirmedFor.set(null);
    this.onUseSelectionDirectly(true);
  }

  protected onCancelUseSelection(): void {
    const reuse = this.pendingReuseAttach();
    this.attachConfirmedFor.set(null);
    this.pendingReuseAttach.set(null);
    // Back to the button the confirmation was opened from: its Cancel leaves the DOM with it.
    if (reuse === null) {
      this.scrollTo('campaigns-audience-use-direct', true);
    } else {
      this.scrollTo(reuse.kind === 'master' ? `audience-last-sent-master-use-${reuse.id}` : `audience-last-sent-use-${reuse.id}`, true);
    }
  }

  /** Runs the step-4 reuse attach the operator confirmed. */
  protected onConfirmReuseAttach(): void {
    const pending = this.reuseAttachConfirming();
    this.attachConfirmedFor.set(null);
    this.pendingReuseAttach.set(null);
    if (pending === null) {
      return;
    }
    if (pending.kind === 'master') {
      const list = this.reuseMasterLists().find((candidate) => candidate.listId === pending.id);
      if (list) this.onUseMasterList(list, true);
    } else {
      const email = this.lastSentEmails().find((candidate) => candidate.emailId === pending.id);
      if (email) this.onUseSendLists(email, true);
    }
  }

  /** "Or use an existing list": the list joins Include in any mode, ready to attach or compose. */
  protected onUseExistingList(list: AudienceListSearchResult): void {
    this.add(list.listId, list.name);
    this.ensureSuppressionLoaded();
    // A list picked by hand is not the draft's: a draft still waiting for its list offers its
    // opt-ins by hand instead of promising an add that may never come.
    if (this.eventDraftActive() && this.draftListId() === null) {
      this.releasePendingOptIns();
    }
  }

  /** The operator started the custom builder over: the event draft, and its automatic opt-ins, are gone. */
  protected onCustomStartedOver(): void {
    if (this.eventDraftActive()) {
      this.releasePendingOptIns();
    }
  }

  protected onSelectAllDiscovered(lists: AudienceListRef[]): void {
    if (this.selectionLocked()) return;
    for (const list of lists) {
      this.add(list.listId, list.name);
    }
  }

  protected onClearDiscovered(listIds: string[]): void {
    if (this.selectionLocked()) return;
    const next = new Map(this.inclusion());
    for (const id of listIds) {
      next.delete(id);
    }
    this.inclusion.set(next);
    this.invalidatePreview();
    this.reconcileOptInOwnership();
  }

  /** The exact number of distinct contacts the ticked exclusions remove. Read-only. */
  protected onCountSuppression(): void {
    const listIds = [...this.countedExcludeIds()];
    if (this.degraded() || this.suppressionCounting() || listIds.length === 0 || this.suppressionCountTooMany()) {
      return;
    }
    const key = [...listIds].sort().join(',');
    const seq = ++this.suppressionCountSeq;
    this.suppressionCounting.set(true);
    this.suppressionCountError.set(null);
    this.campaignService
      .previewAudienceCount(this.projectSlug(), { listIds })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (count) => {
          if (seq !== this.suppressionCountSeq) return;
          this.suppressionCountResult.set({ key, count });
          this.suppressionCounting.set(false);
        },
        error: (httpErr: HttpErrorResponse) => {
          if (seq !== this.suppressionCountSeq) return;
          this.suppressionCountError.set(serverAuthoredMessage(httpErr, 'Failed to count the suppression lists'));
          this.suppressionCounting.set(false);
        },
      });
  }

  /**
   * Opens the custom builder for a missing signal. Speakers and registrants are deterministic
   * presets the operator still reviews (the event name must be the exact registration name);
   * the opt-in signals go through the model, whose property names the service then verifies.
   * Nothing is created until the operator previews and confirms in the builder.
   */
  protected onCreateForSignal(signal: AudienceSignal): void {
    if (this.customCreating()) return;
    // Another preset replaces the event draft, so its opt-ins no longer wait on a list: they are
    // offered to add by hand instead.
    this.releasePendingOptIns();
    // The builder lives in the Build view; switching there is what makes the preset visible.
    this.mode.set('build');
    this.scrollTo('campaigns-audience-custom');
    const eventName = this.identity()?.eventName ?? '';
    const editionName = withEventYear(eventName, this.identity()?.eventDates ?? []);
    const brand = this.identity()?.brandShort ?? '';
    const version = ++this.customPresetVersion;
    const pageUrl = this.eventUrlControl.value
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '');
    // The event has neither a registrants list nor a page-visitors list: one list holds both, as
    // the event draft builds it, rather than two lists the operator creates one after the other.
    const missing = this.missingSignals();
    const bothEventGaps = missing.includes('event_registration') && missing.includes('page_view');
    switch (signal) {
      // Edition names carry their year, and these filters match the name exactly.
      case 'event_speakers':
        this.customPreset.set({ version, criteria: { label: eventName, speakers: { scope: 'current', eventNames: editionName ? [editionName] : [] } } });
        return;
      case 'event_registration':
        this.customPreset.set({
          version,
          criteria: { label: eventName, registeredFor: editionName ? [editionName] : [], ...(bothEventGaps && pageUrl ? { pageViewUrls: [pageUrl] } : {}) },
        });
        return;
      case 'project_opt_in':
        this.customPreset.set({
          version,
          request: `Contacts opted in to ${brand || 'this project'}'s project emails, as a single inclusion list for ${eventName}`,
        });
        return;
      case 'lf_newsletter_opt_in':
        this.customPreset.set({ version, request: `Contacts opted in to the Linux Foundation newsletter, as a single inclusion list for ${eventName}` });
        return;
      case 'page_view':
        this.customPreset.set({
          version,
          criteria: { label: eventName, pageViewUrls: pageUrl ? [pageUrl] : [], ...(bothEventGaps && editionName ? { registeredFor: [editionName] } : {}) },
        });
        return;
      case 'education_enrollment':
        this.customPreset.set({
          version,
          request: `Contacts enrolled in ${brand || 'this brand'}'s education courses related to ${eventName}, as a single inclusion list with no location restriction`,
        });
        return;
    }
  }

  protected onRemoveInclusion(listId: string): void {
    // Taken out while a draft's lookup is loading: the lookup does not own it yet, so nothing else
    // records the choice, and a pick of that list would put it straight back. Offered instead.
    if (this.optIns().status === 'loading') {
      this.optInsDeclined.add(listId);
    }
    const next = new Map(this.inclusion());
    next.delete(listId);
    this.inclusion.set(next);
    this.invalidatePreview();
    this.reconcileOptInOwnership();
  }

  // === Protected Methods: manual search ===
  protected onSearch(query: string): void {
    // Bump first, so the early return below also invalidates anything in flight: clearing the
    // input must not be repopulated by a reply to the query the operator just deleted.
    const seq = ++this.searchSeq;
    if (query.length === 0) {
      this.searchResults.set([]);
      this.searching.set(false);
      return;
    }

    this.searching.set(true);
    const run = this.runGeneration;
    this.campaignService
      .searchAudienceLists(this.projectSlug(), query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          if (run !== this.runGeneration || seq !== this.searchSeq) {
            return;
          }
          this.searchResults.set(results);
          this.searching.set(false);
        },
        error: () => {
          // Guarded like the success arm above. The asymmetry was the gap: a project switch
          // mid-request let a stale ERROR clear the new run's results.
          if (run !== this.runGeneration || seq !== this.searchSeq) {
            return;
          }
          // A failed typeahead is not worth a banner — the operator's next keystroke retries it.
          this.searchResults.set([]);
          this.searching.set(false);
        },
      });
  }

  /** The "use an existing list" typeahead; guarded like `onSearch`, on its own state. */
  protected onExistingSearch(query: string): void {
    const seq = ++this.existingSearchSeq;
    if (this.existingSearchFallbacks !== null && this.existingSearchFallbacks.query !== query) {
      this.existingSearchFallbacks = null;
    }
    if (query.length === 0) {
      this.existingSearchResults.set([]);
      this.existingSearching.set(false);
      return;
    }
    this.existingSearching.set(true);
    const run = this.runGeneration;
    this.campaignService
      .searchAudienceLists(this.projectSlug(), query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          if (run !== this.runGeneration || seq !== this.existingSearchSeq) return;
          // A drafted search that found nothing tries the house list's next spelling. Only while the query is still the
          // one the draft put in: anything the operator typed is theirs, and its empty result stands.
          // The CONTROL's value, not only the query this answer is for: typing changes the control at once but reaches
          // `onExistingSearch` only after the debounce, so an answer landing in that window must not replace the typed text.
          const fallbacks = this.existingSearchFallbacks;
          const stillDrafted = this.existingSearchControl.value.trim() === query;
          if (results.length === 0 && fallbacks !== null && fallbacks.query === query && stillDrafted && fallbacks.rest.length > 0) {
            const [next, ...rest] = fallbacks.rest;
            this.existingSearchFallbacks = rest.length > 0 ? { query: next, rest } : null;
            this.existingSearchControl.setValue(next);
            return;
          }
          this.existingSearchResults.set(results);
          this.existingSearching.set(false);
        },
        error: () => {
          if (run !== this.runGeneration || seq !== this.existingSearchSeq) return;
          this.existingSearchResults.set([]);
          this.existingSearching.set(false);
        },
      });
  }

  /** The Exclusions typeahead: finds an existing list (a registrants or suppression list) to keep off the send. */
  protected onExcludeSearch(query: string): void {
    const seq = ++this.excludeSearchSeq;
    if (query.length === 0) {
      this.excludeSearchResults.set([]);
      this.excludeSearching.set(false);
      return;
    }
    this.excludeSearching.set(true);
    const run = this.runGeneration;
    this.campaignService
      .searchAudienceLists(this.projectSlug(), query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          if (run !== this.runGeneration || seq !== this.excludeSearchSeq) return;
          this.excludeSearchResults.set(results);
          this.excludeSearching.set(false);
        },
        error: () => {
          if (run !== this.runGeneration || seq !== this.excludeSearchSeq) return;
          this.excludeSearchResults.set([]);
          this.excludeSearching.set(false);
        },
      });
  }

  /** Suppresses a searched list and clears the search so the next one starts fresh. */
  protected onExcludeSearchResult(list: AudienceListSearchResult): void {
    if (this.exclusion().has(list.listId)) {
      return;
    }
    this.onExcludeList({ listId: list.listId, name: list.name });
    this.excludeSearchControl.setValue('');
  }

  // === Protected Methods: preview & compose ===
  protected onPreviewCount(): void {
    const listIds = [...this.inclusion().keys()];
    if (this.degraded() || this.previewing() || listIds.length === 0) {
      return;
    }

    this.previewing.set(true);
    const run = this.runGeneration;
    // The grids stay editable while a preview is in flight (`[disabled]` is `degraded()` only —
    // `previewing()` gates the button, not the selection), so the count must be attributed to the
    // selection it was actually computed from. `invalidatePreview()` bumps this on every edit.
    const seq = ++this.previewSeq;
    this.previewError.set(null);
    this.campaignService
      .previewAudienceCount(this.projectSlug(), { listIds })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (count) => {
          if (run !== this.runGeneration || seq !== this.previewSeq) {
            return;
          }
          this.previewCount.set(count);
          this.previewing.set(false);
        },
        error: (httpErr: HttpErrorResponse) => {
          // Guarded like the success arm above — a stale failure from the previous run must
          // not blame the new one, nor clear its in-flight spinner.
          if (run !== this.runGeneration || seq !== this.previewSeq) {
            return;
          }
          this.previewError.set(serverAuthoredMessage(httpErr, 'Failed to preview the audience size'));
          this.previewCount.set(null);
          this.previewing.set(false);
        },
      });
  }

  /**
   * Creates the master list in HubSpot, which excludes the selected suppressions directly (the
   * standard ones through the project's standing list, created on first use).
   *
   * There is deliberately no retry affordance after a create may have happened: compose is not
   * idempotent, so a second click can leave a second master behind. A partial result is surfaced
   * with a link or name into HubSpot so the operator can finish by hand. A 400 is the exception:
   * campaign-service refuses those (an include/suppression overlap, too many filter conditions, a
   * year-less edition) before creating or growing anything, so the operator may fix and retry.
   */
  protected onComposeMaster(): void {
    if (!this.canCompose()) {
      return;
    }

    const event = this.identity() ?? this.plannedEvent();
    // The options stay open with the result: the disclosure would otherwise hide what was composed.
    this.composeOpen.set(true);
    this.composing.set(true);
    this.composeOnWire.set(true);
    this.composeAttempted.set(true);
    this.composedEventUrl.set(this.eventUrlControl.value.trim());
    const run = this.runGeneration;
    this.composeError.set(null);
    this.composePartial.set(null);
    const dispatchBriefId = this.briefId();
    const dispatchProject = this.projectSlug();
    const dispatchScope = this.audienceScope();
    const registrantsCreated = this.registrantsToCreate() !== '';
    const dispatchContext = this.writeDispatchContext();
    const sentExclusions = this.sentExcludeIds();
    const sentExtraEditions = this.extraRegistrantsEvents();
    this.composeBriefId.set(dispatchBriefId);
    this.composeScope.set(dispatchScope);
    this.looseComposedMaster.set(null);
    // Scoped to the dispatch, like `briefId` below: the parent files the orphan warning by these.
    const unattached = (master: AudienceComposedList): void => {
      this.looseComposedMaster.set(master);
      this.rememberComposedMaster(master);
      this.reportUnattached(master, dispatchBriefId, dispatchProject, dispatchScope);
    };

    this.campaignService
      .composeAudienceMaster(this.projectSlug(), {
        listIds: [...this.inclusion().keys()],
        excludeListIds: sentExclusions,
        currentRegistrantsEvent: this.registrantsEvent() || undefined,
        currentRegistrantsEvents: sentExtraEditions.length ? [...sentExtraEditions] : undefined,
        eventUrl: this.eventUrlControl.value.trim() || undefined,
        brandShort: event?.brandShort,
        eventName: event?.eventName,
        eventDates: event?.eventDates,
        // The operator's own name wins over the derived `<YYQN> - <Brand> - <Event> - Master`.
        name: this.masterNameControl.value.trim() || undefined,
        // Read at DISPATCH, not in the reply arm. The reply arm runs after a network round trip,
        // by which point the parent may have moved to another brief -- and the attach upstream was
        // made against whatever was sent here, so this is the only value that describes what
        // actually happened.
        briefId: dispatchBriefId || undefined,
      })
      // Released when the REQUEST settles, whatever the run generation says about its reply.
      .pipe(
        finalize(() => this.composeOnWire.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (result) => {
          // A stale reply is still REPORTED to the parent when the project is unchanged: recorded, so
          // the parent shows what upstream now resolves; or unrecorded, so its per-brief "unattached
          // list" warning is filed -- the operator's only route back to a real, billed list. Both are
          // scoped by the dispatch, not by what is on screen. It is not added to THIS run's reuse
          // grid, which now belongs to another event.
          if (run !== this.runGeneration) {
            if (dispatchProject === this.projectSlug()) {
              if (result.recorded && result.audience) {
                this.audienceAttached.emit(result.audience);
              } else {
                this.reportUnattached(result.master, dispatchBriefId, dispatchProject, dispatchScope);
              }
            }
            return;
          }
          this.composeDispatch.set(dispatchContext);
          if (registrantsCreated) {
            this.adoptCreatedRegistrantsId(result.suppressionListIds, sentExclusions, result.suppression?.listId);
          }
          this.recordExtraEditions(sentExtraEditions, result.suppressionListIds, sentExclusions, result.suppression?.listId, registrantsCreated);
          this.composeResult.set(result);
          // This compose recorded after any earlier attach; see `attachedListId`.
          this.lastWriteWasAttach.set(false);
          this.composing.set(false);
          this.refreshCreatedSuppressionRows(registrantsCreated || (!!result.suppression && !dispatchContext.standingExisted));

          // Both this emission and the stale one above rely on the parent's `onAudienceComposed`,
          // which accepts a row only when `audience.briefId` is the brief it is addressing now.
          if (result.recorded && result.audience) {
            this.audienceAttached.emit(result.audience);
          } else {
            // Covers both the no-brief compose and an upstream too old to record one. Either way a
            // real list exists that no send points at, which is the thing the parent warns about --
            // so the absence of `recorded` is reported rather than passed over.
            unattached(result.master);
          }
        },
        error: (httpErr: HttpErrorResponse) => {
          if (run !== this.runGeneration) {
            // A stale partial whose master IS confirmed is still a real list: file its warning.
            const stalePartial = httpErr.status === 502 ? this.asComposePartialBody(httpErr.error) : null;
            if (stalePartial?.master && dispatchProject === this.projectSlug()) {
              this.reportUnattached(stalePartial.master, dispatchBriefId, dispatchProject, dispatchScope);
            }
            return;
          }
          // A 502 alone does not make this a partial compose. An ordinary gateway or network
          // 502 carries no created list — often an HTML error page — and casting it would
          // render "Partially completed" for a compose that created NOTHING, hiding the real
          // error and telling the operator to reconcile a list that does not exist. The
          // suppression object with a real list id is what actually distinguishes the two.
          const partial = httpErr.status === 502 ? this.asComposePartialBody(httpErr.error) : null;
          if (httpErr.status === 409) {
            // A squatted list name, refused before the master was created. Kept apart from
            // `composeError` so it is shown with its fix rather than as a dead end.
            this.listNameConflict.set({ message: serverAuthoredMessage(httpErr, 'A HubSpot list already uses a name this compose needs.'), fromCompose: true });
          } else if (partial) {
            this.composePartial.set(partial);
            // The fifth partial shape: both lists exist and only the attach failed. It is the one
            // partial whose master is CONFIRMED, so the parent can offer the same reconcile
            // warning it shows for an unattached compose -- pointing at a list that is real --
            // rather than a generic failure the operator cannot act on.
            if (partial.master) {
              unattached(partial.master);
            }
          } else {
            this.composeError.set(serverAuthoredMessage(httpErr, 'Failed to compose the master list'));
            if (httpErr.status === 400) {
              // Refused before anything was created or grown, so the latch is released: the
              // operator can fix the selection the message names and compose again.
              this.composeAttempted.set(false);
              this.composedEventUrl.set('');
            }
          }
          this.composing.set(false);
        },
      });
  }

  // === Protected Methods: formatting ===
  /**
   * The union size as text.
   *
   * `exact: false` arrives from TWO different server paths and they must not render the same way:
   *
   *   - OVER CAP — the server skipped the membership sweep because the sum passed
   *     `AUDIENCE_UNION_EXACT_CAP`, and returns that SUM as the estimate. It is an upper bound on
   *     the union (every contact in two lists is counted twice), so it is shown as `~N`.
   *   - DEGRADED — the membership sweep failed or was truncated, and upstream returns the naive
   *     SUM as the estimate. That path is only reachable BELOW the cap (`audience_explorer.go`
   *     returns early once `ExceedsExactCap` holds), so labelling it `25,000+` overstates a
   *     1,200-contact audience by 20x — and overstating reach is the direction
   *     `DegradedPreviewCount` exists to prevent.
   *
   *   - UNKNOWN SIZE — a selected list did not report a size at all, so upstream returns
   *     `estimate: 0` with a reason rather than a total that would be short by that whole list.
   *
   * The first two are told apart by the estimate, not by `exact` alone: only the over-cap path can
   * have one above the cap. A degraded count is shown as approximate so the figure never reads as
   * a verified floor, and a zero estimate is not rendered as a number at all — "~0" would claim an
   * audience of approximately nobody, which is the fabricated measurement this whole type avoids.
   */
  protected countLabel(count: AudiencePreviewCount): string {
    if (count.exact) {
      return count.count.toLocaleString('en-US');
    }
    // STRICTLY greater, mirroring the server's `ExceedsExactCap`: an estimate of exactly the cap
    // IS countable there (MembershipPageSize * MembershipMaxPages is exactly that many records),
    // so at the cap the sweep RAN. A `>=` here relabels a sweep that ran and failed as one the
    // server refused for being too big -- the same overstatement this method exists to prevent,
    // surviving at exactly one value.
    if (count.estimate > AUDIENCE_UNION_EXACT_CAP) {
      // The SUM, not the cap. `OverCapPreviewCount` returns the summed list sizes, so rendering
      // the cap here discarded the number the server actually sent — showing "25,000+" for a
      // 31,500 estimate understates reach by 6,500, the one direction this whole type exists to
      // avoid.
      //
      // "Up to N", not "~N": the sum is strictly an UPPER bound, not an approximation of the
      // truth. Two identical 20,000-contact lists give an estimate of 40,000 and a union of
      // 20,000, so "~40,000" asserts a closeness the number does not have — and "25,000+"
      // asserted the opposite bound entirely.
      return `Up to ${count.estimate.toLocaleString('en-US')}`;
    }
    // An inexact ZERO is not a measurement of zero people — it is upstream saying it has no
    // trustworthy total. TWO server states produce it: a list whose size HubSpot did not report
    // (UnknownSizePreviewCount), and a failed sweep over lists that really are empty
    // (DegradedPreviewCount(0)). They are deliberately NOT distinguished here: both mean "no
    // number can be trusted", the label is the same either way, and `reason` — rendered beside
    // this label — already names which one it was. A genuinely empty selection is unaffected:
    // EmptyPreviewCount is `exact: true` and returns above.
    if (count.estimate === 0) {
      return 'No reliable total';
    }
    return `Up to ${count.estimate.toLocaleString('en-US')}`;
  }

  // === Protected Methods: what the selected lists mean ===
  /** Ask again for the lists whose description failed: the error's own Retry. */
  protected onRetryDescribe(): void {
    const kept = new Map([...this.listDescriptions()].filter(([, description]) => description.status !== 'unreadable'));
    this.listDescriptions.set(kept);
    this.describeError.set(null);
    this.describeTick.update((tick) => tick + 1);
  }

  // === Private Initializers ===
  /**
   * The upcoming events, to name the settled event with its dates and place. The read is the one
   * the Plan tab and the picker share, so it costs nothing extra; a failure leaves the list empty
   * and the summary falls back to what the brief or discovery knows.
   */
  private initUpcomingEvents(): Signal<readonly CampaignUpcomingEvent[]> {
    return toSignal(
      combineLatest([toObservable(this.active), toObservable(this.projectSlug)]).pipe(
        filter(([active, slug]) => active && slug.trim() !== ''),
        map(([, slug]) => slug.trim()),
        distinctUntilChanged(),
        switchMap((slug) =>
          this.campaignService.getUpcomingEvents(slug).pipe(
            map((result) => result.events),
            catchError(() => of<readonly CampaignUpcomingEvent[]>([]))
          )
        )
      ),
      { initialValue: [] }
    );
  }

  private initReadinessNotices(): Signal<readonly AudienceReadinessNotice[]> {
    return computed(() => {
      const warn: AudienceReadinessNotice[] = [];
      const info: AudienceReadinessNotice[] = [];
      const busy: AudienceReadinessNotice[] = [];

      if (!this.capabilitiesKnown()) {
        busy.push({ testId: 'campaigns-audience-checking', tone: 'busy', message: 'Checking the HubSpot connection...' });
      } else if (this.degraded()) {
        // Both branches fail closed; only the CAUSE differs, and stating the wrong one sends the
        // operator to fix credentials that are fine. Upstream's own reason beats the generic copy.
        const detail = this.degradedDetail();
        let message =
          'This environment has no HubSpot credentials configured, so lists cannot be discovered or created. An administrator needs to set up the connection.';
        let messageTestId = 'campaigns-audience-degraded-unconfigured';
        if (this.capabilitiesFailed()) {
          message =
            'The Audience Builder could not be reached, so lists cannot be discovered or created. Reload to try again; if it persists, ask an administrator.';
          messageTestId = 'campaigns-audience-degraded-unknown';
        } else if (detail) {
          message = `${detail} Everything below is read-only until the HubSpot connection is usable.`;
          messageTestId = 'campaigns-audience-degraded-detail';
        }
        warn.push({ testId: 'campaigns-audience-degraded-banner', tone: 'warn', title: 'Audience Builder is unavailable', message, messageTestId });
      }

      // The brief's saved audience is unknown: every write is blocked, since a second audience on
      // top of a hidden one is a duplicate HubSpot list.
      if (this.audienceReadPending()) {
        busy.push({
          testId: 'campaigns-audience-read-pending',
          tone: 'busy',
          message: 'Checking whether this email already has a send audience. Attaching and composing are paused until it loads.',
        });
      } else if (this.audienceReadUnavailable()) {
        info.push({
          testId: 'campaigns-audience-read-unavailable',
          tone: 'info',
          message: "Saved audiences can't be looked up here, so attaching and composing are off to avoid a duplicate master list.",
        });
      } else if (this.audienceReadFailed()) {
        warn.push({
          testId: 'campaigns-audience-read-failed',
          tone: 'warn',
          title: "This email's saved audience could not be checked",
          message: 'It may already have one. Attaching and composing are blocked until it can be read.',
          action: { kind: 'retry-audience-read', label: 'Try again', testId: 'campaigns-audience-read-retry' },
        });
      }

      // Why nothing can be attached yet. The parent saves the plan when the tab opens, so an empty
      // brief id is a save in flight, a failed save, an unapproved plan, or one this session does
      // not own -- never "go and save it".
      const state = this.briefState();
      if (this.briefId() === '' && state !== 'none' && state !== 'ready') {
        const notice: AudienceReadinessNotice = {
          testId: 'campaigns-audience-brief-state',
          tone: 'info',
          message: this.briefStateMessage(),
          messageTestId: 'campaigns-audience-brief-state-message',
        };
        if (state === 'resolving') busy.push({ ...notice, tone: 'busy' });
        else if (state === 'failed')
          warn.push({ ...notice, tone: 'warn', action: { kind: 'retry-brief', label: 'Retry', testId: 'campaigns-audience-brief-retry' } });
        else if (state === 'unopened') warn.push({ ...notice, tone: 'warn' });
        else info.push(notice);
      }

      if (this.stagingInFlight()) {
        busy.push({
          testId: 'campaigns-audience-staging-pause',
          tone: 'busy',
          message:
            'A send is being staged in HubSpot, or its last stage ended without an answer. Composing and attaching resume once it finishes or is confirmed on the Implement tab.',
        });
      }

      return [...warn, ...info, ...busy];
    });
  }

  // === Private Methods ===
  private handleDiscoveryEvent(event: SSEEvent<AudienceDiscoverySSEEventType>): void {
    switch (event.type) {
      case 'progress': {
        const progress = event.data as AudienceDiscoveryProgress;
        this.progressMessage.set(progress.message);
        this.inspected.set(progress.inspected ?? null);
        break;
      }
      case 'event':
        this.identity.set(event.data as AudienceDiscoveredEvent);
        break;
      case 'discovered': {
        const result = event.data as AudienceDiscoveryResult;
        this.discoveredLists.set(result.lists);
        this.missingSignals.set(result.missingSignals);
        this.hiddenCount.set(result.hidden ?? 0);
        this.hasDiscovered.set(true);
        this.loadReuseAndSuppression();
        break;
      }
      case 'error':
        this.discoveryError.set(typeof event.data === 'string' ? event.data : 'Audience discovery failed');
        this.discovering.set(false);
        break;
      case 'shutdown':
        this.discoveryError.set('Discovery was interrupted by a server restart. Please run it again.');
        this.discovering.set(false);
        break;
      case 'done':
        this.discovering.set(false);
        this.progressMessage.set(null);
        break;
    }
  }

  /**
   * The newsletter audience: the brand's previous issues as reuse precedent, and the suppression
   * rows for the brand. No event name is set, so no event-scoped lookup or registrants check runs:
   * a newsletter goes to the brand's subscribers, not to an event's registrants.
   */
  private startNewsletterAudience(brand: string): void {
    this.identity.set({ eventName: '', brandShort: brand, eventDates: [] });
    this.discoveredLists.set([]);
    this.missingSignals.set([]);
    this.hiddenCount.set(0);
    this.existingMasterLists.set([]);
    this.mastersFailed.set(false);
    this.mastersLoading.set(false);
    this.mode.set('reuse');
    this.hasDiscovered.set(true);
    this.loadSuppression(brand, '');

    this.reuseLoading.set(true);
    const run = this.runGeneration;
    this.campaignService
      .getAudienceBrandNewsletters(this.projectSlug(), brand)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (emails) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.lastSentEmails.set(emails);
          this.emailsFailed.set(false);
          this.reuseLoading.set(false);
        },
        error: () => {
          if (run !== this.runGeneration) {
            return;
          }
          this.lastSentEmails.set([]);
          this.emailsFailed.set(true);
          this.reuseLoading.set(false);
        },
      });
  }

  /** Loads the post-discovery lookups: suppression always, reuse only when an event was named. */
  private loadReuseAndSuppression(): void {
    const event = this.identity();

    // Suppression is fetched even with NO event identity. Returning early here left
    // `suppressionFailed` false and `suppressionLoading` false on a portal that was never
    // queried — which reads downstream as "this portal has no regulatory exclusions",
    // the one answer that must never be inferred. The portfolio-wide hygiene lists
    // (GDPR, global opt-out) are not event-scoped and resolve without a name; only the
    // brand-scoped probes need one, and the service already returns the standard rows
    // regardless.
    //
    // A discovery that joined a draft did not reset the run, so the draft's rows are already
    // seeded and a plain load would leave the rows this event adds (its brand opt-out, its
    // event rows) unticked. Treated as a rescope instead: the operator's ticks stay and only the
    // added rows are pre-ticked. After a reset nothing is seeded and every row is pre-ticked.
    const previousKeys = this.suppressionSeeded() ? new Set(this.loadedSuppressionKeys) : null;
    this.loadSuppression(event?.brandShort ?? '', event?.eventName ?? '', previousKeys);

    // Reuse (send history, existing masters) IS event-scoped: both search by event name,
    // so without one there is nothing to ask for.
    if (event === null) {
      return;
    }

    this.reuseLoading.set(true);
    const run = this.runGeneration;
    this.campaignService
      .getAudienceLastSent(this.projectSlug(), event.eventName, event.brandShort)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (emails) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.lastSentEmails.set(emails);
          this.emailsFailed.set(false);
          this.reuseLoading.set(false);
        },
        error: () => {
          if (run !== this.runGeneration) {
            return;
          }
          this.lastSentEmails.set([]);
          this.emailsFailed.set(true);
          this.reuseLoading.set(false);
        },
      });

    this.mastersLoading.set(true);
    this.campaignService
      .getAudienceExistingMasterLists(this.projectSlug(), event.eventName, event.brandShort)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lists) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.existingMasterLists.set(lists);
          this.mastersFailed.set(false);
          this.mastersLoading.set(false);
        },
        error: () => {
          if (run !== this.runGeneration) {
            return;
          }
          this.existingMasterLists.set([]);
          this.mastersFailed.set(true);
          this.mastersLoading.set(false);
        },
      });

    // (suppression is loaded above, before the identity guard)
  }

  /**
   * A list chosen without discovery still needs the suppression rows every send must keep. They are
   * the portfolio-wide ones here; a later discovery reloads them with the brand and event rows.
   */
  private ensureSuppressionLoaded(): void {
    if (this.hasDiscovered() || this.suppressionLoading()) {
      return;
    }
    // A planned event names its brand and event, which add the brand opt-out and event rows the
    // portfolio-wide set lacks. Reloaded when that scope arrives after the generic rows.
    const event = this.plannedEvent();
    const brand = event?.brandShort ?? '';
    const name = event?.eventName ?? '';
    const scope = this.plannedSuppressionScope();
    // Skipped only when the last load of this scope SUCCEEDED: a failed one must be retried by the
    // next trigger, or compose and attach stay blocked after the endpoint recovers.
    if (this.suppressionSeeded() && scope === this.suppressionScope && !this.suppressionFailed()) {
      return;
    }
    // Once a load has seeded (even an empty one), a rescope keeps the operator's ticks and
    // pre-ticks only the rows it adds.
    const previousKeys = this.suppressionSeeded() ? new Set(this.loadedSuppressionKeys) : null;
    this.suppressionScope = scope;
    this.loadSuppression(brand, name, previousKeys);
  }

  /** The scope the no-discovery suppression rows should have: the planned event's, else portfolio-wide. */
  private plannedSuppressionScope(): string {
    const event = this.plannedEvent();
    return event ? `${event.brandShort ?? ''}|${event.eventName ?? ''}|${this.registrantsEdition()}` : '';
  }

  /**
   * A planned event can arrive while the portfolio-wide load is on the wire, when
   * `ensureSuppressionLoaded` returns early; once that load settles, load the wanted scope.
   * Only on a scope change, never to retry a failure, so a failing endpoint cannot loop.
   */
  private reconcileSuppressionScope(): void {
    // Runs after a SUCCESSFUL load only, so an empty result still rescopes: no rows from the generic
    // scope says nothing about the brand and event rows.
    if (!this.hasDiscovered() && this.plannedSuppressionScope() !== this.suppressionScope) {
      this.ensureSuppressionLoaded();
    }
  }

  /** Fetches the suppression lists. Safe with empty scope: the hygiene rows are portfolio-wide. */
  private loadSuppression(brandShort: string, eventName: string, previousKeys: ReadonlySet<string> | null = null): void {
    this.suppressionLoading.set(true);
    const run = this.runGeneration;
    const edition = this.registrantsEdition();
    this.campaignService
      .getAudienceSuppressionLists(this.projectSlug(), brandShort, eventName, edition)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ lists, standardList }) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.dropVanishedRegistrants(lists);
          this.lastLoadedSuppressionLists = lists;
          this.suppressionLists.set(lists);
          this.standardList.set(standardList ?? null);
          this.recordedStandardIds.set(lists.filter((list) => list.category === 'standard' && list.listId !== '').map((list) => list.listId));
          this.loadedRegistrantsEdition.set(edition);
          lists.forEach((l) => this.loadedSuppressionKeys.add(l.key));
          this.fillCreatedSuppressionIds(lists);
          this.suppressionFailed.set(false);
          this.suppressionLoading.set(false);
          if (previousKeys) {
            // A rescope: keep every tick the operator made, and pre-tick only the rows it added.
            this.seedSuppressionRows(lists.filter((l) => !previousKeys.has(l.key)));
          } else {
            this.seedSuppression(lists);
          }
          this.reconcileSuppressionScope();
          // The edition can gain its year after this load went out (the brief's dates arrive
          // asynchronously); the rows must describe the edition attach will send.
          this.reconcileRegistrantsEdition();
          this.runPendingSuppressionReload();
        },
        error: () => {
          if (run !== this.runGeneration) {
            return;
          }
          this.suppressionLists.set([]);
          this.standardList.set(null);
          this.suppressionFailed.set(true);
          this.suppressionLoading.set(false);
          this.runPendingSuppressionReload();
        },
      });
  }

  /**
   * Pre-ticks every resolved suppression row, once per discovery run.
   *
   * Suppression is mandatory, so the safe default is all of it: the operator unticks a list the
   * send was not written for rather than having to remember to tick each one. A row with no list id
   * cannot be ticked, and a list already included stays included -- ticking it would raise the
   * include/exclude conflict the operator then has to resolve by hand.
   */
  private seedSuppression(lists: readonly AudienceSuppressionList[]): void {
    if (this.suppressionSeeded()) {
      return;
    }
    this.seedSuppressionRows(lists);
  }

  private seedSuppressionRows(lists: readonly AudienceSuppressionList[]): void {
    const next = new Map(this.suppression());
    // A Post-Event send (thank-you, recordings, survey) is written FOR the edition's registrants, so
    // pre-ticking their exclusion would keep the email off the very people it is for -- and an
    // operator who missed the tick sent it to everyone else. Left unticked; the row stays one click
    // away for a send that really should skip them.
    const postEvent = this.emailStage() === 'Post-Event';
    lists
      .filter((list) => (list.listId !== '' || list.willCreate) && !this.inclusion().has(list.listId))
      .filter((list) => !(postEvent && list.category === 'current_registrants'))
      .forEach((list) => next.set(list.key, list.listId));
    this.suppression.set(next);
    this.suppressionSeeded.set(true);
    this.invalidatePreview();
  }

  /**
   * A ticked row stored before its list existed ('' id) takes the id a reload now resolves, so the
   * recorded exclusions and the ticks keep comparing equal.
   */
  private fillCreatedSuppressionIds(lists: readonly AudienceSuppressionList[]): void {
    const current = this.suppression();
    // A ticked registrants row also takes the id of a DIFFERENT edition's list after a reload.
    const filled = lists.filter(
      (list) => current.has(list.key) && current.get(list.key) !== list.listId && (current.get(list.key) === '' || list.category === 'current_registrants')
    );
    if (filled.length === 0) {
      return;
    }
    const next = new Map(current);
    filled.forEach((list) => next.set(list.key, list.listId));
    this.suppression.set(next);
  }

  /** Whether the further editions typed now are the ones the recorded write sent. */
  private extraEditionsMatch(): boolean {
    return (this.writtenExtraEditions()?.key ?? '[]') === this.extraEditionsKey();
  }

  /**
   * A recorded write's exclusions without the lists it resolved for further editions, which no grid
   * row carries. An id the selection itself excludes (the registrants row included) is kept.
   */
  private withoutExtraEditionIds(ids: Iterable<string>, requested: ReadonlySet<string>): string[] {
    const written = this.writtenExtraEditions();
    const registrantsId = this.registrantsRow()?.listId ?? '';
    const kept = [...ids].filter((id) => written === null || !written.ids.has(id) || id === registrantsId || requested.has(id));
    // The same write created the main registrants list too, and its row has no id yet (the reload
    // that fills it is pending or failed): that list is the edition the selection still names.
    const pendingRegistrants = [...requested].find((id) => id.startsWith('registrants:'));
    if (written?.heldRegistrants && registrantsId === '' && pendingRegistrants !== undefined) {
      kept.push(pendingRegistrants);
    }
    return kept;
  }

  /** Records which further editions a successful write sent, and the ids upstream returned for them. */
  private recordExtraEditions(
    sentEditions: readonly string[],
    returned: readonly string[] | undefined,
    sent: readonly string[],
    standingId: string | undefined,
    registrantsCreated: boolean
  ): void {
    if (sentEditions.length === 0) {
      this.writtenExtraEditions.set(null);
      return;
    }
    const ids = new Set((returned ?? []).filter((id) => !sent.includes(id) && id !== standingId));
    // One list per further edition; one more is the main registrants list this write created.
    const heldRegistrants = registrantsCreated && ids.size > sentEditions.length;
    this.writtenExtraEditions.set({ key: JSON.stringify([...sentEditions].sort()), ids, heldRegistrants });
  }

  /**
   * Takes the id of a current-registrants list a write just created from the write's own response,
   * so the selection matches the recorded audience without waiting on the reload -- a failed reload
   * otherwise left the row's id empty and the saved audience reading as stale. The created list is
   * the one returned id that was neither sent nor the standing list.
   */
  private adoptCreatedRegistrantsId(returned: readonly string[] | undefined, sent: readonly string[], standingId: string | undefined): void {
    const created = (returned ?? []).filter((id) => !sent.includes(id) && id !== standingId);
    const row = this.suppressionLists().find((list) => list.category === 'current_registrants' && list.willCreate && list.listId === '');
    if (created.length !== 1 || row === undefined) {
      return;
    }
    const id = created[0];
    this.suppressionLists.update((lists) => lists.map((list) => (list.key === row.key ? { ...list, listId: id, willCreate: undefined } : list)));
    if (this.suppression().has(row.key)) {
      this.suppression.set(new Map(this.suppression()).set(row.key, id));
    }
  }

  /**
   * A ticked current-registrants row the new rows no longer carry (the edition lost its year, or
   * changed) is unticked. Kept, its old id went up as a plain exclusion the picker no longer showed,
   * and without the edition upstream's checks on it.
   */
  private dropVanishedRegistrants(lists: readonly AudienceSuppressionList[]): void {
    const keys = new Set(lists.map((list) => list.key));
    const vanished = this.lastLoadedSuppressionLists.filter(
      (list) => list.category === 'current_registrants' && !keys.has(list.key) && this.suppression().has(list.key)
    );
    if (vanished.length === 0) {
      return;
    }
    const next = new Map(this.suppression());
    vanished.forEach((list) => next.delete(list.key));
    this.suppression.set(next);
    this.invalidatePreview();
  }

  /** After an attach or compose created the registrants list, reload the rows so it shows its id and link. */
  private refreshCreatedSuppressionRows(created: boolean): void {
    if (created) {
      this.reloadSuppressionRows();
    }
  }

  /** Reloads the rows when the edition they were requested for is no longer the current one. */
  private reconcileRegistrantsEdition(): void {
    if (this.suppressionSeeded() && this.loadedRegistrantsEdition() !== this.registrantsEdition()) {
      this.reloadSuppressionRows();
    }
  }

  /** Reloads the current scope's rows, keeping every tick and pre-ticking only rows it adds. */
  private reloadSuppressionRows(): void {
    if (this.suppressionLoading()) {
      // Queued, not dropped: this may be the reload that fills in a list an attach just created.
      this.suppressionReloadPending = true;
      return;
    }
    const event = this.identity() ?? this.plannedEvent();
    this.loadSuppression(event?.brandShort ?? '', event?.eventName ?? '', new Set(this.loadedSuppressionKeys));
  }

  /** What a write dispatched now may create: the standing list when absent, a registrants list to create. */
  private writeDispatchContext(): AudienceWriteDispatchContext {
    const edition = this.registrantsToCreate();
    return {
      standingExisted: this.standardList() !== null,
      registrantsName: edition === '' ? '' : this.registrantsRow()?.name || `${edition} - Current Registrants`,
    };
  }

  /** A confirmation's identity: what the write would send, and which attach it is. */
  private attachKey(target: string): string {
    return `${this.writeRequestKey()}|${target}`;
  }

  /** Opens the confirmation for a reuse attach that creates lists; false when none is needed. */
  private askToConfirmReuse(pending: AudiencePendingReuseAttach, extraExclusions: readonly string[]): boolean {
    const creates = this.createsFor(extraExclusions).join(' and ');
    if (creates === '') {
      return false;
    }
    this.pendingReuseAttach.set({ ...pending, creates });
    this.attachConfirmedFor.set(this.attachKey(`${pending.kind}:${pending.id}|${creates}`));
    this.scrollTo('campaigns-audience-reuse-attach-cancel', true);
    return true;
  }

  /**
   * The lists an attach or compose would CREATE in HubSpot, by name, given exclusions it adds to
   * the ticked ones (a past send's own): the standing standard list when they complete the standard
   * set and it does not exist yet, and the edition's registrants list while it does not exist.
   */
  private createsFor(extraExclusions: readonly string[]): string[] {
    const created: string[] = [];
    const excluded = new Set([...this.excludeIds(), ...extraExclusions]);
    const standard = this.standardRowIds();
    if (this.standardList() === null && standard.length > 0 && standard.every((id) => excluded.has(id))) {
      created.push("the project's shared standard suppression list");
    }
    const edition = this.registrantsToCreate();
    if (edition !== '') {
      created.push(`"${this.registrantsRow()?.name || `${edition} - Current Registrants`}"`);
    }
    // Each further edition's registrants list is found or created by name on the write; this panel
    // cannot see which exist, so it says it may create them and asks first.
    const extras = this.extraRegistrantsEvents();
    if (extras.length === 1) {
      created.push(`"${extras[0]} - Current Registrants" if it does not exist yet`);
    } else if (extras.length > 1) {
      created.push(`a current-registrants list for each of the ${extras.length} further editions that has none yet`);
    }
    return created;
  }

  /**
   * The one ownership rule for the draft's opt-ins, run after every edit that can take a list out of
   * Include: they follow the draft's list while it is included, and are withdrawn and offered by hand
   * when it leaves. A list the operator removed stops being the lookup's, so adding it back -- or a
   * list picked by hand in the first place -- is never touched by a later draft.
   */
  private reconcileOptInOwnership(): void {
    const lookup = this.optIns();
    const included = this.inclusion();
    const draftList = this.draftListId();
    if (draftList !== null && !included.has(draftList)) {
      const owned = lookup.added.filter((list) => included.has(list.listId));
      if (owned.length > 0) {
        const next = new Map(included);
        owned.forEach((list) => next.delete(list.listId));
        this.inclusion.set(next);
        this.invalidatePreview();
      }
      this.draftListId.set(null);
      this.eventDraftActive.set(false);
      this.optIns.set({ ...lookup, added: [], pending: [], others: uniqueLists([...lookup.added, ...lookup.pending, ...lookup.others]) });
      return;
    }
    const excludedPending = lookup.pending.filter((list) => this.exclusion().has(list.listId));
    if (excludedPending.length > 0) {
      this.optIns.set({
        ...lookup,
        pending: lookup.pending.filter((list) => !this.exclusion().has(list.listId)),
        others: uniqueLists([...excludedPending, ...lookup.others]),
      });
      return this.reconcileOptInOwnership();
    }
    const left = lookup.added.filter((list) => !included.has(list.listId));
    left.forEach((list) => this.optInsDeclined.add(list.listId));
    if (left.length > 0) {
      this.optIns.set({ ...lookup, added: lookup.added.filter((list) => included.has(list.listId)), others: uniqueLists([...left, ...lookup.others]) });
    }
  }

  /** The draft's list now exists (created or reused): its held opt-ins join Include beside it. */
  private settleDraftList(listId: string): void {
    // A replacement list from a same-page re-draft takes over the earlier list's opt-ins: they now
    // follow the list the draft produced last, which is the one the send is built on.
    if (this.eventDraftActive() && this.draftListId() !== listId) {
      this.draftListId.set(listId);
      this.addPendingOptIns();
    }
  }

  /** Runs a reload that was asked for while the previous load was on the wire. */
  private runPendingSuppressionReload(): void {
    if (this.suppressionReloadPending) {
      this.suppressionReloadPending = false;
      this.reloadSuppressionRows();
    }
  }

  /**
   * Records existing lists as this brief's send audience. The only lists it may create are the
   * project's standing standard suppression list and the edition's current-registrants list, both
   * reused by name, so a failure is safe to retry and there is no partial state to reconcile.
   *
   * One list goes up as `masterListId`, several as `includeListIds` -- the send goes to all of them
   * with no master list built. The exclusions are always `extraExclusions` (a past send's own) plus
   * everything ticked or marked Exclude here, so no path can attach without the step-3 suppression.
   */
  private attachExisting(busyId: string, includeIds: readonly string[], extraExclusions: readonly string[], summary: string): void {
    const briefId = this.briefId();
    if (!this.canAttach() || briefId === '' || this.attachInFlight()) {
      return;
    }
    const includes = [...new Set(includeIds)];
    if (includes.length === 0) {
      return;
    }
    const includeSet = new Set(includes);
    // The registrants list goes up as its edition, never as a plain id -- a past send's copy of it too.
    const registrantsId = this.registrantsSentId();
    const requestedExclusions = [...new Set([...extraExclusions.filter((id) => registrantsId === '' || id !== registrantsId), ...this.sentExcludeIds()])];
    // REFUSED, not filtered: dropping an exclusion that is also being sent to recorded a send that
    // reaches contacts the operator marked for exclusion -- a reused master marked Exclude, or a past
    // send's list now ticked for suppression. The tab's own conflict gate only sees the step-6
    // selection, not the lists an attach brings in, so the overlap is checked here too.
    const conflicting = requestedExclusions.filter((id) => includeSet.has(id));
    if (conflicting.length > 0) {
      this.attachError.set(
        `${conflicting.length === 1 ? 'A list is' : `${conflicting.length} lists are`} both sent to and excluded by this attach. Remove the exclusion or choose different lists.`
      );
      return;
    }
    const sentExclusions = requestedExclusions;
    if (sentExclusions.length > AUDIENCE_ATTACH_MAX_LIST_IDS) {
      this.attachError.set(`At most ${AUDIENCE_ATTACH_MAX_LIST_IDS} lists can be excluded from one send.`);
      return;
    }
    // One include goes up as the master, which campaign-service does not cap together.
    if (attachExceedsCombinedCap(includes.length > 1 ? includes.length : 0, sentExclusions.length)) {
      this.attachError.set(`One attach can name at most ${AUDIENCE_ATTACH_MAX_COMBINED_LIST_IDS} lists, sent to and excluded together.`);
      return;
    }
    if (sentExclusions.length === 0) {
      this.attachError.set('Select at least one suppression list under Exclusions first.');
      return;
    }
    const run = this.runGeneration;
    const dispatchProject = this.projectSlug();
    const registrants = this.registrantsEvent();
    const extraRegistrants = this.extraRegistrantsEvents();
    const registrantsCreated = this.registrantsToCreate() !== '';
    const dispatchContext = this.writeDispatchContext();
    const base = {
      briefId,
      suppressionListIds: sentExclusions,
      ...(registrants ? { currentRegistrantsEvent: registrants } : {}),
      // The further editions typed under Exclusions are counted there, so attach suppresses them
      // exactly as compose does.
      ...(extraRegistrants.length ? { currentRegistrantsEvents: [...extraRegistrants] } : {}),
      ...(summary ? { inclusionSummary: summary } : {}),
    };
    const request: AudienceAttachExistingRequest = includes.length === 1 ? { ...base, masterListId: includes[0] } : { ...base, includeListIds: includes };
    this.attachInFlight.set(true);
    this.attachingId.set(busyId);
    this.attachError.set(null);
    this.campaignService
      .attachExistingAudience(this.projectSlug(), request)
      // Released when the REQUEST settles -- see `attachInFlight`. The generation guards below
      // still decide whether its result is shown.
      .pipe(
        finalize(() => this.attachInFlight.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (result) => {
          // Reported past the generation guard when the PROJECT is unchanged. The attach is recorded
          // upstream whatever the panel did meanwhile, and the parent accepts the row only for the
          // brief it is addressing now -- so after an event round trip A -> B -> A the row lands on
          // A, where otherwise the lock released at `finalize` while the parent still showed the old
          // audience upstream no longer resolves. It is withheld while ANOTHER project is on screen;
          // after a round trip back, the parent's brief-id check is what keeps it to its own brief.
          if (run === this.runGeneration || dispatchProject === this.projectSlug()) {
            this.audienceAttached.emit(result.audience);
          }
          if (run !== this.runGeneration) {
            return;
          }
          // Settled, so the next write may start -- released here rather than on a brief switch.
          this.attachInFlight.set(false);
          // The local banner IS guarded: it would describe the previous brief.
          if (briefId !== this.briefId()) {
            return;
          }
          this.attachingId.set(null);
          this.attachDispatch.set(dispatchContext);
          if (registrantsCreated) {
            this.adoptCreatedRegistrantsId(result.suppressionListIds, sentExclusions, result.standardSuppression?.listId);
          }
          this.recordExtraEditions(extraRegistrants, result.suppressionListIds, sentExclusions, result.standardSuppression?.listId, registrantsCreated);
          this.attachResult.set(result);
          // The result renders in the summary at the top of the panel, but the button that started
          // the attach can be far below it (a master list chosen at the bottom of the page). Without
          // this the confirmation and its "Continue to Implement" appear off-screen.
          this.scrollTo('campaigns-audience-attach-result');
          this.lastWriteWasAttach.set(true);
          this.refreshCreatedSuppressionRows(registrantsCreated || (!!result.standardSuppression && !dispatchContext.standingExisted));
        },
        error: (httpErr: HttpErrorResponse) => {
          if (run !== this.runGeneration) {
            return;
          }
          this.attachInFlight.set(false);
          if (briefId !== this.briefId()) {
            return;
          }
          this.attachingId.set(null);
          if (httpErr.status === 409) {
            this.listNameConflict.set({ message: serverAuthoredMessage(httpErr, 'A HubSpot list already uses a name this attach needs.'), fromCompose: false });
            return;
          }
          this.attachError.set(serverAuthoredMessage(httpErr, 'Failed to attach the lists to this email'));
        },
      });
  }

  /**
   * Records a confirmed master this panel just created, so the reuse grid can offer it.
   *
   * The recovery for an unattached compose is "Use for this email" on that master, but the grid is
   * loaded once at discovery and discovery of the same URL is blocked after a compose -- so the new
   * list never appeared there. Held APART from the fetched lists rather than written into them: the
   * masters fetch can land after the compose and `set` its own answer, which wiped a row inserted
   * into the same signal. `reuseMasterLists` is the union.
   */
  private rememberComposedMaster(master: AudienceComposedList): void {
    if (this.composedMasterLists().some((list) => list.listId === master.listId)) {
      return;
    }
    const row: AudienceMasterListBrief = { listId: master.listId, name: master.name, hubspotUrl: master.hubspotUrl, size: master.size };
    this.composedMasterLists.update((lists) => [row, ...lists]);
  }

  /** Includes a list; true when it was inserted, false when it was already included. */
  private add(listId: string, name: string): boolean {
    if (this.inclusion().has(listId)) {
      return false;
    }
    // Including a list un-marks it as an exclusion: a list cannot be both.
    this.dropExclusion(listId);
    const next = new Map(this.inclusion());
    next.set(listId, name);
    this.inclusion.set(next);
    this.invalidatePreview();
    return true;
  }

  /**
   * `key` is the map's identity and `value` what it carries: list id -> name for inclusion, row
   * key -> list id for suppression. The two maps deliberately do not share a key space.
   */
  private toggle(target: typeof this.inclusion, key: string, value: string): void {
    const next = new Map(target());
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    target.set(next);
    this.invalidatePreview();
  }

  private dropExclusion(listId: string): void {
    if (!this.exclusion().has(listId)) {
      return;
    }
    const next = new Map(this.exclusion());
    next.delete(listId);
    this.exclusion.set(next);
  }

  /** A count computed for a different selection is misinformation, so it is dropped on every edit. */
  /**
   * Clears everything scoped to ONE discovery run, so a second event cannot inherit the first's
   * selection.
   *
   * `invalidatePreview()` already does this for a selection EDIT, on the principle that a count
   * computed against different inputs is misinformation. A new discovery is the same defect one
   * level up and with a worse ending: compose is a non-idempotent WRITE to the production HubSpot
   * portal, so a surviving inclusion id creates a master list named for the new event while
   * containing the previous event's contacts — and it looks entirely legitimate afterwards.
   *
   * `hasDiscovered` goes false so section 2 unmounts for the duration of the run rather than
   * showing the previous event's cards, suppression rows and compose banner labelled as current.
   */
  /**
   * Narrows an error body to a compose-partial when it carries ANY of the four states that make
   * one actionable: a confirmed suppression list, a confirmed master list whose attach failed, or
   * the deterministic name of a suppression or master list whose create could not be confirmed.
   *
   * Keying on `suppression.listId` alone was wrong — five shapes are reachable and only two
   * carry a confirmed list (`docs/api-catalog.md` in campaign-service). The others were rendered
   * as ordinary failures, losing the names the operator needs to find lists that may exist. That is
   * the worst possible loss on this path: compose is not idempotent, so composing again after an
   * unconfirmed create either collides on a duplicate name or leaves a second list behind.
   *
   * A body with none of the four is an ordinary failure, however it was framed.
   */
  private asComposePartialBody(body: unknown): AudienceComposeMasterPartial | null {
    if (body === null || typeof body !== 'object') {
      return null;
    }
    const candidate = body as { suppression?: { listId?: unknown }; suppressionName?: unknown; masterName?: unknown; master?: { listId?: unknown } };
    const confirmedList = (list: { listId?: unknown } | undefined): boolean =>
      list !== undefined && list !== null && typeof list === 'object' && typeof list.listId === 'string' && list.listId.length > 0;
    const hasSuppression = confirmedList(candidate.suppression);
    // The FIFTH shape, added with the recording compose: both lists confirmed, the attach failed.
    // Without it that body fell through to `composeError` and the operator lost the link to a
    // master list that genuinely exists -- on the one partial where the list is usable as it
    // stands.
    const hasMaster = confirmedList(candidate.master);
    const nonEmpty = (v: unknown): boolean => typeof v === 'string' && v.length > 0;

    return hasSuppression || hasMaster || nonEmpty(candidate.suppressionName) || nonEmpty(candidate.masterName) ? (body as AudienceComposeMasterPartial) : null;
  }

  /** Tells the parent about a master that exists but was not recorded, scoped by its dispatch. */
  private reportUnattached(master: AudienceComposedList, briefId: string, projectSlug: string, scope: number): void {
    this.audienceComposeUnattached.emit({ master, briefId, projectSlug, scope });
  }

  /**
   * Opens the guided flow on the first unfinished step, once per context. Later changes to what is
   * done move nothing on their own (see `currentStep`).
   */
  private placeStep(): void {
    if (this.stepPlaced) {
      return;
    }
    this.stepPlaced = true;
    this.currentStep.set(this.firstIncompleteStep());
  }

  /** The reach step finished with an explicit act (a list created or reused): on to the exclusions. */
  private advanceFromReach(): void {
    if (this.currentStep() === 'reach') {
      this.currentStep.set('exclude');
      this.scrollTo('campaigns-audience-step-rail');
    }
  }

  /** A guided step's rail status; a helper so the computed holds no nested conditions. */
  private stepStatus(step: AudienceGuidedStep, current: AudienceGuidedStep, done: boolean): AudienceGuidedStepStatus {
    if (step === current) {
      return 'current';
    }
    return done ? 'done' : 'todo';
  }

  /** One line under a step's label on the rail: what it settled on, or '' while it has nothing to say. */
  private stepSummary(step: AudienceGuidedStep): string {
    switch (step) {
      case 'event':
        return this.showEventSummary() ? this.eventSummaryTitle() || this.eventUrlValue().trim() : '';
      case 'reach': {
        const names = this.inclusionEntries().length > 0 ? this.inclusionEntries().map((entry) => entry.name) : this.attachedIncludeNames();
        if (names.length === 0) {
          return '';
        }
        if (names.length === 1) {
          return names[0];
        }
        const more = names.length > 2 ? ', …' : '';
        return `${names.length} lists: ${names.slice(0, 2).join(', ')}${more}`;
      }
      case 'exclude':
        if (!this.stepDone().reach || this.suppressionLoading()) {
          return '';
        }
        return this.suppressionMissing() ? '' : `${this.composeExcludeCount()} list(s) excluded`;
      case 'review':
        return this.stepDone().review ? 'Attached to this email' : '';
      default:
        return '';
    }
  }

  /** Why the exclusions step cannot be left yet, in the operator's terms. */
  private excludeHint(): string {
    if (this.suppressionLoading()) {
      return 'The suppression lists are still loading.';
    }
    if (this.suppressionFailed()) {
      return 'The suppression lists could not be loaded. Reload them to continue.';
    }
    return this.suppressionMissingMessage() || 'Choose a list under Who to reach first.';
  }

  /**
   * Work a reset would lose that discovery cannot rebuild: a created, reused or searched list, an
   * exclusion, a planned event, or a create in flight.
   */
  /**
   * Whether a reset would lose work the operator did here. `onEventPicked` records the picked
   * event as the planned one (its registrants can be suppressed without a draft); for the draft
   * that pick is meant to start, `forDraft` leaves that record out, since nothing was built on it.
   */
  private hasHandWork(forDraft = false): boolean {
    const planned = this.plannedEvent();
    const picked = this.pickedEvent();
    const plannedByPick = forDraft && planned !== null && picked !== null && planned.eventName === picked.name && planned.brandShort === '';
    return this.inclusion().size > 0 || this.exclusion().size > 0 || (planned !== null && !plannedByPick) || this.customCreating();
  }

  /**
   * "Use existing lists" is about the event's existing lists, so opening it runs discovery when it
   * has not run for this event page yet: the "Discover lists" click was the only thing the mode asked
   * of the operator first, with the URL already filled from the brief.
   *
   * Never when it would wipe hand work -- that keeps its confirmation, on the button -- and never
   * twice for one page. `onDiscover` itself refuses while anything else is in flight, degraded, or
   * after a compose for the same page.
   *
   * Criteria typed into the custom builder but not yet created are hand work this tab cannot see
   * (the builder reports only a create in flight), so `hasHandWork` does not count them. The first
   * discovery of a tab therefore leaves the builder alone: nothing in it can belong to an earlier
   * event. Once another page has been discovered, opening the tab asks nothing of discovery: a
   * different event starts over only from the Discover button, which is an explicit act.
   */
  private discoverOnArrival(): void {
    const eventUrl = this.eventUrlControl.value.trim();
    if (eventUrl === '' || this.discoveredEventUrl() !== '' || this.hasDiscovered() || (this.hasHandWork() && !this.joinsDraft(eventUrl))) {
      return;
    }
    this.onDiscover(false, true);
  }

  /**
   * Whether discovering `eventUrl` now would only add to the draft in progress: the draft was made
   * from this same page, and nothing has been discovered yet that could belong to another one.
   */
  private joinsDraft(eventUrl: string): boolean {
    return eventUrl !== '' && eventUrl === this.draftedEventUrl() && !this.hasDiscovered() && this.discoveredEventUrl() === '';
  }

  /** One summary row: the best name, size and link the tab knows, plus the description when it has arrived. */
  private summaryItem(listId: string, fallbackName: string): AudienceSelectionSummaryItem {
    const description = this.listDescriptions().get(listId) ?? null;
    const name = description?.name || fallbackName || this.listNameIndex().get(listId) || this.suppressionNameIndex().get(listId) || `List ${listId}`;
    return {
      listId,
      name,
      size: description?.size ?? this.sizeIndex().get(listId),
      hubspotUrl: description?.hubspotUrl || this.urlIndex().get(listId) || '',
      description,
    };
  }

  /**
   * Resets the event URL field without emitting, keeping `eventUrlValue` in step so the buttons
   * judge the URL actually in the field.
   */
  private resetEventUrl(url: string): void {
    this.eventUrlControl.reset(url, { emitEvent: false });
    this.eventUrlValue.set(url);
    // A reset hands the field the brief's own page, or empties it: settled exactly when there is one.
    this.eventSettled.set(url.trim() !== '');
    this.pickedEvent.set(null);
  }

  /** Whether a brief arriving now is for a different event than the panel's work. See the reset. */
  private isDifferentEvent(previousKey: string, nextKey: string, previousUrl: string, advertised: string): boolean {
    const edited = this.eventUrlControl.dirty;
    // The work's URL: what was discovered, or -- before any discovery -- what the operator typed.
    const workUrl = this.discoveredEventUrl() || this.eventUrlControl.value.trim();
    // An EMPTY advertised URL is a mismatch too, unless the work has no URL either: a brief with no
    // URL is no evidence the work was for its event.
    const discoveredElsewhere = workUrl !== advertised;
    if (previousKey === '') {
      // First brief after exploratory work: kept only if it was discovered for this brief's URL.
      return edited && discoveredElsewhere;
    }
    if (previousKey !== nextKey) {
      return true;
    }
    if (edited) {
      return discoveredElsewhere;
    }
    // Same event, untouched field: a CORRECTED or REMOVED advertised URL means the lists came from
    // the old one.
    return previousUrl !== '' && previousUrl !== advertised;
  }

  /**
   * Starts the panel over for a new project or event, keeping the one fact the reset must not lose.
   *
   * A compose in flight is not cancelled by the reset -- the HubSpot lists are already being
   * created -- and its reply is about to be discarded by the run-generation guard. The reset itself
   * is still correct: showing the previous context's discovery is its own defect. So reset, and
   * record the create as unconfirmed in the context it was made in, because losing that silently
   * is how a duplicate gets composed later.
   */
  private resetForNewContext(strandedIn: string): void {
    const wasComposing = this.composing();
    this.resetRunState();
    if (wasComposing) {
      this.composeStranded.set(true);
      this.strandedProject.set(strandedIn);
    }
    // The guided flow opens afresh for the new context: now when the tab is on screen with its
    // audience known, otherwise when it next is (see the placement in the constructor). Only
    // here, not in `resetRunState`: a reset the operator starts from within a step (discovery,
    // a pick, a new draft) must not throw them back to the Event step while it runs.
    this.stepPlaced = false;
    if (this.active() && !this.audienceReadPending()) {
      this.placeStep();
    }
  }

  /**
   * Compose is NOT idempotent and a reset does not cancel it — the HubSpot lists are already
   * being created by the time a reply lands. Discarding a stale reply is right for every other
   * request here, but for compose it would leave real lists with no confirmation and no orphan
   * link, and a retry would duplicate them.
   *
   * So Discover is disabled while `composing`, and the two resets that CAN arrive during a compose
   * -- a project switch and a different event's brief -- go through `resetForNewContext`, which
   * records the create as stranded instead of losing it.
   */
  private resetRunState(resetBuilder = true): void {
    // Invalidate every in-flight reply from the previous run BEFORE clearing the state they
    // would otherwise repopulate.
    this.runGeneration += 1;
    this.optInSubscription?.unsubscribe();
    // Descriptions are of portal-scoped list ids, so they go with the run.
    this.listDescriptions.set(new Map());
    this.describeError.set(null);
    this.optInSubscription = null;
    this.draftDiscovery = null;
    this.optIns.set(AUDIENCE_OPT_IN_LOOKUP_EMPTY);
    this.eventDraftActive.set(false);
    this.draftListId.set(null);
    this.composing.set(false);
    this.previewing.set(false);
    // `searching` belongs here with its siblings. Guarding onSearch's ERROR handler on the run
    // generation means a search still in flight when the run resets can no longer clear this
    // flag itself — its late reply is discarded by design. Without the reset the typeahead
    // spinner never stops. The guard and this line are one fix, not two.
    this.searching.set(false);
    // Discovery activity must reset too. The generation bump above DISCARDS the old stream's
    // completion, so without this a project switch mid-discovery leaves `discovering` true
    // forever and the new project's Discover button permanently disabled — the guard causing
    // the stall it was added to prevent.
    this.discovering.set(false);
    this.progressMessage.set(null);
    this.inspected.set(null);
    this.reuseLoading.set(false);
    this.mastersLoading.set(false);
    this.suppressionLoading.set(false);
    this.hasDiscovered.set(false);
    this.discoveredEventUrl.set('');
    this.identity.set(null);
    this.discoveredLists.set([]);
    this.missingSignals.set([]);
    this.hiddenCount.set(0);
    this.lastSentEmails.set([]);
    this.existingMasterLists.set([]);
    this.composedMasterLists.set([]);
    this.looseComposedMaster.set(null);
    this.suppressionLists.set([]);
    this.standardList.set(null);
    this.recordedStandardIds.set([]);
    this.lastLoadedSuppressionLists = [];
    this.draftedEventUrl.set('');
    this.suppressionReloadPending = false;
    this.suppressionFailed.set(false);
    this.mastersFailed.set(false);
    this.emailsFailed.set(false);
    this.searchResults.set([]);
    this.inclusion.set(new Map());
    this.suppression.set(new Map());
    this.exclusion.set(new Map());
    // The next run's suppression rows are pre-ticked afresh.
    this.suppressionSeeded.set(false);
    this.registrantsSuppressionTouched = false;
    this.loadedRegistrantsEdition.set('');
    this.composeResult.set(null);
    this.composeDispatch.set(null);
    this.composeConfirmedFor.set(null);
    this.attachConfirmedFor.set(null);
    this.pendingReuseAttach.set(null);
    this.composePartial.set(null);
    this.composeError.set(null);
    // A failed discover belongs to the run that failed. Without this, foundation A's error stays
    // on screen after a project switch and reads as foundation B's.
    this.discoveryError.set(null);
    this.composeAttempted.set(false);
    this.replaceRequestedFor.set(null);
    // `attachInFlight` and `composeOnWire` are deliberately NOT released here: the requests are
    // still running, and their own `finalize` releases them when they settle.
    this.attachingId.set(null);
    this.attachResult.set(null);
    this.attachDispatch.set(null);
    this.attachError.set(null);
    this.listNameConflict.set(null);
    this.copiedSuppressionNames.set(new Map());
    // The custom builder and its planned event belong to the old context too: list ids are
    // portal-scoped, and QA must not judge the next event against the previous one.
    this.plannedEvent.set(null);
    if (resetBuilder) {
      this.customResetKey.update((k) => k + 1);
    }
    this.pendingStartOver.set(null);
    this.pendingVisitorsOnly = false;
    this.pendingPick.set(null);
    this.pendingSurveyRedraft.set(null);
    this.existingSearchFallbacks = null;
    // Forgotten with the builder it described: the next survey draft is a FIRST draft again, applied unasked, rather
    // than skipped as already applied (same text) or held behind a prompt over a builder that is now empty. Only when
    // the builder is actually reset: one that keeps its criteria keeps the prompt that protects them.
    if (resetBuilder) {
      this.lastSurveyAudienceKey = '';
    }
    // Further editions name the previous event's co-located editions: kept, they would go out as
    // `currentRegistrantsEvents` on the next event's compose or attach.
    this.extraEditionsControl.setValue('');
    this.writtenExtraEditions.set(null);
    // The suppression count and the existing-list search are portal-scoped too: list ids repeat
    // across portals, so a late or completed result from the old project could read as current.
    this.suppressionCountSeq += 1;
    this.suppressionCountResult.set(null);
    this.suppressionCounting.set(false);
    this.suppressionCountError.set(null);
    this.excludeSearchSeq += 1;
    this.excludeSearchResults.set([]);
    this.excludeSearching.set(false);
    this.existingSearchSeq += 1;
    this.existingSearchResults.set([]);
    this.existingSearching.set(false);
    this.suppressionScope = '';
    this.loadedSuppressionKeys.clear();
    this.invalidatePreview();
  }

  /**
   * Called on every selection edit. Bumping the sequence is the half that matters: clearing the
   * displayed count does nothing about a request already in flight, whose reply would otherwise
   * land and be read as the count for the NEW selection. Discarding that reply means it can no
   * longer clear `previewing` itself, so this resets the spinner too — the bump and the reset are
   * one fix, the same way the run-generation guard and `resetRunState` were.
   */
  private invalidatePreview(): void {
    // A confirmation names the selection it was asked for, so an edit withdraws it.
    this.composeConfirmedFor.set(null);
    this.previewSeq += 1;
    this.previewCount.set(null);
    this.previewError.set(null);
    this.previewing.set(false);
  }

  /**
   * The summary bar's name for the reach figure, matching what the figure is: a previewed union, an
   * upper bound summed over every list's size, or a sum over only the lists that reported one.
   */
  private reachLabel(previewed: boolean, known: number, included: number): string {
    if (previewed) {
      return this.previewCount()?.exact ? 'Reach before exclusions' : 'Reach estimate before exclusions';
    }
    if (known === 0) {
      return 'Reach';
    }
    return known === included ? 'Reach (at most)' : `Known sizes (${known} of ${included} lists)`;
  }

  /**
   * Finds the portal's existing opt-in lists for the event and adds them to Include beside the
   * drafted list, once that list is created. Opt-ins are subscription types spread over many portal-specific properties, so
   * a filter for them would be a guess into a production list; discovery already classifies the
   * lists the portal keeps for them. Read-only: discovery creates nothing.
   *
   * Only the opt-in buckets are taken from the result. Identity, the discovered grid and the reuse
   * lookups belong to the Use existing lists tab, and filling them here would switch its steps on.
   * The largest list per signal is added; any others are offered, since a brand often keeps older
   * variants that should not all join the send by default.
   */
  /**
   * A visitors-only draft sends to the page's visitors alone, so no opt-in list joins it: the lookup
   * is not run, and any opt-ins an earlier draft of this page added are withdrawn from Include.
   */
  private dropDraftOptIns(): void {
    this.optInSubscription?.unsubscribe();
    this.optInSubscription = null;
    this.optInSeq += 1;
    const included = this.inclusion();
    const owned = this.optIns().added.filter((list) => included.has(list.listId));
    if (owned.length > 0) {
      const next = new Map(included);
      owned.forEach((list) => next.delete(list.listId));
      this.inclusion.set(next);
      this.invalidatePreview();
    }
    this.optIns.set(AUDIENCE_OPT_IN_LOOKUP_EMPTY);
  }

  private lookUpOptIns(eventUrl: string, carried: AudienceDiscoveredList[] = []): void {
    const run = this.runGeneration;
    const seq = ++this.optInSeq;
    const current = (): boolean => run === this.runGeneration && seq === this.optInSeq;
    // A new draft starts a new lookup, which owns nothing yet. The last draft's opt-ins stay where
    // they are: they are owned only while that draft's list is included, and that list -- still in
    // Include on a re-draft of the same page -- keeps them. Another event's draft never gets here
    // with them, because it starts over first (`onGenerateEventPlan`).
    this.optInSubscription?.unsubscribe();
    // Discovery already ran for this very page: its classified lists hold the opt-in buckets, so a
    // second full discovery stream would only repeat it.
    if (this.hasDiscovered() && eventUrl === this.discoveredEventUrl()) {
      this.applyOptIns({ lists: [...this.discoveredLists()], missingSignals: [...this.missingSignals()] }, carried);
      return;
    }
    // Carried opt-ins stay owned while the lookup runs, so removing the kept list meanwhile still
    // withdraws them (`reconcileOptInOwnership`).
    this.optIns.set({ ...AUDIENCE_OPT_IN_LOOKUP_EMPTY, status: 'loading', added: carried });
    let result: AudienceDiscoveryResult | null = null;
    let identity: AudienceDiscoveredEvent | null = null;
    // A failed lookup keeps the opt-ins it carries owned: emptied, removing the kept draft list
    // later would leave them alone in Include. The failed panel never renders `added`.
    const fail = (): void => this.optIns.set({ ...AUDIENCE_OPT_IN_LOOKUP_EMPTY, status: 'failed', added: this.optIns().added });
    // Settled on `done` or on completion, whichever comes first: the stream may end either way. A
    // stream that errors after its `discovered` event still settles on the result it delivered.
    const settle = (): void => {
      if (!current() || this.optIns().status !== 'loading') return;
      if (result === null) {
        fail();
        return;
      }
      if (identity !== null) {
        this.draftDiscovery = { url: eventUrl, identity, result };
      }
      this.applyOptIns(result, this.optIns().added);
    };
    this.optInSubscription = this.campaignService
      .discoverAudience(this.projectSlug(), { eventUrl })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event: SSEEvent<AudienceDiscoverySSEEventType>) => {
          if (!current()) return;
          if (event.type === 'event') {
            identity = event.data as AudienceDiscoveredEvent;
          } else if (event.type === 'discovered') {
            result = event.data as AudienceDiscoveryResult;
          } else if (event.type === 'done') {
            settle();
          } else if (event.type === 'error' || event.type === 'shutdown') {
            settle();
          }
        },
        error: settle,
        complete: settle,
      });
  }

  private applyOptIns(result: AudienceDiscoveryResult, carried: AudienceDiscoveredList[] = []): void {
    const added: AudienceDiscoveredList[] = [];
    const others: AudienceDiscoveredList[] = [];
    const missing: AudienceOptInLookup['missing'] = [];
    for (const signal of AUDIENCE_OPT_IN_SIGNALS) {
      const lists = result.lists.filter((list) => list.signal === signal).sort((a, b) => (b.size ?? -1) - (a.size ?? -1));
      if (lists.length === 0) {
        missing.push(signal);
        continue;
      }
      added.push(lists[0]);
      others.push(...lists.slice(1));
    }
    // Carried opt-ins the earlier draft added and that are still included stay owned on every exit,
    // so removing that draft's list later still withdraws them (`reconcileOptInOwnership`).
    const stillOwned = carried.filter((list) => this.inclusion().has(list.listId));
    const ownedIds = new Set(stillOwned.map((list) => list.listId));
    const offered = (lists: AudienceDiscoveredList[]): AudienceDiscoveredList[] => lists.filter((list) => !ownedIds.has(list.listId));
    // A locked selection (a compose already ran) is not changed behind the operator's back: the
    // lists are still shown, to add by hand once it is unlocked.
    if (this.selectionLocked()) {
      this.optIns.set({ status: 'done', added: stillOwned, pending: [], others: offered([...added, ...others]), missing });
      return;
    }
    // No draft waits for them any more (another preset, a Start over, a list picked by hand): they
    // are offered to add by hand, never left promising an automatic add that cannot happen.
    if (!this.eventDraftActive()) {
      this.optIns.set({ status: 'done', added: stillOwned, pending: [], others: offered([...added, ...others]), missing });
      return;
    }
    // Held until the drafted list exists. Added now, they let one click attach a send to only the
    // portfolio-wide newsletter list before the draft was reviewed or created. A pick already in
    // Include waits for nothing: one the earlier draft of this page added stays owned (shown as
    // added, withdrawn with that draft's list); one the operator included by hand is offered.
    // A pick the operator removed after the draft added it is their choice: offered, never re-added.
    // A pick marked Exclude is offered too: it would never join Include, so it must not read as pending.
    const included = this.inclusion();
    const excluded = this.exclusion();
    const offeredOnly = (list: AudienceDiscoveredList): boolean => this.optInsDeclined.has(list.listId) || excluded.has(list.listId);
    // One list per signal: a signal whose carried list is still owned and included keeps that list,
    // and a larger pick of it from the re-draft is offered rather than added beside it.
    const ownedSignals = new Set(stillOwned.map((list) => list.signal));
    const waiting = added.filter((list) => !included.has(list.listId) && !offeredOnly(list) && !ownedSignals.has(list.signal));
    const declined = added.filter((list) => !included.has(list.listId) && (offeredOnly(list) || ownedSignals.has(list.signal)));
    const handPicked = added.filter((list) => included.has(list.listId) && !ownedIds.has(list.listId));
    // An owned list is shown once, as added, even when a larger list of its signal appeared.
    this.optIns.set({ status: 'done', added: stillOwned, pending: waiting, others: offered(uniqueLists([...handPicked, ...declined, ...others])), missing });
    if (this.draftListId() !== null) {
      this.addPendingOptIns();
    }
  }

  /**
   * Adds the draft's held opt-in lists to Include. Only lists actually inserted are recorded as
   * added: one the operator already included stays theirs, and one they marked Exclude is not
   * silently un-marked -- it is offered instead.
   */
  private addPendingOptIns(): void {
    const lookup = this.optIns();
    if (lookup.pending.length === 0 || this.selectionLocked()) {
      return;
    }
    // Only beside the drafted list: removed before the lookup settled, the opt-ins alone would make
    // a send to the portfolio-wide newsletter list one click away.
    const draftList = this.draftListId();
    if (draftList === null || !this.inclusion().has(draftList)) {
      this.releasePendingOptIns();
      return;
    }
    const added: AudienceDiscoveredList[] = [];
    const offered: AudienceDiscoveredList[] = [];
    for (const list of lookup.pending) {
      if (this.exclusion().has(list.listId)) {
        offered.push(list);
      } else if (this.add(list.listId, list.name)) {
        added.push(list);
      }
    }
    if (added.length > 0) this.ensureSuppressionLoaded();
    this.optIns.set({ ...lookup, added: [...lookup.added, ...added], pending: [], others: [...offered, ...lookup.others] });
  }

  /** The held opt-ins stop waiting on a draft and are offered to add by hand. */
  private releasePendingOptIns(): void {
    this.eventDraftActive.set(false);
    const lookup = this.optIns();
    if (lookup.pending.length > 0) {
      this.optIns.set({ ...lookup, pending: [], others: [...lookup.pending, ...lookup.others] });
    }
  }

  /** Scrolls to (or focuses) an element by test id once the view has rendered the change that shows it. */
  private scrollTo(testId: string, focus = false): void {
    if (!isPlatformBrowser(this.platformId)) return;
    afterNextRender(
      () => {
        const target = this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
        if (focus) target?.focus();
        else target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      },
      { injector: this.injector }
    );
  }

  /**
   * Re-applies the stage default to the current-registrants row when the send's stage changes after
   * the rows were seeded: unticked for Post-Event (the send is written FOR the registrants), ticked
   * otherwise. Seeding runs once per discovery run, and the run survives a stage change on the same
   * event, so without this a send moved to Post-Event still excluded the people it was written for.
   * A row the operator ticked or unticked themselves is left as they set it.
   */
  private followStageForRegistrantsSuppression(): void {
    if (!this.suppressionSeeded() || this.registrantsSuppressionTouched) {
      return;
    }
    const postEvent = this.emailStage() === 'Post-Event';
    const next = new Map(this.suppression());
    let changed = false;
    this.suppressionLists()
      .filter((list) => list.category === 'current_registrants' && (list.listId !== '' || list.willCreate === true))
      .forEach((list) => {
        if (postEvent && next.has(list.key)) {
          next.delete(list.key);
          changed = true;
        } else if (!postEvent && !next.has(list.key) && !this.inclusion().has(list.listId)) {
          next.set(list.key, list.listId);
          changed = true;
        }
      });
    if (changed) {
      this.suppression.set(next);
      this.invalidatePreview();
    }
  }

  /**
   * Drafts a SURVEY or REPORT send's audience from the text pasted on Planning, so the operator
   * reaches a filled-in tab instead of an empty one.
   *
   * Runs once per distinct stage and source text. The key is what records that, and `active` is
   * deliberately not part of it: leaving the tab and coming back is not a new campaign, and keying
   * on it would re-apply the draft -- which starts the builder over -- on top of criteria the
   * operator had edited by hand.
   *
   * It SELECTS nothing. The house list is searched for, never picked, because `onUseExistingList`
   * attaches, and attaching writes the audience to the brief: an automatic pick would be a write
   * the operator never made, off a name match, in a portal where more than one list carries the
   * same audience. What gets created, and from which list, stays the operator's call at preview.
   */
  private draftSurveyAudience(active: boolean, stage: CampaignSurveyStage | '', sourceText: string): void {
    const text = sourceText.trim();
    if (!active || stage === '' || text === '' || this.customCreating()) {
      return;
    }
    const key = `${stage}\u0000${text}`;
    if (key === this.lastSurveyAudienceKey) {
      return;
    }
    const first = this.lastSurveyAudienceKey === '';
    this.lastSurveyAudienceKey = key;

    // Only the FIRST draft is applied unasked. After that the builder may hold criteria the operator edited, which this
    // tab cannot see (the builder reports only a create in flight), and applying a preset starts the builder over -- so a
    // typo fixed on Planning would silently wipe them. It asks instead, as Discover and Draft from event page do.
    if (!first) {
      this.pendingSurveyRedraft.set({ stage, sourceText: text });
      this.pendingStartOver.set('survey');
      return;
    }
    this.applySurveyAudience(stage, text);
  }

  /** Puts the survey or report audience drafted from `sourceText` into the builder and the use-existing search. */
  private applySurveyAudience(stage: CampaignSurveyStage, sourceText: string, redraft = false): void {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText, stage });
    // Both the builder and "Or use an existing list" are Build-view sections, so a draft applied
    // from Use existing lists would be invisible.
    this.mode.set('build');
    const [firstTerm = '', ...rest] = plan.listSearchTerms;
    this.existingSearchFallbacks = rest.length > 0 ? { query: firstTerm, rest } : null;
    this.existingSearchControl.setValue(firstTerm);
    // A report promotion goes to that one list unchanged, so it has nothing to compose and no
    // audience to describe. A survey adds the newsletter base to it, which is a list to build.
    //
    // Unless a partner runs its own send: the report then needs that partner's subscribers suppressed, which the plain list
    // cannot carry, so the plan (the list plus the carve-out) goes to the builder as a survey's does.
    if (stage !== 'Report Promo' || plan.partnerLabel !== '') {
      this.customPreset.set({ version: ++this.customPresetVersion, request: plan.request });
    } else if (redraft) {
      // A confirmed redraft to a REPORT must still replace what the builder holds -- the survey's newsletter-OR-research
      // criteria -- or the send would keep an audience a report promotion never goes to. There is nothing to put in its
      // place, so the builder starts over empty.
      this.customPreset.set(null);
      this.customResetKey.update((k) => k + 1);
    }
  }
}

/** `26Q4` for the first ISO date found in `dates`, or '' when none carries a month. */
function audienceQuarterCode(dates: readonly string[]): string {
  for (const date of dates) {
    const match = /(\d{4})-(\d{2})/.exec(date);
    const month = match ? Number(match[2]) : 0;
    if (match && month >= 1 && month <= 12) {
      return `${match[1].slice(2)}Q${Math.ceil(month / 3)}`;
    }
  }
  return '';
}

/** Appends the year of the event's first date to a name that has none ("… Japan" → "… Japan 2026"). */
function withEventYear(name: string, dates: readonly string[]): string {
  const trimmed = name.trim();
  if (trimmed === '' || AUDIENCE_EDITION_YEAR_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const year = dates.map((d) => AUDIENCE_EDITION_YEAR_PATTERN.exec(d)?.[0]).find(Boolean);
  return year ? `${trimmed} ${year}` : trimmed;
}

/** Lists de-duplicated by id, first one kept: an id may be offered from more than one source. */
function uniqueLists(lists: readonly AudienceDiscoveredList[]): AudienceDiscoveredList[] {
  const seen = new Set<string>();
  return lists.filter((list) => !seen.has(list.listId) && seen.add(list.listId) !== undefined);
}
