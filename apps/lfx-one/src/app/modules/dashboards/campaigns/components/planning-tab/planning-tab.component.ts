// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { isPlatformBrowser, Location, NgClass } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';

import { GoogleCopyWidthPipe } from '@pipes/google-copy-width.pipe';
import { CampaignEventPickerComponent } from '../campaign-event-picker/campaign-event-picker.component';
import {
  CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS,
  CAMPAIGN_EVENT_URL_MAX_LENGTH,
  CAMPAIGN_EVENT_URL_QUERY_PARAM,
  CAMPAIGN_GOALS,
  CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT,
  CAMPAIGN_NEWSLETTER_SOURCE_STORAGE_PREFIX,
  CAMPAIGN_NEWSLETTER_SUGGESTION_KIND_LABELS,
  CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS,
  CAMPAIGN_PLANNING_DEFAULT_PLATFORMS,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS,
  CAMPAIGN_SURVEY_SOURCE_TEXT_RAW_MAX_CHARS,
  isGoogleAdsServableUrl,
  CAMPAIGN_NEWSLETTER_PROGRESS_LABELS,
  GOOGLE_BRIEF_LONG_HEADLINE_COUNT,
} from '@lfx-one/shared/constants';
import {
  briefCombinedWithSaved,
  savedBriefCoversSelection,
  savedBriefTileReseed,
  briefSlugYearCandidates,
  campaignBriefIsEarlierEdition,
  campaignBriefIsOtherEdition,
  campaignBriefUnreadableRowIsOtherEdition,
  campaignBriefLookupKeepsLooking,
  campaignBriefLookupPick,
  campaignEditedEditionSlug,
  campaignEditionBriefSlug,
  campaignEventAddress,
  campaignEventAddressesDiffer,
  campaignEventBriefPick,
  campaignEventBriefsForEdition,
  campaignEventEditionYear,
  campaignEventKeyedDetails,
  campaignEventUrlSlug,
  campaignGeneratedBriefSlug,
  campaignPickedEditionFacts,
  campaignSurveySourceTextLength,
  campaignSurveySourceTextTooLong,
  canonicalHttpUrl,
  coerceCampaignEventDetails,
  deriveNewsletterSlug,
  deriveSurveySlug,
  extractHttpLinks,
  campaignBriefCopyText,
  googleBriefCallToActionChoices,
  googleBriefCampaignTypesFromCopy,
  googleBriefTargeting,
  googleBriefTargetingBlock,
  googlePlannedCampaignTypes,
  hubSpotUtmTokenFromInput,
  normaliseForMatch,
  hubspotEditionMatch,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  merge,
  Observable,
  of,
  skip,
  Subject,
  Subscription,
  switchMap,
  take,
  timeout,
} from 'rxjs';

import { CampaignBriefTargetingComponent } from '../campaign-brief-targeting/campaign-brief-targeting.component';
import { CampaignSavedBriefChooserComponent } from '../campaign-saved-brief-chooser/campaign-saved-brief-chooser.component';
import { NewsletterProgressComponent } from '../newsletter-progress/newsletter-progress.component';

import type {
  AudienceLastSentEmail,
  AudienceNewsletterBrand,
  CampaignNewsletterSuggestion,
  CampaignBriefEditionFacts,
  CampaignBriefEditRequest,
  CampaignBriefLoadResult,
  CampaignBriefLookupHit,
  CampaignBriefOutput,
  CampaignEventBriefMatch,
  CampaignEventEntryMode,
  CampaignUpcomingEvent,
  CampaignBriefRefineRequest,
  CampaignDeliveryType,
  CampaignSendStage,
  CampaignEventDetails,
  CampaignGoal,
  CampaignKeyword,
  CampaignPlatform,
  CampaignPlatformOption,
  CampaignProgramTypeOption,
  CampaignSavedBriefOffer,
  CampaignSitelink,
  CampaignStructuredSnippet,
  CampaignSSEEventType,
  GoogleBriefCampaignType,
  GoogleBriefTargeting,
  HubSpotUtmLookupResult,
  LinkedInBriefCopy,
  LinkedInCreativeVariant,
  LinkedInGeoTarget,
  LinkedInTargetingProfile,
  LinkedInTargetingStrategy,
  SSEEvent,
  NewsletterProgressStep,
} from '@lfx-one/shared/interfaces';

/**
 * Statuses that PROVE the create never reached HubSpot.
 *
 * A boundary refusal: 400/404 are answered by the service before it dispatches, and 401/403 by
 * `requireCampaignManager` before the request reaches the controller at all. Nothing was created,
 * so Create can safely stay on offer.
 *
 * Every other status -- transport failure, 408, any 5xx, and anything unrecognised -- leaves the
 * outcome UNKNOWN and must fail closed, because a non-idempotent create that may have landed
 * cannot be retried safely. A malformed 2xx body, for one, surfaces as 500 with the campaign
 * already created.
 *
 * Defined ONCE because it is asked twice -- "should this be recorded as possibly-created?" and
 * "what do we tell the operator?" -- and the two lists drifted apart when they were written
 * separately: 401/403 were definite for the record and unconfirmed for the message, so an
 * authorization refusal correctly wrote no record while still telling the operator the campaign
 * might exist and withdrawing Create.
 */
const isDefiniteRefusal = (status: number): boolean => status === 400 || status === 401 || status === 403 || status === 404;

/**
 * Whether an operator-typed Registration URL (#5490) is one every ad platform accepts.
 *
 * https only, because Meta refuses an http destination and a brief's URL serves every platform it
 * is created on. Written out as `https://` and then a host character, because WHATWG `URL` reads
 * `https:example.com` and `https:///example.com` as having a host while Go's `url.Parse`, which the
 * platforms validate with, finds none in either. A public host on
 * a default port, via `canonicalHttpUrl`; and no user name or password, which every platform's
 * validator refuses (the BFF's `describeDestinationUrl` mirrors them). Last, the Google destination
 * rule campaign-service applies (`isGoogleAdsServableUrl`): it refuses what Go's parser rejects, such
 * as a `;` in the query, a malformed percent escape, or an empty `@` userinfo.
 */
function isHttpsRegistrationUrl(value: string): boolean {
  if (!/^https:\/\/[^/\\]/i.test(value) || canonicalHttpUrl(value) === '' || !isGoogleAdsServableUrl(value)) return false;
  const parsed = new URL(value);
  return parsed.username === '' && parsed.password === '';
}

type PlanningStep = 'input' | 'generating' | 'review';

@Component({
  selector: 'lfx-planning-tab',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    InputTextComponent,
    SelectComponent,
    TextareaComponent,
    UiCheckboxComponent,
    NgClass,
    CampaignEventPickerComponent,
    CampaignBriefTargetingComponent,
    CampaignSavedBriefChooserComponent,
    NewsletterProgressComponent,
    GoogleCopyWidthPipe,
  ],
  templateUrl: './planning-tab.component.html',
  styleUrl: './planning-tab.component.scss',
})
export class PlanningTabComponent implements OnInit {
  // === Services ===
  private readonly campaignService = inject(CampaignService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly fb = inject(FormBuilder);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  // === Inputs ===
  public readonly programTypeConfig = input.required<CampaignProgramTypeOption>();

  /**
   * Which delivery channel this planner is planning for (LFXV2-3201).
   *
   * One component rather than two, because the halves the two types genuinely share are the
   * expensive ones: the event URL, the scrape, the goal/audience/value-prop inputs and the SSE
   * generation stream — which is why this is one component rather than a ~800-line fork
   * maintained twice.
   *
   * What DIFFERS grew past the "one card and one rule" this comment used to claim. Email mode:
   *   - hides the Ad Channels and Budget cards
   *   - drops the ad-platform requirement from `canGenerate`
   *   - sends `deliveryType` so the server skips ad-copy and keyword generation
   *   - hides Refine / Edit / Copy All, and refuses a refine outright
   *   - looks a brief up under its OWN identity, not the paid one
   *
   * That last bullet used to read "skips the saved-brief lookup entirely", because persistence was
   * keyed on `(foundation, event)` with no delivery dimension and the only row a lookup could find
   * was a PAID brief. LFXV2-3198 widened the key to
   * `(project, event_slug, delivery_type, stage)`, so an event now holds a paid brief AND one per
   * stage of its email series -- all live at once, none able to displace another. The lookup runs
   * for both surfaces, and `emailStage` below is what names which send it is asking about.
   *
   * Defaults to `paid-marketing` so the paid container's binding is unchanged and this input is
   * additive — an omitted binding keeps exactly today's behavior.
   */
  public readonly deliveryType = input<CampaignDeliveryType>('paid-marketing');

  /**
   * Which send in an email series this planner is working on.
   *
   * Required for EMAIL because the stage is part of a brief's identity upstream — one event holds
   * a CFP Launch and a Final Countdown at once, so "the brief for this event" no longer names one
   * thing. Without it the lookup asked for the empty stage, which is the PAID brief's stage, and
   * an email planner was answered "no brief" for a series sitting in storage.
   *
   * Empty for paid, which has no series, and the default keeps every paid caller unchanged.
   */
  public readonly emailStage = input<CampaignSendStage | ''>('');

  /**
   * Bumped by the parent whenever it has CHANGED the stored row this planner last looked up.
   *
   * The lookup below caches its answer in `savedBrief` and friends, and nothing ever invalidated
   * that cache from outside: this component is visibility-toggled rather than destroyed, so its
   * answer outlives every write the parent makes to the same row. Two dead ends came out of that.
   * A save whose approve step did not land told the user to "go back to Planning and restore the
   * saved brief" — but the lookup had legitimately found nothing before that save, `onUrlInput`
   * emits nothing for an unchanged URL, and no Restore button ever appeared. And a restore that
   * APPROVED the row left this cache holding the pre-approval validator and `approved: false`,
   * so a second Restore replayed a stale pair at the parent.
   *
   * An INPUT rather than a `viewChild` call on the parent, because two instances of this
   * component are mounted at once (paid and email are visibility-toggled, see
   * `campaigns.component.html`) and the parent has to address exactly one of them. The value is
   * opaque — only CHANGE matters, which is why it joins the lookup key below rather than being
   * read anywhere.
   */
  public readonly savedBriefRefreshToken = input(0);

  /**
   * The ids of the stored briefs this session owns: the parent's `knownBriefIds` (#5492).
   *
   * The parent's save refuses only a brief it does NOT own, so the review step uses this to say the
   * generated brief can't be saved over an offer exactly when that is true: a brief just saved, or
   * restored, here is the parent's to update and does not block anything. Empty by default, which
   * treats every stored brief as someone else's.
   */
  public readonly ownedBriefIds = input<ReadonlySet<string>>(new Set<string>());

  /**
   * Whether this deployment can create X campaigns — `CampaignListResult.twitterCreateEnabled`, read
   * by the parent for the open brief. `CAMPAIGN_PLATFORMS` keeps X `disabled: true` as the static
   * default, and only an explicit yes lifts it here. `null` (no brief saved yet) defers to
   * `deploymentTwitterCreateEnabled`; `false`, or no yes from either, keeps the tile "Coming soon".
   */
  public readonly twitterCreateEnabled = input<boolean | null>(null);

  /**
   * Whether this deployment can create Google Demand Gen campaigns, as the parent reads it for the open brief (the
   * Implement tab's `demandGenEnabled`). `false` keeps Search planned on the Plan step (#6901), so a brief is not
   * written for Demand Gen alone where Demand Gen cannot be created; `null` (not read yet) does not.
   */
  public readonly demandGenEnabled = input<boolean | null>(null);

  /**
   * A brief the page asks this planner to open in its editor (#4983): the saved brief after Open to
   * edit, or the Implement tab's brief after Edit brief.
   *
   * The PARENT sends it, not this component, even for Open to edit, which starts here: the parent
   * owns the brief's row (`knownBriefIds`), so it records ownership first and only then asks for the
   * editor. Opening here directly would let a save leave before the page could name the row it
   * replaces, and that save is refused as `unowned-brief-exists`.
   *
   * Applied once per `requestId` by THIS instance. A planner re-created by a program change reads the
   * current request afresh, which is how Open to edit reaches the planner for the brief's own program;
   * a stale one never reaches it because the parent clears the request whenever the brief is discarded
   * or restored.
   */
  public readonly editRequest = input<CampaignBriefEditRequest | null>(null);

  /**
   * DOM id for the readonly UTM field, unique per INSTANCE.
   *
   * Two `lfx-planning-tab` instances stay mounted at once -- paid and email are
   * visibility-toggled rather than swapped with `@if`, deliberately, so neither loses its local
   * brief state. A hardcoded id therefore appeared twice in the document, and `for` binds to the
   * FIRST match: typically the hidden panel. The visible field was then left with no accessible
   * name, which is the association the id was added to create (cursor).
   *
   * Derived from `deliveryType` because that is what actually distinguishes the two instances.
   */
  protected readonly utmFieldId = computed(() => `planning-hubspot-utm-value-${this.deliveryType()}`);
  protected readonly manualUtmFieldId = computed(() => `planning-hubspot-manual-utm-${this.deliveryType()}`);

  /**
   * Whether Refine can change anything: any selected platform. X gets generated tweets since #7017, so
   * an X-only brief has copy to refine like the others; Microsoft gets its keywords regenerated.
   */
  protected readonly refineApplies = computed(() => this.selectedPlatforms().size > 0);

  /**
   * Whether this planner is planning a SEND rather than paid ads.
   *
   * Named for what it actually gates. Every use of it asks "is this not paid?" -- hide the budget
   * card, hide the ad channels, skip the platform requirement, omit `platforms` from the request --
   * and all of those are equally true of the survey surface. It was called `isEmail` when email
   * was the only send surface; keeping that name while survey rode on it would have made eleven
   * template sites read as a claim the code no longer makes.
   */
  protected readonly isEmailLike = computed(() => this.deliveryType() !== 'paid-marketing');

  /** Survey & Report: planned from a pasted source document rather than a scraped event page. */
  protected readonly isSurvey = computed(() => this.deliveryType() === 'survey');

  /** Newsletter: one issue of a brand's newsletter, planned from notes and the brand's previous issues. */
  protected readonly isNewsletter = computed(() => this.deliveryType() === 'newsletter');

  /**
   * An event email (not a survey, not a newsletter). Its Campaign Details card is hidden: Goal,
   * Target Audience and Value Prop are read only by the PAID prompt builders, every one of which is
   * gated off for email, so on this surface they were three inputs that changed nothing.
   */
  protected readonly isEventEmail = computed(() => this.deliveryType() === 'email');

  /**
   * Whether the event brief on screen is for an edition that has already started (#6819), so the review step can say
   * so. The event picker offers only upcoming editions, but a typed URL for one that has run (KubeCon NA in December)
   * still produced a full brief with no warning. A warning, not a block: the rule, `campaignBriefIsEarlierEdition`,
   * already lets a Post-Event send through for the edition that just ran. Surveys and newsletters have no edition.
   */
  protected readonly eventAlreadyStarted = computed(() => {
    const details = this.eventDetails();
    return (
      details !== null && !this.isSurvey() && !this.isNewsletter() && campaignBriefIsEarlierEdition(details, new Date(), this.emailStage() === 'Post-Event')
    );
  });

  /**
   * Where the planner hands off to. An email-like surface goes to its Audience tab first -- except
   * a newsletter, which has none and reuses its previous issue's lists on Implement.
   */
  private readonly handoffTarget = computed<'audience' | 'implement'>(() => (this.isEmailLike() && !this.isNewsletter() ? 'audience' : 'implement'));
  protected readonly proceedLabel = computed(() => (this.handoffTarget() === 'audience' ? 'Choose Audience' : 'Proceed to Implement'));
  protected readonly proceedAriaLabel = computed(() =>
    this.handoffTarget() === 'audience' ? 'Choose the send audience for this brief' : 'Proceed to implement with this brief'
  );
  protected readonly saveProceedLabel = computed(() => (this.handoffTarget() === 'audience' ? 'Save & Choose Audience' : 'Save & Proceed to Implement'));
  protected readonly saveProceedAriaLabel = computed(() =>
    this.handoffTarget() === 'audience' ? 'Save edits and choose the send audience' : 'Save edits and proceed to implement'
  );

  /**
   * How the event page is given on an events campaign: picked from the upcoming events (the
   * default) or typed. Typing stays available for an event that is not listed: a past edition, a
   * community event, a page that is not live yet.
   */
  protected readonly eventEntry = signal<CampaignEventEntryMode>('pick');
  /** The upcoming events could not be offered (the list failed to load or is empty), so only the URL field is shown. */
  protected readonly eventListUnavailable = signal(false);
  /** Whether this planner offers the event picker at all: an events campaign, not a survey or a newsletter. */
  protected readonly offersEventPicker = computed(() => this.programTypeConfig().id === 'events' && !this.isSurvey() && !this.isNewsletter());
  protected readonly showEventPicker = computed(() => this.offersEventPicker() && !this.eventListUnavailable() && this.eventEntry() === 'pick');
  /** The project the picker's request is made under. */
  protected readonly eventPickerProject = computed(() => this.projectContextService.activeContext()?.slug ?? '');
  /**
   * The URL card's wording. On survey the field is not a page to scrape but the link the call to
   * action opens, so the event copy would describe work this surface does not do.
   *
   * Overridden here rather than in `programTypeConfig`, which describes the PROGRAM (events vs
   * education) and is orthogonal to the delivery surface.
   */
  protected readonly urlCardLabel = computed(() => (this.isSurvey() ? 'Link being promoted' : this.programTypeConfig().urlLabel));
  protected readonly urlCardPlaceholder = computed(() => (this.isSurvey() ? 'https://...' : this.programTypeConfig().urlPlaceholder));
  protected readonly urlCardHelp = computed(() =>
    this.isSurvey() ? 'The survey or report landing page — whatever the call to action should open.' : this.programTypeConfig().urlHelp
  );

  // === Outputs ===
  public readonly proceedToImplementation = output<CampaignBriefOutput>();

  /**
   * The generated brief was discarded (`reset()`: Cancel, New Brief, a foundation or stage switch)
   * or replaced by an accepted `generate()`, so the next proceed is a new generation, not a refine
   * of this one. The page uses it to stop
   * carrying the typed X fields onto that brief.
   */
  public readonly briefDiscarded = output<void>();

  /**
   * A brief RESTORED from campaign-service, as opposed to one just generated.
   *
   * A separate output rather than a flag on the one above, because the difference is not a
   * detail of the payload: a generated brief has never been stored and must be, while a
   * restored one came out of storage and must NOT be written back. Emitting both through one
   * channel would leave the parent guessing which it received.
   */
  public readonly restoreSavedBriefRequested = output<CampaignSavedBriefOffer>();

  /**
   * The saved brief on offer, to be opened in this planner's editor rather than handed to Implement
   * (#4983). Same payload as `restoreSavedBriefRequested`, because the parent has to record ownership
   * of the row exactly as a restore does before the edited brief can be saved over it.
   */
  public readonly openSavedBriefRequested = output<CampaignSavedBriefOffer>();

  // === Constants ===
  /**
   * The picker's tiles: `CAMPAIGN_PLATFORMS`, with X's static `disabled` lifted on an explicit yes
   * from `twitterCreateEnabled`. Every other platform keeps its own flag untouched.
   */
  protected readonly platforms = computed<CampaignPlatformOption[]>(() => {
    const twitterSelectable = (this.twitterCreateEnabled() ?? this.deploymentTwitterCreateEnabled()) === true;
    return CAMPAIGN_PLATFORMS.map((p) => (p.id === 'twitter-ads' && twitterSelectable ? { ...p, disabled: false } : p));
  });
  protected readonly goals = computed(() => {
    const goalLabel = this.programTypeConfig().goalLabel;
    return CAMPAIGN_GOALS.map((g) => (g.id === 'conversions' ? { ...g, label: goalLabel } : g));
  });

  // === Forms ===
  protected readonly briefForm = this.fb.nonNullable.group({
    url: ['', [Validators.required]],
    // The SURVEY surface's source document. Not `Validators.required`: the control exists on every
    // surface, and requiring it unconditionally would make the paid and email forms invalid for a
    // field they never show. `canGenerate` applies the requirement on the one surface that has it.
    sourceText: [''],
    // The NEWSLETTER surface's identity: the brand as its HubSpot newsletters are named, and the
    // issue. Not required by validators for the reason `sourceText` is not; `canGenerate` applies it.
    newsletterBrand: [''],
    newsletterIssue: [''],
    campaignGoal: ['conversions'],
    targetAudience: [''],
    valueProp: [''],
    totalBudget: [''],
  });
  /** The url control as a signal, for the event picker: the template must not read the control's value directly under zoneless change detection. */
  protected readonly eventUrlValue = toSignal(this.briefForm.controls.url.valueChanges, { initialValue: this.briefForm.controls.url.value });
  /** Whether the url control holds anything, so the picker can show the page it stands for. */
  protected readonly hasEventUrl = computed(() => this.eventUrlValue().trim() !== '');

  /** The pages the suggestions panel reads, as typed. Its own form: it is not part of the brief. */
  protected readonly suggestionsForm = this.fb.nonNullable.group({ sources: [''] });

  /** Set once the user picks an entry mode themselves; see `onEventUnmatched`. */
  private eventEntryChosen = false;

  // === WritableSignals ===
  protected readonly step = signal<PlanningStep>('input');

  /** The brand's previous sent newsletters, newest first: the template and the content references. */
  protected readonly newsletterReferences = signal<AudienceLastSentEmail[]>([]);
  protected readonly newsletterReferencesState = signal<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  /** When the references read began (epoch ms), for the progress panel's elapsed time. */
  protected readonly newsletterReferencesStartedAt = signal<number | null>(null);
  /** The newsletter brand and issue as typed, and the brief slug they name. */
  protected readonly newsletterBrandValue = toSignal(this.briefForm.controls.newsletterBrand.valueChanges, {
    initialValue: this.briefForm.controls.newsletterBrand.value,
  });
  private readonly newsletterIssueValue = toSignal(this.briefForm.controls.newsletterIssue.valueChanges, {
    initialValue: this.briefForm.controls.newsletterIssue.value,
  });
  protected readonly newsletterSlug = computed(() => deriveNewsletterSlug(this.newsletterBrandValue() ?? '', this.newsletterIssueValue() ?? ''));
  /**
   * The brand dropdown: brands that have SENT a newsletter from this portal, most recent first.
   * Read once per project (the first read walks the portal, tens of seconds; the server caches it).
   */
  protected readonly newsletterBrands = signal<AudienceNewsletterBrand[]>([]);
  protected readonly newsletterBrandsState = signal<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  /** When the brands read began (epoch ms), for the progress panel's elapsed time. */
  protected readonly newsletterBrandsStartedAt = signal<number | null>(null);
  /**
   * The progress panel's steps while the portal is being read: the brands walk, then the brand's
   * issues. null when neither read is running. Both reads are optimistic steps rather than a
   * progress channel (campaign-service reports nothing while it walks), so the panel names the
   * read and counts the seconds; see `NewsletterProgressComponent`.
   */
  protected readonly newsletterPlanProgress = computed<NewsletterProgressStep[] | null>(() => {
    const brands = this.newsletterBrandsState();
    const references = this.newsletterReferencesState();
    if (brands !== 'loading' && references !== 'loading') return null;
    let brandsState: NewsletterProgressStep['state'] = 'done';
    if (brands === 'loading') brandsState = 'active';
    else if (brands === 'failed') brandsState = 'failed';
    const brandsStep: NewsletterProgressStep = { key: 'brands', label: CAMPAIGN_NEWSLETTER_PROGRESS_LABELS.brands, state: brandsState };
    let issuesState: NewsletterProgressStep['state'] = 'pending';
    if (references === 'loading') issuesState = brands === 'loading' ? 'pending' : 'active';
    else if (references === 'loaded') issuesState = 'done';
    else if (references === 'failed') issuesState = 'failed';
    return [brandsStep, { key: 'issues', label: CAMPAIGN_NEWSLETTER_PROGRESS_LABELS.issues, state: issuesState }];
  });
  /** When the running read began: the brands walk while it runs, else the references read. */
  protected readonly newsletterPlanProgressStartedAt = computed<number | null>(() =>
    this.newsletterBrandsState() === 'loading' ? this.newsletterBrandsStartedAt() : this.newsletterReferencesStartedAt()
  );
  protected readonly newsletterBrandOptions = computed(() =>
    this.newsletterBrands().map((row) => ({
      label: row.latestSentAt ? `${row.brand} (last sent ${row.latestSentAt.slice(0, 10)})` : row.brand,
      value: row.brand,
    }))
  );
  protected readonly suggestionsState = signal<'idle' | 'loading' | 'loaded' | 'failed'>('idle');
  protected readonly suggestions = signal<CampaignNewsletterSuggestion[]>([]);
  protected readonly suggestionsFailedUrls = signal<string[]>([]);
  /** The pages that could not be read, as one line for the partial-result notice. */
  protected readonly suggestionsFailedUrlsText = computed(() => this.suggestionsFailedUrls().join(', '));
  protected readonly suggestionsError = signal('');
  /** Suggestions already added to the notes, so each is added once. */
  protected readonly addedSuggestionUrls = signal<ReadonlySet<string>>(new Set<string>());
  /** The suggestions as the list renders them: each with whether it is already in the notes. */
  protected readonly suggestionRows = computed(() => {
    const added = this.addedSuggestionUrls();
    return this.suggestions().map((item) => ({ item, added: added.has(item.url), addLabel: added.has(item.url) ? 'Added' : 'Add to notes' }));
  });
  protected readonly suggestionKindLabels = CAMPAIGN_NEWSLETTER_SUGGESTION_KIND_LABELS;
  protected readonly suggestionMaxUrls = CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS;
  /** Previous issues the operator unticked; every other loaded issue is a reference. */
  protected readonly excludedReferenceIds = signal<ReadonlySet<string>>(new Set<string>());
  /**
   * The brand the loaded references were read for. The lookup waits for the brand to settle, so
   * for a moment after an edit the loaded issues are another brand's: they must not be sent, nor
   * pick the clone template, until the new brand's read replaces them.
   */
  protected readonly newsletterReferencesBrand = signal('');
  /** Whether the brand field has moved away from the brand the loaded references belong to. */
  protected readonly newsletterReferencesStale = computed(
    () => this.isNewsletter() && (this.newsletterBrandValue() ?? '').trim() !== this.newsletterReferencesBrand()
  );
  /** The references sent with the brief, newest first; the first is the issue's clone template. None while stale. */
  protected readonly selectedReferenceIds = computed(() =>
    this.newsletterReferencesStale()
      ? []
      : this.newsletterReferences()
          .filter((email) => !this.excludedReferenceIds().has(email.emailId))
          .slice(0, CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT)
          .map((email) => email.emailId)
  );
  /** The previous-issue picker's rows: each issue with its send day, its tick and the template mark. */
  protected readonly newsletterReferenceRows = computed(() => {
    const excluded = this.excludedReferenceIds();
    const templateId = this.selectedReferenceIds()[0] ?? '';
    return this.newsletterReferences().map((email) => ({
      email,
      sentDay: email.sentAt ? email.sentAt.slice(0, 10) : '',
      included: !excluded.has(email.emailId),
      isTemplate: templateId === email.emailId,
    }));
  });
  protected readonly selectedPlatforms = signal<Set<CampaignPlatform>>(new Set(CAMPAIGN_PLANNING_DEFAULT_PLATFORMS));
  /**
   * Whether the brief plans Google Search and Demand Gen (#6828, Google Ads reviewer A1). Either can be planned alone
   * (#6901), never neither: the step keeps the last ticked box ticked. Both on by default, so a new brief plans both,
   * as before.
   */
  protected readonly planSearch = signal(true);
  protected readonly planDemandGen = signal(true);
  /**
   * The ad copy the Plan step shows in its raw-copy pane and puts on the clipboard: the brief's checked copy, not the raw
   * stream, which the server's brief check has since trimmed and stripped of unplanned Google blocks (#6828). The stream
   * shows only while it is still arriving, or when the model's answer did not parse.
   */
  protected readonly briefCopyText = computed(() => campaignBriefCopyText(this.structuredCopy(), this.copyBuffer()));
  /** The Google campaign types sent to the generator; it writes copy only for these. */
  protected readonly googleCampaignTypes = computed<GoogleBriefCampaignType[]>(() =>
    googlePlannedCampaignTypes(this.planSearch(), this.planDemandGen(), this.demandGenEnabled())
  );
  protected readonly statusMessages = signal<string[]>([]);
  protected readonly eventDetails = signal<CampaignEventDetails | null>(null);
  /**
   * The previous issue the newsletter brief is cloned from, for the brief review: its name when
   * the brand's issues are loaded, its HubSpot id otherwise (a restored brief), and a plain
   * statement when the brief names none, since Implement cannot stage without one.
   */
  protected readonly newsletterTemplateLabel = computed(() => {
    const templateId = this.eventDetails()?.referenceEmailIds?.[0] ?? '';
    if (templateId === '') {
      return 'No previous issue is ticked, so there is no draft to clone. Tick one above and generate the brief again.';
    }
    const name = this.newsletterReferences().find((email) => email.emailId === templateId)?.emailName ?? '';
    return name !== '' ? name : `HubSpot email ${templateId}`;
  });
  /** The notes box was filled from the brief already saved for this issue, and not edited since. */
  protected readonly notesFromSavedBrief = signal(false);
  /** How many links the notes carry: the only links the issue can have. */
  protected readonly newsletterNoteLinksLabel = computed(() => {
    const count = extractHttpLinks(this.eventDetails()?.sourceText).length;
    if (count === 0) {
      return 'No link in the notes, so the issue will have none. Add each item’s link to its line to have it linked.';
    }
    return `${count} link${count === 1 ? '' : 's'} in the notes. The issue links to these and to nothing else.`;
  });

  /**
   * Email-brief editing (LFXV2-2770).
   *
   * An email brief comes back as event details and a UTM token — no `structuredCopy`, which is
   * why the paid Edit entry point is hidden for email. But the SCRAPE is what gets things wrong
   * (a wrong date, a venue that reads oddly, an audience the page never stated), and those are
   * exactly the fields the generator is instructed to use verbatim. Without an editor the only
   * remedy is to fix the event page and re-scrape.
   *
   * Held as a separate draft rather than mutating `eventDetails` in place, so Cancel restores
   * what the scrape actually returned rather than the last thing typed.
   */
  protected readonly isEditingEmailBrief = signal<boolean>(false);

  /** Why the survey brief edit could not be saved: an empty or over-limit source, an unusable link, or no title to name it by. */
  protected readonly emailEditError = signal<string>('');

  /**
   * The email brief editor, as a FormGroup rather than six signals.
   *
   * `frontend-checklist.md` 14.1 makes the `lfx-input-text` wrapper mandatory for changed form
   * controls, and the wrapper takes a FormGroup plus a control name -- `ngModel` is not supported.
   * Raw `<input>` bound to signals worked but recreated the wrapper's label/validation behavior
   * by hand, which is the duplication the rule exists to stop.
   *
   * `countryCode` is here for a reason the others are not: it became editable when the fallback
   * stopped inventing 'US'. An extraction that produces nothing now leaves it empty -- the honest
   * answer -- but without a field to correct it an operator could not build a country-scoped
   * audience at all. The fields beside it were already repairable; this one carried the
   * consequence.
   */
  protected readonly emailEditForm = this.fb.group({
    // Survey surface only; the event surface leaves it empty and the generator omits the line.
    sourceText: [''],
    name: [''],
    dates: [''],
    city: [''],
    countryCode: [''],
    audience: [''],
    registrationUrl: [''],
  });

  /**
   * The paid brief editor's Registration URL (#5490), as a FormGroup for the `lfx-input-text`
   * wrapper, the same reason `emailEditForm` is one.
   *
   * Since #7041 a newly generated brief whose page has no registration link gets the event page
   * itself; a brief generated before that, or one whose page URL is not absolute http(s), can still
   * have none, and every ad platform refuses a create whose saved brief has no destination. This field is the one
   * place an operator can set or correct it: Save & Proceed saves it with the brief, and the create
   * reads it from there.
   */
  protected readonly paidEditForm = this.fb.group({
    registrationUrl: [''],
    /** The Demand Gen copy's call to action (#7378), one of `displayCtaChoices`' options. */
    callToAction: [''],
    /** The Demand Gen block's `long_headlines` (#7378), one `{ text }` row each: Performance Max's long headlines and the Display ad's one. */
    longHeadlines: this.fb.array<FormGroup>([]),
  });
  /** The call-to-action control's value as a signal, for the choices and their flag to follow the select. */
  private readonly editDisplayCta = toSignal(this.paidEditForm.controls.callToAction.valueChanges, { initialValue: '' });

  /** Why the paid brief edit could not be saved: the Registration URL was changed to something that is not a full https:// address. */
  protected readonly paidEditError = signal<string>('');
  /** The Registration URL refusal, scrolled into view by `revealPaidEditError` since Save & Proceed sits below the copy editor. */
  private readonly paidEditErrorMessage = viewChild<ElementRef<HTMLElement>>('paidEditErrorMessage');
  protected readonly copyBuffer = signal('');
  protected readonly structuredCopy = signal<Record<string, unknown> | null>(null);
  protected readonly hsUtm = signal<string | null>(null);
  /**
   * The token the operator is typing because the lookup missed it (#6552), as a FormGroup for the
   * `lfx-input-text` wrapper (frontend-checklist 14.1), and why it was refused.
   */
  protected readonly hsManualForm = this.fb.group({ token: [''] });
  protected readonly hsManualError = signal<string | null>(null);
  /**
   * Whether the operator chose the current token, by picking a match or typing it (#6552). While set,
   * the token generation's own HubSpot answer does not replace it; a new lookup or a reset clears it.
   */
  private hsUtmChosenByOperator = false;
  /** Whether `hsUtm` is the edition match `preselectEditionMatch` chose (#6935), so a corrected year can choose again. */
  private hsUtmAutoMatched = false;
  /**
   * Whether the operator clicked a platform tile for this event (#7313, rule 8). Until then the saved brief on screen
   * starts the tiles on its platforms (`tileSeed$`). Tiles ticked before the event url is typed are the operator's choice
   * too, so a lookup does not clear it, and the foundation and stage switches carry it across their `reset()`. Only the
   * parent's `reset()` (New Brief, Cancel) clears it. A signal, so `tileSeed$` emits again once it is cleared.
   */
  private readonly platformsChosenByOperator = signal(false);
  /** Whether the tiles on screen were seeded from a saved brief rather than left at the default or chosen. */
  private tilesSeededFromBrief = false;
  /**
   * Untouched tiles follow the saved brief on screen (#7313, rule 8; `savedBriefTileReseed`): they start on its
   * platforms, and go back to the default when it goes or seeds nothing, so one event's platforms never carry into the
   * next. Reactive rather than called from each lookup, because the brief is set or cleared in several places, X becomes
   * selectable only when its capability read answers, and New Brief puts back untouched tiles for the brief still found.
   * Input step only: on the review step the tiles already made the brief. Paid only: the email planner has no tiles.
   */
  private readonly tileSeedInput = computed(() => {
    const saved = this.savedBrief();
    const selectable = new Set(
      this.platforms()
        .filter((platform) => !platform.disabled)
        .map((platform) => platform.id)
    );
    const paused = this.isEmailLike() || this.platformsChosenByOperator() || this.step() !== 'input';
    return paused ? null : { saved, selectable };
  });
  // Converted here, in the injection context `toObservable` needs; subscribed in `ngOnInit`.
  private readonly tileSeed$ = toObservable(this.tileSeedInput);
  protected readonly hsSearching = signal(false);
  protected readonly hsCreating = signal(false);
  /**
   * A create POST is in flight SOMEWHERE, regardless of which foundation the panel now shows.
   *
   * Distinct from `hsCreating`, which is rendering state and is cleared on a foundation switch so
   * the new panel does not inherit the old one's spinner. Clearing it there also freed the
   * button, and the switch's own lookup can answer "not found" while the original POST is still
   * committing -- so a second click dispatched a SECOND create. When both projects resolve to the
   * same HubSpot portal that is a duplicate campaign in a shared namespace, which cannot be
   * removed from this UI.
   *
   * A COUNTER rather than a boolean: two creates can legitimately overlap across a switch, and a
   * boolean cleared by the first to settle would re-open the button while the second is still
   * running. The offer returns only when the count reaches zero.
   */
  private readonly hsCreatesInFlight = signal(0);
  /**
   * Events a create MAY have made a campaign for, keyed `foundation|event`.
   *
   * Written by both arms: a confirmed `created: true`, and any create failure that is not a
   * definite refusal, where the POST may still have committed. `hsCreatedConfirmed` below marks
   * which -- suppression treats them alike, the status line does not.
   *
   * A superseded create still makes a real campaign upstream. Discarding its result for
   * RENDERING is right -- the operator moved on -- but forgetting it happened let the panel
   * re-offer Create for an event that now has one, and two projects on the same HubSpot portal
   * share that namespace.
   *
   * Keyed `foundation|event`, and NOT cleared on a foundation switch. Both halves are load-
   * bearing, and each was wrong in an earlier revision:
   *
   *   - keyed by EVENT ALONE, a create under portal A withheld Create for that event name under
   *     every other portal, above a false "Created in HubSpot" status. The re-check reads the new
   *     portal, never finds it, and cannot clear the record -- unrecoverable (dealako, round 4).
   *   - CLEARED on switch, the round-trip case reopens: dispatch under A, switch to B, the
   *     superseded create succeeds, switch back to A, and the record is gone -- so Create is
   *     offered for a campaign that exists.
   *
   * Keying by foundation and retaining across switches satisfies both: the record only ever
   * suppresses Create under the foundation the create was made from, and returning there still
   * finds it.
   *
   * TWO FOUNDATIONS ON ONE PORTAL is handled by `hsCreatedEventNames` below, NOT by this set,
   * and NOT by the in-flight guard -- an earlier version of this note claimed the latter and was
   * wrong. `hsCreatesInFlight` falls to zero when the POST settles, and the duplicate window is
   * HubSpot's INDEXING lag, which begins there. The two windows are adjacent, not overlapping.
   *
   * (Still true: no lookup or create response carries a portal id, so keying on the portal
   * itself is not available to this component. See `hsCreatedEventNames` for what is done
   * instead.)
   */
  private readonly hsCreatedEvents = signal(new Set<string>());

  /**
   * Event NAMES a create has succeeded for, under any foundation.
   *
   * Two foundations can share one HubSpot portal, and campaign names live in one namespace per
   * portal. So a create under A means an event-named campaign may exist for an operator now
   * standing in B -- and B's own lookup can legitimately come back empty while HubSpot indexes.
   *
   * This deliberately does NOT suppress Create, which is what made an event-only key
   * unrecoverable in dealako's round 4: a create under portal A withheld Create for that name
   * under every OTHER portal, permanently, because the re-check reads the new portal and can
   * never clear the record.
   *
   * It does exactly one thing: turns a would-be confident "No campaign found" into the honest
   * UNCONFIRMED reading, so the operator is told the name may already be taken on this portal
   * and can check before creating. Create stays available -- a different foundation may well be
   * a different portal, and refusing there is the round-4 lockout.
   *
   * Never cleared. The window it describes is unbounded (indexing lag has no stated ceiling) and
   * it costs one extra sentence in a status line, not a blocked control.
   */
  private readonly hsCreatedEventNames = signal(new Set<string>());

  /**
   * The subset of `hsCreatedEvents` keys whose create was CONFIRMED -- the response said so.
   *
   * The record is written from two arms that know very different things. The success arm saw
   * `created: true`, so a campaign exists and is merely unindexed. The error arm writes on any
   * status that is not a definite refusal, where nothing may have happened at all.
   *
   * Without this distinction the re-check branch told both stories as "Created, but HubSpot has
   * not indexed it yet" -- asserted as fact. For the transport-503 class that is the very harm
   * the error arm warns about: sending an operator to check HubSpot for a campaign that was
   * never attempted (dealako, round 6).
   *
   * Suppression does not read this. Both classes still block Create, because an unconfirmed
   * create may have landed. It changes only what the operator is TOLD.
   */
  private readonly hsCreatedConfirmed = signal(new Set<string>());

  /**
   * The subset of `hsCreatedEventNames` whose create was CONFIRMED.
   *
   * Separate from `hsCreatedConfirmed` because that one is keyed `foundation|event` and this
   * question is asked from a DIFFERENT foundation, where that key cannot match. Same distinction,
   * different lookup.
   */
  private readonly hsCreatedNamesConfirmed = signal(new Set<string>());
  /**
   * The event the panel is currently showing, as a SIGNAL.
   *
   * `lastLookedUpEvent` is a plain field, and a computed reading it never re-evaluates when it
   * changes -- a guard built that way is silently dead. Mirrored here by the one setter below so
   * hsCreateBlocked can depend on it honestly.
   */
  private readonly currentEvent = signal('');
  /**
   * Whether the Create control must stay disabled. Either this panel is creating, or a create
   * dispatched BEFORE a foundation switch has not settled yet.
   */
  protected readonly hsCreateBlocked = computed(
    () =>
      this.hsCreating() ||
      this.hsCreatesInFlight() > 0 ||
      this.hsCreatedEvents().has(`${this.activeFoundationSlug()}|${normaliseForMatch(this.currentEvent())}`)
  );
  protected readonly hsStatus = signal<string | null>(null);
  protected readonly hsNotFound = signal(false);
  /**
   * A create whose outcome could not be established.
   *
   * Distinct from a plain status string because it drives a CONTROL, not just copy: it is the
   * one state in which the create offer has been withdrawn but the operator still has work to
   * do, and a re-check is the only action that can resolve it.
   */
  protected readonly hsUnconfirmed = signal(false);
  /**
   * "Not found" was not established, so the create offer is withheld. Carries `inconclusive`.
   *
   * Deliberately does NOT claim the lookup missed rows. `inconclusive` is
   * `capped || campaigns.length > 0`, so it is equally true when HubSpot returned EVERYTHING and
   * only the local scorer rejected the rows — an earlier version of this doc asserted the
   * truncation, which is false in exactly that case and is the claim the signal one below now
   * repudiates.
   *
   * Either way the consequence is the same and is why the offer is withheld: creating on a
   * search that did not establish absence duplicates a campaign in the PORTAL-WIDE namespace every
   * foundation shares, and the duplicate cannot be removed from this UI.
   */
  protected readonly hsCreateSuppressed = signal(false);
  /**
   * The search could not be SHOWN to be complete. Carries the wire field `capped`.
   *
   * Deliberately NOT named for truncation. campaign-service's contract (design/connection.go)
   * defines `capped` as "true when the search could NOT be shown to be complete", which covers
   * HubSpot reporting more matches than it returned AND the cases where completeness is simply
   * unknown — an absent `total`, or one that contradicts the rows. All fail CLOSED.
   *
   * An earlier revision renamed this to `hsHubSpotTruncated`, on the belief that `capped` meant truncation on
   * the wire. It does not, and the rename made the signal name assert more than the response
   * establishes. Reverted; the status line it feeds must not claim truncation either.
   *
   * Separate from `hsCreateSuppressed` because the remedies differ: an unproven-completeness
   * result asks for a narrower term, while a result HubSpot returned in FULL whose rows the local
   * scorer rejected asks the operator to check the name.
   */
  protected readonly hsCompletenessUnproven = signal(false);
  protected readonly hsMatches = signal<{ name: string; hs_utm: string }[]>([]);
  /**
   * Whether the match picker has anything to offer.
   *
   * NOT `hsMatches().length > 1`. That threshold assumed the selected match was always IN the
   * list, so "more than one" meant "at least one alternative". It no longer is: `all_matches`
   * can only carry campaigns that HAVE a token, so when the best match is tokenless it is
   * excluded — and a single tokened alternative left the list at length 1 and stayed hidden,
   * with no way for the user to take the one token actually available.
   *
   * The real question is whether any listed match is not the one already selected.
   */
  protected readonly hsHasAlternatives = computed(() => this.hsMatches().some((m) => m.hs_utm !== this.hsUtm()));
  protected readonly keywords = signal<CampaignKeyword[]>([]);
  /**
   * The generated Google extension seeds, carried to the Implementation tab's editors.
   *
   * Held here rather than emitted straight through because generation and the hand-off are
   * separate moments: the SSE events arrive while the operator is still reading the brief, and
   * `onProceedToImplementation` is what posts them onward. There is no editor for any of the three
   * (callouts, sitelinks and, since #6737, structured snippets) on THIS tab -- the Implementation tab
   * owns that, and owns the cap enforcement with it.
   */
  protected readonly googleCallouts = signal<string[]>([]);
  protected readonly googleSitelinks = signal<CampaignSitelink[]>([]);
  protected readonly googleStructuredSnippets = signal<CampaignStructuredSnippet[]>([]);
  /**
   * Negative keywords the generator produced, carried to the Optimize tab's editor the same way
   * the three above are carried to the Implementation tab's — held here, emitted by
   * `onProceedToImplementation`, no editor on THIS tab.
   *
   * Set by the GENERATE stream only, as those three are. A refinement leaves it alone, and not for
   * their reason — there is nothing of the operator's here for a regeneration to overwrite, since
   * the only place they edit these is the Optimize tab's own text box after launch. It is that
   * `streamRefinedBrief` never scrapes: it has no event details to build negatives from, so a
   * regeneration there would replace a list grounded in the event page with one built from the URL
   * alone. A suggestion that is slightly stale beats one that is thinner.
   */
  protected readonly negativeKeywords = signal<string[]>([]);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly linkedInStrategy = signal<LinkedInTargetingStrategy | null>(null);
  private lastLookedUpEventValue = '';
  /**
   * The event the last lookup answered for.
   *
   * A property with a SETTER, not a bare field: `currentEvent` must stay in step with it or the
   * create-block computed reads a stale value, and three separate call sites writing both by
   * hand is exactly the drift that produces a guard which silently never fires. Writing one
   * writes the other, by construction.
   */
  protected get lastLookedUpEvent(): string {
    return this.lastLookedUpEventValue;
  }
  protected set lastLookedUpEvent(value: string) {
    this.lastLookedUpEventValue = value;
    this.currentEvent.set(value);
  }
  /**
   * Monotonic id for the in-flight create, identifying which one owns `hsCreating`.
   *
   * A counter rather than a captured value: the foundation and the event can both come BACK
   * (A -> B -> A), and an older create matching again would release a flag a newer one holds,
   * re-enabling the button under a running request. This only advances.
   */
  private createGeneration = 0;
  /**
   * The same monotonic id for the in-flight LOOKUP. Identical reasoning to createGeneration:
   * an A -> B -> A round trip while an A lookup is in flight leaves the old response matching
   * on event AND foundation, so it would pass an equality check and overwrite the newer one.
   */
  private lookupGeneration = 0;
  /**
   * Monotonic id shared by whichever brief-stream is in flight on `briefSubscription` --
   * generate's own or refine's. `generate()`, `reset()` and `submitRefine()` all unsubscribe the
   * previous `briefSubscription` before replacing it, and `sse.service.ts`'s `connect()` hands
   * each call its own raw `Subscriber`, so RxJS's own `Subscriber.unsubscribe()` (which sets
   * `isStopped` synchronously) already blocks that Subscriber's own later `.next()` calls -- #2439
   * was actually caused by `generate()` never calling `unsubscribe()` at all, not by unsubscribe
   * being insufficient. This counter is defense-in-depth on top of that unsubscribe(), not the
   * primary guard: it doesn't depend on `sse.service.ts` keeping its current one-Subscriber-per-
   * call shape, so a future change there (e.g. a shared/multicast source) can't silently reopen
   * the #2439 race without also breaking `generateIsCurrent`.
   */
  private generateGeneration = 0;
  private readonly urlInput$ = new Subject<string>();

  /**
   * A brief already saved for the event in the URL field, offered rather than applied.
   *
   * Never restored automatically. The user typed a URL to start a campaign; silently replacing
   * the empty form with someone's earlier work — possibly their own from a month ago — takes a
   * decision away from them and hides the fact that a stored brief exists at all. The banner
   * says what was found and leaves the choice.
   */
  protected readonly savedBrief = signal<CampaignBriefOutput | null>(null);
  /**
   * The saved briefs that share this event's page when there are several and none is chosen yet (#7859). Listed rather
   * than picked for the operator, and Proceed waits: saving beside them would file one more brief for the event.
   */
  protected readonly savedBriefMatches = signal<CampaignEventBriefMatch[]>([]);
  protected readonly mustChooseSavedBrief = computed(() => !this.editingExistingBrief() && this.savedBriefMatches().length > 1);
  /** The generated brief is being checked for a saved one: proceeding before the answer could file a second brief (#7859). */
  private readonly savedBriefCheckPending = signal(false);
  /** A brief of the list is being opened, and the save goes into that one. */
  private readonly savedBriefOpening = signal(false);
  protected readonly proceedHeld = computed(
    () => this.mustChooseSavedBrief() || (!this.editingExistingBrief() && (this.savedBriefCheckPending() || this.savedBriefOpening()))
  );
  /**
   * The generated brief was checked for a saved one, but the event page could not be asked (#7859): one filed under other
   * wording may exist, so the review step says so before Proceed.
   */
  protected readonly eventPageUnchecked = signal(false);
  protected readonly eventPageUncheckedText =
    'Could not check whether this event already has a brief saved under another name. If you proceed and it has one, this is saved as a second brief.';
  /**
   * The requests behind those two signals. Only one is acted on at a time: opening a listed brief stops the check, which is
   * run again if the brief does not open (`savedBriefCheckOwed`), and `cancelSavedBriefWork` ends both when the page moves on.
   */
  private savedBriefCheck: Subscription | null = null;
  private savedBriefOpen: Subscription | null = null;
  private savedBriefCheckOwed = false;
  /** Counts the choices that opened, so a URL lookup asked for before one does not replace it. A failed choice replaces nothing. */
  private savedBriefsChosen = 0;
  /**
   * The saved brief the Plan tab offers to restore or open (#7313, rule 1): `savedBrief` when it covers every ticked
   * platform (`savedBriefCoversSelection`), and always on the email planner, which has no tiles. Otherwise null: the
   * missing platforms are generated and merged into it on Proceed.
   */
  protected readonly offeredBrief = computed(() => {
    const saved = this.savedBrief();
    if (saved === null || this.isEmailLike()) return saved;
    return savedBriefCoversSelection(saved, this.selectedPlatforms()) ? saved : null;
  });

  /**
   * Why no brief is on offer, when that is worth saying.
   *
   * Two cases: `unreadable` means a brief EXISTS for this event and this build cannot open it,
   * and a failed lookup means we do not know. Both are worth saying BEFORE the user spends an
   * afternoon regenerating — but the reason changed with LFXV2-3200 and the copy changed with
   * it. The next save is no longer a find-then-UPDATE that quietly replaces whatever is there;
   * it is refused as unowned, because a brief that cannot be opened cannot be restored and so
   * the page can never hold its id. The warning now says the save will be REFUSED rather than
   * that it will replace. `none` sets this to null — there is nothing to warn about.
   */
  protected readonly savedBriefWarning = signal<string | null>(null);

  /**
   * Text for the always-present live region in the template.
   *
   * Both branches it covers appear ASYNCHRONOUSLY — a lookup answers some time after the user
   * stopped typing — so without this a screen-reader user is never told that a Restore action
   * became available, or that generating will now replace something. The offer wins when both
   * are set: it is the one that carries an action.
   */
  protected readonly savedBriefAnnouncement = computed(() => {
    const saved = this.offeredBrief();
    const warning = this.savedBriefWarning();
    if (this.mustChooseSavedBrief()) {
      const choose = `This event has ${this.savedBriefMatches().length} saved briefs. Choose the one to use before you proceed.`;
      return warning === null ? choose : `${choose} ${warning}`;
    }
    // Found but not offered (#7313, rule 1): its warning speaks of restoring it, so neither is announced here.
    if (saved === null && this.savedBrief() !== null) return '';
    if (saved !== null) {
      const name = saved.eventDetails.name || saved.eventDetails.slug;
      // Paid also offers Open to edit (#4983), so it names both actions; the email planner has only Restore.
      const actions = this.isEmailLike() ? 'A restore action is available.' : 'Open to edit and restore actions are available.';
      const offer = `A saved brief was found for ${name}. ${actions}`;
      // Both, when both are set. The offer used to win outright, which was right while a warning
      // meant there was nothing to restore. It is not any more: a loaded-but-unapproved brief now
      // sets BOTH, and announcing only the offer drops the half that says the brief cannot be
      // used downstream — the visible banner says it, so a screen reader must too.
      return warning === null ? offer : `${offer} ${warning}`;
    }
    return warning ?? '';
  });

  /**
   * Set when the current answer came from `lookUpGeneratedSlug`, the lookup keyed on the slug the
   * planner's brief will be saved under (#5492); `readAt` is the refresh token it was read under.
   * Cleared by every other answer `applySavedBrief` records.
   *
   * Only the URL lookup reads it: an answer of its own still in flight when Generate was pressed (a
   * year guess, a `none`) and read under the same token is older than this one, and must not replace
   * or clear it.
   */
  private readonly generatedSlugOffer = signal<{ readAt: number } | null>(null);

  /**
   * The slug the current found or unreadable answer is stored under, whichever lookup found it; null
   * for a miss or a failed lookup. An unreadable answer carries no brief to read the slug from, so it
   * is recorded with the answer (see `applySavedBrief`).
   */
  private readonly savedBriefSlug = signal<string | null>(null);

  /** `savedBriefId` as a signal, so the ownership check below re-runs when it changes. */
  private readonly savedBriefIdSignal = signal<string | null>(null);

  /**
   * Whether the stored brief is on the slug the planner's brief will be saved under and is not this
   * session's (#5492): the brief the parent's save would refuse to overwrite. Whichever lookup found
   * it, the URL lookup's year guess included.
   *
   * Ownership matters as much as the slug. After a Proceed the parent bumps the refresh token, the
   * URL lookup runs again and can find the very brief just saved, which the parent owns and updates
   * freely; that one blocks nothing.
   */
  private readonly storedBriefBlocksSave = computed(() => {
    const slug = this.eventDetails()?.slug ?? '';
    const storedSlug = this.savedBriefSlug();
    if (slug === '' || storedSlug !== slug) {
      return false;
    }
    const briefId = this.savedBriefIdSignal();
    return briefId === null || !this.ownedBriefIds().has(briefId);
  });

  /**
   * Whether Proceed merges into the saved brief on screen (#7313): it is stored under the slug this brief is saved under,
   * the only one `briefWithSavedPlatforms` combines with. A brief found under another slug is saved beside. Without
   * event details Proceed saves under the url's own slug (`slugFromUrl`), so that is the slug compared.
   */
  protected readonly notOfferedSavedBriefMerges = computed(() => {
    const slug = this.eventDetails()?.slug ?? this.slugFromUrl(this.eventUrlValue().trim());
    return slug !== '' && this.savedBriefSlug() === slug;
  });

  /** The review step's "can't be saved over it" offer: a found brief that blocks the save. */
  protected readonly savedBriefBlocksSave = computed(() => this.savedBrief() !== null && this.storedBriefBlocksSave());

  /** The review step's unreadable-brief warning: an unreadable brief that blocks the save. */
  protected readonly savedBriefWarningBlocksSave = computed(
    () => this.savedBrief() === null && this.savedBriefWarning() !== null && this.storedBriefBlocksSave()
  );
  /**
   * The review step's announcement: what its banner says, no more and no less, and nothing before
   * the review step (#5551). With a brief to offer, the banner shows the offer, says the generated
   * brief can't be saved over it when that blocks the save (`savedBriefBlocksSave`), and shows any
   * warning. With a brief found but not offered, because it lacks a ticked platform (#7313, rule 1), it says only what
   * Proceed does with it (`notOfferedSavedBriefMerges`): adds this brief's platforms to it, or saves this one separately. With none, it shows the warning only when the unreadable brief
   * blocks the save (`savedBriefWarningBlocksSave`), so one stored under another edition is not announced either.
   */
  protected readonly reviewSavedBriefAnnouncement = computed(() => {
    // Silent off the review step, where its region stays mounted (see the template), and while editing a saved brief.
    if (this.step() !== 'review' || this.editingExistingBrief()) return '';
    if (this.mustChooseSavedBrief()) return this.savedBriefAnnouncement();
    const saved = this.savedBrief();
    if (saved === null && this.savedBriefWarningBlocksSave()) return this.savedBriefWarning() ?? '';
    if (saved === null) return this.eventPageUnchecked() ? this.eventPageUncheckedText : '';
    // Not offered (#7313, rule 1): the banner only says what Proceed does with it (`notOfferedSavedBriefMerges`).
    // A ticked platform or Google campaign type it already has is left out of the merge (`briefCombinedWithSaved`), so the save asks first unless the brief is known (saved, restored or opened here).
    if (this.offeredBrief() === null) {
      const name = saved.eventDetails.name || saved.eventDetails.slug;
      const notice = this.notOfferedSavedBriefMerges()
        ? `A saved brief was found for ${name}. Proceeding adds this brief's platforms to it. Where it already has a ticked platform or Google campaign type, Implement asks before saving over it, unless you saved, restored or opened that brief here.`
        : `A saved brief was found for ${name}, under another event address. Proceeding saves this brief separately.`;
      // Its warnings speak of restoring it, which is not offered, so they are left out as in the banner.
      return notice;
    }
    const announcement = this.savedBriefAnnouncement();
    if (!this.savedBriefBlocksSave()) return announcement;
    // A paid brief is merged into it (#7313); an email brief still can't be saved over it.
    return this.isEmailLike()
      ? `${announcement} The generated brief can't be saved over it as it is.`
      : `${announcement} Proceeding adds this brief's platforms to it.`;
  });

  /** The id of the brief `savedBrief` holds. Kept in step with it; see `applySavedBrief`. */
  private savedBriefId: string | null = null;

  /**
   * The ETag the lookup observed for that brief, carried so the restore can hand the parent a
   * LAST-SEEN validator rather than none (LFXV2-3204).
   *
   * Kept in step with `savedBrief` exactly as the id is, so there is no state where a brief is
   * offered alongside a validator belonging to a different row. May legitimately be `null` — a
   * read that produced no ETag still yields a restorable brief — so the restore stays possible
   * without one and the parent decides what an absent validator permits.
   */
  private savedBriefEtag: string | null = null;

  /**
   * Whether that stored brief is APPROVED, carried alongside its id.
   *
   * The restore emits it because campaign-service refuses a create from an unapproved brief
   * (`BriefService.CreateCampaigns`). Without it the parent files a restored brief as
   * create-ready and the Implementation tab enables Create for a request that cannot succeed —
   * the same defect the save path already guards, one restore apart.
   */
  private savedBriefApproved = false;

  /**
   * The refresh token the offer above was read under — see `restoreSavedBriefRequested`.
   *
   * Starts at 0, the same value `savedBriefRefreshToken` starts at, so an offer from the page's
   * very first lookup is correctly NOT newer than a record the parent wrote before bumping.
   */
  private savedBriefReadAt = 0;

  /**
   * The previous issues a SAVED newsletter brief was styled on, held until the brand's issues are
   * loaded so the same ones can be ticked (`applySavedNewsletterReferences`). Null when no saved
   * newsletter brief is on offer.
   */
  private savedNewsletterReferenceIds: readonly string[] | null = null;

  /**
   * The brief `editingExistingBrief` opened, kept whole so Proceed can carry what this planner does
   * not model: the Reddit and Meta copy blocks, the program and the identity fields. Proceed builds
   * its brief from this planner's signals, and a brief built only from those would silently drop
   * them from the row it replaces.
   */
  private editBase: CampaignBriefOutput | null = null;

  /** The slug to look up, with the event page it came from: two pages can share a slug (#7859). */
  private readonly slugInput$ = new Subject<{ slug: string; page: string; url: string }>();

  /**
   * The generation's event details as the generator wrote them, and the key `withEditionSlug` gave
   * them (#6654). An event's `details` carry the slug and address of its page, and `writtenSlug` the generator's own
   * wording, which an older brief may be filed under (#7859). Kept so the key can be decided again when the URL lookup
   * answers after the generation did (`rekeyGeneratedBrief`); only a key this page set is ever changed.
   */
  private generatedEdition: { details: CampaignEventDetails; slug: string; urlSlug: string; page: string; writtenSlug: string } | null = null;

  /**
   * The edition of the event last picked from the upcoming-events list, with the page it set (#6851). The saved-brief
   * lookup judges each answer against it until a brief is generated, so a pick of the 2028 edition is not offered the
   * 2027 brief its nearest-first year keys find first (#6885). Applies only while that page is still the URL on the form.
   */
  private pickedEdition: { url: string; facts: CampaignBriefEditionFacts } | null = null;

  /**
   * Counts picks from the upcoming-events list, as part of the saved-brief lookup key (#6851). Picking an event whose page
   * is already on the form pushes an unchanged slug, which the lookup's `distinctUntilChanged` drops, so without this the
   * offer found before the pick (perhaps a later edition's, or a late answer that arrived while the URL was cleared) would
   * never be judged against the picked edition. Every pick therefore looks again.
   */
  private readonly pickedEditionKey$ = new BehaviorSubject<number>(0);

  /**
   * The slug the page is currently showing, as opposed to the one a given lookup was issued for.
   *
   * Read by the lookup subscription to drop a response whose key is no longer current. Kept as a
   * plain field rather than a signal because nothing renders it — it exists only to answer "is
   * this answer still about the thing on screen?" at the moment a response arrives.
   */
  private currentSlug = '';
  /** The event page address `currentSlug` was looked up for (`pageOf`); moves with it. */
  private currentPage = '';

  // === Editable Review Signals ===
  protected readonly editSearchHeadlines = signal<string[]>([]);
  protected readonly editSearchDescriptions = signal<string[]>([]);
  protected readonly editDisplayHeadlines = signal<string[]>([]);
  protected readonly editDisplayDescriptions = signal<string[]>([]);
  protected readonly editDisplayBusinessName = signal('');
  /** The most long headlines the brief keeps; the Add button stops there. */
  protected readonly maxDisplayLongHeadlines = GOOGLE_BRIEF_LONG_HEADLINE_COUNT;
  /**
   * Event copy rules apply to every brief but a course's, as the brief generator applies them
   * (`programType !== 'education'`), so the call-to-action list follows the same line.
   */
  protected readonly isEventBrief = computed(() => this.programTypeConfig().id !== 'education');
  /** The call-to-action select while editing (#7378): a saved value off the list stays selected and flagged. */
  protected readonly displayCtaChoices = computed(() => googleBriefCallToActionChoices(this.editDisplayCta() ?? '', this.isEventBrief()));
  /** The same judgment on the saved copy, so the read-only view flags an off-list call to action too. */
  protected readonly savedDisplayCtaChoices = computed(() => googleBriefCallToActionChoices(this.getDisplayCopy()?.['call_to_action'], this.isEventBrief()));
  protected readonly editKeywords = signal<CampaignKeyword[]>([]);
  protected readonly isEditing = signal(false);

  /**
   * True while the review step holds a brief that already exists (#4983): the saved brief opened from
   * the offer, or the Implement tab's brief reopened with Edit brief.
   *
   * The event is FIXED in this mode, and the URL field is disabled with it. The brief's row is keyed
   * on its event slug, and a replace that changed it would move the brief off its event: the next
   * lookup for that event would find nothing, and attribution keyed on the slug would split.
   * New Brief (`reset`) is the way to plan a different event.
   */
  protected readonly editingExistingBrief = signal(false);

  // === Refine Mode Signals ===
  protected readonly isRefining = signal(false);
  protected readonly refineFeedback = signal('');
  protected readonly refineStatusMessages = signal<string[]>([]);
  protected readonly isRefineStreaming = signal(false);
  protected readonly lastAppliedFeedback = signal<string | null>(null);
  protected readonly refineCount = signal(0);

  // === Computed Signals ===
  private readonly formValid = toSignal(this.briefForm.statusChanges, { initialValue: this.briefForm.status });
  /** The pasted source document, as typed. Only the survey surface shows or sends it. */
  protected readonly sourceTextValue = toSignal(this.briefForm.controls.sourceText.valueChanges, {
    initialValue: this.briefForm.controls.sourceText.value,
  });

  /** The limit campaign-service enforces on the source document, for the counter. */
  protected readonly sourceTextMaxChars = CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS;

  /** Its length as campaign-service counts it, so the counter and the server's 400 agree. */
  protected readonly sourceTextLength = computed(() => campaignSurveySourceTextLength(this.sourceTextValue() ?? ''));

  /** Over the limit by either measure the BFF applies: the counted length or the raw paste size. */
  protected readonly sourceTextTooLong = computed(() => campaignSurveySourceTextTooLong(this.sourceTextValue() ?? ''));

  /** Past the raw-size ceiling, which the counter cannot show: whitespace there collapses. */
  protected readonly sourceTextRawTooLong = computed(() => (this.sourceTextValue() ?? '').length > CAMPAIGN_SURVEY_SOURCE_TEXT_RAW_MAX_CHARS);

  /**
   * Email has no ad-channel requirement, and that asymmetry is the point of LFXV2-3201.
   *
   * The paid rule stands: a brief with no platform selected produces copy for nothing, so the
   * gate is real there. For email the same rule was a dead end — the user was shown "Ad Channels"
   * under a tab labelled Email and had to pick Google Ads before the channel would let them
   * proceed, which is not a requirement so much as a bug wearing one's clothes.
   */
  protected readonly canGenerate = computed(() => {
    if (this.formValid() !== 'VALID') {
      return false;
    }
    // Survey writes the email from the pasted document and scrapes nothing, so an empty one
    // leaves the generator with no facts at all -- it would return three lines or refuse.
    // Over the limit is refused upstream at save rather than cut, so Generate waits for a
    // shorter document instead of streaming a brief that cannot be saved.
    if (this.isSurvey()) {
      return (this.sourceTextValue() ?? '').trim() !== '' && !this.sourceTextTooLong();
    }
    // A newsletter is named by its brand and issue and written from the notes alone.
    if (this.isNewsletter()) {
      return (
        this.newsletterSlug() !== '' &&
        (this.sourceTextValue() ?? '').trim() !== '' &&
        !this.sourceTextTooLong() &&
        this.newsletterReferencesState() !== 'loading' &&
        !this.newsletterReferencesStale()
      );
    }
    return this.isEmailLike() || this.selectedPlatforms().size > 0;
  });
  protected readonly isGenerating = computed(() => this.step() === 'generating');
  protected readonly hasResults = computed(() => this.step() === 'review');
  protected readonly linkedInSponsoredCopy = computed<Record<string, unknown> | null>(() => {
    const copy = this.structuredCopy();
    if (!copy) return null;
    const nested = copy['platforms'] as Record<string, unknown> | undefined;
    return (copy['linkedin_sponsored'] as Record<string, unknown>) ?? (nested?.['linkedin_sponsored'] as Record<string, unknown>) ?? null;
  });
  /**
   * The review step's Google targeting block (#6560): locations, audience and assets note read by `googleBriefTargeting`,
   * which owns the rules, from the block that carries them: the Search copy, or the Demand Gen copy of a Demand Gen-only
   * brief (#6901). Read from `structuredCopy`, so a restored brief shows what it
   * saved; `null` (no Google copy, or one that says nothing about targeting) hides the block.
   */
  protected readonly googleTargeting = computed<GoogleBriefTargeting | null>(() => googleBriefTargeting(googleBriefTargetingBlock(this.structuredCopy())));

  // === Private State ===
  private briefSubscription: Subscription | null = null;
  /** The suggestions read in flight, cancelled when a newer one starts or the brand or foundation changes. */
  private suggestionsRequest: Subscription | null = null;

  /**
   * The active foundation slug, coalesced to `''` when there is no context.
   *
   * Shared by the lookup pipeline and the stale-response guard rather than each reading
   * `activeContext()?.slug` for itself: the guard compares the value a response was REQUESTED
   * with against the value now current, and the pipeline's `?? ''` means an absent context
   * reaches it as `''`. A guard re-deriving the raw `undefined` would compare `'' !== undefined`
   * and discard every legitimate response while no foundation is selected.
   */
  private readonly activeFoundationSlug = computed(() => this.projectContextService.activeContext()?.slug ?? '');

  /**
   * The active foundation as an OBSERVABLE, for the lookup pipeline.
   *
   * A foundation switch does NOT re-create this component: `/foundation/campaigns` is a
   * two-segment route in the foundation lens, and `nav-menu-base.directive.ts` `contextSwitchTarget`
   * navigates only on a lens change, off an entity page, or off the Project lens
   * landing/checklist pages, so a same-lens pick here just moves `?project=` with `Location.replaceState`. The page stays mounted
   * and `activeContext()` changes underneath it — which makes the foundation part of the lookup
   * key, not a value that can be read once.
   *
   * Built as an observable field rather than inside `ngOnInit` because `toObservable` needs an
   * injection context, and field initialisers have one.
   */
  private readonly activeFoundationSlug$ = toObservable(this.activeFoundationSlug);

  /**
   * The deployment's own X answer, read in the browser with no brief
   * (`GET /api/campaigns/twitter/create-capability`), once per foundation: the route sits behind the
   * campaign-manager guard, which needs the project to authorise a project-scoped caller. The parent's
   * per-brief answer is only there once a brief is saved, so without this a fresh Plan page kept X
   * "Coming soon" even with X creation on. The parent's answer wins whenever it has one; a failed or
   * refused read is `null`, unanswered.
   */
  private readonly deploymentTwitterCreateEnabled = toSignal(
    this.activeFoundationSlug$.pipe(
      switchMap((slug) =>
        isPlatformBrowser(this.platformId) && slug !== ''
          ? this.campaignService.getTwitterCreateCapability(slug).pipe(
              map((capability): boolean | null => capability?.enabled === true),
              catchError(() => of(null))
            )
          : of(null)
      )
    ),
    { initialValue: null }
  );

  // Part of the restore lookup key, not just a parameter passed to it. Switching Paid <-> Email
  // with a url already entered has to re-ask, because the answer genuinely differs per surface:
  // the same event can have a stored paid brief and no email one. Without this in `combineLatest`
  // the switch emits nothing, and the offer from the previous surface stays on screen for a brief
  // the current one is not allowed to open.
  private readonly deliveryType$ = toObservable(this.deliveryType);

  // Part of the lookup key, so a stage change must re-ask. Selecting Final Countdown after CFP
  // Launch names a DIFFERENT brief, not a filter on the same one — without this the planner would
  // keep the previous stage's restore offer on screen for a brief the new stage does not have.
  private readonly emailStage$ = toObservable(this.emailStage);

  // Part of the lookup key for a different reason than the three above: the others name a
  // DIFFERENT row, this one says the SAME row changed. Folding it into the key is what lets a
  // parent-side write get past `distinctUntilChanged`, which would otherwise drop a re-emission
  // of an unchanged `(slug, project, delivery, stage)` — and dropping it is exactly how the
  // cached answer outlived the row it described. See `savedBriefRefreshToken`.
  private readonly savedBriefRefreshToken$ = toObservable(this.savedBriefRefreshToken);
  // Converted here, in the injection context `toObservable` needs; subscribed in `ngOnInit`.
  private readonly editRequest$ = toObservable(this.editRequest);

  // === Lifecycle ===
  public ngOnInit(): void {
    this.tileSeed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((input) => {
      if (input === null) return;
      const next = savedBriefTileReseed(input.saved, input.selectable, this.tilesSeededFromBrief, CAMPAIGN_PLANNING_DEFAULT_PLATFORMS);
      this.tilesSeededFromBrief = next.seeded;
      if (next.tiles !== null) this.selectedPlatforms.set(new Set(next.tiles));
    });
    // The source text is half of a survey brief's identity (its title names a Google Form), so
    // editing it re-runs the lookup. The lookup itself is debounced and de-duplicated downstream.
    this.briefForm.controls.sourceText.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isSurvey()) {
        this.refreshBriefLookup(this.briefForm.controls.url.value.trim());
      }
    });
    // And when the SURFACE changes: the same Google Form link is `viewform` to the email lookup
    // and its title to the survey one, so the slug has to be derived again for the new surface.
    this.deliveryType$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshBriefLookup(this.briefForm.controls.url.value.trim());
    });
    this.urlInput$.pipe(debounceTime(500), takeUntilDestroyed(this.destroyRef)).subscribe((eventName) => this.lookupHubSpot(eventName));

    // The brand dropdown's rows, loaded when the newsletter surface is shown for a project.
    combineLatest([this.deliveryType$, this.activeFoundationSlug$])
      .pipe(
        filter(([delivery, project]) => delivery === 'newsletter' && project !== '' && isPlatformBrowser(this.platformId)),
        map(([, project]) => project),
        distinctUntilChanged(),
        switchMap((project) => {
          this.newsletterBrandsState.set('loading');
          this.newsletterBrandsStartedAt.set(Date.now());
          return this.campaignService.getAudienceNewsletterBrands(project).pipe(
            map((brands) => {
              this.newsletterBrandsState.set('loaded');
              return brands;
            }),
            catchError(() => {
              this.newsletterBrandsState.set('failed');
              return of<AudienceNewsletterBrand[]>([]);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((brands) => this.newsletterBrands.set(brands));

    // The newsletter surface has no link: the url control is disabled there, so the form's validity
    // does not wait on a field the surface never shows, and enabled again on every other surface.
    this.deliveryType$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((delivery) => {
      const url = this.briefForm.controls.url;
      if (delivery === 'newsletter') {
        url.disable();
      } else if (url.disabled) {
        url.enable();
      }
    });
    // Brand and issue are the newsletter brief's identity, so each edit re-runs the saved-brief lookup.
    merge(this.briefForm.controls.newsletterBrand.valueChanges, this.briefForm.controls.newsletterIssue.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.isNewsletter()) {
          this.refreshBriefLookup('');
        }
      });
    // The brand's previous issues, re-read when the brand settles. A failed read leaves the issue
    // plannable from the notes alone; it never blocks Generate.
    //
    // Keyed on the foundation and the surface as well as the brand. Issue ids belong to one
    // foundation's HubSpot portal, so a foundation switch with the brand still typed must drop the
    // previous foundation's issues and read again: left in place, their ids went into the next
    // brief as `referenceEmailIds` and Implement tried to clone an email from the other portal.
    combineLatest([
      this.briefForm.controls.newsletterBrand.valueChanges.pipe(
        debounceTime(500),
        map((brand) => (brand ?? '').trim()),
        distinctUntilChanged()
      ),
      this.activeFoundationSlug$,
      this.deliveryType$.pipe(map((delivery) => delivery === 'newsletter')),
    ])
      .pipe(
        distinctUntilChanged((a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]),
        switchMap(([brand, project, isNewsletter]) => {
          this.excludedReferenceIds.set(new Set<string>());
          // Cleared before the read, not when it answers: until then the ticked ids are the
          // previous key's, and Generate would send them.
          this.newsletterReferences.set([]);
          this.newsletterReferencesBrand.set(brand);
          // The previous brand's suggestions, and any read of them still in flight, go too.
          this.suggestionsRequest?.unsubscribe();
          this.suggestionsRequest = null;
          this.suggestions.set([]);
          this.suggestionsState.set('idle');
          if (!isNewsletter || brand === '' || project === '' || !isPlatformBrowser(this.platformId)) {
            this.newsletterReferencesState.set('idle');
            return of<AudienceLastSentEmail[]>([]);
          }
          this.newsletterReferencesState.set('loading');
          this.newsletterReferencesStartedAt.set(Date.now());
          return this.campaignService.getAudienceBrandNewsletters(project, brand, CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT).pipe(
            map((emails) => {
              this.newsletterReferencesState.set('loaded');
              return emails;
            }),
            catchError(() => {
              this.newsletterReferencesState.set('failed');
              return of<AudienceLastSentEmail[]>([]);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((emails) => {
        this.newsletterReferences.set(emails);
        this.prefillSuggestionSources(emails);
        // A saved brief for this issue may have arrived first: tick the issues it was styled on.
        this.applySavedNewsletterReferences();
      });

    // An observable of the input rather than an effect: opening the editor writes a dozen signals,
    // and it must happen once per request, not whenever something it reads changes.
    this.editRequest$
      .pipe(
        filter((request): request is CampaignBriefEditRequest => request !== null),
        distinctUntilChanged((a, b) => a.requestId === b.requestId),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((request) => this.openBriefInEditor(request.brief));

    // `switchMap`, so an edited URL cancels the lookup for the previous one. The persist path
    // needed a generation counter for the same hazard because its request must outlive the
    // component; this one must not, and a subscription that drops the stale response is the
    // simpler answer. `catchError` is INSIDE the switchMap so one failed lookup does not
    // terminate the stream and leave every later URL unchecked.
    //
    // Keyed on the foundation as well as the slug — see `activeFoundationSlug$`. A brief belongs
    // to one foundation's table, so the same event slug is a different lookup under a different
    // foundation, and `combineLatest` re-runs it when either half moves. `distinctUntilChanged`
    // compares the PAIR, so a re-emission that changes neither is still dropped.
    // The response carries the key it was REQUESTED for, and `applySavedBrief` drops it when
    // that key is no longer current. Reordering these operators cannot fix THAT on its own:
    // `switchMap` can only unsubscribe once a value reaches it, and the debounce necessarily
    // withholds that value for 500ms, so an in-flight lookup always survives a key change made
    // inside the window — which is why the response is keyed rather than relying on cancellation.
    //
    // The ORDER still matters, for a different failure, and an earlier revision had it backwards
    // because this paragraph reads as a general argument against reordering. `distinctUntilChanged`
    // sits FIRST so that every intermediate key reaches the comparer. With the debounce first, a
    // key that changes and reverts inside the window never arrives as an intermediate value: the
    // eager clear in `onUrlInput` has already wiped the offer, the comparer then drops the
    // reverted pair as unchanged, and no lookup runs — the offer stranded for a brief that
    // exists. `onUrlInput` and the foundation subscription below both clear the offer
    // eagerly; without this guard the late response simply sets it again, for an event or a
    // foundation the user has already left.
    combineLatest([this.slugInput$, this.activeFoundationSlug$, this.deliveryType$, this.emailStage$, this.savedBriefRefreshToken$, this.pickedEditionKey$])
      .pipe(
        // Runs for BOTH surfaces. This was `filter(() => !this.isEmail())` while brief storage had
        // no delivery dimension: one row per `(foundation, event)` meant the row an email caller
        // found was whatever surface wrote last, and restoring a paid brief into an email plan
        // brings RSA headlines, a keyword list and a platform selection that mean nothing there.
        //
        // The KEY itself now carries the surface. Campaign-service keys a brief on
        // `(project, event_slug, delivery_type, stage)`, so an event holds a paid brief AND one per
        // stage of its email series, all live at once — none able to displace another. That is what
        // retired the gate: an email caller can no longer be handed a paid brief because it is not
        // the same row, rather than because a read-side check hid it.
        //
        // `delivery_type` is a top-level column, not a field smuggled into the free-form `targeting`
        // blob — an earlier revision of this branch did that to avoid a migration, and it is gone.
        // `loadBrief`'s surface comparison stays as defence in depth: the storage key is what keeps
        // the surfaces apart now, but a stale upstream mid-rollout is exactly when a mismatched row
        // would arrive.
        distinctUntilChanged(
          ([event, project, delivery, stage, token, picked], [nextEvent, nextProject, nextDelivery, nextStage, nextToken, nextPicked]) =>
            event.slug === nextEvent.slug &&
            event.page === nextEvent.page &&
            project === nextProject &&
            delivery === nextDelivery &&
            stage === nextStage &&
            token === nextToken &&
            picked === nextPicked
        ),
        // Counted before the wait: a choice made during it is newer than this lookup too (#7859).
        map((key) => ({ key, chosen: this.savedBriefsChosen })),
        debounceTime(500),
        // `token` rides along for the same reason the key parts do, but it is not a staleness
        // check: it is the provenance stamp `restoreSavedBriefRequested` carries to the parent.
        // Taken from the REQUEST rather than read at response time, so an answer dispatched
        // before a parent-side write cannot claim to post-date it.
        switchMap(({ key: [{ slug, page, url }, project, delivery, stage, token], chosen }) =>
          this.findSavedBrief(slug, url, project, delivery, stage).pipe(map((hit) => ({ slug, page, project, delivery, stage, token, chosen, hit })))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ slug, page, project, delivery, stage, token, chosen, hit }) => {
        // `delivery` joins the staleness check for the same reason `slug` and `project` are in it:
        // `switchMap` cancels the previous REQUEST, but a response already in flight when the user
        // flips Paid <-> Email still arrives, and it answers a question about the other surface.
        // Applying it would put a paid brief's Restore offer on the email planner — the exact
        // outcome the delivery scoping exists to prevent, reintroduced as a race.
        if (
          slug !== this.currentSlug ||
          page !== this.currentPage ||
          project !== this.activeFoundationSlug() ||
          delivery !== this.deliveryType() ||
          stage !== this.emailStage() ||
          // The operator has chosen a brief since this was asked, or is opening one (#7859).
          chosen !== this.savedBriefsChosen ||
          this.savedBriefOpening()
        ) {
          return;
        }
        // A lookup on the save key has answered under this same refresh token, so this answer (still
        // in flight when Generate was pressed) is the older guess about the same event and must not
        // replace or clear it (#5492). A later parent write bumps the token, and the re-lookup then
        // applies as usual.
        const generatedOffer = this.generatedSlugOffer();
        if (generatedOffer !== null && generatedOffer.readAt === token) {
          return;
        }
        this.applySavedBrief(hit.result, token, hit.matchedSlug);
        this.savedBriefMatches.set(hit.matches ?? []);
        this.rekeyGeneratedBrief();
      });

    // Clear the offer the MOMENT the foundation changes, not when the re-lookup answers. Between
    // those two points the brief on screen is one that was found in the previous foundation's
    // table, and the restore button would hand it to the Implementation tab under the new one.
    // The same eager-clear reasoning as `onUrlInput`, for the other half of the key.
    //
    // `skip(1)` because `toObservable` replays the current foundation on subscribe, and the one
    // the page opened with is not a change.
    this.activeFoundationSlug$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // The GENERATED brief goes too, not just the restore offer -- same reasoning as the
      // delivery-type/stage handler below. A brief stream started under foundation A keeps
      // writing into `eventDetails`/`structuredCopy`/`keywords` after the switch to B, since
      // nothing here used to unsubscribe `briefSubscription` or bump `generateGeneration`, and
      // `onProceedToImplementation` would persist A's mid-flight content as B's brief. `reset()`
      // drops the subscription, advances `generateGeneration`, and returns the panel to `input`,
      // exactly what a foundation switch needs since (unlike the stage switch) the url itself is
      // still valid but the portal answering it is not.
      // The tiles survive `reset()`, so whether the operator chose them (#7313) does too.
      const platformsChosenByOperator = this.platformsChosenByOperator();
      this.reset();
      this.platformsChosenByOperator.set(platformsChosenByOperator);
      this.cancelSavedBriefWork();
      this.savedBrief.set(null);
      this.savedBriefMatches.set([]);
      this.generatedSlugOffer.set(null);
      this.savedBriefSlug.set(null);
      this.savedBriefIdSignal.set(null);
      this.savedBriefId = null;
      this.savedBriefEtag = null;
      this.savedBriefApproved = false;
      // Back to the floor with the rest of the pair-and-its-provenance, at all three clear sites.
      // `savedBriefId` is `null` here so nothing can be emitted carrying it, but leaving a high
      // stamp behind would make this field the one piece of a cleared offer that still asserts
      // something — and the next reader of it would have no way to tell it was never refreshed.
      this.savedBriefReadAt = 0;
      this.savedBriefWarning.set(null);
      // The HubSpot state is cleared too, and the stale-response guard is not enough on its own.
      // That guard stops a LATE answer from landing; it does nothing about an answer that
      // already landed. campaign-service selects the HubSpot connection BY PROJECT, so once the
      // foundation changes, a token found under A is an answer to a question nobody asked about
      // B — and the url field does not change, so nothing else re-runs the lookup.
      //
      // Left in place, A's token stays in the field and rolls into B's brief, and A's Create
      // button stays live against B's portal. `lastLookedUpEvent` is cleared as well so the
      // early return cannot swallow the re-lookup for the same event under the new foundation.
      //
      // `hsUtm` was already reset to null by `reset()` above; re-set here anyway so this block
      // still reads as the complete list of HubSpot state this handler owns.
      this.lastLookedUpEvent = '';
      this.hsUtm.set(null);
      this.hsMatches.set([]);
      this.hsNotFound.set(false);
      this.hsCreateSuppressed.set(false);
      this.hsCompletenessUnproven.set(false);
      this.hsUnconfirmed.set(false);
      this.hsStatus.set(null);
      this.hsSearching.set(false);
      this.hsCreating.set(false);
      // hsCreatedEvents is NOT cleared here, and is keyed foundation|event so it does not need
      // to be. See its own doc: clearing lost the round-trip protection, while an event-only key
      // withheld Create permanently under every other portal.
      // INVALIDATE anything already in flight. Clearing hsCreating frees the button but leaves
      // an in-flight create still matching createIsCurrent, so after an A -> B -> A switch its
      // answer renders on a panel it was never asked about — and a stale not-found re-offers a
      // create for a campaign that may exist. The lookup below advances lookupGeneration on its
      // own; the create has no equivalent restart, so it is bumped here.
      this.createGeneration++;
      // And RE-ASK the question under the new foundation. Clearing alone left the panel dead:
      // the component stays mounted and the url does not change, so `urlInput$` never fires and
      // nothing else starts a lookup — the whole HubSpot block stayed hidden, with no create and
      // no re-check, until the operator retyped the same url. The event is still in the field,
      // and it is a different question now that a different portal answers it.
      const eventName = this.extractEventName(this.briefForm.controls.url.value.trim());
      // Same length gate `onUrlInput` applies before it will issue a lookup at all: a short or
      // half-typed url names no event, and asking about one would be a request nobody made.
      if (eventName.length > 3) {
        this.lookupHubSpot(eventName);
      }
    });

    // Clear the Restore offer the MOMENT the delivery type changes, for the same reason the
    // foundation subscription above clears it: between the switch and the re-lookup answering,
    // the offer on screen belongs to the OTHER surface, and `loadBrief` will now report that row
    // as absent. Leaving it up would let the user restore a paid brief into an email plan through
    // a button that is simply stale — the one path the server-side scoping cannot close.
    //
    // Deliberately NARROWER than the foundation handler: none of the HubSpot state is cleared.
    // That state is keyed by project and event, neither of which the surface switch changes, and
    // the UTM token found for this event is equally valid on both. Re-asking would be a request
    // nobody made. `skip(1)` for the same reason as above — the initial replay is not a change.
    //
    // The STAGE is merged in because it is identity too, not a filter: a CFP Launch and a Final
    // Countdown are different briefs upstream, so a stage change invalidates the current offer
    // exactly as a surface change does. Clearing on delivery type alone left the previous stage's
    // Restore button live and clickable for the whole debounce window while its replacement
    // lookup was still in flight — long enough to restore the wrong send.
    merge(this.deliveryType$.pipe(skip(1)), this.emailStage$.pipe(skip(1)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // The GENERATED draft goes too, not just the restore offer.
        //
        // Clearing only the offer left `briefSubscription`, `eventDetails` and the review step
        // intact, so the previous stage's draft stayed on screen and Proceed-able under the new
        // stage's label -- and `onProceedToImplementation` stamps the CURRENT stage onto whatever
        // content is there, persisting one stage's copy as another stage's send. An in-flight
        // generate could also land under the new selection for the same reason.
        //
        // `reset()` is the right tool: it drops the subscription, the event details and the review
        // step, and deliberately KEEPS the url and the restore offer -- the url because the
        // operator typed it and the event has not changed, the offer because it is keyed on
        // `(slug, foundation)` which a stage change does not touch.
        //
        // It does clear the HubSpot state, which this handler must NOT: the preamble above says
        // so, and it is right -- that state is keyed by project and event, neither of which a
        // stage change touches, and nothing re-runs the lookup afterwards (`lastLookedUpEvent` is
        // unchanged, so it early-returns). Losing it silently drops attribution from every brief
        // generated after a stage switch. Carried across rather than reordering `reset()`, whose
        // other callers -- Cancel and New Brief -- do want it cleared. Whether the operator chose the
        // token (#6552) travels with it, or the next generation's `hubspot_utm` would replace it.
        const hsUtm = this.hsUtm();
        const hsUtmChosenByOperator = this.hsUtmChosenByOperator;
        const hsUtmAutoMatched = this.hsUtmAutoMatched;
        // The tiles survive `reset()`, so whether the operator chose them (#7313) does too.
        const platformsChosenByOperator = this.platformsChosenByOperator();
        this.reset();
        this.hsUtm.set(hsUtm);
        this.hsUtmChosenByOperator = hsUtmChosenByOperator;
        this.hsUtmAutoMatched = hsUtmAutoMatched;
        this.platformsChosenByOperator.set(platformsChosenByOperator);

        // The offer, however, IS stage-specific: it names one stored row, and under the widened
        // key that row belongs to the stage that was selected when it was looked up. So it is
        // cleared here, after the reset that preserves it.
        this.cancelSavedBriefWork();
        this.savedBrief.set(null);
        this.savedBriefMatches.set([]);
        this.generatedSlugOffer.set(null);
        this.savedBriefSlug.set(null);
        this.savedBriefIdSignal.set(null);
        this.savedBriefId = null;
        this.savedBriefEtag = null;
        this.savedBriefApproved = false;
        this.savedBriefReadAt = 0;
        this.savedBriefWarning.set(null);
      });

    // Last, so the lookup pipeline above is already listening (#4756). A reload, a second tab or a
    // shared link carrying `?event=` prefills the field and runs the same lookup a typed URL does,
    // so the Restore offer is waiting. Nothing is restored or generated: the offer stays a choice.
    const fromAddress = this.eventUrlFromAddress();
    if (fromAddress !== null && this.briefForm.controls.url.value === '') {
      this.briefForm.controls.url.setValue(fromAddress);
      this.onUrlInput();
    }
  }

  // === Public Methods ===
  public reset(): void {
    this.briefDiscarded.emit();
    this.briefSubscription?.unsubscribe();
    this.briefSubscription = null;
    // The check was about the draft being dropped. A listed brief still opening is a stored one, and is offered as below.
    this.savedBriefCheckOwed = false;
    this.savedBriefCheck?.unsubscribe();
    // Belt-and-suspenders alongside the unsubscribe() above -- see the generateGeneration field
    // comment for why this counter isn't the primary guard against a superseded stream here.
    this.generateGeneration++;
    this.step.set('input');
    this.statusMessages.set([]);
    this.eventDetails.set(null);
    this.generatedEdition = null;
    this.isEditingEmailBrief.set(false);
    this.copyBuffer.set('');
    this.structuredCopy.set(null);
    this.hsUtm.set(null);
    this.hsManualForm.controls.token.setValue('');
    this.hsUtmChosenByOperator = false;
    this.hsUtmAutoMatched = false;
    this.platformsChosenByOperator.set(false);
    this.hsManualError.set(null);
    this.keywords.set([]);
    this.googleCallouts.set([]);
    this.googleSitelinks.set([]);
    this.googleStructuredSnippets.set([]);
    this.negativeKeywords.set([]);
    this.linkedInStrategy.set(null);
    this.errorMessage.set(null);
    // Audience and pitch described the brief just DISCARDED; leaving them pre-filled the next New
    // Brief with the old event's copy (LFX-Campaigns-Email-QA-Report B5). The url stays -- see the
    // restore-offer note below for why blanking it would strand that offer.
    this.briefForm.patchValue({ targetAudience: '', valueProp: '' });
    // How the event is entered starts over with the brief. Left as they were, one failed read of
    // the events list hid the picker for as long as the planner stayed mounted, and a switch to
    // the URL field made for one brief carried into the next. The url stays, so a page that is
    // not a listed event still lands in the URL field once the list has loaded.
    this.eventListUnavailable.set(false);
    this.eventEntry.set('pick');
    this.eventEntryChosen = false;
    // The restore offer is deliberately NOT cleared here, unlike everything above it.
    //
    // Cancel and New Brief discard the GENERATED brief. They say nothing about the STORED one,
    // which is still there and still the user's, and the offer is how they reach it without
    // regenerating. The offer's validity depends on `(slug, foundation)` alone — reset changes
    // neither — so what was true before it is still true after.
    //
    // Clearing it stranded the offer permanently rather than merely hiding it. `onUrlInput`
    // issues a lookup only when the slug CHANGES (`currentSlug` records what was last looked up),
    // and reset leaves the url field untouched, so retyping the same url is correctly a no-op and
    // no keystroke could bring the offer back. Re-pushing the slug does not work either: the
    // pipeline's `distinctUntilChanged` drops the unchanged `(slug, project)` pair, which is the
    // same trap the comment in `onUrlInput` already warns about. The next Proceed then created a
    // second row and hit the unowned-brief conflict.
    //
    // `savedBriefId` and `savedBriefEtag` are left in step with `savedBrief` by saying nothing
    // about any of them — the three are only ever written together, which is what
    // `restoreSavedBrief`'s both-or-neither guard depends on, and what stops a validator
    // outliving the brief it was read for.
    this.isEditing.set(false);
    this.isRefining.set(false);
    this.isRefineStreaming.set(false);
    this.refineFeedback.set('');
    this.refineStatusMessages.set([]);
    this.lastAppliedFeedback.set(null);
    this.refineCount.set(0);
    // New Brief is how the user leaves an existing brief to plan another event, so the event becomes
    // editable again here and nowhere else.
    this.leaveExistingBrief();
  }

  // === Protected Methods ===
  protected togglePlatform(platformId: CampaignPlatform): void {
    this.platformsChosenByOperator.set(true);
    this.tilesSeededFromBrief = false;
    const current = new Set(this.selectedPlatforms());
    if (current.has(platformId)) {
      current.delete(platformId);
    } else {
      current.add(platformId);
    }
    this.selectedPlatforms.set(current);
  }

  protected isPlatformSelected(platformId: CampaignPlatform): boolean {
    return this.selectedPlatforms().has(platformId);
  }

  /**
   * Whether a tile can be clicked: an enabled one always, a disabled one only to DESELECT it. X can
   * be chosen while `twitterCreateEnabled` says yes and then lose the capability (a foundation
   * switch, a flag turned off), and a selected tile nobody can clear would carry X into the brief
   * with no way back but a new one. The Implement tab blocks a held X with its own Remove.
   */
  protected isPlatformClickable(platform: CampaignPlatformOption): boolean {
    return !platform.disabled || this.isPlatformSelected(platform.id);
  }

  protected asArray(value: unknown): unknown[] | null {
    return Array.isArray(value) ? value.filter((v) => v != null) : null;
  }

  /** Read the pages for offers and news the issue could carry. Read-only; nothing is added until the operator clicks. */
  protected onFindSuggestions(): void {
    const brand = (this.newsletterBrandValue() ?? '').trim();
    const project = this.activeFoundationSlug();
    const urls = this.suggestionsForm.controls.sources.value
      .split(/[\s,]+/)
      .map((url) => url.trim())
      .filter((url) => /^https?:\/\//i.test(url))
      .slice(0, CAMPAIGN_NEWSLETTER_SUGGESTION_MAX_URLS);
    if (brand === '' || project === '') {
      return;
    }
    if (urls.length === 0) {
      this.suggestionsState.set('failed');
      this.suggestionsError.set('Enter at least one page link, starting with https://.');
      return;
    }
    this.rememberSuggestionSources(brand, urls.join(', '));
    this.suggestionsState.set('loading');
    this.suggestionsError.set('');
    // One read at a time, and only its own brand's: an answer that lands after the operator moved
    // to another brand or foundation would put unrelated offers in front of the new notes.
    this.suggestionsRequest?.unsubscribe();
    const isCurrent = (): boolean => (this.newsletterBrandValue() ?? '').trim() === brand && this.activeFoundationSlug() === project;
    this.suggestionsRequest = this.campaignService
      .suggestNewsletterItems(project, { urls, brand })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (!isCurrent()) {
            return;
          }
          this.suggestions.set(result.items);
          this.suggestionsFailedUrls.set(result.failedUrls);
          this.suggestionsState.set('loaded');
        },
        error: (error: unknown) => {
          console.error('Failed to read newsletter suggestions:', error);
          if (!isCurrent()) {
            return;
          }
          this.suggestions.set([]);
          this.suggestionsState.set('failed');
          this.suggestionsError.set('The pages could not be read. Check the links and try again.');
        },
      });
  }

  /** Append one suggestion to the notes as a single line, with its link, for the operator to edit. */
  protected onAddSuggestion(item: CampaignNewsletterSuggestion): void {
    if (this.addedSuggestionUrls().has(item.url)) {
      return;
    }
    const until = item.deadline ? ` (until ${item.deadline})` : '';
    const detail = item.detail ? ` — ${item.detail}` : '';
    const line = `${item.title}${detail}${until}: ${item.url}`;
    const current = (this.briefForm.controls.sourceText.value ?? '').replace(/\s+$/, '');
    this.briefForm.controls.sourceText.setValue(current === '' ? line : `${current}\n${line}`);
    this.briefForm.controls.sourceText.markAsDirty();
    this.addedSuggestionUrls.set(new Set([...this.addedSuggestionUrls(), item.url]));
  }

  /** Tick or untick one previous issue as a content reference. */
  protected onToggleNewsletterReference(emailId: string): void {
    const next = new Set(this.excludedReferenceIds());
    if (next.has(emailId)) {
      next.delete(emailId);
    } else {
      next.add(emailId);
    }
    this.excludedReferenceIds.set(next);
  }

  /** An event was picked from the list: its page becomes the URL, exactly as if it had been pasted. */
  protected onEventPicked(event: CampaignUpcomingEvent): void {
    const yearBefore = this.editionYear();
    const facts = campaignPickedEditionFacts(event);
    this.pickedEdition = facts === null ? null : { url: event.url.trim(), facts };
    // The offer on screen may have been judged without this edition: clear it now (the lookup below replaces it), the same
    // eager clear `refreshBriefLookup` does when the slug changes.
    this.currentSlug = '';
    this.pickedEditionKey$.next(this.pickedEditionKey$.value + 1);
    const url = this.briefForm.controls.url;
    url.setValue(event.url);
    url.markAsDirty();
    url.markAsTouched();
    this.onUrlInput();
    // The same page picked again does not look HubSpot up again, so the picked edition's year is matched here (#6935).
    this.rematchEditionMatch(yearBefore);
  }

  protected onEventListUnavailable(): void {
    this.eventListUnavailable.set(true);
  }

  /**
   * The page already in the form is not one of the listed events (a restored brief, a deep link,
   * a pasted community page): show it in the URL field rather than behind an empty picker. Only
   * until the user chooses a mode themselves, so "Choose from upcoming events" is not undone.
   */
  protected onEventUnmatched(): void {
    if (!this.eventEntryChosen) {
      this.eventEntry.set('url');
    }
  }

  protected setEventEntry(mode: CampaignEventEntryMode): void {
    this.eventEntryChosen = true;
    this.eventEntry.set(mode);
  }

  /**
   * Offer the upcoming events again after the list could not be loaded. Showing the picker again
   * makes it read the list afresh (a failed read is not kept), and it reports back if that fails too.
   */
  protected retryEventList(): void {
    this.eventListUnavailable.set(false);
    this.setEventEntry('pick');
  }

  protected onUrlInput(): void {
    const url = this.briefForm.controls.url.value.trim();
    const eventName = this.extractEventName(url);
    if (eventName.length > 3) {
      this.urlInput$.next(eventName);
    }

    // Keyed on the slug, not the event name: the slug is what the brief was filed under.
    //
    // This derivation is NOT identical to the write path's. `deriveEventSlug` reads
    // `brief.eventDetails.slug`. For an event that is the page's own slug (`slugFromUrl`, #7859) with
    // the edition year added (`withEditionSlug`, #6654), on purpose: a URL reused every year would
    // otherwise put each edition on last year's row, campaigns included. A brief saved before #7859
    // can sit under the generator's wording instead, and off the event surface it still does.
    //
    // Three things close that gap (#5492). `findSavedBrief` asks for the briefs saved from this event
    // page, whatever their slug, then retries a miss with the year-suffixed slugs, and
    // `lookUpGeneratedSlug` checks again once generation finishes, so the offer appears on the
    // review step at the latest. All skip a brief for an edition that has already started.
    //
    // A miss no longer loses work either way. The save runs its own `findBrief` on the generated
    // slug and REFUSES a brief this page does not own (LFXV2-3200); it does not save over it. On
    // the paid planner the refusal offers Open to edit and Replace saved brief (#4983).
    //
    // Cleared only when the slug changes AND a lookup will follow to replace what was cleared.
    //
    // Two ways to get this wrong, and the naive version hits both. Clearing on every keystroke
    // wipes the offer while `distinctUntilChanged` drops the unchanged pair, so nothing re-fetches
    // it. Clearing whenever the slug differs has the same end: emptying the field sets
    // `currentSlug` to '' with no lookup issued, and retyping the SAME url then clears again and
    // pushes a slug the pipeline may drop as unchanged — the offer gone for a brief that exists.
    //
    // Advancing `currentSlug` only on the branch that also emits keeps the two in step: the field
    // records what was last LOOKED UP, not what was last typed, so an empty field leaves both the
    // offer and the key alone and retyping the same url is correctly a no-op with the offer still
    // on screen.
    this.refreshBriefLookup(url);
    this.syncEventParam(url);
  }

  /** Hand the saved brief straight to the Implementation tab, skipping generation. */
  protected restoreSavedBrief(): void {
    const offer = this.currentOffer();
    if (offer !== null) {
      this.restoreSavedBriefRequested.emit(offer);
    }
  }

  /** Offer the brief the operator picked among several for this event (#7859), and save this session's brief under its key. */
  protected chooseSavedBrief(slug: string): void {
    this.savedBriefCheckOwed ||= this.savedBriefCheckPending();
    this.savedBriefCheck?.unsubscribe();
    this.openListedBrief(slug);
  }

  /**
   * Open the saved brief in this planner's editor instead of handing it to Implement (#4983).
   *
   * Emitted to the parent rather than opened here: the parent records ownership of the row first,
   * as a restore does, and then sends the brief back through `editRequest`. See that input.
   */
  protected openSavedBriefToEdit(): void {
    const offer = this.currentOffer();
    if (offer !== null) {
      this.openSavedBriefRequested.emit(offer);
    }
  }

  protected selectHsMatch(hsUtm: string, name: string): void {
    this.hsUtmChosenByOperator = true;
    this.hsUtmAutoMatched = false;
    this.hsUtm.set(hsUtm);
    this.hsStatus.set(`Selected: ${name}`);
  }

  /**
   * Use the token the operator typed (#6552), for a campaign the lookup did not find. The rule is
   * `hubSpotUtmTokenFromInput`; a refused token keeps the field as typed and shows why.
   */
  protected useManualHsToken(): void {
    const { token, error } = hubSpotUtmTokenFromInput(this.hsManualForm.controls.token.value ?? '');
    if (token === null) {
      this.hsManualError.set(error);
      return;
    }
    this.hsManualError.set(null);
    this.hsManualForm.controls.token.setValue('');
    this.hsUtmChosenByOperator = true;
    this.hsUtmAutoMatched = false;
    this.hsUtm.set(token);
    this.hsStatus.set(`Using the token you entered: ${token}`);
  }

  /**
   * Re-run the HubSpot lookup for the event already in the field.
   *
   * This exists because an unconfirmed create WITHDRAWS the create offer — the campaign may
   * already have been written, so re-offering it would invite a duplicate in a namespace every
   * foundation shares. That leaves a fresh lookup as the only way to establish what actually
   * happened, and `lookupHubSpot` returns early while the event is unchanged, so retyping the
   * same url is a no-op. Without this control the operator is told to check HubSpot and try
   * again with nothing on the page able to try.
   */
  protected recheckHubSpot(): void {
    const event = this.lastLookedUpEvent;
    if (!event || this.hsSearching() || this.hsCreating()) return;
    // Cleared so lookupHubSpot's own early return does not swallow this deliberate re-check.
    this.lastLookedUpEvent = '';
    this.lookupHubSpot(event);
  }

  protected createInHubSpot(): void {
    if (!this.lastLookedUpEvent) return;
    // Refused in the METHOD too, not only via [disabled]. A disabled attribute is a rendering
    // concern -- it can be bypassed, and a foundation switch re-enables the control the moment it
    // clears hsCreating -- while a duplicate campaign in a shared HubSpot portal cannot be undone
    // from this UI. The dispatch itself has to hold the line.
    if (this.hsCreatesInFlight() > 0) return;
    // Refuse when the field no longer names the event this offer was raised for. The button
    // survives a url edit because the HubSpot state is not reset until the 500ms debounced
    // lookup STARTS — so between typing and that debounce, the offer on screen belongs to the
    // previous event. Acting on it would create a campaign for an event the operator has left,
    // in a namespace nobody can clean up from this UI.
    //
    // Same shape as restoreSavedBrief's guard: keep the offer visible through a mid-edit url,
    // but only ever act on it while the field still names its own event.
    if (!this.panelStillShows(this.lastLookedUpEvent, this.activeFoundationSlug())) {
      return;
    }
    // The EMPTY/short field is refused on top of that, which panelStillShows deliberately does
    // not do. Keeping the captured event through a mid-edit url is right for deciding whether an
    // in-flight ANSWER may still be rendered — but "the field names nothing yet" is not
    // permission to perform an irreversible write into a namespace shared portal-wide.
    // restoreSavedBrief draws the same line. The offer stays VISIBLE either way; only acting on
    // it is refused, so a user who clears the field mid-edit loses nothing by retyping.
    if (this.extractEventName(this.briefForm.controls.url.value.trim()).length <= 3) {
      return;
    }
    this.hsCreating.set(true);
    // Counted separately so a foundation switch cannot free the button under a live POST.
    this.hsCreatesInFlight.update((n) => n + 1);
    this.hsStatus.set(null);
    // Captured for the same reason the lookup captures it: the create is slow enough for the
    // operator to retype the url and start a lookup for a DIFFERENT event while it is in flight.
    // Without this, a create for event A writes A's token into event B's panel, or withdraws the
    // create offer B's own lookup just raised.
    const capturedEvent = this.lastLookedUpEvent;
    const capturedFoundation = this.activeFoundationSlug();
    const generation = ++this.createGeneration;
    this.campaignService
      .createHubSpotUtm(capturedFoundation, capturedEvent)
      .pipe(
        // `take(1)`, NOT `takeUntilDestroyed` -- the same call the optimization tab's keyword
        // mutations make, for the same reason. This is a NON-IDEMPOTENT create against a
        // portal-wide namespace: binding it to the view meant navigating away aborted the request
        // mid-flight, so neither arm recorded the outcome even though campaign-service may
        // already have created the campaign. Returning before HubSpot indexes it then re-offered
        // Create -- the duplicate this whole component guards against, reached by leaving the
        // page (Copilot).
        //
        // `take(1)` still bounds the subscription: an HttpClient request is finite and
        // self-completing, so nothing leaks. It just does not CANCEL.
        //
        // WHAT THIS DOES AND DOES NOT BUY, since an earlier version of this comment claimed more
        // than it delivers: the outcome arm now runs, so a create that lands is recorded on THIS
        // instance and cannot be re-offered while the panel lives. It does NOT survive a REMOUNT
        // -- the record sets are instance signals, and this component sits inside an `@for`
        // tracked by `selectedProgramType()`, so switching program type destroys it and the new
        // instance starts empty (Copilot).
        //
        // Closing that needs the possibly-created state in a longer-lived service, or upstream
        // idempotency (#2086), which would make all of this unnecessary. Deliberately NOT done
        // here: session-scoping this state is a different change with its own lifetime questions,
        // and this PR is already several rounds deep.
        take(1),
        // finalize, not the two arms, so the count cannot leak. next/error cover every outcome
        // this service produces today, but a completion without emission would leave the create
        // counted forever and permanently withdraw the offer -- a worse failure than the
        // duplicate it guards against, because nothing would recover it short of a reload.
        finalize(() => this.hsCreatesInFlight.update((n) => Math.max(0, n - 1)))
      )
      .subscribe({
        next: (result) => {
          // Released before the render guard, but only by the create that still owns the flag.
          // Ordering matters because returning first left the button disabled and "Creating..."
          // frozen on the new event's panel forever; ownership matters because releasing
          // unconditionally lets an OLDER create re-enable the button while a newer one is
          // still running, which is how a duplicate gets made.
          if (this.createIsCurrent(generation)) {
            this.hsCreating.set(false);
          }
          // Recorded BEFORE the ownership guards, deliberately. A superseded create still made a
          // real campaign upstream; discarding its RESULT is right, but forgetting it happened
          // let the panel re-offer Create for an event that now has one.
          // EVERY emitted response records a possibly-created campaign, not just a truthy
          // `created`. A response that arrived but did not say so -- a malformed body, a missing
          // flag -- is exactly the "may or may not have been created" case the else arm below
          // already tells the operator about, and it was writing no record at all. A later empty
          // lookup then found nothing and restored Create, so a POST that DID commit could be
          // duplicated by the very message warning about it (Copilot).
          //
          // The confirmed marker still requires the flag: recording possibly-created is a
          // suppression decision, saying "Created" is a claim about fact.
          this.hsCreatedEvents.update((seen) => new Set(seen).add(`${capturedFoundation}|${normaliseForMatch(capturedEvent)}`));
          this.hsCreatedEventNames.update((seen) => new Set(seen).add(normaliseForMatch(capturedEvent)));
          if (result?.created) {
            this.hsCreatedConfirmed.update((seen) => new Set(seen).add(`${capturedFoundation}|${normaliseForMatch(capturedEvent)}`));
            this.hsCreatedNamesConfirmed.update((seen) => new Set(seen).add(normaliseForMatch(capturedEvent)));
          }
          // RECONCILE THE PANEL the record just contradicted, before the ownership guards drop
          // this result.
          //
          // The records above are written unconditionally, deliberately -- a superseded create
          // still made a real campaign. But a lookup that already returned not-found has left
          // `hsNotFound` true, and the new record makes `hsCreateBlocked` true too. That pair is
          // a dead end: a disabled Create button beneath "No campaign found", with no re-check
          // offered, recoverable only by reloading the page.
          //
          // Reached by an ordinary A -> B -> A round trip where the stale create settles after
          // the replacement lookup returned. Narrow on purpose: only when the record the stale
          // create just wrote is the one the CURRENT panel would read. Anything else is a result
          // for a panel the operator has left, and still belongs to the guards below.
          this.reconcilePanelAfterStaleCreate();
          // Generation first, then panelStillShows — the same pair the lookup arms use. An
          // A -> B -> A round trip makes panelStillShows match a SUPERSEDED create again, and
          // rendering its result would write a token from a create the operator has moved past.
          if (!this.createIsCurrent(generation)) return;
          if (!this.panelStillShows(capturedEvent, capturedFoundation)) return;
          // `created` alone decides success. HubSpot assigns the token, and not necessarily by
          // the time the create returns — so requiring hs_utm too would report a campaign that
          // WAS created as a failure, leave the Create button up, and invite a retry that writes
          // a SECOND campaign into the connected portal's namespace. Upstream refuses an id-less create
          // rather than reporting one as success, so `created` is trustworthy on its own.
          if (result?.created) {
            if (result.hs_utm) {
              this.hsUtm.set(result.hs_utm);
            }
            this.hsNotFound.set(false);
            // The re-check stays available when the response carried no token. That does NOT
            // establish that HubSpot has not assigned one — the marketing create is not
            // documented to return `hs_utm` at all — so a re-read is exactly what settles it,
            // and lookupHubSpot's early return means retyping the same url cannot. Create stays
            // hidden either way (hsNotFound is false), so this offers the ONE action that can
            // still make progress rather than a dead end.
            this.hsUnconfirmed.set(!result.hs_utm);
            this.hsStatus.set(
              result.hs_utm
                ? `Created: ${result.campaign_name}`
                : // NOT "HubSpot has not assigned one yet" — that is a guess. The marketing
                  // create is not documented to return `hs_utm`, so an absent token here means
                  // only that THIS RESPONSE did not carry one; the campaign may already have a
                  // token the very next lookup can see. Say what is known, and let the re-check
                  // establish the rest.
                  `Created: ${result.campaign_name} — its UTM token is not known yet; check again to read it back`
            );
          } else {
            // Same reasoning as the error arm: without a `created` flag the outcome is unknown,
            // so the action is withdrawn rather than offered again.
            this.hsNotFound.set(false);
            this.hsUnconfirmed.set(true);
            this.hsStatus.set('The campaign may or may not have been created — check HubSpot before trying again.');
          }
        },
        error: (err: unknown) => {
          // Recorded on an UNCONFIRMED failure too, and before the ownership guards for the same
          // reason the success arm is. A 400/404 proves nothing was created, but every other
          // outcome -- a lost connection, a timeout, a 5xx -- means the POST MAY have committed.
          // Recording only definite successes left this gap: the offered re-check can return an
          // empty result while HubSpot is still indexing the campaign that did land, and Create
          // was then re-enabled for a campaign that exists.
          //
          // Erring toward recording is right here: a spurious record withholds Create while a
          // missing one writes a duplicate nobody can delete. The record lasts the SESSION and is
          // cleared only by a lookup positively finding the campaign -- there is deliberately no
          // count-based expiry, because an empty search under an eventually-consistent index
          // proves lag, not absence. An operator whose create never landed recovers by creating
          // it in HubSpot directly, and the re-check status says so for this class rather than
          // asserting the campaign was created.
          const failStatus = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status: unknown }).status) : 0;
          if (!isDefiniteRefusal(failStatus)) {
            this.hsCreatedEvents.update((seen) => new Set(seen).add(`${capturedFoundation}|${normaliseForMatch(capturedEvent)}`));
            this.hsCreatedEventNames.update((seen) => new Set(seen).add(normaliseForMatch(capturedEvent)));
            // The SAME reconciliation the success arm does. This arm writes the same two records
            // and then returns on a non-current generation, so without this a 503 or timeout
            // after a foundation switch stranded the panel exactly as a stale success did
            // (cursor). Gating the repair on `created` fixed the symptom in one arm only.
            this.reconcilePanelAfterStaleCreate();
          }
          if (this.createIsCurrent(generation)) {
            this.hsCreating.set(false);
          }
          // Generation first, as on the other three arms: a superseded create's FAILURE says
          // nothing about the current one, and rendering it would withdraw a live offer or
          // strand the panel on a message belonging to a create the operator has left.
          if (!this.createIsCurrent(generation)) return;
          if (!this.panelStillShows(capturedEvent, capturedFoundation)) return;
          // The STATUS is read, not discarded. campaign-service separates the outcomes
          // deliberately, and collapsing them here would throw that away at the last step:
          //
          //   400 — HubSpot rejected it, or the connection is unusable. NOTHING was created,
          //         so the create offer stays up and the operator can correct and retry.
          //   401 — the session is not authenticated. Refused at the boundary, nothing created.
          //   403 — not permitted to create on this project. Refused before any write.
          //   404 — no HubSpot connection for this project. Also nothing created, but the
          //         remedy is to connect HubSpot rather than to change the name.
          //   else — UNCONFIRMED. The campaign may already exist, so the offer is WITHDRAWN and
          //         only a fresh lookup can establish what happened.
          //
          // All four are `isDefiniteRefusal`: each is refused AT THE BOUNDARY, before any write
          // is attempted, which is what makes "nothing was created" a fact rather than a guess.
          //
          // 500 is UNCONFIRMED here, and stays that way even though campaign-service now
          // reserves 500 for pre-send faults alone (it moved "the campaign was not returned
          // after creation" to a 503). Trusting 500 as "definitely not created" would need
          // every layer in the path to honour that rule, and this UI cannot verify that from
          // here: only the service's own 500s carry the pre-send guarantee, and a status code
          // does not say who produced it. The BFF's transport failures are 503 for the same
          // reason, so the ambiguous reading costs a re-check, while being wrong the other way
          // costs a duplicate campaign nobody can remove from this UI.
          //
          // Treating every status as "may have been created" hid two actionable failures behind
          // a message telling the operator to check HubSpot for a campaign never attempted; the
          // fix must not overshoot into the opposite error.
          const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status: unknown }).status) : 0;
          // The four boundary refusals only (`isDefiniteRefusal`). 500 was here on the strength of
          // campaign-service RESERVING it for the pre-send position ("a fault discovered AFTER the
          // create returned without error is a 503", design/connection.go) -- but that contract
          // governs what campaign-service SENDS, and this status is not read from
          // campaign-service. It is read from OUR BFF, which raises its own 500 for a fault at any
          // position, INCLUDING after the create has already landed: `createHubSpotCampaign`
          // validates the upstream response and throws a plain Error when a 2xx carries no
          // usable campaign ("The campaign service reported a create but returned no usable
          // campaign"), and the error handler answers any non-BaseApiError with 500. The
          // campaign MAY exist at that point -- the validation refuses precisely because the
          // response cannot be trusted to say -- so a 500 here can mean ALREADY CREATED IN
          // HUBSPOT. That uncertainty is the reason this branch is unconfirmed, not a claim
          // either way (Copilot).
          //
          // Not the post-2xx JSON.parse route an earlier version of this comment cited: a parse
          // failure is a SyntaxError, which `executeRequest`'s catch-all now classifies as a
          // transport 503, not a 500 (Copilot).
          //
          // Re-offering Create there is the duplicate this whole handler exists to prevent, and
          // the duplicate cannot be removed from this UI. A 500 costs a re-check; a duplicate
          // costs a campaign nobody can delete. Unconfirmed is the honest reading.
          // The SAME predicate the record site asks. Listing the statuses again here is what let
          // the two drift: 401/403 counted as definite for the record and unconfirmed for the
          // message, so an authorization refusal wrote no record -- correctly -- and still told
          // the operator the campaign might exist, withdrew Create, and cost them a re-check to
          // settle something the boundary had already settled.
          if (isDefiniteRefusal(status)) {
            // Nothing was created: keep the offer so the operator can act on the message.
            this.hsUnconfirmed.set(false);
            this.hsStatus.set(this.createFailureMessage(status, err));
            return;
          }
          // Unconfirmed — including any status this code cannot classify, because a
          // non-idempotent create must fail CLOSED. Clearing hsNotFound hides the action;
          // recovering needs a fresh lookup, which is the only thing that can establish what
          // actually happened.
          this.hsNotFound.set(false);
          this.hsUnconfirmed.set(true);
          this.hsStatus.set('The campaign may or may not have been created — check HubSpot before trying again.');
        },
      });
  }

  protected generate(): void {
    if (!this.canGenerate()) return;
    // Generating writes a NEW brief. Unreachable from the editor today (Generate lives on the input
    // step, which only `reset` returns to), and cleared here anyway so a generated brief can never be
    // proceeded as an edit of the one before it.
    this.leaveExistingBrief();
    // A generation replaces whatever brief Planning held, including one restored without passing
    // through `reset()`, so the next proceed must not carry that brief's X fields onto this one.
    this.briefDiscarded.emit();

    this.step.set('generating');
    this.statusMessages.set([]);
    this.eventDetails.set(null);
    this.isEditingEmailBrief.set(false);
    this.copyBuffer.set('');
    this.structuredCopy.set(null);
    this.keywords.set([]);
    this.googleCallouts.set([]);
    this.googleSitelinks.set([]);
    this.googleStructuredSnippets.set([]);
    this.negativeKeywords.set([]);
    this.linkedInStrategy.set(null);
    this.errorMessage.set(null);

    const budgetRaw = this.briefForm.controls.totalBudget.value;
    const budgetStr = typeof budgetRaw === 'string' ? budgetRaw.trim() : String(budgetRaw ?? '');
    // Sent only when it belongs to the URL being generated: a token is cleared when the lookup for a
    // new URL starts, 500 ms after typing stops, so a Generate inside that window would otherwise
    // carry the previous event's token. Without one, the server looks the event up itself.
    const hsUtm = this.lastLookedUpEvent === this.extractEventName(this.briefForm.controls.url.value.trim()) ? this.hsUtm() : null;
    const request = {
      url: this.briefForm.controls.url.value.trim(),
      // Sent explicitly. Omitting `platforms` is NOT enough on its own to mean "no ad channels":
      // the generator reads an absent list as the paid DEFAULT (`['google-ads']`), so absence
      // already means "use the default" for every paid caller and cannot also mean email. This
      // field is what makes the server skip ad-copy and keyword generation entirely.
      deliveryType: this.deliveryType(),
      // Survey only. Sent trimmed and omitted elsewhere, so the paid and email requests stay
      // byte-identical to what they were before this surface existed.
      ...(this.isSurvey() ? { sourceText: (this.briefForm.controls.sourceText.value ?? '').trim() } : {}),
      // Newsletter only: the issue's identity, its notes, and the previous issues it is styled on.
      ...(this.isNewsletter()
        ? {
            sourceText: (this.briefForm.controls.sourceText.value ?? '').trim(),
            newsletterBrand: this.briefForm.controls.newsletterBrand.value.trim(),
            newsletterIssue: this.briefForm.controls.newsletterIssue.value.trim(),
            referenceEmailIds: this.selectedReferenceIds(),
          }
        : {}),
      // Still omitted for email — `[]` would claim the user deselected every channel rather than
      // that ad channels do not apply here. With `deliveryType` above, the server no longer has
      // to infer anything from its absence.
      ...(this.isEmailLike() ? {} : { platforms: [...this.selectedPlatforms()] as CampaignPlatform[] }),
      // Only with Google Ads picked: the generator reads an absent list as both types.
      ...(!this.isEmailLike() && this.selectedPlatforms().has('google-ads') ? { googleCampaignTypes: this.googleCampaignTypes() } : {}),
      campaignGoal: (this.briefForm.controls.campaignGoal.value || undefined) as CampaignGoal | undefined,
      targetAudience: this.briefForm.controls.targetAudience.value.trim() || undefined,
      valueProp: this.briefForm.controls.valueProp.value.trim() || undefined,
      // Belt and braces with hiding the Budget card: the control still EXISTS in email mode, and
      // a value could reach it without the card being visible — a restored paid brief repopulates
      // the form. The server appends "Total Campaign Budget: $N" to the copy prompt, so a stray
      // value would put a paid-ad number into an email brief rather than merely go unread.
      totalBudget: !this.isEmailLike() && budgetStr && Number.isFinite(Number(budgetStr)) ? Number(budgetStr) : undefined,
      programType: this.programTypeConfig().id,
      // The token picked, typed or matched above, so generation does not look the event up again (#7041).
      ...(hsUtm ? { hsUtm } : {}),
    };

    // A prior generate() may still be running server-side (e.g. a slow AI extraction call) with
    // no explicit teardown here before now — without this, its late-arriving events land in the
    // same signals this new stream is about to write to. The generation guard below is
    // defense-in-depth on top of this unsubscribe(); see the generateGeneration field comment.
    this.briefSubscription?.unsubscribe();
    const generation = ++this.generateGeneration;
    this.briefSubscription = this.campaignService
      .generateBrief(this.activeFoundationSlug(), request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event: SSEEvent<CampaignSSEEventType>) => {
          if (!this.generateIsCurrent(generation)) return;
          this.handleSSEEvent(event);
        },
        error: () => {
          if (!this.generateIsCurrent(generation)) return;
          this.errorMessage.set('Connection lost. Please try again.');
          this.step.set('input');
        },
        complete: () => {
          if (!this.generateIsCurrent(generation)) return;
          if (this.step() === 'generating') {
            this.step.set('review');
            // A stream that ended without `done` reaches the review step here instead, and needs the
            // same check `done` makes; `lookUpGeneratedSlug` skips a slug already offered.
            this.lookUpGeneratedSlug();
          }
        },
      });
  }

  protected onProceedToImplementation(): void {
    if (this.proceedHeld()) return;
    if (this.isEditing()) {
      this.saveEdits();
      // Refused (a changed Registration URL that is not a full https:// address): the editor stays
      // open with its error, and the handoff stops, as the email editor's refusal stops it below.
      if (this.isEditing()) {
        return;
      }
    }
    // Same reason as the paid flush above: the emitted `eventDetails` is what generation is told
    // to use verbatim, so an editor still open here would send the UNCORRECTED scrape while the
    // user is looking at their correction on screen.
    if (this.isEditingEmailBrief()) {
      this.saveEmailEdit();
      // Refused (a survey source over the limit): the editor stays open with its error, and the
      // handoff stops -- otherwise the PREVIOUS facts go forward while the screen shows the edit.
      if (this.isEditingEmailBrief()) {
        return;
      }
    }
    // A corrected date just saved can start the saved-brief check again, under the new edition's key (#7859).
    if (this.proceedHeld()) return;
    const url = this.briefForm.controls.url.value.trim();
    const fallbackName = this.extractEventName(url);
    const fallbackSlug = this.slugFromUrl(url);
    // Every field here is EMPTY except the name and slug, which are derived from the URL the user
    // typed. `countryCode` was 'US' -- the one invented value in an otherwise honest blank record,
    // and the one that does damage: it reaches campaign-service's audience builder as `country`,
    // so a failed extraction for a Nairobi event built a United States audience. Real, plausible,
    // and wrong, which is worse than an audience that refuses to build.
    //
    // Empty instead. `countryNameFor` maps an unknown code to '' rather than a raw code, so the
    // builder receives no country filter rather than the wrong one.
    const scraped: CampaignEventDetails = this.eventDetails() ?? coerceCampaignEventDetails({ name: fallbackName, registrationUrl: url, slug: fallbackSlug });
    // The event page itself, kept beside the scraped registration link: the Audience tab drafts
    // from this page and finds its visitors, and the registration link is often another site or
    // empty. Events only: a survey's URL is the link being promoted, and a newsletter has none.
    const details: CampaignEventDetails = this.offersEventPicker() && isHttpUrl(url) ? { ...scraped, eventPageUrl: url } : scraped;
    const budgetRaw2 = this.briefForm.controls.totalBudget.value;
    const budgetStr = typeof budgetRaw2 === 'string' ? budgetRaw2.trim() : String(budgetRaw2 ?? '');
    const built: CampaignBriefOutput = {
      eventDetails: details,
      structuredCopy: this.structuredCopy(),
      keywords: this.keywords(),
      // `undefined` when the generator produced nothing, never `[]`, because the two mean different
      // things from here on: `[]` is a list and CLEARS the Implementation tab's editor, while
      // absence leaves entries the operator typed by hand alone. Emitting `[]` unconditionally
      // would store `[]` on every row this app writes and make the `null`-vs-`[]` contract
      // `toBriefInput` and `populateFromBrief` are built on unreachable. None of the three signals is
      // operator-editable on this tab — they are set from the stream and cleared on reset — so an empty one
      // can only mean the list was never generated.
      googleCallouts: this.googleCallouts().length > 0 ? this.googleCallouts() : undefined,
      googleSitelinks: this.googleSitelinks().length > 0 ? this.googleSitelinks() : undefined,
      googleStructuredSnippets: this.googleStructuredSnippets().length > 0 ? this.googleStructuredSnippets() : undefined,
      // `undefined` rather than `[]` on the same rule as the three above, though the consequence is
      // milder: nothing is cleared by an empty negative list, it simply offers the Optimize tab
      // nothing. Kept identical so one reader of these four lines does not have to hold two rules.
      negativeKeywords: this.negativeKeywords().length > 0 ? this.negativeKeywords() : undefined,
      hsUtm: this.hsUtm(),
      totalBudget: budgetStr && Number.isFinite(Number(budgetStr)) ? Number(budgetStr) : null,
      campaignGoal: (this.briefForm.controls.campaignGoal.value as CampaignGoal) || null,
      selectedPlatforms: [...this.selectedPlatforms()],
      linkedInCopy: this.getLinkedInCopy(),
      programType: this.programTypeConfig().id,
      // Carried onto the SAVED brief so the row records which send it is. Without it every stage
      // of a series would save to the same key and overwrite the one before it.
      emailStage: this.emailStage() || undefined,
      // Carried onto the SAVED brief, not just the generate request. The request's copy is
      // consumed and discarded server-side to pick generators; this one is persisted, and it is
      // what a later `loadBrief` compares against to decide whether this row belongs to the
      // surface asking. Omitting it here would store every brief as untyped — which reads as
      // paid — and an email brief saved that way is unopenable from the surface that wrote it.
      deliveryType: this.deliveryType(),
    };
    this.proceedToImplementation.emit(this.editBase === null ? this.briefWithSavedPlatforms(built) : this.briefOverEditBase(this.editBase, built));
  }

  protected copyToClipboard(): void {
    if (isPlatformBrowser(this.platformId) && navigator.clipboard) {
      navigator.clipboard.writeText(this.briefCopyText()).catch(() => {
        /* clipboard access denied — fail gracefully */
      });
    }
  }

  protected getSearchCopy(): Record<string, unknown> | null {
    const copy = this.structuredCopy();
    if (!copy) return null;
    const nested = copy['platforms'] as Record<string, unknown> | undefined;
    return (copy['google_search'] as Record<string, unknown>) ?? (nested?.['google_search'] as Record<string, unknown>) ?? null;
  }

  protected getDisplayCopy(): Record<string, unknown> | null {
    const copy = this.structuredCopy();
    if (!copy) return null;
    const nested = copy['platforms'] as Record<string, unknown> | undefined;
    return (
      (copy['google_display'] as Record<string, unknown>) ??
      (copy['demand_gen'] as Record<string, unknown>) ??
      (nested?.['google_display'] as Record<string, unknown>) ??
      (nested?.['demand_gen'] as Record<string, unknown>) ??
      null
    );
  }

  protected asStringArray(value: unknown): string[] {
    return Array.isArray(value) ? (value as string[]) : [];
  }

  protected intentClass(level: string): string {
    switch (level) {
      case 'High':
        return 'bg-green-100 text-green-700';
      case 'Medium':
        return 'bg-amber-100 text-amber-700';
      default:
        return 'bg-gray-100 text-gray-600';
    }
  }

  /** Open the email brief editor, seeded with what the scrape returned. */
  protected enterEmailEditMode(): void {
    const d = this.eventDetails();
    if (d === null) {
      return;
    }
    this.emailEditForm.setValue({
      // Defaulted: a scraped event brief carries no source document, and `setValue` throws on a
      // missing control value, which broke the email editor for every event brief.
      sourceText: d.sourceText ?? '',
      name: d.name,
      dates: d.dates,
      city: d.city,
      countryCode: d.countryCode,
      audience: d.audience,
      registrationUrl: d.registrationUrl,
    });
    this.emailEditError.set('');
    this.isEditingEmailBrief.set(true);
  }

  /**
   * Apply the edits to the brief the rest of the flow reads.
   *
   * Writes back into `eventDetails` because that is what `proceedToImplementation` emits and what
   * content generation is told to use verbatim — an edit that stopped at the form would show the
   * corrected date on screen while the generator still wrote the wrong one.
   */
  protected saveEmailEdit(): void {
    const d = this.eventDetails();
    if (d === null) {
      return;
    }
    // A survey's copy is written from its source text alone, so an emptied one is refused here
    // rather than saved and refused by campaign-service later.
    if (this.isSurvey() && (this.emailEditForm.controls.sourceText.value ?? '').trim() === '') {
      this.emailEditError.set('Paste the survey or report text the emails are written from.');
      return;
    }
    // The same limit campaign-service enforces at save: a longer source would be refused there,
    // after the operator had moved on believing the edit was kept. The raw size first, as Generate
    // and the BFF check it: mostly blank space collapses to a short count but is still refused.
    if (this.isSurvey() && (this.emailEditForm.controls.sourceText.value ?? '').length > CAMPAIGN_SURVEY_SOURCE_TEXT_RAW_MAX_CHARS) {
      this.emailEditError.set('The source text is too large, mostly blank space. Remove the extra spacing or shorten it.');
      return;
    }
    const sourceLength = campaignSurveySourceTextLength(this.emailEditForm.controls.sourceText.value ?? '');
    if (this.isSurvey() && sourceLength > CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS) {
      this.emailEditError.set(`The source text is ${sourceLength} characters; shorten it to ${CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS} or fewer.`);
      return;
    }
    // The link becomes the email's button, and an unusable one drops the button silently.
    if (this.isSurvey() && canonicalHttpUrl(this.emailEditForm.controls.registrationUrl.value ?? '') === '') {
      this.emailEditError.set('Enter the full survey or report link, starting with https://.');
      return;
    }
    const editedSource = (this.emailEditForm.controls.sourceText.value ?? '').trim();
    const editedUrl = (this.emailEditForm.controls.registrationUrl.value ?? '').trim();
    // A survey's slug follows its title when the link names only a page (a Google Form): the
    // lookup derives it from the source text, so an edited title has to move the stored slug with
    // it, or the brief is saved under a name its own lookup can never find again.
    const surveySlug = this.isSurvey() ? deriveSurveySlug(editedUrl || d.registrationUrl, editedSource) : '';
    // No slug means no identity to save or find the brief under, as brief generation refuses.
    if (this.isSurvey() && surveySlug === '') {
      this.emailEditError.set('Start the source text with a title in Latin letters or digits, so this brief has a name to be saved under.');
      return;
    }
    this.emailEditError.set('');
    this.eventDetails.set({
      ...d,
      ...(surveySlug !== '' ? { slug: surveySlug } : {}),
      sourceText: (this.emailEditForm.controls.sourceText.value ?? '').trim(),
      name: (this.emailEditForm.controls.name.value ?? '').trim(),
      dates: (this.emailEditForm.controls.dates.value ?? '').trim(),
      city: (this.emailEditForm.controls.city.value ?? '').trim(),
      // Upper-cased: `countryNameFor` looks the code up case-sensitively after its own
      // normalization, and an operator typing "ke" should not silently produce no country.
      countryCode: (this.emailEditForm.controls.countryCode.value ?? '').trim().toUpperCase(),
      audience: (this.emailEditForm.controls.audience.value ?? '').trim(),
      registrationUrl: (this.emailEditForm.controls.registrationUrl.value ?? '').trim(),
    });
    this.rekeyEditedEdition(d.slug);
    // The lookup reads the planning form, so it follows the edit or it asks under the old slug.
    // The URL first and silently: the source text's change is what re-runs the lookup, on both.
    if (this.isSurvey()) {
      this.briefForm.controls.url.setValue(editedUrl || d.registrationUrl, { emitEvent: false });
      this.briefForm.controls.sourceText.setValue(editedSource);
    }
    this.isEditingEmailBrief.set(false);
  }

  /** Discard the edits. `eventDetails` was never mutated, so nothing to restore. */
  protected cancelEmailEdit(): void {
    this.emailEditError.set('');
    this.isEditingEmailBrief.set(false);
  }

  protected enterEditMode(): void {
    const search = this.getSearchCopy();
    const display = this.getDisplayCopy();
    this.editSearchHeadlines.set([...this.asStringArray(search?.['headlines'])]);
    this.editSearchDescriptions.set([...this.asStringArray(search?.['descriptions'])]);
    this.editDisplayHeadlines.set([...this.asStringArray(display?.['headlines'])]);
    this.editDisplayDescriptions.set([...this.asStringArray(display?.['descriptions'])]);
    this.editDisplayBusinessName.set((display?.['business_name'] as string) ?? '');
    this.editKeywords.set(this.keywords().map((kw) => ({ ...kw })));
    const longHeadlines = this.paidEditForm.controls.longHeadlines;
    longHeadlines.clear();
    for (const text of this.asStringArray(display?.['long_headlines'])) longHeadlines.push(this.longHeadlineRow(text));
    this.paidEditForm.patchValue({
      registrationUrl: this.eventDetails()?.registrationUrl ?? '',
      // The list's own spelling when the saved value matches it; an off-list value is kept as written, for the select to flag.
      callToAction: googleBriefCallToActionChoices(display?.['call_to_action'], this.isEventBrief()).selected,
    });
    this.paidEditError.set('');
    this.isEditing.set(true);
  }

  protected saveEdits(): void {
    // Judged first, so a refusal leaves every edit unapplied and the editor open with its message.
    const details = this.eventDetails();
    const editedUrl = (this.paidEditForm.controls.registrationUrl.value ?? '').trim();
    // `?? ''`: an older or partial brief carries no `registrationUrl`, as `enterEditMode` allows.
    const urlChanged = details !== null && editedUrl !== (details.registrationUrl ?? '').trim();
    if (urlChanged && !isHttpsRegistrationUrl(editedUrl)) {
      this.paidEditError.set('Enter the full registration link, starting with https://.');
      this.revealPaidEditError();
      return;
    }
    this.paidEditError.set('');
    if (urlChanged) {
      this.eventDetails.set({ ...details, registrationUrl: editedUrl });
    }

    const copy = { ...(this.structuredCopy() ?? {}) };
    const search = { ...((this.getSearchCopy() as Record<string, unknown>) ?? {}) };
    const display = { ...((this.getDisplayCopy() as Record<string, unknown>) ?? {}) };
    const editedLongHeadlines = this.paidEditForm.controls.longHeadlines.controls.map((row) => String(row.controls['text'].value ?? ''));
    const editedCta = this.paidEditForm.controls.callToAction.value ?? '';

    search['headlines'] = this.editSearchHeadlines();
    search['descriptions'] = this.editSearchDescriptions();
    display['headlines'] = this.editDisplayHeadlines();
    // Only onto a block that had long headlines or now gets some, as the blocks below are written.
    if (display['long_headlines'] !== undefined || editedLongHeadlines.length > 0) {
      display['long_headlines'] = editedLongHeadlines;
    }
    display['descriptions'] = this.editDisplayDescriptions();
    display['business_name'] = this.editDisplayBusinessName();
    display['call_to_action'] = editedCta;

    // Each block is written only when the brief already had it or the editor now gives it content. The
    // editor shows both, so writing both unconditionally added an empty Google Search or Display block to
    // a brief that never had one (#4983: a keyword-only or single-channel stored brief).
    const hasText = (values: string[]): boolean => values.some((value) => value.trim() !== '');
    if (this.getSearchCopy() !== null || hasText(this.editSearchHeadlines()) || hasText(this.editSearchDescriptions())) {
      copy['google_search'] = search;
    }
    const displayKey = copy['demand_gen'] ? 'demand_gen' : 'google_display';
    if (
      this.getDisplayCopy() !== null ||
      hasText(this.editDisplayHeadlines()) ||
      hasText(editedLongHeadlines) ||
      hasText(this.editDisplayDescriptions()) ||
      hasText([this.editDisplayBusinessName(), editedCta])
    ) {
      copy[displayKey] = display;
    }

    this.structuredCopy.set(copy);
    this.keywords.set(this.editKeywords());
    this.isEditing.set(false);
  }

  protected cancelEdit(): void {
    this.paidEditError.set('');
    this.isEditing.set(false);
  }

  protected updateEditItem(arr: string[], index: number, value: string): string[] {
    const updated = [...arr];
    updated[index] = value;
    return updated;
  }

  protected addEditItem(sig: typeof this.editSearchHeadlines): void {
    sig.update((items) => [...items, '']);
  }

  protected removeEditItem(sig: typeof this.editSearchHeadlines, index: number): void {
    sig.update((items) => items.filter((_, i) => i !== index));
  }

  protected updateKeywordField(index: number, field: keyof CampaignKeyword, value: string): void {
    this.editKeywords.update((kws) => {
      const updated = kws.map((kw) => ({ ...kw }));
      (updated[index] as Record<string, string>)[field] = value;
      return updated;
    });
  }

  protected addKeyword(): void {
    this.editKeywords.update((kws) => [...kws, { term: '', matchType: 'Broad', intentLevel: 'Medium', notes: '' }]);
  }

  protected addLongHeadline(): void {
    this.paidEditForm.controls.longHeadlines.push(this.longHeadlineRow(''));
  }

  protected removeLongHeadline(index: number): void {
    this.paidEditForm.controls.longHeadlines.removeAt(index);
  }

  protected removeKeyword(index: number): void {
    this.editKeywords.update((kws) => kws.filter((_, i) => i !== index));
  }

  protected enterRefineMode(): void {
    this.isRefining.set(true);
    this.refineFeedback.set('');
    this.refineStatusMessages.set([]);
  }

  protected cancelRefine(): void {
    this.isRefining.set(false);
    this.refineFeedback.set('');
    this.refineStatusMessages.set([]);
  }

  protected submitRefine(): void {
    const feedback = this.refineFeedback().trim();
    if (!feedback) return;

    // Checked BEFORE the `currentCopy` guard below, which would otherwise swallow this case.
    // An email brief generates no copy, so `structuredCopy` is null and that guard returns
    // silently — leaving a user who reached Refine (via a restored paid brief, or any future
    // caller) pressing Regenerate and watching nothing happen. Says why instead.
    if (this.isEmailLike()) {
      this.errorMessage.set('Refining email copy is not supported yet.');
      return;
    }

    const currentCopy = this.structuredCopy();
    if (!currentCopy) return;

    this.isRefineStreaming.set(true);
    this.refineStatusMessages.set([]);
    this.copyBuffer.set('');

    const capturedFeedback = feedback;

    const request: CampaignBriefRefineRequest = {
      currentCopy,
      currentKeywords: this.keywords(),
      feedback: capturedFeedback,
      eventDetails: this.eventDetails(),
      // Same pair as the generate request: the delivery type is the signal the server acts on,
      // PAID-ONLY by construction: `submitRefine` returns above for email, so this request can
      // never carry `deliveryType: 'email'`. An earlier version branched on `isEmail()` here and
      // documented a server refusal it could not reach — which made the client look as though it
      // exercised that path when nothing did. The server guard stays for direct callers; this
      // sends the paid shape unconditionally.
      deliveryType: this.deliveryType(),
      platforms: [...this.selectedPlatforms()],
      programType: this.programTypeConfig().id,
      campaignGoal: (this.briefForm.controls.campaignGoal.value as CampaignGoal) || undefined,
    };

    this.briefSubscription?.unsubscribe();
    // Retires any in-flight generate this refine is replacing (same reason reset() advances it),
    // and also becomes this refine stream's own id below. Belt-and-suspenders alongside the
    // unsubscribe() above -- see the generateGeneration field comment for why this isn't the
    // primary guard.
    const generation = ++this.generateGeneration;
    this.briefSubscription = this.campaignService
      .refineBrief(this.activeFoundationSlug(), request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event: SSEEvent<CampaignSSEEventType>) => {
          if (!this.generateIsCurrent(generation)) return;
          this.handleRefineSSEEvent(event, capturedFeedback);
        },
        error: () => {
          if (!this.generateIsCurrent(generation)) return;
          this.refineStatusMessages.update((msgs) => [...msgs, 'Connection lost. Please try again.']);
          this.isRefineStreaming.set(false);
        },
        complete: () => {
          if (!this.generateIsCurrent(generation)) return;
          this.isRefineStreaming.set(false);
        },
      });
  }

  /**
   * Pre-fill the pages to check: what this viewer last checked for the brand, else the site the
   * brand's newest issue links to. Never over what the operator has typed.
   */
  private prefillSuggestionSources(emails: AudienceLastSentEmail[]): void {
    const control = this.suggestionsForm.controls.sources;
    this.suggestions.set([]);
    this.suggestionsState.set('idle');
    this.addedSuggestionUrls.set(new Set<string>());
    if (control.dirty) {
      return;
    }
    const brand = (this.newsletterBrandValue() ?? '').trim();
    const remembered = this.readSuggestionSources(brand);
    control.setValue(remembered || (emails[0]?.sourceUrl ?? ''));
  }

  /** Per-viewer convenience only: storage may be blocked, and the panel works without it. */
  private readSuggestionSources(brand: string): string {
    if (!isPlatformBrowser(this.platformId) || brand === '') {
      return '';
    }
    try {
      return window.localStorage.getItem(CAMPAIGN_NEWSLETTER_SOURCE_STORAGE_PREFIX + brand.toLowerCase()) ?? '';
    } catch {
      return '';
    }
  }

  private rememberSuggestionSources(brand: string, value: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    try {
      window.localStorage.setItem(CAMPAIGN_NEWSLETTER_SOURCE_STORAGE_PREFIX + brand.toLowerCase(), value);
    } catch {
      // Storage blocked or full: the pages are simply not remembered.
    }
  }

  private handleRefineSSEEvent(event: SSEEvent<CampaignSSEEventType>, feedback: string): void {
    switch (event.type) {
      case 'status':
        this.refineStatusMessages.update((msgs) => [...msgs, event.data as string]);
        break;
      case 'copy_token':
        this.copyBuffer.update((buf) => buf + (event.data as string));
        break;
      case 'copy_structured': {
        const raw = event.data as Record<string, unknown>;
        const nested = raw['platforms'] as Record<string, unknown> | undefined;
        if (nested) {
          for (const [key, value] of Object.entries(nested)) {
            if (!(key in raw)) raw[key] = value;
          }
          delete raw['platforms'];
        }
        this.structuredCopy.set(raw);
        break;
      }
      case 'copy_done':
        break;
      case 'keywords':
        this.keywords.set(event.data as CampaignKeyword[]);
        break;
      case 'linkedin_strategy':
        break;
      case 'error':
        this.refineStatusMessages.update((msgs) => [...msgs, event.data as string]);
        this.isRefineStreaming.set(false);
        break;
      case 'done':
        this.lastAppliedFeedback.set(feedback);
        this.refineCount.update((n) => n + 1);
        this.isRefineStreaming.set(false);
        this.isRefining.set(false);
        this.refineFeedback.set('');
        break;
    }
  }

  // === Private Methods ===
  private getLinkedInCopy(): LinkedInBriefCopy | undefined {
    if (!this.selectedPlatforms().has('linkedin-ads')) return undefined;
    const liCopy = this.linkedInSponsoredCopy();
    const strategy = this.linkedInStrategy();
    const variants: LinkedInCreativeVariant[] = [];
    if (liCopy) {
      const rawVariants = liCopy['variants'];
      for (const v of (Array.isArray(rawVariants) ? rawVariants : []) as Record<string, unknown>[]) {
        if (!v || typeof v !== 'object') continue;
        const introRaw = v['intro_text'] ?? v['introText'] ?? '';
        const headlineRaw = v['headline'] ?? '';
        const imageRaw = v['image_urn'] ?? v['imageUrn'];
        variants.push({
          introText: typeof introRaw === 'string' ? introRaw : String(introRaw),
          headline: typeof headlineRaw === 'string' ? headlineRaw : String(headlineRaw),
          imageUrn: typeof imageRaw === 'string' ? imageRaw : undefined,
        });
      }
    }
    const recommendedGeos: LinkedInGeoTarget[] = [];
    const rawGeos = liCopy?.['resolved_geo_targets'];
    if (Array.isArray(rawGeos)) {
      for (const g of rawGeos) {
        if (g && typeof g === 'object' && typeof g['label'] === 'string' && typeof g['urn'] === 'string') {
          recommendedGeos.push({ label: g['label'], urn: g['urn'] });
        }
      }
    }
    const profile: LinkedInTargetingProfile =
      (liCopy?.['recommended_targeting_profile'] as LinkedInTargetingProfile) ?? strategy?.targetingProfile ?? 'cloud-native';
    return {
      variants,
      recommendedGeoTargets: recommendedGeos,
      recommendedTargetingProfile: profile,
      strategy: strategy ?? undefined,
    };
  }

  /**
   * The offer the restore and Open to edit actions act on, or null when neither may act.
   */
  private currentOffer(): CampaignSavedBriefOffer | null {
    // Refuse when the field no longer names the event this offer was fetched for. The offer is
    // deliberately KEPT while the url is empty or half-typed — clearing it there strands it, since
    // `onUrlInput` only issues a lookup when the slug CHANGES and retyping the same url is a
    // no-op — but keeping it visible must not mean acting on it. Mid-edit toward event B, the
    // panel still reads "A brief was already saved for <A>", and restoring then hands the
    // Implementation tab a brief for an event the user is in the middle of leaving.
    //
    // Guarding the ACTION rather than the offer keeps both properties: the offer survives an
    // emptied field and comes back when the url is retyped, and it can only ever be applied while
    // the field still names its own event.
    // `slugForLookup`, the lookup's own derivation: a Google Form survey is keyed on its title.
    const url = this.briefForm.controls.url.value;
    if (this.slugForLookup(url) !== this.currentSlug || this.pageOf(url) !== this.currentPage) {
      return null;
    }
    const brief = this.savedBrief();
    // Both, or neither. A restore without its id would reach the parent as an unowned save and
    // be refused — a worse outcome than not offering the button, so the guard covers the pair.
    if (brief === null || this.savedBriefId === null) {
      return null;
    }
    return { brief, briefId: this.savedBriefId, etag: this.savedBriefEtag, approved: this.savedBriefApproved, readAt: this.savedBriefReadAt };
  }

  /**
   * Put an existing brief on the review step, in the editor (#4983).
   *
   * Loads every field Proceed reads back, so proceeding re-emits this brief with only the operator's
   * edits applied. Any generation still streaming is cancelled first, or its late events would land
   * in the fields this just filled.
   */
  private openBriefInEditor(brief: CampaignBriefOutput): void {
    this.briefSubscription?.unsubscribe();
    this.briefSubscription = null;
    this.generateGeneration++;
    // A HubSpot lookup still answering for whatever the URL field named must not land on this brief:
    // its token is the stored brief's (and Proceed takes it from there, see `briefOverEditBase`).
    this.lookupGeneration++;
    this.hsSearching.set(false);
    // Forgotten too, as a foundation switch forgets it: `lookupHubSpot` skips an event it last looked
    // up, so keeping the abandoned one would stop a later lookup for the same URL from ever running.
    this.lastLookedUpEvent = '';
    // Close any edit session first. This planner stays mounted, so a previous brief's editor and its
    // buffers would otherwise survive into a brief the editor does not open for, and Proceed would
    // write the previous brief's copy and keywords into this one.
    this.isEditing.set(false);
    this.statusMessages.set([]);
    this.errorMessage.set(null);
    this.eventDetails.set(brief.eventDetails);
    this.isEditingEmailBrief.set(false);
    this.copyBuffer.set('');
    this.structuredCopy.set(brief.structuredCopy);
    // The Google types the saved copy plans, so a regenerate writes the same blocks (#6828).
    const googleTypes = googleBriefCampaignTypesFromCopy(brief.structuredCopy);
    this.planSearch.set(googleTypes.includes('search'));
    this.planDemandGen.set(googleTypes.includes('demand-gen'));
    this.keywords.set(brief.keywords ?? []);
    this.googleCallouts.set(brief.googleCallouts ?? []);
    this.googleSitelinks.set(brief.googleSitelinks ?? []);
    this.googleStructuredSnippets.set(brief.googleStructuredSnippets ?? []);
    this.negativeKeywords.set(brief.negativeKeywords ?? []);
    this.hsUtm.set(brief.hsUtm);
    this.linkedInStrategy.set(brief.linkedInCopy?.strategy ?? null);
    // Only a stored selection replaces the tiles, the same rule `populateFromBrief` applies: an empty
    // list would otherwise leave the default standing as though the user had chosen it.
    if (brief.selectedPlatforms && brief.selectedPlatforms.length > 0) {
      this.selectedPlatforms.set(new Set(brief.selectedPlatforms));
    }
    this.briefForm.patchValue({
      // '' rather than a default: Proceed sends `|| null`, so a brief stored without a goal stays
      // without one instead of gaining 'conversions' nobody chose.
      campaignGoal: brief.campaignGoal ?? '',
      totalBudget: brief.totalBudget === null ? '' : String(brief.totalBudget),
    });
    this.briefForm.controls.url.disable();
    this.isRefining.set(false);
    this.isRefineStreaming.set(false);
    this.refineFeedback.set('');
    this.refineStatusMessages.set([]);
    this.lastAppliedFeedback.set(null);
    this.refineCount.set(0);
    this.editBase = brief;
    this.editingExistingBrief.set(true);
    this.step.set('review');
    // The editor edits Google copy and keywords only, and Proceed writes its fields back whenever it is
    // open. So it opens by itself only when there is something there for it; a LinkedIn-, Reddit- or
    // Meta-only brief opens read-only rather than gaining empty Google blocks on save.
    if (this.getSearchCopy() !== null || this.getDisplayCopy() !== null || this.keywords().length > 0) {
      this.enterEditMode();
    }
  }

  /** Leave existing-brief mode: the event and its URL become editable again. */
  private leaveExistingBrief(): void {
    this.editBase = null;
    this.editingExistingBrief.set(false);
    // Not on the newsletter surface: it has no link field, and an enabled (required, empty) url
    // control left Generate disabled after a failed generation or New Brief.
    if (!this.isNewsletter()) {
      this.briefForm.controls.url.enable();
    }
  }

  /**
   * The brief Proceed emits while editing an existing one: the stored brief with this planner's
   * fields applied over it.
   *
   * The event comes from the STORED brief, whatever the planner holds, because the row is keyed on its
   * slug (see `editingExistingBrief`); only its Registration URL is taken from the planner (#5490). The extension lists fall back to the stored ones, because
   * Proceed reports an empty list as absent and this planner has no editor that could have emptied
   * them. LinkedIn copy falls back the same way when no variant could be rebuilt from the copy.
   */
  private briefOverEditBase(base: CampaignBriefOutput, built: CampaignBriefOutput): CampaignBriefOutput {
    // The stored LinkedIn block is kept whole unless the LinkedIn copy itself changed here (a refine).
    // The rebuild from `structuredCopy` models only some of its fields — `imageAssetId` on a variant,
    // for one — so rebuilding it after a Google-only edit would drop the rest.
    const linkedInChanged = this.linkedInBlockOf(base.structuredCopy) !== this.linkedInBlockOf(built.structuredCopy);
    return {
      ...base,
      ...built,
      // The stored event, with the one field the editor may change: the Registration URL (#5490). It
      // is not part of the row's key — `deriveEventSlug` reads `eventDetails.slug` — so changing it
      // leaves the brief on its event.
      eventDetails: { ...base.eventDetails, registrationUrl: built.eventDetails.registrationUrl },
      googleCallouts: built.googleCallouts ?? base.googleCallouts,
      googleSitelinks: built.googleSitelinks ?? base.googleSitelinks,
      googleStructuredSnippets: built.googleStructuredSnippets ?? base.googleStructuredSnippets,
      negativeKeywords: built.negativeKeywords ?? base.negativeKeywords,
      linkedInCopy: this.editedLinkedInCopy(base, built, linkedInChanged),
      // The HubSpot token identifies the event's campaign for attribution. The review step offers no
      // way to change it, so the stored one stands, whatever a lookup left in the planner.
      hsUtm: base.hsUtm,
      deliveryType: base.deliveryType ?? built.deliveryType,
      emailStage: base.emailStage,
    };
  }

  /** The LinkedIn block of a structured copy, serialised for comparison (top level or under `platforms`). */
  private linkedInBlockOf(copy: Record<string, unknown> | null): string {
    const nested = copy?.['platforms'] as Record<string, unknown> | undefined;
    return JSON.stringify(copy?.['linkedin_sponsored'] ?? nested?.['linkedin_sponsored'] ?? null);
  }

  /**
   * The LinkedIn copy an edited existing brief carries: the stored block while its LinkedIn copy is
   * unchanged; otherwise the rebuild, falling back to the stored block when no variant could be rebuilt.
   */
  private editedLinkedInCopy(base: CampaignBriefOutput, built: CampaignBriefOutput, linkedInChanged: boolean): LinkedInBriefCopy | undefined {
    if (!linkedInChanged && base.linkedInCopy !== undefined) {
      return base.linkedInCopy;
    }
    return built.linkedInCopy && built.linkedInCopy.variants.length > 0 ? built.linkedInCopy : (base.linkedInCopy ?? built.linkedInCopy);
  }

  /**
   * Record what the brief lookup found.
   *
   * `null` is the transport failure `catchError` mapped — distinct from every `status` the
   * server can report, and the only one that means "we do not know". `matchedSlug` is the slug the
   * answer was looked up under, recorded for a found or unreadable brief (#5492).
   */
  private applySavedBrief(result: CampaignBriefLoadResult | null, readAt: number, matchedSlug: string): void {
    // The offered brief can name the edition (#6970), so the HubSpot match is judged again once it is recorded.
    const yearBefore = this.editionYear();
    this.recordSavedBrief(result, readAt, matchedSlug);
    this.rematchEditionMatch(yearBefore);
  }

  /**
   * A generated brief combined with the event's saved brief (#7313, `briefCombinedWithSaved`): the save merges its
   * platforms into that brief, so Implement opens on every platform the brief holds and splits the event's total across
   * all of them. Only for the brief stored under this brief's own slug, the one the parent's save merges into.
   */
  private briefWithSavedPlatforms(built: CampaignBriefOutput): CampaignBriefOutput {
    const saved = this.savedBrief();
    const slug = built.eventDetails.slug ?? '';
    if (saved === null || slug === '' || this.savedBriefSlug() !== slug) return built;
    return briefCombinedWithSaved(saved, built);
  }

  /** `applySavedBrief` without the edition match. */
  private recordSavedBrief(result: CampaignBriefLoadResult | null, readAt: number, matchedSlug: string): void {
    // Every answer is from the URL lookup unless `lookUpGeneratedSlug` marks it again after this call.
    this.generatedSlugOffer.set(null);
    this.savedBriefMatches.set([]);
    const stored = result !== null && (result.status === 'loaded' || result.status === 'unreadable');
    this.savedBriefSlug.set(stored ? matchedSlug : null);
    this.savedBriefIdSignal.set(stored ? (result?.briefId ?? null) : null);
    if (result === null) {
      this.savedBrief.set(null);
      this.savedBriefId = null;
      this.savedBriefEtag = null;
      this.savedBriefApproved = false;
      this.savedBriefReadAt = readAt;
      this.savedBriefWarning.set('Could not check whether this event already has a saved brief.');
      return;
    }

    // The id travels WITH the brief, because the parent needs it to prove ownership on the next
    // save (LFXV2-3200). Kept in step with `savedBrief` — set together, cleared together — so
    // there is no state where an offer exists without the id that authorises replacing its row.
    this.savedBrief.set(result.status === 'loaded' ? result.brief : null);
    this.savedBriefId = result.status === 'loaded' ? result.briefId : null;
    // `?? null` NORMALISES, it does not merely satisfy the type. `etag` crosses an HTTP
    // boundary, so the declared `string | null` is a claim about the CURRENT server: during a
    // rolling deploy an older pod omits the field entirely and JSON yields `undefined`. That
    // value would then fail the restore path's `etag === null` test, withholding the
    // overwrite licence a validator-less restore is supposed to get and refusing the first
    // save after every restore as `unverified-validator` — the main path, broken for the
    // length of a deploy. Collapse absence to one spelling here, at the boundary.
    this.savedBriefEtag = result.status === 'loaded' ? (result.etag ?? null) : null;
    this.savedBriefApproved = result.status === 'loaded' && result.approved;
    // Stamped for EVERY answer, loaded or not, and kept in step with the three fields above for
    // the reason they are kept in step with each other: an offer must never be emitted with a
    // provenance stamp belonging to a different read than the one that produced it.
    this.savedBriefReadAt = readAt;

    this.savedBriefWarning.set(this.warningFor(result));
    this.prefillFromSavedNewsletter(result.status === 'loaded' ? result.brief : null);
  }

  /**
   * Fill the newsletter planner from the brief already saved for this brand and issue.
   *
   * The notes are the operator's own text for the issue, and coming back to a saved issue showed
   * an empty notes box beside the offer to restore it, which reads as the notes having been lost
   * and left no way to change one line and generate again short of retyping all of them. Only an
   * untouched, empty box is filled: notes someone has started typing are theirs.
   *
   * The issues the saved brief was styled on are ticked as it had them. They are held until the
   * brand's issues are loaded, because that read is the slow one and usually lands second.
   */
  private prefillFromSavedNewsletter(saved: CampaignBriefOutput | null): void {
    this.savedNewsletterReferenceIds = null;
    const wasFromSavedBrief = this.notesFromSavedBrief();
    this.notesFromSavedBrief.set(false);
    if (!this.isNewsletter() || saved === null) {
      return;
    }
    const details = saved.eventDetails;
    const notes = this.briefForm.controls.sourceText;
    const savedNotes = (details?.sourceText ?? '').trim();
    const current = (notes.value ?? '').trim();
    if (savedNotes !== '' && notes.pristine && current === '') {
      notes.setValue(savedNotes);
      this.notesFromSavedBrief.set(true);
    } else if (wasFromSavedBrief && savedNotes !== '' && notes.pristine && current === savedNotes) {
      // The same saved issue read again: the box still holds that fill, untouched, so it is still
      // the saved brief's. Dropping the flag here kept the notes on a later issue change (only a
      // flagged fill is taken back) and hid where they came from.
      this.notesFromSavedBrief.set(true);
    }
    const referenceIds = details?.referenceEmailIds ?? [];
    if (referenceIds.length > 0) {
      this.savedNewsletterReferenceIds = referenceIds;
      this.applySavedNewsletterReferences();
    }
  }

  /**
   * Tick the previous issues the saved brief was styled on, once both are known. When none of them
   * is among the brand's loaded issues (they have all aged out of the list), every loaded issue
   * stays ticked rather than none.
   */
  private applySavedNewsletterReferences(): void {
    const saved = this.savedNewsletterReferenceIds;
    const loaded = this.newsletterReferences();
    if (saved === null || !loaded.some((email) => saved.includes(email.emailId))) {
      return;
    }
    this.excludedReferenceIds.set(new Set(loaded.filter((email) => !saved.includes(email.emailId)).map((email) => email.emailId)));
  }

  /**
   * The banner text for a completed lookup, or `null` when there is nothing to say.
   *
   * Split out of `applySavedBrief` because the two cases do not nest: they are independent
   * properties of the stored row, not a refinement of one another.
   */
  private warningFor(result: CampaignBriefLoadResult): string | null {
    // NOT "will replace it" any more. An unreadable brief cannot be restored, so the page can
    // never hold its id — and without the id the save is refused as unowned (LFXV2-3200). The old
    // wording promised an outcome the guard now prevents, which is worse than saying nothing: a
    // user who wanted to start over would generate, be refused, and have no idea why.
    if (result.status === 'unreadable') {
      return 'This event has a saved brief that could not be opened, so a new one cannot be saved over it. Ask an administrator to remove the stored brief.';
    }

    // A stored brief that never reached `approved` is a save whose approve step failed, or simply
    // a row campaign-service reset to `draft` on its last PUT. It is durable, so restoring it is
    // safe and correct — and restoring it is also the REMEDY: the parent approves the stored row
    // through `POST /api/campaigns/brief/:briefId/approve`, which writes nothing, rather than
    // re-SAVING it with `fromBriefResponse`'s lossy reconstruction, the one outcome the restore
    // path exists to avoid.
    //
    // This sentence used to end "ask an administrator to approve the stored brief" — an action
    // that existed nowhere in the product, so the warning named a dead end. It still warns rather
    // than staying silent, because the approval is a second request that can fail, and a user who
    // sees Create disabled afterwards needs to have been told what was wrong to begin with.
    //
    // Branched on the channel because ONE component serves both: the paid restore is wired to
    // `onRestoreSavedBrief`, which approves; the email restore is wired to
    // `onRestoreSavedEmailBrief`, which does not. Promising the approval on the email tab would be
    // a sentence the code never delivers, so that channel says only what is true of it.
    if (result.status === 'loaded' && !result.approved) {
      return this.isEmailLike()
        ? 'This event has a saved brief that was never approved, so campaigns cannot be created from it yet. Restoring it brings the stored brief back for editing.'
        : 'This event has a saved brief that was never approved, so campaigns cannot be created from it yet. Restoring it approves the stored brief.';
    }

    return null;
  }

  /**
   * Point the saved-brief lookup at the brief this form now names. Split from `onUrlInput` so an
   * edit to a survey's source text -- half of its identity -- re-runs only this, not the
   * HubSpot UTM lookup keyed on the URL.
   */
  private refreshBriefLookup(url: string): void {
    // A survey brief is stored under `deriveSurveySlug` -- its title when the link ends in a
    // generic page such as `viewform` -- so it is looked up under the same, or it is never found.
    const slug = this.slugForLookup(url);
    const page = this.pageOf(url);
    // An event whose page is a site's home page has no slug in its address, and is looked up by the page alone.
    if (slug.length > 0 || page.length > 0) {
      if (slug !== this.currentSlug || page !== this.currentPage) {
        this.cancelSavedBriefWork();
        this.currentSlug = slug;
        this.currentPage = page;
        this.savedBrief.set(null);
        this.savedBriefMatches.set([]);
        this.generatedSlugOffer.set(null);
        this.savedBriefSlug.set(null);
        this.savedBriefIdSignal.set(null);
        this.savedBriefId = null;
        this.savedBriefEtag = null;
        this.savedBriefApproved = false;
        this.savedBriefReadAt = 0;
        this.savedBriefWarning.set(null);
        this.clearSavedNewsletterPrefill();
      }
      this.slugInput$.next({ slug, page, url: url.trim() });
    }
  }

  /**
   * Take back what was filled from a saved newsletter brief once the planner is about another
   * issue. Notes that are still exactly the prefill would otherwise ride along to an issue they
   * were never written for; notes the operator has edited are theirs and stay.
   */
  private clearSavedNewsletterPrefill(): void {
    if (this.savedNewsletterReferenceIds !== null) {
      this.excludedReferenceIds.set(new Set<string>());
    }
    this.savedNewsletterReferenceIds = null;
    const notes = this.briefForm.controls.sourceText;
    if (this.notesFromSavedBrief() && notes.pristine) {
      notes.setValue('');
    }
    this.notesFromSavedBrief.set(false);
  }

  /**
   * The stored brief for `slug`, or for the first year-suffixed variant of it that has one (#5492).
   *
   * A brief is saved under the generator's `eventDetails.slug`, which often adds the event's year
   * to the URL's last segment, while this lookup runs before generation and knows only the URL. So
   * a miss on the bare segment tries `briefSlugYearCandidates` in order. Only a `none` moves on: a
   * found, unreadable or failed answer is the answer, except that a brief for another edition
   * counts as a miss (`skipOtherEdition`, #6654, #6666), and a brief that names no edition at all is
   * offered only when no year-suffixed key holds one (#6803). An event is looked up by its page address first, which
   * finds a brief under any slug (#7859); these keys answer for a brief saved before the address was, or when that read
   * fails. A survey is skipped, since its slug is not a URL segment and the generator does not write it.
   *
   * `null` is a transport failure, as the subscription that applies this expects.
   */
  private findSavedBrief(
    slug: string,
    url: string,
    project: string,
    delivery: CampaignDeliveryType,
    stage: CampaignSendStage | ''
  ): Observable<CampaignBriefLookupHit> {
    const now = new Date();
    // A page under another event's was filed under its last segment alone before #7859.
    const lastSegment = this.offersEventPicker() ? this.extractSlug(url) : slug;
    const lastSegmentKeys =
      lastSegment === '' || lastSegment === slug ? [] : [lastSegment, ...briefSlugYearCandidates(lastSegment, now.getFullYear(), stage === 'Post-Event')];
    // Any key can hold another event's brief: the same day at another event, the same path on another site, or a path that
    // does not name the event (`/event?id=5`). So a brief that names another page is a miss (`skipOtherEventPage`).
    const lookup = (candidate: string): Observable<CampaignBriefLookupHit> =>
      this.campaignService.loadBrief(candidate, project, delivery, stage).pipe(
        map(
          (result): CampaignBriefLookupHit => ({
            result: this.skipOtherEditionUnder(candidate, this.skipOtherEventPage(result, url), now),
            matchedSlug: candidate,
          })
        ),
        catchError(() => of({ result: null, matchedSlug: candidate }))
      );
    // Nor a newsletter: its slug already names the issue.
    const candidates = this.isSurvey() || this.isNewsletter() ? [] : briefSlugYearCandidates(slug, now.getFullYear(), stage === 'Post-Event');
    // A brief that names no edition is held while the edition keys are asked, and yields to one found there (#6803); so is
    // a this-year answer the started-edition skip cannot judge, since the keys run nearest first (#6885). Not for a
    // Post-Event send, which looks back for the edition that just ran.
    const currentYear = stage === 'Post-Event' ? undefined : now.getFullYear();
    const none: CampaignBriefLoadResult = { status: 'none', briefId: null, brief: null, etag: null, approved: false };
    const byKey$ = [...candidates, ...lastSegmentKeys].reduce<Observable<CampaignBriefLookupHit>>(
      (found$, candidate) =>
        found$.pipe(
          switchMap((found) =>
            campaignBriefLookupKeepsLooking(found, currentYear)
              ? lookup(candidate).pipe(map((next) => campaignBriefLookupPick(this.judgedAgain(found, now), next, currentYear)))
              : of(found)
          )
        ),
      slug === '' ? of({ result: none, matchedSlug: '' }) : lookup(slug)
    );
    return this.findByEventPage(url, project, delivery, stage, now).pipe(
      switchMap(({ hit, failed }) => {
        if (hit !== null) return of(hit);
        // The page could not be asked, so a miss on every key is not a "no": reported as the failed lookup it is.
        return byKey$.pipe(map((byKey) => (failed && byKey.result?.status === 'none' ? { ...byKey, result: null } : byKey)));
      })
    );
  }

  /**
   * The saved brief planned from the event page at `url`, whatever slug it was filed under (#7859); several come back as
   * `matches` with nothing on offer. No `hit` when none matches this edition, or for anything but an event; `failed` says
   * the page could not be asked, which is not the same answer. The rules are in `campaign-event-brief.utils`.
   */
  private findByEventPage(
    url: string,
    project: string,
    delivery: CampaignDeliveryType,
    stage: CampaignSendStage | '',
    now: Date
  ): Observable<{ hit: CampaignBriefLookupHit | null; failed: boolean }> {
    if (!this.offersEventPicker() || !isHttpUrl(url)) return of({ hit: null, failed: false });
    const unread = (error: unknown): Observable<{ hit: null; failed: boolean }> => {
      // 404 is the route while campaign-service briefs are off: there is nothing to find, not a failed read.
      if (error instanceof HttpErrorResponse && error.status === 404) return of({ hit: null, failed: false });
      console.error('Failed to look up the saved briefs of the event page:', error);
      return of({ hit: null, failed: true });
    };
    return this.campaignService.listEventBriefs(project, url, delivery, stage).pipe(
      switchMap(({ briefs }): Observable<{ hit: CampaignBriefLookupHit | null; failed: boolean }> => {
        const generated = this.draftEdition() ?? this.pickedEditionOnForm();
        const matches = campaignEventBriefsForEdition(briefs, now, { postEvent: stage === 'Post-Event', generated });
        const slug = campaignEventBriefPick(matches, this.savedBriefSlug());
        if (slug === null) {
          const none: CampaignBriefLoadResult = { status: 'none', briefId: null, brief: null, etag: null, approved: false };
          return of({ hit: matches.length === 0 ? null : { result: none, matchedSlug: '', matches }, failed: false });
        }
        return this.campaignService.loadBrief(slug, project, delivery, stage).pipe(
          map((result) => {
            const judged = this.skipOtherEditionUnder(slug, this.skipOtherEventPage(result, url), now);
            return { hit: judged.status === 'none' ? null : { result: judged, matchedSlug: slug }, failed: false };
          })
        );
      }),
      catchError(unread)
    );
  }

  /** Open one brief of the list and offer it. When it does not open, the list stays and a check it stopped is run again. */
  private openListedBrief(slug: string): void {
    const project = this.activeFoundationSlug();
    const delivery = this.deliveryType();
    const stage = this.emailStage();
    const token = this.savedBriefRefreshToken();
    const url = this.briefForm.controls.url.value.trim();
    this.savedBriefOpen?.unsubscribe();
    this.savedBriefOpening.set(true);
    this.savedBriefOpen = this.campaignService
      .loadBrief(slug, project, delivery, stage)
      .pipe(
        timeout({ first: CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS }),
        // The list comes from the index, which trails a save: the brief itself says whether it is still this event's.
        map((result) => this.skipOtherEditionUnder(slug, this.skipOtherEventPage(result, url), new Date())),
        catchError(() => of(null)),
        finalize(() => this.savedBriefOpening.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        const owed = this.savedBriefCheckOwed;
        this.savedBriefCheckOwed = false;
        const listed = this.savedBriefMatches().some((match) => match.eventSlug === slug);
        const moved = project !== this.activeFoundationSlug() || delivery !== this.deliveryType() || stage !== this.emailStage();
        if (!listed || moved) return;
        // The list stays, and Proceed keeps waiting: this choice gives the save no brief to meet.
        if (result === null || result.status !== 'loaded') {
          this.savedBriefWarning.set('That saved brief could not be opened. Try again, or choose another.');
          if (owed) {
            this.savedBriefOpening.set(false);
            this.lookUpGeneratedSlug();
          }
          return;
        }
        this.savedBriefsChosen++;
        this.applySavedBrief(result, token, slug);
        this.rekeyGeneratedBrief();
      });
  }

  /** End the saved-brief check and a listed brief being opened: both are about a page, or a brief, that is no longer current. */
  private cancelSavedBriefWork(): void {
    this.savedBriefCheckOwed = false;
    this.savedBriefCheck?.unsubscribe();
    this.savedBriefOpen?.unsubscribe();
  }

  /**
   * After a generation finishes, look for the brief its save should meet (#5492): first any saved from
   * the same event page (`findByEventPage`, #7859), then one stored under the save key (see
   * `withEditionSlug`) when that differs from the slug the URL lookup used, then one under the
   * generator's own wording, where a brief saved before #7859 may be.
   *
   * The save is keyed on the generated slug, so a brief the URL lookup could not find is still
   * found here, and offered on the review step before the user proceeds rather than only surfacing
   * as the save's refusal. It runs even when the URL lookup already offered a brief under a
   * DIFFERENT slug, since that one is not the brief the save collides with; a brief found here
   * takes its place, being the one Proceed would be refused over. Skipped when the offer is
   * already for the generated slug, in existing-brief mode, and for a survey (see `findSavedBrief`).
   *
   * When the key carries an edition year and nothing is stored under it, the year-less slug the page
   * gave is asked next (#6654): a brief saved there before edition years, for this same edition,
   * takes the key back so the save meets it. That covers a page slug that differs from the URL's,
   * and a URL lookup that failed or had not answered when generation finished.
   *
   * Only a found or unreadable brief is applied. A miss or a failed request on a key says nothing: the
   * save runs its own lookup on this slug and refuses an unowned brief either way. A failed read of
   * the event page is said (`eventPageUnchecked`), since the save would not meet a brief under another slug.
   */
  private lookUpGeneratedSlug(): void {
    this.savedBriefCheck?.unsubscribe();
    if (this.savedBriefOpening()) {
      this.savedBriefCheckOwed = true;
      return;
    }
    const generatedSlug = this.eventDetails()?.slug ?? '';
    const urlSlug = this.currentSlug;
    if (this.isSurvey() || this.isNewsletter() || generatedSlug.trim() === '' || this.editingExistingBrief()) {
      return;
    }
    // The year-less slug the page gave, when the key is its edition slug (#6654). A brief saved under
    // it before edition years is this edition's when its dates say so, and the save must meet it
    // rather than file a second one. The URL lookup may not have asked for it (the page's slug can
    // differ from the URL's), or may have failed or not answered yet, so it is asked here too.
    const edition = this.generatedEdition;
    const baseSlug = edition !== null && edition.slug === generatedSlug ? edition.details.slug : generatedSlug;
    const lookUpKey = generatedSlug !== urlSlug && !this.offerIsFor(generatedSlug);
    // The generator's own wording is asked too, with and without the year: a brief saved before #7859 may be filed under it.
    const written = edition !== null && edition.slug === generatedSlug ? edition.writtenSlug : '';
    const writtenSlugs = [campaignEditionBriefSlug(written, edition === null ? null : campaignEventEditionYear(edition.details)), written];
    // Not when the offer is already the brief under the generated key: the save meets that one, and a brief under the
    // year-less slug that names no edition would otherwise take its place and the key back (#6803).
    const fallbacks = this.offerIsFor(generatedSlug)
      ? []
      : [...new Set([baseSlug, ...writtenSlugs])].filter((slug) => slug !== '' && slug !== generatedSlug && !this.offerIsFor(slug));
    this.eventPageUnchecked.set(false);
    const url = this.briefForm.controls.url.value.trim();
    const lookUpPage = this.offersEventPicker() && !this.offerIsFor(generatedSlug);
    if (!lookUpKey && !lookUpPage && fallbacks.length === 0) {
      return;
    }
    const project = this.activeFoundationSlug();
    const delivery = this.deliveryType();
    const stage = this.emailStage();
    const token = this.savedBriefRefreshToken();
    const generation = this.generateGeneration;
    const now = new Date();
    const load = (slug: string): Observable<CampaignBriefLoadResult | null> =>
      this.campaignService.loadBrief(slug, project, delivery, stage).pipe(catchError(() => of(null)));
    const found = (hit: CampaignBriefLookupHit): boolean => hit.result !== null && hit.result.status !== 'none';
    const byKey$ = fallbacks.reduce<Observable<CampaignBriefLookupHit>>(
      (hit$, slug) =>
        hit$.pipe(
          switchMap((hit) =>
            found(hit)
              ? of(hit)
              : load(slug).pipe(
                  map((result) => ({ result: result === null ? null : this.skipOtherEdition(this.skipOtherEventPage(result, url), now), matchedSlug: slug }))
                )
          )
        ),
      (lookUpKey ? load(generatedSlug) : of(null)).pipe(
        map((result) => ({ result: result === null ? null : this.skipOtherEventPage(result, url), matchedSlug: generatedSlug }))
      )
    );
    const page = this.currentPage;
    this.savedBriefCheckPending.set(true);
    this.savedBriefCheck = (lookUpPage ? this.findByEventPage(url, project, delivery, stage, now) : of({ hit: null, failed: false }))
      .pipe(
        switchMap(({ hit, failed }) =>
          (hit !== null ? of(hit) : byKey$).pipe(map((answer): CampaignBriefLookupHit & { failed: boolean } => ({ ...answer, failed })))
        ),
        // Proceed waits for this, so a check that hangs on any of its requests counts as a failed one.
        timeout({ first: CAMPAIGN_SAVED_BRIEF_TIMEOUT_MS }),
        catchError(() => of<CampaignBriefLookupHit & { failed: boolean }>({ result: null, matchedSlug: generatedSlug, failed: true })),
        finalize(() => this.savedBriefCheckPending.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ result, matchedSlug: slug, matches, failed }) => {
        // Dropped once the page has moved on (a new generation, another event, foundation or send),
        // once the key has changed since the request went out (a late URL lookup re-keyed it, or an
        // edit did), or once an offer for this same slug has gone up in the meantime. A choice made since ends this check.
        const moved =
          this.offerIsFor(slug) ||
          generation !== this.generateGeneration ||
          this.eventDetails()?.slug !== generatedSlug ||
          urlSlug !== this.currentSlug ||
          page !== this.currentPage ||
          project !== this.activeFoundationSlug() ||
          delivery !== this.deliveryType() ||
          stage !== this.emailStage();
        if (!moved && matches !== undefined) {
          // Several saved briefs share this page: listed for the operator, and Proceed waits for the choice (#7859).
          this.applySavedBrief(result, token, slug);
          this.savedBriefMatches.set(matches);
          this.generatedSlugOffer.set({ readAt: token });
          return;
        }
        if (moved) {
          return;
        }
        if (result === null || result.status === 'none') {
          // Nothing for this edition. A list from before it was known goes, or it would hold Proceed for another edition's
          // briefs; when the page could not be asked, this edition's part of the list stays: a single brief is offered, and
          // with none the operator is told.
          const options = { postEvent: stage === 'Post-Event', generated: this.draftEdition() };
          const listed = failed ? campaignEventBriefsForEdition(this.savedBriefMatches(), now, options) : [];
          this.savedBriefMatches.set(listed);
          this.eventPageUnchecked.set(failed);
          if (listed.length === 1) this.openListedBrief(listed[0].eventSlug);
          return;
        }
        if (slug !== generatedSlug) {
          // Only a readable brief for this same edition takes the key back; any other stays where
          // it is, and the edition key collides with nothing.
          if (edition === null || result.status !== 'loaded' || result.brief === null) {
            return;
          }
          if (campaignGeneratedBriefSlug(edition.details, result.brief.eventDetails, edition.writtenSlug) !== slug) {
            return;
          }
          this.generatedEdition = { ...edition, slug };
          this.eventDetails.update((current) => (current === null ? current : { ...current, slug }));
        }
        this.applySavedBrief(result, token, slug);
        this.generatedSlugOffer.set({ readAt: token });
      });
  }

  /**
   * The year of the edition in the draft, else of the event picked for the URL on the form (#6935), else of the saved
   * brief offered for that URL (#6970), or `null`. A source that gives no year does not hide the next one's. The offer
   * is what a page opened from a link or a reload knows: the saved-brief lookup keeps only this edition's brief (#6888).
   * Surveys and newsletters have no editions, as in the other edition rules here, so their offer names no year.
   */
  private editionYear(): number | null {
    const offered = this.isSurvey() || this.isNewsletter() ? null : (this.savedBrief()?.eventDetails ?? null);
    for (const facts of [this.draftEdition(), this.pickedEditionOnForm(), offered]) {
      const year = facts === null ? null : campaignEventEditionYear(facts);
      if (year !== null) return year;
    }
    return null;
  }

  /**
   * Match the edition again once its year may have changed (#6935): a corrected date, another edition picked, or a saved
   * brief that names the edition offered (#6970).
   * A campaign matched for `yearBefore` is another edition's now, so it is cleared; then the year now known is matched,
   * whether or not the old one had a match. `preselectEditionMatch`'s guards keep the operator's own choice.
   */
  private rematchEditionMatch(yearBefore: number | null): void {
    if (this.hsUtmAutoMatched && this.editionYear() !== yearBefore) {
      this.hsUtm.set(null);
      this.hsUtmAutoMatched = false;
      // The earlier-create warning stays: it is the operator's to read (see `preselectEditionMatch`).
      if (!this.hsUnconfirmed()) this.hsStatus.set('The edition changed. Pick its HubSpot campaign below.');
    }
    this.preselectEditionMatch();
  }

  /**
   * Pick the offered HubSpot campaign named for this edition's year (#6935). The lookup searches the event
   * name without a year, so every edition's campaign comes back and none is chosen. When exactly one names
   * the year of the edition in the draft, on the form, or of the saved brief offered (`editionYear`, `hubspotEditionMatch`),
   * it is selected, and the others stay offered to change it. Never over a token the operator chose, or one already in place, and
   * never while the panel warns that a create for this event was made or attempted earlier (`hsUnconfirmed`):
   * that warning is the operator's to read.
   */
  private preselectEditionMatch(): void {
    if (this.hsUtmChosenByOperator || this.hsUtm() !== null || !this.hsNotFound() || this.hsUnconfirmed()) return;
    const match = hubspotEditionMatch(this.hsMatches(), this.editionYear());
    if (match === null) return;
    this.hsUtm.set(match.hs_utm);
    this.hsUtmAutoMatched = true;
    this.hsStatus.set(`Matched this edition: ${match.name}`);
  }

  /**
   * The generated event details with the slug the brief will be saved under: the edition slug, or
   * the key of the offered brief when that is this same edition's under another slug: one saved before
   * edition years (#6654), or under other wording (#7859); see `campaignGeneratedBriefSlug`. A survey and a newsletter keep their own slug, which already
   * names the issue.
   */
  private withEditionSlug(details: CampaignEventDetails): CampaignEventDetails {
    if (this.isSurvey() || this.isNewsletter()) {
      this.generatedEdition = null;
      return details;
    }
    const yearBefore = this.editionYear();
    // An event is keyed on its page, not the generator's wording, which can change between two generations (#7859).
    const url = this.briefForm.controls.url.value.trim();
    const keyed = this.offersEventPicker() && isHttpUrl(url) ? campaignEventKeyedDetails(details, url) : details;
    const slug = campaignGeneratedBriefSlug(keyed, this.savedBrief()?.eventDetails ?? null, details.slug);
    this.generatedEdition = { details: keyed, slug, urlSlug: this.currentSlug, page: this.currentPage, writtenSlug: details.slug };
    // The generated event may name another year than the event picked from the list: match that year (#6935).
    this.rematchEditionMatch(yearBefore);
    return { ...details, slug };
  }

  /**
   * Decide the generated brief's key again once the URL lookup has answered (#6654). The lookup is
   * debounced and can take several requests, so Generate can finish first: the key was then chosen
   * with no offer in hand, and a brief saved before edition years for this same edition would be
   * filed again under the year key, campaigns and all. Only a key `withEditionSlug` set and nobody has
   * changed since, and never in existing-brief mode, where the stored brief's key is fixed.
   */
  private rekeyGeneratedBrief(): void {
    const generated = this.generatedEdition;
    const current = this.eventDetails();
    if (generated === null || current === null || current.slug !== generated.slug || this.editingExistingBrief()) {
      return;
    }
    const slug = campaignGeneratedBriefSlug(generated.details, this.savedBrief()?.eventDetails ?? null, generated.writtenSlug);
    if (slug !== generated.slug) {
      this.generatedEdition = { ...generated, slug };
      this.eventDetails.set({ ...current, slug });
    }
  }

  /**
   * Re-derive a generated brief's edition key after its dates or name were corrected on the review
   * step (#6654): a 2026 date corrected to 2027 would otherwise keep the `-2026` key and meet the
   * wrong edition's brief. Only a key `withEditionSlug` set and nobody has changed since, never in
   * existing-brief mode, and then the save key is looked up again.
   */
  private rekeyEditedEdition(previousSlug: string): void {
    const edition = this.generatedEdition;
    const current = this.eventDetails();
    if (edition === null || current === null || previousSlug !== edition.slug || this.editingExistingBrief()) {
      return;
    }
    const edited = { ...edition.details, dates: current.dates, name: current.name };
    // A page slug that names the old year moves with the correction (see `campaignEditedEditionSlug`).
    const moved = (slug: string): string => campaignEditedEditionSlug(slug, campaignEventEditionYear(edition.details), campaignEventEditionYear(edited));
    const details = { ...edited, slug: moved(edition.details.slug) };
    const writtenSlug = moved(edition.writtenSlug);
    const slug = campaignGeneratedBriefSlug(details, this.savedBrief()?.eventDetails ?? null, writtenSlug);
    this.generatedEdition = { ...edition, details, slug, writtenSlug };
    if (slug !== current.slug) {
      // The brief offered under the old key is another edition's now: a miss on the new key must
      // not leave it on screen for Restore to pin the save back onto.
      if (this.offerIsFor(previousSlug)) {
        this.applySavedBrief({ status: 'none', briefId: null, brief: null, etag: null, approved: false }, this.savedBriefRefreshToken(), slug);
      }
      this.eventDetails.set({ ...current, slug });
      this.savedBriefMatches.set([]);
      this.cancelSavedBriefWork();
      this.lookUpGeneratedSlug();
    }
    this.rematchEditionMatch(campaignEventEditionYear(edition.details));
  }

  /**
   * A loaded brief for another edition, reported as a miss (#6654, #6666). The URL lookup runs before
   * generation and cannot always know the edition being planned, but one that has already started cannot be
   * it, nor, once a brief has been generated or the event picked from the list (#6851), one naming another
   * year; offering either to edit filed this edition's campaigns on it. The answer is judged when it
   * arrives, so a late answer for another edition is a miss too and cannot bring back an offer a date
   * correction has dropped. Event briefs only; the rule is `campaignBriefIsOtherEdition`.
   */
  private skipOtherEdition(result: CampaignBriefLoadResult, now: Date): CampaignBriefLoadResult {
    if (this.isSurvey() || this.isNewsletter() || result.status !== 'loaded' || result.brief === null) {
      return result;
    }
    const generated = this.draftEdition() ?? this.pickedEditionOnForm();
    if (!campaignBriefIsOtherEdition(result.brief.eventDetails, now, { postEvent: this.emailStage() === 'Post-Event', generated })) {
      return result;
    }
    return { status: 'none', briefId: null, brief: null, etag: null, approved: false };
  }

  /** A brief whose stored page is another event's, reported as a miss (#7859). Event briefs only. */
  private skipOtherEventPage(result: CampaignBriefLoadResult, url: string): CampaignBriefLoadResult {
    return this.offersEventPicker() && campaignEventAddressesDiffer(result.brief?.eventDetails.eventPageUrl, url)
      ? { status: 'none', briefId: null, brief: null, etag: null, approved: false }
      : result;
  }

  /**
   * `skipOtherEdition`, plus an unreadable row under another edition's year key counted as a miss once the edition is
   * known (`campaignBriefUnreadableRowIsOtherEdition`, #6885), so the nearest-first keys reach the picked edition's.
   */
  private skipOtherEditionUnder(candidate: string, result: CampaignBriefLoadResult, now: Date): CampaignBriefLoadResult {
    if (result.status === 'unreadable' && !this.isSurvey() && !this.isNewsletter() && this.emailStage() !== 'Post-Event') {
      const known = this.draftEdition() ?? this.pickedEditionOnForm();
      if (campaignBriefUnreadableRowIsOtherEdition(candidate, known)) {
        return { status: 'none', briefId: null, brief: null, etag: null, approved: false };
      }
    }
    return this.skipOtherEdition(result, now);
  }

  /**
   * A held answer judged again when the next key answers (#6885): an event picked while the later keys were asked
   * names the edition now, so a held answer for another edition is a miss rather than an offer the pick has cleared.
   */
  private judgedAgain(found: CampaignBriefLookupHit, now: Date): CampaignBriefLookupHit {
    return found.result === null ? found : { ...found, result: this.skipOtherEditionUnder(found.matchedSlug, found.result, now) };
  }

  /** The picked event's edition while its page is still the URL on the form, or `null` (#6851). */
  private pickedEditionOnForm(): CampaignBriefEditionFacts | null {
    const picked = this.pickedEdition;
    return picked !== null && picked.url === this.briefForm.controls.url.value.trim() ? picked.facts : null;
  }

  /**
   * The edition of the brief generated for the URL on screen, or `null` when there is none. A URL typed
   * since then is another event and a discarded draft decides nothing. A regenerate clears
   * `eventDetails` but keeps `generatedEdition` until its `event` message arrives (#6666), so the draft
   * edition still applies in that gap; a brief opened in its place (another key on the page) does not.
   */
  private draftEdition(): CampaignBriefEditionFacts | null {
    const edition = this.generatedEdition;
    if (edition === null || edition.urlSlug !== this.currentSlug || edition.page !== this.currentPage) {
      return null;
    }
    const current = this.eventDetails();
    return current === null || current.slug === edition.slug ? edition.details : null;
  }

  /** The address that names this URL's event (`campaignEventAddress`, #7859); `''` off the event surface. */
  private pageOf(url: string): string {
    return this.offersEventPicker() ? (campaignEventAddress(url) ?? '') : '';
  }

  /** Whether the brief on offer is the one stored under `slug` (the stored slug is the row's key). */
  private offerIsFor(slug: string): boolean {
    return this.savedBrief()?.eventDetails.slug === slug;
  }

  private extractEventName(url: string): string {
    try {
      const pathname = new URL(url).pathname.replace(/\/+$/, '');
      const slug = pathname.split('/').pop() ?? '';
      return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    } catch {
      return '';
    }
  }

  /**
   * The slug the saved-brief lookup and the restore guard both key on: the survey derivation (a
   * Google Form by its title) on the survey surface, `slugFromUrl` elsewhere. ONE
   * function, so the guard cannot compare a different derivation than the lookup made.
   */
  private slugForLookup(url: string): string {
    // A newsletter issue is keyed on brand and issue, the derivation the BFF writes it under.
    if (this.isNewsletter()) {
      return this.newsletterSlug();
    }
    if (!this.isSurvey()) {
      return this.slugFromUrl(url);
    }
    // '' for an empty or half-typed link, as `extractSlug` gives: the survey derivation falls
    // back to the title, which would otherwise let the restore guard pass with no link at all.
    try {
      new URL(url.trim());
    } catch {
      return '';
    }
    return deriveSurveySlug(url, this.briefForm.controls.sourceText.value);
  }

  /**
   * Whether this planner owns the page's `?event=` parameter (#4756): the PAID planner only.
   *
   * Both planners stay mounted, so both reading and writing one shared parameter would have the
   * email planner prefill a paid event and each overwrite the other's URL on every keystroke. The
   * email surface also resets its stage selector on a reload, so a prefilled URL would look up the
   * wrong send there anyway.
   */
  private ownsEventParam(): boolean {
    return this.deliveryType() === 'paid-marketing';
  }

  /**
   * The event URL the page address carries, or null when there is none this planner should use.
   *
   * The parameter is caller-supplied, so it is bounded and must parse as an http(s) URL before it
   * reaches the form; anything else is ignored rather than prefilled. Read from `location.path(true)`,
   * not `router.url`, because every writer of this page's query string uses `replaceState`, which
   * the router never sees.
   */
  private eventUrlFromAddress(): string | null {
    if (!this.ownsEventParam() || !isPlatformBrowser(this.platformId)) return null;
    const raw: unknown = this.router.parseUrl(this.location.path(true)).queryParams[CAMPAIGN_EVENT_URL_QUERY_PARAM];
    if (typeof raw !== 'string' || raw === '' || raw.length > CAMPAIGN_EVENT_URL_MAX_LENGTH) return null;
    return this.isEventUrl(raw) ? raw : null;
  }

  /**
   * Mirror the url field into `?event=` with `Location.replaceState` (#4756): no navigation, no
   * history entry, guards and resolvers untouched. This is the same mechanism
   * `ProjectContextService.syncProjectQueryParam` uses for `?project=`, and it likewise skips while a
   * navigation is in flight.
   *
   * Only a URL the lookup can use is written; an empty or unusable field removes the parameter, so
   * a reload never prefills something the operator already cleared.
   */
  private syncEventParam(url: string): void {
    if (!this.ownsEventParam() || !isPlatformBrowser(this.platformId) || this.router.getCurrentNavigation()) return;
    const next = url.length <= CAMPAIGN_EVENT_URL_MAX_LENGTH && this.isEventUrl(url) && this.extractSlug(url) !== '' ? url : null;
    const tree = this.router.parseUrl(this.location.path(true));
    if ((tree.queryParams[CAMPAIGN_EVENT_URL_QUERY_PARAM] ?? null) === next) return;
    if (next === null) {
      delete tree.queryParams[CAMPAIGN_EVENT_URL_QUERY_PARAM];
    } else {
      tree.queryParams[CAMPAIGN_EVENT_URL_QUERY_PARAM] = next;
    }
    this.location.replaceState(this.router.serializeUrl(tree));
  }

  /** An absolute http(s) URL — the only kind the event scrape and the slug lookup can use. */
  private isEventUrl(url: string): boolean {
    try {
      const { protocol } = new URL(url);
      return protocol === 'https:' || protocol === 'http:';
    } catch {
      return false;
    }
  }

  /** The slug this URL's brief is keyed on: an event's page address (`campaignEventUrlSlug`, #7859), else the last segment. */
  private slugFromUrl(url: string): string {
    return (this.offersEventPicker() ? campaignEventUrlSlug(url) : '') || this.extractSlug(url);
  }

  private extractSlug(url: string): string {
    try {
      const pathname = new URL(url).pathname.replace(/\/+$/, '');
      return pathname.split('/').pop() ?? '';
    } catch {
      return '';
    }
  }

  /**
   * The status line for a lookup that found nothing, which is three different statements.
   *
   * The first arm must NOT claim truncation. `capped` means only that completeness could not be
   * SHOWN — it is equally true when HubSpot's `total` is absent or contradicts the rows — so
   * "there are more it did not return" stated a fact the response never established. The wording
   * now reports the uncertainty itself, which is what the operator can actually act on.
   *
   * Still distinct from the third arm: a search HubSpot answered in full, whose rows the local
   * scorer rejected, is equally inconclusive but has a different remedy — check the name, rather
   * than narrow the term — and a message that conflates them sends the operator the wrong way.
   */
  private noMatchStatus(completenessUnproven: boolean, inconclusive: boolean): string {
    if (completenessUnproven) {
      return 'No match among the campaigns HubSpot returned, and the search could not be shown to be complete — narrow the search term';
    }
    if (inconclusive) {
      return 'No close match among the campaigns HubSpot returned';
    }
    return 'No matching campaign in HubSpot';
  }

  /**
   * Whether this lookup is still the LATEST one, which is the only question the shared
   * `hsSearching` flag should be gated on.
   *
   * Distinct from `panelStillShows`, deliberately. That helper also asks whether the live url
   * still names the captured event — right for deciding whose ANSWER may be rendered, but wrong
   * for releasing an in-flight flag: the moment the user retypes, it goes false while the only
   * request in flight is still this one, so nothing would ever clear the spinner. Here the
   * question is narrower and is about ownership of the flag, not about what may be displayed.
   *
   * Keyed on a GENERATION rather than on the event and foundation, for the same reason
   * createIsCurrent is: both of those can come BACK. An A -> B -> A round trip while an A
   * lookup is in flight leaves the old response matching on both, so an equality check would
   * let it clear or overwrite the newer one. A counter only advances.
   */
  private lookupIsCurrent(generation: number): boolean {
    return this.lookupGeneration === generation;
  }

  /**
   * Retire the possibly-created record for an event a lookup has POSITIVELY found.
   *
   * This is the record's only exit, and the design depends on it: Create stays suppressed for the
   * session precisely because an empty search proves nothing under an eventually-consistent
   * index. Finding the campaign is the one thing that DOES settle it -- so without this, the
   * suppression is permanent for the component's lifetime and the "cleared only by a positive
   * find" contract is a claim with no implementation behind it (dealako, #2079).
   *
   * Clears every set keyed on this event so the confirmed-marker and the cross-foundation
   * name fence cannot outlive the record they annotate.
   */
  private retireCreatedRecord(foundation: string, eventName: string): void {
    const normalizedEventName = normaliseForMatch(eventName);
    const key = `${foundation}|${normalizedEventName}`;
    this.hsCreatedEvents.update((seen) => {
      const next = new Set(seen);
      next.delete(key);
      return next;
    });
    this.hsCreatedConfirmed.update((seen) => {
      const next = new Set(seen);
      next.delete(key);
      return next;
    });
    // The NAME fences are global -- they answer "was a campaign with this name created under ANY
    // foundation this session?" -- so they may only be dropped once no foundation-keyed record
    // for this event survives. Deleting them alongside a single `foundation|event` record removed
    // foundation B's shared-portal warning because A resolved, and a third foundation on B's
    // portal could then see a confident not-found during indexing lag (Copilot, raised twice).
    //
    // Computed from the keyed set AFTER its own delete above, so this reads the post-retirement
    // state rather than assuming it.
    const stillHeldElsewhere = [...this.hsCreatedEvents()].some((k) => k.slice(k.indexOf('|') + 1) === normalizedEventName);
    if (stillHeldElsewhere) {
      return;
    }
    this.hsCreatedEventNames.update((seen) => {
      const next = new Set(seen);
      next.delete(normalizedEventName);
      return next;
    });
    this.hsCreatedNamesConfirmed.update((seen) => {
      const next = new Set(seen);
      next.delete(normalizedEventName);
      return next;
    });
  }

  /**
   * Repair a panel whose rendered state a just-written create record contradicts.
   *
   * The records are written BEFORE the ownership guards, deliberately -- a superseded create
   * still made a real campaign upstream. But the guards then drop the result, leaving the PANEL
   * as the earlier lookup rendered it. So a stale create settling after the replacement lookup
   * returned leaves the sets and the screen disagreeing.
   *
   * Same foundation: `hsNotFound` true and `hsCreateBlocked` true is a dead end -- a disabled
   * Create beneath "No campaign found", with no re-check offered and no exit but a reload.
   *
   * Different foundation: Create stays available, because this may be a different portal and
   * withholding there is the round-4 lockout. The panel simply never showed the shared-portal
   * warning, because it rendered before the record existed.
   *
   * Called from BOTH create arms. Only the success arm knows a campaign exists; the wording
   * asks `hsCreatedConfirmed`/`hsCreatedNamesConfirmed` rather than assuming, so a reconciled
   * panel makes no claim the record does not support.
   */
  private reconcilePanelAfterStaleCreate(): void {
    if (!this.hsNotFound()) return;
    const normalizedEventName = normaliseForMatch(this.currentEvent());
    const panelKey = `${this.activeFoundationSlug()}|${normalizedEventName}`;
    if (this.hsCreatedEvents().has(panelKey)) {
      this.hsNotFound.set(false);
      this.hsUnconfirmed.set(true);
      this.hsStatus.set(
        this.hsCreatedConfirmed().has(panelKey)
          ? 'Created, but HubSpot has not indexed it yet — re-check to confirm. Create stays disabled so the campaign is not duplicated.'
          : 'A create for this event settled after this panel loaded and has not been confirmed — re-check before creating another.'
      );
    } else if (this.hsCreatedEventNames().has(normalizedEventName)) {
      this.hsUnconfirmed.set(true);
      this.hsStatus.set(
        this.hsCreatedNamesConfirmed().has(normalizedEventName)
          ? `No match under this project — but a campaign named for this event was created earlier in this session. If these projects share a HubSpot portal it already exists; check HubSpot before creating a second one.`
          : `No match under this project — but a create was ATTEMPTED for this event name earlier in this session and never confirmed. If these projects share a HubSpot portal one may already exist; check HubSpot before creating another.`
      );
    }
  }

  private createFailureMessage(status: number, err?: unknown): string {
    // UPSTREAM'S OWN WORDS WIN on a 400. campaign-service uses 400 for 39 distinct reasons --
    // "a campaign creation requires a non-empty name", yes, but also "invalid credentials
    // payload" and a refused event URL. Flattening all of them to "check the name and try again"
    // sends an operator to retype an input that cannot fix a credential or connection problem.
    //
    // Read from `error.error`, which is where BaseApiError.toResponse puts the operator-facing
    // text (`toResponse` in base.error.ts); the hard-coded prompt below remains the fallback for a response
    // that carries none.
    if (status === 400) {
      const body = (err as { error?: { error?: string; message?: string } | string } | undefined)?.error;
      const upstream = typeof body === 'string' ? body : body?.error || body?.message;
      if (typeof upstream === 'string' && upstream.trim() !== '') {
        return upstream;
      }
    }
    if (status === 401 || status === 403) {
      // Named for what it is. Falling through to the generic line below said "HubSpot rejected
      // the campaign", which points the operator at the campaign name -- an input that cannot
      // fix a permission problem. The refusal is ours, not HubSpot's: it happens before any
      // upstream call.
      return 'You do not have permission to create campaigns on this project. Nothing was created — ask a project admin for campaign manager access.';
    }
    if (status === 404) {
      return 'No HubSpot connection is configured for this project — connect HubSpot before creating a campaign.';
    }
    return 'HubSpot rejected the campaign. Nothing was created — check the name and try again.';
  }

  /**
   * Whether this create still OWNS the shared `hsCreating` flag.
   *
   * The flag is shared, not per-subscription — a foundation change clears state and can start a
   * second create while the first is still in flight. An older create releasing the flag
   * unconditionally then re-enables the button while the NEWER request is still running, which
   * is how a duplicate campaign gets made in a shared namespace.
   *
   * Keyed on a GENERATION counter rather than on the foundation or the event. Both of those are
   * values that can come back: a round trip A -> B -> A leaves an old create matching the active
   * foundation again, so it would clear the flag a newer create is holding. The counter only
   * ever advances, so exactly one in-flight create owns the flag at a time, and identity does
   * not depend on state the user can navigate back to.
   */
  private createIsCurrent(generation: number): boolean {
    return this.createGeneration === generation;
  }

  private generateIsCurrent(generation: number): boolean {
    return this.generateGeneration === generation;
  }

  /**
   * Whether the panel still belongs to the event `capturedEvent` was captured for.
   *
   * Compares against the LIVE url field, not `lastLookedUpEvent`. The latter only updates when
   * the 500ms debounced lookup fires, so between the user typing event B and that debounce
   * elapsing it still names event A — and a create for A landing in that window would pass a
   * `lastLookedUpEvent` check and write A's token into B's panel. The field is the earliest
   * point at which the user's intent is visible, which is what makes it the right thing to
   * compare. Same reasoning as restoreSavedBrief's guard.
   */
  private panelStillShows(capturedEvent: string, capturedFoundation: string): boolean {
    // The FOUNDATION is part of the key, not just the event name. This component stays mounted
    // when an ED switches foundations, campaign-service selects the HubSpot connection by
    // project, and the url field does not change — so a lookup started for foundation A would
    // otherwise populate foundation B's panel, and B's brief would carry A's token.
    if (this.activeFoundationSlug() !== capturedFoundation) {
      return false;
    }
    const live = this.extractEventName(this.briefForm.controls.url.value.trim());
    // The url can be empty or half-typed mid-edit, and extractEventName then yields something
    // short that names no event. That is not evidence the user LEFT the event, so the captured
    // value is kept rather than treated as stale — matching the length gate onUrlInput applies
    // before it will issue a lookup at all.
    if (live.length <= 3) {
      return this.lastLookedUpEvent === capturedEvent;
    }
    return live === capturedEvent && this.lastLookedUpEvent === capturedEvent;
  }

  private lookupHubSpot(eventName: string): void {
    if (this.lastLookedUpEvent === eventName) return;
    this.lastLookedUpEvent = eventName;
    this.hsSearching.set(true);
    this.hsStatus.set(null);
    this.hsMatches.set([]);
    this.hsNotFound.set(false);
    this.hsCreateSuppressed.set(false);
    this.hsCompletenessUnproven.set(false);
    // The lookup is what RESOLVES the unknown, so the unconfirmed state clears when one starts.
    this.hsUnconfirmed.set(false);
    this.hsUtm.set(null);
    this.hsManualForm.controls.token.setValue('');
    this.hsUtmChosenByOperator = false;
    this.hsUtmAutoMatched = false;
    this.hsManualError.set(null);

    const capturedEvent = eventName;
    const capturedFoundation = this.activeFoundationSlug();
    const generation = ++this.lookupGeneration;
    this.campaignService
      .lookupHubSpotUtm(capturedFoundation, eventName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result: HubSpotUtmLookupResult | null) => {
          // Releasing the shared in-flight flag asks "is this still the latest lookup?".
          // RENDERING asks two things, and needs both.
          if (this.lookupIsCurrent(generation)) {
            this.hsSearching.set(false);
          }
          // BOTH guards, and generation first. panelStillShows compares VALUES, so an
          // A -> B -> A foundation switch for the same event matches again and lets a stale
          // answer overwrite a newer one — and a stale not-found leaves hsNotFound true with no
          // token, which re-offers Create for a search that has already been superseded. The
          // generation counter is the only thing that tells two identical-looking lookups apart.
          // RETIRE ONLY WHEN THE ANSWER IS STILL CURRENT FOR THIS KEY. Two reviewers found the
          // two ways this goes wrong, and they pull in opposite directions:
          //
          //   - BELOW the guards, a superseded positive find is discarded, so the only evidence
          //     that clears the record is thrown away and Create stays suppressed with the answer
          //     already in hand.
          //   - ABOVE the guards unconditionally, a STALE positive find clears the record while a
          //     newer not-found is what renders. `hsNotFound` stays true, `hsCreateBlocked` goes
          //     false, and the template gates Create on `hsNotFound() && !hsUtm() &&
          //     !hsCreateSuppressed()` -- it never reads hsCreateBlocked. So Create is offered for
          //     a campaign that exists. That is the duplicate this whole record prevents.
          //
          // Retire only when this answer is still the current lookup for the key shown by the
          // panel. A stale answer can match the panel again after an A -> B -> A round trip, but
          // must not clear the record beneath a newer not-found result.
          if (result?.found && this.lookupIsCurrent(generation) && this.panelStillShows(capturedEvent, capturedFoundation)) {
            this.retireCreatedRecord(capturedFoundation, capturedEvent);
          }
          if (!this.lookupIsCurrent(generation)) return;
          if (!this.panelStillShows(capturedEvent, capturedFoundation)) return;
          // THREE states, not two. A campaign that exists but has NO utm token configured is a
          // real match — treating it as not-found would offer to CREATE a campaign that already
          // exists, into a namespace shared by every project on that PORTAL and with no duplicate check
          // upstream. The legacy path never surfaced this because it fabricated a token from the
          // id and name whenever HubSpot had none.
          if (result?.found && result.hs_utm) {
            this.hsUtm.set(result.hs_utm);
            this.hsMatches.set(result.all_matches ?? []);
            this.hsStatus.set(`Found: ${result.campaign_name}`);
          } else if (result?.found) {
            // Found, but untokened. The brief gets no utm — which is honest, since HubSpot has
            // none to report against — and Create stays hidden so nobody duplicates it.
            this.hsMatches.set(result.all_matches ?? []);
            this.hsStatus.set(`Found: ${result.campaign_name} — no UTM token set in HubSpot`);
            // Re-check stays available. The lookup cleared hsUnconfirmed when it started, and
            // this is exactly the state where another read is worth taking: after a create
            // returns without hs_utm, the first re-check can legitimately FIND the campaign
            // before HubSpot has assigned its token. Leaving the flag down removed the only
            // control that settles it, stranding the operator until a reload.
            this.hsUnconfirmed.set(true);
          } else if (this.hsCreatedEvents().has(`${capturedFoundation}|${normaliseForMatch(eventName)}`)) {
            // A create already succeeded -- or may have -- for this event under this foundation,
            // and the lookup still cannot see it. HubSpot has not indexed it yet.
            //
            // Reported as UNCONFIRMED, and it STAYS unconfirmed until a lookup positively finds
            // the campaign. There is deliberately no miss threshold here any more.
            //
            // A count of empty searches was the exit for six revisions and it could never be
            // made correct, because it asks a question the client cannot answer. `inconclusive:
            // false` means the SEARCH COMPLETED, not that the record is absent: HubSpot's search
            // index is eventually consistent, so a campaign created seconds ago returns a
            // complete, empty, entirely truthful "not found". Any threshold therefore expires on
            // index lag rather than on evidence, re-enabling Create after a POST that may well
            // have landed -- a duplicate paid campaign, which is the exact outcome this record
            // exists to prevent. Tuning N trades one wrong answer for another; only positive
            // evidence settles it, and the `found` branches above already handle that.
            //
            // The operator is not stuck: re-check stays available and is the control that
            // resolves this, and an unconfirmed create that genuinely never landed is recovered
            // by creating the campaign in HubSpot directly -- a visible manual step, which is
            // the right cost next to silently duplicating spend.
            this.hsUnconfirmed.set(true);
            this.hsMatches.set(result?.all_matches ?? []);
            // Say only what this record's ORIGIN knows. A confirmed create means the campaign
            // exists and is merely unindexed; an unconfirmed one means the outcome was never
            // established, and asserting "Created" there sends the operator to look for
            // something that may never have been attempted -- the harm the error arm warns
            // about at the write site (dealako, round 6). Suppression is the same either way.
            this.hsStatus.set(
              this.hsCreatedConfirmed().has(`${capturedFoundation}|${normaliseForMatch(eventName)}`)
                ? 'Created, but HubSpot has not indexed it yet — re-check to confirm. Create stays disabled so the campaign is not duplicated.'
                : 'The earlier attempt did not confirm whether it created this campaign, and no match is visible yet — it may be unindexed, or may never have been created. Check HubSpot before creating another; re-check once it appears.'
            );
          } else if (this.hsCreatedEventNames().has(normaliseForMatch(eventName))) {
            // Nothing found under THIS foundation, but a create for this event name succeeded
            // under another one this session -- and two foundations can share a HubSpot portal,
            // where campaign names are a single namespace.
            //
            // Reported as unconfirmed rather than not-found, WITHOUT withholding Create. A
            // different foundation may be a different portal, in which case creating is exactly
            // right; withholding there is dealako's round-4 lockout, which had no recovery at
            // all. So this buys the operator a warning, not a decision: the name may already be
            // taken on this portal, check before you create.
            //
            // The in-flight guard does not cover this. It falls to zero when the POST settles,
            // and the duplicate window is HubSpot's INDEXING lag, which starts there.
            // COMPLETENESS FIRST, same rule as the same-foundation branch below. This arm sets
            // hsNotFound, and the template gates Create on `hsNotFound() && !hsUtm() &&
            // !hsCreateSuppressed()` -- so leaving hsCreateSuppressed untouched here rendered an
            // enabled Create off an INCONCLUSIVE search, under the one foundation most likely to
            // share a portal with the campaign that was just created (dealako, #2079 round 2).
            //
            // Explicit `false` from both fields, or suppress: absence is the old-pod shape and
            // proves nothing about completeness.
            this.hsCreateSuppressed.set(!(result?.inconclusive === false && result?.capped === false));
            // Written with its twin, ALWAYS -- at the reset sites (`clearHubSpotState`, the
            // foundation-change effect) and in the same-foundation not-found arm below. Leaving
            // it out here let a `capped` search render the wrong amber copy: Create correctly
            // withheld, but the panel explaining it as an ordinary no-match rather than an
            // unproven-completeness one, so the operator is given the wrong remedy (dealako,
            // #2079). It is a persistent signal, so an omission also LEAKS the previous lookup's
            // value into this result.
            //
            // ABSENCE IS NOT A PROVEN `false`, the same rule the guard on the line above uses and
            // the same one the same-foundation arm applies. `=== true` read an old-pod response
            // -- `capped` absent entirely -- as proven-complete, which is precisely when the
            // search behind it was least complete (dealako, round 8).
            this.hsCompletenessUnproven.set(result?.capped !== false);
            this.hsNotFound.set(true);
            this.hsUnconfirmed.set(true);
            this.hsMatches.set(result?.all_matches ?? []);
            // Same honesty rule as the same-foundation branch: this set is written by BOTH create
            // arms, so "was created" is only true for the confirmed one. An unconfirmed entry may
            // describe a request that never left the BFF, and asserting a campaign exists on a
            // shared portal on that basis is a warning about nothing.
            this.hsStatus.set(
              this.hsCreatedNamesConfirmed().has(normaliseForMatch(eventName))
                ? `No match under this project — but a campaign named for this event was created earlier in this session. If these projects share a HubSpot portal it already exists; check HubSpot before creating a second one.`
                : `No match under this project — but a create was ATTEMPTED for this event name earlier in this session and never confirmed. If these projects share a HubSpot portal one may already exist; check HubSpot before creating another.`
            );
          } else {
            this.hsNotFound.set(true);
            // Carried on the NOT-FOUND path too. An ambiguous lookup — a tie, or a match too weak
            // to apply unattended — deliberately reports found:false while still returning the
            // candidates it refused to choose between. Dropping them here left the operator with
            // nothing: no picker, and no Create either, because inconclusive hides that too.
            // The whole point of refusing to auto-apply is to let a human pick, which requires
            // the candidates to survive the refusal.
            this.hsMatches.set(result?.all_matches ?? []);
            // Set from the SAME response that reported the absence, so the two can never
            // disagree about which search they describe.
            // NAMED for what it holds, not for the field it reads. It gates the CREATE and takes
            // the union answer — any reason a match might be hidden is a reason not to offer a
            // non-idempotent write into a shared namespace — so it reads `inconclusive`, which is
            // the broader signal. Calling it hsCapped while it held `inconclusive` (and its twin
            // holding `capped`) made each signal look like the field named after the other.
            // FAILS CLOSED ON ABSENCE. `=== true` is false for a MISSING field, and a missing
            // field is exactly what a rolling update produces: the chart default spins up a full
            // new replica set alongside the old, without session affinity, so a browser served a
            // new bundle can call an OLD pod whose lookup response predates these fields
            // entirely. The old response also carries the old capped 10-row search -- so the one
            // moment the signal is absent is the moment the search behind it was least complete,
            // and `=== true` would offer Create precisely then (Copilot).
            //
            // Requires an explicit `false` from BOTH completeness fields. Anything else --
            // absent, null, a shape this bundle does not recognise -- suppresses, because a
            // response that cannot state its own completeness has not licensed a non-idempotent
            // write into a portal-wide namespace.
            this.hsCreateSuppressed.set(!(result?.inconclusive === false && result?.capped === false));
            // The COPY distinguishes them, because the two remedies differ — but neither may
            // claim TRUNCATION as fact. `capped` is set whenever completeness cannot be proven,
            // which includes HubSpot omitting `total` entirely, so "it matched more than it
            // could return" would be fabricated for a response that never said so, and would
            // send the operator to narrow a term when the remedy is to check the name.
            // ABSENCE IS NOT A PROVEN `false` HERE EITHER. The Create guard above already refuses
            // to read a missing field as "complete"; the COPY read `=== true`, so the same
            // old-pod response -- fields absent entirely -- fell through both arms to the settled
            // "No matching campaign in HubSpot". Create was correctly hidden while the live
            // region announced a confident absence the response never established, which is the
            // one claim this panel must not make (cursor).
            //
            // Derived from the same expressions the guard uses, so the copy and the control can
            // no longer disagree about what the response proved.
            const completenessProven = result?.capped === false;
            const conclusivenessProven = result?.inconclusive === false;
            this.hsCompletenessUnproven.set(!completenessProven);
            this.hsStatus.set(this.noMatchStatus(!completenessProven, !conclusivenessProven));
            this.preselectEditionMatch();
          }
        },
        error: () => {
          // hsSearching is shared across lookups, unlike the create's hsCreating: clearing it
          // unconditionally lets an OLDER request's failure declare a newer in-flight lookup
          // finished. So it is released only by the lookup that still OWNS it — a narrower
          // question than whether its answer may be rendered, below.
          if (this.lookupIsCurrent(generation)) {
            this.hsSearching.set(false);
          }
          // Same pair of guards as the success arm, for the same reason. A superseded lookup's
          // FAILURE is not evidence about the current one: after an A -> B -> A round trip
          // panelStillShows matches again, so a stale error would overwrite hsStatus and set
          // hsUnconfirmed on a newer search — and nothing on the success path clears
          // hsUnconfirmed, so the panel stays stuck on a failure that did not happen to it.
          if (!this.lookupIsCurrent(generation)) return;
          if (!this.panelStillShows(capturedEvent, capturedFoundation)) return;
          this.hsStatus.set('HubSpot lookup failed');
          // The control is restored, not left cleared. A lookup that FAILED established
          // nothing, and this arm leaves lastLookedUpEvent set — so without it the same event
          // shows neither Create nor a re-check, and the only exit is a page reload. Retrying
          // the lookup is exactly the right action after a failed lookup.
          this.hsUnconfirmed.set(true);
        },
      });
  }

  private handleSSEEvent(event: SSEEvent<CampaignSSEEventType>): void {
    switch (event.type) {
      case 'status':
        this.statusMessages.update((msgs) => [...msgs, event.data as string]);
        break;
      case 'event':
        this.eventDetails.set(this.withEditionSlug(normalizeEventDetails(event.data)));
        break;
      case 'copy_token':
        this.copyBuffer.update((buf) => buf + (event.data as string));
        break;
      case 'copy_structured': {
        const raw = event.data as Record<string, unknown>;
        const nested = raw['platforms'] as Record<string, unknown> | undefined;
        if (nested) {
          for (const [key, value] of Object.entries(nested)) {
            if (!(key in raw)) raw[key] = value;
          }
          delete raw['platforms'];
        }
        this.structuredCopy.set(raw);
        break;
      }
      case 'hubspot_utm': {
        // A token the operator chose (a picked match or a typed one, #6552) is not replaced by the
        // generation's own HubSpot answer, which is the same lookup that missed or offered choices.
        if (this.hsUtmChosenByOperator) break;
        const utmData = event.data as { hsUtm?: string } | string;
        const generated = typeof utmData === 'string' ? utmData : (utmData?.hsUtm ?? null);
        // An empty answer leaves the edition's match in place; the same token keeps it an edition match, so a year
        // correction can still match again (#6935).
        if (generated === null && this.hsUtmAutoMatched) break;
        if (generated !== this.hsUtm()) this.hsUtmAutoMatched = false;
        this.hsUtm.set(generated);
        // The generation's lookup has no edition year either, so an empty answer does not undo the edition's match.
        this.preselectEditionMatch();
        break;
      }
      case 'copy_done':
        break;
      case 'keywords':
        this.keywords.set(event.data as CampaignKeyword[]);
        break;
      case 'negativeKeywords':
        this.negativeKeywords.set(event.data as string[]);
        break;
      // Only the GENERATE stream carries these three — and the `negativeKeywords` arm above, which is
      // why none of the four has a counterpart in `handleRefineSSEEvent`. `streamRefinedBrief`
      // yields no extension list because regenerating one would overwrite whatever the operator has
      // since edited into it, and no negative-keyword list because it never scrapes, so it has
      // nothing to rebuild the suggestion from.
      case 'callouts':
        this.googleCallouts.set(event.data as string[]);
        break;
      case 'sitelinks':
        this.googleSitelinks.set(event.data as CampaignSitelink[]);
        break;
      case 'structuredSnippets':
        this.googleStructuredSnippets.set(event.data as CampaignStructuredSnippet[]);
        break;
      case 'linkedin_strategy': {
        const raw = event.data as Record<string, unknown>;
        const rawBudget = (raw['budget_recommendation'] ?? {}) as Record<string, unknown>;
        const rawSkills = raw['recommended_skills'];
        const rawGroups = raw['recommended_groups'];
        const rawJobFunctions = raw['recommended_job_functions'];
        const rawGeoTargets = raw['geo_targets'];
        this.linkedInStrategy.set({
          targetingProfile: (raw['targeting_profile'] as LinkedInTargetingProfile) ?? 'cloud-native',
          targetingRationale: (raw['targeting_rationale'] as string) ?? '',
          recommendedSkills: Array.isArray(rawSkills) ? (rawSkills as string[]) : [],
          recommendedGroups: Array.isArray(rawGroups) ? (rawGroups as string[]) : [],
          recommendedJobFunctions: Array.isArray(rawJobFunctions) ? (rawJobFunctions as string[]) : [],
          geoTargets: Array.isArray(rawGeoTargets)
            ? (rawGeoTargets as unknown[]).filter(
                (g): g is { name: string; rationale: string } =>
                  !!g &&
                  typeof g === 'object' &&
                  typeof (g as Record<string, unknown>)['name'] === 'string' &&
                  typeof (g as Record<string, unknown>)['rationale'] === 'string'
              )
            : [],
          budgetRecommendation: {
            dailyBudgetUsd: this.safeNumber(rawBudget['daily_budget_usd'] ?? rawBudget['dailyBudgetUsd']),
            lifetimeBudgetUsd: this.safeNumber(rawBudget['lifetime_budget_usd'] ?? rawBudget['lifetimeBudgetUsd']),
            rationale: (rawBudget['rationale'] as string) ?? '',
          },
          audienceEstimate: (raw['audience_estimate'] as string) ?? '',
          campaignStructureNotes: (raw['campaign_structure_notes'] as string) ?? '',
        });
        break;
      }
      case 'error':
        this.errorMessage.set(event.data as string);
        this.step.set('input');
        break;
      case 'done':
        this.step.set('review');
        this.lookUpGeneratedSlug();
        break;
    }
  }

  /** Bring the Registration URL refusal into view once it renders: Save & Proceed sits below the long copy editor. */
  private revealPaidEditError(): void {
    afterNextRender(() => this.paidEditErrorMessage()?.nativeElement.scrollIntoView({ block: 'center' }), { injector: this.injector });
  }

  private safeNumber(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  /** One long-headline row of `paidEditForm`, a group so `lfx-input-text` can bind its `text` control. */
  private longHeadlineRow(text: string): FormGroup {
    return this.fb.group({ text: [text] });
  }
}

/**
 * Make the SSE `event` payload satisfy the type it is assigned to.
 *
 * `CampaignEventDetails` declares every field non-optional, but the payload is produced by a
 * scrape: a page that does not state its dates or venue yields an object with those keys MISSING.
 * The previous `event.data as CampaignEventDetails` asserted the shape instead of establishing it,
 * so the compiler enforced nothing and `undefined` reached the template — which rendered it, since
 * `{{ details.dates }}` prints the string "undefined" rather than nothing. It also reached
 * `setValue()` on the edit form, putting "undefined" in an input the user then has to clear.
 *
 * Normalizing HERE rather than adding `|| '—'` at each interpolation is deliberate: the fallback
 * belongs wherever the value is DISPLAYED, and there are several such places (the email card, the
 * paid card, the read view, the edit form), so a per-site fix is one grep away from missing the
 * next one. One conversion at the boundary makes the declared type true for every reader.
 *
 * Empty string, not a dash: this value is also persisted and fed to copy generation. A dash is a
 * DISPLAY choice, and storing it would put a literal "—" into an email body. The read view keeps
 * its own `|| '—'` for presentation; the unguarded card interpolations now render blank instead of
 * "undefined", which is the honest rendering of a field the scrape could not find.
 */
function normalizeEventDetails(data: unknown): CampaignEventDetails {
  // The coercion itself now lives in `@lfx-one/shared`: the BFF needs the identical conversion
  // when it reads a PERSISTED brief, and two hand-written copies of it is how one of them silently
  // stopped carrying `heroImageUrl` and `sponsors`. This wrapper stays so the reasoning above sits
  // next to the SSE call sites that depend on it.
  return coerceCampaignEventDetails(data);
}

/** Whether value is an absolute http(s) address. */
function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
