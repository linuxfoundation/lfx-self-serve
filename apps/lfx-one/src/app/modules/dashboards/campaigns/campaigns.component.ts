// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe, Location, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { MetricLowPercentPipe, MetricPercentPipe } from '@app/shared/pipes/format-metric.pipe';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormRecord, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import {
  CAMPAIGN_DELIVERY_TYPES,
  CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT,
  CAMPAIGN_EMAIL_HERO_IMAGE_FAILED_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_FORMAT_HINT,
  AUDIENCE_DESCRIBE_MAX_LIST_IDS,
  CAMPAIGN_EVENT_URL_QUERY_PARAM,
  CAMPAIGN_EMAIL_SEGMENT_LABELS,
  CAMPAIGN_EMAIL_STAGES,
  CAMPAIGN_SURVEY_STAGES,
  CAMPAIGN_EMAIL_SEGMENTS,
  CAMPAIGN_EMAIL_TABS,
  CAMPAIGN_EMAIL_TYPES,
  CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS,
  CAMPAIGN_SURVEY_SERIES_RESTART_STORAGE_PREFIX,
  CAMPAIGN_SURVEY_TYPES,
  CAMPAIGN_NEWSLETTER_PROGRAM_OPTION,
  CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT,
  CAMPAIGN_NEWSLETTER_TYPES,
  DEFAULT_CAMPAIGN_NEWSLETTER_TYPE_ID,
  DEFAULT_CAMPAIGN_SURVEY_TYPE_ID,
  CAMPAIGN_JOB_POLL_INTERVAL_MS,
  CAMPAIGN_PAID_UNOWNED_BRIEF_MESSAGE,
  CAMPAIGN_PROGRAM_TYPES,
  CAMPAIGN_TABS,
  DEFAULT_CAMPAIGN_EMAIL_TYPE_ID,
  EMAIL_BRIEF_REQUIRED_HINT,
  EMAIL_TEMPLATE_RANK_SAME_PLACE_WEIGHT,
  EMAIL_TEMPLATE_RANK_SENT_WEIGHT,
  EMAIL_TEMPLATE_RANK_THIS_EDITION_WEIGHT,
  EVENT_TEMPLATE_SUGGESTION_MIN_SCORE,
  EVENT_TERM_DISTINCTIVE_LENGTH,
  EVENT_TERM_GENERIC,
  EVENT_TERM_STOPWORDS,
  EVENT_TERM_WEIGHT,
  EVENT_TERM_YEAR_PATTERN,
  HUBSPOT_TEMPLATE_RENDER_LIMIT,
  MARKETING_OPS_FGA_ENABLED_FLAG,
  EMAIL_HERO_PREVIEW_HOSTS,
  EMAIL_HERO_PREVIEW_IMAGE_PATH,
  HUBSPOT_APP_HOST_PATTERN,
  SURVEY_DISCLOSURE_LINKS,
  CAMPAIGN_NEWSLETTER_PROGRESS_LABELS,
  NEWSLETTER_BRIEF_UNCONFIRMED_CODE,
  NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE,
  NEWSLETTER_HEADER_KEEP_CHOICE,
  NEWSLETTER_IMAGES_LATEST_ONLY_NOTE,
  NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION,
  NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION_UNNAMED,
  NEWSLETTER_IMAGES_UNNAMED_TEMPLATE,
} from '@lfx-one/shared/constants';
import type {
  TwitterWebsiteConversionsState,
  AudienceBriefState,
  AudienceComposedList,
  AudienceComposeUnattachedEvent,
  BriefMetrics,
  BriefMetricsRow,
  CampaignAudience,
  CampaignBriefApproveResult,
  CampaignBriefEditRequest,
  CampaignBriefLoadResult,
  CampaignBriefOutput,
  CampaignTwitterDraft,
  CampaignCapabilityReadState,
  CampaignBriefPersistResult,
  CampaignBriefPersistenceState,
  CampaignCreateRequest,
  CampaignPlatform,
  CampaignDeliveryType,
  CampaignEmailHeroConfig,
  CampaignEmailHeroImage,
  CampaignEmailHeroUploadStatus,
  CampaignEmailSegment,
  CampaignEmailTypeOption,
  CampaignSendWorkflowResult,
  CampaignSequenceSend,
  CampaignSequenceSendRow,
  CampaignSurveySendWorkflowState,
  CampaignSurveySequenceGenerateState,
  CampaignSurveySequenceStagingState,
  CampaignSurveyStage,
  CampaignEmailStage,
  CampaignSendStage,
  CampaignSurveyTypeOption,
  AudienceSelectionSummaryItem,
  CampaignNewsletterAudienceState,
  CampaignNewsletterAudienceSuggestion,
  CampaignNewsletterTypeOption,
  CampaignProgramPickerId,
  CampaignProgramPickerOption,
  CampaignEmailTab,
  CampaignEventSponsor,
  CampaignImplementationDraft,
  CampaignIndexDoc,
  CampaignJobOutcome,
  CampaignListResult,
  CampaignPaidTab,
  CampaignProgramType,
  CampaignSavedBriefOffer,
  CampaignServiceEmailMetrics,
  CampaignSitelink,
  CampaignTabOption,
  CampaignEmailTemplateFit,
  CampaignEmailTemplateScope,
  EmailBriefCopy,
  EventTemplateTerms,
  HubSpotMarketingEmail,
  AudienceContentImage,
  AudienceHeaderImage,
  NewsletterBodyImageChoice,
  NewsletterBodyImagePreview,
  NewsletterHeaderImageChoice,
  NewsletterProgressStep,
  MetaCreateCapabilities,
} from '@lfx-one/shared/interfaces';
import {
  briefAfterSave,
  briefSaveBody,
  briefSaveMergeRequest,
  briefSaveOverPlatforms,
  campaignEmailHeroImageFileError,
  canonicalHttpUrl,
  classifyEmailTemplate,
  deriveEmailTemplateScope,
  emailLinkDestinations,
  emailLinkMatchKey,
  escapeHtml,
  extractHttpLinks,
  hasVisibleHtmlText,
  implementationDraftForAdoption,
  isSentEmailTemplate,
  isAppStagedEmailDraft,
  isStageableEmailCopy,
  namesEditionPlace,
  normalizeCampaignEmailHeroAlt,
  carriesBriefExtensionEdits,
  newsletterBodyImagesStagingConfig,
  newsletterHeaderStagingConfig,
  newsletterImageSlotCount,
  noteImageLinks,
  withImageSlotLines,
  normalizeSponsors,
  sameGoogleStructuredSnippets,
  sanitizeDisplayText,
  stripDiacritics,
  stripResourceLoadingHtml,
  twitterTypedTweet,
  readsCapabilitiesAfterRefusedSave,
  metaCreateCapabilities,
} from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { EmailBodyPreviewComponent } from '@components/email-body-preview/email-body-preview.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RichEditorComponent } from '@components/rich-editor/rich-editor.component';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignLinkedInBidCurrencyService } from '@services/campaign-linkedin-bid-currency.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { CampaignRemovedKeywordsService } from '@services/campaign-removed-keywords.service';
import { CampaignService } from '@services/campaign.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { distinctUntilChanged, filter, finalize, firstValueFrom, from, skip, Subscription, switchMap, take } from 'rxjs';

import { HubSpotTemplateLabelPipe } from '../../../shared/pipes/hubspot-template-label.pipe';
import { HubSpotUpdatedAtPipe } from '../../../shared/pipes/hubspot-updated-at.pipe';
import { readCampaignWriteErrorMessage } from '../../../shared/utils/campaign-write-error.utils';
import { SelectComponent } from '../../../shared/components/select/select.component';
import { AudienceBuilderTabComponent } from './components/audience-builder-tab/audience-builder-tab.component';
import { AudienceSelectionSummaryComponent } from './components/audience-selection-summary/audience-selection-summary.component';
import { ImplementationTabComponent } from './components/implementation-tab/implementation-tab.component';
import { MonitoringTabComponent } from './components/monitoring-tab/monitoring-tab.component';
import { OptimizationTabComponent } from './components/optimization-tab/optimization-tab.component';
import { OptimizationWriteStateService } from './components/optimization-tab/optimization-write-state.service';
import { NewsletterBodyImagesComponent } from './components/newsletter-body-images/newsletter-body-images.component';
import { NewsletterHeaderImageComponent } from './components/newsletter-header-image/newsletter-header-image.component';
import { NewsletterProgressComponent } from './components/newsletter-progress/newsletter-progress.component';
import { PlanningTabComponent } from './components/planning-tab/planning-tab.component';

/**
 * `body` plus a call to action whose destination was refused, appended as plain text.
 *
 * The server keeps a button's label inline in `body` only when the section carried NO url
 * (`!section.url`). A url that was SUPPLIED and then refused -- a hallucinated host, a
 * whitespace string -- takes the label out of `body` there and sends no native button either,
 * so the call to action vanishes from the staged draft while the preview still shows it.
 *
 * Module-private and campaigns-specific by intent, despite the generic signature: the `<div>`
 * wrapper mirrors how campaign-service renders a destination-less button, so this belongs with
 * the code that has to agree with that renderer -- not in a shared string utility where the
 * markup choice would lose its reason.
 *
 * IDEMPOTENT for an exact duplicate. `emailCtaUnlinkedLabel` gates on variant A's `copy.ctaUrl`,
 * but both bodies are folded through here -- and variant B is generated by its OWN
 * `generateEmailCopy` call, so B's button can be url-LESS (campaign-service folds the label into
 * `body`, filter `!section.url`) while A's was supplied-then-refused (label non-empty).
 * Appending unconditionally then rendered the call to action TWICE in B.
 *
 * The two operands must be compared in the SAME serialized form, never assumed byte-identical.
 * `body` has already passed through `stripResourceLoadingHtml` -> sanitize-html, which DECODES
 * `&#39;` and `&quot;` back to bare `'` and `"` on output, while `escapeHtml` here encodes them.
 * So a label like "Don't Miss Out" left `<strong>Don't...` in the body and `<strong>Don&#39;t...`
 * in the fragment, `includes` missed, and the call to action still doubled. Normalizing the
 * fragment through the SAME sanitizer makes the comparison hold for every label instead of only
 * for ones that happen to round-trip unchanged.
 *
 * SCOPE, deliberately: this suppresses an EXACT duplicate. When B's own folded label and A's
 * refused label differ in WORDING -- reachable, since A is generated with an `urgency-fomo` tone
 * and B with the plain stage prompt -- B still ships both. Closing that needs B's generation to
 * report whether its own button was folded inline, which is a larger change than this helper.
 */
function withUnlinkedCta(body: string, unlinkedLabel: string): string {
  if (unlinkedLabel === '') return body;
  const fragment = `<div><strong>${escapeHtml(unlinkedLabel)}</strong></div>`;
  // The rich editor re-serializes a hand-edited body with `<p>` where the server wrote `<div>`,
  // so the folded label is looked for in both shapes.
  const asParagraph = fragment.replace(/^<div>/, '<p>').replace(/<\/div>$/, '</p>');
  const alreadyFolded = [fragment, asParagraph].some((candidate) => body.includes(stripResourceLoadingHtml(candidate)));
  return alreadyFolded ? body : `${body}${fragment}`;
}

/**
 * Where a generated button may point: the generated `ctaUrl`, but only when it is the brief's own
 * registration URL; otherwise '' and no button is staged.
 *
 * MUST EQUAL the brief's registration URL. The generator is told "a button's url must be that
 * URL, copied exactly ... never invented", so anything else is a model that did not follow its
 * instructions -- and accepting it would ship a button pointing somewhere the brief never
 * contained. Checking only that the URL is public-looking is not enough: a hallucinated
 * `https://evil.example.com/phish` passes that check.
 *
 * Compared with the trailing slash normalized away on the PATHNAME ONLY. `canonicalHttpUrl` does
 * NOT equalise it -- `.../kubecon-eu-2026` and `.../kubecon-eu-2026/` stay distinct. A model
 * copying the URL and adding or dropping a slash addresses the SAME page, so refusing it would
 * silently drop the button for a generation that followed its instructions.
 *
 * Stripping it from the whole serialized URL was the over-correction in the other direction: it
 * also mutates the query and fragment, so a generated `?token=abc/` compared EQUAL to the brief's
 * `?token=abc` and a different destination passed. Only the path may be normalized; `search` and
 * `hash` must match exactly, because a trailing slash there is part of the value rather than a
 * path separator.
 *
 * A module function rather than a computed so the single send and every send of a survey series
 * judge their button by the same rule.
 */
function ctaDestinationFor(ctaUrl: string | undefined, registrationUrl: string | undefined): string {
  const generated = canonicalHttpUrl(ctaUrl);
  if (generated === '') return '';
  const fromBrief = canonicalHttpUrl(registrationUrl);
  const sameTarget = (url: string): string => {
    try {
      const parsed = new URL(url);
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
      return parsed.toString();
    } catch {
      // Not parseable: compare verbatim rather than guessing.
      //
      // REACHED ROUTINELY, not a defensive dead branch: `canonicalHttpUrl` returns '' for a brief
      // with no usable registrationUrl, and `new URL('')` throws, so every such brief lands here
      // while the generator has supplied a url.
      //
      // Returning the input verbatim is the right answer for that case: '' can then only equal
      // '', so a generated url never matches an absent brief url and no button is staged -- which
      // is what "the brief has no registration destination" should mean. Falling back to the old
      // whole-string strip here would reintroduce the query/fragment gap.
      return url;
    }
  };
  return sameTarget(generated) === sameTarget(fromBrief) ? generated : '';
}

/**
 * Where a NEWSLETTER issue's button may point: the generated `ctaUrl`, but only when it is one of
 * the addresses in the issue's notes; otherwise '' and no button is staged.
 *
 * `ctaDestinationFor`'s rule for a surface with no registration URL. A newsletter's one button
 * ("Read More") goes to the destination the notes name, and the notes are the only place a
 * newsletter's links come from, so anything else is a destination the operator never wrote.
 * Compared as `emailLinkMatchKey` compares, the way the body's links are.
 */
function noteLinkDestination(ctaUrl: string | undefined, noteLinks: readonly string[]): string {
  const generated = canonicalHttpUrl(ctaUrl);
  const key = emailLinkMatchKey(generated);
  return key !== '' && noteLinks.some((link) => emailLinkMatchKey(link) === key) ? generated : '';
}

@Component({
  selector: 'lfx-campaigns',
  imports: [
    NgTemplateOutlet,
    DecimalPipe,
    MetricPercentPipe,
    MetricLowPercentPipe,
    ReactiveFormsModule,
    ButtonComponent,
    CheckboxComponent,
    EmailBodyPreviewComponent,
    InputTextComponent,
    RichEditorComponent,
    SelectComponent,
    NewsletterBodyImagesComponent,
    NewsletterHeaderImageComponent,
    NewsletterProgressComponent,
    PlanningTabComponent,
    ImplementationTabComponent,
    MonitoringTabComponent,
    AudienceBuilderTabComponent,
    AudienceSelectionSummaryComponent,
    OptimizationTabComponent,
    HubSpotUpdatedAtPipe,
    HubSpotTemplateLabelPipe,
  ],
  templateUrl: './campaigns.component.html',
  styleUrl: './campaigns.component.scss',
  // The Optimize tab is inside the tab `@switch`, so a tab switch destroys it; its per-campaign write state (row locks,
  // validators, conflicts, kept outcomes) lives here instead, so it survives the switch and resets when the page goes (#7533).
  providers: [OptimizationWriteStateService],
})
export class CampaignsComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly campaignService = inject(CampaignService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly personaService = inject(PersonaService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly destroyRef = inject(DestroyRef);
  // Root-provided because a negative-keyword request outlives the Optimize tab; this page, which
  // stays mounted across tabs, is what scopes its settled results (see `setScope`).
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly keywordTargetingService = inject(CampaignKeywordTargetingService);
  private readonly linkedInBidCurrencyService = inject(CampaignLinkedInBidCurrencyService);
  // Same scoping for the keywords a confirmed REMOVE deleted (see `CampaignRemovedKeywordsService`).
  private readonly removedKeywordsService = inject(CampaignRemovedKeywordsService);
  /** Dual-gated with `ServerFeatureFlag.MarketingOpsFga` — see LFXV2-2235/LFXV2-2236. */
  private readonly marketingOpsFgaEnabled = this.featureFlagService.getBooleanFlag(MARKETING_OPS_FGA_ENABLED_FLAG, false);

  protected readonly tabs = CAMPAIGN_TABS;
  protected readonly programTypes = CAMPAIGN_PROGRAM_TYPES;
  protected readonly deliveryTypes = CAMPAIGN_DELIVERY_TYPES;
  // lfx-select's `options` input is typed as a mutable `any[]`, so pass a shallow
  // mutable copy of the readonly constants rather than the `readonly` arrays directly.
  /**
   * The first selector: the program types, then Newsletter. Newsletter is a picker entry, not a
   * program type -- choosing it switches the send surface (see the `programPicker` subscription),
   * and the brief stays under the default program upstream.
   */
  protected readonly programTypeOptions: CampaignProgramPickerOption[] = [
    ...CAMPAIGN_PROGRAM_TYPES.map((type) => ({ id: type.id, label: type.label })),
    CAMPAIGN_NEWSLETTER_PROGRAM_OPTION,
  ];
  // Newsletter is never a delivery choice: the first selector reaches it, and then this one hides.
  protected readonly deliveryTypeOptions = computed(() => CAMPAIGN_DELIVERY_TYPES.filter((type) => type.id !== 'newsletter'));

  // The two selectors are reactive-form controls so they can bind to the lfx-select
  // wrapper (form-driven). nonNullable keeps the value typed to the union, never `| null`.
  protected readonly selectorForm = new FormGroup({
    programType: new FormControl<CampaignProgramType>('events', { nonNullable: true }),
    // What the first selector shows: a program type, or Newsletter. See `programTypeOptions`.
    programPicker: new FormControl<CampaignProgramPickerId>('events', { nonNullable: true }),
    deliveryType: new FormControl<CampaignDeliveryType>('paid-marketing', { nonNullable: true }),
    // Same reason as the two above, and it replaces a raw <select>: `frontend-checklist.md` 14.1
    // makes `lfx-select` mandatory for changed controls, and the wrapper is form-driven. The
    // native control also needed `selected` on each OPTION, because a `[value]` binding applied
    // before the options exist is ignored -- a form control has no such ordering hazard.
    emailType: new FormControl<string>(DEFAULT_CAMPAIGN_EMAIL_TYPE_ID, { nonNullable: true }),
    // Defaults to '' -- no segment -- because a segment is optional upstream and generic copy
    // is the behaviour this surface had before the field existed. Defaulting to a real segment
    // would silently narrow every send that never touched the selector.
    emailSegment: new FormControl<string>('', { nonNullable: true }),
  });

  // The A/B controls are a reactive form for the same reason emailType above is: the `lfx-*`
  // wrappers `frontend-checklist.md` 14.1 requires are form-driven, so a raw <input>/<textarea>
  // cannot use them. Kept as its own group rather than folded into selectorForm because these
  // three are reset together whenever the test is switched off or the brief is discarded, and a
  // group reset here must not touch the selectors.
  protected readonly abTestForm = new FormGroup({
    enabled: new FormControl<boolean>(false, { nonNullable: true }),
    subjectB: new FormControl<string>('', { nonNullable: true }),
    // Variant B carries its OWN preheader. campaign-service accepts `previewTextB`
    // (internal/dispatch/hubspot.go), and when it is omitted the rebuild preserves the parent's
    // preview text -- so B silently inherited A's preheader. That biases an A/B test whose
    // winner is judged on opens, which is the metric a preheader most directly moves.
    preheaderB: new FormControl<string>('', { nonNullable: true }),
    bodyHtmlB: new FormControl<string>('', { nonNullable: true }),
  });

  /**
   * No brief in flight, and nothing to say about one.
   *
   * Shared by the pre-handoff state and the flag-off response on purpose: both mean "render no
   * persistence UI at all". A disabled cutover is an ordinary deployment state — the chart
   * enables it since #1881, but any override or un-rolled pod still reports off — so it must look
   * exactly like the ordinary case rather than like a degraded one.
   *
   * Declared before briefPersistence because a class field cannot read one declared after it.
   */
  private readonly idlePersistence: CampaignBriefPersistenceState = { status: 'off', briefId: null, message: null, approved: false };

  /** The Paid Marketing side's current tab. Email keeps its own — see the delivery-type effect. */
  protected readonly selectedTab = signal<CampaignPaidTab>('planning');

  /**
   * The Email side's current tab.
   *
   * Typed to exclude 'optimization' rather than merely documenting that it is never set: the
   * exclusion is the whole reason this signal exists separately, so the compiler should be the
   * thing that enforces it. `selectTab` narrows before assigning.
   */
  protected readonly selectedEmailTab = signal<Exclude<CampaignEmailTab, 'optimization'>>('planning');
  protected readonly selectedProgramType = signal<CampaignProgramType>('events');
  protected readonly selectedDeliveryType = signal<CampaignDeliveryType>('paid-marketing');

  /**
   * The SEND surface the email container is working on: the last of Email or Survey the operator
   * chose. Unlike `selectedDeliveryType` it does not move to paid, so a trip through Paid Marketing
   * hands the hidden planner no `paid-marketing` (which resets it) and keeps the selected type,
   * brief and copy for the return.
   */
  protected readonly sendSurface = signal<'email' | 'survey' | 'newsletter'>('email');
  protected readonly briefOutput = signal<CampaignBriefOutput | null>(null);
  protected readonly briefPersistence = signal<CampaignBriefPersistenceState>(this.idlePersistence);

  /**
   * Is a brief save in flight, independent of whether a banner is shown for it?
   *
   * These were the same thing, and that conflation was a bug. `briefPersistence` drives the
   * BANNER, and the first save of a session deliberately shows none — the persistence flag lives
   * on the server, so until the first response arrives we cannot know whether the cutover is even
   * on, and a "Saving this brief…" banner would otherwise appear for every user in every
   * environment where it is dark (all of them, by default). So the first save sits in `off`.
   *
   * `off` therefore meant two different things: "the cutover is dark" and "the first save is
   * running and we do not yet know". The Implementation tab needs to tell them apart, because a
   * create issued during that window carries an empty brief id and is TERMINALLY refused with the
   * cutover on. This signal is the half that answers "is a save running", with no bearing on what
   * is displayed.
   */
  protected readonly briefSaveInFlight = signal(false);

  /**
   * How many saves are enqueued or running. Backs `briefSaveInFlight`.
   *
   * Saves are serialized on `persistChain`, so more than one can be outstanding: each appends its
   * own clear, and with two queued the first one's clear lands between A finishing and B starting.
   * Counting is what keeps the signal true across that seam.
   */
  private pendingBriefSaves = 0;

  /**
   * The Implementation tab's in-progress edits, held here so a tab switch cannot discard them
   * (LFXV2-3229).
   *
   * `ImplementationTabComponent` stays inside the lazy `@switch` — it resolves the LinkedIn ad-account list in
   * `ngOnInit`, so mounting it eagerly the way LFXV2-3202 (PR #1437, pending) proposes mounting the planner would issue that
   * request on every page load for a tab many users never open. Holding its edits up here is the
   * cheaper half of that trade: the component is still destroyed, but the user's typing is not.
   *
   * NOT keyed by `(project, event)` like `knownBriefIds`, and the asymmetry is deliberate. A brief
   * id names a row that outlives the page, so replaying the wrong one corrupts durable state. A
   * draft is scratch: the worst a stale one can do is show the wrong copy, and the child already
   * refuses to apply a draft whose `eventSlug` does not match the brief on screen. A key here
   * would be machinery guarding against a hazard that is already closed one level down.
   */
  protected readonly implementationDraft = signal<CampaignImplementationDraft | null>(null);

  /**
   * The X fields of the draft, carried across a proceed for the SAME event — a refine — while the
   * rest of the draft is cleared (see `onProceedToImplementation`). The generator writes nothing
   * for X, so there is nothing a refine could regenerate there. Cleared with the draft otherwise.
   */
  protected readonly carriedTwitterDraft = signal<CampaignTwitterDraft | null>(null);

  /**
   * Set when Planning discards its brief (New Brief, Cancel, or a fresh Generate), so the next proceed is a
   * new generation for which the X fields must not carry, even for the same event. Cleared by that
   * proceed.
   */
  private twitterCarryDiscarded = false;

  /**
   * The extension lists the operator's current edits were typed over: at a Proceed, the incoming
   * brief's lists exactly as Planning handed them over — before {@link briefWithCarriedExtensions}
   * substituted anything into them; after Edit brief, the lists of the Implement brief it reopened,
   * which may already hold a carried edit (`reopenImplementBrief`, #6745).
   *
   * This is the key the carry is decided on, and it exists because the event slug cannot answer
   * the question the carry actually asks. The invariant is: *the operator's extension edits may be
   * replayed onto an incoming brief only if that brief's extension lists are the ones those edits
   * were typed over.* The slug answers "same event", which is a strictly weaker claim — the same
   * event can be generated twice (New Brief, then Generate again), and the second generation's
   * lists are new text that edits to the first generation's lists have nothing to say about.
   * Keying on the slug carried them anyway, so a re-generated brief opened — and was persisted —
   * showing the previous generation's extensions.
   *
   * Comparing by VALUE rather than by a counter is what makes this correct across both axes.
   * Refine hands back the same lists it was given, so they compare equal and the edits carry, which
   * is the behaviour LFXV2-3229 asked for; a counter bumped by the Planning tab's `generateGeneration`
   * would not, because refine bumps it too. And recording the INCOMING lists rather than the
   * handed-over ones is what lets a SECOND refine carry: after the first carry the brief on screen
   * holds the operator's edits while Planning still holds the generator's originals, so a baseline
   * taken post-carry would never match again and the edits would be dropped on the next Proceed.
   * Edit brief is the one exception, and for the same reason: Planning then opens on the carried
   * lists and hands those back, so they become the baseline. A different saved brief (Open to edit,
   * a re-read row) never does, since the edits were not typed over it.
   *
   * A re-generation that happens to produce byte-identical lists compares equal and carries. That
   * is the right outcome, not a hole: the edits were typed over exactly that text, so replaying
   * them loses nothing. Where the comparison is in any doubt it fails closed — no carry, and the
   * freshly generated lists are what the operator sees.
   *
   * Not a signal: nothing reactive reads it. It is written at handover and on Edit brief, and
   * cleared by {@link resetToPlanning}, alongside the draft whose validity it qualifies.
   */
  private generatorExtensions: Pick<CampaignBriefOutput, 'googleCallouts' | 'googleSitelinks' | 'googleStructuredSnippets'> | null = null;

  /**
   * What each conflict means to the user. A map rather than nested ternaries, which the lint
   * rules forbid — and which would read badly here anyway, since the three cases are unrelated
   * situations rather than degrees of one.
   *
   * `superseded-after-write` is the odd one: its write DID land, so its message must not say
   * "not saved". Confirming it as saved would be worse still — the row may no longer hold this
   * content at all, and "Brief saved." is the one thing this banner must never say falsely.
   */
  private readonly conflictMessages: Record<NonNullable<CampaignBriefPersistResult['conflict']>, string> = {
    // "Reload" alone is not enough: the stored brief comes back only as Planning's Restore offer, and
    // only once Planning has the event URL. The PAID planner keeps that URL in `?event=` and
    // prefills it after a reload (#4756); the email planner does not, so there it must be entered
    // again. These messages are shared by both surfaces, so they name the Plan tab and make the
    // URL conditional rather than telling a paid user to retype a URL that is already there.
    //
    // It no longer PROMISES that re-entering the URL surfaces the stored brief, because the brief
    // this refusal names may not be one this session can open. Under the widened key
    // `(project, event_slug, delivery_type, stage)` a refusal means another writer holds THIS
    // send's row — a different browser session, or the same event's brief opened elsewhere. It no
    // longer means "the other delivery type has it": paid and email are separate rows now, so a
    // paid brief cannot refuse an email save. The old wording named the wrong cause and sent the
    // user to check a surface that is no longer involved.
    //
    // It also names the RE-SELECT step, which is not optional advice: a reload resets
    // `selectedEmailTypeId` to the default, so re-entering the URL under a non-default stage
    // legitimately finds nothing until the operator picks the type back. And it no longer says
    // another session "is holding" the row -- nothing holds it. Loading the same full key is what
    // grants ownership, so the remedy is to load it, not to wait for someone to let go.
    //
    // SURFACE-NEUTRAL, because `conflictMessages` feeds the paid persist banner as well as the
    // email actions. An earlier revision put "re-select this email type" here and so told paid
    // users to use a control their surface does not have. The email-only step is appended by
    // `emailSaveFailureMessage`, which is the one caller that knows the stage matters.
    'unowned-brief-exists':
      'This event already has a saved brief for this send that was not opened here, so this one was not saved over it. Reload, then open it from the Plan tab (enter the event URL there if it is not already filled in).',
    // Does NOT advise a reload, even though this branch adds the read path that would make one
    // work. Here it would be actively destructive: a stale-brief refusal PROMOTES this session to
    // explicit overwrite permission (see the conflict handler), so the very next Proceed saves
    // the work currently on screen. Telling the user to reload throws that work away to reach a
    // state they can already get to by clicking Proceed again.
    //
    // An earlier revision said "Reload and re-enter the event URL to see their changes" — added
    // while restoring reload advice this branch had dropped, without noticing it contradicts the
    // promotion added on the base. `unowned-brief-exists` above is the conflict that genuinely
    // needs reload advice: there the session may not replace by proceeding, so the stored brief has
    // to be loaded first — by a reload and Restore, or by the paid surface's Replace saved brief,
    // which reads it and then replaces it (#4731).
    'stale-brief':
      'Someone else changed this brief while you were working, so this version was not saved over theirs. Proceed again to save your version over theirs.',
    // Names the consequence, like the other two. It did not need to while this conflict granted
    // no permission — but it now promotes the session to overwrite, and a message that reports
    // only "someone else changed it" leaves the user authorising a replacement they were never
    // told about. That is the disclosure gap the other two messages were rewritten to close.
    'superseded-after-write':
      'Your brief was saved, but someone else changed it moments later, so what is stored may not be your version. Proceed again to replace theirs with yours.',
    // Says "try again" rather than naming another writer, because none is known to exist: the
    // problem is that this page cannot prove which version it last saw, not that someone else
    // changed it.
    //
    // But it must also SAY what trying again does. This warning promotes the session to explicit
    // overwrite permission, so the next Proceed replaces whatever is stored — including a version
    // this page has never seen. An earlier revision said only "Try again to save it", which hid
    // that: the user authorised an overwrite by clicking a button whose label implied a retry.
    // The `stale-brief` message already names the consequence; this one now does too.
    'unverified-validator':
      'This brief could not be saved safely because its last saved version is unconfirmed. Proceed again to replace whatever is currently saved.',
    // Merge saves (#7313): a Proceed adds its platforms to the event's saved brief, and one it already holds is not saved
    // over unconfirmed. Replace saved brief, in the banner, writes over the whole brief (`briefRefusalOffersReplace`).
    'platform-exists':
      'The saved brief for this event already has these platforms, so the new copy was not saved over them. Save over just those platforms, open the saved brief from the Plan tab to edit them, or replace the saved brief with this one.',
    'merge-refused':
      'This brief could not be added to the saved brief for this event. Open the saved brief from the Plan tab to see what it holds now, then try again.',
  };

  /**
   * What a failed approval of a RESTORED brief means to the user.
   *
   * Separate from `conflictMessages` above because the situations are: those report a save that
   * did not happen, these report an approval that did not, and the brief is durable either way.
   * Every one of them has to leave Create Campaign disabled with a reason, because the
   * alternative — the behaviour this whole path replaces — was a disabled button and a banner
   * advising the user to "ask an administrator", an action the product does not have.
   *
   * `unknown` is not a conflict the server returns; it is the absence of one, which the server
   * uses for an outcome it cannot determine (a 5xx, a timeout) and this map needs a sentence for.
   */
  private readonly approveConflictMessages: Record<NonNullable<CampaignBriefApproveResult['conflict']> | 'unknown', string> = {
    // Names BOTH actions, because this refusal silently licenses the second one. The stored row
    // moved since this page read it, so the content on screen is not what is stored, and
    // approving again from the same stale read would be refused identically — re-entering the
    // URL is what fetches the version that exists now.
    //
    // But this is also the ONE approve conflict that promotes the session to `absence:
    // 'overwrite'` (`approveRestoredBrief`'s refusal handler, guarded on this conflict alone), so
    // the next Proceed from Planning sends `etag_fallback=1` and REPLACES the other editor's
    // content. Naming only the reload would leave the user authorising that replacement by
    // clicking a button whose label implied a retry. The save-side `conflictMessages` above state
    // the same consequence in so many words ("Proceed again to save your version over theirs."),
    // and the licence granted here is the same one, so this sentence says the same thing: a
    // permission the user was never told about is not a permission they granted.
    'stale-brief':
      'This saved brief changed while you were working, so it was not approved. Reload and open the version that is stored now from the Plan tab (enter the event URL there if it is not already filled in), or proceed again from Planning to save your version over theirs.',
    // The row is gone, so there is nothing to approve and nothing to reload. Proceeding from the
    // Planning tab writes a new brief, which is the remedy — and the one this message names.
    'brief-not-found': 'This saved brief no longer exists, so it could not be approved. Go back to Planning and proceed again to save a new one.',
    // A refusal the service made deliberately, which this page cannot translate: the brief is
    // stored, campaign-service declined to approve it as it stands, and no retry here changes
    // that. The honest advice is the one path that produces a brief it will approve.
    rejected: 'This saved brief could not be approved, so campaigns cannot be created from it. Go back to Planning and proceed again to save a new one.',
    // Nothing was sent: this page holds no validator for the stored row, so it cannot tell
    // whether what is stored is still what was restored onto the screen. A fresh read is both
    // the remedy and the only thing that produces a validator, which is why this names the reload
    // too — without claiming, as `stale-brief` does, that the row actually moved. And it stops
    // there: no `absence: 'overwrite'` is granted on this conflict, so there is no second action
    // to disclose and offering one would promise a licence this refusal never hands out.
    'unverified-validator':
      'This saved brief could not be confirmed as the version on your screen, so it was not approved. Reload and open the version that is stored now from the Plan tab (enter the event URL there if it is not already filled in).',
    // Deliberately says "could not be confirmed", not "failed": the approval may well have
    // landed and only its answer was lost. Re-restoring re-reads the stored status, which is the
    // only way to find out, and costs nothing if it did land.
    unknown:
      'This saved brief could not be confirmed as approved. Reload and try again from the Plan tab (enter the event URL there if it is not already filled in).',
  };

  /**
   * The campaign-service brief id this session has established ownership of, or null.
   *
   * TWO sources on this branch, and both are genuine proof: the page LOADED the brief from
   * campaign-service (the restore path), or it CREATED the brief itself on an earlier save.
   * Recording the created id is what stops the second Proceed of a session being refused as
   * unowned — a user editing and re-proceeding would otherwise be told their own brief belongs
   * to someone else.
   *
   * Sent with the next save as proof: the server refuses to replace a stored brief for a caller
   * that cannot name it, because a reload or a second tab is enough to reach a save that would
   * otherwise overwrite content the user never saw (LFXV2-3200).
   *
   * NOT cleared by `resetToPlanning`, and that is the point of keying it. An earlier revision did
   * clear it, on the reasoning that a stale id would let the next brief claim the previous one's
   * row — but the key already prevents that: an id filed under `(foundation, event A)` can never
   * be replayed for event B. Clearing it instead STRANDED the row, because discarding the
   * on-screen brief does not delete the stored one, and the next save of that same event then
   * arrived with no id and was refused as unowned.
   *
   * Keyed BY foundation slug, because a single scalar is wrong across a foundation switch twice
   * over. That switch does not re-create this component and deliberately keeps the brief (see the
   * constructor), so with one slot: saving under TLF then under CNCF overwrites TLF's id, and
   * switching back to TLF replays CNCF's id against TLF's row — an update the user does own,
   * refused. Merely tagging the slot with its slug fixes the wrong id but not the loss: returning
   * to TLF would then create a second row instead of replacing the one this session made.
   *
   * Keyed by BOTH halves of the server's own identity for a brief, `(project_id, event_slug)`, so
   * an id can only ever be replayed against the row it names. That makes the invariant structural
   * rather than something each future code path has to remember, and it applies to both sources
   * above: a restored id is as event- and foundation-specific as a created one.
   *
   * An earlier revision keyed only the foundation and claimed the event half was covered because
   * "every event change goes through `resetToPlanning`". That premise is false — `selectTab` sets
   * the tab directly, so returning to Planning by clicking the tab recreates the planning form
   * without any reset. Restore event A, click Planning, generate a brief for event B: with a
   * foundation-only key, B's save would carry A's id and the server would accept an overwrite of
   * a brief this session never loaded, which is precisely what the guard exists to prevent.
   *
   * The event half is derived exactly as the write path derives the key it sends
   * (`deriveEventSlug` in `campaign-service.service.ts`): `eventDetails.slug` EXACTLY as
   * stored, with trimming used only to test emptiness — that helper returns the untrimmed
   * original, and that exact string is what goes on the wire as `event_slug`.
   *
   * It is duplicated rather than imported because that module is SERVER-side and this component
   * runs in the browser; deriving it any other way would let the lookup and the request disagree
   * about which row is being claimed, so the two must be changed together.
   *
   * A plain field rather than a signal: nothing renders it, and it answers "may this save
   * replace?" at the moment a request is built.
   *
   * ### Why `absence` encodes a REASON rather than just a missing validator
   * `etag: null` alone cannot say WHY there is no validator, and the two reasons need opposite
   * treatment on the next save:
   *
   * - `'overwrite'` — permission is real, so falling back to the freshly read validator is what
   *   the user asked for. TWO reasons earn it, and both are explicit decisions taken on content
   *   the user was actually shown:
   *     1. The stale-brief warning was displayed and they proceeded anyway.
   *     2. A restore whose read returned NO validator. They were shown the stored brief and chose
   *        to work from it; there is simply no ETag to carry. Classifying that as `'unknown'`
   *        would refuse the first save after any such restore — the feature's main path, and not
   *        a conflict anyone can act on.
   *   What separates both from `'unknown'` is that something was displayed and something was
   *   chosen, NOT that a warning specifically appeared.
   *   One writer predates these two and matches neither: the EMAIL brief save records
   *   `'overwrite'` whenever its own successful persist came back without a validator (#3386).
   *   That is the shape this field was introduced to stop granting, and the paid save beside it
   *   now records `'unknown'` in exactly that case — but the email path is not this issue's to
   *   change, and saying so here is cheaper than letting the next reader grep
   *   `absence: 'overwrite'`, find six writers, and conclude the two above were the count.
   * - `'unknown'` — the write returned no ETag, its approval outcome was indeterminate, or an
   *   approval SUCCEEDED but came back without one. Nobody was warned and nothing was decided;
   *   falling back here would bypass the precondition silently and could overwrite an intervening
   *   writer without ever showing a conflict. The successful-approval case belongs here for the
   *   same reason as the others and not because the approve itself is risky: an approve writes no
   *   content, but the marker licenses the next SAVE, and granting that off a request the user was
   *   told merely approved their brief is a permission nobody asked for. It costs one warned
   *   click — the refusal promotes the record to `'overwrite'` — not a dead end.
   *
   * Encoding the reason rather than the absence keeps them apart. A save with an `'unknown'`
   * validator sends none, and the server's ownership check still decides whether it may replace.
   *
   * ### Why `approved` is OPTIONAL rather than defaulted
   * It records the approval state THIS SESSION last established for the row, and only the two
   * paths that actually learned it write it: a save (which reads `approved` off its own result)
   * and a successful approval of a restored brief. Everywhere else it stays absent, which means
   * "this session does not know" — and callers then fall back to whatever the restore offer
   * carried, i.e. the behavior that existed before this field. Defaulting it to `false` would
   * turn that honest ignorance into a false claim and re-approve rows that are already approved.
   *
   * ### Why `contentAt` sits beside `readAt`
   * `readAt` dates the RECORD; `contentAt` dates the row's CONTENT as this session last knew it.
   * They are separate because the two move independently: approving a brief bumps its version and
   * its ETag while leaving the stored bytes exactly as they were, and a replace changes both. A
   * restore hands the offer's CONTENT to the Implement tab while taking the metadata from
   * whichever account won, so the two are only safe to combine when no content change happened
   * between the offer's read and the record — which is precisely `readAt >= contentAt`.
   */
  private knownBriefIds = new Map<
    string,
    { id: string; etag: string | null; absence?: 'overwrite' | 'unknown'; approved?: boolean; readAt: number; contentAt: number }
  >();

  /**
   * Bumped on every write to `knownBriefIds`, so a computed can depend on the map.
   *
   * The map itself is a plain `Map` and cannot be tracked: a `computed` reading it would be
   * evaluated once and never invalidated when an entry lands, which would leave a control gated
   * on it stuck at whatever the first read happened to say. Writing through
   * `rememberBriefId` is what keeps this in step -- do not call `knownBriefIds.set` directly.
   */
  private readonly knownBriefIdsVersion = signal(0);

  /**
   * The ids of the stored briefs this session owns, for the Plan tab (#5492). Its review step says a
   * generated brief can't be saved over an offered one only when the offer is NOT among these: the
   * save refuses a brief this session does not own and updates one it does.
   */
  protected readonly ownedBriefIds = computed<ReadonlySet<string>>(() => {
    this.knownBriefIdsVersion();
    return new Set([...this.knownBriefIds.values()].map((record) => record.id));
  });

  /**
   * Bumped whenever THIS component has changed a stored brief row, to invalidate Planning's cache.
   *
   * `lfx-planning-tab` looks a brief up once per `(slug, project, delivery, stage)` and caches the
   * answer; it is visibility-toggled rather than destroyed, so that answer outlives every write
   * made here. Two dead ends came out of that: a save whose approve step did not land told the
   * user to go back to Planning and restore — but Planning had legitimately found nothing before
   * the save and never looked again, so no Restore button appeared; and a restore that APPROVED
   * the row left the cache holding the pre-approval validator and `approved: false`.
   *
   * Bound to the PAID planner only. Two instances are mounted at once (see the template), and the
   * one write path that can strand a row this way — `approveRestoredBrief`, reached from
   * `onProceedToImplementation`'s already-persisted branch — is paid-only; `onRestoreSavedEmailBrief`
   * is a separate handler that does not approve.
   *
   * The value is opaque: only the CHANGE matters. Planning folds it into its lookup key so a
   * bump gets past the `distinctUntilChanged` that would otherwise drop a re-emission of an
   * unchanged key — which is exactly how the stale answer survived.
   */
  protected readonly savedBriefRefreshToken = signal(0);

  /**
   * What the PAID planner should open in its editor (#4983) — see `PlanningTabComponent.editRequest`.
   *
   * Cleared whenever the brief on screen is discarded or replaced by a restore, so a planner re-created
   * by a later program change cannot re-open a brief the user has moved on from.
   */
  protected readonly planningEditRequest = signal<CampaignBriefEditRequest | null>(null);

  /** Makes each `planningEditRequest` distinct, so asking again for the same brief re-opens it. */
  private planningEditRequestSeq = 0;

  /**
   * Bumped whenever Planning moves on — a discard (New Brief, Cancel, a fresh Generate) or another open —
   * and when a create job starts on Implement, so an Open to edit still waiting on its re-read
   * (`readAndOpenSavedBrief`) can tell it is stale and drop its answer instead of replacing whatever
   * Planning holds now, or switching away from a running job (#4983).
   */
  private planningOpenGeneration = 0;

  /**
   * The ownership epoch of the brief handed to Implement, taken at the handover (#4983).
   *
   * An epoch bump means another account of the row arrived (an Open to edit or a re-read), whose
   * validator may name newer bytes than the ones Implement holds. Edit brief compares against it: when
   * the epoch has moved, it re-reads the row instead of reopening Implement's copy under that newer
   * validator, which would replace the newer content without any conflict. A save of Implement's own
   * brief (Replace saved brief included) refreshes it, since the row then holds exactly those bytes.
   */
  private briefOutputEpoch: number | null = null;

  /**
   * Why Edit brief could not open the brief, shown beside the button (#4983), or `null`. Set when its
   * re-read failed or found the row unreadable; cleared by the next Edit brief and by any handover.
   */
  protected readonly editBriefError = signal<string | null>(null);

  /**
   * True while `onRestoreSavedBrief` is adopting a restored brief's own program.
   *
   * The `programType` subscription treats a change as the user choosing a different program and
   * calls `resetToPlanning`, which discards the brief on screen. That is right for a user
   * switching programs and wrong for this: the program is not changing away from the brief, it is
   * catching up TO it.
   *
   * (`resetToPlanning` no longer clears `knownBriefIds` — the row still exists upstream, so its
   * id stays valid. Only the on-screen brief is discarded.)
   *
   * An earlier revision relied on statement order alone — the adopt runs before the ownership
   * write and before `onProceedToImplementation`, so a reset triggered here is undone by both.
   * That works, and it is why NO TEST FAILS when this flag is ignored: the ordering rescues it.
   *
   * The flag is kept anyway, as defence rather than behavior. Moving the adopt below either of
   * those statements — a reasonable-looking edit — would silently strand the restored brief, and
   * the previous comment asserting "the subscription sees no change" was simply false. This makes
   * the intent explicit at the point that decides it instead of leaving it implicit in line
   * order.
   */
  private adoptingRestoredProgram = false;

  /**
   * Per `(project, event)` key, bumped whenever a RESTORE writes ownership for that key, so a
   * save already queued for the SAME key cannot inherit it.
   *
   * Distinct from `ownershipGeneration`, which marks a DISCARD. This marks an ARRIVAL from a
   * source the queued save never saw: the user loaded a stored brief for the same event while a
   * generated one was waiting to send. Sharing a counter would conflate "the thing you owned is
   * gone" with "someone else's id landed under your key".
   *
   * Keyed rather than a single session counter, and that distinction is load-bearing. Ownership
   * is keyed by `(project, event)`, so a session-wide counter would let a restore of event A
   * invalidate a queued save of event B — discarding the id B's own predecessor save created and
   * turning a correct save into an `unowned-brief-exists` refusal, which is the exact failure
   * the late lookup exists to prevent. An epoch has to be scoped to whatever it guards.
   */
  private ownershipEpochs = new Map<string, number>();

  /**
   * Which brief `briefPersistence` currently describes.
   *
   * A save is not awaited and not cancelled (see `persistBrief`), so its response can land after
   * the user has already moved on — a program switch or a second Proceed both run
   * `resetToPlanning`. Without this counter the late response writes `saved` and a `briefId`
   * for a brief the page no longer holds, which is worse than a stale spinner: the id shown
   * belongs to a different brief, and `saved` claims durability for the one on screen, which
   * was never sent anywhere.
   *
   * Incremented by every event that changes which brief is current, and compared inside the
   * subscription. A mismatch means the result is for a superseded brief and is dropped — the
   * newer owner of the signal has already set the state it wants.
   */
  /** The in-flight staging poll, so a second Stage cannot leave two pollers racing. */
  private stagingJobSubscription: Subscription | null = null;

  /**
   * Guards a late copy response against a stage the operator has since changed.
   *
   * `onSelectEmailType` clears `emailCopy` while a generate request may still be in flight, and
   * the selector stays usable — so the older response resolves afterwards and repopulates the
   * panel with the PREVIOUS stage's copy under the new stage's label. Clearing the signal cannot
   * prevent that; only a counter can tell the two responses apart.
   */
  private emailCopyGeneration = 0;

  /**
   * Guards a late audience response against a brief the page no longer holds.
   *
   * Same hazard as `emailCopyGeneration`, and the reset alone cannot close it: clearing
   * `emailAudience` does nothing to a build already in flight, whose response then reports a
   * BUILT audience belonging to the previous brief -- and `canStageEmail` gates on exactly that
   * status, so the stale success re-enables staging against the wrong brief.
   */
  private emailAudienceGeneration = 0;

  /**
   * Guards the staging path against a brief the page no longer holds.
   *
   * Staging AWAITS `ensureEmailBriefId` and then CREATES a campaign. A reset landing in between
   * meant the create proceeded against the previous brief -- and unlike a stale read this one
   * WRITES: it clones a HubSpot draft and points it at that brief's audience. The reset bumps
   * this, so the create is abandoned rather than issued against a context nobody is looking at.
   */
  private emailStagingGeneration = 0;

  /**
   * Guards the survey sequence's generate, stage and workflow-build loops. Each awaits several
   * upstream calls in a row, so a brief reset, an asset switch or a count change landing between
   * them would otherwise have the loop write the PREVIOUS series back onto the page -- or, while
   * staging, keep cloning drafts for a series nobody is looking at.
   */
  private surveySequenceGeneration = 0;

  /** Start-over counts for this page's lifetime, used when sessionStorage is unavailable. */
  private readonly seriesRestartFallback = new Map<string, number>();

  /** Bumped on every start-over, so the computeds that read the restart count re-read it. */
  private readonly seriesRestartVersion = signal(0);

  /**
   * Guards a late variant-B copy response against a stage the operator has since changed.
   *
   * Same hazard as `emailCopyGeneration`, kept as its own counter because variant B can be
   * regenerated independently of variant A.
   */
  private abTestCopyGeneration = 0;
  /** Bumped whenever variant B is discarded, so an in-flight stage can tell it was cancelled. */
  private abTestDiscardGeneration = 0;

  /**
   * Guards a late hero upload against a context the page has since left.
   *
   * The upload is an await, and a new brief, a switch of asset type or foundation, a Remove, or a second pick can all land
   * before its answer does. Clearing the signals cannot reach a request already on the wire, so each of those bumps this,
   * and the answer that finds it changed drops itself instead of putting the PREVIOUS context's image back on the page.
   */
  private surveyHeroGeneration = 0;

  /**
   * The persist a concurrent caller can join instead of starting a second one.
   *
   * `ensureEmailBriefId` caches the id only AFTER its persist resolves, so two email actions
   * started close together -- generate copy and build audience, say -- each saw an empty cache
   * and each issued a first-save persist for the same (project, event). Whichever landed second
   * either created a duplicate brief or lost the ownership race. Sharing the in-flight promise
   * makes the second caller await the first rather than race it.
   */
  private emailBriefPersistInFlight: Promise<string> | null = null;

  /**
   * Invalidates a persist's own CACHE WRITES, not just the responses that consume them.
   *
   * The generation guards on the copy/audience/staging paths protect the writes those handlers
   * make. `persistEmailBrief` makes its own, deeper down: `emailBriefId.set(briefId)` and the
   * `knownBriefIds` entry beside it. A persist already on the wire when a reset lands still
   * resolved afterwards and wrote the PREVIOUS brief's id back -- and because `persistEmailBrief`
   * short-circuits on a non-empty `emailBriefId()`, the next action on the new brief read the
   * clobbered id and proceeded against the abandoned one, staging a HubSpot draft against the
   * wrong audience. The reset's own comment says the in-flight request is "left to finish"
   * harmlessly; that is only true if it does not write.
   */
  private emailBriefPersistGeneration = 0;

  /**
   * The conflict token from the most recent email save, or `null` when it did not conflict.
   *
   * `persistEmailBrief` resolves to a brief id and reports failure as an empty string, which
   * cannot carry WHY the save failed — so every email action rendered "The brief could not be
   * saved… Try again." for conflicts that retrying can never clear. `unowned-brief-exists` is the
   * live example: the row belongs to a session that opened it, and no number of retries changes
   * that. The paid surface has always named its conflicts; this gives email the same.
   *
   * Held here rather than widened into the return type because all three callers already branch
   * on the empty id; this lets them name the cause without changing that shape.
   */
  private emailBriefConflict: NonNullable<CampaignBriefPersistResult['conflict']> | null = null;
  /**
   * An overwrite promotion earned by a conflict but not yet granted, because the operator has not
   * yet been shown the warning that justifies it. Applied by `emailSaveFailureMessage`, which is
   * the single point every email conflict message renders through.
   */
  private pendingEmailOverwrite: { key: string; id: string; generation: number; conflict: NonNullable<CampaignBriefPersistResult['conflict']> } | null = null;

  private briefPersistenceGeneration = 0;

  /**
   * Bumped only when the page DISCARDS what it owns, which today means `resetToPlanning` alone.
   *
   * NOT a foundation switch: that handler clears the banner but deliberately keeps the map, whose
   * keys already name the foundation each id belongs to.
   *
   * Separate from `briefPersistenceGeneration`, which a queued sibling save also bumps. That
   * conflation is what made ownership impossible to place: checking the display counter after a
   * response, a save superseded by ANOTHER SAVE OF THE SAME EVENT looked identical to one
   * superseded by a reset, so recording behind that check lost the row a queued predecessor had
   * created and the next save of that event was refused as unowned. Not checking at all let a
   * late response re-file an id after a reset had cleared it.
   *
   * A response may record ownership when nothing has been discarded since it left, which is
   * exactly this counter and not the other one.
   */
  private ownershipGeneration = 0;

  /**
   * The tail of this session's save queue — see `persistBrief` for why saves are serialized.
   *
   * A plain promise rather than an RxJS operator because the queue must OUTLIVE the component:
   * `concatMap` under `takeUntilDestroyed` would abort a save in flight when the user navigates
   * away, which is exactly the behavior `persistBrief` documents it must not have.
   */
  private persistChain: Promise<void> = Promise.resolve();

  /**
   * In-flight approvals, keyed by ownership key, so a save for the same row can wait for one.
   *
   * An approval bumps the row's `version`, and `approveRestoredBrief` records the new validator
   * only when its response lands. A save that reads `knownBriefIds` in that window sends the
   * pre-approval ETag and is refused with a 412 the user did nothing to earn.
   *
   * Keyed rather than session-wide for the reason `persistBrief`'s own docblock gives for not
   * queueing behind unrelated work: a save for event B must not wait on an approval for event A.
   * Deadlock is not reachable — `approveRestoredBrief` is only called from the already-persisted
   * branch, which never calls `persistBrief`.
   */
  private readonly pendingApprovals = new Map<string, Promise<void>>();

  /**
   * The in-flight approve REQUEST itself, so a second restore joins it instead of racing it.
   *
   * `pendingApprovals` above is a different thing and does not help here: it is consulted only by
   * `persistBrief`, and it holds the post-processing promise rather than the response. Two
   * restores of the same unapproved row fire two approve calls, and campaign-service gates
   * approval on the row's `version` — so the first succeeds and MOVES the version, and the second
   * sends the same now-stale validator and is refused. Worse, the first response arrives to find
   * the second restore has already bumped this key's ownership epoch, so it discards its own new
   * validator and returns before reporting. The user is left with "could not be approved" for a
   * row that is, in fact, approved.
   *
   * Keyed by ownership key and guarded on BOTH the brief id and the validator the request was
   * sent with. The validator is part of the identity because the request is version-gated: a
   * response fired with a different ETag answers a different question, and handing it to this
   * caller would report an approval that was never attempted on its behalf.
   */
  private readonly pendingApprovalRequests = new Map<string, { id: string; etag: string | null; response: Promise<CampaignBriefApproveResult> }>();

  /**
   * The foundation the current `briefPersistence` was filed under.
   *
   * A foundation switch does NOT re-create this component. The sidebar navigates only on a lens
   * change, off an entity page, or off the Project lens landing/checklist pages
   * (`nav-menu-base.directive.ts` `contextSwitchTarget`), and `/foundation/campaigns` is none of those —
   * it is a two-segment route in the foundation lens, so picking another foundation runs
   * `setFoundation`, which moves the `?project=` param with `Location.replaceState` and nothing
   * else. The page stays mounted and `activeContext()`
   * changes underneath it.
   *
   * That makes the slug part of what identifies the brief being described, exactly like the
   * generation counter: a `saved` banner naming a brief in one foundation's table must not be
   * left sitting under another one, whether the response landed before the switch or after it.
   */
  protected readonly activeFoundationSlug = computed(() => this.projectContextService.activeContext()?.slug ?? '');

  /**
   * Reactive re-check of the grant that put this page on screen, mirroring
   * `marketing-impact.component.ts`'s `hasFullMarketingAccess`.
   *
   * `campaignAccessGuard` only runs once, on navigation — it never re-fires for the
   * `Location.replaceState` foundation switch `activeFoundationSlug` documents. Without this,
   * a campaign_manager grant scoped to foundation A stays rendering foundation A's campaigns
   * (as far as this page can tell) after switching to foundation B, where the operator may hold
   * no grant at all. Reading `isCampaignManager()` here re-evaluates against whatever
   * `sidebar-nav.service.ts` last resolved for the active foundation, so the template gate
   * tracks the switch instead of trusting the one-time guard result forever.
   *
   * Mirrors `campaign-access.guard.ts`'s SSR fast path (LFXV2-2236): the flag client never
   * initializes server-side, so `marketingOpsFgaEnabled()` defaults `false` there regardless of
   * the operator's real grant. Denying before the browser has a chance to resolve the flag would
   * render `campaigns-no-access` for a legitimate FGA campaign manager on first paint, then flip
   * to granted post-hydration — the guard already accepted that same window (it defers instead of
   * denying), so mirroring it here avoids a hydration-mismatching flash the guard's own deferral
   * doesn't otherwise prevent at the component level.
   */
  protected readonly hasCampaignAccess = computed(() => {
    if (this.personaService.currentPersona() === 'executive-director') {
      return true;
    }
    if (!isPlatformBrowser(this.platformId) || !this.featureFlagService.providerReady()) {
      return true;
    }
    if (!this.marketingOpsFgaEnabled()) {
      return false;
    }
    const slug = this.activeFoundationSlug();
    // Read from the per-scope grant map: each scope's result is stored independently, so a newer
    // cross-scope probe (e.g. sidebar-nav for a different foundation) cannot overwrite this
    // foundation's confirmed answer — that probe writes into its own key, not this one
    // (Copilot finding, PR #1835: confirmActiveGrant force-write overwritten by later probe).
    // Check this foundation's entry first, then fall back to a confirmed ROOT grant (null key).
    const grants = this.personaService.grantsByScope();
    const scopedGrant = slug ? grants.get(slug) : undefined;
    if (scopedGrant?.isCampaignManager) return true;
    const rootGrant = grants.get(null);
    if (rootGrant?.isCampaignManager) return true;
    // An authoritative `false` at either scope key must win over the legacy global signal below,
    // which can be stale `true` from a different scope's earlier probe (Copilot/Cursor finding,
    // PR #1835: legacy fallback overrides an authoritative map denial).
    if (scopedGrant !== undefined || rootGrant !== undefined) {
      return false;
    }
    // No per-scope entry yet (before the guard's first probe for this scope has returned) —
    // fall back to the global signal with the slug gate for the brief pre-resolve window.
    const grantSlug = this.personaService.marketingGrantSlug();
    if (slug && grantSlug !== null && grantSlug !== slug) {
      return false;
    }
    return this.personaService.isCampaignManager();
  });

  /**
   * The campaigns this brief created, as the platform's index currently reports them.
   *
   * Loaded rather than derived, because the create job's per-platform results only exist in the
   * session that ran it — a reload leaves the page with no handle on the campaigns it just made.
   * This is what gives the Optimize tab something to name (LFXV2-3099).
   *
   * `null` means NOT LOADED, which is deliberately distinct from an empty array. The Optimize tab
   * renders nothing at all for `null` and an explicit empty state for `[]`, because "we have not
   * asked yet" and "the brief has no campaigns" want opposite treatment on screen.
   */
  protected readonly briefCampaigns = signal<CampaignIndexDoc[] | null>(null);

  /**
   * Whether an empty `briefCampaigns` may simply not be indexed yet.
   *
   * Passed down rather than dropped: indexing is asynchronous, so an empty list moments after a
   * create means "not visible yet", not "nothing was created". Rendering a bare "no campaigns"
   * over that window would tell someone their spend does not exist.
   */
  protected readonly briefCampaignsStale = signal(false);

  /**
   * Whether the last campaign-list read FAILED, as opposed to never having run.
   *
   * `briefCampaigns` is `null` in both cases, and without this flag those two are the same pixel:
   * an empty panel. That is the failure-as-absence shape — a Query Service outage rendered as
   * "nothing here" over campaigns that may be live and spending, with nothing for the operator to
   * act on. Carried as a separate flag rather than folded into the list, because `null` already
   * carries a meaning ("not loaded") and overloading it would make absence signal a second thing.
   */
  protected readonly briefCampaignsUnavailable = signal(false);

  /**
   * Whether a campaign-list read is in flight (#4983). `briefCampaigns` is `null` both before the
   * first read and while a re-read runs, so without this the Implement tab could not tell "checking"
   * from "nothing to say" — and it is exactly after a create, when the list is re-read, that the
   * "Already created for this event" panel matters most.
   */
  protected readonly briefCampaignsLoading = signal(false);

  /**
   * Whether this DEPLOYMENT can service a pause/resume, as reported by the server with the list.
   *
   * Defaults to `false` — the safe direction. The list read is ungated while the toggle route is
   * flag-gated, so assuming "enabled" until told otherwise is what renders buttons that can only
   * fail; assuming "disabled" until the server confirms merely withholds a control for one
   * request. Reset on a foundation switch alongside the rows it describes, because it is a fact
   * about the response those rows came from.
   */
  protected readonly briefCampaignsToggleEnabled = signal(false);
  /**
   * Whether this deployment can create a Demand Gen Google campaign — `null` while unknown.
   *
   * Unlike `briefCampaignsToggleEnabled` above this is NOT reset to `false` on the error and
   * pre-request arms, and the asymmetry is deliberate. That flag guards a control the user has
   * not touched, so a false negative merely withholds a button. This one is read by the
   * Implementation tab's draft restore, where a false negative REWRITES the user's saved
   * selection — so the arms that mean "no answer" must say `null`, not "off".
   *
   * Two readers write it: `loadBriefCampaigns` on Optimize entry, and `loadCreateCapabilities`
   * on the Implementation entry paths — the create path needs the answer BEFORE any campaign
   * exists, so it cannot wait for the first. `null` therefore means "unanswered or failed", not
   * "never asked". The tab treats it as "withhold the control but preserve the draft", which is
   * the correct behavior for an unanswered question;
   * the server-side predicate reports `true` whenever the legacy creator still owns creation, so
   * the common case is not a silently missing control.
   */
  protected readonly briefCampaignsDemandGenEnabled = signal<boolean | null>(null);

  /**
   * Whether this deployment can create a Performance Max, Video or Display Google campaign —
   * `null` while unanswered.
   *
   * The sibling of `briefCampaignsDemandGenEnabled` in every respect: same two writers, same
   * three-state model, same reason `null` is not collapsed into `false` (the Implementation tab's
   * draft restore would otherwise rewrite a saved selection from an answer the server never
   * gave). It is a SEPARATE signal rather than a widened one because the server derives the two
   * capabilities by opposite rules — Demand Gen survives a dark cutover and these three do not —
   * so one value cannot stand for both.
   */
  protected readonly briefCampaignsGoogleChannelsEnabled = signal<boolean | null>(null);

  /**
   * Whether a Google creative supplied with the create will actually reach Google — `null` while
   * unanswered.
   *
   * The third sibling, with the same three-state model and the same two writers as the other two.
   * It tracks `cutoverOwnsCreate()` alone: the creative objects ride on `googleAdsConfig`, which
   * only the campaign-service create path builds, so with the cutover dark the legacy creator
   * discards them in silence. Separate from `briefCampaignsGoogleChannelsEnabled` because that one
   * additionally requires the Google-channels flag, and the window where the cutover owns the
   * create with that flag off is one where Demand Gen creative works.
   */
  protected readonly briefCampaignsGoogleCreativeEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditCreativeEnabled = signal<boolean | null>(null);
  /** Whether the Reddit section offers an image upload — `CampaignListResult.redditAssetUploadEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsRedditAssetUploadEnabled = signal<boolean | null>(null);
  /** Whether the Meta section offers an ad image — `CampaignListResult.metaCreativeEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaCreativeEnabled = signal<boolean | null>(null);
  /** Whether the Reddit section offers a conversion pixel override — `CampaignListResult.redditConversionPixelEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsRedditConversionPixelEnabled = signal<boolean | null>(null);
  /** Whether the Reddit section offers a conversion event — `CampaignListResult.redditConversionEventEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsRedditConversionEventEnabled = signal<boolean | null>(null);
  /** Whether the Meta section offers an image upload — `CampaignListResult.metaAssetUploadEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaAssetUploadEnabled = signal<boolean | null>(null);
  /** Whether the Google image slots offer the brief's stored-image library — `CampaignListResult.googleAssetUploadEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsGoogleAssetUploadEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers an image upload — `CampaignListResult.linkedInAssetUploadEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsLinkedInAssetUploadEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers removing targeting entries — `CampaignListResult.linkedInTargetingEditEnabled` (#5546), read and cleared like the capabilities above. */
  protected readonly briefCampaignsLinkedInTargetingEditEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section reads and may choose the create's ad account — `CampaignListResult.linkedInAccountSelectionEnabled` (#5809), read and cleared like the capabilities above. */
  protected readonly briefCampaignsLinkedInAccountSelectionEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers a daily cap — `CampaignListResult.linkedInDailyCapEnabled` (#5774), read and cleared like the capabilities above. */
  protected readonly briefCampaignsLinkedInDailyCapEnabled = signal<boolean | null>(null);
  /** Whether LinkedIn variants offer an ad name and description, and a call to action (#5764 rows 16–17), read and cleared like the cap. */
  protected readonly briefCampaignsLinkedInVariantCopyEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsLinkedInCallToActionEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers Text Ads (`CampaignListResult.linkedInTextAdsEnabled`, #5764 row 19). */
  protected readonly briefCampaignsLinkedInTextAdsEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers video ads (`CampaignListResult.linkedInVideoAdsEnabled`, #5764 row 18). */
  protected readonly briefCampaignsLinkedInVideoAdsEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers custom targeting (`CampaignListResult.linkedInTargetingEnabled`, #5764 rows 8–11). */
  protected readonly briefCampaignsLinkedInTargetingEnabled = signal<boolean | null>(null);
  /** Whether LinkedIn rows on Optimize offer **Change end date** (`CampaignListResult.linkedInScheduleUpdateEnabled`, #7462). */
  protected readonly briefCampaignsLinkedInScheduleUpdateEnabled = signal<boolean | null>(null);
  /** Whether Reddit rows on Optimize offer **Change end date** (`CampaignListResult.redditScheduleUpdateEnabled`, #7515). */
  protected readonly briefCampaignsRedditScheduleUpdateEnabled = signal<boolean | null>(null);
  /** Whether Google Ads rows on Optimize offer **Change end date** with a start date (`CampaignListResult.googleScheduleUpdateEnabled`, #7548). */
  protected readonly briefCampaignsGoogleScheduleUpdateEnabled = signal<boolean | null>(null);
  /** Whether Meta rows on Optimize offer **Change end date** (`CampaignListResult.metaScheduleUpdateEnabled`, #7952). */
  protected readonly briefCampaignsMetaScheduleUpdateEnabled = signal<boolean | null>(null);
  /** Whether Reddit rows on Optimize offer **Change targeting** (`CampaignListResult.redditTargetingUpdateEnabled`, #7525). */
  protected readonly briefCampaignsRedditTargetingUpdateEnabled = signal<boolean | null>(null);
  /** Whether Reddit rows on Optimize offer **Ad groups** (`CampaignListResult.redditEntityStatusEnabled`, #7524). */
  protected readonly briefCampaignsRedditEntityStatusEnabled = signal<boolean | null>(null);
  /** Whether ads in that panel offer **Change creative** (`CampaignListResult.redditAdCreativeUpdateEnabled`, #7566). */
  protected readonly briefCampaignsRedditAdCreativeUpdateEnabled = signal<boolean | null>(null);
  /** Whether Reddit rows' keyword-targeting panels on Optimize offer **Add keywords** (`CampaignListResult.redditKeywordAddEnabled`, #7495). */
  protected readonly briefCampaignsRedditKeywordAddEnabled = signal<boolean | null>(null);
  /** Whether Google Search rows on Optimize offer **Add keywords** (`CampaignListResult.googleKeywordAddEnabled`, G28, #7543). */
  protected readonly briefCampaignsGoogleKeywordAddEnabled = signal<boolean | null>(null);
  /** Whether Meta rows' ad sets on Optimize offer **Add ad** (`CampaignListResult.metaAdAddEnabled`, #7961). */
  protected readonly briefCampaignsMetaAdAddEnabled = signal<boolean | null>(null);
  /** Whether Google Ads rows on Optimize offer **Bid strategy** (`CampaignListResult.googleBidStrategyUpdateEnabled`, G27, #7572). */
  protected readonly briefCampaignsGoogleBidStrategyUpdateEnabled = signal<boolean | null>(null);
  /** Whether Google Search rows on Optimize offer **Negatives** (`CampaignListResult.googleNegativeKeywordRemoveEnabled`, G29, #7573). */
  protected readonly briefCampaignsGoogleNegativeKeywordRemoveEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers an objective and conversion tracking (`CampaignListResult.linkedInConversionsEnabled`, #5764 rows 2 and 4). */
  protected readonly briefCampaignsLinkedInConversionsEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers lead generation (`CampaignListResult.linkedInLeadGenEnabled`, campaign-service#664). */
  protected readonly briefCampaignsLinkedInLeadGenEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers carousel ads (`CampaignListResult.linkedInCarouselEnabled`, campaign-service#665). */
  protected readonly briefCampaignsLinkedInCarouselEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers document ads (`CampaignListResult.linkedInDocumentEnabled`, campaign-service#665). */
  protected readonly briefCampaignsLinkedInDocumentEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers boosting an existing post (`CampaignListResult.linkedInBoostEnabled`, campaign-service#673). */
  protected readonly briefCampaignsLinkedInBoostEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers a target cost (`CampaignListResult.linkedInTargetCostEnabled`, campaign-service#674). */
  protected readonly briefCampaignsLinkedInTargetCostEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers its delivery options (`CampaignListResult.linkedInDeliveryOptionsEnabled`, campaign-service#667). */
  protected readonly briefCampaignsLinkedInDeliveryOptionsEnabled = signal<boolean | null>(null);
  /** Whether a LinkedIn traffic create may take a manual bid (`CampaignListResult.linkedInTrafficManualBidEnabled`, campaign-service#676). */
  protected readonly briefCampaignsLinkedInTrafficManualBidEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn objective offers Engagement (`CampaignListResult.linkedInEngagementEnabled`, campaign-service#836). */
  protected readonly briefCampaignsLinkedInEngagementEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers permanent-location targeting (`CampaignListResult.linkedInLocationFacetEnabled`, campaign-service#837). */
  protected readonly briefCampaignsLinkedInLocationFacetEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn section offers the creative rotation (`CampaignListResult.linkedInCreativeRotationEnabled`, campaign-service#963). */
  protected readonly briefCampaignsLinkedInCreativeRotationEnabled = signal<boolean | null>(null);
  /** Whether the LinkedIn custom targeting offers age, gender and years of experience (`CampaignListResult.linkedInExtraTargetingFacetsEnabled`, campaign-service#975). */
  protected readonly briefCampaignsLinkedInExtraTargetingFacetsEnabled = signal<boolean | null>(null);
  /** Whether the Microsoft section offers an image upload — `CampaignListResult.microsoftAssetUploadEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMicrosoftAssetUploadEnabled = signal<boolean | null>(null);
  /** Whether the create flow offers the Bidding control (#3299) — `CampaignListResult.biddingEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsBiddingEnabled = signal<boolean | null>(null);
  /** Whether a Microsoft create carries the flight dates — `CampaignListResult.microsoftScheduleEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMicrosoftScheduleEnabled = signal<boolean | null>(null);
  /** Whether a Microsoft create carries the reviewed negatives (#7011) — `CampaignListResult.microsoftNegativeKeywordsEnabled`, read and cleared like the schedule. */
  protected readonly briefCampaignsMicrosoftNegativeKeywordsEnabled = signal<boolean | null>(null);
  /** Whether the create flow may offer X at all — `CampaignListResult.twitterCreateEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsTwitterCreateEnabled = signal<boolean | null>(null);
  /** Whether an X create carries its locations (#7015) — `CampaignListResult.twitterGeoTargetsEnabled`, read and cleared with `twitterCreateEnabled`. */
  protected readonly briefCampaignsTwitterGeoTargetsEnabled = signal<boolean | null>(null);
  /** Whether THIS caller can send X website conversions (#7021) — `CampaignListResult.twitterWebsiteConversions`, read and cleared with `twitterCreateEnabled`. */
  protected readonly briefCampaignsTwitterWebsiteConversions = signal<TwitterWebsiteConversionsState | null>(null);
  /** Whether a Meta create carries the Instagram id and EU DSA disclosures — `CampaignListResult.metaInstagramDsaEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaInstagramDsaEnabled = signal<boolean | null>(null);
  /** Meta audience targeting (#5905) — `CampaignListResult.metaAudienceTargetingEnabled`, and whether THIS caller may pick custom audiences (`metaCustomAudiencesEnabled`), read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaAudienceTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaCustomAudiencesEnabled = signal<boolean | null>(null);
  /** Whether THIS caller may pick Reddit custom audiences (#6108 row 1) — `CampaignListResult.redditCustomAudiencesEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsRedditCustomAudiencesEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditTargetingExclusionsEnabled` (#6108 row 3): whether a Reddit create may carry excluded communities and countries. */
  protected readonly briefCampaignsRedditTargetingExclusionsEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditSubCountryGeoEnabled` (#6108 row 7): whether a Reddit create may target regions, cities and DMAs. */
  protected readonly briefCampaignsRedditSubCountryGeoEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditBidStrategiesEnabled` (D11): whether a Reddit create may bid with a target cost or a cost cap. */
  protected readonly briefCampaignsRedditBidStrategiesEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditTargetingLookupEnabled` (D24): whether the Reddit location and interest boxes search Reddit. */
  protected readonly briefCampaignsRedditTargetingLookupEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleGeoTargetTypeEnabled` (#6557): whether a Google create may choose who its locations reach. */
  protected readonly briefCampaignsGoogleGeoTargetTypeEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleCountdownEnabled` (#7529): whether a Google Search create may add a countdown-to-the-event headline. */
  protected readonly briefCampaignsGoogleCountdownEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleDemandGenChannelsEnabled` (#7591): whether a Google Demand Gen create may choose its channels. */
  protected readonly briefCampaignsGoogleDemandGenChannelsEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleCombinedAudiencesEnabled` (#7603): whether a Google Display create may target combined audiences. */
  protected readonly briefCampaignsGoogleCombinedAudiencesEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleFrequencyCapEnabled` (#7531): whether a Google Display create may carry a frequency cap. */
  protected readonly briefCampaignsGoogleFrequencyCapEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleContentSuitabilityEnabled` (#7592): whether a Google Display or Demand Gen create may exclude content labels. */
  protected readonly briefCampaignsGoogleContentSuitabilityEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleTrackingEnabled` (#7571): whether a Google create may carry Advanced tracking. */
  protected readonly briefCampaignsGoogleTrackingEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleTotalBudgetEnabled` (#7574): whether a Google create may set a total budget for the flight. */
  protected readonly briefCampaignsGoogleTotalBudgetEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditDemographicsEnabled` (#6108 row 9): whether a Reddit create may target a gender, languages and a schedule. */
  protected readonly briefCampaignsRedditDemographicsEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditPlacementsEnabled`, `redditBudgetTypeEnabled` and `redditPixelListEnabled` (#6108 row 5): Reddit placements, devices and expansion; the budget type; the pixel list. */
  protected readonly briefCampaignsRedditPlacementsEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditBudgetTypeEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditPixelListEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditRetargetingAudienceCreateEnabled` (#7567): whether the Reddit audience picker offers "Create audience". */
  protected readonly briefCampaignsRedditRetargetingAudienceCreateEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditAllowCommentsEnabled`, `redditDisplayUrlEnabled` and `redditAttributionWindowEnabled` (#7477): the Reddit post options. */
  protected readonly briefCampaignsRedditAllowCommentsEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditDisplayUrlEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditAttributionWindowEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditEventTrackersEnabled` (D14) and `redditExcludedSubCountryGeoEnabled` (D12). */
  protected readonly briefCampaignsRedditEventTrackersEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditExcludedSubCountryGeoEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditNegativeKeywordsAtCreateEnabled` (cs#901), `redditAdGroupBudgetsEnabled` and `redditSpendCapEnabled` (cs#902). */
  protected readonly briefCampaignsRedditNegativeKeywordsEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditAdGroupBudgetsEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsRedditSpendCapEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditLeadGenerationEnabled` (#7563): whether the Reddit objective select offers Lead Generation. */
  protected readonly briefCampaignsRedditLeadGenerationEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditManualCpmCpvEnabled` (#7562, cs#943): manual CPM and CPV15 bids with per-ad-group budgets. */
  protected readonly briefCampaignsRedditManualCpmCpvEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditAdPerVariantEnabled` (#6108 row 6): whether the Reddit variants' headlines are editable, one ad each. */
  protected readonly briefCampaignsRedditAdPerVariantEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditTargetingResolutionEnabled` (#6108 row 4): whether the Reddit subreddits and interests are editable. */
  protected readonly briefCampaignsRedditTargetingResolutionEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditVideoEnabled` (#6108 row 8): whether a Reddit create may author a video post from stored assets. */
  protected readonly briefCampaignsRedditVideoEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.redditCarouselEnabled` (#7481): whether a Reddit create may author a carousel post; `null` until answered. */
  protected readonly briefCampaignsRedditCarouselEnabled = signal<boolean | null>(null);
  /** The Meta call to action, conversion event and optimization goal (#5934), one capability each, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaCallToActionEnabled = signal<boolean | null>(null);
  /** Meta lead forms (#5940) — `CampaignListResult.metaLeadFormsEnabled`: whether THIS caller may create a lead ad. */
  protected readonly briefCampaignsMetaLeadFormsEnabled = signal<boolean | null>(null);
  /** Whether the Meta section offers carousel ads (`CampaignListResult.metaCarouselEnabled`, #6331). */
  protected readonly briefCampaignsMetaCarouselEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.metaCarouselCardLinksEnabled`. */
  protected readonly briefCampaignsMetaCarouselCardLinksEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.metaCarouselVideoEnabled`. */
  protected readonly briefCampaignsMetaCarouselVideoEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.metaLeadFormMediaEnabled`. */
  protected readonly briefCampaignsMetaLeadFormMediaEnabled = signal<boolean | null>(null);
  /** The Meta pixel list and each Meta create control (`MetaCreateControlKey`), read and cleared together (`metaCreateCapabilities`). */
  protected readonly briefCampaignsMetaCreateCapabilities = signal<MetaCreateCapabilities>(metaCreateCapabilities(null));
  /** Whether the Meta section offers video ads (`CampaignListResult.metaVideoEnabled`, #6332). */
  protected readonly briefCampaignsMetaVideoEnabled = signal<boolean | null>(null);
  /** Whether it offers them a chosen thumbnail (`CampaignListResult.metaVideoThumbnailEnabled`, #8099). */
  protected readonly briefCampaignsMetaVideoThumbnailEnabled = signal<boolean | null>(null);
  /** Meta interests, behaviors with job titles, languages (#5904 row 4), and regions with cities (row 6): deployment-wide answers, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaInterestTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaBehaviorTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaLocaleTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaRegionTargetingEnabled = signal<boolean | null>(null);
  /** The Meta ad schedule and frequency cap (#5904 row 5): deployment-wide answers, read and cleared like the capabilities above. */
  protected readonly briefCampaignsMetaAdScheduleEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaFrequencyCapEnabled = signal<boolean | null>(null);
  /** Whether this deployment sends Meta devices and operating systems (#5904 row 6), one flag each; `null` while unanswered. */
  protected readonly briefCampaignsMetaDeviceTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaOsTargetingEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaConversionEventEnabled = signal<boolean | null>(null);
  protected readonly briefCampaignsMetaOptimizationGoalEnabled = signal<boolean | null>(null);
  /** Whether this deployment sends Meta's other optimization goals (#8094); `null` while unanswered. */
  protected readonly briefCampaignsMetaMoreOptimizationGoalsEnabled = signal<boolean | null>(null);
  /** Whether this deployment sends a conversion event on Leads, a Meta website leads campaign (#8095); `null` while unanswered. */
  protected readonly briefCampaignsMetaWebsiteLeadsEnabled = signal<boolean | null>(null);
  /** Whether this deployment sends the Meta attribution setting (#7590); `null` while unanswered. */
  protected readonly briefCampaignsMetaAttributionSettingEnabled = signal<boolean | null>(null);
  /** Whether the Implement tab searches Google's geo target table — `CampaignListResult.googleGeoSearchEnabled`, read and cleared like the capabilities above. */
  protected readonly briefCampaignsGoogleGeoSearchEnabled = signal<boolean | null>(null);

  /**
   * `CampaignListResult.multiCampaignPlatforms` (#4983, "ss-3"): where "create another campaign" is
   * offered. Read and cleared like the capabilities above; absent from an older BFF reads as `[]`.
   */
  protected readonly briefCampaignsMultiCampaignPlatforms = signal<string[] | null>(null);
  /**
   * Whether THIS caller may send Google audience segments — `CampaignListResult.googleAudienceSegmentsEnabled`,
   * read and cleared like the capabilities above. Per caller, not per deployment: `global_marketing_ops` on the project.
   */
  protected readonly briefCampaignsGoogleAudienceSegmentsEnabled = signal<boolean | null>(null);
  /**
   * Whether THIS caller may read the conversion-action picker's list —
   * `CampaignListResult.googleConversionActionsEnabled`, read and cleared like the capabilities
   * above. Per caller, not per deployment: `global_marketing_ops` on the project. Absent from an older
   * BFF reads as `null`.
   */
  protected readonly briefCampaignsGoogleConversionActionsEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleDemandGenAudienceEnabled` (#5244), read and cleared like the conversion-action answer above. */
  protected readonly briefCampaignsGoogleDemandGenAudienceEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googleDisplayAudiencesEnabled` (#5262), read and cleared like the Demand Gen audience answer above. */
  protected readonly briefCampaignsGoogleDisplayAudiencesEnabled = signal<boolean | null>(null);
  /** `CampaignListResult.googlePerformanceMaxAudienceSignalEnabled` (#5262), read and cleared like the Demand Gen audience answer above. */
  protected readonly briefCampaignsGooglePerformanceMaxAudienceSignalEnabled = signal<boolean | null>(null);
  /**
   * Where `loadCreateCapabilitiesFor`'s read stands, so the Implementation tab can tell "still
   * checking" from "the check failed" while any capability it set is still `null`. ONE read fills
   * `briefCampaignsBiddingEnabled`, `briefCampaignsGoogleCreativeEnabled` and the rest, so this is
   * their shared state: the tab reports on a Manual choice it cannot send (#3299) and on generated
   * callouts and sitelinks it cannot send, both from this signal.
   *
   * `pending` ONLY while a read is in flight: every path that clears a capability without starting
   * a read leaves `unknown`, which the tab answers with a Retry.
   */
  protected readonly briefCampaignsCapabilityRead = signal<CampaignCapabilityReadState>('unknown');

  /**
   * Generation counter for the campaign-list read — the same mechanism as `emailSearchGeneration`,
   * reused rather than reinvented.
   *
   * A foundation switch does not re-create this component (see `activeFoundationSlug`), so a list
   * request dispatched for foundation A resolves after the user has moved to B and would write A's
   * campaigns into B's panel. Clearing the signals on switch cannot stop that on its own: the
   * response lands afterwards and overwrites the cleared state. Bumping this is what makes the
   * clears stick — a response whose generation no longer matches writes nothing.
   */
  private briefCampaignsGeneration = 0;

  /**
   * Guards a late email-metrics response against a context that has since changed.
   *
   * Same hazard and same remedy as `briefCampaignsGeneration`: a read dispatched for one
   * (foundation, brief) can resolve AFTER a switch, and its `next` would write the previous
   * foundation's sends into a panel now labelled with the new one. Clearing the signals is not
   * enough on its own — the clear happens first and the stale write lands after it.
   */
  private emailMetricsGeneration = 0;

  /**
   * Generation counter for the create-time capability read — its OWN, deliberately.
   *
   * Two wrong versions preceded this one, and both were reachable. Sharing
   * `briefCampaignsGeneration` fails because `loadBriefCampaigns` increments it, so an ordinary
   * Optimize visit discarded an in-flight capability response. Guarding on the foundation alone
   * fails the other way: it drops no valid response but imposes no ORDER, so two Implementation
   * entries within one foundation can land out of order and an older failure can wipe a newer
   * success back to `null`.
   *
   * Ordered by ANSWER, not by dispatch, and shared by every writer of the capability.
   *
   * Dispatch order is the obvious rule and it is wrong here, because the two readers race in both
   * directions. `loadCreateCapabilitiesFor` can answer while an Optimize list is still open, and
   * `loadBriefCampaigns` can answer while a capability read is still open — "last dispatched
   * wins" drops a good answer in whichever direction happens to lose, which is how the first two
   * versions of this guard each broke one case while fixing the other.
   *
   * What both cases actually want is the same invariant: a SUCCESS is authoritative from the
   * moment it lands, and nothing older may overwrite it — least of all a failure, which has
   * established nothing. So this is stamped when an answer is WRITTEN, and a writer defers to it
   * if another answer has landed since it dispatched.
   *
   * It does NOT cover a foundation switch: that clears the capability but dispatches nothing, so
   * it never bumps this. The two readers reject the previous foundation's response by different
   * means, and both are load-bearing: `loadCreateCapabilitiesFor` compares the slug it dispatched
   * against the active one, while `loadBriefCampaigns` relies on the switch handler incrementing
   * `briefCampaignsGeneration`, which its own `isCurrent` checks. Stated apart from the ordering
   * above so neither is removed on the strength of the other.
   */
  private capabilityGeneration = 0;

  /**
   * Whether the server has told us the brief-persistence cutover is on.
   *
   * Starts false meaning UNKNOWN, not off, and only a response can change it: the flag is an
   * environment variable read inside the Express handler, and this application has no channel
   * that would let the browser learn a server flag before making a request. `persistBrief`
   * therefore withholds the in-flight banner until the first response, so a dark cutover renders
   * nothing rather than a spinner. Deliberately NOT reset by `resetToPlanning` — the flag belongs
   * to the deployment, not to the brief being edited, and re-hiding the banner for every
   * subsequent save would reintroduce the flicker one brief at a time.
   */
  private readonly briefPersistenceEnabled = signal(false);

  /**
   * The Email side's approved brief. Separate from `briefOutput` for the same reason the tab
   * signals are separate: both containers stay mounted, so one shared signal would let a brief
   * approved under Paid Marketing appear in Email's Implement tab after a round-trip.
   */
  protected readonly emailBriefOutput = signal<CampaignBriefOutput | null>(null);

  /**
   * The HubSpot marketing emails a user can clone as the template for this send.
   *
   * `null` means NOT SEARCHED, which is distinct from `[]` (searched, portal returned nothing)
   * for the same reason it is on the campaign list: an empty array asserts the portal has no
   * matching templates, and only a completed search can support that claim. A failed search must
   * not be rendered as an empty portal.
   */
  protected readonly emailTemplates = signal<HubSpotMarketingEmail[] | null>(null);
  protected readonly emailTemplateQuery = signal('');
  /**
   * The query the CURRENT results were fetched for, as opposed to `emailTemplateQuery`, which is
   * the draft in the input and changes on every keystroke.
   *
   * The empty state names a query, and naming the draft made it a claim about a search that never
   * ran: typing "beta" after an "alpha" search relabelled alpha's results as
   * `No templates match "beta"` before any beta request existed.
   */
  protected readonly emailTemplateSubmittedQuery = signal('');

  /**
   * The event's brand and edition, which the picker searches with before anyone types.
   *
   * The LF portal holds every brand's email -- newsletters, education promos, surveys, dozens of
   * events -- and an unfiltered listing is its newest 500 rows, roughly a week of mixed mail. The
   * clone decides the send's sender, subscription type and office location, so an event email
   * should be offered its own brand's templates and nothing else: "KubeCon + CloudNativeCon North
   * America 2026" searches `kubecon` OR `cloudnativecon` across the whole scan range instead.
   *
   * Only an EVENT email has one. A survey picks its template automatically and a newsletter clones
   * the issue chosen on the Plan tab, so neither shows this picker. Null also when the brief names
   * no usable brand; the picker then lists the portal exactly as it did before.
   */
  protected readonly emailTemplateScope = computed<CampaignEmailTemplateScope | null>(() =>
    this.isSurvey() || this.isNewsletter() ? null : deriveEmailTemplateScope(this.emailBriefOutput()?.eventDetails)
  );

  /** Whether the list on screen came from the scoped search, as opposed to a typed query or "Show all". */
  protected readonly emailTemplatesScoped = signal(false);

  /** The operator asked for every template rather than the event's brand: the scope is skipped until they return to it. */
  protected readonly emailTemplatesShowAll = signal(false);

  /**
   * The scoped search found nothing that can be cloned (or failed), so the unfiltered listing was
   * loaded instead. Said on screen, so an operator does not read the portal's mixed list as the
   * brand's templates.
   */
  protected readonly emailTemplatesScopeFellBack = signal(false);

  /**
   * How many of the scoped search's rows were hidden as not clone sources: automated workflow
   * emails, the B half of an A/B pair, this app's own staged drafts, tests, newsletters and draft
   * copies. Counted rather than silently dropped, so the operator knows they exist.
   */
  protected readonly emailTemplatesHiddenCount = signal(0);

  /**
   * Each scoped row's place relative to the event: this edition, or another edition of the brand.
   * Empty when the list is not scoped. A Record rather than a Map so the template can index it.
   */
  protected readonly emailTemplateFitById = computed<Readonly<Record<string, CampaignEmailTemplateFit>>>(() => {
    const scope = this.emailTemplateScope();
    const templates = this.emailTemplates();
    if (!this.emailTemplatesScoped() || scope === null || templates === null) {
      return {};
    }
    const fits: Record<string, CampaignEmailTemplateFit> = {};
    for (const template of templates) {
      fits[template.id] = classifyEmailTemplate(template, scope);
    }
    return fits;
  });

  /** How many scoped rows belong to this edition, for the line above the list. */
  protected readonly emailTemplateThisEditionCount = computed<number>(
    () => Object.values(this.emailTemplateFitById()).filter((fit) => fit === 'this-edition').length
  );

  /** How many scoped rows belong to the brand's OTHER editions. */
  protected readonly emailTemplateOtherEditionCount = computed<number>(
    () => Object.values(this.emailTemplateFitById()).filter((fit) => fit === 'other-edition').length
  );

  /**
   * Whether the scoped list also shows the brand's other editions. Off for every new scoped search:
   * the operator wants this event's own templates, and last year's or another region's are one
   * click away instead of making up most of the list (live: 96 of 114 KubeCon rows were other
   * editions for a Europe 2028 brief).
   */
  protected readonly emailTemplatesShowOtherEditions = signal(false);

  /**
   * Whether other editions are held back right now: only while this edition HAS templates, since
   * hiding the rest of a brand with none of its own would leave an empty picker.
   */
  protected readonly emailTemplatesHidingOtherEditions = computed<boolean>(
    () =>
      this.emailTemplatesScoped() &&
      !this.emailTemplatesShowOtherEditions() &&
      this.emailTemplateThisEditionCount() > 0 &&
      this.emailTemplateOtherEditionCount() > 0
  );

  /**
   * The scope the in-flight or current search was dispatched with, as a comparable key ('' when
   * unscoped). Captured at dispatch, so a handoff for a DIFFERENT event is not mistaken for the
   * search already on the wire.
   */
  private emailSearchScopeKey = '';

  /**
   * The brief and stage the email copy was last generated for AUTOMATICALLY, so arriving at
   * Implement again does not redraft over the operator's review. See `generateEmailCopyOnArrival`.
   */
  private emailCopyAutoGeneratedFor = '';

  /**
   * The foundation, brand and template the previous issue's images were last read for, as a
   * comparable key. A read for the same key (a retry) keeps what is on screen while it runs; any
   * other clears it first. Reset with the brief. See `prepareNewsletterAudience`.
   */
  private newsletterImagesReadFor = '';

  /**
   * What a screen reader announces about the template search.
   *
   * A computed feeding a PERSISTENT region, matching the pattern in implementation-tab: an
   * aria-live element inserted with its text already present is not reliably announced, so
   * the region must exist first and then have its CONTENTS change. Search progress and
   * results were previously silent — the picker rendered them visually only.
   */
  protected readonly emailTemplatesAnnouncement = computed<string>(() => {
    if (this.emailTemplatesLoading()) return 'Searching templates';
    // The error case is deliberately ABSENT, matching briefPersistenceAnnouncement: the visible
    // error node already carries role="alert", so returning the same string here would announce
    // the failure twice.
    if (this.emailTemplatesError()) return '';
    // The SAME computed the visible node renders, not a second copy of the sentence: the two
    // drifted once already, and an announcement that names no project while the text on screen
    // names one describes a different failure to a screen-reader user than to a sighted one.
    if (this.emailChannelEnabled() === false) return this.emailNotConnectedMessage();
    const templates = this.emailTemplates();
    if (templates === null) return '';
    if (templates.length === 0) {
      const q = this.emailTemplateSubmittedQuery();
      // Quoted to match the visible copy character-for-character. Without the delimiters the
      // query dissolves into the sentence it sits in: a search for "no templates" announced as
      // "No templates match no templates." Sighted users get the boundary from the quote marks;
      // this is the only place the two texts said different things.
      return q ? `No templates match “${q}”.` : 'This portal has no marketing emails yet.';
    }
    // A scoped list names its brand, so the count is not heard as the portal's whole template set.
    const scope = this.emailTemplatesScoped() ? this.emailTemplateScope() : null;
    const count = scope
      ? `${templates.length} ${scope.label} template${templates.length === 1 ? '' : 's'} found, ${this.emailTemplateThisEditionCount()} from this edition.`
      : `${templates.length} template${templates.length === 1 ? '' : 's'} found.`;
    // The truncation cue must carry over, for the same reason the sibling appends its reload
    // instruction: announcing the count alone gives the reassurance without the instruction, and
    // the instruction is the part a screen-reader user cannot recover on their own — nothing else
    // says the list may be partial.
    //
    // "MAY be", not "is": `possiblyTruncated` records when the 500 cap MIGHT have bitten, and a
    // portal holding exactly 500 emails sets the same flag on a complete listing — the shared
    // interface says a capped 500 is byte-identical to a complete one. Asserting a partial list
    // as fact would send someone hunting for a template that does not exist.
    // The render cap must carry over for the same reason the truncation cue does: a
    // screen-reader user hears "4000 templates found" and then reaches the 100th button with no
    // way to discover that the rest were never drawn. Stated as fact — unlike the truncation
    // hedge below, both numbers here are known exactly.
    const capped = this.emailTemplatesRenderCapped() ? ` ${this.emailTemplatesRenderCapMessage()}` : '';
    return this.emailTemplatesTruncated() ? `${count}${capped} This may be a partial list. Search to narrow it.` : `${count}${capped}`;
  });
  protected readonly emailTemplatesLoading = signal(false);
  /**
   * Monotonic id for the in-flight template search.
   *
   * Not a signal: nothing renders it, and it must be readable synchronously inside a subscribe
   * callback to decide whether that response is still the current one. A plain counter is the
   * whole mechanism — a response whose generation no longer matches writes nothing.
   */
  private emailSearchGeneration = 0;
  protected readonly emailTemplatesError = signal<string | null>(null);

  /**
   * Whether the listing may have been cut off by the service's unfiltered cap.
   *
   * Only ever true for an EMPTY, unscoped query, where a complete portal listing and a truncated
   * first screen are indistinguishable on the wire. A filtered or brand-scoped search reads the
   * newest ~2,000 emails and fails rather than answer "none" when it reaches that bound without
   * a match, so this stays false there: "search to narrow it" would not help, because a narrower
   * query reads the same emails.
   */
  protected readonly emailTemplatesTruncated = signal(false);

  /**
   * The template auto-derived from HubSpot for this event, if one was confident enough to offer.
   *
   * A SUGGESTION, never a selection (#2057). The row is marked "Suggested" in the picker and
   * nothing more: `selectedEmailTemplateId` is written only by an operator's click, so staging stays
   * blocked until someone has chosen. Empty means no template scored above
   * `EVENT_TEMPLATE_SUGGESTION_MIN_SCORE` and the picker behaves exactly as it did before -- which
   * is the honest outcome for a portal whose templates do not name their event.
   */
  protected readonly emailTemplateSuggestionId = signal<string>('');

  /**
   * The selected template's ROW, retained so it can be rendered even when the current search does
   * not return it.
   *
   * `emailTemplatesRendered` splices the selected row back in when ranking pushes it past the
   * cap, but it looked the row up in the CURRENT results -- so a narrowed search that excluded it
   * left nothing to splice. The selection survived as an id, invisible, and still stageable.
   */
  private readonly selectedEmailTemplateRow = signal<HubSpotMarketingEmail | null>(null);

  /** Which event terms the suggested template matched on, so the operator can judge it themselves. */
  protected readonly emailTemplateSuggestionTerms = signal<readonly string[]>([]);

  /**
   * The matched terms as one display string.
   *
   * A `computed` rather than `.join()` in the template: the checklist allows only signal reads,
   * computed values and pipes there, and a `join` in an interpolation re-runs on every
   * change-detection pass over an array that changes only when a search answers.
   */
  protected readonly emailTemplateSuggestionTermsLabel = computed<string>(() => this.emailTemplateSuggestionTerms().join(', '));

  /**
   * Screen-reader announcement for the suggestion.
   *
   * The banner is a plain `<p>` inserted when the suggestion lands, and a newly inserted element
   * is not reliably announced -- so a screen-reader user could miss that one row is recommended.
   * Routed through the picker's existing live region, which is already mounted and only has its
   * CONTENTS change.
   */
  /**
   * The live region's whole text, joined with a separating space.
   *
   * Concatenating the two computeds directly in the template ran them together --
   * "…37 found.Suggested template for this event: …" -- which a screen reader announces as one
   * word. Joined here rather than by adding a space to either source, so neither ends with a
   * dangling space when it is the only one present.
   */
  protected readonly emailTemplatesLiveAnnouncement = computed<string>(() =>
    [this.emailTemplatesAnnouncement(), this.emailTemplateSuggestionAnnouncement()].filter((part) => part !== '').join(' ')
  );

  protected readonly emailTemplateSuggestionAnnouncement = computed<string>(() => {
    // Silent once the operator has chosen, matching the banner. A recommendation is help BEFORE a
    // decision; repeating it afterwards argues with a choice already made, and for a screen-reader
    // user the live region is the only voice in the room.
    const id = this.emailTemplateSuggestionId();
    if (id === '' || this.selectedEmailTemplateId() !== '') {
      return '';
    }
    // A template can carry a subject and no name -- it is matched on either -- and announcing an
    // empty string reads as "Suggested template for this event: . Select", which tells a
    // screen-reader user nothing about what is recommended. Fall back to the subject, then to a
    // neutral phrase rather than a blank.
    const template = this.emailTemplates()?.find((t) => t.id === id);
    const name = (template?.name ?? '').trim() || (template?.subject ?? '').trim() || 'an untitled template';
    const terms = this.emailTemplateSuggestionTermsLabel();
    const matched = terms === '' ? '' : `, matched on ${terms}`;
    return `Suggested template for this event: ${name}${matched}. Nothing is selected until you choose a template.`;
  });

  /**
   * The rows the picker actually DRAWS — the first `HUBSPOT_TEMPLATE_RENDER_LIMIT` of them.
   *
   * A computed rather than a slice in the template: `frontend-checklist.md` §4 allows only signal
   * reads, computed values and pipes in a template, and `templates.slice(...)` there would be a
   * method call re-run on every change-detection pass.
   *
   * The full list is NOT discarded — `emailTemplates` still holds every row, which is what
   * `emailTemplateRenderTotal` reports. Capping the render without saying so would present a cut
   * list as a complete one; `emailTemplatesRenderCapped` drives the copy that says otherwise.
   */
  protected readonly emailTemplatesRendered = computed<HubSpotMarketingEmail[]>(() => {
    const templates = this.emailTemplates();
    if (templates === null) return [];
    // RANK BEFORE SLICING. The cap keeps the first N rows, so ranking afterwards could only
    // reorder what survived -- a matching template past the cap would be cut before it could rise,
    // which is exactly the template the operator was looking for.
    const rankedAll = this.rankTemplatesForSelectedType(templates);
    // While other editions are held back, only this edition's rows are drawn. Pinned rows below are
    // still looked up in the FULL ranking, so a selection or suggestion from another edition stays
    // on screen rather than vanishing behind the filter.
    const fits = this.emailTemplateFitById();
    const ranked = this.emailTemplatesHidingOtherEditions() ? rankedAll.filter((t) => fits[t.id] === 'this-edition') : rankedAll;
    const drawn = ranked.slice(0, HUBSPOT_TEMPLATE_RENDER_LIMIT);

    // Two rows are always DRAWN, whatever the ranking or the cap does to them:
    //
    //   - The SELECTED row. A type change reranks the list under a choice the operator already
    //     made, and a narrowed search can return a set that does not contain it at all (then the
    //     retained row is the only copy). Either way `canStageEmail` reads the id, not the list, so
    //     a hidden selection is still stageable -- the operator would clone a template they can no
    //     longer see or change.
    //   - The SUGGESTED row. Ranking and the suggestion agree on the event half but not the type
    //     half, and a tie falls to the server's original order, so the suggestion can rank past the
    //     cap (reproduced with 150 rows matching three GENERIC event words, which rank but never
    //     justify a suggestion, against the one row carrying the decisive term). The banner
    //     points the operator at a "Suggested" badge; a badge on a row nobody can see is a
    //     recommendation that cannot be accepted.
    //
    // A missing row is APPENDED, not promoted to index 0: the first row is meant to be the best
    // match, and a pinned row has not earned the top. The cap holds -- unpinned rows are dropped
    // from the end to make room, and the retained selection is not re-ranked because it did not
    // match this search. The selection goes last so it keeps the slot it has always had.
    const pinned: HubSpotMarketingEmail[] = [];
    const selectedId = this.selectedEmailTemplateId();
    const suggestedId = this.emailTemplateSuggestionId();
    if (suggestedId !== '' && suggestedId !== selectedId) {
      const suggested = rankedAll.find((t) => t.id === suggestedId);
      if (suggested) pinned.push(suggested);
    }
    if (selectedId !== '') {
      const selected = rankedAll.find((t) => t.id === selectedId) ?? this.selectedEmailTemplateRow();
      if (selected) pinned.push(selected);
    }
    const missing = pinned.filter((row) => !drawn.some((t) => t.id === row.id));
    if (missing.length === 0) {
      return drawn;
    }
    const pinnedIds = new Set(pinned.map((row) => row.id));
    let unpinnedRoom = HUBSPOT_TEMPLATE_RENDER_LIMIT - pinned.length;
    const kept = drawn.filter((t) => {
      if (pinnedIds.has(t.id)) return true;
      unpinnedRoom--;
      return unpinnedRoom >= 0;
    });
    return [...kept, ...missing];
  });

  /** How many rows the search returned, as opposed to how many are drawn. */
  protected readonly emailTemplateRenderTotal = computed<number>(() =>
    // While other editions are held back, the list being capped is this edition's, not the brand's.
    this.emailTemplatesHidingOtherEditions() ? this.emailTemplateThisEditionCount() : (this.emailTemplates()?.length ?? 0)
  );

  /** Whether the render cap actually bit — i.e. rows were fetched that are not on screen. */
  protected readonly emailTemplatesRenderCapped = computed<boolean>(() => this.emailTemplateRenderTotal() > HUBSPOT_TEMPLATE_RENDER_LIMIT);

  /**
   * The "showing N of M" line.
   *
   * NOT "the first N of M": when a selected template ranks past the cap it is spliced into the
   * last drawn slot, so the rows on screen are the first N-1 ranked plus that one. The count and
   * the total stay exact either way — only "first" would have been false, and false in precisely
   * the case the splice exists for.
   *
   * States the cap as FACT, unlike the `possiblyTruncated` banner beside it, which says "may be"
   * because a capped 500 and a complete 500 are indistinguishable upstream. Here both numbers are
   * known exactly — the list in hand was measured before slicing — so hedging would understate a
   * certainty. The two are independent and can both show: an unfiltered search can be cut
   * upstream at 500 AND cut again here at the render limit.
   */
  protected readonly emailTemplatesRenderCapMessage = computed<string>(() =>
    this.emailTemplatesRenderCapped()
      ? // "Showing N of M", not "the FIRST N of M". When a selected template ranks past the cap it
        // is spliced into the LAST slot, so the drawn rows are the first N-1 plus that row -- and the
        // stronger claim would be false in exactly the case the splice exists for. The count and
        // the total are both still true; only the word "first" was not.
        `Showing ${HUBSPOT_TEMPLATE_RENDER_LIMIT} of ${this.emailTemplateRenderTotal()}. Search to narrow the list.`
      : ''
  );

  /**
   * The brief's built send audience — the prerequisite email dispatch cannot run without.
   *
   * Held separately from the copy because they are independent: an operator can compose the
   * audience on the Audience tab before writing the email or after, and regenerating copy must
   * not discard an attached audience (composing again mints a second HubSpot contact list).
   */
  protected readonly emailAudience = signal<CampaignAudience | null>(null);

  /**
   * Where the audience on screen came from. PRESENTATION ONLY.
   *
   * Nothing branches on it and nothing may start to: both origins produce the same
   * `CampaignAudience` row, dispatch treats them identically, and a behavioural branch here would
   * be a second, weaker copy of `status`. It exists so the card can distinguish a list composed
   * in this session from one read back on load — the one thing the row itself cannot tell us.
   *
   * Not recovered by parsing `inclusionSummary`. That string is operator-facing prose whose
   * wording upstream is free to change, so reading provenance out of it would turn a copy edit
   * into a UI defect.
   */
  protected readonly emailAudienceOrigin = signal<'composed' | 'restored' | null>(null);
  /**
   * The brief's existing audience could not be READ back, as distinct from it having none.
   *
   * Null `emailAudience` means both things, and only one of them is safe to compose on top of.
   * An outage that hid an existing audience let the operator create a SECOND HubSpot master
   * list for the same brief -- irreversible, not idempotent, and real work to unpick.
   *
   * Cleared by a read that actually answered, or by a compose that recorded an audience (which makes
   * it known) -- never by a retry that failed the same way.
   */
  protected readonly emailAudienceReadFailed = signal<boolean>(false);
  /**
   * A read of the brief's existing audience is IN FLIGHT.
   *
   * The same unknown as a failed read, for as long as the request takes: `emailAudience` is null
   * until the reply lands, and the restore opens the Audience tab before it does. On a slow read the
   * operator could compose or attach on top of an audience that was about to be revealed.
   */
  protected readonly emailAudienceReadPending = signal<boolean>(false);
  /**
   * The saved-audience lookup is OFF in this environment (`enabled: false`), as distinct from a
   * read that failed. Both leave the audience unverified and both block writes, but only a failure
   * is worth retrying -- the flag gives the same answer every time.
   */
  protected readonly emailAudienceReadUnavailable = signal<boolean>(false);
  /**
   * Bumped by every reset of the brief-derived state. The Audience tab stamps it onto an
   * unattached-compose event, so a brief-less reply that lands after a reset can be recognised.
   */
  protected readonly emailAudienceScope = signal(0);
  /**
   * The warm-up persist that resolves this send's brief id is IN FLIGHT.
   *
   * Until it lands the brief's audience is unknown in the same way a pending read is: a re-proceed
   * resolves the SAME brief, whose audience is read back only once the id arrives. Composing in
   * that window raced the read -- a brief-less compose finished unattached while the read wrote
   * the earlier master onto `emailAudience`, unblocking staging for a list the operator had just
   * replaced. The Audience tab sees it as part of `audienceReadPending`.
   */
  protected readonly emailBriefResolving = signal(false);
  /**
   * The event the email brief is for, as the Audience tab tells events apart: slug, then name, then
   * registration URL. See the tab's `eventKey`.
   */
  protected readonly emailEventKey = computed(() => {
    const details = this.emailBriefOutput()?.eventDetails;
    return (details?.slug || details?.name || details?.registrationUrl || '').trim().toLowerCase();
  });
  /** The Audience tab is writing this brief's send audience. See its `audienceWriteInFlight`. */
  protected readonly emailAudienceWriteInFlight = signal(false);
  /**
   * How the last Audience-tab warm-up save ended when it produced no usable id: the brief was
   * saved but not approved, the save failed outright, or a brief this session does not own
   * already exists. `'none'` otherwise. Cleared with the id. Only ever `'none'`, `'unapproved'`,
   * `'failed'` or `'unopened'`.
   */
  private readonly emailBriefSaveOutcome = signal<AudienceBriefState>('none');
  /** The conflict-specific recovery for a failed warm-up save, shown by the Audience tab; '' otherwise. */
  protected readonly emailBriefSaveMessage = signal('');
  /**
   * Why the Audience tab has (or has no) brief to attach to. An empty `emailBriefId` used to read
   * as "save the plan first" in every case, though the tab saves it itself on open -- so the real
   * cause is a save still running, a save that failed, or a brief that is not approved.
   */
  protected readonly emailBriefState = computed<AudienceBriefState>(() => {
    if (this.emailBriefId() !== '') {
      return 'ready';
    }
    if (this.emailBriefResolving()) {
      return 'resolving';
    }
    return this.emailBriefSaveOutcome();
  });
  /**
   * The brief id the last audience read was for, so the Audience tab's retry re-reads THAT brief.
   *
   * Not `emailBriefId`: a restore deliberately leaves that empty for an unapproved brief (see
   * `onRestoreSavedEmailBrief`), and those are the briefs this read exists for.
   */
  private emailAudienceReadBriefId = '';

  /**
   * A master list that exists in HubSpot and is attached to NOTHING.
   *
   * Set by the two compose outcomes that leave the operator in that position — no brief id was
   * available, or the attach itself failed — and it is the only state in this component that
   * describes platform state the app cannot fix on the operator's behalf. Held as the list itself
   * so the warning can name it and link to it; cleared only when an audience actually attaches.
   */
  protected readonly emailAudienceUnattached = computed<AudienceComposedList | null>(() => {
    const scopes = this.unattachedByScope();
    const project = this.activeFoundationSlug();
    // Falls back to the brief-less entry. A compose run before the plan was saved is filed under no
    // brief, and the save that follows fills `emailBriefId` -- so looking up the live id alone hid
    // the warning while the list was still unattached. The brief-less entry belongs to this
    // session of the send: every reset drops it (see `forgetUnattached`).
    return scopes.get(this.unattachedScopeKey(project, this.emailBriefId())) ?? scopes.get(this.unattachedScopeKey(project, '')) ?? null;
  });
  /**
   * Every unattached master, by the project and brief its compose was dispatched for. See
   * `onAudienceComposeUnattached`. `emailAudienceUnattached` is the entry for what is on screen.
   */
  private readonly unattachedByScope = signal<ReadonlyMap<string, AudienceComposedList>>(new Map());

  /**
   * The operator chose to write the email WITHOUT an audience.
   *
   * Presentation only, and deliberately not a permission: nothing reads it to decide whether
   * anything may run. Skipping is already possible by clicking the Implement tab, so a flag
   * that gated behaviour would invent a restriction the tablist does not have. What it buys is
   * honesty on the other side: the Implement tab can say "you skipped this" and offer the way
   * back, instead of reporting a missing audience as though something had gone wrong.
   *
   * Cleared the moment an audience attaches -- the skip is then a fact about a decision that
   * was reversed, and repeating it would contradict the card sitting right above it.
   */
  protected readonly emailAudienceSkipped = signal<boolean>(false);

  /** Shared so the three email blocks that need a brief cannot drift apart. */
  protected readonly briefRequiredHint = EMAIL_BRIEF_REQUIRED_HINT;

  /**
   * The brief id the email side has established, if any.
   *
   * Email skips brief persistence on the Plan tab, so unlike the paid side there is no
   * `briefPersistence().briefId` to read. Staging persists on demand and records the id here so a
   * subsequent audience build — which is brief-scoped upstream — has one without persisting twice.
   */
  protected readonly emailBriefId = signal<string>('');

  /**
   * The email type the operator is writing.
   *
   * Held as the TYPE id rather than the stage, because several types share a stage and the
   * operator picked a type -- storing the stage would lose which one they chose, and a reload
   * would show a different label than they selected.
   */
  protected readonly selectedEmailTypeId = signal<string>(DEFAULT_CAMPAIGN_EMAIL_TYPE_ID);

  /**
   * The type list for the ACTIVE send surface.
   *
   * One picker, two vocabularies. Upstream keys a brief on `(project, slug, delivery, stage)` and
   * refuses a cross-surface pair, so offering the event stages on the survey surface would offer a
   * choice the server rejects.
   */
  protected readonly sendTypes = computed<readonly CampaignEmailTypeOption[] | readonly CampaignSurveyTypeOption[] | readonly CampaignNewsletterTypeOption[]>(
    () => {
      if (this.isSurvey()) {
        return this.surveyAssetTypes();
      }
      return this.isNewsletter() ? CAMPAIGN_NEWSLETTER_TYPES : CAMPAIGN_EMAIL_TYPES;
    }
  );

  /**
   * What the survey picker offers: the ASSET being promoted, not each send of it.
   *
   * The reminder and closing stages exist upstream and are what the series' briefs are keyed on,
   * but they are not choices -- a reminder is not a different thing to promote, it is the second
   * email about the same survey. Offering all four made the operator plan each send as a separate
   * campaign, which is the repetition this surface exists to avoid; the count below decides how
   * many sends the one asset gets.
   */
  private readonly surveyAssetTypes = computed<readonly CampaignSurveyTypeOption[]>(() =>
    CAMPAIGN_SURVEY_TYPES.filter((type) => type.stage === 'Survey Promo' || type.stage === 'Report Promo')
  );

  /**
   * A mutable COPY for the template, for the reason `emailTypes` below is one: `lfx-select` types
   * `options` as `any[]` and will not take a readonly array.
   */
  protected readonly sendTypeOptions = computed(() => [...this.sendTypes()]);

  /** The stage that type generates from — what campaign-service actually takes. */
  protected readonly selectedEmailStage = computed<CampaignSendStage | undefined>(
    () => this.sendTypes().find((t) => t.id === this.selectedEmailTypeId())?.stage
  );

  /**
   * The stage audience QA runs under. QA's `stage` takes only the event email stages, so a survey
   * or report stage is sent as no stage at all rather than refused.
   */
  protected readonly audienceQaStage = computed<CampaignEmailStage | ''>(() => {
    const stage = this.selectedEmailStage();
    return stage !== undefined && (CAMPAIGN_EMAIL_STAGES as readonly string[]).includes(stage) ? (stage as CampaignEmailStage) : '';
  });

  /**
   * The survey or report stage the Audience tab drafts an audience from; '' on every other surface.
   *
   * The mirror of `audienceQaStage` above, and needed because of it: that one keeps only the event
   * stages, since QA takes only those, so a survey stage reaches the tab through this one rather
   * than being dropped on the way. The tab reads this ALONE to decide whether to draft, so this is
   * the only place the "is this a survey send" rule is written for the audience.
   */
  protected readonly audienceSurveyStage = computed<CampaignSurveyStage | ''>(() => {
    const stage = this.selectedEmailStage();
    return stage !== undefined && (CAMPAIGN_SURVEY_STAGES as readonly string[]).includes(stage) ? (stage as CampaignSurveyStage) : '';
  });

  /**
   * The chosen type's label, for the read-only line on Implement.
   *
   * Implement DISPLAYS the type; it no longer selects it. Both surfaces used to bind the same
   * `emailType` control, but only the planner's lookup follows a change -- so switching type on
   * Implement moved the stage while `emailBriefId` still named the previous stage's brief, and
   * `onGenerateEmailCopy()` then sent the new stage against the old brief's id. The picker lives
   * above the planner, where the lookup can answer it.
   */
  protected readonly selectedEmailTypeLabel = computed<string>(() => this.sendTypes().find((t) => t.id === this.selectedEmailTypeId())?.label ?? '');

  /** The full type list, for the selector. */
  // A mutable COPY for the template. `lfx-select` types `options` as `any[]`, and a readonly
  // array is not assignable to it -- widening the wrapper's input would relax it for every caller
  // to satisfy one. The shared constant stays readonly, which is what protects it.
  protected readonly emailTypes = [...CAMPAIGN_EMAIL_TYPES];

  /**
   * The audience segment the generated copy is framed for, or `''` for none.
   *
   * Kept as the raw control value; the narrowing to the union happens once, in
   * `selectedEmailSegment` below.
   */
  protected readonly selectedEmailSegmentId = signal<string>('');

  /**
   * The segment to send — `undefined` when none is chosen.
   *
   * Narrowed by LOOKUP against the shared list rather than cast, so an id that is no longer a
   * member (a segment retired from `CAMPAIGN_EMAIL_SEGMENTS` while one was selected) degrades to
   * generic copy instead of travelling upstream as a value the service does not know.
   *
   * Always `undefined` on the survey surface. The picker is not shown there -- the segment blocks
   * are written for events (sessions, past editions, "has attended before") and describe nothing
   * about a survey's reader -- so a segment chosen earlier on the email surface must not ride
   * along with a survey generate. The raw id is kept, so returning to email shows the choice again.
   */
  protected readonly selectedEmailSegment = computed<CampaignEmailSegment | undefined>(() =>
    this.isSurvey() || this.isNewsletter() ? undefined : CAMPAIGN_EMAIL_SEGMENTS.find((segment) => segment === this.selectedEmailSegmentId())
  );

  /**
   * Segment options for the selector.
   *
   * A mutable COPY for the template for the same reason `emailTypes` above is one, and shaped
   * `{ id, label }` so it binds through the same `optionLabel`/`optionValue` pair.
   *
   * The leading empty-id entry is what keeps the field OPTIONAL in the UI. Omitting a segment is
   * a legal request, so the operator needs a way back to generic copy after choosing one — a list
   * of segments alone makes the first choice irreversible.
   */
  protected readonly emailSegments = [
    { id: '', label: 'All audiences' },
    ...CAMPAIGN_EMAIL_SEGMENTS.map((segment) => ({ id: segment, label: CAMPAIGN_EMAIL_SEGMENT_LABELS[segment] })),
  ];

  /** The chosen template's id — what `hubspotConfig.sourceEmailId` takes on create. */
  protected readonly selectedEmailTemplateId = signal<string>('');

  /** The chosen template's name, for the line that says which one is being cloned. */
  protected readonly selectedEmailTemplateName = computed<string>(() => {
    const id = this.selectedEmailTemplateId();
    if (id === '') {
      return '';
    }
    // The id when HubSpot gave the template no name: the survey surface hides the picker, so this
    // line is the only place the operator can see which template is cloned.
    return (
      this.emailTemplates()
        ?.find((template) => template.id === id)
        ?.name?.trim() || `template ${id}`
    );
  });

  /**
   * Generated email copy for the brief on screen — LFXV2-3198's `email-copy`.
   *
   * Held here rather than on the brief because the two are generated by different calls at
   * different times: the brief comes from the Plan-tab scrape, the copy is generated on demand in
   * Implement and can be regenerated without re-scraping. Folding it into the brief would make a
   * refine re-run the scrape.
   */
  protected readonly emailCopy = signal<EmailBriefCopy | null>(null);

  /** Generation lifecycle. `generating` covers a first pass and a refine alike. */
  protected readonly emailCopyState = signal<'idle' | 'generating' | 'error'>('idle');

  /** Message for a failed generation — empty while idle or in flight. */
  protected readonly emailCopyError = signal<string>('');

  /**
   * Whether copy can be generated: a brief must exist, because the prompt is instructed to use
   * ONLY supplied event facts and has nothing to work from otherwise.
   */
  protected readonly canGenerateEmailCopy = computed(
    // Not over a staged or held survey send: staging the brief again returns its existing draft,
    // so new copy here would never reach HubSpot. Start the series over writes on new briefs.
    () => this.emailBriefOutput() !== null && this.emailCopyState() !== 'generating' && !this.surveySingleSendStaged()
  );

  /**
   * Whether the operator wants a native HubSpot A/B test on this send. Off by default — most
   * sends are single-variant, and `onStageEmailSend` only puts `abTestEnabled`/`subjectB`/
   * `bodyHtmlB` on the wire while this is on.
   */
  // Derived from `abTestForm`, which is the source of truth now that the controls are
  // form-driven wrappers. Readers keep the signal API they already used; the form is what the
  // template binds to, so typing in the field and setting the control both land in one place.
  protected readonly abTestEnabled = toSignal(this.abTestForm.controls.enabled.valueChanges, {
    initialValue: this.abTestForm.controls.enabled.value,
  });

  /** Variant B subject line — generated via `onGenerateAbTestCopy` or entered by hand. */
  protected readonly abTestSubjectB = toSignal(this.abTestForm.controls.subjectB.valueChanges, {
    initialValue: this.abTestForm.controls.subjectB.value,
  });

  /** Variant B's preheader — forwarded as `previewTextB` so B does not inherit A's. */
  protected readonly abTestPreheaderB = toSignal(this.abTestForm.controls.preheaderB.valueChanges, {
    initialValue: this.abTestForm.controls.preheaderB.value,
  });

  /**
   * Variant B's preheader as it will ACTUALLY be sent: sanitized, and '' when B has none.
   *
   * One computed rather than a trim in the template and another in `onStageEmailSend`. Those two
   * drifted immediately -- a whitespace-only value was omitted on the wire (so upstream kept A's)
   * while the preview rendered it as blank, contradicting the send. This is the same
   * duplicate-predicate defect this PR exists to remove, so it gets the same fix: delete the
   * second place.
   */
  protected readonly abTestPreheaderBForSend = computed<string>(() => sanitizeDisplayText(this.abTestPreheaderB() ?? ''));

  /**
   * What the preview shows for variant A: trimmed, so a whitespace-only value reads as absent.
   *
   * A computed rather than a trim in the template, for the same reason B has one: the A card
   * rendered `emailCopy()?.preheader` raw and so reintroduced on A the exact defect just fixed
   * on B -- a whitespace-only value showing as a blank line the send would never produce.
   */
  protected readonly emailPreheaderPreview = computed<string>(() => (this.emailCopy()?.preheader ?? '').trim());

  /** What the preview shows for B: its own preheader, or A's when it has none -- matching send. */
  protected readonly abTestPreheaderBPreview = computed<string>(() => this.abTestPreheaderBForSend() || this.emailPreheaderPreview());

  /** Variant B body HTML — generated via `onGenerateAbTestCopy` or entered by hand. */
  protected readonly abTestBodyHtmlB = toSignal(this.abTestForm.controls.bodyHtmlB.valueChanges, {
    initialValue: this.abTestForm.controls.bodyHtmlB.value,
  });

  /**
   * The destinations a generated body may link to, for BOTH variants.
   *
   * An `<a href>` in generated copy is a promise of a destination, and campaign-service does not
   * enforce its own "every href must be the brief's url" prompt instruction. The generator's own
   * `ctaUrl` is the destination it declared, so it is what a body anchor may point at.
   *
   * An EMPTY list is meaningful: the stages that withhold a CTA destination (CFP Launch,
   * Post-Event, Final Countdown) vouch for nothing, and are the stages a model is most likely to
   * invent an address for. The staging payload judges variant B against this same list, so the
   * preview cannot show a link the draft will drop.
   */
  protected readonly generatedDestinations = computed<string[]>(() => {
    // `emailCtaDestination`, NOT a second reading of `copy.ctaUrl`. That signal already answers
    // "where may a generated link point": it requires the generator's url to EQUAL the brief's
    // registration url, because the model is told to copy that url exactly or omit the field, so
    // anything else is a hallucination. A raw `canonicalHttpUrl(ctaUrl)` only proves the url is
    // public-looking, which `https://evil.example/phish` also is -- and staging forwards
    // `emailCtaDestination`, so the weaker list kept links in the preview that the draft drops.
    // One validator, not two: `emailCtaDestination` is lazily read, so declaration order is fine.
    //
    // Plus the links the event page itself published (CFP, agenda, venue, sponsorship) when they are on
    // the call-to-action's host or an LF-owned domain (#3306). The controller judges the staged body
    // with the same helper over the same list (`emailExtractedLinks`, sent with the stage request), so
    // the preview still cannot show a link the draft drops.
    return emailLinkDestinations(this.emailCtaDestination(), this.emailExtractedLinks());
  });

  /**
   * The secondary links the event page published, as the scrape verified them (`verifyPageLink`): the
   * candidates `generatedDestinations` may vouch for, and what the stage request sends as
   * `secondaryLinkUrls` so the controller can judge the body the same way (#3306).
   *
   * A survey email adds the Privacy Policy address its standing disclosure block links to
   * (`SURVEY_DISCLOSURE_LINKS`): a survey has no event page to publish one, and without it the link
   * lost its `href` here and in the staged draft. The stage request sends this list as `secondaryLinkUrls`, and the
   * controller judges the body's links against what it receives, so the two agree.
   */
  protected readonly emailExtractedLinks = computed<string[]>(() => {
    const details = this.emailBriefOutput()?.eventDetails;
    const disclosureLinks = this.isSurvey() ? SURVEY_DISCLOSURE_LINKS : [];
    return [details?.cfpUrl, details?.agendaUrl, details?.venueUrl, details?.sponsorshipUrl, ...disclosureLinks]
      .map((link) => canonicalHttpUrl(link))
      .filter((link) => link !== '');
  });

  /**
   * Variant A's body with body links judged against the VALIDATED destination.
   *
   * `copy.body` arrives from the service already stripped of resource-loading markup and with its
   * anchors judged against the generator's own button url -- but the service has only `briefId`,
   * not the brief, so it cannot check that url against the brief's registration url. A model that
   * invents `button.url = https://evil.example` alongside an anchor to that host therefore gets
   * both past the service.
   *
   * `emailCtaDestination` is where that check lives, and it is client-side. Re-running the same
   * filter here with the validated list closes the gap and makes A's preview agree with what the
   * controller stages -- exactly as `abTestBodyHtmlBPreview` does for B.
   */
  protected readonly emailBodyHtmlPreview = computed<string>(() => {
    // A newsletter's links are the addresses in its notes, each judged on its own; no host is
    // vouched for. See `emailNoteLinks`.
    const noteLinks = this.emailNoteLinks();
    if (noteLinks !== null) {
      // With an image slot line for each of the previous issue's content images, where that issue
      // had them: the staged draft keeps each image at its line (`withImageSlotLines`). Derived
      // here rather than written into the copy, so the lines appear whichever of the copy and the
      // brand-newsletters read answers first, and a regenerated copy gets them again.
      return stripResourceLoadingHtml(withImageSlotLines(this.emailCopy()?.body ?? '', this.newsletterPreviousBodyImages()), [], '', noteLinks);
    }
    return stripResourceLoadingHtml(this.emailCopy()?.body ?? '', this.generatedDestinations(), this.emailCtaDestination());
  });

  /**
   * NEWSLETTER only: the addresses in the issue's notes, which are the only links its body and
   * its button may keep. `null` on every other surface, which keeps the host rule.
   *
   * A newsletter has no registration page and no event page, so the host rule (the button's host,
   * or an LF-owned domain) vouched for nothing and every link an operator had written into the
   * notes reached the preview and the draft as dead text. The controller judges the staged body
   * against the same notes, read from the stored brief, so the preview and the draft agree.
   */
  protected readonly emailNoteLinks = computed<string[] | null>(() =>
    this.isNewsletter() ? extractHttpLinks(this.emailBriefOutput()?.eventDetails?.sourceText) : null
  );

  /**
   * Variant B's body with resource-loading markup removed, before the refused-CTA fold-back.
   *
   * `abTestBodyHtmlB` is a live form value, so unlike variant A's `copy.body` it never passes
   * through the server's sanitizer. The preview frame cannot run script, but a sandboxed iframe
   * still LOADS `<img src="https://…">` -- sandboxing blocks execution, not resource fetches --
   * so pasting image or tracking-pixel markup into the B textarea made the operator's browser
   * issue that request while merely previewing. This strip is what prevents that, and it is the
   * only control on this path: see `EmailBodyPreviewComponent`'s docstring for why the typed-B
   * body reaches the frame without ever being server-sanitized.
   *
   * The static-template test cannot catch this: the element arrives inside the frame's `srcdoc`
   * at runtime, so there is no `<img>` in the template source to find.
   *
   * Nothing in the TEMPLATE binds this: both the B preview panel and the staging payload read
   * `abTestBodyHtmlBForSend`, which wraps this value. Keeping the two separate is what lets the
   * fold-back apply to the panel and the draft identically.
   *
   * `abTestIsStageable` does read it directly, and deliberately -- see that signal for why the
   * gate judges the PRE-fold body.
   */
  protected readonly abTestBodyHtmlBPreview = computed<string>(() =>
    stripResourceLoadingHtml(this.abTestBodyHtmlB(), this.generatedDestinations(), this.emailCtaDestination())
  );

  /** Variant B generation lifecycle, separate from `emailCopyState` so the two can run independently. */
  protected readonly abTestCopyState = signal<'idle' | 'generating' | 'error'>('idle');

  /** Message for a failed variant B generation — empty while idle or in flight. */
  protected readonly abTestCopyError = signal<string>('');

  /**
   * Whether variant B will actually be staged as an A/B test.
   *
   * Both halves must be non-empty: upstream reads an empty string as "blank this field", so a
   * half-filled variant would clear the content it was meant to set, and `onStageEmailSend`
   * withholds the whole triple in that case. The dual-variant preview reads this too — showing
   * a B card for a draft that stages as single-variant is the same preview/draft drift as the
   * CTA one below.
   */
  protected readonly abTestIsStageable = computed<boolean>(
    // TRIMMED, because buildHubSpotConfig trims before applying the same gate: a whitespace-only
    // subject passes a raw !== '' check here and is then dropped server-side, which is the
    // preview/draft drift this predicate exists to remove.
    // The SANITIZED body, because that is what ships. A body consisting only of a tracking pixel
    // sanitizes to '', so gating on the raw value would call it stageable and then send an empty
    // variant -- the same preview/draft drift this predicate exists to remove, one layer down.
    // BOTH halves judged the way the controller judges them. The body half already used the
    // shared predicate; the subject half used a bare `.trim()`, which keeps a subject of only
    // zero-width spaces, a soft hyphen or a Hangul filler -- all of which
    // `sanitizeDisplayText` reduces to '' at the boundary, so the controller drops the whole
    // A/B triple and stages a single-variant send while the preview shows two variants.
    // The PRE-fold body, deliberately. `abTestBodyHtmlBForSend` can carry a refused CTA label
    // that the operator never wrote, and `hasVisibleHtmlText` counts it as visible -- so gating
    // on the folded value would stage a variant B whose entire body IS that label.
    // A newsletter's test varies the subject line alone (its body is the issue's, under the
    // previous issue's header and footer), so its variant is stageable on the subject.
    () => sanitizeDisplayText(this.abTestSubjectB()) !== '' && (this.isNewsletter() || hasVisibleHtmlText(this.abTestBodyHtmlBPreview()))
  );

  /**
   * Whether a rebuild carrying hero/sponsor modules can safely be staged.
   *
   * Requires a NON-BLANK body, not merely `copy !== null`: generation requires a subject, not a
   * body, and the controller trims `bodyHtml` — so a subject-only or whitespace-only body was
   * dropped server-side while the hero still shipped. campaign-service's `RebuildEmailContent`
   * then replaces the whole widget tree with a hero and no body, dropping the cloned template's
   * body entirely. That is data loss, not a cosmetic gap.
   *
   * The dual-variant preview reads this too, so it cannot show modules the draft will not get.
   *
   * Judged on the SANITIZED body, not the raw one: a tracking-pixel-only payload is non-empty as
   * raw HTML and empty after `stripResourceLoadingHtml`, so the raw value staged hero/button/
   * sponsor modules against a body that ships as nothing. Variant B already gated on its
   * stripped value; this is the A-side twin of that.
   */
  protected readonly emailBodyIsStageable = computed<boolean>(() => hasVisibleHtmlText(this.emailBodyHtmlPreview()));

  /**
   * The hero image URL exactly as it will be staged, or '' when it will not be.
   *
   * The preview binds this rather than the raw persisted value. `asEventDetails` accepts any
   * string off a restored brief, and the shared `canonicalHttpUrl` that the controller also uses
   * drops non-http(s) and private hosts — so binding the raw value showed a banner the draft
   * omits AND made the BROWSER fetch it, which the server-side guard cannot prevent. Same
   * validator as the controller, so the two cannot drift.
   *
   * Rendered in the preview ONLY for https `linuxfoundation.org` hosts, through
   * `emailHeroPreviewUrl`; every other host is named, never loaded.
   *
   * `canonicalHttpUrl` is a literal/name denylist: it does NOT resolve DNS, so a hostname that
   * resolves to a private address still passes it. campaign-service's dial-time guard covers
   * its own server-side fetch, but it does not run until the draft is STAGED -- so binding this
   * value into an `<img [src]>` made the operator's browser fetch an arbitrary host from inside
   * their network, and `referrerpolicy` suppressed the referrer without stopping the request.
   *
   * The preview therefore NAMES the image rather than loading it, except for the allowlisted
   * hosts above (see `emailHeroImageHost`). This value is still what gets STAGED --
   * campaign-service fetches and re-hosts it behind its own guard at that point -- so it remains
   * the right thing to send, and the wrong thing to render for any other host.
   *
   * A survey or report is the exception to all of the above: it scrapes nothing, so its hero is the image the operator
   * uploaded (`surveyHeroImageUrl`), already hosted in HubSpot and never fetched by this page. Both paths still sit behind
   * a stageable body, for the data-loss reason in `onStageEmailSend`.
   */
  protected readonly emailHeroImageUrl = computed<string>(() => {
    if (!this.emailBodyIsStageable()) return '';
    if (this.isSurvey()) return this.surveyHeroImageUrl();
    return canonicalHttpUrl(this.emailBriefOutput()?.eventDetails?.heroImageUrl);
  });

  /**
   * The uploaded hero's URL in the form that is staged, or '' when none was uploaded.
   *
   * Through `canonicalHttpUrl`, the validator the controller applies, so what is staged and what the controller keeps cannot
   * differ. Not gated on the body: the series stages one body per send and reads this directly, where `emailHeroImageUrl`
   * answers for the single send's copy.
   */
  protected readonly surveyHeroImageUrl = computed<string>(() => canonicalHttpUrl(this.surveyHeroImage()?.url));

  /**
   * The hero's alt text: the campaign's name on the survey and report surface, '' everywhere else.
   *
   * Without it campaign-service falls back to a generic "Survey banner" for a survey and "Event banner" otherwise, and a
   * screen reader would announce that instead of what the email is about. Empty on the event surface on purpose: its banner
   * keeps campaign-service's own default, as it always has. Through `normalizeCampaignEmailHeroAlt`, the normalizer the
   * controller applies too, so the value staged is the value the controller keeps.
   */
  protected readonly emailHeroAlt = computed<string>(() => {
    if (!this.isSurvey()) return '';
    return normalizeCampaignEmailHeroAlt(this.emailBriefOutput()?.eventDetails?.name);
  });

  /** Sponsors whose logo survives the same validation the controller applies, capped alike. */
  protected readonly emailSponsors = computed<CampaignEventSponsor[]>(() => {
    if (!this.emailBodyIsStageable()) return [];
    // The SAME normalizer the controller uses. These two pipelines were duplicated verbatim and
    // drifted repeatedly -- blank names, the name cap, the sanitizer -- each drift showing the
    // operator a sponsor the sent draft omits, or the reverse.
    return normalizeSponsors(this.emailBriefOutput()?.eventDetails?.sponsors);
  });

  /**
   * The registration URL in the same canonical form the controller forwards.
   *
   * `canonicalHttpUrl` returns `parsed.href` with userinfo stripped, so sending the raw string put
   * a different value in the preview than the draft receives — `http:example.com/r` previews
   * verbatim and stages as `http://example.com/r`, and `https://user:pass@host/r` would show the
   * credentials. Benign for the draft, which the controller fixes on receipt; not benign for the
   * preview, whose entire job is to match.
   *
   * Empty only when the BRIEF has no usable registration URL. It used to be empty whenever the
   * destination was not stageable; that coupling is gone (see below), and the sentence saying
   * otherwise outlived it.
   */
  protected readonly emailRegistrationUrl = computed<string>(() =>
    // NOT gated on `emailCtaIsStageable` any more. The two were coupled while that predicate
    // meant "the brief has a usable registration URL" -- it now means "the GENERATOR supplied a
    // button destination", which is a different question. Leaving them coupled unlinked the HERO
    // on exactly the stages where the generator withholds a button url (CFP Launch, Post-Event,
    // Final Countdown): no "Submit Your Proposal" destination should not also cost the event
    // image its link to the event page.
    canonicalHttpUrl(this.emailBriefOutput()?.eventDetails?.registrationUrl)
  );

  /**
   * The CTA label exactly as it will be staged: trimmed, and empty when it will not be sent.
   *
   * Every preview block reads this rather than `copy.cta`, because the wire path trims and the
   * controller trims again -- so a padded or whitespace-only label rendered a button the draft
   * either omits or labels differently. Same drift as the two predicates below; one value is the
   * fix rather than a `.trim()` repeated at each render site.
   */
  protected readonly emailCtaLabel = computed<string>(() =>
    // Requires a stageable BODY too, not just a valid destination: the button is written by the
    // same full-tree rebuild as the hero, so a button with no body drops the cloned template's
    // body exactly as a hero would. Same data-loss path, different field.
    this.emailCtaIsStageable() && this.emailBodyIsStageable() ? sanitizeDisplayText(this.emailCopy()?.cta ?? '') : ''
  );

  /**
   * The CTA text to show when the generator produced a label but its destination was REFUSED.
   *
   * Without this the call to action disappears entirely, from every surface at once. The server
   * keeps a button's label inline in `body` only when its url is FALSY (`!section.url`, so a
   * whitespace-only value counts as supplied), while this component additionally refuses a url
   * that does not canonicalise or does not match the brief's registration URL -- so a
   * hallucinated destination is dropped server-side (the url was truthy) and refused
   * client-side (the url was wrong), and nothing reports it. Two encodings of one question that
   * disagree on the middle case.
   *
   * The check cannot be consolidated server-side: `generateEmailCopy` has only the project slug
   * and brief id, so comparing against the brief's registrationUrl would mean fetching the
   * brief on a hot path. It is resolved HERE, where both values are already in hand.
   *
   * Deliberately NOT folded into `emailCtaLabel`: that value gates the staged BUTTON, and
   * showing a label for a destination that was refused would promise a button the draft will
   * not carry. This is preview-only text, so the operator can see the generator's wording and
   * that it has no usable destination.
   */
  protected readonly emailCtaUnlinkedLabel = computed<string>(() => {
    if (this.emailCtaIsStageable() || !this.emailBodyIsStageable()) return '';
    // ONLY when a url was supplied and then REFUSED -- never when it was omitted.
    //
    // An omitted `ctaUrl` is the CFP / Feedback / See-You-There case, and the server already
    // keeps that label inline in `body` (its filter is `!section.url`), so rendering it here too
    // showed the call to action twice: once in the body, once as the grey label.
    //
    // The test MIRRORS the server's `!section.url` exactly, deliberately without a `.trim()`. A
    // whitespace-only url is TRUTHY, so the server treats it as supplied and drops the label
    // from `body`; trimming here would call the same value omitted and hide it on this side too,
    // and the call to action would vanish through the very gap this helper closes. Two encodings
    // of one question drift the moment they stop being identical -- which is how the vanishing
    // CTA arose in the first place.
    if (!this.emailCopy()?.ctaUrl) return '';
    // `sanitizeDisplayText`, matching `emailCtaLabel`. This is the SAME `copy.cta`, and it is
    // folded into a body that ships -- so a BIDI override or an invisible-only label would reach
    // a recipient through this path while the linked path refuses it.
    return sanitizeDisplayText(this.emailCopy()?.cta ?? '');
  });

  /**
   * The body that STAGES, which is the preview's body plus any call to action that lost its link.
   *
   * The server keeps a button's label inline in `body` only when the section carried NO url (its
   * filter is `!section.url`). A url that was supplied and then REFUSED -- a hallucinated host, a
   * whitespace string -- takes the label out of `body` on the server and sends no native button
   * here, so the call to action vanished from the staged draft while the preview still showed it
   * as `emailCtaUnlinkedLabel`. The preview was telling the truth about intent and the draft was
   * losing the content.
   *
   * Appended as plain text, matching how the server renders an unlinked button: the label is the
   * content, and only the link is missing.
   */
  protected readonly emailBodyHtmlForSend = computed<string>(() => withUnlinkedCta(this.emailBodyHtmlPreview(), this.emailCtaUnlinkedLabel()));

  /**
   * Variant B's body as it will be STAGED, with the same refused-CTA fold-back A gets.
   *
   * Two reviewers reached opposite conclusions here, and both premises are true -- they answer
   * different questions:
   *
   * B has no CTA of its OWN: `onGenerateAbTestCopy` keeps only `subject`, `body` and `preheader`
   * and discards `cta`/`ctaUrl`, and the A/B payload carries no button fields. So B normally
   * shares A's button widget, and folding A's label in would double-render it.
   *
   * But this fold-back only runs when `emailCtaUnlinkedLabel` is non-empty, which happens ONLY
   * when the destination was refused -- and in that case `emailCtaLabel` is '' too, so
   * `onStageEmailSend` sends no `buttonText`/`buttonUrl` at all. There is no widget to duplicate.
   * Without the fold-back A ships the label inline and B silently drops it, which is the drift
   * this signal exists to prevent.
   *
   * B has no NATIVE button of its own, but its `body` CAN already carry a folded CTA label:
   * when B's own generation returns a url-LESS button, campaign-service folds the label inline
   * (`!section.url`). That is why the fold-back has to be idempotent -- see `withUnlinkedCta`
   * for how the two operands are normalized before comparison, and for what that guard does
   * NOT cover (a duplicate whose wording differs from A's).
   */
  protected readonly abTestBodyHtmlBForSend = computed<string>(() => withUnlinkedCta(this.abTestBodyHtmlBPreview(), this.emailCtaUnlinkedLabel()));

  /**
   * The hero image's HOST, for a preview that describes the image without fetching it.
   *
   * The preview used to bind the scraped URL straight into `<img [src]>`, which makes the
   * OPERATOR'S BROWSER issue the request -- before campaign-service's dial-time guard is
   * involved, because that guard only runs when the draft is staged. `canonicalHttpUrl` cannot
   * prevent it: a scraped hostname can resolve to an RFC1918 or loopback address, and
   * `referrerpolicy` suppresses the referrer without stopping the fetch.
   *
   * There is no re-hosted asset to show instead -- campaign-service re-hosts the bytes when the
   * draft is staged, and the brief carries only the scraped URL at preview time. So the preview
   * names the image rather than loading it: the operator still sees that a banner will be
   * attached and where it came from, and no request leaves the browser. The one exception is an
   * image on one of `EMAIL_HERO_PREVIEW_HOSTS`, which `emailHeroPreviewUrl` renders as the real banner.
   */
  protected readonly emailHeroImageHost = computed<string>(() => {
    // `new URL('')` throws, so the try/catch covers the empty case too -- an explicit
    // `url === ''` guard ahead of it was redundant, and the catch is not dead: it is what
    // handles that input.
    try {
      return new URL(this.emailHeroImageUrl()).host;
    } catch {
      return '';
    }
  });

  /**
   * The hero URL, but ONLY when it is safe to let the operator's browser fetch it; '' otherwise.
   *
   * The "name, never load" rule above exists because a scraped hostname can resolve to a private
   * address. That risk does not apply to the Foundation's own event sites, so an https URL on one
   * of `EMAIL_HERO_PREVIEW_HOSTS`, with an image path and no query, is rendered as the real banner.
   * The match is on the parsed hostname (a suffix test on the raw string would accept
   * `evil.com/?.linuxfoundation.org`), and any other URL keeps the named-only note.
   *
   * Exact hosts and an image path, not the `*.linuxfoundation.org` zone: LFX One and the SSO host
   * live in that zone, and the image request carries the operator's same-site cookies, so a
   * scraped `og:image` of the app's own `/logout` signed the operator out as the preview rendered.
   */
  protected readonly emailHeroPreviewUrl = computed<string>(() => {
    try {
      const url = new URL(this.emailHeroImageUrl());
      const safe =
        url.protocol === 'https:' && EMAIL_HERO_PREVIEW_HOSTS.has(url.hostname) && url.search === '' && EMAIL_HERO_PREVIEW_IMAGE_PATH.test(url.pathname);
      return safe ? url.href : '';
    } catch {
      return '';
    }
  });

  /**
   * Whether a generated CTA will actually reach the staged draft.
   *
   * The label alone is not enough: `onStageEmailSend` withholds buttonText/buttonUrl when the
   * brief has no registrationUrl, because the controller's allow-list drops the pair when the
   * url is blank. Rendering the button in the preview regardless would make the preview claim
   * something the draft will not have -- and the preview's whole purpose is to show what gets
   * staged. Both read this, so they cannot drift apart.
   */
  protected readonly emailCtaIsStageable = computed<boolean>(
    // Reuses the ONE canonicalizer the controller uses, rather than restating scheme+host here:
    // a non-empty result means the destination survives `canonicalHttpUrl`, which is exactly
    // what the controller keeps. Three earlier versions of this predicate drifted from it.
    // The GENERATOR's url, and NO fallback. The generator omits `url` for the stages where
    // registration is the wrong destination ("Submit Your Proposal", "Share Feedback", "See You
    // There"), so treating its absence as "use registration" pointed those buttons at the
    // registration page. Absent means no button.
    () => this.emailCtaDestination() !== ''
  );

  /**
   * Where a staged CTA button will actually point, or '' when no button should be sent.
   *
   * The generator's own url wins. It is told to copy the Registration URL exactly or OMIT the
   * field -- never invent one -- so an absent url is a deliberate "registration is not the right
   * destination for this stage", not a gap for the UI to fill.
   */
  protected readonly emailCtaDestination = computed<string>(() => {
    const noteLinks = this.emailNoteLinks();
    if (noteLinks !== null) {
      return noteLinkDestination(this.emailCopy()?.ctaUrl, noteLinks);
    }
    return ctaDestinationFor(this.emailCopy()?.ctaUrl, this.emailBriefOutput()?.eventDetails?.registrationUrl);
  });

  /**
   * Whether variant B copy can be (re)generated: same brief precondition as variant A, gated on
   * the toggle being on so a generation cannot start for a test the operator has not opted into.
   */
  protected readonly canGenerateAbTestCopy = computed(
    () => this.abTestEnabled() && this.emailBriefOutput() !== null && this.abTestCopyState() !== 'generating'
  );

  /**
   * Email staging state — LFXV2-3201's create trigger.
   *
   * Separate from the paid side's `creating`/`campaignRows` because the two report DIFFERENT
   * outcomes. Paid creation returns per-platform rows a user can act on; staging an email
   * produces ONE HubSpot draft and nothing to pause, so a row table would imply controls that
   * do not exist (`HubSpotDispatcher` implements no `StatusToggler`).
   *
   * `idle` before any attempt, `staging` while the job runs, then a terminal message. The
   * message is kept as text rather than a boolean because the failure a user can act on
   * ("connect HubSpot", "pick a template") and the one they cannot are both surfaced here.
   */
  protected readonly emailStaging = signal<'idle' | 'staging' | 'done' | 'error'>('idle');
  /** Every scope the single Stage button created a draft under; survives the display reset. */
  private readonly singleSendStagedScopes = signal<ReadonlySet<string>>(new Set());
  /**
   * Approved survey briefs restored from an earlier session. Their draft may exist, and staging
   * again would hand it back unchanged, so they are treated as staged until started over.
   */
  private readonly restoredSendScopes = signal<ReadonlySet<string>>(new Set());
  /**
   * Set when Write all met a send brief saved in an earlier page session, which this page cannot
   * own. Start the series over is then the way on: it writes on new briefs instead of adopting
   * ones whose drafts this page knows nothing about.
   */
  protected readonly sequenceNeedsRestart = signal<boolean>(false);
  /**
   * Set when a workflow build may have created the workflow without confirming it, so Build stays
   * off rather than inviting a second, duplicate workflow.
   */
  protected readonly sendWorkflowUnconfirmed = signal<boolean>(false);
  /** The survey the current series was written for, so a brief reset can retire its briefs. */
  private seriesBase: { projectSlug: string; baseSlug: string } | null = null;
  /**
   * A stage ended WITHOUT a terminal answer, so a HubSpot draft may still be created against this
   * brief's audience: the poll lost track of the job or timed out, the create was accepted with no
   * job or reported `indeterminate`, it failed after it was sent, or a reset cancelled it after
   * dispatch.
   *
   * `emailStaging` becomes `'error'` on those paths, which released every lock keyed on it while the
   * background dispatcher could still resolve the audience. So this holds them -- audience writes,
   * the type and segment pickers, and Stage itself (a retry could duplicate the draft) -- until the
   * operator confirms they checked HubSpot (`onAcknowledgeStagingUnresolved`).
   *
   * SCOPED to the project and brief the stage was for, and kept per scope. The component survives
   * foundation switches and brief resets, so a single flag locked foundation B on A's stage -- and
   * let B's acknowledgement clear A's protection without anyone checking A's portal. Now it holds
   * only the matching context, and A's warning is still there on return to A.
   */
  protected readonly emailStagingUnresolved = computed(() => this.unresolvedStages().has(this.stageScopeKey(this.activeFoundationSlug(), this.emailBriefId())));
  /** Every project/brief with an unresolved stage. See `emailStagingUnresolved`. */
  private readonly unresolvedStages = signal<ReadonlySet<string>>(new Set());
  /**
   * The project/brief of a create that has been DISPATCHED and has not reached a terminal answer.
   *
   * Held apart from `emailStaging`, which is display state: a brief reset calls `cancelStagingPoll`
   * and idles it, yet the create cannot be recalled and its job may still resolve that brief's
   * audience. A cancel therefore turns a dispatched stage into an unresolved one for its scope.
   */
  private dispatchedStage: { projectSlug: string; briefId: string } | null = null;
  /**
   * Scopes whose create REQUEST is still awaiting its HTTP response. Separate from the unresolved
   * hold: a reset can record a stage as unresolved while its create is still on the wire, and the
   * acknowledgement must not be accepted until that request settles -- checking HubSpot before the
   * draft can appear, then staging again, is how the duplicate is made.
   */
  private readonly createsOnWire = signal<ReadonlySet<string>>(new Set());
  /** The scope on screen has a create request still awaiting its response. */
  protected readonly emailStageCreateOnWire = computed(() => this.createsOnWire().has(this.stageScopeKey(this.activeFoundationSlug(), this.emailBriefId())));
  /** A stage is in flight OR unresolved: what every lock that protects a stage keys on. */
  protected readonly emailStagingHeld = computed(() => this.emailStaging() === 'staging' || this.emailStagingUnresolved());

  /**
   * Whether the Audience tab must not replace the audience: a single send OR a survey series is
   * being staged (or has a send held), and a replacement mid-way would leave drafts built against
   * different audiences -- which the series' workflow then refuses.
   */
  protected readonly audienceLockedByStaging = computed(() => (!this.surveySeriesRestarted() && this.emailStagingHeld()) || this.surveySeriesStarted());

  /** Terminal message for the staging attempt — empty while idle or in flight. */
  protected readonly emailStagingMessage = signal<string>('');
  /** HubSpot link to the staged draft; '' when the service sent none or it is not an http(s) URL. */
  protected readonly emailStagingDraftUrl = signal<string>('');
  /** Notes about best-effort steps of the staged draft that did not apply (e.g. a hero image that could not be added). */
  protected readonly emailStagingWarnings = signal<readonly string[]>([]);

  /**
   * The hero image the operator uploaded for a survey or report email: the HubSpot-hosted copy campaign-service returned, or
   * `null`. A survey has no event page to scrape a banner from, so this is its only hero. Held on the page, not on the
   * brief: a reload, or a brief restored from an earlier session, starts without one and the operator uploads it again.
   */
  protected readonly surveyHeroImage = signal<CampaignEmailHeroImage | null>(null);
  /**
   * The picked file shown back to the operator, as an object URL, or '' when there is none. It is the file on THIS machine,
   * so previewing it sends no request anywhere: the hosted copy is never fetched by the browser, which is the rule the
   * scraped event banner is held to (see `emailHeroPreviewUrl`).
   */
  protected readonly surveyHeroPreviewUrl = signal<string>('');
  /** Where the hero upload stands. `error` leaves any earlier hero in place: a failed replacement does not remove it. */
  protected readonly surveyHeroStatus = signal<CampaignEmailHeroUploadStatus>('idle');
  /** Why the last pick was refused or failed; '' otherwise. */
  protected readonly surveyHeroError = signal<string>('');
  /** The file picker's `accept` list, the same one the pre-upload check and the BFF route use. */
  protected readonly surveyHeroAccept = CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT;
  /** The picker's format line ("PNG, JPEG or GIF, up to 2 MB."), read from the constants the limit and the refusal messages live in. */
  protected readonly surveyHeroFormatHint = CAMPAIGN_EMAIL_HERO_IMAGE_FORMAT_HINT;
  /**
   * Whether a hero upload is on the wire. Staging waits for it: the draft is cloned with whatever hero is held at the click,
   * so one staged now would go out WITHOUT the image the operator just picked, which they would then have to add in HubSpot
   * by hand. Read by both stage guards (`canStageEmail`, `canStageSequence`), each hint chain, and the single send's re-check.
   */
  protected readonly surveyHeroUploading = computed(() => this.surveyHeroStatus() === 'uploading');

  /**
   * How many emails this survey is promoted by: one, or the full three-send series (see
   * `CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS`; there is no two-send option).
   *
   * Asked ONCE, before generation, because it changes what gets written rather than how it is
   * presented: each send is its own brief with its own stage, and the stage is what gives the
   * reminder its "still open" framing and the closing its deadline framing.
   */
  protected readonly surveyEmailCount = signal<number>(1);

  /**
   * The counts on offer, with what each one means.
   *
   * Read from `CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS`: one email, or the full three-send series, the
   * one length the configured workflow can send.
   */
  protected readonly surveyEmailCountOptions = CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS;

  /** Report promotion is a single asset: a published report has no reminder and does not close. */
  protected readonly surveySupportsSeries = computed(() => this.isSurvey() && this.selectedEmailStage() === 'Survey Promo');

  /**
   * The stages this campaign's sends occupy, in send order.
   *
   * One send, or three: an opening, a reminder while the survey is in field, and a closing that
   * carries the deadline -- the shape of the configured workflow every series is copied from.
   */
  protected readonly surveySequenceStages = computed<readonly CampaignSurveyStage[]>(() => {
    if (!this.surveySupportsSeries()) {
      // Report promotion, or a survey stage reached some other way: a single send, named by
      // whatever the picker currently addresses.
      const stage = this.selectedEmailStage();
      return stage === undefined ? [] : [stage as CampaignSurveyStage];
    }
    // Read from the shared options, so a count and its stages cannot be edited apart.
    return CAMPAIGN_SURVEY_EMAIL_COUNT_OPTIONS.find((option) => option.count === this.surveyEmailCount())?.stages ?? ['Survey Promo'];
  });

  /** Staging progress for the whole sequence: which send is being created, and what failed. */
  protected readonly sequenceStagingState = signal<CampaignSurveySequenceStagingState>('idle');
  protected readonly sequenceStagingMessage = signal<string>('');
  /** The sends that now have a HubSpot draft, by brief id, so the panel can show which are ready. */
  protected readonly sequenceStagedBriefIds = signal<readonly string[]>([]);
  /**
   * Sends whose create was accepted but never reported back (a lost or timed-out job, or an
   * indeterminate refusal): a draft may exist. Staging is held until the operator checks HubSpot,
   * because staging them again could clone a second draft. Writing the series again clears it.
   */
  protected readonly sequenceUnresolvedBriefIds = signal<readonly string[]>([]);
  /**
   * A problem sharing the audience with the later sends. Shown whatever the generate or staging
   * state, because sharing is best effort: the series is written either way, and only this line
   * explains why a later send then has no audience.
   */
  protected readonly surveySequenceWarning = signal<string>('');

  /** The sends this campaign has generated: one entry per stage, in send order. */
  protected readonly surveySequenceSends = signal<readonly CampaignSequenceSend[]>([]);
  protected readonly surveySequenceState = signal<CampaignSurveySequenceGenerateState>('idle');
  protected readonly surveySequenceError = signal<string>('');
  /** Which send is being written right now, for a progress line that says more than a spinner. */
  protected readonly surveySequenceProgress = signal<string>('');
  /**
   * Whether the copy on the page carries words of its own, rather than merely existing.
   *
   * ONE statement of the rule, read by `canStageEmail`, its hint chain, and -- per send --
   * `sequenceSendsHaveCopy` below. The guard used to ask only whether `emailCopy()` was non-null,
   * which admits a copy object whose subject or body came back blank; staging one of those leaves
   * the cloned template's own words in that field (see `isStageableEmailCopy`).
   */
  protected readonly emailCopyStageable = computed(() => isStageableEmailCopy(this.emailCopy(), this.emailBodyHtmlForSend()));

  /**
   * Whether EVERY send of the series carries its own copy.
   *
   * `surveySequenceComplete` counts the sends against the stages; it never looks inside them, so
   * a series could be staged with `subject` and `bodyHtml` empty on every send -- and upstream
   * documents both as optional, leaving the cloned template's own words in place. The single send
   * had carried this rule all along (`canStageEmail`); the series guard simply never got the term.
   * No staging run is known to have hit this; the term closes a documented gap, not an incident.
   *
   * Empty is NOT stageable: a series with no sends written has nothing to stage. `canStageSequence`
   * also requires `surveySequenceComplete`, so this is belt and braces rather than the only check.
   */
  protected readonly sequenceSendsHaveCopy = computed(() => {
    const sends = this.surveySequenceSends();
    const brief = this.emailBriefOutput();
    // Each send judged on the body it will STAGE (`sequenceSendContent`), not the generated one: see `isStageableEmailCopy`.
    return sends.length > 0 && sends.every((send) => isStageableEmailCopy(send.copy, this.sequenceSendContent(brief, send).bodyHtml));
  });

  /**
   * Whether every send can be staged right now.
   *
   * ONE statement of the rule, read by the button's disabled state, its explanation chain and the
   * handler's own re-check -- the handler re-reads it after its awaits rather than trusting the
   * click, since a template or audience can change while three creates are in flight.
   *
   * The audience is part of it, unlike the per-send Stage button's own guard: dispatch refuses a
   * send with no audience, and this path creates several in a row, so letting it start would fail
   * partway and leave some sends staged and others not.
   */
  protected readonly canStageSequence = computed(
    () =>
      this.sequenceStagingState() !== 'staging' &&
      // Not while later sends are still being written: staging snapshots the list, so it would
      // stage the sends written so far and report the series done.
      this.surveySequenceState() !== 'generating' &&
      // Nor while the audience is being replaced: `emailAudience()` still holds the old row.
      !this.emailAudienceWriteInFlight() &&
      // Nor while the hero image is still uploading: every draft would be cloned without it.
      !this.surveyHeroUploading() &&
      // Nor over the single Stage button's own in-flight or unconfirmed create: send 1 is the same
      // brief, so a series create beside it could clone a second draft. A restarted series is
      // written on NEW briefs, so a hold left on the original brief no longer applies to it (its
      // acknowledgment lives in the single-send controls a restart hides).
      (this.surveySeriesRestarted() || !this.emailStagingHeld()) &&
      // The WHOLE planned series: after a write that failed partway, the sends that did land stay
      // on screen for review, but staging them would ship a series without its later emails.
      this.surveySequenceComplete() &&
      // And every one of them written: the count above says the sends EXIST, not that any of them
      // carries copy. Staging without it sends `subject` and `bodyHtml` up empty, and upstream
      // documents both as optional, so each draft would keep the cloned template's own words.
      // `canStageEmail` has always held this rule for the single send.
      this.sequenceSendsHaveCopy() &&
      !this.sequenceHasHeldSend() &&
      this.emailBriefOutput() !== null &&
      this.activeFoundationSlug() !== '' &&
      this.selectedEmailTemplateId() !== '' &&
      this.emailAudience()?.status === 'built'
  );

  /**
   * Whether this survey series has started reaching HubSpot: a send staged, staging, held, or a
   * workflow building. From then on the audience is LOCKED (and the email count with it): every
   * draft and the workflow were built against it, and nothing can re-point them, so changing it
   * would leave HubSpot sending to lists the page no longer shows. Starting over is the way out.
   */
  protected readonly surveySeriesStarted = computed(
    () =>
      this.sequenceStagedBriefIds().length > 0 ||
      this.sequenceStagingState() === 'staging' ||
      this.sequenceHasHeldSend() ||
      this.surveySingleSendStaged() ||
      this.sendWorkflowState() === 'building'
  );

  /**
   * Whether the single Stage button put THIS brief's draft in HubSpot, or may be about to (in
   * flight or unconfirmed). A series opens on the same brief, whose existing draft campaign-service
   * would hand back unchanged, so a new count or rewrite would show copy HubSpot never sends. A
   * restart moves the series to new briefs.
   */
  protected readonly surveySingleSendStaged = computed(
    () =>
      this.isSurvey() &&
      !this.surveySeriesRestarted() &&
      (this.emailStagingHeld() || this.singleSendStagedScopes().has(this.currentStageScope()) || this.surveySingleSendRestored())
  );

  /** Whether this survey send was restored from an earlier session, so its draft may already exist. */
  protected readonly surveySingleSendRestored = computed(
    () => this.isSurvey() && !this.surveySeriesRestarted() && this.restoredSendScopes().has(this.currentStageScope())
  );

  /** A survey written as a SERIES: Write all and Stage all own its copy, so the single path hides. */
  protected readonly surveySeriesMode = computed(() => (this.surveySupportsSeries() && this.surveyEmailCount() > 1) || this.surveySeriesRestarted());

  /**
   * Whether this survey's series was started over. Its emails then live on NEW briefs (`-rN`),
   * so even a one-email survey or report stages through the series path: the single Stage button
   * addresses the page's ORIGINAL brief, whose draft campaign-service would hand back unchanged.
   */
  protected readonly surveySeriesRestarted = computed(() => {
    this.seriesRestartVersion();
    const brief = this.emailBriefOutput();
    return this.isSurvey() && brief !== null && this.readSeriesRestart(this.activeFoundationSlug(), brief.eventDetails?.slug ?? '') > 0;
  });

  /** Whether a survey series is staging, or holds a send, so the single Stage button must wait. */
  protected readonly sequenceLocksSingleSend = computed(() => this.sequenceStagingState() === 'staging' || this.sequenceHasHeldSend());

  /** Whether every send the operator planned has been written -- not just some of them. */
  protected readonly surveySequenceComplete = computed(() => {
    const sends = this.surveySequenceSends();
    return sends.length > 0 && sends.length === this.surveySequenceStages().length;
  });

  /**
   * Whether the whole series can be written right now.
   *
   * The brief is required because every send is a copy of it under a different stage; the
   * foundation because a brief is stored under one.
   */
  protected readonly canGenerateSurveySequence = computed(
    () =>
      // Not once a send is staged: campaign-service hands back a brief's existing draft on a
      // second create, so a rewrite would show new copy while HubSpot kept sending the old.
      this.sequenceStagedBriefIds().length === 0 &&
      // Nor over a send held unconfirmed: its draft may exist, and rewriting would clear the hold
      // and reuse the same brief. Start the series over, which writes on new briefs.
      !this.sequenceHasHeldSend() &&
      !this.surveySingleSendStaged() &&
      !this.sequenceNeedsRestart() &&
      this.surveySequenceState() !== 'generating' &&
      this.sequenceStagingState() !== 'staging' &&
      this.sendWorkflowState() !== 'building' &&
      this.emailBriefOutput() !== null &&
      this.activeFoundationSlug() !== ''
  );

  /**
   * Whether the workflow can be built: two sends or more, every one of them staged. Upstream
   * refuses a send with no draft anyway; checking here keeps the button from inviting a request
   * that can only fail, and the hint beside it says what is missing.
   */
  protected readonly canBuildSequenceWorkflow = computed(() => {
    const sends = this.surveySequenceSends();
    const staged = this.sequenceStagedBriefIds();
    return (
      this.sendWorkflowState() !== 'building' &&
      // Once per series: the create is not idempotent, so a second click builds a second workflow.
      this.sendWorkflowResult() === null &&
      !this.sendWorkflowUnconfirmed() &&
      this.sequenceStagingState() !== 'staging' &&
      // Not during an audience write: the workflow enrols the lists campaign-service reads now.
      !this.emailAudienceWriteInFlight() &&
      this.activeFoundationSlug() !== '' &&
      sends.length > 1 &&
      this.surveySequenceComplete() &&
      sends.every((send) => staged.includes(send.briefId)) &&
      this.sequenceDatesComplete()
    );
  });

  /**
   * Each send's body as it will be STAGED, keyed by brief id, so the review panel shows the same
   * cleaned HTML the draft receives rather than the raw generated markup.
   */
  /** One row per written send, joined here so the template reads values rather than calling lookups. */
  protected readonly surveySequenceRows = computed<CampaignSequenceSendRow[]>(() => {
    const bodies = this.surveySequenceBodies();
    const buttons = this.surveySequenceButtons();
    const staged = this.sequenceStagedBriefIds();
    return this.surveySequenceSends().map((send) => ({
      send,
      bodyHtml: bodies.get(send.briefId) ?? '',
      button: buttons.get(send.briefId) ?? null,
      staged: staged.includes(send.briefId),
    }));
  });

  protected readonly surveySequenceBodies = computed<ReadonlyMap<string, string>>(() => {
    const brief = this.emailBriefOutput();
    return new Map(this.surveySequenceSends().map((send) => [send.briefId, this.sequenceSendContent(brief, send).bodyHtml]));
  });

  /**
   * Each send's call-to-action button as it will be STAGED ('' when none is), keyed by brief id.
   * Staged separately from the body, so the review panel shows it separately too -- otherwise the
   * operator approves a draft whose button they never saw.
   */
  protected readonly surveySequenceButtons = computed<ReadonlyMap<string, { text: string; url: string }>>(() => {
    const brief = this.emailBriefOutput();
    return new Map(
      this.surveySequenceSends().map((send) => {
        const content = this.sequenceSendContent(brief, send);
        return [send.briefId, { text: content.buttonText, url: content.buttonUrl }];
      })
    );
  });

  // --- The send workflow: one HubSpot workflow that sends a staged SERIES -------------------
  //
  // A single email is staged, scheduled and sent on its own. A series is not: its sends happen in
  // order, days apart, to one enrolled audience, and that schedule is a HubSpot concept. So the
  // series is handed to HubSpot as a workflow rather than three drafts an operator schedules by
  // hand and keeps in step.

  /** Name for the new workflow. Left empty, the build names it after the campaign: `<name> - Workflow`. */
  protected readonly sendWorkflowForm = new FormGroup({
    name: new FormControl<string>('', { nonNullable: true }),
  });

  /**
   * One send date per written send, keyed `date-<index>` in send order. Rebuilt whenever a series
   * is written, since its length is the series'.
   */
  protected readonly sequenceDatesForm = new FormRecord<FormControl<string>>({});

  /** The dates as typed, as a signal so Build's enabled state follows them. */
  private readonly sequenceDateValues = toSignal(this.sequenceDatesForm.valueChanges, { initialValue: {} as Partial<Record<string, string>> });

  /**
   * Whether every send has its date. campaign-service needs one per wait-until-date step of the
   * workflow it copies -- the source's own dates belong to another campaign -- and refuses a
   * missing one with a 409, so Build waits for all of them.
   */
  protected readonly sequenceDatesComplete = computed(() => {
    const values = this.sequenceDateValues();
    return this.surveySequenceSends().every((_send, index) => (values[`date-${index}`] ?? '').trim() !== '');
  });
  protected readonly sendWorkflowState = signal<CampaignSurveySendWorkflowState>('idle');
  protected readonly sendWorkflowError = signal<string>('');
  protected readonly sendWorkflowResult = signal<CampaignSendWorkflowResult | null>(null);

  /**
   * Whether a send can be staged right now.
   *
   * All three are REQUIRED by the upstream contract, not by preference: the brief because
   * creation posts to `/projects/{slug}/briefs/{id}/campaigns` and there is no
   * create-without-a-brief route; the template because `hubspot.go:281-283` refuses a blank
   * `sourceEmailId`; the slug because briefs are project-scoped and authorised per project.
   */
  protected readonly canStageEmail = computed(
    () =>
      this.emailBriefOutput() !== null &&
      this.selectedEmailTemplateId() !== '' &&
      this.activeFoundationSlug() !== '' &&
      // The audience is a real upstream precondition, not just UI copy: campaign-service's
      // `resolveBuiltAudience` refuses to stage when the brief has no BUILT audience. Without
      // this the Stage button is enabled, the HubSpot draft work begins, and the refusal comes
      // back as a generic staging error after the fact.
      //
      // The STATUS, not merely a non-null row: upstream's three states are `building`, `built`
      // and `failed`, and a build that ends in `failed` still yields an audience object. Gating
      // on existence alone would re-admit the exact refusal this guard exists to prevent.
      this.emailAudience()?.status === 'built' &&
      // Not while that audience is being REPLACED. A re-attach or a replacement compose leaves the
      // old row `built` until its reply lands, so staging then cloned a draft against the list the
      // operator was in the middle of replacing.
      !this.emailAudienceWriteInFlight() &&
      this.emailStaging() !== 'staging' &&
      // Not over an UNRESOLVED stage: its draft may still be created, so a retry could duplicate it.
      !this.emailStagingUnresolved() &&
      // A generation IN FLIGHT, not just a staging one. `onStageEmailSend` reads `emailCopy()`
      // unconditionally, and a regeneration clears it only when the response lands -- so staging
      // during one sends the PREVIOUS copy while the operator watches new copy being written.
      // That draft reads as plausible and is simply the wrong content, which is the failure mode
      // this panel keeps having to close.
      this.emailCopyState() !== 'generating' &&
      this.abTestCopyState() !== 'generating' &&
      // Nor while the hero image is still uploading: the draft would be cloned without it.
      !this.surveyHeroUploading() &&
      // A survey series' first send IS this brief: while the series is staging, or holds a send
      // whose draft may exist, a single-send create could clone a second draft for it.
      !this.sequenceLocksSingleSend() &&
      // Email may stage the template as it is; a survey email has to carry its generated copy.
      // So does a newsletter: its template is the PREVIOUS ISSUE, so a draft staged without copy
      // is last issue's newsletter under this issue's name. `onStageEmailSend` already refused
      // it, but the button stayed enabled and did nothing when pressed.
      //
      // STAGEABLE, not merely present: a copy object whose subject or body came back blank leaves
      // that field as the template wrote it, which is the same wrong-content draft one field at a
      // time. One predicate, shared with the series' own per-send check.
      (!(this.isSurvey() || this.isNewsletter()) || this.emailCopyStageable()) &&
      // A newsletter's header choice must be complete: an upload still running, or a link that
      // is not a usable URL, would stage the issue under the previous header while the operator
      // believes they replaced it.
      // So must each image slot's, for the same reason.
      this.newsletterImagesReady()
  );

  /**
   * Whether the channel is usable at all for this project.
   *
   * `enabled: false` is the steady state wherever HubSpot is not connected, not a failure, so it
   * renders as "connect HubSpot" rather than an error. Starts null meaning UNKNOWN — only a
   * response can settle it, and rendering either answer before one arrives would be a guess.
   */
  protected readonly emailChannelEnabled = signal<boolean | null>(null);
  /**
   * Whether a newsletter's brand-newsletters read answered for the current foundation: the
   * issues come from the brand's HubSpot portal, so an answer proves the channel is connected.
   * Kept apart from `emailChannelEnabled`, which `loadEmailTemplatesIfNeverAnswered` reads as
   * "the template search has never answered": setting that flag from this read made a later
   * switch to the Email surface skip the search and leave the picker blank. Cleared on a
   * foundation switch, like the flag.
   */
  protected readonly newsletterChannelProven = signal(false);

  /**
   * The project slug the CURRENT template search was issued against.
   *
   * Separate from `activeFoundationSlug` on purpose. The "not connected" copy names the project
   * that was queried, and the foundation is switchable while a response is in flight — reading
   * the live slug would name whichever foundation the user has since moved to, which is the
   * opposite of the point. Written at dispatch and only by the generation-current response.
   */
  protected readonly emailSearchProjectSlug = signal<string>('');

  /**
   * Names the project the search actually queried, for the "connect HubSpot" empty state.
   *
   * campaign-service answers the same typed 404 for an absent connection row and for a project id
   * that does not exist (the typed 404 both cases share), so "not connected" and "no such
   * project" are indistinguishable here. Naming the slug is what makes a typo visible instead of
   * being reported as a missing integration.
   *
   * The slug — not the display name — because the slug is the identifier that was sent, and it is
   * the thing that can be mistyped; a name would be resolved from local context and would look
   * correct even when the queried id was wrong.
   */
  protected readonly emailNotConnectedMessage = computed<string>(() => {
    const slug = this.emailSearchProjectSlug();
    // The empty-slug search is refused before dispatch, so this is defensive only: naming nothing
    // is still better than rendering "project ''".
    return slug
      ? `HubSpot is not connected for “${slug}”. Connect it for this foundation to stage an email.`
      : 'Connect HubSpot for this foundation to stage an email.';
  });

  /**
   * Why the survey surface has no template, when that is a terminal state rather than a load in
   * progress: not connected, a failed read, or a portal with no marketing emails. '' otherwise.
   * The survey surface hides the picker, so without this those states read as an endless search.
   */
  protected readonly surveyTemplateProblem = computed<string>(() => {
    if (this.emailTemplatesLoading() || this.selectedEmailTemplateId() !== '') {
      return '';
    }
    if (this.emailChannelEnabled() === false) {
      return this.emailNotConnectedMessage();
    }
    const error = this.emailTemplatesError();
    if (error) {
      return error;
    }
    const templates = this.emailTemplates();
    if (templates !== null && templates.length === 0) {
      return 'This HubSpot portal has no marketing emails to clone. Add one in HubSpot, then try again.';
    }
    // `autoSelectSurveyTemplate` never takes one of this page's own staged drafts, so a listing of nothing else leaves
    // the selection empty: said here, or the line would read "Finding a template" for good.
    // Only for the portal's own listing: `autoSelectSurveyTemplate` ignores a list narrowed by an earlier email search,
    // and such a search can return exactly the staged drafts while a finished template is merely filtered out.
    if (
      this.emailTemplateSubmittedQuery() === '' &&
      templates !== null &&
      templates.length > 0 &&
      templates.every((template) => isAppStagedEmailDraft(template))
    ) {
      // A capped listing shows only the most recent emails, so an older finished one may exist beyond it: say what was
      // seen rather than claiming the whole portal holds none.
      return this.emailTemplatesTruncated()
        ? 'The most recent marketing emails in this HubSpot portal are all drafts this page staged earlier, and those are never used as a template. Update a finished email in HubSpot so it is among the most recent, or add one, then try again.'
        : 'Every marketing email in this HubSpot portal is a draft this page staged earlier, and those are never used as a template. Add a finished email in HubSpot, then try again.';
    }
    return '';
  });

  /**
   * What HubSpot said about the drafts of the series on screen, named by send, as one sentence; '' when nothing.
   *
   * Read from the rows, so warnings from an earlier staging attempt are still shown once a retry has skipped those drafts.
   */
  protected readonly sequenceDraftWarnings = computed<string>(() =>
    this.surveySequenceSends()
      .flatMap((send) => (send.warnings ?? []).map((warning) => `${send.label}: ${warning}`))
      .join(' ')
  );

  /**
   * Whether the hero image is fixed for the series on screen: while its drafts are being created, and once any of them
   * exists. Every send of a series carries the same hero; changing it between a failed send and its retry would stage the
   * remaining drafts with a different banner from the ones already created. Starting the series over (`onStartSeriesOver`)
   * releases it; writing the emails again cannot, since a rewrite is refused once a send is staged.
   */
  //
  // A single send too: once it is staging, staged, held or restored, staging again reuses its draft rather than applying a
  // replacement, so a changed image would only change the preview. `surveySeriesStarted` is the one statement of "this
  // survey has a draft", and its Start the series over is what releases the lock.
  protected readonly surveyHeroLocked = computed(() => this.surveySeriesStarted() || this.emailStaging() === 'staging');

  /** The survey surface's template line: its problem, or that the search is still running. */
  protected readonly surveyTemplateHint = computed<string>(() => this.surveyTemplateProblem() || 'Finding a template in this portal to clone.');

  /** Whether a send of the series on screen is held because its draft never confirmed. */
  protected readonly sequenceHasHeldSend = computed(() => this.surveySequenceSends().some((send) => this.sequenceUnresolvedBriefIds().includes(send.briefId)));

  protected readonly activeProgramTypeConfig = computed(() => this.programTypes.find((pt) => pt.id === this.selectedProgramType()) ?? this.programTypes[0]);
  protected readonly activeDeliveryTypeConfig = computed(() => this.deliveryTypes.find((dt) => dt.id === this.selectedDeliveryType()) ?? this.deliveryTypes[0]);

  /**
   * Whether the Email delivery type is the one on screen.
   *
   * One computed rather than repeated `=== 'email'` comparisons, and the template is the
   * reason: the two container bindings are INVERSIONS of each other, which is where a mistake
   * would hide. `isEmail()` / `!isEmail()` reads as the opposition it is.
   */
  protected readonly isEmail = computed(() => this.selectedDeliveryType() === 'email');

  /** Survey & Report — the surface whose brief is written from a pasted document, not a scraped event. */
  protected readonly isSurvey = computed(() => this.sendSurface() === 'survey');
  /** Newsletter: one issue of a brand's recurring newsletter, cloned from its previous issue. */
  protected readonly isNewsletter = computed(() => this.sendSurface() === 'newsletter');

  /**
   * Both SEND surfaces: email and survey.
   *
   * They share one container because they share the pipeline -- the same tabs, the same audience
   * builder, the same HubSpot staging, the same draft link. What differs is where the facts come
   * from (a scraped event page vs a pasted source document) and which stage vocabulary the picker
   * offers, and each of those is handled where it differs rather than by a second container.
   *
   * Written as "not paid" rather than "email or survey" deliberately: paid is the surface with a
   * genuinely different page, so a fourth send surface should join this one automatically rather
   * than silently render nothing.
   */
  protected readonly isEmailLike = computed(() => this.selectedDeliveryType() !== 'paid-marketing');

  /**
   * The send container's tab set: `CAMPAIGN_EMAIL_TABS`, minus Audience for a newsletter, which
   * reuses its previous issue's lists and has no Audience step.
   *
   * It reads ONE fact, whether the send is a newsletter, and deliberately not which container is
   * showing. Both containers stay MOUNTED, so a list keyed on `isEmail()` would describe *the
   * page* rather than *this container*: while Paid Marketing is showing, the hidden Email tablist
   * would render the unfiltered four — including the Optimize button this channel must never
   * offer — and the keyboard handler's bounds would disagree with the DOM it indexes into.
   * Because the set can now shrink, the surface switch moves `selectedEmailTab` off a tab the new
   * set does not have (see the delivery-type subscription).
   *
   * Email drops **Optimize** because the tab has no meaning here, not because it is unbuilt.
   * Optimize drives keyword and status actions, and `HubSpotDispatcher` implements no
   * `StatusToggler`: campaign create STAGES a draft that a human reviews and sends, so nothing
   * is running to pause. A Pause/Resume would be answered `ErrToggleUnsupported` → 400, over
   * keyword and metrics data that is not this channel's to begin with.
   *
   * Monitor stays, and as of #1699 it RENDERS: campaign-service reads HubSpot email metrics
   * (`HubSpotDispatcher.ReadMetrics`, LFXV2-3058) and `/api/campaigns/brief/metrics` forwards
   * them. That route and its BFF controller already existed on main; what this PR adds is the
   * Angular CONSUMER -- `emailMetricsRows` below and the panel that renders it. An earlier
   * version of this note said the PR built the route, which would have left later work treating
   * this component as the owner of an endpoint it only calls.
   *
   * It is still NOT the paid Monitor component: a backend capability does not imply a frontend
   * one. `MonitoringTabComponent`'s `PlatformType` is
   * `'google' | 'linkedin' | 'reddit' | 'meta'`, none of which is HubSpot.
   */
  protected readonly emailTabs = computed<readonly CampaignTabOption[]>(() =>
    this.isNewsletter() ? CAMPAIGN_EMAIL_TABS.filter((tab) => tab.id !== 'audience') : CAMPAIGN_EMAIL_TABS
  );

  /** The breadcrumb's program crumb; a newsletter is its own campaign kind, with no delivery crumb. */
  protected readonly programBreadcrumbLabel = computed(() =>
    this.isNewsletter() ? CAMPAIGN_NEWSLETTER_PROGRAM_OPTION.label : this.activeProgramTypeConfig().breadcrumbLabel
  );

  /** Where the newsletter's recipients stand on Implement, and what to suggest when they cannot be reused. */
  protected readonly newsletterAudienceState = signal<CampaignNewsletterAudienceState>('idle');
  protected readonly newsletterAudienceSuggestion = signal<CampaignNewsletterAudienceSuggestion | null>(null);
  protected readonly newsletterAudienceError = signal('');
  /** The previous issue whose lists the newsletter was sent to, when they were reused as they were. */
  protected readonly newsletterAudiencePrecedent = signal('');
  /**
   * Name of the previous issue the newsletter is cloned from: the first previous newsletter ticked
   * on the Plan tab. Implement shows it instead of a template picker, because the template was
   * already chosen there.
   */
  protected readonly newsletterTemplateName = signal('');
  /**
   * The previous issue's header image, from the same brand-newsletters read that names the issue
   * being cloned: what "Keep" keeps, shown beside the header control; null until read or when the
   * previous issue opens with text.
   */
  protected readonly newsletterPreviousHeader = signal<AudienceHeaderImage | null>(null);
  /**
   * The previous issue's content images, from the same read: the issue's image slots, which the
   * staged draft keeps in place unless a slot is given its own image. Empty until read or when the
   * previous issue's content has no images.
   */
  protected readonly newsletterPreviousBodyImages = signal<AudienceContentImage[]>([]);
  /**
   * NEWSLETTER only: the image links in the issue's notes, in order, each offered to the image
   * slot of the same number (product feedback, Dec 7: fill the slots from the notes).
   */
  protected readonly newsletterNoteImageLinks = computed<string[]>(() =>
    this.isNewsletter() ? noteImageLinks(this.emailBriefOutput()?.eventDetails?.sourceText) : []
  );
  /**
   * Whether the issue is cloned from the brand's latest newsletter, as the brand-newsletters read
   * says: null until it answers (or when no previous issue is ticked). campaign-service reports the
   * header and content images of the latest issue only (`header_image` / `body_images`), so for an
   * older one there is nothing to show or replace: the image controls give way to a note and the
   * draft keeps that issue's images where they were.
   */
  protected readonly newsletterTemplateIsLatest = signal<boolean | null>(null);
  /** Whether the header and image controls are offered: on a newsletter, unless it is cloned from an older issue. */
  protected readonly newsletterImagesEditable = computed<boolean>(() => this.isNewsletter() && this.newsletterTemplateIsLatest() !== false);
  /**
   * What the Implement step says in place of the image controls for an issue cloned from an older
   * newsletter. The issue's name comes from HubSpot, so it is put in with `split`/`join`: through
   * `String.replace` a `$&` or `$'` in it would be read as a replacement pattern.
   */
  protected readonly newsletterImagesLatestOnlyNote = computed<string>(() =>
    NEWSLETTER_IMAGES_LATEST_ONLY_NOTE.split('{name}').join(this.newsletterTemplateName() || NEWSLETTER_IMAGES_UNNAMED_TEMPLATE)
  );
  /** How many image slots the issue has: one per previous content image and per notes link past them, capped. */
  private readonly newsletterImageSlotCount = computed<number>(() =>
    newsletterImageSlotCount(this.newsletterPreviousBodyImages().length, this.newsletterNoteImageLinks().length)
  );
  /**
   * The image slots' choices, by slot, as the slot controls report them. Merged slot by slot and
   * never emptied by a slot going away: a slot unmounts while the previous issue is read again, and
   * its choice must be there when it mounts again. Cleared only when the issue changes (see
   * `newsletterImageScope`).
   */
  private readonly newsletterBodyImageChoiceStore = signal<ReadonlyMap<number, NewsletterBodyImageChoice>>(new Map());
  /**
   * The image slots' choices the issue stages with, in slot order: only those of slots the issue
   * still has, and none when the issue is cloned from an older newsletter or the choices were made
   * for another issue.
   */
  protected readonly newsletterBodyImageChoices = computed<NewsletterBodyImageChoice[]>(() => {
    if (!this.newsletterImagesEditable() || !this.newsletterImageChoicesCurrent()) return [];
    const count = this.newsletterImageSlotCount();
    return [...this.newsletterBodyImageChoiceStore().values()].filter((choice) => choice.slot <= count).sort((a, b) => a.slot - b.slot);
  });
  /** The header image the issue is staged with, as the header control reports it. Keep, until the operator chooses otherwise. */
  private readonly newsletterHeaderChoiceStore = signal<NewsletterHeaderImageChoice>(NEWSLETTER_HEADER_KEEP_CHOICE);
  /** The header choice the issue stages with: the reported one, or keep for an older issue or another issue's choice. */
  protected readonly newsletterHeaderChoice = computed<NewsletterHeaderImageChoice>(() =>
    this.newsletterImagesEditable() && this.newsletterImageChoicesCurrent() ? this.newsletterHeaderChoiceStore() : NEWSLETTER_HEADER_KEEP_CHOICE
  );
  /**
   * The issue the image choices above were made for: the brief handed over from Plan, by identity.
   * The header and image controls live inside the Implement step and are destroyed on a trip to
   * Plan or Monitor; when they mount again they are handed these choices back
   * (`newsletterHeaderRestore` / `newsletterBodyImagesRestore`) rather than starting over at
   * "keep" and overwriting them, but only for the same issue.
   *
   * Keyed on the hand-over, not on `emailBriefId`: the id lands after Implement is shown, so a
   * choice reported before the save finished would be stamped '' and dropped later, and two
   * unsaved issues would both be ''. The hand-over object is set once per Plan hand-over and is
   * the same object through the save.
   */
  private readonly newsletterImageChoicesBrief = signal<CampaignBriefOutput | null>(null);
  private readonly newsletterImageChoicesCurrent = computed<boolean>(() => this.newsletterImageChoicesBrief() === this.emailBriefOutput());
  /**
   * Bumped whenever the issue's image choices are discarded: a new hand-over from Plan, a
   * foundation switch, a discarded brief (all through `resetEmailBriefDerivedState`). The header
   * and image controls are drawn inside `@for` over `newsletterImageScopes`, so a bump replaces any
   * mounted control with a fresh one rather than leaving it showing the discarded choices.
   */
  private readonly newsletterImageScope = signal(0);
  protected readonly newsletterImageScopes = computed<number[]>(() => [this.newsletterImageScope()]);
  /** The header choice to restore into a re-mounted header control; null for another issue or none yet. */
  protected readonly newsletterHeaderRestore = computed<NewsletterHeaderImageChoice | null>(() =>
    this.newsletterImageChoicesCurrent() ? this.newsletterHeaderChoiceStore() : null
  );
  /**
   * The slot choices to restore into the images control, read by each slot when IT mounts, so a
   * slot that comes back (after a re-read of the previous issue, or a trip to another tab) gets
   * its latest choice. Empty for another issue.
   */
  protected readonly newsletterBodyImagesRestore = computed<NewsletterBodyImageChoice[]>(() =>
    this.newsletterImageChoicesCurrent() ? [...this.newsletterBodyImageChoiceStore().values()] : []
  );
  /** The mounted header control, for the preview's `Change image` to bring into view and focus. */
  private readonly newsletterHeaderControl = viewChild(NewsletterHeaderImageComponent);
  /** The mounted images control, for the preview's `Change images` to bring into view and focus. */
  private readonly newsletterBodyImagesControl = viewChild(NewsletterBodyImagesComponent);
  /**
   * The preview's strip of content images, one entry per image slot: the picture the draft will
   * carry at the slot's `[Image N]` line, with what the preview says about it. The body frame loads
   * nothing on purpose, so the slot lines in it are text; this is where each slot's picture is
   * SEEN, outside the frame, loaded only from the URL the slot control vouches for (`previewUrl`:
   * a HubSpot host, a local `blob:` of the picked file, a trusted link host) and named otherwise.
   */
  protected readonly newsletterBodyImagePreviews = computed<NewsletterBodyImagePreview[]>(() =>
    this.newsletterBodyImageChoices().map((choice) => ({
      slot: choice.slot,
      src: choice.previewUrl,
      alt: choice.alt || choice.previous?.alt || `Image ${choice.slot}`,
      caption: newsletterBodyImagePreviewCaption(choice),
    }))
  );
  /**
   * What the preview says above the body about the issue's header image: which header the draft
   * opens with and, for an upload, whether it has arrived. Beside the picture when one is loaded,
   * in its place when the image is named rather than fetched (see `NewsletterHeaderImageChoice`).
   */
  protected readonly newsletterHeaderPreviewCaption = computed<string>(() => {
    // Cloned from an older newsletter: no header choice applies, and the header kept is THAT
    // issue's, which "the previous issue" would misname. See `newsletterTemplateIsLatest`.
    if (this.isNewsletter() && !this.newsletterImagesEditable()) {
      const name = this.newsletterTemplateName();
      return name === '' ? NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION_UNNAMED : NEWSLETTER_OLDER_ISSUE_HEADER_CAPTION.split('{name}').join(name);
    }
    const choice = this.newsletterHeaderChoice();
    const name = choice.previewName;
    switch (choice.mode) {
      case 'upload':
        if (name === '') return 'Upload an image to replace the previous issue’s header';
        return choice.ready ? `${name} replaces the previous issue’s header` : `Uploading ${name}…`;
      case 'link':
        if (name === '') return 'Enter an image link to replace the previous issue’s header';
        return `Image from ${name} replaces the previous issue’s header; it is copied into HubSpot when the draft is staged`;
      default:
        return name === '' ? 'The previous issue’s header is kept' : `The previous issue’s header is kept: ${name}`;
    }
  });
  /**
   * Whether the header control may offer an upload. The BFF admits a creative-asset upload when
   * ANY platform's asset capability is on, which the email surface has no read of; a connected
   * HubSpot channel is the signal this page does have, and a refused upload still comes back as
   * the BFF's own sentence in the control. null (unknown) keeps the picker held, as the control says.
   */
  protected readonly newsletterHeaderUploadAvailable = computed<boolean | null>(() =>
    this.isNewsletter() ? (this.emailChannelEnabled() ?? (this.newsletterChannelProven() || null)) : null
  );
  /** When each of the Implement step's runs began (epoch ms), for the progress panel's elapsed time. */
  protected readonly newsletterAudienceStartedAt = signal<number | null>(null);
  protected readonly emailCopyStartedAt = signal<number | null>(null);
  protected readonly emailStagingStartedAt = signal<number | null>(null);
  /**
   * The progress panel on a newsletter's Implement step (product feedback, 2026-12-03): the
   * recipients attach and the draft are written on arrival, and the HubSpot draft is created on
   * Stage, each behind a portal read of tens of seconds. null while nothing is running, so the
   * panel appears only when there is a wait to explain. Optimistic steps, not a progress channel:
   * see `NewsletterProgressComponent`.
   */
  protected readonly newsletterImplementProgress = computed<NewsletterProgressStep[] | null>(() => {
    if (!this.isNewsletter()) return null;
    const audienceState = this.newsletterAudienceState();
    const copyState = this.emailCopyState();
    const staging = this.emailStaging();
    if (audienceState !== 'loading' && copyState !== 'generating' && staging !== 'staging') return null;
    const labels = CAMPAIGN_NEWSLETTER_PROGRESS_LABELS;
    const recipients: NewsletterProgressStep = { key: 'recipients', label: labels.recipients, state: 'pending' };
    if (audienceState === 'loading') recipients.state = 'active';
    else if (audienceState === 'attached' || this.emailAudience()?.status === 'built') recipients.state = 'done';
    else if (audienceState === 'suggested') Object.assign(recipients, { state: 'skipped', hint: 'Confirm the suggested recipients under Send audience.' });
    else if (audienceState === 'failed') Object.assign(recipients, { state: 'failed', hint: 'See Send audience to set them again.' });
    const draft: NewsletterProgressStep = { key: 'draft', label: labels.draft, state: 'pending' };
    if (copyState === 'generating') draft.state = 'active';
    else if (this.emailCopy() !== null) draft.state = 'done';
    else if (copyState === 'error') Object.assign(draft, { state: 'failed', hint: 'See the message under Email content.' });
    const stage: NewsletterProgressStep = { key: 'staging', label: labels.staging, state: 'pending' };
    if (staging === 'staging') stage.state = 'active';
    else if (staging === 'done') stage.state = 'done';
    else if (staging === 'error') Object.assign(stage, { state: 'failed', hint: 'See the message under Stage Email Draft.' });
    return [recipients, draft, stage];
  });
  /** When the running Implement step began, for the panel's elapsed time; null when nothing runs. */
  protected readonly newsletterImplementProgressStartedAt = computed<number | null>(() => {
    if (this.newsletterAudienceState() === 'loading') return this.newsletterAudienceStartedAt();
    if (this.emailCopyState() === 'generating') return this.emailCopyStartedAt();
    if (this.emailStaging() === 'staging') return this.emailStagingStartedAt();
    return null;
  });
  /**
   * Why Stage is disabled, in one sentence, or '' when it is not. Shown as text beside the
   * button, not as a hover tooltip, which keyboard and screen-reader users could not reach. The
   * ladder is the same order `canStageEmail` checks in, so the first unmet condition is named.
   * A newsletter's common case is the recipients attach still running on arrival, which used to
   * read as "an audience write on the Audience tab", a tab the surface does not have.
   */
  protected readonly emailStageBlockedReason = computed<string>(() => {
    if (this.emailBriefOutput() === null) return this.briefRequiredHint;
    if (this.selectedEmailTemplateId() === '') {
      // Branches on the SURFACE, because the survey one hides the picker: "choose a template"
      // would send the operator looking for a control that is not there.
      if (this.isSurvey()) return this.surveyTemplateHint();
      if (this.isNewsletter()) return 'Tick a previous newsletter on the Plan tab: it is the template this issue is cloned from.';
      return 'Choose a template to clone.';
    }
    if (this.activeFoundationSlug() === '') return 'Select a foundation to stage this send under.';
    // Must not depend on `emailStagingMessage`: `cancelStagingPoll` clears that while the
    // unresolved hold stays, which left Stage disabled with no reason.
    if (this.emailStagingUnresolved()) return 'The last stage ended without an answer — check HubSpot, then confirm below.';
    const newsletterWait = 'Waiting for the recipients to attach. Staging opens as soon as that finishes.';
    // Before the audience-state branches: on a first compose the audience is still null, and
    // "compose it first" told the operator to do what was running.
    if (this.emailAudienceWriteInFlight()) {
      return this.isNewsletter()
        ? newsletterWait
        : 'An audience write is still running on the Audience tab (possibly started for another email or project) — wait for it to finish before staging.';
    }
    const audience = this.emailAudience();
    if (audience === null) {
      if (!this.isNewsletter()) return 'Compose the send audience on the Audience tab first.';
      // A newsletter has no Audience tab: its recipients are set in the Send audience block.
      switch (this.newsletterAudienceState()) {
        case 'loading':
          return newsletterWait;
        case 'suggested':
          return 'Confirm the recipients with Use these recipients above.';
        case 'failed':
          return 'The recipients could not be attached. See Send audience above to set them again.';
        default:
          return 'The recipients are not set yet. See Send audience above.';
      }
    }
    if (audience.status === 'building') return 'The audience is unconfirmed — reconcile the lists it created before staging.';
    if (audience.status !== 'built') {
      return this.isNewsletter()
        ? 'The recipients could not be attached. See Send audience above to set them again.'
        : 'The audience failed — compose it again on the Audience tab before staging.';
    }
    if (this.emailCopyState() === 'generating' || this.abTestCopyState() === 'generating') return 'Wait for the copy to finish generating before staging.';
    if (this.surveyHeroUploading()) return 'Wait for the hero image to finish uploading before staging.';
    if (this.sequenceLocksSingleSend()) return 'The email series below is staging or has an unconfirmed draft for this campaign — finish it first.';
    // STAGEABLE, not merely present, as `canStageEmail` checks it: a blank subject or body is named here too.
    if (this.isSurvey() && !this.emailCopyStageable()) return 'Generate the email content first. A survey email is written from its source text.';
    if (this.isNewsletter() && !this.emailCopyStageable()) return "Generate the newsletter content first, or the draft keeps the previous issue's content.";
    if (this.isNewsletter() && !this.newsletterHeaderChoice().ready) {
      return "Finish the header image above: wait for the upload, enter a full image link, or keep the previous issue's header.";
    }
    if (this.isNewsletter() && this.newsletterBodyImageChoices().some((choice) => !choice.ready)) {
      return "Finish the images above: wait for each upload, enter a full image link, or keep the previous issue's image.";
    }
    return '';
  });
  /**
   * Who the newsletter issue goes to, and who is kept off it: each attached list by name, size and
   * its own HubSpot rules. A newsletter has no Audience tab, and its recipients are attached for
   * the operator rather than by them, so without this the only thing on screen before staging to
   * tens of thousands of subscribers was "Master list 3797". See `describeNewsletterAudience`.
   */
  protected readonly newsletterAudienceIncludes = signal<AudienceSelectionSummaryItem[]>([]);
  protected readonly newsletterAudienceExcludes = signal<AudienceSelectionSummaryItem[]>([]);
  protected readonly newsletterAudienceDescribing = signal(false);
  protected readonly newsletterAudienceDescribeError = signal<string | null>(null);
  /** Bumped by every describe, so a slower earlier read cannot overwrite a later audience's lists. */
  private newsletterAudienceDescribeGeneration = 0;

  /** The hint under the email type on Implement, per send surface. */
  protected readonly emailTypeHint = computed(() => {
    if (this.isSurvey()) {
      return 'Change the asset type above the planner — each one is its own brief.';
    }
    if (this.isNewsletter()) {
      return 'Change the brand or the issue on the Plan tab — each issue is its own brief.';
    }
    return 'Change the type above the planner — each stage is its own brief.';
  });

  /**
   * Rows from the brief's metrics read, narrowed to the email channel.
   *
   * `null` means NOT YET READ, which is distinct from a read that returned no rows: the first
   * renders the loading state, the second says nothing has been staged. Collapsing them into an
   * empty array would report "no emails staged" to someone whose request is still in flight.
   */
  protected readonly emailMetrics = signal<BriefMetrics | null>(null);

  /** `error` covers only a failed REQUEST. A row that could not be measured is a successful read. */
  protected readonly emailMetricsState = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');

  /** Operator-facing text for a failed request — empty in every other state. */
  protected readonly emailMetricsError = signal<string>('');

  /**
   * Screen-reader announcement for the metrics read.
   *
   * The Refresh button's feedback is otherwise purely visual — a spinner appears, numbers change —
   * so a screen-reader user who activates it is told nothing about whether it is running, finished
   * or failed. This mirrors `emailTemplatesAnnouncement`, and its region is mounted outside the
   * `@switch` for the reason documented there: an aria-live element inserted with its text already
   * present is not reliably announced.
   *
   * Empty in `idle`, so it stays silent on the tabs and states where no read has happened.
   */
  protected readonly emailMetricsAnnouncement = computed<string>(() => {
    switch (this.emailMetricsState()) {
      case 'loading':
        return 'Reading email performance';
      case 'error':
        return this.emailMetricsError();
      case 'loaded': {
        const rows = this.emailMetricsRows().length;
        if (rows === 0) {
          return 'No email staged for this brief';
        }
        const measured = this.emailMetricsOkRows().length;
        // Says what was MEASURED against what exists, because that difference is the whole point
        // of the panel and a count alone would imply every row carried numbers.
        return `Email performance updated: ${measured} of ${rows} staged ${rows === 1 ? 'email' : 'emails'} reporting numbers`;
      }
      default:
        return '';
    }
  });

  /**
   * Only the rows this tab is about.
   *
   * A brief is shared across delivery types, so its metrics read returns the paid campaigns too.
   * Rendering those under a tab labelled Email would show Google Ads spend as email performance —
   * numbers that are real, plausible, and about a different campaign entirely, which is the exact
   * substitution the placeholder this panel replaces existed to avoid.
   *
   * Filtered on the upstream platform token `hubspot`, which is why `BriefMetricsRow.platform` is
   * typed `string` rather than `CampaignPlatform` — the ad-platform union has no member for it.
   */
  protected readonly emailMetricsRows = computed<BriefMetricsRow[]>(() => (this.emailMetrics()?.rows ?? []).filter((row) => row.platform === 'hubspot'));

  /**
   * Rows carrying an actual measurement.
   *
   * The predicate reaches all the way to `metrics.email`, and that depth is load-bearing: it must
   * be the SAME predicate the totals are summed over. Stopping at
   * `metrics !== undefined` is not enough: a row whose `metrics` exists WITHOUT an `email` object passes
   * this filter, was then skipped by the reducer, and was counted on BOTH sides of the
   * partial-coverage comparison — which therefore never fired. The totals silently covered fewer
   * emails than the panel claimed, and where such a row was the only one the reducer's zero seed
   * survived and six confident zeroes rendered as a measurement. That is precisely the
   * substitution this panel exists to prevent, reintroduced one layer in.
   *
   * For a `hubspot` row this shape is a CONTRACT VIOLATION, not an expected state:
   * `internal/platform/hubspot/statistics.go` constructs `Email` unconditionally on every success
   * return, so no upstream path yields an `ok` HubSpot row without it. It is excluded defensively
   * — a row that cannot be measured must not be counted as measured — and the problem bucket
   * below keeps it visible rather than letting it vanish from the panel.
   */
  protected readonly emailMetricsOkRows = computed<BriefMetricsRow[]>(() =>
    this.emailMetricsRows().filter((row) => row.status === 'ok' && row.metrics?.email !== undefined)
  );

  /**
   * Rows that are staged but carry no measurement yet.
   *
   * This is the state #1699 exists to keep visible. campaign-service classifies "HubSpot answered
   * successfully and reported nothing" as `not_ready`, NOT as a failure, because on this channel
   * dispatch stages a DRAFT and a human presses send in HubSpot afterwards — so every read before
   * that moment looks exactly like this. Rendering it as zeros would claim an email was sent to
   * nobody's interest; rendering it as an error would send an operator to investigate a healthy
   * integration. It is neither, and it gets its own row treatment.
   */
  protected readonly emailMetricsPendingRows = computed<BriefMetricsRow[]>(() => this.emailMetricsRows().filter((row) => row.status === 'not_ready'));

  /**
   * The pending panel's heading, pluralised here rather than in the template: the noun and the
   * verb change together, and expressing that inline is the nested ternary the rules forbid.
   */
  protected readonly emailMetricsPendingTitle = computed<string>(() => {
    const count = this.emailMetricsPendingRows().length;
    return count === 1 ? `${count} draft has no numbers yet` : `${count} drafts have no numbers yet`;
  });

  /**
   * One line per pending row: the campaign's name, then campaign-service's reason.
   *
   * The metrics row carries only `campaign_id` (upstream's `BriefMetricsRow` has no name), so the
   * name is looked up in the campaign list this page holds and the id is shown when no row names
   * it. That list (`briefCampaigns`) is read for the PAID brief, not the email one, so on this
   * channel the id is what usually shows today; the lookup costs nothing and starts paying the
   * moment a list for the email brief is loaded, or upstream adds the name to the row.
   */
  protected readonly emailMetricsPendingItems = computed<{ id: string; label: string; reason: string }[]>(() => {
    const names = new Map((this.briefCampaigns() ?? []).map((campaign) => [campaign.id, campaign.campaign_name]));
    return this.emailMetricsPendingRows().map((row) => ({
      id: row.campaign_id,
      label: names.get(row.campaign_id) || row.campaign_id,
      reason: row.reason || 'No detail was reported for this campaign.',
    }));
  });

  /**
   * Rows whose read could not be completed — surfaced apart from the measured totals.
   *
   * Defined as the COMPLEMENT of measured-and-pending rather than as an allow-list of
   * `connection_problem | failed | unsupported`. An allow-list silently drops anything it does not
   * enumerate, and two such rows exist: an `ok` row missing its `email` object, and any status
   * campaign-service adds later. `BriefMetricsRowStatus` is a closed union in TypeScript, so the
   * compiler cannot catch an upstream addition — with an allow-list the new status matched no
   * bucket, and because `emailMetricsRows()` was non-empty the empty state was suppressed too, so
   * the operator got a header and a Refresh button over nothing. The complement inverts that
   * failure mode from invisible to surfaced, which is the only safe direction for a row the panel
   * does not understand.
   */
  protected readonly emailMetricsProblemRows = computed<BriefMetricsRow[]>(() =>
    this.emailMetricsRows().filter((row) => !(row.status === 'ok' && row.metrics?.email !== undefined) && row.status !== 'not_ready')
  );

  /**
   * Channel totals, summed ONLY over measured rows.
   *
   * Returns `null` when nothing is measured, so the template renders the empty state rather than a
   * row of confident zeroes. `cost_micros` is deliberately absent: this channel bills no per-send
   * cost and the issue is explicit that pacing does not exist here.
   */
  protected readonly emailMetricsTotals = computed<CampaignServiceEmailMetrics | null>(() => {
    const rows = this.emailMetricsOkRows();
    if (rows.length === 0) {
      return null;
    }
    return rows.reduce<CampaignServiceEmailMetrics>(
      (acc, row) => {
        const email = row.metrics?.email;
        // Cannot fire: `emailMetricsOkRows` already requires `metrics.email`. Kept because the two
        // predicates must not drift — a filter and a reducer disagreeing about what "measured"
        // means is exactly the defect this replaced — and because the narrowing is needed anyway.
        if (email === undefined) {
          return acc;
        }
        return {
          sent: acc.sent + email.sent,
          delivered: acc.delivered + email.delivered,
          opens: acc.opens + email.opens,
          clicks: acc.clicks + email.clicks,
          bounces: acc.bounces + email.bounces,
          unsubscribes: acc.unsubscribes + email.unsubscribes,
        };
      },
      { sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0 }
    );
  });

  /**
   * Whether every measured row reports nothing sent.
   *
   * `sent === 0` is what separates the two cases the issue insists must not be conflated. HubSpot
   * answered, so this is not "not ready" — but it counted no sends, so opens and clicks of 0 are
   * not a performance result either. Only with `sent > 0` does a 0% open rate mean what it looks
   * like it means.
   */
  protected readonly emailMetricsNothingSent = computed<boolean>(() => {
    const totals = this.emailMetricsTotals();
    return totals !== null && totals.sent === 0;
  });

  /**
   * Rates, computed only where the denominator makes them meaningful.
   *
   * Every rate is `null` rather than 0 when its denominator is 0. A displayed `0.0%` is a claim
   * that the thing was measured and found to be zero; for an email nobody has sent, that claim is
   * false. Open and click rates are taken over DELIVERED rather than sent, which is what HubSpot's
   * own reporting does — an email that bounced was never a chance to open.
   */
  protected readonly emailMetricsRates = computed<{ delivery: number | null; open: number | null; click: number | null; bounce: number | null }>(() => {
    const totals = this.emailMetricsTotals();
    if (totals === null) {
      return { delivery: null, open: null, click: null, bounce: null };
    }
    const perSent = (value: number): number | null => (totals.sent === 0 ? null : (value / totals.sent) * 100);
    const perDelivered = (value: number): number | null => (totals.delivered === 0 ? null : (value / totals.delivered) * 100);
    return {
      delivery: perSent(totals.delivered),
      open: perDelivered(totals.opens),
      click: perDelivered(totals.clicks),
      bounce: perSent(totals.bounces),
    };
  });
  /**
   * Word-boundary matchers, cached by term.
   *
   * The same few patterns were recompiled for every template on every rank -- up to 500 rows,
   * and once per selection click, since the splice makes ranking re-run when the selection
   * changes. Terms come from the event and change only when the brief does, so the cache stays
   * small and needs no invalidation: a new brief simply asks for different keys.
   */
  private readonly boundaryMatchers = new Map<string, RegExp>();

  /**
   * Whether Refresh can actually load anything.
   *
   * `idle` is two different states wearing one name: a Monitor parked by a reset whose owned row
   * is still resolvable (recoverable -- Refresh works), and a genuine no-brief context where
   * `loadEmailMetrics` resolves `briefId === ''` and early-returns to the same idle it started
   * from. Gating on `state !== 'loading'` alone renders an enabled button beside the second one,
   * which gives an operator -- and a screen-reader user -- no way to tell "nothing to load" from
   * "the load failed silently".
   *
   * Mirrors BOTH preconditions `loadEmailMetrics` enforces -- a non-empty foundation slug and a
   * resolvable brief id, resolved the same way (signal first, ownership fallback second) -- so
   * the two cannot disagree about whether a refresh is possible.
   */
  protected readonly canRefreshEmailMetrics = computed<boolean>(() => {
    if (this.emailMetricsState() === 'loading') {
      return false;
    }
    // The slug is the OTHER precondition `loadEmailMetrics` enforces: it early-returns to idle
    // when `projectSlug === ''`, so without this the button offered a refresh that could only
    // land back where it started. Checked first, because it holds regardless of how the brief id
    // resolves.
    if (this.activeFoundationSlug() === '') {
      return false;
    }
    if (this.emailBriefId() !== '') {
      return true;
    }
    // Establishes the dependency: the fallback below reads an untracked Map.
    this.knownBriefIdsVersion();
    const brief = this.emailBriefOutput();
    if (brief === null) {
      return false;
    }
    const key = this.ownershipKey(this.activeFoundationSlug(), brief);
    return key !== null && (this.knownBriefIds.get(key)?.id ?? '') !== '';
  });

  public constructor() {
    // Re-read what the newsletter's recipients are whenever the attached audience changes: a list
    // attached from the previous issue, one confirmed from the suggestion, one restored with a
    // saved brief. Keyed on the row, so a re-render of the same audience reads nothing.
    toObservable(
      computed(() => {
        const audience = this.emailAudience();
        return this.isNewsletter() && audience?.status === 'built'
          ? [
              this.activeFoundationSlug(),
              audience.id,
              audience.version,
              audience.platformMasterListId ?? '',
              (audience.suppressionListIds ?? []).join(','),
            ].join('|')
          : '';
      })
    )
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.describeNewsletterAudience());

    // The Optimize tab's negative-keyword and keyword-targeting results belong to this page's (project, brief): the same
    // address the tab is given. Reported from here, not from the tab, because the tab is destroyed
    // whenever another tab is open, and a switch made there would otherwise never clear anything.
    // The brief id goes empty while a Proceed save runs (and stays empty after a failed one); the
    // service treats an empty brief as the same project's, so that is never read as a brief switch.
    // Removed keywords and LinkedIn bid currencies are project-level, so they are scoped by the project alone.
    toObservable(computed(() => `${this.activeFoundationSlug()}\u0000${this.briefPersistence().briefId ?? ''}`))
      .pipe(takeUntilDestroyed())
      .subscribe((scope) => {
        const [projectSlug, briefId] = scope.split('\u0000');
        this.negativeKeywordsService.setScope(projectSlug, briefId);
        this.keywordTargetingService.setScope(projectSlug, briefId);
        this.removedKeywordsService.setScope(projectSlug);
        this.linkedInBidCurrencyService.setScope(projectSlug);
      });
    this.destroyRef.onDestroy(() => {
      // Leaving the page abandons a series being written or staged: the loops re-check the
      // generation after every await, so none of them creates another HubSpot draft for a page
      // that no longer exists.
      this.surveySequenceGeneration++;
      // The preview's object URL holds the picked file in memory until it is revoked, and an upload still on the wire
      // must not write its answer into a page that is gone.
      this.surveyHeroGeneration++;
      this.releaseSurveyHeroPreview();
      this.negativeKeywordsService.releaseScope();
      this.keywordTargetingService.releaseScope();
      this.removedKeywordsService.releaseScope();
      this.linkedInBidCurrencyService.releaseScope();
    });

    // Discard the persistence state when the selected foundation changes — see
    // `activeFoundationSlug`. The generation bump is what stops a save already in flight for the
    // previous foundation from writing its outcome under the new one; clearing the signal is what
    // removes a banner that already landed.
    //
    // `skip(1)` because `toObservable` replays the CURRENT slug on subscribe, and the foundation
    // the page opened with is not a switch: `projectQueryParamGuard` has already resolved it
    // before this component exists. Without the skip, a brief proceeded in the same tick as the
    // first change detection would have its save dropped by a generation bump that represents
    // nothing. The computed dedupes by value, so only real changes reach here.
    //
    // `briefOutput` and `selectedTab` are deliberately left alone, unlike `resetToPlanning`. The
    // brief describes an EVENT, not a foundation, and throwing away a generated brief on a stray
    // sidebar click would destroy real work to fix a labelling problem. The consequence is that
    // proceeding after a switch files that brief under the newly selected foundation, which is
    // the only foundation the user has actually asked for by then.
    toObservable(this.activeFoundationSlug)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => {
        // Only the DISPLAY counter. `ownershipGeneration` is deliberately not bumped: this
        // handler clears the banner but leaves `knownBriefIds` alone, because the map is keyed by
        // foundation and each one's ids stay valid for it. Bumping it here would make an
        // in-flight save that lands after a switch fail the ownership guard and drop the id of a
        // row it just created — so returning to that foundation and proceeding again would be
        // refused as unowned. A switch relabels which foundation is on screen; it discards
        // nothing, which is exactly the distinction that counter exists to draw.
        this.briefPersistenceGeneration++;
        this.briefPersistence.set(this.idlePersistence);

        // The picker is per-FOUNDATION and must not survive a switch. `searchEmailTemplates`
        // already refuses a MISSING slug so one portal's templates cannot stand in for another's
        // — but a CHANGED slug is the same hazard and that guard does not see it: the results are
        // already on screen, labelled with whichever foundation is now selected.
        //
        // `selectedEmailTemplateId` is the one that must not be missed. It becomes
        // `hubspotConfig.sourceEmailId` on create, so a stale selection stages a send that clones
        // foundation A's email into foundation B's portal — 404 if the user cannot reach it, and
        // silently wrong if they can.
        // Bumping the search generation is what makes the clears below STICK. Clearing the
        // signals alone cannot stop a request already in flight for the previous foundation:
        // it resolves afterwards, still passes `isCurrent()`, and repopulates the list under
        // the new foundation — the cross-portal leak this handler exists to prevent, and the
        // one `searchEmailTemplates` documents as the hazard its guard cannot see.
        this.emailSearchGeneration++;
        // Cleared here too, and this is NOT redundant with the subscribe arms: BOTH of the
        // set-false calls sit INSIDE their `isCurrent()` guards, so a response the generation
        // bump above just invalidated returns before either runs. Without this line the
        // spinner would hang until the user happened to search again — the bump closes the
        // cross-portal leak and would otherwise open a stuck-loading state in its place.
        this.emailTemplatesLoading.set(false);
        this.emailTemplates.set(null);
        this.emailTemplateQuery.set('');
        this.emailTemplateSubmittedQuery.set('');
        this.emailTemplatesTruncated.set(false);
        this.emailChannelEnabled.set(null);
        this.newsletterChannelProven.set(false);
        this.emailTemplatesError.set(null);
        // The brand scope is per-search, and "Show all" was a choice about the previous portal.
        this.emailTemplatesScoped.set(false);
        this.emailTemplatesShowAll.set(false);
        this.emailTemplatesShowOtherEditions.set(false);
        this.emailTemplatesScopeFellBack.set(false);
        this.emailTemplatesHiddenCount.set(0);
        this.emailSearchScopeKey = '';
        this.selectedEmailTemplateId.set('');
        this.selectedEmailTemplateRow.set(null);
        // The brief-derived state too. `emailBriefId` is scoped to a (project, event) row, and
        // `ensureEmailBriefId` returns the cached id when set -- so carrying it across a
        // foundation switch points the audience build, the copy generation and the staged draft
        // at the PREVIOUS foundation's brief while the page says the new one. Silently, because
        // every call still succeeds against that row.
        this.resetEmailBriefDerivedState();
        // Cleared with the rest: it names the project in the "not connected" copy, and the
        // previous foundation's slug must not survive into a message rendered under the new one.
        this.emailSearchProjectSlug.set('');

        // The campaign list is per-(foundation, brief) and must not survive a switch either. It
        // was written only by `loadBriefCampaigns` and cleared by nothing, so Optimize stayed
        // mounted rendering the PREVIOUS brief's campaigns under the new foundation — with
        // `projectSlug` already switched and `briefId` cleared to '', which is the address every
        // row's pause/resume is sent to. Acting on one of those rows would aim a money-affecting
        // write at a campaign under an address that does not describe it.
        //
        // The generation bump is what makes these clears stick, exactly as above: a list request
        // already in flight for the previous foundation resolves afterwards and would repopulate
        // the panel under the new one.
        this.briefCampaignsGeneration++;
        this.briefCampaigns.set(null);
        this.briefCampaignsStale.set(false);
        // The bump above invalidates any list read still out, so its answer can no longer clear this
        // flag; left set, the Implement panel would say "Checking…" for good (#4983).
        this.briefCampaignsLoading.set(false);
        this.briefCampaignsToggleEnabled.set(false);
        this.briefCampaignsDemandGenEnabled.set(null);
        this.briefCampaignsGoogleChannelsEnabled.set(null);
        this.briefCampaignsGoogleCreativeEnabled.set(null);
        this.briefCampaignsRedditCreativeEnabled.set(null);
        this.briefCampaignsRedditAssetUploadEnabled.set(null);
        this.briefCampaignsMetaCreativeEnabled.set(null);
        this.briefCampaignsRedditConversionPixelEnabled.set(null);
        this.briefCampaignsRedditConversionEventEnabled.set(null);
        this.briefCampaignsMetaAssetUploadEnabled.set(null);
        this.briefCampaignsGoogleAssetUploadEnabled.set(null);
        this.briefCampaignsLinkedInAssetUploadEnabled.set(null);
        this.briefCampaignsLinkedInTargetingEditEnabled.set(null);
        this.briefCampaignsLinkedInAccountSelectionEnabled.set(null);
        this.briefCampaignsLinkedInDailyCapEnabled.set(null);
        this.briefCampaignsLinkedInVariantCopyEnabled.set(null);
        this.briefCampaignsLinkedInCallToActionEnabled.set(null);
        this.briefCampaignsLinkedInTextAdsEnabled.set(null);
        this.briefCampaignsLinkedInVideoAdsEnabled.set(null);
        this.briefCampaignsLinkedInTargetingEnabled.set(null);
        this.briefCampaignsLinkedInScheduleUpdateEnabled.set(null);
        this.briefCampaignsRedditScheduleUpdateEnabled.set(null);
        this.briefCampaignsGoogleScheduleUpdateEnabled.set(null);
        this.briefCampaignsMetaScheduleUpdateEnabled.set(null);
        this.briefCampaignsRedditTargetingUpdateEnabled.set(null);
        this.briefCampaignsRedditEntityStatusEnabled.set(null);
        this.briefCampaignsRedditAdCreativeUpdateEnabled.set(null);
        this.briefCampaignsRedditKeywordAddEnabled.set(null);
        this.briefCampaignsGoogleKeywordAddEnabled.set(null);
        this.briefCampaignsMetaAdAddEnabled.set(null);
        this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(null);
        this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(null);
        this.briefCampaignsLinkedInConversionsEnabled.set(null);
        this.briefCampaignsLinkedInLeadGenEnabled.set(null);
        this.briefCampaignsLinkedInCarouselEnabled.set(null);
        this.briefCampaignsLinkedInDocumentEnabled.set(null);
        this.briefCampaignsLinkedInBoostEnabled.set(null);
        this.briefCampaignsLinkedInTargetCostEnabled.set(null);
        this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(null);
        this.briefCampaignsLinkedInTrafficManualBidEnabled.set(null);
        this.briefCampaignsLinkedInEngagementEnabled.set(null);
        this.briefCampaignsLinkedInLocationFacetEnabled.set(null);
        this.briefCampaignsLinkedInCreativeRotationEnabled.set(null);
        this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(null);
        this.briefCampaignsMicrosoftAssetUploadEnabled.set(null);
        this.briefCampaignsBiddingEnabled.set(null);
        this.briefCampaignsMicrosoftScheduleEnabled.set(null);
        this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(null);
        this.briefCampaignsTwitterCreateEnabled.set(null);
        this.briefCampaignsTwitterGeoTargetsEnabled.set(null);
        this.briefCampaignsTwitterWebsiteConversions.set(null);
        this.briefCampaignsMetaInstagramDsaEnabled.set(null);
        this.briefCampaignsMetaAudienceTargetingEnabled.set(null);
        this.briefCampaignsMetaCallToActionEnabled.set(null);
        this.briefCampaignsMetaLeadFormsEnabled.set(null);
        this.briefCampaignsMetaCarouselEnabled.set(null);
        this.briefCampaignsMetaCarouselCardLinksEnabled.set(null);
        this.briefCampaignsMetaCarouselVideoEnabled.set(null);
        this.briefCampaignsMetaLeadFormMediaEnabled.set(null);
        this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(null));
        this.briefCampaignsMetaVideoEnabled.set(null);
        this.briefCampaignsMetaVideoThumbnailEnabled.set(null);
        this.briefCampaignsMetaInterestTargetingEnabled.set(null);
        this.briefCampaignsMetaBehaviorTargetingEnabled.set(null);
        this.briefCampaignsMetaLocaleTargetingEnabled.set(null);
        this.briefCampaignsMetaRegionTargetingEnabled.set(null);
        this.briefCampaignsMetaAdScheduleEnabled.set(null);
        this.briefCampaignsMetaFrequencyCapEnabled.set(null);
        this.briefCampaignsMetaDeviceTargetingEnabled.set(null);
        this.briefCampaignsMetaOsTargetingEnabled.set(null);
        this.briefCampaignsMetaConversionEventEnabled.set(null);
        this.briefCampaignsMetaOptimizationGoalEnabled.set(null);
        this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(null);
        this.briefCampaignsMetaWebsiteLeadsEnabled.set(null);
        this.briefCampaignsMetaAttributionSettingEnabled.set(null);
        this.briefCampaignsMetaCustomAudiencesEnabled.set(null);
        this.briefCampaignsRedditCustomAudiencesEnabled.set(null);
        this.briefCampaignsRedditTargetingExclusionsEnabled.set(null);
        this.briefCampaignsRedditSubCountryGeoEnabled.set(null);
        this.briefCampaignsRedditBidStrategiesEnabled.set(null);
        this.briefCampaignsRedditTargetingLookupEnabled.set(null);
        this.briefCampaignsGoogleGeoTargetTypeEnabled.set(null);
        this.briefCampaignsGoogleCountdownEnabled.set(null);
        this.briefCampaignsGoogleFrequencyCapEnabled.set(null);
        this.briefCampaignsGoogleDemandGenChannelsEnabled.set(null);
        this.briefCampaignsGoogleCombinedAudiencesEnabled.set(null);
        this.briefCampaignsGoogleContentSuitabilityEnabled.set(null);
        this.briefCampaignsGoogleTrackingEnabled.set(null);
        this.briefCampaignsGoogleTotalBudgetEnabled.set(null);
        this.briefCampaignsRedditDemographicsEnabled.set(null);
        this.briefCampaignsRedditPlacementsEnabled.set(null);
        this.briefCampaignsRedditBudgetTypeEnabled.set(null);
        this.briefCampaignsRedditPixelListEnabled.set(null);
        this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(null);
        this.briefCampaignsRedditAllowCommentsEnabled.set(null);
        this.briefCampaignsRedditDisplayUrlEnabled.set(null);
        this.briefCampaignsRedditAttributionWindowEnabled.set(null);
        this.briefCampaignsRedditEventTrackersEnabled.set(null);
        this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(null);
        this.briefCampaignsRedditNegativeKeywordsEnabled.set(null);
        this.briefCampaignsRedditAdGroupBudgetsEnabled.set(null);
        this.briefCampaignsRedditSpendCapEnabled.set(null);
        this.briefCampaignsRedditLeadGenerationEnabled.set(null);
        this.briefCampaignsRedditManualCpmCpvEnabled.set(null);
        this.briefCampaignsRedditAdPerVariantEnabled.set(null);
        this.briefCampaignsRedditTargetingResolutionEnabled.set(null);
        this.briefCampaignsRedditVideoEnabled.set(null);
        this.briefCampaignsRedditCarouselEnabled.set(null);
        this.briefCampaignsGoogleAudienceSegmentsEnabled.set(null);
        this.briefCampaignsGoogleConversionActionsEnabled.set(null);
        this.briefCampaignsGoogleDemandGenAudienceEnabled.set(null);
        this.briefCampaignsGoogleDisplayAudiencesEnabled.set(null);
        this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(null);
        this.briefCampaignsGoogleGeoSearchEnabled.set(null);
        this.briefCampaignsMultiCampaignPlatforms.set(null);
        this.briefCampaignsCapabilityRead.set('unknown');
        // Cleared with the list. A failure banner belongs to the read that produced it; leaving it
        // set would report the previous foundation's outage against a foundation never queried.
        this.briefCampaignsUnavailable.set(false);

        // Reload if the operator is SITTING on the picker. The clears above are correct, but
        // on their own they leave a blank panel in front of someone who never navigated: the
        // entry load lives in `selectTab`, which only runs on a tab transition. Nothing else
        // re-evaluates it after a switch, so the picker stayed empty until they navigated
        // away and back. Guarded, so a switch into a foundation whose channel is off still
        // renders that answer rather than looping on it.
        if (this.isEmailLike() && this.selectedEmailTab() === 'implementation') {
          this.loadEmailTemplatesIfNeverAnswered();
        }

        // Same shape one tab over, but the claim is narrower than the picker's above, and
        //
        // `resetEmailBriefDerivedState` has already run in this handler, so the previous
        // foundation's numbers are gone either way -- this is NOT protection against stale
        // numbers under a new name. Nor is it a cross-foundation guarantee: the fallback in
        // `loadEmailMetrics` keys the ownership cache on the CURRENT foundation's slug, so
        // after a switch it usually misses, `briefId` resolves to '', and the panel legitimately
        // lands back in idle until a brief is re-established there.
        //
        // What it does buy is the SAME-foundation round-trip, where the owned brief is still
        // resolvable: the panel repopulates instead of sitting empty until the operator
        // navigates away and back. `loadEmailMetrics` re-reads its own context and handles the
        // no-brief case, so it is safe to call unconditionally either way.
        if (this.isEmailLike() && this.selectedEmailTab() === 'insights') {
          this.loadEmailMetrics();
        }

        // Same reasoning for Optimize, and it is the same bug the picker had: the entry load lives
        // in `selectTab`, which only runs on a tab transition, so an operator SITTING on Optimize
        // through a switch would be left with the blank panel the clears above just produced until
        // they navigated away and back. `loadBriefCampaigns` re-reads its own context and handles
        // the no-brief case, so it is safe to call unconditionally here.
        if (this.selectedDeliveryType() === 'paid-marketing' && this.selectedTab() === 'optimization') {
          this.loadBriefCampaigns();
        }
      });

    // Mirror the program control into the signal. A program switch changes the whole
    // brief context (URL scrape, copy), so it resets the brief + returns to planning.
    // The first selector. Newsletter switches the SEND SURFACE and leaves the program alone; a
    // program type switches the program and leaves Newsletter for Email.
    this.selectorForm.controls.programPicker.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value === 'newsletter') {
        if (this.selectorForm.controls.deliveryType.value !== 'newsletter') {
          this.selectorForm.controls.deliveryType.setValue('newsletter');
        }
        return;
      }
      if (this.selectorForm.controls.deliveryType.value === 'newsletter') {
        this.selectorForm.controls.deliveryType.setValue('email');
      }
      if (value !== this.selectorForm.controls.programType.value) {
        this.selectorForm.controls.programType.setValue(value);
      }
    });

    this.selectorForm.controls.programType.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      // Keep the first selector in step when the program moves on its own (a restore adopting the
      // brief's program), except on the newsletter surface, where the selector says Newsletter.
      if (this.selectorForm.controls.programPicker.value !== 'newsletter' && this.selectorForm.controls.programPicker.value !== value) {
        this.selectorForm.controls.programPicker.setValue(value, { emitEvent: false });
      }
      if (value === this.selectedProgramType()) {
        return;
      }
      this.selectedProgramType.set(value);
      // A restore adopting the brief's OWN program is not the user switching programs, so it must
      // not discard the brief being restored or the ownership recorded for it.
      if (this.adoptingRestoredProgram) {
        return;
      }
      // Before the planner is recreated under the new program: it would otherwise prefill the old
      // program's event URL from `?event=` and offer that brief here (#4756), the carry-over the
      // recreation exists to prevent.
      this.clearEventUrlParam();
      this.resetToPlanning();
    });

    // Mirror the delivery-type control into the signal. Preserve ALL in-progress state on BOTH
    // sides of an Email <-> Paid Marketing round-trip: each container stays mounted (hidden via
    // an inline [style.display] binding, which wins the cascade over the `flex` utility that
    // otherwise overrides [hidden]), so we must NOT touch briefOutput OR either selectedTab.
    // Resetting a tab here would swap that side's inner @switch and destroy the
    // currently-mounted tab component (e.g. ImplementationTabComponent with its own
    // form/budget/creation state); leaving both alone means returning to either delivery type
    // restores the tab it was on, with its state.
    //
    // The two sides keep SEPARATE tab signals rather than sharing one, because their tab sets
    // differ: Email has no Optimize (see emailTabs). A shared signal would leave the page on
    // a tab this side does not render after a switch away from Optimize — a blank panel with a
    // tablist that agrees with nothing.
    // The email-type control drives the existing handler rather than duplicating it: the guard
    // against a no-op change, the generation bump and the copy reset all live there, and a second
    // copy of that sequence is one edit away from disagreeing with the first.
    this.selectorForm.controls.emailType.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.onSelectEmailType(value);
    });

    // Same shape as the email-type stream above, and for the same reason: the no-op guard and the
    // copy invalidation live in the handler, so a second copy of that sequence here is one edit
    // away from disagreeing with it.
    this.selectorForm.controls.emailSegment.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.onSelectEmailSegment(value);
    });

    // Both pickers that change what a stage SENDS are locked while one is in flight. Invalidating
    // the generation (as both handlers do) stops the UI from reporting the abandoned stage, but it
    // cannot recall a create already on the wire: `onStageEmailSend` snapshots the copy before its
    // awaits, so switching mid-stage cloned a HubSpot draft with the PREVIOUS selection's copy.
    // Disabled through the CONTROLS, not a `[disabled]` binding, which fights ReactiveForms.
    toObservable(this.emailStagingHeld)
      .pipe(takeUntilDestroyed())
      .subscribe((held) => {
        for (const control of [this.selectorForm.controls.emailType, this.selectorForm.controls.emailSegment]) {
          if (held) {
            control.disable({ emitEvent: false });
          } else {
            control.enable({ emitEvent: false });
          }
        }
      });

    // Clearing lives on the control's own stream rather than in a template handler: the
    // checkbox is form-driven now, so a `setValue(false)` from the reset paths must clear the
    // draft exactly like an operator un-ticking the box. A (change) handler would only fire
    // for the click and leave a stale variant B behind after a programmatic reset.
    this.abTestForm.controls.enabled.valueChanges.pipe(takeUntilDestroyed()).subscribe((enabled) => {
      if (!enabled) {
        this.clearAbTestDraft();
        return;
      }
      // Ticking the box IS asking for a variant B, so it is drafted straight away rather than after
      // a second "Generate variant B" click; the three B fields stay editable for review. Only when
      // B is still empty -- a tick never overwrites a variant the operator already wrote or edited.
      // Deferred a tick so `abTestEnabled`, which `canGenerateAbTestCopy` reads, has seen the value.
      queueMicrotask(() => {
        const empty =
          this.abTestForm.controls.subjectB.value.trim() === '' &&
          this.abTestForm.controls.bodyHtmlB.value.trim() === '' &&
          this.abTestForm.controls.preheaderB.value.trim() === '';
        if (empty && this.canGenerateAbTestCopy()) {
          void this.onGenerateAbTestCopy();
        }
      });
    });

    this.selectorForm.controls.deliveryType.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value === this.selectedDeliveryType()) {
        return;
      }
      this.selectedDeliveryType.set(value);

      // The two send surfaces have DISJOINT type lists, so the id selected on one names nothing on
      // the other. Left alone, `selectedEmailStage` resolves to undefined and the brief lookup
      // addresses no row -- the planner then looks permanently empty with no error to explain it.
      // Reset to the surface's own default, which is what a fresh selection on it would show.
      //
      // The CONTROL is reset with the signal, not just the signal: the dropdown renders the
      // `emailType` control, and the signal only feeds the planner. Resetting one alone left the
      // dropdown showing the previous surface's id -- which names no option in this surface's list,
      // so it read as unselected while the planner quietly worked on the default. `emitEvent: false`
      // because the signal is already set; the control's own stream would only re-enter
      // `onSelectEmailType` to find nothing to do.
      //
      // Routed through `onSelectEmailType` rather than setting the signal, because the surfaces
      // are separate brief identities upstream: the type handler is what drops the brief id, the
      // brief and the audience of the stage being left. Set directly, the survey surface kept
      // the email brief on screen and generated and staged against that row.
      //
      // Only when the SURFACE changes. Returning to the surface last used -- the round trip
      // through Paid Marketing -- keeps its selection: its type is valid there, and resetting it
      // discarded a chosen stage's brief, audience and copy.
      if ((value === 'survey' || value === 'email' || value === 'newsletter') && value !== this.sendSurface()) {
        this.sendSurface.set(value);
        // A survey has no A/B control, so a variant B left armed on Email would stage invisibly. A
        // newsletter has a subject-line one, but a variant B written for an event email is not
        // this issue's: either switch disarms it, and the operator opts in again for the issue.
        if ((value === 'survey' || value === 'newsletter') && this.abTestForm.controls.enabled.value) {
          this.abTestForm.controls.enabled.setValue(false);
        }
        const defaultTypeId = defaultSendTypeId(value);
        this.onSelectEmailType(defaultTypeId);
        this.selectorForm.controls.emailType.setValue(defaultTypeId, { emitEvent: false });
        // A newsletter has no Audience tab (`emailTabs`). Left on it, the audience panel stayed
        // on screen with no tab button selected and no way to tell which step this was.
        if (value === 'newsletter' && this.selectedEmailTab() === 'audience') {
          this.selectedEmailTab.set('planning');
        }
      }

      // Re-evaluate the picker on RETURN to email, for the reason the foundation-switch handler
      // documents one condition over: resetting a guard's inputs does nothing if nothing runs it.
      // The switch handler's reload is gated on `selectedDeliveryType()` AS IT READS AT THAT
      // MOMENT, so a foundation switch made while the user is on Paid clears the picker and
      // skips the reload — and no later event re-checked it. Coming back to email/Implement then
      // showed a permanently blank panel: `selectTab` never runs (no tab transition), so nothing
      // reloaded until the user navigated tabs or searched by hand.
      //
      // The same never-answered guard, so a channel-off or failed answer is not retried on every
      // round-trip and a healthy list is not re-fetched.
      if (value !== 'paid-marketing' && this.selectedEmailTab() === 'implementation') {
        this.loadEmailTemplatesIfNeverAnswered();
      }

      // Monitor needs the same treatment, and needs it MORE. Both containers stay mounted and
      // `selectedEmailTab` survives a delivery-type round trip, so `selectTab` never fires and
      // nothing re-read the metrics -- an operator returning to a Monitor tab they never left saw
      // whatever was on screen before. Unlike the picker this is not merely stale-looking: these
      // numbers change when a human presses send in HubSpot, entirely outside this app, which is
      // the whole reason the tab is re-read on every entry rather than cached.
      if (value !== 'paid-marketing' && this.selectedEmailTab() === 'insights') {
        this.loadEmailMetrics();
      }
    });
  }

  /**
   * Set the current tab on the container that OWNS the tablist, named explicitly by the caller.
   *
   * Not inferred from `selectedDeliveryType()`. Both containers are mounted, so the hidden one's
   * buttons still dispatch — and a handler that routes by ambient state writes the hidden
   * tablist's click into the VISIBLE side's signal. `display:none` keeps that out of reach of an
   * ordinary pointer or Tab press, but not of a programmatic `.click()`, which is exactly what
   * an E2E locator resolving a duplicated testid performs.
   */
  protected selectTab(tab: CampaignEmailTab, owner: CampaignDeliveryType): void {
    if (owner === 'email') {
      // Narrowed, never cast: `selectedEmailTab` excludes 'optimization' by type, and the only
      // way to arrive here with it is a caller iterating the wrong list — the very bug the
      // exclusion exists to catch, so it must not be asserted away.
      if (tab !== 'optimization') {
        this.selectedEmailTab.set(tab);
        // Load on ENTRY, not only on proceed. The only other call site is
        // the planning handoff, so arriving at this tab any other way — clicking
        // it directly, or returning after a foundation switch cleared the list — left an
        // empty box, which this file's own comment calls out as reading like a broken
        // channel. Guarded on `null` so it fires once and does not re-run over a list the
        // operator is already searching, and skipped while a request is in flight.
        if (tab === 'implementation') {
          this.loadEmailTemplatesIfNeverAnswered();
          this.generateEmailCopyOnArrival();
        }
        // Re-read on every entry rather than once, unlike the picker above. The picker's contents
        // change only when someone edits templates in HubSpot; these numbers change the moment a
        // human presses send there, which is precisely why an operator opens this tab.
        if (tab === 'insights') {
          this.loadEmailMetrics();
        }
        // On ENTRY rather than on compose. The id has to exist BEFORE the compose request is
        // built -- the tab reads it at dispatch -- so resolving it when the operator presses the
        // button would race the very call that needs it, and lose.
        if (tab === 'audience') {
          this.warmEmailBriefId();
        }
      }
      return;
    }
    // Narrowed, never cast — the same rule the email branch above follows. The paid tablist is
    // built from CAMPAIGN_TABS, which holds no 'audience' entry, so arriving here with it means
    // a caller iterated the wrong list. Selecting it would leave the paid flow on a tab it
    // renders no panel for, which is precisely what the split tab unions exist to reject.
    if (tab === 'audience') {
      return;
    }
    this.selectedTab.set(tab);
    if (tab === 'optimization') {
      // Loaded on ENTRY rather than eagerly: the list is only meaningful once someone is looking
      // at per-campaign controls, and the read costs a query-service round trip. Re-fetched on
      // every entry rather than cached, because a campaign paused in another tab — or indexed
      // since the last look — must not render with a stale status the user then acts on.
      this.loadBriefCampaigns();
    }
    if (tab === 'implementation') {
      // Guarded on "never answered", mirroring `loadEmailTemplatesIfNeverAnswered` on the email
      // path. The capability is a DEPLOYMENT fact, not per-visit state, so re-reading it on every
      // tab entry spends a query-service round trip to learn the same boolean.
      //
      // `null` is exactly the right predicate and needs no extra flag: the foundation-switch
      // effect and `loadBriefCampaigns`' own pre-request clear both reset it to `null`, and a
      // failed read leaves it `null` — so the read still re-fires on every occasion where the
      // answer is genuinely unknown, including a retry after failure.
      //
      // The campaign LIST, unlike the capability, is re-read on every entry, as Optimize does: the
      // Implement tab names the campaigns already created for this event (#4983), and one created or
      // deleted since the last look must show. One request either way: the capability read carries
      // the list when it runs, and the list-only read is used when the capability is known.
      if (this.briefCampaignsDemandGenEnabled() === null) {
        this.loadCreateCapabilities(true);
      } else {
        this.loadBriefCampaigns(false);
      }
    }
  }

  /**
   * Roving-tabindex keyboard navigation over one tablist.
   *
   * The owner is passed in for the same reason `selectTab` takes it, plus one specific to this
   * handler: `currentIndex` comes from the firing tablist's `@for`, and the DOM focus lookup
   * below indexes that same tablist's children. If the bounding list came from ambient state
   * instead, those three would be indexing into collections of different lengths — the email
   * tablist passing index 2 against a four-length list would select Optimize and focus nothing.
   */
  protected onTabKeydown(event: KeyboardEvent, currentIndex: number, owner: CampaignDeliveryType): void {
    // Both send surfaces share the email tab set; only paid has its own (it alone has Optimize).
    const tabs = owner === 'paid-marketing' ? this.tabs : this.emailTabs();
    let newIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      newIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      newIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      newIndex = 0;
    } else if (event.key === 'End') {
      newIndex = tabs.length - 1;
    }

    if (newIndex !== null) {
      event.preventDefault();
      this.selectTab(tabs[newIndex].id, owner);
      if (isPlatformBrowser(this.platformId)) {
        // `event.target` is typed `EventTarget | null`, and the cast asserted it away. Selecting
        // the tab is the part that matters; moving focus is the enhancement, so a synthetic or
        // retargeted event must not take the whole handler down with it.
        const source = event.target instanceof HTMLElement ? event.target : null;
        const target = source?.parentElement?.children[newIndex] as HTMLElement | undefined;
        target?.focus();
      }
    }
  }

  /** Planning discarded its brief: see `twitterCarryDiscarded`. */
  protected onPlanningBriefDiscarded(): void {
    this.carriedTwitterDraft.set(null);
    this.twitterCarryDiscarded = true;
    this.planningEditRequest.set(null);
    this.planningOpenGeneration++;
  }

  /**
   * Open the saved brief on Planning's offer in its editor (#4983).
   *
   * Ownership is recorded FIRST, as `onRestoreSavedBrief` records it, because the edited brief is then
   * saved through the ordinary Proceed path: `persistBrief` sends the recorded id and validator, so
   * the save is an If-Match replace of this row (which resets it to `draft`) followed by the approval
   * `saveBrief` already performs. Without the record the save would be refused as
   * `unowned-brief-exists`, which is the dead end this action exists to remove.
   *
   * When the offer may be older than what this session last wrote (see `recordEditOwnership`), the
   * row is read again instead and THAT is opened, so nobody edits bytes this session already replaced.
   */
  protected onOpenSavedBriefToEdit(offer: CampaignSavedBriefOffer): void {
    this.adoptBriefProgram(offer.brief);
    // The X fields typed on Implement belong to the brief that was there, not to the stored one.
    this.twitterCarryDiscarded = true;
    const key = this.ownershipKey(this.activeFoundationSlug(), offer.brief);
    if (key !== null && !this.recordEditOwnership(key, offer)) {
      // Nothing to open from a fresh read, or the read could not run: let Planning re-read so its offer
      // shows what is stored.
      const refreshOffer = (): void => this.savedBriefRefreshToken.update((token) => token + 1);
      this.readAndOpenSavedBrief(offer.brief, refreshOffer, refreshOffer);
      return;
    }
    this.openInPlanningEditor(offer.brief);
  }

  /**
   * A create job started on the Implement tab (#4983): drop any Open to edit / Edit brief re-read still
   * waiting, whose answer would otherwise switch to Planning and tear down the tab polling that job.
   */
  protected onCreateStarted(): void {
    this.planningOpenGeneration++;
  }

  /**
   * Edit brief, from the Implement tab (#4983): reopen the brief on that tab in Planning's editor.
   *
   * Two paths, decided by `briefOutputEpoch`:
   * - The ownership epoch is unchanged since the handover: Implement's copy is reopened and nothing is
   *   recorded. It already has whatever ownership this page holds — the restore that loaded it, or the
   *   save that created it — and the next Proceed resolves it from `knownBriefIds` as any second
   *   Proceed does.
   * - Another account of the row arrived since: the row is re-read, ownership is recorded from that
   *   read, and the READ brief is opened, so Implement's older bytes are never paired with the newer
   *   validator. If the row is gone the brief on Implement opens (the next save creates); if the read
   *   fails or the row cannot be shown, nothing opens and `editBriefError` says why.
   */
  protected onEditBriefFromImplement(): void {
    const brief = this.briefOutput();
    if (brief === null) return;
    this.editBriefError.set(null);
    const key = this.ownershipKey(this.activeFoundationSlug(), brief);
    if (key !== null && this.briefOutputEpoch !== null && (this.ownershipEpochs.get(key) ?? 0) !== this.briefOutputEpoch) {
      // Another account of the row arrived after this brief was handed over (see `briefOutputEpoch`).
      this.readAndOpenSavedBrief(
        brief,
        (status) => {
          if (status === 'none') {
            this.reopenImplementBrief(brief);
            return;
          }
          this.editBriefError.set('The saved brief could not be opened here, so nothing was opened. Reload the page and open it from the Plan tab.');
        },
        () => this.editBriefError.set('The saved brief could not be read, so nothing was opened. Try Edit brief again.')
      );
      return;
    }
    this.reopenImplementBrief(brief);
  }

  /**
   * Open to edit, from the `unowned-brief-exists` refusal on the Implement tab (#4983).
   *
   * The refusal withholds the stored row's id by design, so the row is READ, exactly as
   * `onReplaceSavedBrief` does, and the stored brief is opened in Planning's editor. The brief this
   * page generated is left as it is: proceeding from the editor replaces it, and Replace saved brief
   * stays on offer until then.
   */
  protected onOpenSavedBriefFromImplement(): void {
    const brief = this.briefOutput();
    // Unreachable while the button is shown: the refusal it answers needed a brief.
    if (brief === null) return;
    this.twitterCarryDiscarded = true;
    this.readAndOpenSavedBrief(
      brief,
      (status) => {
        // Persistence went dark since the refusal: nothing can be opened or saved.
        if (status === 'off') {
          this.briefPersistence.set(this.idlePersistence);
          return;
        }
        // `none`: the row went away, so there is nothing to open and the next Proceed simply
        // creates. `unreadable`: it exists but cannot be shown, so replacing it is the only way on.
        // Both keep Create blocked with `briefId: ''`, as the refusal did.
        this.briefPersistence.set({
          status: 'error',
          briefId: '',
          message:
            status === 'none'
              ? 'The saved brief no longer exists, so there is nothing to open. Go back to Planning and proceed again to save this brief.'
              : 'The saved brief could not be opened. Replace it with this one instead.',
          approved: false,
          ...(status === 'none' ? {} : { conflict: 'unowned-brief-exists' as const }),
        });
      },
      () =>
        this.briefPersistence.set({
          status: 'error',
          briefId: '',
          message: 'The saved brief could not be read, so it was not opened. Try Open to edit again, or replace the saved brief with this one.',
          approved: false,
          conflict: 'unowned-brief-exists',
        })
    );
  }

  /**
   * Hand a brief to the Implementation tab.
   *
   * `alreadyPersisted` suppresses the save, and the RESTORE path sets it. A restored brief came
   * out of campaign-service moments ago, so persisting it again is not a no-op that costs one
   * request: `saveBrief` finds the existing row and PUTs, bumping `version` and spending the
   * ETag for a read the user performed. Worse, what it would write is `fromBriefResponse`'s
   * RECONSTRUCTION rather than the stored bytes — `event_details`, `copy`, `keywords` and
   * `targeting` are opaque `Any` in the service design, and anything in them the adapter does
   * not model would be silently replaced by the narrower shape on the way back out. A restore
   * that quietly rewrites the thing it restored is the one outcome this path must not have.
   */
  protected onProceedToImplementation(
    brief: CampaignBriefOutput,
    alreadyPersisted = false,
    restoredApproved = false,
    supersededNotice: string | null = null
  ): void {
    // BEFORE `briefOutput`, not after. Setting the brief first lets the child's effect run with
    // the stale draft still in place — it seeds from the new brief and then immediately restores
    // the old edits over it, which is the outcome this clear exists to prevent.
    // The draft belongs to the brief it was typed against, and the next line replaces that brief.
    // The child's `eventSlug` guard cannot cover this: a user can return to Planning, refine,
    // and proceed again for the SAME event, so the slugs match and stale edits would silently
    // overwrite the copy just generated. Ordinary Implement/Insights tab switches do not come
    // through here, so they keep the draft — which is the whole point of holding it.
    //
    // The clear is right for everything the brief REGENERATES — refine produces new copy, and the
    // old edits to it belong to the brief being replaced. It is wrong for the two extension lists
    // WHEN THIS BRIEF CARRIES THE ONES THE OPERATOR WAS EDITING: refine hands back the lists it was
    // given, so clearing there restores the generator's originals over their edits. A re-GENERATE
    // for the same event hands back new lists instead, and those edits must not follow. Which of
    // the two happened is decided by `generatorExtensions` below, not by the event slug — the slug
    // is identical in both cases. Carried BEFORE the clear, since the clear is what makes the
    // edits unreachable.
    const handedOver = alreadyPersisted ? brief : this.briefWithCarriedExtensions(brief);
    // From the INCOMING brief and AFTER the carry has read the previous value: this records the
    // generator output the next round of edits will be typed over. Set on every handover, the
    // restore path included — a restored brief's lists are equally the ones the editor opens on,
    // and leaving a previous generation's baseline standing behind it would let edits typed over
    // the restored brief carry onto a later, unrelated generation.
    this.generatorExtensions = this.extensionBaselineOf(brief);
    // The X fields survive a same-event proceed (see `carriedTwitterDraft`); read BEFORE the clear.
    this.carriedTwitterDraft.set(this.twitterCarryDiscarded ? null : this.twitterDraftToCarry(brief));
    this.twitterCarryDiscarded = false;
    this.implementationDraft.set(null);
    this.briefOutput.set(handedOver);
    const handedKey = this.ownershipKey(this.activeFoundationSlug(), handedOver);
    this.briefOutputEpoch = handedKey === null ? null : (this.ownershipEpochs.get(handedKey) ?? 0);
    this.editBriefError.set(null);
    this.selectedTab.set('implementation');
    if (alreadyPersisted) {
      // Bump the generation even though nothing is being saved. `persistBrief` normally does
      // this as its first act, and skipping the save must not also skip the INVALIDATION: a
      // save still in flight for the brief the user just replaced would otherwise match the
      // unchanged generation on return and write its `saved` state and `briefId` onto the
      // restored brief — attributing one brief's id to another. The restored brief is already
      // durable, so the state it lands in is the resting one, not `saving`.
      this.briefPersistenceGeneration++;
      // The restored brief's id is RETAINED, not cleared: it is the page's proof that the brief
      // on screen came out of campaign-service, and the next save sends it so the server will
      // replace that row rather than refusing as unowned (LFXV2-3200). Status stays `off`
      // because nothing is in flight — the id is provenance, not progress.
      const restoredKey = this.ownershipKey(this.activeFoundationSlug(), brief);
      const restoredOwnership = restoredKey === null ? null : (this.knownBriefIds.get(restoredKey) ?? null);
      this.briefPersistence.set({
        // `error` only when the caller says the content on screen and the metadata behind it come
        // from different versions of the row. The id is still carried, exactly as the approval
        // path's refusals carry it: it is the provenance of what is displayed, and dropping it
        // would make the next save create a second row for an event that already has one.
        status: supersededNotice === null ? 'off' : 'error',
        briefId: restoredOwnership?.id ?? null,
        message: supersededNotice,
        // The RESTORED brief's own approval, carried through the restore output. campaign-service
        // refuses a create from an unapproved brief, so filing one as create-ready here would
        // enable a button whose request cannot succeed — the same defect the save path guards,
        // one restore apart. Only this branch is reachable with a restored brief, so the default
        // of false never reaches a genuinely-approved one.
        //
        // A superseded restore is never create-ready, whatever the metadata says: the approval
        // describes the stored row, and the stored row is not what is on screen.
        approved: supersededNotice === null && restoredApproved,
      });
      // AFTER the branch, not before it. This path sets the tab directly, bypassing `selectTab`,
      // so the capability must be asked for here — but the restored brief's id is written by the
      // branch above, and asking first read the PREVIOUS id and guarded out. A restored brief
      // then reached Implementation with the capability permanently unknown.
      // With the campaigns already created from it, for the Implement tab's panel (#4983).
      this.loadCreateCapabilities(true);
      // A restored brief that upstream holds as `draft` is approved HERE, and this is the whole
      // remedy for the dead end the restore offer used to lead to. campaign-service writes every
      // brief as `draft` and resets an existing one to `draft` on every PUT, so a stored brief
      // sitting unapproved is ordinary rather than exceptional — and campaign creation refuses
      // one. The save that would normally approve it is exactly what this branch suppresses, so
      // without this call Create Campaign stayed disabled with no action anywhere in the product
      // that could enable it.
      //
      // Approving writes NOTHING: the stored bytes the restore exists to protect are untouched,
      // which is why this is safe here where a re-save is not.
      //
      // Guarded on an id, not merely on `!restoredApproved`. With no known id there is no row to
      // name, and `off` with a null brief id is the "no opinion" state `CampaignBriefPersistenceState`
      // documents — not an unapproved brief.
      // Skipped outright on a superseded restore. Approving would succeed — the row is real and
      // the validator is this session's own — and would then flip `approved` to true and overwrite
      // the banner, re-enabling Create against the very mismatch the notice exists to report. The
      // refresh the caller already triggered is the remedy, not an approval.
      if (supersededNotice === null && !restoredApproved && restoredKey !== null && restoredOwnership !== null) {
        this.approveRestoredBrief(restoredKey, restoredOwnership);
      }
      return;
    }
    // The create path has no id yet — `persistBrief` mints one — so the read is triggered from
    // its success arm rather than here. See `loadCreateCapabilitiesFor`.
    this.persistBrief(handedOver);
    // But the PREVIOUS brief's campaign list goes now (#4983): `persistBrief` has just set the id to
    // `null`, so this clears the list and invalidates any read still out, without a request. Left
    // alone, the Implement tab would show another brief's campaigns until — or, on a refused or failed
    // save, instead of — this brief's own read.
    this.loadBriefCampaigns(false);
  }

  /** A brief restored from campaign-service: hand it over WITHOUT writing it back. */
  /**
   * The Email side's handoff off the Plan tab, deliberately NOT routed through
   * `onProceedToImplementation`.
   *
   * It sets the email tab and the email brief, which are separate signals — see the
   * delivery-type effect. It also does not persist, but no longer for the reason this comment
   * used to give. It said a save here "would file a paid-shaped row under an email brief's key",
   * which stopped being true once the row began recording `deliveryType`: an email brief is now
   * stored as an email brief and `loadBrief` hands it back only to the email surface.
   *
   * What remains is a sequencing choice. The handoff must not block on a write, and every email
   * action that genuinely needs a brief id already routes through `ensureEmailBriefId` —
   * composing an audience, generating copy, and staging a draft all await it, and it caches the
   * id after the first persist resolves. So the save happens on demand, once, rather than on
   * every trip through this handoff; persisting here as well would write the same row twice for
   * one action.
   *
   * It lands on AUDIENCE, not Implement. The audience is a hard prerequisite of the only thing
   * Implement can finish -- campaign-service's `resolveBuiltAudience` refuses to stage a send for
   * a brief with no built audience -- so dropping the operator straight into Implement put the
   * blocked step first and the step that unblocks it behind a tab they had no reason to open. The
   * name of this method says "from planning" rather than naming a destination, because which tab
   * comes next is a flow decision and the previous name went stale the moment it changed.
   */
  protected onEmailProceedFromPlanning(brief: CampaignBriefOutput, restoringBriefId?: string): void {
    this.emailBriefOutput.set(brief);
    this.resetEmailBriefDerivedState();
    // Reinstalled IMMEDIATELY after the reset that cleared it, before the warm-up below.
    //
    // `warmEmailBriefId` skips when `emailBriefId` is non-empty, and for a brief being RESTORED
    // the id is already known -- there is nothing to mint. Left to the caller to set afterwards,
    // the reset had cleared it, the warm-up's guard passed, and `ensureEmailBriefId` sent a
    // replacement-and-approval request for a brief the operator had only OPENED. The ownership
    // cache supplied an id and ETag, so the write succeeded rather than failing loudly.
    //
    // Only an APPROVED restore passes an id here, matching the rule at the call site: an
    // unapproved brief must stay empty so the next action re-persists and re-approves it.
    if (restoringBriefId !== undefined && restoringBriefId !== '') {
      this.emailBriefId.set(restoringBriefId);
    }
    // A newsletter has no Audience tab: it goes straight to Implement and reuses its previous
    // issue's lists there (prepareNewsletterAudience).
    this.selectedEmailTab.set(this.isNewsletter() ? 'implementation' : 'audience');
    if (this.isNewsletter()) {
      void this.prepareNewsletterAudience(brief);
    }
    // Set directly rather than through `selectTab`, so the two things that tab's entry does have
    // to be done here as well. Saving the plan is the one that matters: a compose with no brief
    // id creates a real HubSpot list and attaches it to nothing.
    this.warmEmailBriefId();
    // Load the picker's options on ARRIVAL rather than on first keystroke, so Implement opens
    // with the portal's most recently updated templates already listed. Someone staging a send
    // usually wants a recent one, and an empty box with no options reads as a broken channel.
    // Started here rather than on Implement's entry precisely BECAUSE the audience step now sits
    // in between: the round trip finishes while the operator is composing.
    //
    // Not when that very search is already on the wire: the reset above starts it on Survey when
    // the selection came from a filtered list, and a second one would walk the portal again only
    // for the generation check to discard the first.
    // The SCOPE must match too: a scoped search still running for the previous event's brand is not
    // the one this event needs, and skipping on it would leave the wrong brand's templates listed.
    const pendingScopeKey = this.emailTemplatesShowAll() ? '' : (this.emailTemplateScope()?.phrases.join('|') ?? '');
    const unfilteredSearchPending =
      this.emailTemplatesLoading() &&
      this.emailTemplateSubmittedQuery() === '' &&
      this.emailSearchProjectSlug() === this.activeFoundationSlug() &&
      this.emailSearchScopeKey === pendingScopeKey;
    // A newsletter is cloned from the brand's previous issue, whose id the planner already found
    // and stored as the first reference: select it by id. Not a brand SEARCH -- a filtered search
    // walks the whole portal and can outrun the template lookup's time budget on a large one,
    // which failed the whole picker. Staging reads the id, so the row need not be in the list.
    const newsletterTemplateId = this.isNewsletter() ? (brief.eventDetails?.referenceEmailIds?.[0] ?? '') : '';
    if (newsletterTemplateId !== '') {
      this.selectedEmailTemplateId.set(newsletterTemplateId);
      // And NO portal walk at all. The newsletter UI never shows the picker, so the unfiltered
      // search that still ran here listed nothing anyone could see -- but its `possiblyTruncated`
      // answer set the flag behind "This may be a partial list. Search to narrow it.", and the
      // live region that sentence feeds is mounted outside the tab switch, so operators met it
      // on every tab of a newsletter (product feedback, 2026-12-03). Cleared explicitly as well:
      // a walk an event email started earlier in the session can have left it set.
      this.emailTemplatesTruncated.set(false);
    } else if (!unfilteredSearchPending) {
      this.searchEmailTemplates('');
    }
    // A newsletter lands on Implement directly (above), not through `selectTab`, so the draft
    // that tab's entry starts is started here.
    if (this.isNewsletter()) {
      this.generateEmailCopyOnArrival();
    }
  }

  /**
   * Skip the audience step and go and write the email.
   *
   * The audience is genuinely optional for everything on the Implement tab except the last
   * action. Generating copy, previewing it and choosing a template all work with no audience, and
   * an operator who wants to draft first and assemble recipients later was previously told to do
   * it in the other order for no reason the flow could state.
   *
   * What it does NOT do is make a send stageable. `resolveBuiltAudience` upstream refuses a brief
   * whose newest HubSpot audience is missing, still building or failed, so a draft cannot be
   * cloned without one -- this is a re-ordering of the work, not a way around that gate, and the
   * Implement tab says so where the blocked button is rather than only here.
   */
  protected onSkipAudienceStep(): void {
    this.emailAudienceSkipped.set(true);
    this.selectTab('implementation', 'email');
  }

  /**
   * Forward to the email, with an audience composed.
   *
   * Separate from `onSkipAudienceStep` and not merely the same call with a different label:
   * that one records a skip, and recording one here would put "you skipped the audience" on
   * the Implement tab directly above the card naming the list that was attached.
   */
  protected onContinueToEmailStep(): void {
    this.selectTab('implementation', 'email');
  }

  /**
   * Back to the audience step, from the Implement tab's blocked-send hint.
   *
   * Routed through `selectTab` rather than setting the signal, so the tab's entry work -- saving
   * the plan so a compose can attach -- still happens. An operator arriving here has already been
   * told the send is blocked on an audience; making them find the tab themselves is the dead end
   * this whole flow change exists to remove.
   */
  protected onGoToAudienceStep(): void {
    this.selectTab('audience', 'email');
  }

  /**
   * Adopt a stored EMAIL brief, the counterpart to `onRestoreSavedBrief` for this surface.
   *
   * Separate from the paid handler rather than shared because the two hand off differently: the
   * paid one ends in `onProceedToImplementation`, which persists, and re-saving a brief that was
   * just read back would rewrite a row nothing changed. This one reuses the email handoff, which
   * does not persist, so a restore stays a read.
   *
   * Recording ownership is the part that matters and the part a naive version would omit. Without
   * it the next save arrives with no `knownBriefId`, and `persistBrief` refuses it as
   * `unowned-brief-exists` — the guard that stops a caller replacing a brief it never opened.
   * Having actually opened it is precisely what this call records.
   */
  protected onRestoreSavedEmailBrief(brief: CampaignBriefOutput, briefId: string, etag: string | null | undefined, approved: boolean): void {
    // Adopt the brief's own PROGRAM first, exactly as the paid restore does. `program_type` is not
    // part of the upstream brief key, so an Events brief can be offered while the selector says
    // Education -- and correcting that by hand afterwards fires the program-switch reset, which
    // discards the brief the operator just restored. `adoptingRestoredProgram` is what stops the
    // subscription treating this as an operator-initiated switch.
    //
    // Driven through the CONTROL rather than the signal, for the same reason as the paid path: the
    // subscription mirrors the control into `selectedProgramType`, so writing the signal alone
    // would leave the visible selector showing the old program.
    if (brief.programType !== undefined && brief.programType !== this.selectedProgramType()) {
      this.adoptingRestoredProgram = true;
      try {
        this.selectorForm.controls.programType.setValue(brief.programType);
      } finally {
        // `finally`, so a throw inside the subscription cannot leave the flag set and turn every
        // later program switch into a silent no-reset.
        this.adoptingRestoredProgram = false;
      }
    }

    const key = this.ownershipKey(this.activeFoundationSlug(), brief);
    if (key !== null) {
      // Bumped for the same reason the paid path bumps it: a restore makes this session the writer
      // of record for the row, so any save still in flight from before the restore must not be
      // able to report its result against the brief now on screen.
      this.ownershipEpochs.set(key, (this.ownershipEpochs.get(key) ?? 0) + 1);
      const validator = etag ?? null;
      // A restore with no ETag still records ownership, with `absence: 'overwrite'` — the caller
      // demonstrably read this row, so its next save is an edit rather than a blind replace. The
      // ETag is preferred when present so a concurrent editor's change is refused as `stale-brief`
      // instead of being silently overwritten.
      //
      // No `readAt` is passed, unlike the paid restore, and the divergence is deliberate rather
      // than an omission: this surface takes the offer verbatim every time — there is no record-
      // versus-offer contest here and no approval to skip — so nothing ever reads the stamp back.
      // `ownershipKey` carries the delivery type, so these records cannot collide with the paid
      // ones that are compared. Were a contest ever added here, the offer's own `readAt` would
      // have to be threaded through, exactly as `onRestoreSavedBrief` does.
      this.rememberBriefId(key, { id: briefId, etag: validator, ...(validator === null ? { absence: 'overwrite' as const } : {}) });
    }
    // Order matters and is the reverse of what it looks like it should be. The handoff calls
    // `resetEmailBriefDerivedState`, which CLEARS `emailBriefId` (along with the audience, copy
    // and stage state that belong to a previous brief). Setting the id first would therefore be
    // wiped by the very call meant to carry it, and the next save would arrive with an empty id
    // and mint a SECOND row for an event that already has one. Restoring the id after the reset
    // is what makes the following save a PUT against the row just opened.
    // The id is handed THROUGH the handoff rather than set after it. The handoff resets derived
    // state -- which clears `emailBriefId` -- and then warms it, so an id set afterwards arrives
    // too late to stop the warm-up persisting a brief that was only opened.
    //
    // Passed ONLY for an approved brief, which is the same rule `persistEmailBrief` applies at
    // its own call site. `ensureEmailBriefId` short-circuits on a non-empty `emailBriefId`, so
    // installing an unapproved one means the persist -- which is what approves -- never runs
    // again, and audience, copy and staging keep failing against a brief campaign-service
    // refuses to create from. Leaving it empty lets the next action re-persist and re-approve;
    // ownership is recorded above, so that save is an edit of the row just opened rather than an
    // attempt to mint a second one.
    this.onEmailProceedFromPlanning(brief, approved ? briefId : undefined);
    // Only an approved brief can have been staged: campaign-service refuses to create from any other.
    if (approved && this.isSurvey()) {
      const scope = this.stageScopeKey(this.activeFoundationSlug(), briefId);
      this.restoredSendScopes.update((scopes) => new Set(scopes).add(scope));
    }

    // Read back the saved audience with the id this restore was HANDED, not with `emailBriefId`.
    // The signal is left empty for an unapproved brief on purpose (see just above), so reading it
    // here would skip exactly the briefs whose audience is most easily lost -- and the audience row
    // is keyed by the brief id either way, since approval governs creating FROM the brief, not
    // whether it has one.
    void this.restoreEmailAudience(this.activeFoundationSlug(), briefId);
  }

  /**
   * The Audience tab composed a master list and upstream recorded it as this brief's send audience.
   *
   * Takes the row as given rather than re-reading it. The attach happened inside the compose, in
   * the same call that created the lists, so a read-back here could only disagree with it by being
   * newer -- and there is nothing newer to find.
   */
  protected onAudienceComposed(audience: CampaignAudience): void {
    // Only for the brief this tab is addressing NOW. A stage switch clears `emailBriefId` but
    // cannot stop a compose or attach already on the wire, so a reply landing afterwards carries
    // the PREVIOUS brief's row -- and accepting it would satisfy `canStageEmail` for a brief that
    // has no audience. `briefId` is stamped from the request that was sent, so it is a sound key.
    if (audience.briefId === '' || audience.briefId !== this.emailBriefId()) {
      return;
    }
    // Bumped FIRST, before the signal is written. A read-back may be in flight, and its reply arm
    // checks this counter before setting `emailAudience` -- so bumping here is what stops an older
    // row from landing ON TOP of the list the operator just assembled. Doing it after the set
    // would leave a window in which the read-back still wins.
    this.emailAudienceGeneration++;
    // The bump just made any in-flight read stale, so it will not settle this itself -- and the
    // brief's audience is now KNOWN, which is what both flags were standing in for.
    this.emailAudienceReadPending.set(false);
    this.emailAudienceReadFailed.set(false);
    this.emailAudience.set(audience);
    this.emailAudienceOrigin.set('composed');
    // The list IS attached now, so a warning about an unattached one is stale -- and a previous
    // failed compose is exactly how the operator arrives here.
    this.forgetUnattached();
    // Skipping is a decision about an audience that does not exist. One does now, so the note
    // saying the step was skipped would sit directly above the card proving otherwise.
    this.emailAudienceSkipped.set(false);
  }

  /** Attach the suggested newsletter recipients the operator reviewed on Implement. */
  protected async onConfirmNewsletterAudience(): Promise<void> {
    const suggestion = this.newsletterAudienceSuggestion();
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if (suggestion === null || brief === null || projectSlug === '' || suggestion.includeLists.length === 0 || suggestion.suppressionLists.length === 0) {
      return;
    }
    this.newsletterAudienceState.set('loading');
    this.newsletterAudienceStartedAt.set(Date.now());
    // The attach is awaited, and the operator can plan another issue meanwhile: what it answers
    // is written to the page only while this brief is still the one on it.
    const isCurrent = (): boolean => this.emailBriefOutput() === brief && this.activeFoundationSlug() === projectSlug;
    try {
      const briefId = await this.ensureEmailBriefId(brief, projectSlug);
      if (!isCurrent()) {
        return;
      }
      const attached = await this.attachNewsletterLists(
        projectSlug,
        briefId,
        suggestion.includeLists.map((list) => list.listId),
        suggestion.suppressionLists.map((list) => list.listId),
        'Brand newsletter subscription lists',
        isCurrent
      );
      if (attached) {
        this.newsletterAudiencePrecedent.set('');
      }
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      this.newsletterAudienceState.set('failed');
      this.newsletterAudienceError.set(this.sendWorkflowErrorText(error, 'The recipients could not be attached.'));
    }
  }

  /**
   * Read what the newsletter's attached lists are, for the "Who this issue goes to" panel.
   *
   * Driven by the audience row itself (see the constructor), so it answers for a list attached a
   * moment ago, one confirmed from the suggestion and one restored with a saved brief alike. The
   * ids are shown at once and each is replaced by its name, size and rules when the read lands;
   * a failed read leaves the ids and says so, because the audience is attached either way.
   */
  protected describeNewsletterAudience(): void {
    const generation = ++this.newsletterAudienceDescribeGeneration;
    const audience = this.emailAudience();
    const projectSlug = this.activeFoundationSlug();
    this.newsletterAudienceDescribeError.set(null);
    if (!this.isNewsletter() || audience === null || audience.status !== 'built' || projectSlug === '') {
      this.newsletterAudienceIncludes.set([]);
      this.newsletterAudienceExcludes.set([]);
      this.newsletterAudienceDescribing.set(false);
      return;
    }
    const master = (audience.platformMasterListId ?? '').trim();
    const includeIds = (audience.includeListIds?.length ?? 0) > 0 ? [...(audience.includeListIds ?? [])] : [master].filter((id) => id !== '');
    const excludeIds = [...(audience.suppressionListIds ?? [])];
    const unnamed = (listId: string): AudienceSelectionSummaryItem => ({ listId, name: `List ${listId}`, hubspotUrl: '', description: null });
    this.newsletterAudienceIncludes.set(includeIds.map(unnamed));
    this.newsletterAudienceExcludes.set(excludeIds.map(unnamed));
    const listIds = [...new Set([...includeIds, ...excludeIds])].slice(0, AUDIENCE_DESCRIBE_MAX_LIST_IDS);
    if (listIds.length === 0) {
      this.newsletterAudienceDescribing.set(false);
      return;
    }
    this.newsletterAudienceDescribing.set(true);
    this.campaignService
      .describeAudienceLists(projectSlug, { listIds })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (descriptions) => {
          if (generation !== this.newsletterAudienceDescribeGeneration) {
            return;
          }
          const byId = new Map(descriptions.map((description) => [description.listId, description]));
          const described = (listId: string): AudienceSelectionSummaryItem => {
            const description = byId.get(listId);
            if (description === undefined) {
              return unnamed(listId);
            }
            return {
              listId,
              name: description.name || `List ${listId}`,
              ...(description.size !== undefined ? { size: description.size } : {}),
              hubspotUrl: description.hubspotUrl,
              description,
            };
          };
          this.newsletterAudienceIncludes.set(includeIds.map(described));
          this.newsletterAudienceExcludes.set(excludeIds.map(described));
          this.newsletterAudienceDescribing.set(false);
        },
        error: (error: unknown) => {
          if (generation !== this.newsletterAudienceDescribeGeneration) {
            return;
          }
          console.error("Failed to read what the newsletter's lists contain:", error);
          this.newsletterAudienceDescribing.set(false);
          this.newsletterAudienceDescribeError.set('The lists could not be read from HubSpot, so only their ids are shown. Check them there before sending.');
        },
      });
  }

  /** Try the newsletter's recipients again after a failed read or attach. */
  protected onRetryNewsletterAudience(): void {
    const brief = this.emailBriefOutput();
    if (brief !== null) {
      void this.prepareNewsletterAudience(brief);
    }
  }

  /** The operator checked HubSpot after a stage that ended without an answer; release ITS locks only. */
  protected onAcknowledgeStagingUnresolved(): void {
    // Not while this scope's create is still on the wire: the draft may not have appeared YET.
    if (this.emailStageCreateOnWire()) {
      return;
    }
    const key = this.stageScopeKey(this.activeFoundationSlug(), this.emailBriefId());
    this.unresolvedStages.update((keys) => new Set([...keys].filter((k) => k !== key)));
    // And its dispatch marker, if any is left for this scope: a reconciled stage must not be re-held
    // by the next reset's `cancelStagingPoll`.
    this.settleDispatchFor(this.activeFoundationSlug(), this.emailBriefId());
  }

  /** The Audience tab asked to re-read the saved audience it could not verify. */
  protected onRetryAudienceRead(): void {
    void this.restoreEmailAudience(this.activeFoundationSlug(), this.emailAudienceReadBriefId);
  }

  /** The Audience tab asked to retry the brief save. It offers Retry only after a failed save. */
  protected onRetryEmailBrief(): void {
    // The Audience tab showed this conflict's recovery (`emailBriefSaveMessage`) beside the Retry
    // being clicked, so the overwrite that message promises is granted now -- through the one
    // function that pairs a promotion with its warning -- and the retry can actually succeed rather
    // than repeat the same conflict.
    if (this.emailBriefSaveMessage() !== '') {
      this.emailSaveFailureMessage('');
    }
    this.warmEmailBriefId();
  }

  /**
   * A master list was created in HubSpot and attached to nothing.
   *
   * Recorded rather than reported and forgotten: the list is real, it costs money and contact
   * quota, and no later action in this app will find it. The send-audience block turns this into a
   * warning naming the list, which is the operator's only route to reconciling it.
   *
   * `emailAudience` is deliberately NOT touched. Nothing was attached, so claiming an audience
   * here would unblock staging for a send that still has no recipients.
   *
   * Filed under the brief and project the compose was DISPATCHED for, not the ones on screen when
   * the reply lands. A brief switch does not cancel a compose in flight, so filing by the current
   * brief told the operator to use the previous brief's list for this email. Kept rather than
   * dropped when stale: the list is still real, and returning to its brief shows the warning again.
   */
  protected onAudienceComposeUnattached(event: AudienceComposeUnattachedEvent): void {
    // A brief-less reply has only the generation to say which send it belongs to. Landing after a
    // reset it would be filed under the shared brief-less key and shown on the next brief.
    if (event.briefId === '' && event.scope !== this.emailAudienceScope()) {
      return;
    }
    const key = this.unattachedScopeKey(event.projectSlug, event.briefId);
    this.unattachedByScope.update((map) => new Map(map).set(key, event.master));
  }

  /**
   * Switch the audience segment.
   *
   * Clears the generated copy and invalidates an in-flight generate for the reason
   * `onSelectEmailType` below does: the copy on screen was framed for the PREVIOUS segment, and
   * `onStageEmailSend` reads `emailCopy()` unconditionally -- so copy written for a first-time
   * prospect stays stageable under an "Alumni" selector.
   *
   * Deliberately a SUBSET of what a type change clears. A segment is not part of a brief's
   * identity: one brief serves every segment and only the framing differs, so the brief id and the
   * template suggestion are left alone. A type change touches those because it moves the STAGE,
   * and the stage is what names the brief.
   *
   * The in-flight STAGE is not left alone, though. It was staging the previous segment's copy, so
   * it is invalidated exactly as a type change does it -- and the picker is locked while one runs
   * (see the constructor), since a create already on the wire cannot be recalled.
   */
  protected onSelectEmailSegment(segmentId: string): void {
    if (segmentId === this.selectedEmailSegmentId()) {
      return;
    }
    this.selectedEmailSegmentId.set(segmentId);

    // Same pair as `onSelectEmailType`: invalidate the stage and clean up the state it owns, or the
    // poll goes on to report "Draft created" for copy this segment no longer shows. Only an
    // IN-FLIGHT poll -- a finished stage's confirmation is not erased by a later segment change.
    this.emailStagingGeneration++;
    if (this.emailStaging() === 'staging') {
      this.cancelStagingPoll();
    }

    this.emailCopyGeneration++;
    this.emailCopy.set(null);
    this.emailCopyState.set('idle');
    // The copy is gone, so the once-per-stage auto-draft latch goes with it: left set, the next
    // arrival for the same stage skipped the draft and Stage cloned the template's old content.
    this.emailCopyAutoGeneratedFor = '';
    this.emailCopyError.set('');

    // Variant B is segment-scoped the same way variant A is -- its draft was composed against the
    // previous segment and must not ride into a create under the new one. Same call, same reason.
    this.clearAbTestDraft();
  }

  /**
   * Switch the email type.
   *
   * Clears any generated copy, because the copy on screen was written for the PREVIOUS type: its
   * subject, tone and CTA all belong to that stage. Leaving it would show an operator
   * post-event copy under a "CFP Launch" label, and `onStageEmailSend` reads `emailCopy()`
   * unconditionally -- so the mismatched copy is stageable, the same defect a failed
   * regeneration had before it cleared on retry.
   */
  protected onSelectEmailType(typeId: string): void {
    if (typeId === this.selectedEmailTypeId()) {
      return;
    }
    const previousStage = this.selectedEmailStage();
    this.selectedEmailTypeId.set(typeId);

    // Invalidate any generate still in flight. Clearing the signals is not enough: the older
    // response resolves afterwards and would repopulate the panel with the previous stage's copy.
    this.emailCopyGeneration++;
    // An in-flight stage must be abandoned too, not just the copy generation. This clears
    // `emailCopy`, the template id and the brief id, so a stage that is mid-await would send a
    // payload for the type the operator just abandoned -- and it CLONES a HubSpot draft, which
    // is not undoable.
    //
    // Bumping ALONE leaves the UI stuck: `onStageEmailSend` returns at its `isCurrent()` check
    // without touching `emailStaging`, so the button spins on 'staging' forever when the new
    // type maps to the SAME stage (the stage-change branch below, which resets it, never runs).
    // Invalidating a generation and cleaning up the state it owns are one operation, not two --
    // the stage-change branch and `resetEmailBriefDerivedState` both do both.
    this.emailStagingGeneration++;
    // Cancelled HERE rather than only in the stage-change branch below: a type change mapping to
    // the SAME stage never reaches that branch. See `cancelStagingPoll` for why the bump alone
    // is not enough.
    // Only an IN-FLIGHT poll. Making this unconditional when the helper was consolidated also
    // wiped a TERMINAL banner: after a successful stage, changing type erased "Draft created"
    // -- the operator's confirmation that the send they just made exists. A finished stage has
    // nothing to abandon, so there is nothing to cancel.
    if (this.emailStaging() === 'staging') {
      this.cancelStagingPoll();
    }

    // Re-derive, because the type is the tie-break. Several of one event's templates score
    // identically on the event, and the type is what chooses between them -- so a suggestion made
    // under Registration Push is the wrong answer once the operator switches to CFP Launch.
    //
    // The SUGGESTION only. Nothing is ever selected on the operator's behalf (#2057), so the
    // selection is theirs and a type change is not permission to touch it.
    //
    // Not while a search is on the wire: `emailTemplates` still holds the rows that search is
    // replacing, so a suggestion derived from them would be announced for a row the loading state
    // hides. The search's success arm derives it from the new rows under the new type anyway.
    const templates = this.emailTemplates();
    if (templates !== null && !this.emailTemplatesLoading()) {
      this.applyEventTemplateSuggestion(templates);
    }
    this.ensureSurveyTemplateSelected();
    // The series was written for the previous asset; its sends are that asset's briefs. Retired
    // first, so returning to the asset writes on new briefs rather than its staged ones.
    this.retireStagedSeries();
    this.resetSurveySequence();
    // A survey and a report are different assets, each its own brief: the banner uploaded for one is not the other's.
    this.clearSurveyHero();
    this.emailCopy.set(null);
    this.emailCopyState.set('idle');
    // The copy is gone, so the once-per-stage auto-draft latch goes with it: left set, the next
    // arrival for the same stage skipped the draft and Stage cloned the template's old content.
    this.emailCopyAutoGeneratedFor = '';
    this.emailCopyError.set('');

    // Variant B is brief-scoped the same way variant A is — a stale draft from the previous
    // stage must not ride along into a create for the new one.
    // Variant B is brief-scoped the same way variant A is -- a stale draft from the previous
    // stage must not ride along into a create for the new one. Same sequence as a toggle-off,
    // so it calls the same function: six duplicated lines are exactly what drifts, which is the
    // defect this PR exists to remove.
    this.clearAbTestDraft();

    // LAST, and only when the STAGE actually moved. A stage change changes which brief this tab is
    // working on, because the stage is part of a brief's identity upstream. Moving the picker above
    // the planner re-pointed the PLANNER's lookup; `emailBriefId` is the parent's own cached state
    // and survived it, so generate and stage kept addressing the previous stage's row under the new
    // stage's label -- and staging WRITES, cloning a HubSpot draft against that brief's audience.
    //
    // Gated on the stage, not the type: twelve types collapse onto six stages, so switching between
    // two types that share a stage (CFP Launch has three) addresses the SAME brief and must not
    // discard a loaded one.
    //
    // The BRIEF identity only -- deliberately NOT `resetEmailBriefDerivedState()`. That helper also
    // clears `selectedEmailTemplateId`/`selectedEmailTemplateRow`, and the template is the
    // operator's own choice: the block above has just re-derived a suggestion for the new type, and
    // wiping it here would undo that and discard the operator's chosen template too. Four existing specs
    // pin exactly that behavior.
    //
    // The generation counters are bumped for the same reason the helper bumps them: clearing a
    // signal cannot reach a request already on the wire, and an audience response landing after
    // this would report a BUILT audience for the previous brief -- which `canStageEmail` reads, so
    // the stale success would re-enable staging against the wrong row. The persist promise is
    // dropped because a caller joining it after this point would receive the previous brief's id.
    if (this.selectedEmailStage() !== previousStage) {
      this.emailBriefPersistGeneration++;
      this.emailBriefId.set('');
      // The CONTENT too, not only the id. `ensureEmailBriefId` persists whatever brief it is
      // handed, so leaving the previous stage's output in place meant an empty id produced a NEW
      // row for the new stage carrying the OLD stage's copy -- the wrong-brief association the id
      // clearing exists to prevent, reached one step later. The planner re-answers with the newly
      // addressed stage's brief, or with nothing if that send has none yet.
      this.emailBriefOutput.set(null);
      this.emailAudience.set(null);
      // The audience's provenance belongs to the brief just left, exactly as
      // `resetEmailBriefDerivedState` treats it. An "unattached list" warning is KEYED by its brief,
      // so it simply stops matching; only the brief-less one is dropped -- see `forgetUnattached`.
      this.emailAudienceOrigin.set(null);
      this.forgetUnattached();
      this.emailAudienceSkipped.set(false);
      // Scoped to ONE brief like the signals above it. A failed read for brief A left this true
      // with no restore pending -- a new brief clears `emailBriefId`, and `restoreEmailAudience`
      // returns early on an empty id -- so compose stayed locked for every LATER brief whose
      // audience had never been read and never failed. It fails closed, so no duplicate list is
      // created, but the operator loses the primary action with nothing explaining why.
      this.emailAudienceReadFailed.set(false);
      this.emailAudienceReadPending.set(false);
      this.emailAudienceReadUnavailable.set(false);
      this.emailBriefResolving.set(false);
      this.emailBriefSaveOutcome.set('none');
      this.emailBriefSaveMessage.set('');
      this.emailAudienceReadBriefId = '';
      this.emailAudienceScope.update((n) => n + 1);
      this.emailAudienceGeneration++;
      this.emailStagingGeneration++;
      this.emailBriefPersistInFlight = null;
      this.cancelStagingPoll();
    }
  }

  /**
   * Upload the picked file as the survey or report email's hero image.
   *
   * The file is checked here first (type and size, `campaignEmailHeroImageFileError`) so the common mistakes get their reason
   * without a round trip; the BFF and campaign-service check the bytes again. A refused pick leaves any hero already
   * uploaded in place, and so does a failed replacement: only a successful upload swaps the image.
   *
   * The preview is the picked file itself, as an object URL made once the upload has succeeded: a failed upload leaves no
   * object URL behind, and the browser never fetches the hosted copy.
   */
  protected async onSurveyHeroFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    // Cleared so that picking the same file again, after a Remove or a failure, still fires `change`.
    input.value = '';
    if (file === null) {
      return;
    }
    // The picker is disabled then too; a change event is not a promise it was.
    if (this.surveyHeroLocked()) {
      return;
    }

    const refusal = campaignEmailHeroImageFileError(file);
    if (refusal !== '') {
      this.refuseSurveyHeroPick(refusal);
      return;
    }
    const projectSlug = this.activeFoundationSlug();
    if (projectSlug === '') {
      this.refuseSurveyHeroPick('No foundation is selected. Reload the campaigns page from the sidebar.');
      return;
    }

    // Bumped BEFORE the await, so a second pick, a Remove, a new brief or a foundation switch landing while this one is on
    // the wire makes this answer drop itself.
    const generation = ++this.surveyHeroGeneration;
    const isCurrent = (): boolean => generation === this.surveyHeroGeneration;
    this.surveyHeroStatus.set('uploading');
    this.surveyHeroError.set('');

    try {
      const hero = await firstValueFrom(this.campaignService.uploadEmailHeroImage(file, projectSlug));
      if (!isCurrent()) {
        return;
      }
      this.releaseSurveyHeroPreview();
      this.surveyHeroPreviewUrl.set(URL.createObjectURL(file));
      this.surveyHeroImage.set(hero);
      // Cleared too: a pick refused while this upload was on the wire left its reason showing, and the image that has now
      // landed is not that file.
      this.surveyHeroError.set('');
      this.surveyHeroStatus.set('idle');
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      // The reader the workflow build uses, and for the same reason: the BFF's own words (a 413 naming the limit, a 415
      // naming the types, campaign-service's reason for a refused connection) are the actionable part.
      this.surveyHeroError.set(this.sendWorkflowErrorText(error, CAMPAIGN_EMAIL_HERO_IMAGE_FAILED_MESSAGE));
      this.surveyHeroStatus.set('error');
    }
  }

  /**
   * Remove the uploaded hero, so the next draft is staged without one. The image stays in HubSpot's file manager, where
   * campaign-service put it; this page cannot delete it, and a draft already staged keeps its copy.
   */
  protected onRemoveSurveyHero(): void {
    if (this.surveyHeroLocked()) {
      return;
    }
    this.clearSurveyHero();
  }

  /**
   * Generate email copy for the brief.
   *
   * Brief-scoped upstream (`/briefs/{id}/email-copy`), so the brief must be persisted first —
   * shared with the audience build and staging via `ensureEmailBriefId`, so all three actions
   * write at most one brief for the event.
   *
   * Regeneration is just calling this again: upstream composes the prompt from the brief and does
   * NOT persist the result, so a second call is safe and cheap.
   *
   * This is variant A of the A/B test: it always requests the `urgency-fomo` variant, so its draft
   * differs from variant B's ordinary stage-based copy (`onGenerateAbTestCopy`) in structure, not
   * just wording.
   */
  protected async onGenerateEmailCopy(): Promise<void> {
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if (brief === null || projectSlug === '' || this.surveySingleSendStaged()) {
      return;
    }

    // Bumped BEFORE any await. Every write below runs after one, and `onSelectEmailType` can
    // change the stage in between — so an older response must be able to recognise that the
    // request it belongs to is no longer the current one.
    const generation = ++this.emailCopyGeneration;
    const isCurrent = (): boolean => generation === this.emailCopyGeneration;

    this.emailCopyState.set('generating');
    this.emailCopyStartedAt.set(Date.now());
    this.emailCopyError.set('');
    // Drop the PREVIOUS copy before regenerating. Leaving it would put stale copy on screen beside
    // a "could not be generated" error, and `onStageEmailSend` reads `emailCopy()` unconditionally
    // -- so the operator could stage the old subject and body while being told the regeneration
    // failed.
    this.emailCopy.set(null);

    try {
      const briefId = await this.ensureEmailBriefId(brief, projectSlug);
      if (!isCurrent()) {
        return;
      }
      if (briefId === '') {
        this.emailCopyState.set('error');
        this.emailCopyError.set(this.emailSaveFailureMessage('so no copy was generated.'));
        return;
      }

      // Variant A always requests the urgency-fomo draft -- variant B (`onGenerateAbTestCopy`
      // below) stays on ordinary stage-based copy so the two drafts differ in more than wording.
      const result = await firstValueFrom(
        // Not for a survey or report: campaign-service writes that variant as an event invite.
        this.campaignService.generateEmailCopy(
          projectSlug,
          briefId,
          this.selectedEmailStage(),
          // Nor for a newsletter: an issue is news, and the variant frames it as a deadline.
          this.isSurvey() || this.isNewsletter() ? undefined : 'urgency-fomo',
          this.selectedEmailSegment()
        )
      );
      // The stage may have changed while this was in flight. Writing now would put the PREVIOUS
      // stage's copy on screen under the new stage's label — copy that reads plausibly and is
      // simply the wrong kind of email, which `onStageEmailSend` would then clone.
      if (!isCurrent()) {
        return;
      }

      // The cutover flag being off is a steady state, not a failure.
      if (!result.enabled) {
        this.emailCopyState.set('error');
        this.emailCopyError.set('Email copy generation is not enabled for this deployment yet.');
        return;
      }

      if (result.error || !result.copy) {
        this.emailCopyState.set('error');
        this.emailCopyError.set(result.error ?? 'The email copy could not be generated.');
        return;
      }

      this.emailCopy.set(result.copy);
      this.emailCopyState.set('idle');
    } catch {
      if (!isCurrent()) {
        return;
      }
      this.emailCopyState.set('error');
      this.emailCopyError.set('Could not generate the email. Try again.');
    }
  }

  /**
   * Generate variant B copy for the A/B test.
   *
   * Reuses the same `generateEmailCopy` endpoint variant A uses — upstream composes from the
   * brief and does not persist the result, so calling it again is a second independent draft, not
   * a fetch of the same one. That draft lands in the variant B signals, not `emailCopy`, so
   * regenerating B never disturbs A's copy or its own state.
   */
  protected async onGenerateAbTestCopy(): Promise<void> {
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if (brief === null || projectSlug === '') {
      return;
    }

    const generation = ++this.abTestCopyGeneration;
    const isCurrent = (): boolean => generation === this.abTestCopyGeneration;

    this.abTestCopyState.set('generating');
    this.abTestCopyError.set('');
    // Cleared BEFORE the await, matching variant A. Leaving the previous B draft in the form
    // while a regeneration fails lets `canStageEmail` still see it, so the operator reads an
    // error and stages the stale copy anyway.
    this.abTestForm.controls.subjectB.setValue('');
    this.abTestForm.controls.preheaderB.setValue('');
    this.abTestForm.controls.bodyHtmlB.setValue('');
    // The state these controls are in once cleared. The fields stay EDITABLE while generating --
    // making the operator wait to type would be worse -- so a field they have since typed into
    // no longer matches this, and the late response must not overwrite it. `isCurrent()` only
    // tracks toggles and resets; a keystroke is neither.
    const clearedSubjectB = this.abTestForm.controls.subjectB.value;
    const clearedPreheaderB = this.abTestForm.controls.preheaderB.value;
    const clearedBodyHtmlB = this.abTestForm.controls.bodyHtmlB.value;

    try {
      const briefId = await this.ensureEmailBriefId(brief, projectSlug);
      if (!isCurrent()) {
        return;
      }
      if (briefId === '') {
        this.abTestCopyState.set('error');
        this.abTestCopyError.set(this.emailSaveFailureMessage('so no variant B copy was generated.'));
        return;
      }

      const result = await firstValueFrom(
        this.campaignService.generateEmailCopy(projectSlug, briefId, this.selectedEmailStage(), undefined, this.selectedEmailSegment())
      );
      if (!isCurrent()) {
        return;
      }

      if (!result.enabled) {
        this.abTestCopyState.set('error');
        this.abTestCopyError.set('Email copy generation is not enabled for this deployment yet.');
        return;
      }

      if (result.error || !result.copy) {
        this.abTestCopyState.set('error');
        this.abTestCopyError.set(result.error ?? 'Variant B copy could not be generated.');
        return;
      }

      // Per field, not all-or-nothing: an operator who typed a subject while the body generated
      // keeps their subject AND gets the generated body.
      // `?? ''` on EVERY model-supplied field, not just one of the three.
      // The wire type says `string`, but the value comes from a MODEL: a response that omits the
      // field satisfies the decoder and lands `undefined` in the control, and the `ForSend`
      // computeds call `.trim()` on it unguarded -- which throws a TypeError inside a computed
      // during change detection. Guarding one field and not its two siblings is how the same
      // defect comes back with a different field name.
      if (this.abTestForm.controls.subjectB.value === clearedSubjectB) {
        this.abTestForm.controls.subjectB.setValue(result.copy.subject ?? '');
      }
      // Not for a newsletter: its variant differs by subject and preheader only, and the body the
      // generator wrote with them is a second issue nobody reviews. The control stays empty and
      // `onStageEmailSend` sends no body B for the surface anyway.
      if (!this.isNewsletter() && this.abTestForm.controls.bodyHtmlB.value === clearedBodyHtmlB) {
        this.abTestForm.controls.bodyHtmlB.setValue(result.copy.body ?? '');
      }
      // Guarded like the others: this field HAS its own input, so an operator can type into it
      // mid-generation exactly as they can the subject. (The generator returning a preheader for
      // B is what stops B inheriting A's.)
      if (this.abTestForm.controls.preheaderB.value === clearedPreheaderB) {
        this.abTestForm.controls.preheaderB.setValue(result.copy.preheader ?? '');
      }
      this.abTestCopyState.set('idle');
    } catch {
      if (!isCurrent()) {
        return;
      }
      this.abTestCopyState.set('error');
      this.abTestCopyError.set('Could not generate variant B. Try again.');
    }
  }

  /**
   * Abandon this series and its staging state, so the page can write and stage a new one. The
   * drafts already created stay in HubSpot (the page says so): this cannot change or delete them.
   */
  protected onStartSeriesOver(): void {
    if (this.sequenceStagingState() === 'staging' || this.sendWorkflowState() === 'building' || this.emailStaging() === 'staging') {
      return;
    }
    // Drafts exist for this series, so the next one is written under NEW briefs (see
    // `readSeriesRestart`). A series that never reached HubSpot keeps its briefs.
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if ((this.surveySeriesStarted() || this.sequenceNeedsRestart()) && brief !== null && projectSlug !== '') {
      const baseSlug = brief.eventDetails?.slug ?? '';
      this.writeSeriesRestart(projectSlug, baseSlug, this.readSeriesRestart(projectSlug, baseSlug) + 1);
    }
    this.resetSurveySequence();
  }

  /** Read the portal's templates again after a failed or empty answer on the survey surface. */
  protected onRetrySurveyTemplates(): void {
    this.searchEmailTemplates('');
  }

  /** Change how many emails the survey is promoted by. */
  protected onSurveyEmailCountChange(count: number): void {
    // Locked with the audience once the series has drafts: a new count would rewrite briefs that
    // HubSpot already holds drafts for, and those drafts would not change.
    if (count === this.surveyEmailCount() || this.surveySeriesStarted()) {
      return;
    }
    this.surveyEmailCount.set(count);
    // The generated series belongs to the PREVIOUS count: dropping from three sends to one would
    // otherwise leave a closing email on screen that this campaign no longer has, and the build
    // would send a brief the operator can no longer see.
    this.resetSurveySequence();
  }

  /**
   * Write every send of this survey, in one pass.
   *
   * Each send is its own brief upstream -- keyed on `(project, slug, survey, stage)` -- so this
   * persists the planned brief once per stage and generates that stage's copy against it. The
   * stage is what differs: the opening asks the reader whether the survey is for them, the
   * reminder frames it as still open, and the closing carries the deadline.
   *
   * Sequential rather than parallel. Three concurrent saves of the same event would race for the
   * ownership record this page keeps per brief identity, and the loser would be refused as a
   * duplicate create -- the failure `ensureEmailBriefId` already guards for one brief at a time.
   */
  protected async onGenerateSurveySequence(): Promise<void> {
    if (!this.canGenerateSurveySequence()) {
      return;
    }
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if (brief === null || projectSlug === '') {
      return;
    }
    const stages = this.surveySequenceStages();

    // A rewrite replaces every send's copy, so drafts staged from the previous copy -- and a
    // workflow pointed at them -- no longer describe what is on screen. They are dropped, and the
    // sends are staged again from the new copy.
    this.resetSequenceStaging();
    const generation = ++this.surveySequenceGeneration;
    const isCurrent = (): boolean => generation === this.surveySequenceGeneration;
    this.surveySequenceState.set('generating');
    this.surveySequenceError.set('');
    this.surveySequenceWarning.set('');
    this.surveySequenceSends.set([]);
    this.clearSequenceDates();

    const baseSlug = brief.eventDetails?.slug ?? '';
    this.seriesBase = { projectSlug, baseSlug };
    const restart = this.readSeriesRestart(projectSlug, baseSlug);
    const seriesSlug = restart > 0 ? `${baseSlug}-r${restart + 1}` : baseSlug;

    const written: CampaignSequenceSend[] = [];
    try {
      for (const stage of stages) {
        this.surveySequenceProgress.set(`Writing the ${this.surveyStageLabel(stage)}...`);

        // A COPY of the planned brief under this send's own stage. The brief carries its stage as
        // part of its identity, so the same pasted source becomes a separate row per send rather
        // than one row the sends overwrite in turn.
        const staged: CampaignBriefOutput = {
          ...brief,
          deliveryType: 'survey',
          emailStage: stage,
          // After a start-over, a NEW identity: campaign-service hands back a brief's existing
          // draft on a second create, so writing the original briefs again would show new copy
          // while HubSpot kept the old drafts.
          eventDetails: { ...brief.eventDetails, slug: seriesSlug },
        };
        const briefId = await this.persistSequenceBrief(staged, projectSlug, isCurrent);
        if (!isCurrent()) {
          return;
        }
        if (briefId === '') {
          throw new Error(`The ${this.surveyStageLabel(stage)} could not be saved.`);
        }

        const result = await firstValueFrom(this.campaignService.generateEmailCopy(projectSlug, briefId, stage));
        if (!isCurrent()) {
          return;
        }
        if (!result.enabled || !result.copy) {
          throw new Error(result.error ?? `The ${this.surveyStageLabel(stage)} could not be generated.`);
        }
        written.push({ stage, label: this.surveyStageLabel(stage), briefId, copy: result.copy });
        // The row's date control BEFORE the row is published: the template binds `date-<n>` as
        // soon as two rows exist, and a control created only after the loop was missing while
        // later sends were still being written -- and for good if one of them failed.
        this.sequenceDatesForm.addControl(`date-${written.length - 1}`, new FormControl<string>('', { nonNullable: true }));
        // Published as each send lands, so a failure part-way leaves the sends that DID get
        // written on screen rather than discarding work the operator can still use.
        this.surveySequenceSends.set([...written]);
      }
      const shareProblem = await this.shareAudienceAcrossSequence(written, projectSlug, isCurrent);
      if (!isCurrent()) {
        return;
      }
      this.surveySequenceWarning.set(shareProblem);
      this.surveySequenceState.set('done');
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      this.surveySequenceError.set(this.sendWorkflowErrorText(error, 'The emails could not be written.'));
      this.surveySequenceState.set('error');
    } finally {
      if (isCurrent()) {
        this.surveySequenceProgress.set('');
      }
    }
  }

  /**
   * Create a HubSpot draft for every send in the sequence.
   *
   * The ordinary Stage button addresses the ONE brief the page is holding, which is the first
   * send. The other sends are separate briefs that the survey picker deliberately no longer
   * offers -- so without this they could never be staged, and the workflow build refused on the
   * first one that had no draft.
   *
   * Sequential, and it stops at the first failure. Each send is an upstream create, and carrying
   * on past a failure would leave a part-built sequence whose gaps are only discovered later, by
   * the workflow build, in a message about a different send than the one that actually broke.
   */
  protected async onStageSequenceSends(): Promise<void> {
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    const sourceEmailId = this.selectedEmailTemplateId();
    const sends = this.surveySequenceSends();
    // The same rule the button is disabled by, re-read here: a click is not a promise that the
    // conditions still hold. The narrowing below is what TypeScript needs regardless.
    if (!this.canStageSequence() || brief === null || projectSlug === '' || sourceEmailId === '') {
      return;
    }

    const generation = this.surveySequenceGeneration;
    const isCurrent = (): boolean => generation === this.surveySequenceGeneration;
    this.sequenceStagingState.set('staging');
    this.sequenceStagingMessage.set('');

    // Share the audience HERE, not only at generate time. Dispatch refuses a send with no
    // audience ("no audience found for this brief"), and the audience is usually composed AFTER
    // the emails are written -- so sharing only at generation left sends 2 and 3 without one
    // whenever the operator worked in that order, which is the order the tabs suggest.
    //
    // Idempotent: sends that already carry the audience are skipped, so running this again after
    // a failed staging attempt costs one read per send and changes nothing else.
    this.sequenceStagingMessage.set('Attaching the audience to every send...');
    const shareProblem = await this.shareAudienceAcrossSequence(sends, projectSlug, isCurrent);
    if (!isCurrent()) {
      return;
    }
    // Stopped HERE rather than left to staging: a later send without the audience would be
    // refused as "no audience found for this brief", which explains nothing about why.
    this.surveySequenceWarning.set(shareProblem);
    if (shareProblem !== '') {
      this.sequenceStagingMessage.set(shareProblem);
      this.sequenceStagingState.set('error');
      return;
    }
    // Re-checked after the await, as the single-send path does: the audience may have been
    // replaced while it was being shared.
    if (this.emailAudienceWriteInFlight() || this.emailAudience()?.status !== 'built') {
      this.sequenceStagingMessage.set('The send audience changed while staging. Stage again once it has finished updating.');
      this.sequenceStagingState.set('error');
      return;
    }
    const staged: string[] = [...this.sequenceStagedBriefIds()];
    // Read ONCE, here, after the last await above: every send of the series is staged with the same hero. Reading it per
    // send would let a Remove or a replacement during the loop leave the first drafts with one image and the later ones
    // with another, or none.
    const hero = this.heroConfigFields(this.surveyHeroImageUrl(), this.emailRegistrationUrl(), this.emailHeroAlt());
    for (const send of sends) {
      if (staged.includes(send.briefId)) {
        continue;
      }
      // Re-checked per send, not only at the click: a reset between two creates must stop the
      // loop before it clones a draft for a series nobody is looking at.
      if (!isCurrent()) {
        return;
      }
      this.sequenceStagingMessage.set(`Creating the ${send.label} draft in HubSpot...`);
      try {
        let outcome: { jobId: string; error?: string; indeterminate?: boolean };
        try {
          outcome = await firstValueFrom(
            this.campaignService.createCampaign(this.sequenceStageRequest(brief, send, sourceEmailId, hero), projectSlug, send.briefId)
          );
        } catch (error) {
          // The request was SENT and no answer arrived -- a dropped connection, a gateway 5xx --
          // so the draft may exist, as the single-send path assumes. Held, not retried. Only an
          // explicit 4xx is a refusal that created nothing and stays retryable; a 408 or 429 says
          // the request timed out or was throttled, which does not prove nothing was created.
          const refused = error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
          if (!refused && isCurrent()) {
            this.holdUnresolvedSend(send.briefId);
          }
          throw refused ? error : new Error(`HubSpot did not confirm the ${send.label} draft. Check HubSpot for it before staging again.`);
        }
        // The refusal's own words, as the single-send path shows them. An INDETERMINATE one is
        // a create that may have happened, so it says to look before staging again rather than
        // inviting a retry that could clone a second draft.
        if (outcome.error) {
          if (outcome.indeterminate) {
            // Only for the series still on screen: a reset since then cleared the holds, and an
            // old brief id written back would block staging of the new series with no reason.
            if (isCurrent()) {
              this.holdUnresolvedSend(send.briefId);
            }
            throw new Error(`${outcome.error} Check HubSpot for this draft before staging again.`);
          }
          throw new Error(outcome.error);
        }
        if (!outcome.jobId) {
          // Accepted with nothing to track, which the single-send path holds: the draft may still
          // be created, so a retry could clone a second one.
          if (isCurrent()) {
            this.holdUnresolvedSend(send.briefId);
          }
          throw new Error(`Staging the ${send.label} was accepted but returned nothing to track. Check HubSpot for it before staging again.`);
        }

        // WAIT for the job, rather than treating a job id as a draft. The create is accepted
        // asynchronously and can still fail upstream -- "no audience found for this brief" is the
        // one that bit here -- so reporting success on the id alone told the operator all three
        // drafts existed while two of them had already failed, and only the workflow build
        // disagreed, about a different send than the one that broke.
        let result: CampaignJobOutcome;
        try {
          result = await firstValueFrom(
            this.campaignService.getCreateResult(outcome.jobId, projectSlug).pipe(
              filter((job): job is CampaignJobOutcome => job !== null),
              take(1),
              // Stops the poll on leaving the page, as the single-send poll does.
              takeUntilDestroyed(this.destroyRef)
            )
          );
        } catch {
          // The create was ACCEPTED and then never reported back -- a lost or timed-out job. The
          // draft may well exist, so this is not a failure to retry: staging again could clone a
          // second one. Held until the operator has looked, with a message that names HubSpot
          // (the poller's own timeout text is written for the ad platforms).
          if (isCurrent()) {
            this.holdUnresolvedSend(send.briefId);
          }
          throw new Error(`HubSpot did not confirm the ${send.label} draft. Check HubSpot for it before staging again.`);
        }
        if (!isCurrent()) {
          return;
        }
        const hubspotOutcome = (result.platformResults ?? []).find((platform) => platform.platform === 'hubspot');
        // A FAILED job can still carry the draft HubSpot created (recording it was what failed).
        // Keep where it landed and hold the send: staging it again would clone a second one.
        if ((result.errors.length > 0 || (hubspotOutcome !== undefined && !hubspotOutcome.ok)) && (hubspotOutcome?.campaignId ?? '') !== '') {
          const draftUrl = this.hubspotDraftUrl(hubspotOutcome?.hubspotUrl);
          const draftId = hubspotOutcome?.campaignId ?? '';
          this.surveySequenceSends.update((rows) => rows.map((row) => (row.briefId === send.briefId ? { ...row, draftUrl, draftId } : row)));
          this.holdUnresolvedSend(send.briefId);
          throw new Error(`HubSpot created the ${send.label} draft but staging did not finish. Check the draft in HubSpot before staging again.`);
        }
        // The HubSpot row's own refusal ("no audience found for this brief") before the job's
        // generic failure text, which is all `errors[0]` holds when the job itself set no error.
        if (hubspotOutcome !== undefined && !hubspotOutcome.ok && (hubspotOutcome.error ?? '') !== '') {
          throw new Error(hubspotOutcome.error);
        }
        if (result.errors.length > 0) {
          throw new Error(result.errors[0]);
        }

        // Record WHERE the draft landed. Without it the operator has to find three emails by name
        // among the hundreds the portal holds -- the template picker's own copy says "Showing 100
        // of 500". The link is built upstream from the connection's portal id, so it opens the
        // right portal rather than whichever one the reader happens to be signed into; the id is
        // kept too, because the link is absent when that portal id is unknown.
        const hubspotResult = (result.platformResults ?? []).find((platform) => platform.platform === 'hubspot');
        // A finished job can still report the HubSpot create as failed, with its reason on the row.
        if (hubspotResult !== undefined && !hubspotResult.ok) {
          throw new Error(hubspotResult.error || `HubSpot did not create the ${send.label}.`);
        }
        const draftUrl = this.hubspotDraftUrl(hubspotResult?.hubspotUrl);
        const draftId = hubspotResult?.campaignId ?? '';
        // The draft's warnings stay on its row: a retry after a later send fails skips this one, and its warnings must
        // still be shown then (`sequenceDraftWarnings`).
        const warnings = hubspotResult?.warnings ?? [];
        this.surveySequenceSends.update((rows) =>
          rows.map((row) => (row.briefId === send.briefId ? { ...row, draftUrl, draftId, ...(warnings.length > 0 ? { warnings } : {}) } : row))
        );

        staged.push(send.briefId);
        this.sequenceStagedBriefIds.set([...staged]);
      } catch (error) {
        if (!isCurrent()) {
          return;
        }
        // With the warnings of drafts already created, which a retry will skip and so never report again.
        const earlier = this.sequenceDraftWarnings();
        this.sequenceStagingMessage.set(
          `${this.sendWorkflowErrorText(error, 'The draft could not be created.')} (${send.label})${earlier === '' ? '' : ` Check the drafts already created: ${earlier}`}`
        );
        this.sequenceStagingState.set('error');
        return;
      }
    }

    const warnings = this.sequenceDraftWarnings();
    this.sequenceStagingMessage.set(
      warnings === ''
        ? `All ${sends.length} drafts were created in HubSpot. The workflow can be built now.`
        : `All ${sends.length} drafts were created in HubSpot, but check them before building the workflow. ${warnings}`
    );
    this.sequenceStagingState.set('done');
  }

  /**
   * Build the workflow from the generated series, with the operator's dates.
   *
   * Only for two sends or more. One email is scheduled and sent on its own, so there is nothing
   * for a workflow to sequence -- the audience is attached to that draft when it is staged.
   */
  protected async onBuildSequenceWorkflow(): Promise<void> {
    const projectSlug = this.activeFoundationSlug();
    const sends = this.surveySequenceSends();
    if (!this.canBuildSequenceWorkflow()) {
      return;
    }
    const generation = this.surveySequenceGeneration;
    const isCurrent = (): boolean => generation === this.surveySequenceGeneration;
    const typedName = this.sendWorkflowForm.controls.name.value.trim();
    const name = typedName === '' ? `${this.emailBriefOutput()?.eventDetails?.name ?? 'Survey'} - Workflow` : typedName;
    // Every date, always: Build is enabled only once each send has one (`sequenceDatesComplete`),
    // because campaign-service re-dates every wait step of the copied workflow from them.
    const dates = sends.map((_send, index) => (this.sequenceDatesForm.controls[`date-${index}`]?.value ?? '').trim());

    this.sendWorkflowState.set('building');
    this.sendWorkflowError.set('');
    this.sendWorkflowResult.set(null);

    try {
      const created = await firstValueFrom(
        this.campaignService.createSendWorkflow(projectSlug, {
          // No source workflow: campaign-service uses the configured one, which is the workflow
          // this flow is meant to clone.
          name,
          briefIds: sends.map((send) => send.briefId),
          sendDates: dates,
        })
      );
      if (!isCurrent()) {
        return;
      }
      // Pinned like the drafts' links: an https link on HubSpot's app host, or no link at all.
      this.sendWorkflowResult.set({ ...created, editUrl: this.hubspotDraftUrl(created.editUrl) });
      this.sendWorkflowState.set('done');
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      // Only a 4xx other than 408/429 created nothing, as `onStageSequenceSends` reads it. Anything
      // else may have built the workflow, so Build stays off until the operator has looked.
      const refused = error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
      if (!refused) {
        this.sendWorkflowUnconfirmed.set(true);
      }
      this.sendWorkflowError.set(
        refused
          ? this.sendWorkflowErrorText(error)
          : 'HubSpot did not confirm the workflow. Check HubSpot for it before building again, then start the series over if it is missing.'
      );
      this.sendWorkflowState.set('error');
    }
  }

  /**
   * Stage the email send — LFXV2-3201's create trigger.
   *
   * TWO upstream calls, in order, because creation is brief-scoped: the route is
   * `/projects/{slug}/briefs/{brief_id}/campaigns`, so a brief id must exist BEFORE create.
   * The email planner may not have persisted one yet -- staging can be the first write for this
   * send -- so this persists first and uses the id that comes back. It used to be that email
   * NEVER had one, because persistence was keyed on (foundation, event) with no delivery
   * dimension and the only row a lookup could find was a PAID brief; LFXV2-3198 widened the key,
   * so an email send now has a row of its own to find or create.
   *
   * The persist goes through `ensureEmailBriefId`, which consults `knownBriefIds` for a row this
   * session already owns at this (project, event) and RECORDS the row it persists. An earlier
   * version noted that no ownership was established and none was passed; that stopped being true
   * once the email persist began writing the cache, and the reason it had to is the same one the
   * note gave — the paid path reads that cache, so an email save that left it empty created a
   * SECOND brief for an event that already had one while paid went on addressing the first.
   *
   * `platforms: ['hubspot']` is legal here and only here — `CampaignCreateInput.platforms` is
   * typed `CampaignAnyPlatform[]`, the one request shape that admits the email channel.
   */
  protected async onStageEmailSend(): Promise<void> {
    const brief = this.emailBriefOutput();
    const sourceEmailId = this.selectedEmailTemplateId();
    const projectSlug = this.activeFoundationSlug();
    // Snapshot the DERIVED values with `copy`, not just `copy` itself. Everything below is built
    // after an await, and reading `copy.body` from a pre-await snapshot while reading the gates
    // live lets a generation that completes mid-stage make them disagree -- shipping a hero or
    // button whose body came from a copy that no longer exists. One moment in time, one config.
    const copy = this.emailCopy();
    // Snapshotted WITH `copy`, not read live at the payload below. `persistBrief` resolves on a
    // later tick, and a regeneration can clear `emailCopy` while staging is in flight -- a live
    // computed would then return '' and stage an empty body over the one the operator approved.
    const bodyHtmlForSend = this.emailBodyHtmlForSend();
    // No separate bodyIsStageable snapshot: emailHeroImageUrl, emailSponsors and emailCtaLabel
    // each already require it, so snapshotting them captures the body condition too. A fifth
    // variable would only be a second place for the same fact to live.
    const heroImageUrl = this.emailHeroImageUrl();
    const heroImageAlt = this.emailHeroAlt();
    const sponsors = this.emailSponsors();
    const ctaLabel = this.emailCtaLabel();
    const registrationUrl = this.emailRegistrationUrl();
    const ctaDestination = this.emailCtaDestination();
    // The A/B fields snapshot here too. They were the one exception, read live after the await
    // while every sibling came from this block -- so toggling A/B off, or editing variant B,
    // during the brief-id round trip staged post-await A/B state against pre-await copy and
    // hero: exactly the config-that-never-coexisted this block exists to prevent.
    const abTestWasStageable = this.abTestEnabled() && this.abTestIsStageable();
    const abTestDiscardAtSnapshot = this.abTestDiscardGeneration;
    const abTestSubjectB = this.abTestSubjectB();
    const abTestPreheaderB = this.abTestPreheaderBForSend();
    // The SANITIZED value, the same one the preview renders. Sanitizing only the preview was
    // worse than sanitizing neither: a tracking pixel pasted into the B textarea vanished from
    // the operator's preview while still shipping in the sent email, so the one person who could
    // have spotted it was the only one who could not see it.
    const abTestBodyHtmlB = this.abTestBodyHtmlBForSend();

    // Re-checked rather than trusted from `canStageEmail`: the button is one caller, and a
    // signal can change between the guard and the await below.
    //
    // The audience is re-checked with the OTHERS, not left out of the list. It is the one
    // precondition upstream actively refuses on (`resolveBuiltAudience`), so omitting it here
    // would let the enumeration drift from the guard it mirrors -- and the failure would arrive
    // from HubSpot after the draft work had begun rather than from this early return.
    if (
      brief === null ||
      sourceEmailId === '' ||
      projectSlug === '' ||
      this.emailAudience()?.status !== 'built' ||
      this.emailAudienceWriteInFlight() ||
      this.emailStaging() === 'staging' ||
      this.emailStagingUnresolved() ||
      this.sequenceLocksSingleSend() ||
      // Re-checked with the rest: the button disables itself, but a click is not a promise, and the hero snapshotted
      // above would be the previous image, or none, while a new one is still uploading.
      this.surveyHeroUploading() ||
      // Hidden in series mode; refused here too, so nothing can stage a restarted survey's
      // ORIGINAL brief.
      this.surveySeriesMode() ||
      // A survey email is its generated copy: with none, the draft would keep the template's own
      // content instead of promoting the survey. Tested on the SNAPSHOT above, like the body it
      // gates, so a regeneration landing mid-stage cannot make the two disagree.
      // Judged on the body as it will SHIP (`bodyHtmlForSend`, snapshotted with `copy`), not the generated one.
      (this.isSurvey() && !isStageableEmailCopy(copy, bodyHtmlForSend)) ||
      // Likewise a newsletter: staged without copy, the clone would carry LAST issue's content.
      (this.isNewsletter() && !isStageableEmailCopy(copy, bodyHtmlForSend)) ||
      // And with an unfinished image choice: an upload still running or an unusable link would be
      // sent as "keep", staging the previous issue's picture the operator believes they replaced.
      !this.newsletterImagesReady()
    ) {
      return;
    }

    this.emailStaging.set('staging');
    this.emailStagingStartedAt.set(Date.now());
    this.emailStagingMessage.set('');
    this.emailStagingDraftUrl.set('');
    this.emailStagingWarnings.set([]);

    // Bumped BEFORE the await below; the reset bumps the same counter to invalidate it.
    const generation = ++this.emailStagingGeneration;
    const isCurrent = (): boolean => generation === this.emailStagingGeneration;
    let dispatched: { projectSlug: string; briefId: string } | null = null;

    try {
      // Shared with the audience build via `ensureEmailBriefId`, so the two actions cannot write
      // two briefs for the same event.
      const briefId = await this.ensureEmailBriefId(brief, projectSlug);
      // A reset can land during that await. Abandoning here is what stops the create below --
      // which CLONES a HubSpot draft -- from running against the previous brief.
      if (!isCurrent()) {
        return;
      }
      // And the AUDIENCE can change during it: the Audience tab stays mounted, so a replacement
      // compose or attach started while the brief id was resolving would otherwise have the create
      // clone a draft against the list being replaced. Same gate `canStageEmail` holds, re-read.
      // The unresolved check is re-made against the RESOLVED brief id: the on-screen key is
      // `emailBriefId()`, which can be '' before the persist above assigns it. Its recovery is the
      // HubSpot check, not another stage, so it gets its own copy.
      if (this.unresolvedStages().has(this.stageScopeKey(projectSlug, briefId))) {
        this.emailStaging.set('error');
        this.emailStagingMessage.set('The last stage for this email ended without an answer. Check HubSpot and confirm before staging again.');
        return;
      }
      if (this.emailAudienceWriteInFlight() || this.emailAudience()?.status !== 'built') {
        this.emailStaging.set('error');
        this.emailStagingMessage.set('The send audience changed while staging. Stage again once it has finished updating.');
        return;
      }
      // The image choices are read below, after that await, so they are re-checked here too: an
      // upload removed or re-picked while the brief id resolved would otherwise be sent as "keep".
      if (!this.newsletterImagesReady()) {
        this.emailStaging.set('error');
        this.emailStagingMessage.set('An image changed while staging. Stage again once the header and images are finished.');
        return;
      }

      // A persist that reports success without an id cannot be followed by a create — the id is
      // a PATH segment upstream. Reported as a failure rather than retried, because a retry
      // would post a second brief for the same event.
      if (briefId === '') {
        this.emailStaging.set('error');
        this.emailStagingMessage.set(this.emailSaveFailureMessage('so the send was not staged. Try again.'));
        return;
      }

      // Built field-by-field rather than spread from the brief: `CampaignCreateRequest` is the
      // PAID shape (budget split, dates, keywords, headlines) and a brief carries none of those
      // under `eventDetails`. The email dispatcher reads only the identifiers plus
      // `hubspotConfig`; the paid-only fields are sent empty because the contract requires them
      // present, not because HubSpot consults them.
      const details = brief.eventDetails;
      const request: CampaignCreateRequest = {
        eventName: details.name,
        eventSlug: details.slug,
        countryCode: details.countryCode,
        registrationUrl: details.registrationUrl,
        campaignTypes: [],
        budgetUsd: 0,
        searchBudgetPct: 0,
        startDate: '',
        endDate: '',
        keywords: [],
        headlines: [],
        descriptions: [],
        geoTargets: [],
        platforms: ['hubspot'],
        // The BFF gates a newsletter's A/B test on the subject alone (no body B), and nothing else
        // in the request says which surface staged it.
        ...(this.isNewsletter() ? { deliveryType: 'newsletter' as const } : {}),
        // Generated copy rides along when it exists (LFXV2-2775). Spread conditionally rather
        // than sent as empty strings: upstream treats a blank subject as "leave the template's
        // own", and sending '' would be indistinguishable from an operator who generated nothing
        // — but it would also mean every staging call claimed to carry copy it did not have.
        hubspotConfig: {
          sourceEmailId,
          ...(copy === null ? {} : { subject: copy.subject, bodyHtml: bodyHtmlForSend, preheader: copy.preheader }),
          // The AI-generated CTA rides along as the native HubSpot button widget's text/url, not
          // embedded inline in `body` — `copy.cta` is the button's label; its destination is the
          // same registration URL the rest of the brief already points at. Sent only when the AI
          // actually produced a CTA, mirroring the subject/body/preheader spread above.
          //
          // Gated on the DESTINATION too, not just the label, and read from `emailCtaLabel` —
          // the same value the preview renders. `normalizeEventDetails` defaults an absent
          // registrationUrl to '', and the controller's allow-list drops buttonText and buttonUrl
          // together when the url is blank, so a label with no destination silently loses the CTA
          // the operator just previewed. Re-deriving the trim inline here is the duplication that
          // signal exists to remove, and it already drifted once.
          // buttonUrl is the GENERATOR's destination, not the brief's registration URL. The
          // generator omits its url for stages whose button is not about registering, so
          // substituting registrationUrl there sent "Submit Your Proposal" to the registration
          // page. When it omitted one, ctaLabel is '' and no button is sent at all.
          ...(ctaLabel !== '' ? { buttonText: ctaLabel, buttonUrl: ctaDestination } : {}),
          // The event-page links the body may keep (#3306). Judged, not trusted: the controller keeps
          // only those on the button's host or an LF-owned domain, and never forwards the list upstream.
          ...(this.emailExtractedLinks().length > 0 ? { secondaryLinkUrls: this.emailExtractedLinks() } : {}),
          // Gated on a non-blank BODY (via `emailHeroImageUrl`, which reads
          // `emailBodyIsStageable`), not merely on `copy` being non-null -- a present-but-empty
          // body is the reachable case, and this one is DATA LOSS rather than a cosmetic gap:
          // `RebuildEmailContent` replaces the whole widget tree, and a rebuild carrying a hero
          // but no body drops the cloned template's body entirely (see that function's comment
          // and TestHubSpot_APreheaderOnlyConfigLeavesTheDraftAlone). Staging does not require
          // generated copy, so a hero-only stage was reachable — and would have quietly emptied
          // the draft the operator was about to send.
          //
          // The scraped hero image and sponsor logos ride along as structured fields, not baked
          // into `bodyHtml` — `RebuildEmailContent` (`internal/dispatch/hubspot.go`) renders the
          // hero as its own hosted image module and each sponsor as its own image module in tiered
          // rows. The hero links to the event's registration page, matching the only link target a
          // brief carries.
          // heroLinkUrl is conditional for the same reason, but the hero IMAGE is not: the
          // controller pairs heroLinkUrl inside the heroImageUrl gate, so an image with no
          // registration URL still renders -- just unlinked, which is the correct degrade.
          // Not on a newsletter: its header is the previous issue's unless the operator's header
          // choice (spread below) replaces it, so the brief's scraped hero must not stand in for it.
          // `registrationUrl` is already canonical http(s) (`emailRegistrationUrl`), the same predicate the CTA
          // uses, so a raw non-empty check is not sending a link the server then drops. On a survey or report it
          // is the link being promoted, so the uploaded hero opens the survey or report.
          ...(this.isNewsletter() ? {} : this.heroConfigFields(heroImageUrl, registrationUrl, heroImageAlt)),
          ...(sponsors.length > 0 ? { sponsors } : {}),
          // A newsletter's header image (product feedback, 2026-12-03): the operator's own file (a
          // stored asset) or a link, which campaign-service writes INTO the previous issue's header
          // module. Keep sends nothing. Spread after the event hero so it is the one that counts
          // on this surface; `newsletterHeaderStagingConfig` is the pure mapping and is tested as
          // table rows in the shared package.
          ...(this.isNewsletter() ? newsletterHeaderStagingConfig(this.newsletterHeaderChoice()) : {}),
          // The image slots (Dec 5 / Dec 7): slot N at index N-1, an empty entry where the
          // previous issue's image is kept. Nothing at all when every slot keeps.
          ...(this.isNewsletter() ? newsletterBodyImagesStagingConfig(this.newsletterBodyImageChoices()) : {}),
          // A/B fields ride along only when the operator opted in AND variant B has content —
          // `hubspot.go`'s STEP 3B is best-effort but still requires non-empty subject/body to
          // write onto the variant, so an enabled toggle with nothing typed sends a single-variant
          // draft rather than an A/B test with an empty B side.
          // BOTH halves, not either: with `||`, filling only the subject sent `bodyHtmlB: ''`,
          // and upstream reads an empty string as "blank this field" rather than "leave it
          // alone" -- so a half-filled variant B cleared the body it was supposed to set. The
          // comment above already said the Go side requires both non-empty; the gate now agrees.
          // NARROWING is authoritative, widening is not. The pre-await snapshot exists to stop a
          // mid-stage edit producing a config that never coexisted -- but for A/B it also
          // overrode the operator: toggling OFF during the brief-id await left the snapshotted
          // variant B in the payload, and recipients got a two-variant test that was cancelled
          // before it was sent. That is externally visible and not undoable after staging.
          //
          // So: a variant that was on and is now off is DROPPED (the operator's explicit "stop"
          // wins), while everything else still comes from the snapshot. Turning A/B ON mid-await
          // is NOT honoured -- that would stage a half-filled variant assembled from two moments.
          // Unchanged discard counter, not a live flag re-read. `this.abTestEnabled()` reads
          // true again after an off->ON cycle during the await, while the controls this
          // snapshotted were emptied by the toggle-off -- so the flag check shipped a variant
          // the operator had discarded. The counter cannot be un-bumped.
          ...(abTestWasStageable && this.abTestDiscardGeneration === abTestDiscardAtSnapshot
            ? {
                abTestEnabled: true,
                subjectB: abTestSubjectB,
                // A newsletter's variant carries no body: both halves hold the issue's content,
                // and campaign-service gives the variant its own subject and preview text under
                // the kept header and footer. Same live read as the header image spread below.
                ...(this.isNewsletter() ? {} : { bodyHtmlB: abTestBodyHtmlB }),
                // Local name, renamed to `previewTextB` by the controller exactly as `preheader`
                // becomes `previewText`. Omitted when blank: upstream preserves the parent's
                // preview text for an absent value, so '' would blank B's preheader instead.
                ...(abTestPreheaderB !== '' ? { preheaderB: abTestPreheaderB } : {}),
              }
            : {}),
        },
      };

      // Recorded BEFORE the await: from here the create is on the wire and cannot be recalled.
      // Kept as a LOCAL too, so a stale reply settles its own dispatch and never its successor's.
      dispatched = { projectSlug, briefId };
      this.dispatchedStage = dispatched;
      const wireKey = this.stageScopeKey(projectSlug, briefId);
      this.createsOnWire.update((keys) => new Set([...keys, wireKey]));
      const outcome = await firstValueFrom(
        this.campaignService
          .createCampaign(request, projectSlug, briefId)
          // Released when the REQUEST settles, success or failure, whatever context is on screen.
          .pipe(finalize(() => this.createsOnWire.update((keys) => new Set([...keys].filter((key) => key !== wireKey)))))
      );
      // A DEFINITE refusal created nothing, whatever is on screen now. A cancel during the await
      // (`cancelStagingPoll`) held this dispatch as unresolved because the create might have
      // started; the answer says it did not, so that hold is released here -- before the context
      // check below, which would otherwise leave Stage, the pickers and audience writes locked
      // over a draft that cannot exist. No earlier hold can be cleared by mistake: a held scope
      // cannot start a stage.
      if (outcome.error && !outcome.indeterminate) {
        this.releaseStageHold(projectSlug, briefId);
        this.settleDispatch(dispatched);
      }
      // Checked here TOO, not only after the persist above. A reset landing during THIS await
      // leaves the request already sent -- the draft may well exist upstream -- but everything
      // after it belongs to the previous brief: the poll would run under the new context and
      // write `done` or `error` for a job nobody on screen is waiting for. The request cannot be
      // recalled; the state writes can be, and those are what the operator sees.
      if (!isCurrent()) {
        return;
      }

      if (outcome.error) {
        this.emailStaging.set('error');
        // An error is not always a refusal: the BFF marks a create that MAY have started (accepted
        // with no job, or unconfirmed after it left) as indeterminate. Held, or a retry duplicates it.
        if (outcome.indeterminate) {
          this.markStageUnresolved(projectSlug, briefId);
        }
        this.settleDispatch(dispatched);
        this.emailStagingMessage.set(outcome.error);
        return;
      }

      // POLL rather than trusting the ack. `createCampaign` answers 202 with a job id; the
      // HubSpot clone, the audience resolution and the copy application all run in the background
      // job, so reporting "Draft created" here claimed success for work that had not happened --
      // a dispatcher failure read as a created draft. The paid path already polls
      // (`implementation-tab`'s `pollJob`); this is the same contract for email.
      if (!outcome.jobId) {
        // No id to follow. Report the ack honestly rather than inventing an outcome -- and hold the
        // locks: the request WAS accepted, so a draft may still be created.
        this.emailStaging.set('error');
        this.markStageUnresolved(projectSlug, briefId);
        this.settleDispatch(dispatched);
        this.emailStagingMessage.set('Staging was accepted but returned nothing to track. Check HubSpot before retrying.');
        return;
      }

      this.pollStagingJob(outcome.jobId, projectSlug, briefId);
    } catch (error) {
      // The one rejection that is NOT indeterminate: the BFF refused a newsletter it could not
      // confirm as one before creating anything (`NEWSLETTER_BRIEF_UNCONFIRMED_CODE`), so nothing
      // is held and the operator is told to try again rather than to check HubSpot for a draft.
      if (dispatched !== null && this.isNewsletterBriefUnconfirmed(error)) {
        this.releaseStageHold(dispatched.projectSlug, dispatched.briefId);
        this.settleDispatch(dispatched);
        if (!isCurrent()) {
          return;
        }
        this.emailStaging.set('error');
        this.emailStagingMessage.set(NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE);
        return;
      }
      // A failure AFTER the create left is indeterminate: it may have reached the BFF and started.
      // Fail closed and hold its scope; a failure before dispatch (the persist) has nothing to hold.
      // ITS OWN dispatch, from the local: a stale rejection must not settle a newer stage's state.
      if (dispatched !== null) {
        this.markStageUnresolved(dispatched.projectSlug, dispatched.briefId);
        this.settleDispatch(dispatched);
      }
      // Guarded like every other write in this method. A reset mid-stage would otherwise raise a
      // failure banner for a brief nobody is looking at -- and on the email tab that reads as
      // "your staging failed" about work the operator has already navigated away from.
      if (!isCurrent()) {
        return;
      }
      // The cause is not surfaced: a create failure can carry upstream detail, and the job
      // result collapses every dispatcher error to one string anyway.
      this.emailStaging.set('error');
      // After dispatch the create may already be running, and the stage is held as unresolved:
      // "try again" there invited a duplicate draft, so the copy points at HubSpot instead.
      this.emailStagingMessage.set(
        dispatched !== null
          ? 'Staging ended without an answer and a draft may still be created. Check HubSpot before staging again.'
          : 'Staging failed. Check the HubSpot connection and try again.'
      );
    }
  }

  /**
   * Search the project's HubSpot marketing emails for one to clone.
   *
   * Debounce is deliberately absent: this is called on ARRIVAL and on an explicit Search press,
   * not per keystroke. campaign-service walks every page and matches in-process, so a filtered
   * search is genuinely expensive — firing one per character would be the wrong trade.
   */

  protected searchEmailTemplates(rawQuery: string, scopeMode: 'auto' | 'none' = 'auto'): void {
    // Trimmed to match what the SERVER actually searches: the controller trims `q` before
    // calling upstream, so a whitespace-only input runs the UNFILTERED portal search. Storing
    // it raw made the empty state read `No templates match "   "` about a search that had no
    // filter at all — the same class of lie as naming the draft query, one boundary further in.
    const query = rawQuery.trim();
    const projectSlug = this.activeFoundationSlug();
    if (projectSlug === '') {
      // The page is reachable by an ED of any foundation and templates are per-project, so a
      // missing slug must not fall back to some other portal's templates.
      this.emailTemplates.set(null);
      this.dropEmailTemplateList();
      // Same reason as the reset below: a stale `false` would render "Connect HubSpot" instead of
      // this message, because the template checks the channel flag first.
      this.emailChannelEnabled.set(null);
      this.emailTemplatesError.set('Select a foundation before searching for a template.');
      return;
    }

    // An event email with no query searches its BRAND rather than listing the portal: the brand's
    // phrases go upstream as `match` and come back as one walk over the scan range. A typed query
    // and "Show all templates" both search the whole portal, as before. 'none' is the fallback a
    // scoped search runs on itself when the brand yields nothing, so it never re-scopes.
    const scope = scopeMode === 'auto' && query === '' && !this.emailTemplatesShowAll() ? this.emailTemplateScope() : null;
    this.emailTemplatesScoped.set(scope !== null);
    this.emailTemplatesHiddenCount.set(0);
    this.emailTemplatesShowOtherEditions.set(false);
    this.emailSearchScopeKey = scope === null ? '' : scope.phrases.join('|');
    if (scopeMode === 'auto') {
      this.emailTemplatesScopeFellBack.set(false);
    }

    this.emailTemplateQuery.set(query);
    this.emailTemplateSubmittedQuery.set(query);
    // Captured at dispatch, alongside the slug actually passed to the request below, so the
    // "not connected" copy names the project that was queried even if the foundation changes
    // while the response is in flight.
    this.emailSearchProjectSlug.set(projectSlug);
    this.emailTemplatesLoading.set(true);
    this.emailTemplatesError.set(null);
    // Reset alongside the error, not only on a foundation switch. The template checks
    // `emailChannelEnabled() === false` BEFORE the error branch, so a stale false from an earlier
    // response outranks a real failure: after one "not connected" answer, a later transport error
    // still rendered "Connect HubSpot for this foundation" and the user never saw "Could not load
    // templates." Null means "not yet known for this search", which is the truth at this point.
    this.emailChannelEnabled.set(null);

    // Generation guard. Every call is an independent subscribe, so a slow earlier response can
    // land after a newer one and overwrite the list, truncation flag and error while
    // `emailTemplateQuery` already shows the later search. The foundation-switch handler clears
    // these signals but cannot stop an in-flight response from refilling them — under the NEW
    // foundation — which is the cross-portal leak that handler exists to prevent.
    // The suggestion is cleared at DISPATCH, not only in the terminal arms below: it describes the
    // rows being replaced, and the success arm re-derives it against the new ones. The operator's
    // selection is theirs and survives the search -- nothing here ever selects on their behalf.
    this.clearEventTemplateSuggestion();

    const generation = ++this.emailSearchGeneration;
    const isCurrent = (): boolean => generation === this.emailSearchGeneration;

    // A scoped search that cannot answer for the brand -- nothing cloneable in the scan range, or
    // a failure -- lists the portal instead and says so. Replacing the list rather than dropping
    // it, so an operator's selection survives exactly as it does across any other search.
    const fallBackToPortal = (): void => {
      this.emailTemplatesScopeFellBack.set(true);
      this.searchEmailTemplates('', 'none');
    };

    // An unscoped search is the exact request it always was; only a scoped one carries `match`.
    const search$ =
      scope === null
        ? this.campaignService.searchHubSpotEmails(projectSlug, query)
        : this.campaignService.searchHubSpotEmails(projectSlug, query, scope.phrases);
    search$.pipe(take(1)).subscribe({
      next: (result) => {
        if (!isCurrent()) {
          return;
        }
        this.emailTemplatesLoading.set(false);
        this.emailChannelEnabled.set(result.enabled);
        if (!result.enabled) {
          // Not an error: HubSpot simply is not connected for this project, which is the steady
          // state everywhere the channel is not set up.
          this.emailTemplates.set(null);
          this.dropEmailTemplateList();
          return;
        }
        if (result.error && scope !== null) {
          fallBackToPortal();
          return;
        }
        if (result.error) {
          // The service reached HubSpot and HubSpot refused. Leave the list NULL rather than
          // empty — an empty list would claim the portal has no templates.
          this.emailTemplates.set(null);
          this.dropEmailTemplateList();
          this.emailTemplatesError.set(result.error);
          return;
        }
        // A row with no id cannot be selected — `sourceEmailId` takes that value — so it is
        // dropped rather than rendered as a choice that cannot be made.
        const selectable = result.emails.filter((e) => !!e?.id);
        if (selectable.length === 0 && result.emails.length > 0) {
          // The response CARRIED rows and every one of them was unusable. Reporting that as an
          // empty list would render "This portal has no marketing emails yet" — a claim about
          // the portal, made from a response that proves the opposite. The server already drops
          // id-less rows (campaign-service.service.ts), so reaching here means the contract was
          // violated somewhere upstream; that is a read failure, not an empty portal.
          //
          // NULL rather than [], for the same reason the error arms use null: only a search
          // that genuinely came back with nothing can support the empty-portal claim.
          this.emailTemplates.set(null);
          this.dropEmailTemplateList();
          this.emailTemplatesError.set('Could not load templates. Try again.');
          return;
        }
        // Scoped: keep only rows that can be a clone source for this send. What is left over is
        // counted, not silently lost; nothing left at all means the brand has no template in the
        // scan range, which the portal listing answers better than an empty picker.
        let rows = selectable;
        if (scope !== null) {
          rows = selectable.filter((template) => classifyEmailTemplate(template, scope) !== 'excluded');
          if (rows.length === 0) {
            fallBackToPortal();
            return;
          }
          this.emailTemplatesHiddenCount.set(selectable.length - rows.length);
        }
        this.emailTemplates.set(rows);
        this.emailTemplatesTruncated.set(result.possiblyTruncated);
        this.applyEventTemplateSuggestion(rows);
        this.autoSelectSurveyTemplate(rows);
        this.autoSelectNewsletterTemplate(rows);
      },
      error: () => {
        if (!isCurrent()) {
          return;
        }
        if (scope !== null) {
          fallBackToPortal();
          return;
        }
        this.emailTemplatesLoading.set(false);
        // NULL, not []. A failed search says nothing about what the portal holds.
        this.emailTemplates.set(null);
        this.dropEmailTemplateList();
        this.emailTemplatesError.set('Could not load templates. Try again.');
      },
    });
  }

  /**
   * Track what is TYPED, not only what was last searched.
   *
   * Without this the input is one-way and `emailTemplateQuery` only changes inside
   * `searchEmailTemplates` — so typing "kubecon" and clicking Search re-ran the PREVIOUS query
   * (empty on arrival), returning the full listing while the box still read "kubecon". The user
   * concludes their search matched everything. It also let the empty-state copy name a different
   * string than the box held.
   */
  protected onEmailTemplateQueryInput(value: string): void {
    this.emailTemplateQuery.set(value);
  }

  /**
   * The single entry point for a USER-initiated search — both the button and Enter.
   *
   * The gate lives here rather than on the button, because `[disabled]` only ever covered the
   * button: Enter called `searchEmailTemplates` directly, so holding it down fired a full portal
   * walk per repeat while the button next to it was visibly disabled. The generation counter
   * discards the late responses but does NOT cancel the requests — each one still walks every
   * page server-side (the interface documents `q` as matched in-process, page by page), so the
   * cost is paid upstream regardless of which answer the UI keeps.
   *
   * Refusing while a search is in flight is safe rather than lossy: the request already running
   * is for whatever the box held when it started, and the operator can search again the moment
   * it answers.
   */
  protected onEmailTemplateSearchSubmit(): void {
    if (this.emailTemplatesLoading()) {
      return;
    }
    this.searchEmailTemplates(this.emailTemplateQuery());
  }

  /** The ONLY writer of a non-empty selection: an operator's click on a row (#2057). */
  protected onSelectEmailTemplate(id: string): void {
    this.selectedEmailTemplateId.set(id);
    // Keep the ROW, not just the id. A later narrowed search can return a result set that does
    // not contain it, and `emailTemplatesRendered` can only splice a row it can still find -- so
    // without this the selection went invisible while `canStageEmail` stayed enabled on the id
    // alone, and staging would clone a template no longer on screen.
    this.selectedEmailTemplateRow.set(this.emailTemplates()?.find((t) => t.id === id) ?? null);
  }

  /**
   * Leave the brand scope and list the portal's recent emails: the escape hatch for an operator
   * who knows a template the brand search does not find. Refused while a search is in flight, for
   * the reason `onEmailTemplateSearchSubmit` gives.
   */
  protected onShowAllEmailTemplates(): void {
    if (this.emailTemplatesLoading()) {
      return;
    }
    this.emailTemplatesShowAll.set(true);
    this.searchEmailTemplates('');
  }

  /** Return to the event brand's templates after a typed search or "Show all". */
  protected onShowScopedEmailTemplates(): void {
    if (this.emailTemplatesLoading()) {
      return;
    }
    this.emailTemplatesShowAll.set(false);
    this.searchEmailTemplates('');
  }

  /** Retry a failed campaign list — the action the failure state exists to offer. */
  protected retryBriefCampaigns(): void {
    this.loadBriefCampaigns();
  }

  /**
   * Re-read the campaigns already created for this event, for the Implement tab's panel (#4983):
   * its Retry, and after a create job settles. List only — see `loadBriefCampaigns`.
   */
  protected refreshImplementCampaigns(): void {
    this.loadBriefCampaigns(false);
  }

  /**
   * `readAt` is the `savedBriefRefreshToken` Planning's lookup was DISPATCHED under — see the
   * output's own docblock in `planning-tab.component.ts`. It is the only thing that separates a
   * cached replay of what this session already knows from a genuinely fresh read of a row that
   * moved under it, and the adopt branch below is where that distinction is spent.
   */
  protected onRestoreSavedBrief(brief: CampaignBriefOutput, briefId: string, etag: string | null | undefined, approved: boolean, readAt: number): void {
    // Adopt the brief's OWN program first. The lookup is keyed on `(event_slug, project)` and
    // carries no program type, so an Events brief can be offered while the page sits on
    // Education, and restoring it would leave the selector describing one program while the brief
    // on screen belongs to another.
    //
    // It has to happen HERE rather than being left to the user, because the correction is a trap:
    // changing the selector runs `resetToPlanning`, which discards `briefOutput` — so the brief
    // they just restored is thrown away and they are back on an empty Planning tab. (Ownership
    // survives: `resetToPlanning` no longer clears `knownBriefIds`, because the upstream row is
    // still there. It is the BRIEF that is lost, not the right to save it.)
    //
    // The subscription DOES fire for this write — an earlier comment here claimed it saw no
    // change, which was wrong. `adoptingRestoredProgram` is what stops it resetting, rather than
    // this statement happening to run before the ownership write.
    //
    // Driven through the CONTROL, not the signal: the subscription mirrors the control into
    // `selectedProgramType`, so writing the signal alone would leave the visible selector showing
    // the old program.
    this.adoptBriefProgram(brief);
    // A restore replaces whatever Planning was asked to edit; a planner re-created by the adoption
    // above must not re-open that brief over the one being restored (#4983).
    this.planningEditRequest.set(null);

    // Recorded BEFORE the handoff, so the suppressed-save branch below can put it on the
    // resting state in one place.
    //
    // Filed under the foundation AND the event it was loaded for, like a created id: a restored
    // id names exactly one row, so replaying it to any other project or event would be refused
    // there — or, worse, accepted against a brief this session never loaded.
    const key = this.ownershipKey(this.activeFoundationSlug(), brief);
    if (key !== null) {
      // The load-time validator is RECORDED when the read produced one (LFXV2-3204). A restore
      // is the one path that knows exactly which version the user was shown, so it is the path
      // that can hand the next save a last-seen ETag. `replaceBrief` prefers it over the ETag
      // its own find reads, which is what lets the precondition actually fire: a concurrent
      // editor who moved the row since this load now produces a `stale-brief` refusal instead of
      // being silently overwritten.
      //
      // `absence` is recorded ONLY when there is no validator, because dropping the validator is
      // not neutral bookkeeping like recording one: it LICENSES the next save to overwrite,
      // since with no last-seen ETag the server falls back to its own fresh read and the
      // precondition passes. Handing out that licence for free on every restore is precisely the
      // last-write-wins bug. With an ETag present the save is verified, so no licence is needed
      // and none is granted.
      //
      // When the read yielded NO ETag the classification stays `'overwrite'`, and that is
      // deliberate rather than an oversight. It is still a DECISION — the user was shown the
      // stored content and chose to work from it — which is the distinction this field draws
      // against `'unknown'`, where nothing was displayed and nothing was chosen. Marking it
      // `'unknown'` would refuse the first save after any restore whose read returned no
      // validator, which is this feature's main path and not a conflict anyone can act on.
      //
      // A 412 from the recorded ETag is a speed bump, not a wall: the conflict handler promotes
      // the session to explicit overwrite permission, so the user is told someone else got there
      // first and the next Proceed saves their version over it. That is the chosen behavior —
      // one honest refusal, then the existing proceed-again path.
      // Bumped for THIS key only. A single session counter would make a restore of event A
      // invalidate a queued save of event B, discarding an id B's own predecessor save created
      // and turning a correct save into an `unowned-brief-exists` refusal. Ownership is keyed by
      // `(project, event)`, so its epoch has to be too.
      this.ownershipEpochs.set(key, (this.ownershipEpochs.get(key) ?? 0) + 1);
      // NORMALISED with `?? null` first, then compared with a strict `=== null`, because the
      // validator originates across an HTTP boundary: an older pod mid-rolling-deploy omits the
      // field and JSON yields `undefined`, a value the declared `string | null` forbids and the
      // wire produces anyway. Collapsing both spellings of absence to `null` up front is what
      // lets the strict comparison below be correct — there is no loose-null invariant here to
      // rely on. Treating `undefined` as "present" would withhold the overwrite licence and
      // refuse the first save after a restore as `unverified-validator`.
      const validator = etag ?? null;
      // The OFFER is not always the freshest account of this row. Planning caches its lookup and
      // is visibility-toggled rather than destroyed, so after this session approved a restored
      // brief — which files the post-approval ETag and `approved: true` here — a second Restore
      // replays the PRE-approval pair the cache still holds. Overwriting a validator this session
      // knows to be newer with a stale one earns a 412 on the next save, and replaying
      // `approved: false` re-runs an approval against a row that is already approved.
      //
      // Guarded on the id, not just the key: a different id under the same key is a different row
      // and this session's record says nothing about it, so the offer is then the only account
      // there is and is taken verbatim.
      //
      // The id is NOT enough on its own, and an earlier revision stopped there. A matching id
      // proves the two accounts describe the same row; it says nothing about which of them is
      // newer. After this session approved version 2, another editor can replace that row with a
      // draft version 3 — and campaign-service's replace resets `status` to `draft` — so a
      // Planning lookup that runs after that (a url switched away and back, say) returns the
      // draft, while this session's record still says version 2 and `approved: true`. Preferring
      // the record there skips `approveRestoredBrief` and enables Create Campaign against a
      // draft upstream refuses: #3801 reached through a third door.
      //
      // `readAt` is what separates the two cases, because both sides stamp the same counter.
      // The offer's is the token its READ was dispatched under; the record's is the token this
      // session was on when it wrote the record, taken before the bump that announced it. So an
      // offer stamped ABOVE the record was read after this session's last write and is the newer
      // account — take it verbatim, including an `approved: false` that contradicts what this
      // session believed. At or below, it is the cached replay the record exists to outrank.
      //
      // Either way the kept account keeps its OWN date: `held` re-files the stamp it already
      // carried, and a record built from the offer is stamped with the offer's `readAt`. Neither
      // takes the live token, which is at or above both — see `rememberBriefId`. Re-dating a
      // record here would raise the bar the next lookup has to clear, and a restore in the window
      // between a save and its re-lookup landing would then disqualify that very lookup.
      const held = this.knownBriefIds.get(key);
      const offerIsNewer = held !== undefined && readAt > held.readAt;
      const record: { id: string; etag: string | null; absence?: 'overwrite' | 'unknown'; approved?: boolean; readAt: number; contentAt: number } =
        held !== undefined && held.id === briefId && !offerIsNewer
          ? held
          : { id: briefId, etag: validator, readAt, contentAt: readAt, ...(validator === null ? { absence: 'overwrite' as const } : {}) };
      this.rememberBriefId(key, record);
      // Keeping the record's metadata means the CONTENT and the metadata now come from two
      // different reads, and that is only sound while nothing changed the content in between.
      // When something did — this session saved a new version, or a conflict told it another
      // writer had — the offer still carries the bytes Planning cached BEFORE that write, while
      // the ETag, the approval and the id all describe the row as it is now. Handing that pair on
      // would show one version and enable Create Campaign against another, which upstream builds
      // from the stored row rather than from anything on screen.
      //
      // So the restore still opens — the user asked for this content and it is the only copy
      // anyone has — but it opens as a refusal: no approval is carried, the auto-approve is
      // skipped, and the banner says the stored brief moved. The bump re-reads the row, and the
      // next Restore offers a pair whose two halves agree, at which point `offerIsNewer` makes it
      // win outright. One round trip, and nothing is created from a brief the user never saw.
      const supersededNotice =
        record === held && readAt < held.contentAt
          ? 'This saved brief changed after the copy shown here was read, so Create Campaign stays disabled. The stored brief has been re-read — return to Planning and choose Restore again to work from the current version.'
          : null;
      if (supersededNotice !== null) {
        this.savedBriefRefreshToken.update((token) => token + 1);
      }
      // Read off `record`, NOT off `held`: when the id guard above rejected `held` it describes a
      // different row, and its approval state says nothing about this one.
      //
      // `??`, not `approved || …`: the winning account's own answer settles it, and an OR cannot
      // express that. A save that replaced an approved brief and then failed to re-approve it
      // files `approved: false` and outranks the offer — and `approved || …` would still short-
      // circuit on the offer's stale `true`, skip `approveRestoredBrief`, and enable Create
      // against a draft campaign-service refuses: #3801 through yet another door. The offer is
      // consulted only where the record is SILENT, which is the honest-ignorance case the field's
      // own docs describe — a conflict promotion deliberately drops `approved` to fall back here.
      this.onProceedToImplementation(brief, true, record.approved ?? approved, supersededNotice);
      return;
    }
    this.onProceedToImplementation(brief, true, approved);
  }

  /**
   * Rule 4 (#7313): the user confirmed, on the Implementation tab, saving the brief on screen over the saved sections a
   * `platform-exists` refusal named. The same merge save goes again with just those platforms in `replace`; the saved
   * brief's other sections and its event fields are untouched, and anything the server refuses comes back as before.
   */
  protected onSaveOverBriefPlatforms(platforms: CampaignPlatform[]): void {
    const brief = this.briefOutput();
    // A second confirm before the banner goes would queue another save that picks up the first one's id and runs as owner.
    if (brief === null || platforms.length === 0 || this.briefSaveInFlight()) return;
    this.persistBrief(brief, 'merge', platforms);
  }

  /**
   * Save the brief on screen OVER the stored one, after an `unowned-brief-exists` refusal (#4731).
   *
   * That refusal is the LFXV2-3200 guard, and it is right: a generated brief must not silently
   * replace a row nobody here opened. But its only escape was Restore, which discards the brief on
   * screen — so a regenerated brief, and the callouts and sitelinks generated with it, could never be
   * saved, and the extension capability check (which needs a saved id) never ran.
   *
   * This is the explicit, warned version of the overwrite the guard withholds. It does not widen the
   * guard: anyone shown this refusal can already Restore the stored brief and then save over it.
   *
   * The id comes from a fresh READ, because the refusal withholds it by design (see
   * `CampaignBriefPersistResult.conflict`). The read's ETag is recorded as the last-seen validator, so
   * the save is a real `If-Match`: a writer who moves the row between this read and the save gets
   * the existing `stale-brief` warning, not a silent overwrite. With no ETag the record takes
   * `absence: 'overwrite'`, as a restore does — the user chose this replace, which is the decision
   * that marker records.
   *
   * The ownership EPOCH is bumped like a restore's, so a save already queued for this event cannot
   * pick up an id it was not sent with. `persistBrief` then snapshots the new epoch and sends it.
   *
   * The record is stamped `contentChanged` and Planning is refreshed. This read may have seen a
   * version newer than the Restore offer Planning cached, and if the replacing save then fails, a
   * Restore would otherwise pair that offer's older content and approval with this newer ETag and
   * enable Create against content the screen never showed. The stamp makes such an offer read as
   * superseded, exactly as a conflict promotion does — and, like that promotion, the record carries
   * no `approved`, so the next Restore takes the re-read row's own answer.
   */
  protected onReplaceSavedBrief(): void {
    const brief = this.briefOutput();
    const projectSlug = this.activeFoundationSlug();
    const key = brief === null ? null : this.ownershipKey(projectSlug, brief);
    // Unreachable while the button is shown: the refusal it answers needed a brief, a project and
    // an event slug to happen at all. Guarded rather than asserted, because a click is an event.
    if (brief === null || projectSlug === '' || key === null) return;

    // A discard or a newer save while the read is out makes its answer stale: the brief it would
    // re-save is no longer the one on screen, or a newer outcome already owns the banner. The slug is
    // checked as well, as `loadCreateCapabilitiesFor` does: a foundation switch bumps the display
    // counter (and never the ownership one) only once the `activeFoundationSlug` subscription runs,
    // and a read answered in between would otherwise reach `persistBrief`, which files the brief
    // under the NEW foundation.
    const generation = this.briefPersistenceGeneration;
    const ownershipAtSend = this.ownershipGeneration;
    const mayAdopt = (): boolean =>
      generation === this.briefPersistenceGeneration && ownershipAtSend === this.ownershipGeneration && projectSlug === this.activeFoundationSlug();
    this.briefPersistence.set({ status: 'saving', briefId: null, message: null, approved: false });

    this.campaignService
      .loadBrief(brief.eventDetails.slug, projectSlug, brief.deliveryType ?? 'paid-marketing', brief.emailStage ?? '')
      // Cancelled with the page: a read answered after navigation would reach `persistBrief`, which
      // reads the foundation selected THEN and could file this brief under another project.
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (!mayAdopt()) return;
          // Persistence went dark since the refusal: nothing can be saved or replaced, which is what
          // `persistBrief` reports for `enabled: false` too — the idle state, not an error.
          if (result.status === 'off') {
            this.briefPersistence.set(this.idlePersistence);
            return;
          }
          // `unreadable` is replaceable too: the row exists and was observed, it just cannot be
          // mapped back — and it can never be restored, so replacing it is the only way forward.
          // `none` means the row went away since the refusal; the save below then simply creates.
          if (result.briefId !== null) {
            // Normalised first, as `onRestoreSavedBrief` does: an older pod mid-rolling-deploy omits
            // the field, JSON yields `undefined`, and treating that as a validator would withhold
            // the overwrite licence and refuse this very save as `unverified-validator`.
            const validator = result.etag ?? null;
            this.ownershipEpochs.set(key, (this.ownershipEpochs.get(key) ?? 0) + 1);
            this.rememberBriefId(key, {
              id: result.briefId,
              etag: validator,
              contentChanged: true,
              ...(validator === null ? { absence: 'overwrite' as const } : {}),
            });
            this.savedBriefRefreshToken.update((token) => token + 1);
          }
          // A full replace, not a merge: this is the one action that writes over every saved platform (#7313).
          this.persistBrief(brief, 'replace');
        },
        error: (err: unknown) => {
          console.error('[campaigns] Failed to read the saved brief to replace it', err);
          if (!mayAdopt()) return;
          this.briefPersistence.set({
            status: 'error',
            // '' as the refusal carries it, NOT null: `canSubmit` blocks an error only while the id is
            // non-null, and null would re-enable Create for a brief that is still unsaved.
            briefId: '',
            // Names both ways forward, as the refusal it stands in for did: the note under it speaks of
            // opening the saved brief, which this sentence must not leave unexplained.
            message:
              'The saved brief could not be read, so it was not replaced. Try Replace saved brief again, or reload and open the saved brief from the Plan tab (enter the event URL there if it is not already filled in).',
            approved: false,
            conflict: 'unowned-brief-exists',
          });
        },
      });
  }

  /**
   * Read the email channel's metrics for the current brief.
   *
   * Re-read on every entry rather than cached, matching `loadBriefCampaigns` on the paid side and
   * for the same reason: on this channel the numbers change when a HUMAN presses send in HubSpot,
   * entirely outside this app. A cached read would show an operator the state from before the
   * send they just performed, which is the one moment they are most likely to be looking.
   *
   * No `window` is passed. campaign-service resolves a per-platform default, and on this channel
   * the window does not scope the counters at all — it selects which emails are in scope by send
   * date, and the counters returned are then that email's totals TO DATE. Sending a window from
   * here would imply a period the numbers do not cover.
   */
  protected loadEmailMetrics(): void {
    const projectSlug = this.activeFoundationSlug();
    // Fall back to the OWNED id when the signal is empty. `resetEmailBriefDerivedState` clears
    // `emailBriefId`, which parked the tab in `idle` -- and because Refresh is disabled there, an
    // operator returning to Monitor after a reset had no way to load anything at all. The
    // ownership cache survives the reset and names the same row, so the read is recoverable
    // without a re-persist.
    const brief = this.emailBriefOutput();
    const ownershipKey = brief === null ? null : this.ownershipKey(projectSlug, brief);
    const briefId = this.emailBriefId() || (ownershipKey === null ? '' : (this.knownBriefIds.get(ownershipKey)?.id ?? ''));

    // Bumped BEFORE the early return as well as before the request, for the reason
    // `loadBriefCampaigns` gives: the early return is itself a context change ("this context has
    // no brief"), and leaving the counter alone there would let a request dispatched under the
    // PREVIOUS brief land afterwards and still pass `isCurrent()`.
    const generation = ++this.emailMetricsGeneration;
    const isCurrent = (): boolean => generation === this.emailMetricsGeneration;

    // Both are genuine preconditions of the route, not defaults to paper over: the BFF refuses an
    // empty `project` or `brief_id` with a 400. Reporting the missing precondition is more useful
    // than showing the operator that 400.
    if (projectSlug === '' || briefId === '') {
      this.emailMetrics.set(null);
      this.emailMetricsState.set('idle');
      this.emailMetricsError.set('');
      return;
    }

    // Cleared on EVERY entry, before dispatch. The generation counter fixes the LATE response; it
    // does nothing about the window before any response, during which the previous brief's
    // counters would still be on screen under the new one.
    this.emailMetrics.set(null);
    this.emailMetricsState.set('loading');
    this.emailMetricsError.set('');
    this.campaignService
      .getBriefMetrics(projectSlug, briefId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (metrics: BriefMetrics) => {
          if (!isCurrent()) {
            return;
          }
          this.emailMetrics.set(metrics);
          this.emailMetricsState.set('loaded');
        },
        error: () => {
          if (!isCurrent()) {
            return;
          }
          // Left as `null`, NOT as an empty result. An empty result renders as "nothing staged
          // yet", which is a claim about HubSpot this failed request establishes nothing about.
          this.emailMetrics.set(null);
          this.emailMetricsState.set('error');
          this.emailMetricsError.set('Could not read email performance. Retry, or check the HubSpot connection.');
        },
      });
  }

  /** The header control's latest choice: see `NewsletterHeaderImageComponent`. */
  protected onNewsletterHeaderChoice(choice: NewsletterHeaderImageChoice): void {
    this.adoptNewsletterImageChoicesBrief();
    this.newsletterHeaderChoiceStore.set(choice);
  }

  /**
   * The images control's latest report: the choices of the slots it has mounted. Merged into the
   * page's choices slot by slot, so a slot that is not in the report (it is unmounted while the
   * previous issue is read again, say) keeps its choice. See `newsletterBodyImageChoiceStore`.
   */
  protected onNewsletterBodyImageChoices(choices: NewsletterBodyImageChoice[]): void {
    this.adoptNewsletterImageChoicesBrief();
    this.newsletterBodyImageChoiceStore.update((current) => {
      const next = new Map(current);
      for (const choice of choices) next.set(choice.slot, choice);
      return next;
    });
  }

  /**
   * The preview's `Change image`: the header is changed in the one mounted control, a little way
   * above the preview, so this brings it into view and focuses it rather than opening a second
   * picker whose state the page could not keep in step.
   */
  protected onChangeNewsletterHeader(): void {
    this.newsletterHeaderControl()?.focus();
  }

  /** The preview's `Change images`: the slots are filled in the one mounted images control, as the header is. */
  protected onChangeNewsletterBodyImages(): void {
    this.newsletterBodyImagesControl()?.focus();
  }

  /**
   * The Implementation tab's Retry for a failed bidding-capability read (#3299).
   *
   * Never a silent no-op: the read needs a brief id, and without one it would return at once and
   * leave the tab showing a Retry that did nothing. A save refused over an unopened saved brief
   * retries its capabilities-alone read (#7301). Otherwise, without an id, the state is set to
   * `unknown`, which the tab answers with the "save the brief" guidance — a successful save is
   * what starts the read (see the persist success arm).
   */
  protected retryCreateCapabilities(): void {
    if (readsCapabilitiesAfterRefusedSave(this.briefPersistence().conflict)) {
      this.loadCreateCapabilitiesAlone();
      return;
    }
    if (!this.briefPersistence().briefId) {
      this.briefCampaignsCapabilityRead.set('unknown');
      return;
    }
    this.loadCreateCapabilities();
  }

  /**
   * Whether every newsletter image choice can be staged as chosen: true off the newsletter
   * surface. An upload still running or a link that is not a usable URL is not ready, and is never
   * sent as "keep" in its place. Read by `canStageEmail` and re-read by `onStageEmailSend`.
   */
  private newsletterImagesReady(): boolean {
    if (!this.isNewsletter()) return true;
    return this.newsletterHeaderChoice().ready && this.newsletterBodyImageChoices().every((choice) => choice.ready);
  }

  /** Whether a create was refused because its newsletter brief could not be confirmed, which creates nothing. */
  private isNewsletterBriefUnconfirmed(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.error as { code?: unknown } | null)?.code === NEWSLETTER_BRIEF_UNCONFIRMED_CODE;
  }

  /**
   * Make the issue on screen the one the image choices belong to: when the controls report for an
   * issue other than the one the stored choices were made for, those are dropped first, so a
   * choice can never carry from one issue onto another.
   */
  private adoptNewsletterImageChoicesBrief(): void {
    const brief = this.emailBriefOutput();
    if (this.newsletterImageChoicesBrief() === brief) return;
    this.newsletterImageChoicesBrief.set(brief);
    this.newsletterHeaderChoiceStore.set(NEWSLETTER_HEADER_KEEP_CHOICE);
    this.newsletterBodyImageChoiceStore.set(new Map());
  }

  /**
   * The staged draft's link, only when it points at HubSpot's app (`HUBSPOT_APP_HOST_PATTERN`);
   * '' otherwise. The value comes from campaign-service and is not checked on the way through the
   * BFF, so the host is pinned here, the same way list links are pinned server-side.
   */
  private hubspotDraftUrl(raw: string | undefined): string {
    const href = canonicalHttpUrl(raw);
    try {
      return href !== '' && new URL(href).protocol === 'https:' && HUBSPOT_APP_HOST_PATTERN.test(new URL(href).hostname) ? href : '';
    } catch {
      return '';
    }
  }

  /**
   * Abandon an in-flight staging poll and return the button to idle.
   *
   * CANCEL, do not merely bump past it: `pollStagingJob` never reads `emailStagingGeneration`,
   * so the counter guards only the awaits BEFORE the poll starts. A subscription already running
   * keeps writing done/error and would announce "Draft created" for the abandoned send.
   *
   * Resetting the state is half of it, and the half that was missing: `onStageEmailSend` returns
   * at its `isCurrent()` check WITHOUT touching `emailStaging`, so a bump on its own leaves the
   * button spinning until a reload. Invalidating a generation and cleaning up the state it owns
   * are one operation.
   */
  private cancelStagingPoll(): void {
    // A dispatched create is abandoned by the UI, not by HubSpot: hold its scope until confirmed.
    if (this.dispatchedStage !== null) {
      this.markStageUnresolved(this.dispatchedStage.projectSlug, this.dispatchedStage.briefId);
      this.dispatchedStage = null;
    }
    this.stagingJobSubscription?.unsubscribe();
    this.stagingJobSubscription = null;
    this.emailStaging.set('idle');
    this.emailStagingMessage.set('');
    this.emailStagingDraftUrl.set('');
    this.emailStagingWarnings.set([]);
  }

  /**
   * Discards the variant-B draft and invalidates any generation still in flight for it.
   *
   * The generation bump is the load-bearing half, not bookkeeping: without it a response that
   * arrives after the operator has cleared the draft repopulates the fields they just emptied,
   * and nothing reports it. A monotonic counter rather than a boolean, because a flag cannot
   * record an off-then-on cycle -- the operator clearing, re-enabling and clearing again within
   * one in-flight request would leave a live boolean reading "not cancelled".
   *
   * Clearing the state and invalidating the generation that owns it are one operation, which is
   * why they live together here rather than at each call site.
   */
  private clearAbTestDraft(): void {
    // Bump FIRST. An in-flight onGenerateAbTestCopy captured the previous generation, and
    // without this its `isCurrent()` still passes when the response lands -- writing the draft
    // the operator just discarded back into the cleared controls. The other reset paths
    // (2050, 4117) already bump for the same reason.
    this.abTestCopyGeneration++;
    // A DISCARD -- the operator abandoning variant B -- as opposed to the pre-await clear in
    // `onGenerateAbTestCopy`, which is about to REFILL these controls and so must not abort a
    // stage. `resetEmailBriefDerivedState` is a discard too, but it bumps
    // `emailStagingGeneration`, which abandons the whole stage rather than just the A/B fields.
    //
    // A counter, not a flag: an in-flight stage cannot detect a cancel by re-reading
    // `abTestEnabled()`, because toggling off and back ON during the await reads true again
    // while the controls it snapshotted have been emptied. A bump cannot be undone.
    this.abTestDiscardGeneration++;
    this.abTestForm.controls.subjectB.setValue('');
    this.abTestForm.controls.preheaderB.setValue('');
    this.abTestForm.controls.bodyHtmlB.setValue('');
    this.abTestCopyState.set('idle');
    this.abTestCopyError.set('');
  }

  /**
   * Save the plan when the Audience tab opens, so a compose there can attach what it creates.
   *
   * A WARM-UP, not new state: `ensureEmailBriefId` already caches the id and joins a persist in
   * flight, so this only moves a save the operator's next action would have triggered anyway to a
   * point where its result is still useful. Composing is what needs the id, and by the time the
   * operator presses that button the round trip has long finished.
   *
   * No banner of its own: the outcome is recorded in `emailBriefSaveOutcome`, and the Audience tab
   * states it (with a Retry that calls this again) through `emailBriefState`.
   */
  private warmEmailBriefId(): void {
    const brief = this.emailBriefOutput();
    const projectSlug = this.activeFoundationSlug();
    if (brief === null || projectSlug === '' || this.emailBriefId() !== '') {
      return;
    }
    const scope = this.emailAudienceScope();
    this.emailBriefResolving.set(true);
    void this.ensureEmailBriefId(brief, projectSlug)
      .catch(() => {
        if (scope === this.emailAudienceScope()) {
          this.emailBriefSaveOutcome.set('failed');
          this.emailBriefSaveMessage.set('');
        }
      })
      .finally(() => {
        // Only for the send that started it: a reset already cleared it, and a newer warm-up owns it.
        if (scope === this.emailAudienceScope()) {
          this.emailBriefResolving.set(false);
        }
      });
  }

  /**
   * Re-read the audience campaign-service already holds for a brief being restored.
   *
   * Without this a reload is destructive in a way nothing on screen admits. `emailAudience` is
   * in-memory only, so a built audience vanishes on restore and the Send-audience block offers
   * Build again -- which mints a SECOND HubSpot master list for a send that already had one, and
   * newest-row-wins upstream means that duplicate then becomes the one dispatched to. The stored
   * row is the authority; this asks for it rather than inferring anything from the brief.
   *
   * No banner of its OWN. Every outcome is recorded instead -- pending, failed, or unavailable
   * (`enabled: false`) -- and the Audience tab, which those states block, is where it is shown,
   * with a retry only where one can succeed.
   */
  private async restoreEmailAudience(projectSlug: string, briefId: string): Promise<void> {
    // Both are preconditions of the route rather than defaults to paper over -- the BFF refuses an
    // empty `project` or `brief_id` with a 400 -- and on a silent path there is nowhere to report
    // that 400, so it must not be provoked.
    if (projectSlug === '' || briefId === '') {
      return;
    }
    this.emailAudienceReadBriefId = briefId;

    // Bumped BEFORE the await, like every other write to this signal: a restore of one brief must
    // not be overwritten by this read landing late for the previous one, and `canStageEmail` gates
    // on exactly the status it sets.
    const generation = ++this.emailAudienceGeneration;
    const isCurrent = (): boolean => generation === this.emailAudienceGeneration;
    this.emailAudienceReadPending.set(true);

    try {
      const result = await firstValueFrom(this.campaignService.listAudiences(projectSlug, briefId));
      if (!isCurrent()) {
        return;
      }
      if (!result.enabled) {
        // `enabled: false` means the BFF SKIPPED the read, not that it found no audience. A restore
        // offer can still hand over a brief id while the briefs flag is dark, and the Audience tab
        // is independently available -- so this is an unverified absence, gated like a failure.
        // Its own state, not `ReadFailed`: the flag is deploy-time, so a retry cannot succeed.
        this.emailAudienceReadUnavailable.set(true);
        return;
      }
      this.emailAudienceReadUnavailable.set(false);
      if (result.error) {
        // RECORDED, not merely logged. A failed read leaves `emailAudience` null, which is
        // byte-identical to a brief that never had one -- and the Audience tab then offered
        // compose, so an outage that hid an existing audience let the operator create a SECOND
        // HubSpot master list for the same brief. Compose is irreversible and not idempotent.
        //
        // The console line stays: it carries the upstream cause, which the flag does not.
        console.error('[campaigns] Failed to restore the email audience', result.error);
        this.emailAudienceReadFailed.set(true);
        return;
      }
      // Only a read that actually answered clears it. Reaching here means upstream returned a
      // list -- empty or not -- so the absence is now a VERIFIED one.
      this.emailAudienceReadFailed.set(false);

      // Matched on `hubspot` rather than taken as "the first row": a brief can carry rows for other
      // platforms, and only the HubSpot one is what an email send dispatches against. Upstream
      // returns newest-first, so the first match is the current one.
      const restored = (result.audiences ?? []).find((audience) => audience.platform === 'hubspot');
      if (restored === undefined) {
        return;
      }

      this.emailAudience.set(restored);
      // The brief HAS an audience now, so a warning that its compose attached to nothing is stale --
      // and with an older campaign-service that omits the recording fields, the attach may well
      // have happened. Left in place it read "not attached" beside the card naming the same list.
      this.unattachedByScope.update((map) => {
        const next = new Map(map);
        next.delete(this.unattachedScopeKey(projectSlug, briefId));
        return next;
      });
      // `restored`, not the origin it was CREATED with. The row does not record how it was made
      // and this read cannot know, so the card says where the value came from -- a reload -- and
      // claims nothing about the compose or build behind it.
      this.emailAudienceOrigin.set('restored');
    } catch (err) {
      // Nothing on screen -- see the doc comment. A failed read leaves the screen where it already
      // was, and there is no action to offer for an audience the operator has not asked about. It
      // is still logged, for the same reason as the `result.error` arm above.
      console.error('[campaigns] Failed to restore the email audience', err);
      // RECORDED here too. A read can fail two ways -- upstream answering with `error`, or the
      // call rejecting -- and guarding only the first left this arm failing OPEN: `emailAudience`
      // stays null, which is byte-identical to a brief that never had one, so the Audience tab
      // offered compose and an outage that hid an existing audience let the operator create a
      // SECOND HubSpot master list for the same brief. It is the same consequence either way, so
      // it is the same guard either way.
      if (isCurrent()) {
        this.emailAudienceReadFailed.set(true);
      }
    } finally {
      // Only the CURRENT read settles the flag. A newer write bumped the generation and owns it:
      // another restore set it again, and a compose or a brief switch cleared it themselves.
      if (isCurrent()) {
        this.emailAudienceReadPending.set(false);
      }
    }
  }

  /** The `unattachedByScope` key for a project and brief. */
  private unattachedScopeKey(projectSlug: string, briefId: string): string {
    return `${projectSlug}|${briefId}`;
  }

  /**
   * Drops the warning for what is on screen NOW, plus the brief-less one for this project.
   *
   * A real brief's entry survives a brief switch -- it is keyed by that brief and reappears on
   * return. The brief-less entry cannot: every brief-less state shares its key, so carrying it onto
   * the next brief would accuse a send that never composed anything.
   */
  private forgetUnattached(): void {
    const project = this.activeFoundationSlug();
    const drop = new Set([this.unattachedScopeKey(project, this.emailBriefId()), this.unattachedScopeKey(project, '')]);
    this.unattachedByScope.update((map) => new Map([...map].filter(([key]) => !drop.has(key))));
  }

  /** The `unresolvedStages` key for a project and brief. */
  private stageScopeKey(projectSlug: string, briefId: string): string {
    return `${projectSlug}|${briefId}`;
  }

  /** The stage scope of the brief on screen now. */
  private currentStageScope(): string {
    return this.stageScopeKey(this.activeFoundationSlug(), this.emailBriefId());
  }

  /** Clears the dispatch marker only if it is still THIS dispatch, never a successor's. */
  private settleDispatch(dispatched: { projectSlug: string; briefId: string } | null): void {
    if (dispatched !== null && this.dispatchedStage === dispatched) {
      this.dispatchedStage = null;
    }
  }

  /**
   * Clears the dispatch marker when it is for this scope. For the poll's exits, which know the scope
   * they polled but not the dispatch object: once the job is recorded as unresolved it is no longer
   * "abandoned by a cancel", and a leftover marker re-locked the brief on the next reset.
   */
  private settleDispatchFor(projectSlug: string, briefId: string): void {
    if (this.dispatchedStage?.projectSlug === projectSlug && this.dispatchedStage.briefId === briefId) {
      this.dispatchedStage = null;
    }
  }

  /** Records a stage that ended without a terminal answer, for the project and brief it staged. */
  private markStageUnresolved(projectSlug: string, briefId: string): void {
    const key = this.stageScopeKey(projectSlug, briefId);
    this.unresolvedStages.update((keys) => new Set([...keys, key]));
  }

  /** Releases a project/brief's unresolved-stage hold once an answer proves nothing was created. */
  private releaseStageHold(projectSlug: string, briefId: string): void {
    const key = this.stageScopeKey(projectSlug, briefId);
    if (!this.unresolvedStages().has(key)) {
      return;
    }
    this.unresolvedStages.update((keys) => new Set([...keys].filter((held) => held !== key)));
  }

  /**
   * Single write path for `knownBriefIds`, so `knownBriefIdsVersion` cannot drift from the map.
   *
   * Also where `readAt` is stamped. It records the refresh token this session was on when it
   * learned what it is writing, and the restore path compares it against the token Planning read
   * ITS offer under to decide which of the two is the newer account of the row. Stamping here
   * rather than at each call site is what makes that comparison trustworthy: a record written
   * without a stamp would have to be treated as provenance-unknown, and every such record is one
   * the comparison could get wrong.
   *
   * A site that learns the row FIRST-HAND — a save, an approval — passes no `readAt` and takes
   * the live token. Where such a site goes on to bump the token, the stamp is deliberately read
   * BEFORE that bump: the bump ANNOUNCES the write this record describes, so a lookup dispatched
   * under the bumped value is one that saw the row afterwards and is entitled to outrank the
   * record.
   *
   * A site that learns it SECOND-HAND — a restore filing what Planning handed it, or re-filing
   * the record that just outranked the offer — passes the `readAt` of whichever account it kept,
   * and MUST. The live token is at or above every record's stamp (a bump follows each write), so
   * taking it here would quietly date a second-hand record forward to the newest write this
   * session made. One such restore would then make the very next genuinely-fresh lookup — the one
   * that bump went out to trigger — compare as a cached replay and lose, which is the hole this
   * whole mechanism exists to close.
   *
   * `contentAt` defaults to the record's OWN `readAt`, which is the right answer for every site
   * that either changed the row's content itself (a save; a `stale-brief` or `superseded-after-write`
   * conflict promotion, where someone's PUT did) or learned content and metadata together from one
   * read (a restore). A `unverified-validator` promotion shares that default while changing nothing,
   * and deliberately: the default can only make a stale replay compare as superseded, which costs
   * one re-read of a row this session has just refused to write and never carries a false approval.
   *
   * The one site that must pass it explicitly is an approval, which moves the version and the ETag
   * without touching the stored bytes: defaulting there would date content forward to a write that
   * never happened, and refuse the next replay of an offer whose content is in fact still current.
   *
   * `contentChanged` is what a site that CHANGED the bytes passes instead, and the plain default is
   * wrong for exactly those sites. Such a site takes the live token for its `readAt` — deliberately,
   * so the re-lookup its own bump triggers can outrank the record — and Planning's cached offer was
   * dispatched under that SAME token, because the bump announcing this write has not happened yet.
   * Defaulting `contentAt` to it therefore stamps the new content with the old read's number, and
   * `readAt < contentAt` is false between equals: the pre-write offer compares as current, and its
   * stale bytes are paired with this write's ETag and approval. That is the superseded-restore hole
   * reopening one token lower down — Create stays enabled, and campaigns are built from stored
   * content the screen never showed.
   *
   * So the stamp lands ONE ABOVE: strictly later than any token a pre-write lookup can carry, and
   * exactly equal to the token the bump these sites all make is about to publish — so a lookup
   * dispatched AFTER the write still compares as current and is accepted, which is the half that
   * must not break. The `+ 1` is tied to that bump: each of these sites bumps the token by one as
   * it reports the write. Where a site files the record and then returns before bumping — the save
   * path records ownership ahead of its generation check, so a superseded response does exactly
   * that — the stamp simply sits one above the live token until the next bump of any kind brings
   * it level, which costs at most one re-read of a row this page has already moved on from.
   */
  private rememberBriefId(
    key: string,
    value: {
      id: string;
      etag: string | null;
      absence?: 'overwrite' | 'unknown';
      approved?: boolean;
      readAt?: number;
      contentAt?: number;
      contentChanged?: true;
    }
  ): void {
    // Destructured out rather than spread: it is an instruction to this method, not a field of the
    // record, and leaving it on the stored value would put a key on the map that its type forbids.
    const { contentChanged, ...record } = value;
    const readAt = value.readAt ?? this.savedBriefRefreshToken();
    this.knownBriefIds.set(key, { ...record, readAt, contentAt: value.contentAt ?? (contentChanged === true ? readAt + 1 : readAt) });
    this.knownBriefIdsVersion.update((v) => v + 1);
  }

  /**
   * Read the create-time capabilities the Implementation tab gates controls on.
   *
   * Separate from `loadBriefCampaigns` deliberately, even though both read the same response
   * today. That one serves the campaign LIST (Optimize, and Implement's "Already created" panel):
   * it needs a persisted `briefId`, it re-fetches on every entry because a status can go stale, and
   * it clears its rows first. With `withList` this reader files the list too, from the same response,
   * so the Implement tab's entry does not send the same request twice (#4983). None of that is
   * true here — the capability is a deployment fact, it is needed BEFORE a campaign exists, and
   * on the first-create path there may be no brief id at all.
   *
   * So this asks only when it can, and stays silent otherwise: the tab treats an unanswered
   * capability as `null` and withholds the control without touching the user's draft. That is
   * the correct reading of "not known", and it is why this is safe to skip.
   *
   * While a save stands refused over an unopened saved brief (#7301), every entry reads the
   * capabilities alone, so returning to Implement (after Optimize cleared them, say) shows the gated
   * controls again. The list has no brief to read then and stays "not loaded", as before.
   */
  private loadCreateCapabilities(withList = false): void {
    if (readsCapabilitiesAfterRefusedSave(this.briefPersistence().conflict)) {
      if (withList) {
        this.beginBriefCampaignsRead();
        this.briefCampaignsLoading.set(false);
      }
      this.loadCreateCapabilitiesAlone();
      return;
    }
    this.loadCreateCapabilitiesFor(this.briefPersistence().briefId, withList);
  }

  /** The create capabilities alone, with no brief id and no list (#7301): for a save refused over an unopened saved brief. */
  private loadCreateCapabilitiesAlone(): void {
    this.loadCreateCapabilitiesFor(null, false, true);
  }

  /**
   * The same read against an explicitly supplied brief id.
   *
   * Needed because the first-create path has no id on the signal yet: the Implementation tab is
   * opened before `persistBrief` resolves, so reading `briefPersistence()` at entry finds `null`
   * and the entry-time call guards itself out. The persist success arm passes its own id here.
   *
   * An EMPTY id is refused here along with `null`, and that is not an oversight: `campaign.controller.ts`
   * 400s on a blank `brief_id` for a brief-scoped read, and `campaign.controller.spec.ts` pins it.
   * Sending one would spend a request per Implementation entry to receive an error, land in the arm
   * below, and set the capability to `null`.
   *
   * The one read without a brief id is `capabilitiesAlone` (#7301, `loadCreateCapabilitiesAlone`): the
   * capabilities with no list, sent as `capabilities_only=true`, for a brief whose save was refused.
   */
  private loadCreateCapabilitiesFor(briefId: string | null, withList = false, capabilitiesAlone = false): void {
    const projectSlug = this.activeFoundationSlug();
    // `withList` also answers the Implement tab's campaign list from the same response (#4983), so
    // entering the tab, a restore and a save each cost one request rather than two identical ones.
    const listIsCurrent = withList && !capabilitiesAlone ? this.beginBriefCampaignsRead() : null;
    if (projectSlug === '' || (!briefId && !capabilitiesAlone)) {
      this.briefCampaignsLoading.set(false);
      return;
    }
    if (listIsCurrent !== null) {
      this.briefCampaignsLoading.set(true);
    }

    // Ordered by the SHARED capability generation — see `capabilityGeneration` — and checked
    // against the foundation too. The counter orders this against every other capability writer,
    // `loadBriefCampaigns` included; the slug is what makes a response from the previous
    // foundation inapplicable rather than merely old.
    const dispatchedAt = this.capabilityGeneration;
    const mayWrite = (): boolean => dispatchedAt === this.capabilityGeneration && projectSlug === this.activeFoundationSlug();
    // Back to `pending` while this read is out, so a Retry after a failure shows "checking" again.
    if (this.briefCampaignsBiddingEnabled() === null) this.briefCampaignsCapabilityRead.set('pending');
    this.campaignService
      .readBriefCapabilities(projectSlug, capabilitiesAlone ? null : briefId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // The list is filed only when the caller asked for it (`withList`) and only under the list's
        // own generation, so a read the list has since moved past cannot overwrite a newer answer.
        // Without `withList` this stays capability-only, as before.
        next: (result) => {
          if (listIsCurrent?.()) {
            this.applyBriefCampaignsResult(result);
          }
          if (!mayWrite()) return;
          this.capabilityGeneration++;
          this.briefCampaignsDemandGenEnabled.set(result.demandGenEnabled);
          this.briefCampaignsGoogleChannelsEnabled.set(result.googleChannelsEnabled);
          this.briefCampaignsGoogleCreativeEnabled.set(result.googleCreativeEnabled);
          this.briefCampaignsRedditCreativeEnabled.set(result.redditCreativeEnabled);
          this.briefCampaignsRedditAssetUploadEnabled.set(result.redditAssetUploadEnabled);
          this.briefCampaignsMetaCreativeEnabled.set(result.metaCreativeEnabled);
          this.briefCampaignsRedditConversionPixelEnabled.set(result.redditConversionPixelEnabled);
          this.briefCampaignsRedditConversionEventEnabled.set(result.redditConversionEventEnabled);
          this.briefCampaignsMetaAssetUploadEnabled.set(result.metaAssetUploadEnabled);
          this.briefCampaignsGoogleAssetUploadEnabled.set(result.googleAssetUploadEnabled);
          this.briefCampaignsLinkedInAssetUploadEnabled.set(result.linkedInAssetUploadEnabled);
          this.briefCampaignsLinkedInTargetingEditEnabled.set(result.linkedInTargetingEditEnabled);
          this.briefCampaignsLinkedInAccountSelectionEnabled.set(result.linkedInAccountSelectionEnabled ?? null);
          this.briefCampaignsLinkedInDailyCapEnabled.set(result.linkedInDailyCapEnabled);
          this.briefCampaignsLinkedInVariantCopyEnabled.set(result.linkedInVariantCopyEnabled);
          this.briefCampaignsLinkedInCallToActionEnabled.set(result.linkedInCallToActionEnabled);
          this.briefCampaignsLinkedInTextAdsEnabled.set(result.linkedInTextAdsEnabled);
          this.briefCampaignsLinkedInVideoAdsEnabled.set(result.linkedInVideoAdsEnabled);
          this.briefCampaignsLinkedInTargetingEnabled.set(result.linkedInTargetingEnabled);
          this.briefCampaignsLinkedInScheduleUpdateEnabled.set(result.linkedInScheduleUpdateEnabled ?? null);
          this.briefCampaignsRedditScheduleUpdateEnabled.set(result.redditScheduleUpdateEnabled ?? null);
          this.briefCampaignsGoogleScheduleUpdateEnabled.set(result.googleScheduleUpdateEnabled ?? null);
          this.briefCampaignsMetaScheduleUpdateEnabled.set(result.metaScheduleUpdateEnabled ?? null);
          this.briefCampaignsRedditTargetingUpdateEnabled.set(result.redditTargetingUpdateEnabled ?? null);
          this.briefCampaignsRedditEntityStatusEnabled.set(result.redditEntityStatusEnabled ?? null);
          this.briefCampaignsRedditAdCreativeUpdateEnabled.set(result.redditAdCreativeUpdateEnabled ?? null);
          this.briefCampaignsRedditKeywordAddEnabled.set(result.redditKeywordAddEnabled ?? null);
          this.briefCampaignsGoogleKeywordAddEnabled.set(result.googleKeywordAddEnabled ?? null);
          this.briefCampaignsMetaAdAddEnabled.set(result.metaAdAddEnabled ?? null);
          this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(result.googleBidStrategyUpdateEnabled ?? null);
          this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(result.googleNegativeKeywordRemoveEnabled ?? null);
          this.briefCampaignsLinkedInConversionsEnabled.set(result.linkedInConversionsEnabled);
          this.briefCampaignsLinkedInLeadGenEnabled.set(result.linkedInLeadGenEnabled);
          this.briefCampaignsLinkedInCarouselEnabled.set(result.linkedInCarouselEnabled);
          this.briefCampaignsLinkedInDocumentEnabled.set(result.linkedInDocumentEnabled);
          this.briefCampaignsLinkedInBoostEnabled.set(result.linkedInBoostEnabled);
          this.briefCampaignsLinkedInTargetCostEnabled.set(result.linkedInTargetCostEnabled);
          this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(result.linkedInDeliveryOptionsEnabled);
          this.briefCampaignsLinkedInTrafficManualBidEnabled.set(result.linkedInTrafficManualBidEnabled);
          this.briefCampaignsLinkedInEngagementEnabled.set(result.linkedInEngagementEnabled);
          this.briefCampaignsLinkedInLocationFacetEnabled.set(result.linkedInLocationFacetEnabled);
          this.briefCampaignsLinkedInCreativeRotationEnabled.set(result.linkedInCreativeRotationEnabled ?? null);
          this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(result.linkedInExtraTargetingFacetsEnabled ?? null);
          this.briefCampaignsMicrosoftAssetUploadEnabled.set(result.microsoftAssetUploadEnabled);
          this.briefCampaignsBiddingEnabled.set(result.biddingEnabled);
          this.briefCampaignsMicrosoftScheduleEnabled.set(result.microsoftScheduleEnabled);
          this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(result.microsoftNegativeKeywordsEnabled);
          this.briefCampaignsTwitterCreateEnabled.set(result.twitterCreateEnabled);
          this.briefCampaignsTwitterGeoTargetsEnabled.set(result.twitterGeoTargetsEnabled);
          this.briefCampaignsTwitterWebsiteConversions.set(result.twitterWebsiteConversions ?? null);
          this.briefCampaignsMetaInstagramDsaEnabled.set(result.metaInstagramDsaEnabled);
          this.briefCampaignsMetaAudienceTargetingEnabled.set(result.metaAudienceTargetingEnabled ?? null);
          this.briefCampaignsMetaCallToActionEnabled.set(result.metaCallToActionEnabled ?? null);
          this.briefCampaignsMetaLeadFormsEnabled.set(result.metaLeadFormsEnabled ?? null);
          this.briefCampaignsMetaCarouselEnabled.set(result.metaCarouselEnabled ?? null);
          this.briefCampaignsMetaCarouselCardLinksEnabled.set(result.metaCarouselCardLinksEnabled ?? null);
          this.briefCampaignsMetaCarouselVideoEnabled.set(result.metaCarouselVideoEnabled ?? null);
          this.briefCampaignsMetaLeadFormMediaEnabled.set(result.metaLeadFormMediaEnabled ?? null);
          this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(result));
          this.briefCampaignsMetaVideoEnabled.set(result.metaVideoEnabled ?? null);
          this.briefCampaignsMetaVideoThumbnailEnabled.set(result.metaVideoThumbnailEnabled ?? null);
          this.briefCampaignsMetaInterestTargetingEnabled.set(result.metaInterestTargetingEnabled ?? null);
          this.briefCampaignsMetaBehaviorTargetingEnabled.set(result.metaBehaviorTargetingEnabled ?? null);
          this.briefCampaignsMetaLocaleTargetingEnabled.set(result.metaLocaleTargetingEnabled ?? null);
          this.briefCampaignsMetaRegionTargetingEnabled.set(result.metaRegionTargetingEnabled ?? null);
          this.briefCampaignsMetaAdScheduleEnabled.set(result.metaAdScheduleEnabled ?? null);
          this.briefCampaignsMetaFrequencyCapEnabled.set(result.metaFrequencyCapEnabled ?? null);
          this.briefCampaignsMetaDeviceTargetingEnabled.set(result.metaDeviceTargetingEnabled ?? null);
          this.briefCampaignsMetaOsTargetingEnabled.set(result.metaOsTargetingEnabled ?? null);
          this.briefCampaignsMetaConversionEventEnabled.set(result.metaConversionEventEnabled ?? null);
          this.briefCampaignsMetaOptimizationGoalEnabled.set(result.metaOptimizationGoalEnabled ?? null);
          this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(result.metaMoreOptimizationGoalsEnabled ?? null);
          this.briefCampaignsMetaWebsiteLeadsEnabled.set(result.metaWebsiteLeadsEnabled ?? null);
          this.briefCampaignsMetaAttributionSettingEnabled.set(result.metaAttributionSettingEnabled ?? null);
          this.briefCampaignsMetaCustomAudiencesEnabled.set(result.metaCustomAudiencesEnabled ?? null);
          this.briefCampaignsRedditCustomAudiencesEnabled.set(result.redditCustomAudiencesEnabled ?? null);
          this.briefCampaignsRedditTargetingExclusionsEnabled.set(result.redditTargetingExclusionsEnabled ?? null);
          this.briefCampaignsRedditSubCountryGeoEnabled.set(result.redditSubCountryGeoEnabled ?? null);
          this.briefCampaignsRedditBidStrategiesEnabled.set(result.redditBidStrategiesEnabled ?? null);
          this.briefCampaignsRedditTargetingLookupEnabled.set(result.redditTargetingLookupEnabled ?? null);
          this.briefCampaignsGoogleGeoTargetTypeEnabled.set(result.googleGeoTargetTypeEnabled ?? null);
          this.briefCampaignsGoogleCountdownEnabled.set(result.googleCountdownEnabled ?? null);
          this.briefCampaignsGoogleFrequencyCapEnabled.set(result.googleFrequencyCapEnabled ?? null);
          this.briefCampaignsGoogleDemandGenChannelsEnabled.set(result.googleDemandGenChannelsEnabled ?? null);
          this.briefCampaignsGoogleCombinedAudiencesEnabled.set(result.googleCombinedAudiencesEnabled ?? null);
          this.briefCampaignsGoogleContentSuitabilityEnabled.set(result.googleContentSuitabilityEnabled ?? null);
          this.briefCampaignsGoogleTrackingEnabled.set(result.googleTrackingEnabled ?? null);
          this.briefCampaignsGoogleTotalBudgetEnabled.set(result.googleTotalBudgetEnabled ?? null);
          this.briefCampaignsRedditDemographicsEnabled.set(result.redditDemographicsEnabled ?? null);
          this.briefCampaignsRedditPlacementsEnabled.set(result.redditPlacementsEnabled ?? null);
          this.briefCampaignsRedditBudgetTypeEnabled.set(result.redditBudgetTypeEnabled ?? null);
          this.briefCampaignsRedditPixelListEnabled.set(result.redditPixelListEnabled ?? null);
          this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(result.redditRetargetingAudienceCreateEnabled ?? null);
          this.briefCampaignsRedditAllowCommentsEnabled.set(result.redditAllowCommentsEnabled ?? null);
          this.briefCampaignsRedditDisplayUrlEnabled.set(result.redditDisplayUrlEnabled ?? null);
          this.briefCampaignsRedditAttributionWindowEnabled.set(result.redditAttributionWindowEnabled ?? null);
          this.briefCampaignsRedditEventTrackersEnabled.set(result.redditEventTrackersEnabled ?? null);
          this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(result.redditExcludedSubCountryGeoEnabled ?? null);
          this.briefCampaignsRedditNegativeKeywordsEnabled.set(result.redditNegativeKeywordsAtCreateEnabled ?? null);
          this.briefCampaignsRedditAdGroupBudgetsEnabled.set(result.redditAdGroupBudgetsEnabled ?? null);
          this.briefCampaignsRedditSpendCapEnabled.set(result.redditSpendCapEnabled ?? null);
          this.briefCampaignsRedditLeadGenerationEnabled.set(result.redditLeadGenerationEnabled ?? null);
          this.briefCampaignsRedditManualCpmCpvEnabled.set(result.redditManualCpmCpvEnabled ?? null);
          this.briefCampaignsRedditAdPerVariantEnabled.set(result.redditAdPerVariantEnabled ?? null);
          this.briefCampaignsRedditTargetingResolutionEnabled.set(result.redditTargetingResolutionEnabled ?? null);
          this.briefCampaignsRedditVideoEnabled.set(result.redditVideoEnabled ?? null);
          this.briefCampaignsRedditCarouselEnabled.set(result.redditCarouselEnabled ?? null);
          this.briefCampaignsGoogleAudienceSegmentsEnabled.set(result.googleAudienceSegmentsEnabled);
          this.briefCampaignsGoogleConversionActionsEnabled.set(result.googleConversionActionsEnabled ?? null);
          this.briefCampaignsGoogleDemandGenAudienceEnabled.set(result.googleDemandGenAudienceEnabled ?? null);
          this.briefCampaignsGoogleDisplayAudiencesEnabled.set(result.googleDisplayAudiencesEnabled ?? null);
          this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(result.googlePerformanceMaxAudienceSignalEnabled ?? null);
          this.briefCampaignsGoogleGeoSearchEnabled.set(result.googleGeoSearchEnabled);
          this.briefCampaignsMultiCampaignPlatforms.set(result.multiCampaignPlatforms ?? []);
          this.briefCampaignsCapabilityRead.set('ready');
        },
        // Cleared to `null`, not left alone and not set `false`. `false` would clear a restored
        // draft's selection on evidence a failed read does not have; leaving the previous value
        // keeps offering the control on the strength of a read that has since started failing.
        // Clears WITHOUT stamping. A failure establishes no capability value, so it must not
        // take the success ordering with it: two reads dispatched together, the first failing,
        // would otherwise advance the token and make the second's valid answer fail `mayWrite`.
        error: () => {
          if (listIsCurrent?.()) {
            this.applyBriefCampaignsFailure();
          }
          if (!mayWrite()) return;
          this.briefCampaignsDemandGenEnabled.set(null);
          this.briefCampaignsGoogleChannelsEnabled.set(null);
          this.briefCampaignsGoogleCreativeEnabled.set(null);
          this.briefCampaignsRedditCreativeEnabled.set(null);
          this.briefCampaignsRedditAssetUploadEnabled.set(null);
          this.briefCampaignsMetaCreativeEnabled.set(null);
          this.briefCampaignsRedditConversionPixelEnabled.set(null);
          this.briefCampaignsRedditConversionEventEnabled.set(null);
          this.briefCampaignsMetaAssetUploadEnabled.set(null);
          this.briefCampaignsGoogleAssetUploadEnabled.set(null);
          this.briefCampaignsLinkedInAssetUploadEnabled.set(null);
          this.briefCampaignsLinkedInTargetingEditEnabled.set(null);
          this.briefCampaignsLinkedInAccountSelectionEnabled.set(null);
          this.briefCampaignsLinkedInDailyCapEnabled.set(null);
          this.briefCampaignsLinkedInVariantCopyEnabled.set(null);
          this.briefCampaignsLinkedInCallToActionEnabled.set(null);
          this.briefCampaignsLinkedInTextAdsEnabled.set(null);
          this.briefCampaignsLinkedInVideoAdsEnabled.set(null);
          this.briefCampaignsLinkedInTargetingEnabled.set(null);
          this.briefCampaignsLinkedInScheduleUpdateEnabled.set(null);
          this.briefCampaignsRedditScheduleUpdateEnabled.set(null);
          this.briefCampaignsGoogleScheduleUpdateEnabled.set(null);
          this.briefCampaignsMetaScheduleUpdateEnabled.set(null);
          this.briefCampaignsRedditTargetingUpdateEnabled.set(null);
          this.briefCampaignsRedditEntityStatusEnabled.set(null);
          this.briefCampaignsRedditAdCreativeUpdateEnabled.set(null);
          this.briefCampaignsRedditKeywordAddEnabled.set(null);
          this.briefCampaignsGoogleKeywordAddEnabled.set(null);
          this.briefCampaignsMetaAdAddEnabled.set(null);
          this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(null);
          this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(null);
          this.briefCampaignsLinkedInConversionsEnabled.set(null);
          this.briefCampaignsLinkedInLeadGenEnabled.set(null);
          this.briefCampaignsLinkedInCarouselEnabled.set(null);
          this.briefCampaignsLinkedInDocumentEnabled.set(null);
          this.briefCampaignsLinkedInBoostEnabled.set(null);
          this.briefCampaignsLinkedInTargetCostEnabled.set(null);
          this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(null);
          this.briefCampaignsLinkedInTrafficManualBidEnabled.set(null);
          this.briefCampaignsLinkedInEngagementEnabled.set(null);
          this.briefCampaignsLinkedInLocationFacetEnabled.set(null);
          this.briefCampaignsLinkedInCreativeRotationEnabled.set(null);
          this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(null);
          this.briefCampaignsMicrosoftAssetUploadEnabled.set(null);
          this.briefCampaignsBiddingEnabled.set(null);
          this.briefCampaignsMicrosoftScheduleEnabled.set(null);
          this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(null);
          this.briefCampaignsTwitterCreateEnabled.set(null);
          this.briefCampaignsTwitterGeoTargetsEnabled.set(null);
          this.briefCampaignsTwitterWebsiteConversions.set(null);
          this.briefCampaignsMetaInstagramDsaEnabled.set(null);
          this.briefCampaignsMetaAudienceTargetingEnabled.set(null);
          this.briefCampaignsMetaCallToActionEnabled.set(null);
          this.briefCampaignsMetaLeadFormsEnabled.set(null);
          this.briefCampaignsMetaCarouselEnabled.set(null);
          this.briefCampaignsMetaCarouselCardLinksEnabled.set(null);
          this.briefCampaignsMetaCarouselVideoEnabled.set(null);
          this.briefCampaignsMetaLeadFormMediaEnabled.set(null);
          this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(null));
          this.briefCampaignsMetaVideoEnabled.set(null);
          this.briefCampaignsMetaVideoThumbnailEnabled.set(null);
          this.briefCampaignsMetaInterestTargetingEnabled.set(null);
          this.briefCampaignsMetaBehaviorTargetingEnabled.set(null);
          this.briefCampaignsMetaLocaleTargetingEnabled.set(null);
          this.briefCampaignsMetaRegionTargetingEnabled.set(null);
          this.briefCampaignsMetaAdScheduleEnabled.set(null);
          this.briefCampaignsMetaFrequencyCapEnabled.set(null);
          this.briefCampaignsMetaDeviceTargetingEnabled.set(null);
          this.briefCampaignsMetaOsTargetingEnabled.set(null);
          this.briefCampaignsMetaConversionEventEnabled.set(null);
          this.briefCampaignsMetaOptimizationGoalEnabled.set(null);
          this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(null);
          this.briefCampaignsMetaWebsiteLeadsEnabled.set(null);
          this.briefCampaignsMetaAttributionSettingEnabled.set(null);
          this.briefCampaignsMetaCustomAudiencesEnabled.set(null);
          this.briefCampaignsRedditCustomAudiencesEnabled.set(null);
          this.briefCampaignsRedditTargetingExclusionsEnabled.set(null);
          this.briefCampaignsRedditSubCountryGeoEnabled.set(null);
          this.briefCampaignsRedditBidStrategiesEnabled.set(null);
          this.briefCampaignsRedditTargetingLookupEnabled.set(null);
          this.briefCampaignsGoogleGeoTargetTypeEnabled.set(null);
          this.briefCampaignsGoogleCountdownEnabled.set(null);
          this.briefCampaignsGoogleFrequencyCapEnabled.set(null);
          this.briefCampaignsGoogleDemandGenChannelsEnabled.set(null);
          this.briefCampaignsGoogleCombinedAudiencesEnabled.set(null);
          this.briefCampaignsGoogleContentSuitabilityEnabled.set(null);
          this.briefCampaignsGoogleTrackingEnabled.set(null);
          this.briefCampaignsGoogleTotalBudgetEnabled.set(null);
          this.briefCampaignsRedditDemographicsEnabled.set(null);
          this.briefCampaignsRedditPlacementsEnabled.set(null);
          this.briefCampaignsRedditBudgetTypeEnabled.set(null);
          this.briefCampaignsRedditPixelListEnabled.set(null);
          this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(null);
          this.briefCampaignsRedditAllowCommentsEnabled.set(null);
          this.briefCampaignsRedditDisplayUrlEnabled.set(null);
          this.briefCampaignsRedditAttributionWindowEnabled.set(null);
          this.briefCampaignsRedditEventTrackersEnabled.set(null);
          this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(null);
          this.briefCampaignsRedditNegativeKeywordsEnabled.set(null);
          this.briefCampaignsRedditAdGroupBudgetsEnabled.set(null);
          this.briefCampaignsRedditSpendCapEnabled.set(null);
          this.briefCampaignsRedditLeadGenerationEnabled.set(null);
          this.briefCampaignsRedditManualCpmCpvEnabled.set(null);
          this.briefCampaignsRedditAdPerVariantEnabled.set(null);
          this.briefCampaignsRedditTargetingResolutionEnabled.set(null);
          this.briefCampaignsRedditVideoEnabled.set(null);
          this.briefCampaignsRedditCarouselEnabled.set(null);
          this.briefCampaignsGoogleAudienceSegmentsEnabled.set(null);
          this.briefCampaignsGoogleConversionActionsEnabled.set(null);
          this.briefCampaignsGoogleDemandGenAudienceEnabled.set(null);
          this.briefCampaignsGoogleDisplayAudiencesEnabled.set(null);
          this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(null);
          this.briefCampaignsGoogleGeoSearchEnabled.set(null);
          this.briefCampaignsMultiCampaignPlatforms.set(null);
          this.briefCampaignsCapabilityRead.set('failed');
        },
      });
  }

  /**
   * Fetch the campaigns this brief created: for the Optimize tab's per-campaign controls, and for
   * the Implement tab's "Already created for this event" panel (#4983).
   *
   * `withCapabilities: false` is the Implement tab's list-only read: the same list, without clearing
   * and re-reading the create capabilities that tab gates its controls on. Those are a deployment fact
   * `loadCreateCapabilities` answers, and blanking them on every entry would withhold controls for a
   * round trip for nothing.
   *
   * A failed read is REPORTED, not swallowed. An earlier revision left `briefCampaigns` at `null`
   * on failure, reasoning that an error banner would fire on the ordinary empty case too — but
   * `null` is also what "nothing has been asked yet" means, so a Query Service outage rendered as
   * a blank panel with no indication and no retry, on campaigns that may still be spending. The
   * `briefCampaignsUnavailable` flag is what separates the two: `null` + flag is a failure the tab
   * states and offers a retry for, `null` alone stays "not loaded", and `[]` stays "genuinely
   * empty". Same failure-as-absence class as the ED drawers' `dataUnavailable`.
   *
   * Guarded by a generation counter for the same reason `searchHubSpotEmails` is: the foundation
   * is switchable while a response is in flight, and a late response would otherwise repopulate
   * the list under whichever foundation the user has since moved to — campaigns from one
   * foundation's brief, rendered as another's.
   */
  private loadBriefCampaigns(withCapabilities = true): void {
    const projectSlug = this.activeFoundationSlug();
    const briefId = this.briefPersistence().briefId;

    // Bumped BEFORE the early return as well as before the request. The early return is itself a
    // context change ("this context has no brief"), and leaving the counter alone there would let
    // a request dispatched under the previous brief land afterwards and still pass `isCurrent()`.
    const isCurrent = this.beginBriefCampaignsRead();
    // The capability is written from here too, under the SHARED answer ordering — see
    // `capabilityGeneration`. Without it an older list read failing after a newer capability read
    // succeeded would still pass `isCurrent` above (its own list generation is untouched by that
    // reader) and reset a live answer to `null`.
    const capabilityDispatchedAt = this.capabilityGeneration;
    const mayWriteCapability = (): boolean => withCapabilities && capabilityDispatchedAt === this.capabilityGeneration;

    // Cleared on EVERY entry, before dispatch — not only on the early return below.
    //
    // The generation counter fixes the LATE response; it does nothing about the window before any
    // response. `briefId` is reachable from `onRestoreSavedBrief` → `onProceedToImplementation` →
    // Optimize entry WITHOUT a foundation change, and the foundation-switch effect is the only
    // other place that clears this state — so within one foundation nothing cleared it at all.
    // For the whole round trip the tab rendered brief A's rows while the parent bound brief B's
    // `briefId` beside them, and those rows are CLICKABLE: `campaignRows` derives `action` purely
    // from the docs, so a toggle in that window sends A's campaignId against B's brief — a
    // money-affecting write to an address that does not describe it.
    //
    // A brief blank panel on re-entry is the accepted cost. The list is re-fetched on every entry
    // by design (see `selectTab`), so there was never a cached render to preserve; what changes is
    // that the interim shows "not loaded" instead of the previous answer. Showing another brief's
    // clickable rows is not a trade worth a flicker.
    if (withCapabilities) {
      this.briefCampaignsDemandGenEnabled.set(null);
      this.briefCampaignsGoogleChannelsEnabled.set(null);
      this.briefCampaignsGoogleCreativeEnabled.set(null);
      this.briefCampaignsRedditCreativeEnabled.set(null);
      this.briefCampaignsRedditAssetUploadEnabled.set(null);
      this.briefCampaignsMetaCreativeEnabled.set(null);
      this.briefCampaignsRedditConversionPixelEnabled.set(null);
      this.briefCampaignsRedditConversionEventEnabled.set(null);
      this.briefCampaignsMetaAssetUploadEnabled.set(null);
      this.briefCampaignsGoogleAssetUploadEnabled.set(null);
      this.briefCampaignsLinkedInAssetUploadEnabled.set(null);
      this.briefCampaignsLinkedInTargetingEditEnabled.set(null);
      this.briefCampaignsLinkedInAccountSelectionEnabled.set(null);
      this.briefCampaignsLinkedInDailyCapEnabled.set(null);
      this.briefCampaignsLinkedInVariantCopyEnabled.set(null);
      this.briefCampaignsLinkedInCallToActionEnabled.set(null);
      this.briefCampaignsLinkedInTextAdsEnabled.set(null);
      this.briefCampaignsLinkedInVideoAdsEnabled.set(null);
      this.briefCampaignsLinkedInTargetingEnabled.set(null);
      this.briefCampaignsLinkedInScheduleUpdateEnabled.set(null);
      this.briefCampaignsRedditScheduleUpdateEnabled.set(null);
      this.briefCampaignsGoogleScheduleUpdateEnabled.set(null);
      this.briefCampaignsMetaScheduleUpdateEnabled.set(null);
      this.briefCampaignsRedditTargetingUpdateEnabled.set(null);
      this.briefCampaignsRedditEntityStatusEnabled.set(null);
      this.briefCampaignsRedditAdCreativeUpdateEnabled.set(null);
      this.briefCampaignsRedditKeywordAddEnabled.set(null);
      this.briefCampaignsGoogleKeywordAddEnabled.set(null);
      this.briefCampaignsMetaAdAddEnabled.set(null);
      this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(null);
      this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(null);
      this.briefCampaignsLinkedInConversionsEnabled.set(null);
      this.briefCampaignsLinkedInLeadGenEnabled.set(null);
      this.briefCampaignsLinkedInCarouselEnabled.set(null);
      this.briefCampaignsLinkedInDocumentEnabled.set(null);
      this.briefCampaignsLinkedInBoostEnabled.set(null);
      this.briefCampaignsLinkedInTargetCostEnabled.set(null);
      this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(null);
      this.briefCampaignsLinkedInTrafficManualBidEnabled.set(null);
      this.briefCampaignsLinkedInEngagementEnabled.set(null);
      this.briefCampaignsLinkedInLocationFacetEnabled.set(null);
      this.briefCampaignsLinkedInCreativeRotationEnabled.set(null);
      this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(null);
      this.briefCampaignsMicrosoftAssetUploadEnabled.set(null);
      this.briefCampaignsBiddingEnabled.set(null);
      this.briefCampaignsMicrosoftScheduleEnabled.set(null);
      this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(null);
      this.briefCampaignsTwitterCreateEnabled.set(null);
      this.briefCampaignsTwitterGeoTargetsEnabled.set(null);
      this.briefCampaignsTwitterWebsiteConversions.set(null);
      this.briefCampaignsMetaInstagramDsaEnabled.set(null);
      this.briefCampaignsMetaAudienceTargetingEnabled.set(null);
      this.briefCampaignsMetaCallToActionEnabled.set(null);
      this.briefCampaignsMetaLeadFormsEnabled.set(null);
      this.briefCampaignsMetaCarouselEnabled.set(null);
      this.briefCampaignsMetaCarouselCardLinksEnabled.set(null);
      this.briefCampaignsMetaCarouselVideoEnabled.set(null);
      this.briefCampaignsMetaLeadFormMediaEnabled.set(null);
      this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(null));
      this.briefCampaignsMetaVideoEnabled.set(null);
      this.briefCampaignsMetaVideoThumbnailEnabled.set(null);
      this.briefCampaignsMetaInterestTargetingEnabled.set(null);
      this.briefCampaignsMetaBehaviorTargetingEnabled.set(null);
      this.briefCampaignsMetaLocaleTargetingEnabled.set(null);
      this.briefCampaignsMetaRegionTargetingEnabled.set(null);
      this.briefCampaignsMetaAdScheduleEnabled.set(null);
      this.briefCampaignsMetaFrequencyCapEnabled.set(null);
      this.briefCampaignsMetaDeviceTargetingEnabled.set(null);
      this.briefCampaignsMetaOsTargetingEnabled.set(null);
      this.briefCampaignsMetaConversionEventEnabled.set(null);
      this.briefCampaignsMetaOptimizationGoalEnabled.set(null);
      this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(null);
      this.briefCampaignsMetaWebsiteLeadsEnabled.set(null);
      this.briefCampaignsMetaAttributionSettingEnabled.set(null);
      this.briefCampaignsMetaCustomAudiencesEnabled.set(null);
      this.briefCampaignsRedditCustomAudiencesEnabled.set(null);
      this.briefCampaignsRedditTargetingExclusionsEnabled.set(null);
      this.briefCampaignsRedditSubCountryGeoEnabled.set(null);
      this.briefCampaignsRedditBidStrategiesEnabled.set(null);
      this.briefCampaignsRedditTargetingLookupEnabled.set(null);
      this.briefCampaignsGoogleGeoTargetTypeEnabled.set(null);
      this.briefCampaignsGoogleCountdownEnabled.set(null);
      this.briefCampaignsGoogleFrequencyCapEnabled.set(null);
      this.briefCampaignsGoogleDemandGenChannelsEnabled.set(null);
      this.briefCampaignsGoogleCombinedAudiencesEnabled.set(null);
      this.briefCampaignsGoogleContentSuitabilityEnabled.set(null);
      this.briefCampaignsGoogleTrackingEnabled.set(null);
      this.briefCampaignsGoogleTotalBudgetEnabled.set(null);
      this.briefCampaignsRedditDemographicsEnabled.set(null);
      this.briefCampaignsRedditPlacementsEnabled.set(null);
      this.briefCampaignsRedditBudgetTypeEnabled.set(null);
      this.briefCampaignsRedditPixelListEnabled.set(null);
      this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(null);
      this.briefCampaignsRedditAllowCommentsEnabled.set(null);
      this.briefCampaignsRedditDisplayUrlEnabled.set(null);
      this.briefCampaignsRedditAttributionWindowEnabled.set(null);
      this.briefCampaignsRedditEventTrackersEnabled.set(null);
      this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(null);
      this.briefCampaignsRedditNegativeKeywordsEnabled.set(null);
      this.briefCampaignsRedditAdGroupBudgetsEnabled.set(null);
      this.briefCampaignsRedditSpendCapEnabled.set(null);
      this.briefCampaignsRedditLeadGenerationEnabled.set(null);
      this.briefCampaignsRedditManualCpmCpvEnabled.set(null);
      this.briefCampaignsRedditAdPerVariantEnabled.set(null);
      this.briefCampaignsRedditTargetingResolutionEnabled.set(null);
      this.briefCampaignsRedditVideoEnabled.set(null);
      this.briefCampaignsRedditCarouselEnabled.set(null);
      this.briefCampaignsGoogleAudienceSegmentsEnabled.set(null);
      this.briefCampaignsGoogleConversionActionsEnabled.set(null);
      this.briefCampaignsGoogleDemandGenAudienceEnabled.set(null);
      this.briefCampaignsGoogleDisplayAudiencesEnabled.set(null);
      this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(null);
      this.briefCampaignsGoogleGeoSearchEnabled.set(null);
      this.briefCampaignsMultiCampaignPlatforms.set(null);
      // `unknown` until a read is actually dispatched below — the early return starts none.
      this.briefCampaignsCapabilityRead.set('unknown');
    }

    if (projectSlug === '' || briefId === null || briefId === '') {
      // No brief id means nothing was persisted this session and no restore supplied one, so
      // there is nothing to list. Left as `null` — not `[]` — so the tab says "not loaded"
      // instead of asserting the brief has no campaigns. The clear above is what leaves it that
      // way; this arm only stops here.
      this.briefCampaignsLoading.set(false);
      return;
    }
    this.briefCampaignsLoading.set(true);
    if (withCapabilities) {
      this.briefCampaignsCapabilityRead.set('pending');
    }

    this.campaignService
      .listBriefCampaigns(projectSlug, briefId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (!isCurrent()) {
            return;
          }
          this.applyBriefCampaignsResult(result);
          if (mayWriteCapability()) {
            this.capabilityGeneration++;
            this.briefCampaignsDemandGenEnabled.set(result.demandGenEnabled);
            this.briefCampaignsGoogleChannelsEnabled.set(result.googleChannelsEnabled);
            this.briefCampaignsGoogleCreativeEnabled.set(result.googleCreativeEnabled);
            this.briefCampaignsRedditCreativeEnabled.set(result.redditCreativeEnabled);
            this.briefCampaignsRedditAssetUploadEnabled.set(result.redditAssetUploadEnabled);
            this.briefCampaignsMetaCreativeEnabled.set(result.metaCreativeEnabled);
            this.briefCampaignsRedditConversionPixelEnabled.set(result.redditConversionPixelEnabled);
            this.briefCampaignsRedditConversionEventEnabled.set(result.redditConversionEventEnabled);
            this.briefCampaignsMetaAssetUploadEnabled.set(result.metaAssetUploadEnabled);
            this.briefCampaignsGoogleAssetUploadEnabled.set(result.googleAssetUploadEnabled);
            this.briefCampaignsLinkedInAssetUploadEnabled.set(result.linkedInAssetUploadEnabled);
            this.briefCampaignsLinkedInTargetingEditEnabled.set(result.linkedInTargetingEditEnabled);
            this.briefCampaignsLinkedInAccountSelectionEnabled.set(result.linkedInAccountSelectionEnabled ?? null);
            this.briefCampaignsLinkedInDailyCapEnabled.set(result.linkedInDailyCapEnabled);
            this.briefCampaignsLinkedInVariantCopyEnabled.set(result.linkedInVariantCopyEnabled);
            this.briefCampaignsLinkedInCallToActionEnabled.set(result.linkedInCallToActionEnabled);
            this.briefCampaignsLinkedInTextAdsEnabled.set(result.linkedInTextAdsEnabled);
            this.briefCampaignsLinkedInVideoAdsEnabled.set(result.linkedInVideoAdsEnabled);
            this.briefCampaignsLinkedInTargetingEnabled.set(result.linkedInTargetingEnabled);
            this.briefCampaignsLinkedInScheduleUpdateEnabled.set(result.linkedInScheduleUpdateEnabled ?? null);
            this.briefCampaignsRedditScheduleUpdateEnabled.set(result.redditScheduleUpdateEnabled ?? null);
            this.briefCampaignsGoogleScheduleUpdateEnabled.set(result.googleScheduleUpdateEnabled ?? null);
            this.briefCampaignsMetaScheduleUpdateEnabled.set(result.metaScheduleUpdateEnabled ?? null);
            this.briefCampaignsRedditTargetingUpdateEnabled.set(result.redditTargetingUpdateEnabled ?? null);
            this.briefCampaignsRedditEntityStatusEnabled.set(result.redditEntityStatusEnabled ?? null);
            this.briefCampaignsRedditAdCreativeUpdateEnabled.set(result.redditAdCreativeUpdateEnabled ?? null);
            this.briefCampaignsRedditKeywordAddEnabled.set(result.redditKeywordAddEnabled ?? null);
            this.briefCampaignsGoogleKeywordAddEnabled.set(result.googleKeywordAddEnabled ?? null);
            this.briefCampaignsMetaAdAddEnabled.set(result.metaAdAddEnabled ?? null);
            this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(result.googleBidStrategyUpdateEnabled ?? null);
            this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(result.googleNegativeKeywordRemoveEnabled ?? null);
            this.briefCampaignsLinkedInConversionsEnabled.set(result.linkedInConversionsEnabled);
            this.briefCampaignsLinkedInLeadGenEnabled.set(result.linkedInLeadGenEnabled);
            this.briefCampaignsLinkedInCarouselEnabled.set(result.linkedInCarouselEnabled);
            this.briefCampaignsLinkedInDocumentEnabled.set(result.linkedInDocumentEnabled);
            this.briefCampaignsLinkedInBoostEnabled.set(result.linkedInBoostEnabled);
            this.briefCampaignsLinkedInTargetCostEnabled.set(result.linkedInTargetCostEnabled);
            this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(result.linkedInDeliveryOptionsEnabled);
            this.briefCampaignsLinkedInTrafficManualBidEnabled.set(result.linkedInTrafficManualBidEnabled);
            this.briefCampaignsLinkedInEngagementEnabled.set(result.linkedInEngagementEnabled);
            this.briefCampaignsLinkedInLocationFacetEnabled.set(result.linkedInLocationFacetEnabled);
            this.briefCampaignsLinkedInCreativeRotationEnabled.set(result.linkedInCreativeRotationEnabled ?? null);
            this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(result.linkedInExtraTargetingFacetsEnabled ?? null);
            this.briefCampaignsMicrosoftAssetUploadEnabled.set(result.microsoftAssetUploadEnabled);
            this.briefCampaignsBiddingEnabled.set(result.biddingEnabled);
            this.briefCampaignsMicrosoftScheduleEnabled.set(result.microsoftScheduleEnabled);
            this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(result.microsoftNegativeKeywordsEnabled);
            this.briefCampaignsTwitterCreateEnabled.set(result.twitterCreateEnabled);
            this.briefCampaignsTwitterGeoTargetsEnabled.set(result.twitterGeoTargetsEnabled);
            this.briefCampaignsTwitterWebsiteConversions.set(result.twitterWebsiteConversions ?? null);
            this.briefCampaignsMetaInstagramDsaEnabled.set(result.metaInstagramDsaEnabled);
            this.briefCampaignsMetaAudienceTargetingEnabled.set(result.metaAudienceTargetingEnabled ?? null);
            this.briefCampaignsMetaCallToActionEnabled.set(result.metaCallToActionEnabled ?? null);
            this.briefCampaignsMetaLeadFormsEnabled.set(result.metaLeadFormsEnabled ?? null);
            this.briefCampaignsMetaCarouselEnabled.set(result.metaCarouselEnabled ?? null);
            this.briefCampaignsMetaCarouselCardLinksEnabled.set(result.metaCarouselCardLinksEnabled ?? null);
            this.briefCampaignsMetaCarouselVideoEnabled.set(result.metaCarouselVideoEnabled ?? null);
            this.briefCampaignsMetaLeadFormMediaEnabled.set(result.metaLeadFormMediaEnabled ?? null);
            this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(result));
            this.briefCampaignsMetaVideoEnabled.set(result.metaVideoEnabled ?? null);
            this.briefCampaignsMetaVideoThumbnailEnabled.set(result.metaVideoThumbnailEnabled ?? null);
            this.briefCampaignsMetaInterestTargetingEnabled.set(result.metaInterestTargetingEnabled ?? null);
            this.briefCampaignsMetaBehaviorTargetingEnabled.set(result.metaBehaviorTargetingEnabled ?? null);
            this.briefCampaignsMetaLocaleTargetingEnabled.set(result.metaLocaleTargetingEnabled ?? null);
            this.briefCampaignsMetaRegionTargetingEnabled.set(result.metaRegionTargetingEnabled ?? null);
            this.briefCampaignsMetaAdScheduleEnabled.set(result.metaAdScheduleEnabled ?? null);
            this.briefCampaignsMetaFrequencyCapEnabled.set(result.metaFrequencyCapEnabled ?? null);
            this.briefCampaignsMetaDeviceTargetingEnabled.set(result.metaDeviceTargetingEnabled ?? null);
            this.briefCampaignsMetaOsTargetingEnabled.set(result.metaOsTargetingEnabled ?? null);
            this.briefCampaignsMetaConversionEventEnabled.set(result.metaConversionEventEnabled ?? null);
            this.briefCampaignsMetaOptimizationGoalEnabled.set(result.metaOptimizationGoalEnabled ?? null);
            this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(result.metaMoreOptimizationGoalsEnabled ?? null);
            this.briefCampaignsMetaWebsiteLeadsEnabled.set(result.metaWebsiteLeadsEnabled ?? null);
            this.briefCampaignsMetaAttributionSettingEnabled.set(result.metaAttributionSettingEnabled ?? null);
            this.briefCampaignsMetaCustomAudiencesEnabled.set(result.metaCustomAudiencesEnabled ?? null);
            this.briefCampaignsRedditCustomAudiencesEnabled.set(result.redditCustomAudiencesEnabled ?? null);
            this.briefCampaignsRedditTargetingExclusionsEnabled.set(result.redditTargetingExclusionsEnabled ?? null);
            this.briefCampaignsRedditSubCountryGeoEnabled.set(result.redditSubCountryGeoEnabled ?? null);
            this.briefCampaignsRedditBidStrategiesEnabled.set(result.redditBidStrategiesEnabled ?? null);
            this.briefCampaignsRedditTargetingLookupEnabled.set(result.redditTargetingLookupEnabled ?? null);
            this.briefCampaignsGoogleGeoTargetTypeEnabled.set(result.googleGeoTargetTypeEnabled ?? null);
            this.briefCampaignsGoogleCountdownEnabled.set(result.googleCountdownEnabled ?? null);
            this.briefCampaignsGoogleFrequencyCapEnabled.set(result.googleFrequencyCapEnabled ?? null);
            this.briefCampaignsGoogleDemandGenChannelsEnabled.set(result.googleDemandGenChannelsEnabled ?? null);
            this.briefCampaignsGoogleCombinedAudiencesEnabled.set(result.googleCombinedAudiencesEnabled ?? null);
            this.briefCampaignsGoogleContentSuitabilityEnabled.set(result.googleContentSuitabilityEnabled ?? null);
            this.briefCampaignsGoogleTrackingEnabled.set(result.googleTrackingEnabled ?? null);
            this.briefCampaignsGoogleTotalBudgetEnabled.set(result.googleTotalBudgetEnabled ?? null);
            this.briefCampaignsRedditDemographicsEnabled.set(result.redditDemographicsEnabled ?? null);
            this.briefCampaignsRedditPlacementsEnabled.set(result.redditPlacementsEnabled ?? null);
            this.briefCampaignsRedditBudgetTypeEnabled.set(result.redditBudgetTypeEnabled ?? null);
            this.briefCampaignsRedditPixelListEnabled.set(result.redditPixelListEnabled ?? null);
            this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(result.redditRetargetingAudienceCreateEnabled ?? null);
            this.briefCampaignsRedditAllowCommentsEnabled.set(result.redditAllowCommentsEnabled ?? null);
            this.briefCampaignsRedditDisplayUrlEnabled.set(result.redditDisplayUrlEnabled ?? null);
            this.briefCampaignsRedditAttributionWindowEnabled.set(result.redditAttributionWindowEnabled ?? null);
            this.briefCampaignsRedditEventTrackersEnabled.set(result.redditEventTrackersEnabled ?? null);
            this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(result.redditExcludedSubCountryGeoEnabled ?? null);
            this.briefCampaignsRedditNegativeKeywordsEnabled.set(result.redditNegativeKeywordsAtCreateEnabled ?? null);
            this.briefCampaignsRedditAdGroupBudgetsEnabled.set(result.redditAdGroupBudgetsEnabled ?? null);
            this.briefCampaignsRedditSpendCapEnabled.set(result.redditSpendCapEnabled ?? null);
            this.briefCampaignsRedditLeadGenerationEnabled.set(result.redditLeadGenerationEnabled ?? null);
            this.briefCampaignsRedditManualCpmCpvEnabled.set(result.redditManualCpmCpvEnabled ?? null);
            this.briefCampaignsRedditAdPerVariantEnabled.set(result.redditAdPerVariantEnabled ?? null);
            this.briefCampaignsRedditTargetingResolutionEnabled.set(result.redditTargetingResolutionEnabled ?? null);
            this.briefCampaignsRedditVideoEnabled.set(result.redditVideoEnabled ?? null);
            this.briefCampaignsRedditCarouselEnabled.set(result.redditCarouselEnabled ?? null);
            this.briefCampaignsGoogleAudienceSegmentsEnabled.set(result.googleAudienceSegmentsEnabled);
            this.briefCampaignsGoogleConversionActionsEnabled.set(result.googleConversionActionsEnabled ?? null);
            this.briefCampaignsGoogleDemandGenAudienceEnabled.set(result.googleDemandGenAudienceEnabled ?? null);
            this.briefCampaignsGoogleDisplayAudiencesEnabled.set(result.googleDisplayAudiencesEnabled ?? null);
            this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(result.googlePerformanceMaxAudienceSignalEnabled ?? null);
            this.briefCampaignsGoogleGeoSearchEnabled.set(result.googleGeoSearchEnabled);
            this.briefCampaignsMultiCampaignPlatforms.set(result.multiCampaignPlatforms ?? []);
            this.briefCampaignsCapabilityRead.set('ready');
          }
        },
        error: () => {
          if (!isCurrent()) {
            return;
          }
          this.applyBriefCampaignsFailure();
          // Cleared WITHOUT stamping, for the reason the sibling reader's error arm gives: a
          // failure has established nothing and must not suppress an in-flight success.
          if (mayWriteCapability()) {
            this.briefCampaignsDemandGenEnabled.set(null);
            this.briefCampaignsGoogleChannelsEnabled.set(null);
            this.briefCampaignsGoogleCreativeEnabled.set(null);
            this.briefCampaignsRedditCreativeEnabled.set(null);
            this.briefCampaignsRedditAssetUploadEnabled.set(null);
            this.briefCampaignsMetaCreativeEnabled.set(null);
            this.briefCampaignsRedditConversionPixelEnabled.set(null);
            this.briefCampaignsRedditConversionEventEnabled.set(null);
            this.briefCampaignsMetaAssetUploadEnabled.set(null);
            this.briefCampaignsGoogleAssetUploadEnabled.set(null);
            this.briefCampaignsLinkedInAssetUploadEnabled.set(null);
            this.briefCampaignsLinkedInTargetingEditEnabled.set(null);
            this.briefCampaignsLinkedInAccountSelectionEnabled.set(null);
            this.briefCampaignsLinkedInDailyCapEnabled.set(null);
            this.briefCampaignsLinkedInVariantCopyEnabled.set(null);
            this.briefCampaignsLinkedInCallToActionEnabled.set(null);
            this.briefCampaignsLinkedInTextAdsEnabled.set(null);
            this.briefCampaignsLinkedInVideoAdsEnabled.set(null);
            this.briefCampaignsLinkedInTargetingEnabled.set(null);
            this.briefCampaignsLinkedInScheduleUpdateEnabled.set(null);
            this.briefCampaignsRedditScheduleUpdateEnabled.set(null);
            this.briefCampaignsGoogleScheduleUpdateEnabled.set(null);
            this.briefCampaignsMetaScheduleUpdateEnabled.set(null);
            this.briefCampaignsRedditTargetingUpdateEnabled.set(null);
            this.briefCampaignsRedditEntityStatusEnabled.set(null);
            this.briefCampaignsRedditAdCreativeUpdateEnabled.set(null);
            this.briefCampaignsRedditKeywordAddEnabled.set(null);
            this.briefCampaignsGoogleKeywordAddEnabled.set(null);
            this.briefCampaignsMetaAdAddEnabled.set(null);
            this.briefCampaignsGoogleBidStrategyUpdateEnabled.set(null);
            this.briefCampaignsGoogleNegativeKeywordRemoveEnabled.set(null);
            this.briefCampaignsLinkedInConversionsEnabled.set(null);
            this.briefCampaignsLinkedInLeadGenEnabled.set(null);
            this.briefCampaignsLinkedInCarouselEnabled.set(null);
            this.briefCampaignsLinkedInDocumentEnabled.set(null);
            this.briefCampaignsLinkedInBoostEnabled.set(null);
            this.briefCampaignsLinkedInTargetCostEnabled.set(null);
            this.briefCampaignsLinkedInDeliveryOptionsEnabled.set(null);
            this.briefCampaignsLinkedInTrafficManualBidEnabled.set(null);
            this.briefCampaignsLinkedInEngagementEnabled.set(null);
            this.briefCampaignsLinkedInLocationFacetEnabled.set(null);
            this.briefCampaignsLinkedInCreativeRotationEnabled.set(null);
            this.briefCampaignsLinkedInExtraTargetingFacetsEnabled.set(null);
            this.briefCampaignsMicrosoftAssetUploadEnabled.set(null);
            this.briefCampaignsBiddingEnabled.set(null);
            this.briefCampaignsMicrosoftScheduleEnabled.set(null);
            this.briefCampaignsMicrosoftNegativeKeywordsEnabled.set(null);
            this.briefCampaignsTwitterCreateEnabled.set(null);
            this.briefCampaignsTwitterGeoTargetsEnabled.set(null);
            this.briefCampaignsTwitterWebsiteConversions.set(null);
            this.briefCampaignsMetaInstagramDsaEnabled.set(null);
            this.briefCampaignsMetaAudienceTargetingEnabled.set(null);
            this.briefCampaignsMetaCallToActionEnabled.set(null);
            this.briefCampaignsMetaLeadFormsEnabled.set(null);
            this.briefCampaignsMetaCarouselEnabled.set(null);
            this.briefCampaignsMetaCarouselCardLinksEnabled.set(null);
            this.briefCampaignsMetaCarouselVideoEnabled.set(null);
            this.briefCampaignsMetaLeadFormMediaEnabled.set(null);
            this.briefCampaignsMetaCreateCapabilities.set(metaCreateCapabilities(null));
            this.briefCampaignsMetaVideoEnabled.set(null);
            this.briefCampaignsMetaVideoThumbnailEnabled.set(null);
            this.briefCampaignsMetaInterestTargetingEnabled.set(null);
            this.briefCampaignsMetaBehaviorTargetingEnabled.set(null);
            this.briefCampaignsMetaLocaleTargetingEnabled.set(null);
            this.briefCampaignsMetaRegionTargetingEnabled.set(null);
            this.briefCampaignsMetaAdScheduleEnabled.set(null);
            this.briefCampaignsMetaFrequencyCapEnabled.set(null);
            this.briefCampaignsMetaDeviceTargetingEnabled.set(null);
            this.briefCampaignsMetaOsTargetingEnabled.set(null);
            this.briefCampaignsMetaConversionEventEnabled.set(null);
            this.briefCampaignsMetaOptimizationGoalEnabled.set(null);
            this.briefCampaignsMetaMoreOptimizationGoalsEnabled.set(null);
            this.briefCampaignsMetaWebsiteLeadsEnabled.set(null);
            this.briefCampaignsMetaAttributionSettingEnabled.set(null);
            this.briefCampaignsMetaCustomAudiencesEnabled.set(null);
            this.briefCampaignsRedditCustomAudiencesEnabled.set(null);
            this.briefCampaignsRedditTargetingExclusionsEnabled.set(null);
            this.briefCampaignsRedditSubCountryGeoEnabled.set(null);
            this.briefCampaignsRedditBidStrategiesEnabled.set(null);
            this.briefCampaignsRedditTargetingLookupEnabled.set(null);
            this.briefCampaignsGoogleGeoTargetTypeEnabled.set(null);
            this.briefCampaignsGoogleCountdownEnabled.set(null);
            this.briefCampaignsGoogleFrequencyCapEnabled.set(null);
            this.briefCampaignsGoogleDemandGenChannelsEnabled.set(null);
            this.briefCampaignsGoogleCombinedAudiencesEnabled.set(null);
            this.briefCampaignsGoogleContentSuitabilityEnabled.set(null);
            this.briefCampaignsGoogleTrackingEnabled.set(null);
            this.briefCampaignsGoogleTotalBudgetEnabled.set(null);
            this.briefCampaignsRedditDemographicsEnabled.set(null);
            this.briefCampaignsRedditPlacementsEnabled.set(null);
            this.briefCampaignsRedditBudgetTypeEnabled.set(null);
            this.briefCampaignsRedditPixelListEnabled.set(null);
            this.briefCampaignsRedditRetargetingAudienceCreateEnabled.set(null);
            this.briefCampaignsRedditAllowCommentsEnabled.set(null);
            this.briefCampaignsRedditDisplayUrlEnabled.set(null);
            this.briefCampaignsRedditAttributionWindowEnabled.set(null);
            this.briefCampaignsRedditEventTrackersEnabled.set(null);
            this.briefCampaignsRedditExcludedSubCountryGeoEnabled.set(null);
            this.briefCampaignsRedditNegativeKeywordsEnabled.set(null);
            this.briefCampaignsRedditAdGroupBudgetsEnabled.set(null);
            this.briefCampaignsRedditSpendCapEnabled.set(null);
            this.briefCampaignsRedditLeadGenerationEnabled.set(null);
            this.briefCampaignsRedditManualCpmCpvEnabled.set(null);
            this.briefCampaignsRedditAdPerVariantEnabled.set(null);
            this.briefCampaignsRedditTargetingResolutionEnabled.set(null);
            this.briefCampaignsRedditVideoEnabled.set(null);
            this.briefCampaignsRedditCarouselEnabled.set(null);
            this.briefCampaignsGoogleAudienceSegmentsEnabled.set(null);
            this.briefCampaignsGoogleConversionActionsEnabled.set(null);
            this.briefCampaignsGoogleDemandGenAudienceEnabled.set(null);
            this.briefCampaignsGoogleDisplayAudiencesEnabled.set(null);
            this.briefCampaignsGooglePerformanceMaxAudienceSignalEnabled.set(null);
            this.briefCampaignsGoogleGeoSearchEnabled.set(null);
            this.briefCampaignsMultiCampaignPlatforms.set(null);
            this.briefCampaignsCapabilityRead.set('failed');
          }
        },
      });
  }

  /**
   * Start a campaign-list read: invalidate any read still out and clear the previous answer before
   * dispatch, so a late response cannot land and no other brief's rows show meanwhile (see the clear
   * in `loadBriefCampaigns`). Returns the read's own currency check. Shared by both readers of the
   * list, `loadBriefCampaigns` and `loadCreateCapabilitiesFor(…, true)` (#4983).
   */
  private beginBriefCampaignsRead(): () => boolean {
    const generation = ++this.briefCampaignsGeneration;
    this.briefCampaigns.set(null);
    this.briefCampaignsStale.set(false);
    this.briefCampaignsUnavailable.set(false);
    this.briefCampaignsToggleEnabled.set(false);
    return (): boolean => generation === this.briefCampaignsGeneration;
  }

  /** File a current list answer. */
  private applyBriefCampaignsResult(result: CampaignListResult): void {
    this.briefCampaigns.set(result.campaigns);
    this.briefCampaignsStale.set(result.possiblyStale);
    this.briefCampaignsUnavailable.set(false);
    this.briefCampaignsToggleEnabled.set(result.statusToggleEnabled);
    this.briefCampaignsLoading.set(false);
  }

  /**
   * File a current list failure: `null` AND the flag. The list must not keep showing rows the read
   * could not confirm, and the flag is what stops that `null` reading as "not loaded yet".
   */
  private applyBriefCampaignsFailure(): void {
    this.briefCampaigns.set(null);
    this.briefCampaignsStale.set(false);
    this.briefCampaignsUnavailable.set(true);
    this.briefCampaignsToggleEnabled.set(false);
    this.briefCampaignsLoading.set(false);
  }

  /**
   * Load the picker when it holds no answer for the current foundation.
   *
   * Called from BOTH paths that can leave it blank: entering the Implementation tab, and a
   * foundation switch while that tab is already open. Fixing only the first left the second
   * broken — the switch handler clears the signals, and nothing re-evaluated a guard that
   * lived inside `selectTab`. Resetting a guard's inputs does nothing if nothing runs it.
   *
   * The four-signal condition distinguishes "never answered" from "answered with a refusal":
   * a channel-off or failed search also leaves `emailTemplates` null, and re-firing on those
   * would retry a refusal on every entry and overwrite the error the operator needs to read.
   */

  /**
   * Draft the email on the first arrival at Implement, for an EVENT email that has no copy yet.
   *
   * Writing the email is the first thing every event send needs and the first control on this
   * tab, and it was a click an operator could miss: staging does not require copy, so a missed
   * click cloned the template's OLD subject and body -- another send's content -- into the new
   * draft. Generating on arrival removes the click and that failure together.
   *
   * Once per brief and stage, and only from a clean state: a regenerate stays the operator's call,
   * a failed attempt is not retried behind their back, and nothing runs over existing copy, a
   * staging in flight or a survey series (Write all owns its copy).
   *
   * A NEWSLETTER issue is drafted on arrival too. Its notes are the whole brief, so there is
   * nothing left to decide before writing, and it cannot be staged without copy at all: the
   * click was only a wait in front of a disabled Stage button.
   */
  private generateEmailCopyOnArrival(): void {
    if (this.isSurvey() || this.surveySeriesMode()) {
      return;
    }
    if (this.emailCopy() !== null || this.emailCopyState() !== 'idle' || this.emailStaging() === 'staging' || !this.canGenerateEmailCopy()) {
      return;
    }
    const key = `${this.activeFoundationSlug()}|${this.emailEventKey()}|${this.selectedEmailStage() ?? ''}`;
    if (this.emailCopyAutoGeneratedFor === key) {
      return;
    }
    this.emailCopyAutoGeneratedFor = key;
    void this.onGenerateEmailCopy();
  }

  private loadEmailTemplatesIfNeverAnswered(): void {
    // A newsletter cloned from a known previous issue never searched and must not start now: the
    // same rule as its arrival branch in `onEmailProceedFromPlanning`, for the same reason. The
    // "never answered" predicate below cannot tell that newsletter from a picker nobody has used,
    // so without this the first Monitor -> Implement round trip ran the walk the arrival skipped
    // and "This may be a partial list" came straight back.
    if (this.isNewsletter() && this.selectedEmailTemplateId() !== '') {
      return;
    }
    if (this.emailTemplates() === null && !this.emailTemplatesLoading() && this.emailChannelEnabled() === null && this.emailTemplatesError() === null) {
      this.searchEmailTemplates(this.emailTemplateQuery());
    }
  }

  /**
   * Follow a staging job to a terminal state.
   *
   * `emailStaging` stays 'staging' until the job settles, so the panel shows work in progress
   * rather than a success the dispatcher has not earned. Bounded the same way as the paid path:
   * a job that never settles reports that rather than spinning forever, because a HubSpot draft
   * may exist either way and the operator needs to be told to go look.
   */
  private pollStagingJob(jobId: string, projectSlug: string, briefId: string): void {
    const MAX_POLLS = Math.ceil(300_000 / CAMPAIGN_JOB_POLL_INTERVAL_MS);
    this.stagingJobSubscription?.unsubscribe();
    this.stagingJobSubscription = this.campaignService
      .getCreateResult(jobId, projectSlug)
      .pipe(take(MAX_POLLS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome: CampaignJobOutcome | null) => {
          // `null` is a still-running tick, not an answer.
          if (!outcome) {
            return;
          }
          // A terminal answer: the job is no longer one a cancel could leave unresolved.
          this.dispatchedStage = null;
          if (outcome.errors.length > 0) {
            this.emailStaging.set('error');
            this.emailStagingMessage.set(outcome.errors[0]);
            return;
          }

          // The PER-PLATFORM result decides, not just the top-level errors. campaign-service
          // reports a partial outcome as `{ platform: 'hubspot', ok: false, error }` with an EMPTY
          // `errors` array, so checking only the latter announced "Draft created in HubSpot" for a
          // staging that failed -- and the operator would go looking for a draft that is not
          // there. The paid Implementation tab already reads these rows per platform; this path
          // did not.
          const hubspotResult = outcome.platformResults?.find((r) => r.platform === 'hubspot');
          if (hubspotResult !== undefined && !hubspotResult.ok) {
            this.emailStaging.set('error');
            this.emailStagingMessage.set(hubspotResult.error ?? 'The draft could not be created in HubSpot.');
            return;
          }

          // An ABSENT hubspot row is not treated as a failure: `platformResults` is optional on
          // the contract, and an older service that omits it entirely would otherwise report every
          // successful staging as an error. Only an explicit `ok: false` is a failure.
          this.emailStaging.set('done');
          this.singleSendStagedScopes.update((scopes) => new Set(scopes).add(this.stageScopeKey(projectSlug, briefId)));
          // The id is INCLUDED, because without it this message sends the user to hunt for one
          // draft among the hundreds the portal lists — the picker above says "Showing 100 of 500".
          //
          // It is also LINKED when campaign-service sent a link. That link is built upstream from
          // the connection's portal id, so it targets the right portal instead of whichever one the
          // reader is signed into; it is absent when the portal id is unknown, and the id alone is
          // then what the operator pastes into HubSpot's search. `canonicalHttpUrl` keeps a
          // non-http(s) value out of the `[href]`.
          const draftId = hubspotResult?.campaignId ?? '';
          this.emailStagingDraftUrl.set(this.hubspotDraftUrl(hubspotResult?.hubspotUrl));
          // The draft exists, so this stays a success; a warning says part of it did not apply (today: no hero).
          this.emailStagingWarnings.set(hubspotResult?.warnings ?? []);
          this.emailStagingMessage.set(this.stagedDraftMessage(draftId, hubspotResult?.reused === true));
        },
        error: () => {
          this.emailStaging.set('error');
          this.markStageUnresolved(projectSlug, briefId);
          this.settleDispatchFor(projectSlug, briefId);
          this.emailStagingMessage.set('Lost track of the staging job. Check HubSpot before retrying.');
        },
        complete: () => {
          // Ran out of polls without a terminal answer. A draft may exist; say so rather than
          // leaving the panel spinning or claiming a success nothing confirmed.
          if (this.emailStaging() === 'staging') {
            this.emailStaging.set('error');
            this.markStageUnresolved(projectSlug, briefId);
            this.settleDispatchFor(projectSlug, briefId);
            this.emailStagingMessage.set('Staging is taking longer than expected. Check HubSpot to see whether the draft was created.');
          }
        },
      });
  }

  /**
   * Order templates by how well they match the selected email type, best first.
   *
   * A SUGGESTION, not a filter. Every template stays in the list and stays selectable: the corpus
   * is whatever the portal happens to hold, an operator may know a template the keywords do not
   * describe, and hiding rows would turn a ranking heuristic into a decision they cannot see or
   * undo. Cloning writes a real HubSpot draft -- the wrong clone inherits the wrong structure, and
   * with a multi-widget template the body cannot be replaced at all.
   *
   * STABLE: ties keep the server's newest-first order, so an unmatched list is byte-identical to
   * what the picker showed before ranking existed.
   */
  private rankTemplatesForSelectedType(templates: HubSpotMarketingEmail[]): HubSpotMarketingEmail[] {
    const keywords = this.sendTypes().find((t) => t.id === this.selectedEmailTypeId())?.keywords ?? [];
    const eventTerms = this.eventTemplateTerms();
    const hasEventTerms = eventTerms.decisive.length > 0 || eventTerms.ranking.length > 0 || eventTerms.year !== '';
    // A SCOPED list is already the event's brand, so its order adds tiers above the usual score:
    // this edition's templates first, then other editions in this edition's place (last year's
    // Europe sends for a Europe brief, before the brand's other regional series), then emails that
    // actually went out (a proven design with a working sender and subscription), then the
    // type-and-event ordering below.
    const fits = this.emailTemplateFitById();
    const scoped = Object.keys(fits).length > 0;
    const scope = this.emailTemplateScope();
    if (keywords.length === 0 && !hasEventTerms && !scoped) {
      return templates;
    }
    const scopeRank = (template: HubSpotMarketingEmail): number => {
      let rank = 0;
      if (fits[template.id] === 'this-edition') {
        rank += EMAIL_TEMPLATE_RANK_THIS_EDITION_WEIGHT;
      }
      if (scoped && scope !== null && namesEditionPlace(template, scope)) {
        rank += EMAIL_TEMPLATE_RANK_SAME_PLACE_WEIGHT;
      }
      if (scoped && isSentEmailTemplate(template)) {
        rank += EMAIL_TEMPLATE_RANK_SENT_WEIGHT;
      }
      return rank;
    };
    // Score once per row rather than inside the comparator: a comparator that lowercases and
    // scans both operands runs O(n log n) times over strings that never change.
    //
    // ONE scorer for the event half, shared with the suggestion. They diverged in an earlier
    // version -- ranking counted every term equally while the suggestion doubled distinctive ones
    // -- and the two disagreeing is a visible defect, not a nuance: a single-distinctive-term match
    // could be PRE-SELECTED while ranking below enough type-keyword matches to fall outside the
    // 100-row render cap, so the banner announced a suggestion with no highlighted row anywhere in
    // the list. Reproduced with a 7-keyword type (`final-countdown`) against 300 rows matching six
    // of them: the true KubeCon template ranked 3 against their 6 and was not drawn.
    //
    // The EVENT outweighs the type, and deliberately: within a portal running several events,
    // "which event is this" discriminates far harder than "which stage of the sequence". A KubeCon
    // registration push and an MCP Dev Summit one score identically on type, and only the event
    // term separates them -- picking the wrong one clones the wrong branding into a real draft.
    const scored = templates.map((template, index) => ({
      template,
      index,
      // The rank bonus is CLAMPED here, unlike at the suggestion tie-break. There it only
      // separates templates whose decisive scores already tie, so its magnitude is free; here it
      // is SUMMED into the ordering, where an unclamped year weight (year * (cities+1)) could
      // reach 7 and lift a template matching no decisive term above one that does. Capping it
      // below EVENT_TERM_WEIGHT keeps the docblock's promise -- city and year sharpen the choice
      // among real matches, they never manufacture one.
      score:
        scopeRank(template) +
        this.templateKeywordScore(template, keywords) +
        this.eventMatchScore(template, eventTerms) +
        Math.min(this.eventRankBonus(template, eventTerms), EVENT_TERM_WEIGHT - 1),
    }));
    // `index` breaks ties, which is what makes this stable across engines rather than relying on
    // Array.prototype.sort's stability guarantee holding for every input shape.
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.map((s) => s.template);
  }

  /**
   * Forget the suggestion, leaving the operator's selection alone.
   *
   * Called at dispatch, where the list is being REPLACED: the suggestion describes the rows going
   * away and the success arm re-derives it, while the operator's selection is theirs and survives.
   * `applyEventTemplateSuggestion` runs only after a successful listing, so the terminal arms go
   * through `dropEmailTemplateList` instead, which clears this too.
   */
  private clearEventTemplateSuggestion(): void {
    this.emailTemplateSuggestionId.set('');
    this.emailTemplateSuggestionTerms.set([]);
  }

  /**
   * The list is GONE, not replaced: no foundation, the channel off, HubSpot refusing, unusable rows,
   * or a transport failure. The suggestion goes, and so does the selection, hand-picked or not.
   *
   * #2057 asks for exactly this split. A surviving id here is invisible (there is no list to render
   * it in) and still stageable, because `canStageEmail` reads the id rather than the list, so
   * Stage Email Draft would clone a template the operator can no longer see. A search on the wire
   * only replaces the list, and keeps the selection; see `clearEventTemplateSuggestion`.
   */
  private dropEmailTemplateList(): void {
    this.clearEventTemplateSuggestion();
    this.selectedEmailTemplateId.set('');
    this.selectedEmailTemplateRow.set(null);
  }

  /**
   * Recommend the template this portal already uses for this event, if one is identifiable.
   *
   * This is the answer to "how is it done for that event": rather than holding a per-event mapping
   * of our own, it reads the event off the brief and finds the template whose NAME says it belongs
   * to that event. The portal's own naming is the mapping.
   *
   * Three properties, each load-bearing:
   *
   *   - It RECOMMENDS and never selects (#2057). The row is badged "Suggested"; only an operator's
   *     click writes `selectedEmailTemplateId`, which is what becomes `sourceEmailId` on stage.
   *   - It withholds below `EVENT_TEMPLATE_SUGGESTION_MIN_SCORE`, so a weak guess is not offered.
   *   - It records WHICH terms matched, so the operator can judge the suggestion rather than trust
   *     it. A suggestion whose reasoning is invisible cannot be checked.
   */
  private applyEventTemplateSuggestion(templates: HubSpotMarketingEmail[]): void {
    // Forget the previous suggestion before re-deriving against the new result set, so a row the
    // new results no longer support is never still badged.
    this.clearEventTemplateSuggestion();

    // Not on a newsletter: its template is the previous issue, selected from the brief. Ranked on
    // event terms, the suggester badged LAST YEAR's issue of the same month.
    if (this.isNewsletter()) {
      return;
    }

    const eventTerms = this.eventTemplateTerms();
    // DECISIVE terms only. With no name or slug tokens there is nothing that identifies the event,
    // and city or year matches alone are not evidence it is the right template.
    if (eventTerms.decisive.length === 0 || templates.length === 0) {
      return;
    }

    // Scored on the EVENT alone, not the blended rank. The blended score mixes in type keywords,
    // so a template matching only the type could clear the threshold while saying nothing about
    // which event it belongs to -- the precise confusion this gate exists to prevent.
    // The EVENT decides whether to suggest at all; the TYPE decides which of that event's
    // templates. A portal that runs an event well has several of its emails -- CFP launch,
    // registration push, final countdown -- and they score identically on the event, so a
    // strict `>` over the server's newest-first order picked whichever was edited last. That
    // preselected a CFP-deadline email for an operator who had chosen Registration Push, which
    // is a wrong answer wearing the right event's name. Observed live: the three MCP Dev Summit
    // templates tie at 12 and the newest is a "Days Left to Submit to Speak" CFP email.
    //
    // The type is a TIE-BREAK, never a gate: it cannot rescue a template the event did not
    // identify, and a type that matches nothing leaves the event ordering untouched.
    const typeKeywords = CAMPAIGN_EMAIL_TYPES.find((t) => t.id === this.selectedEmailTypeId())?.keywords ?? [];
    // A SCOPED list knows which rows are this edition's. The suggestion is "the template this
    // portal uses for THIS event", so when any of this edition's rows is eligible the others are not
    // considered: observed live, a Europe 2028 brief suggested a "KubeCon NA 2026" template that
    // tied on the brand words and won on server order. Before the edition has templates of its own,
    // the brand's sends for the same place come next -- last year's Europe emails carry the sender,
    // subscription and office location this region uses -- and only then the whole brand.
    const fits = this.emailTemplateFitById();
    const scope = this.emailTemplateScope();
    const thisEdition = templates.filter((template) => fits[template.id] === 'this-edition');
    const samePlace = scope === null ? [] : templates.filter((template) => fits[template.id] === 'other-edition' && namesEditionPlace(template, scope));
    const best =
      this.bestEventTemplate(thisEdition, eventTerms, typeKeywords) ??
      this.bestEventTemplate(samePlace, eventTerms, typeKeywords) ??
      this.bestEventTemplate(templates, eventTerms, typeKeywords);

    // Every candidate that reached `best` already cleared the non-generic threshold above, so
    // this only has to answer "was there one at all".
    //
    // The threshold reads NON-GENERIC evidence, not the full match score. `bestScore` ranks and
    // counts generic words, because among templates the event has already identified a generic
    // word usefully separates them. It cannot be what justifies offering a suggestion: two
    // generic terms sum to exactly EVENT_TEMPLATE_SUGGESTION_MIN_SCORE, so "Community Training
    // Workshop" would suggest "Community training newsletter" on vocabulary that describes
    // neither event.
    if (best === null) {
      return;
    }
    this.markEventTemplateSuggestion(best, eventTerms);
  }

  /**
   * The best-scoring template among `templates` that may justify a suggestion, or null. See
   * `applyEventTemplateSuggestion` for the scoring and its ordered tie-breaks.
   */
  private bestEventTemplate(templates: HubSpotMarketingEmail[], eventTerms: EventTemplateTerms, typeKeywords: readonly string[]): HubSpotMarketingEmail | null {
    let best: HubSpotMarketingEmail | null = null;
    let bestScore = 0;
    let bestBonus = 0;
    let bestTypeScore = 0;
    for (const template of templates) {
      const score = this.eventMatchScore(template, eventTerms);
      if (score === 0) {
        continue;
      }
      // ELIGIBILITY FIRST, not after the winner is chosen.
      //
      // `score` counts generic terms, so a row matching only generic vocabulary can outrank one
      // carrying the real event term: for "KubeCon Community Training Webinar", a "Community
      // training webinar newsletter" scores 9 against the KubeCon template's 6. Gating only the
      // WINNER then rejected that row and returned -- suppressing an eligible suggestion the
      // operator should have seen, because an ineligible row happened to rank above it.
      //
      // Filtering here keeps the two questions in the right order: first "could this row justify
      // a suggestion at all", then "which of the ones that could is best".
      if (this.eventSuggestionScore(template, eventTerms) < EVENT_TEMPLATE_SUGGESTION_MIN_SCORE) {
        continue;
      }
      // Ordered tie-breaks, most specific last-resort first: the event decides, then the year
      // (so this year's edition beats last year's -- otherwise they tie and the server's order
      // picks, which pre-selected a previous edition), then the city, then the email type.
      const bonus = this.eventRankBonus(template, eventTerms);
      const typeScore = this.templateKeywordScore(template, typeKeywords);
      const better =
        score > bestScore || (score === bestScore && bonus > bestBonus) || (score === bestScore && bonus === bestBonus && typeScore > bestTypeScore);
      if (better) {
        best = template;
        bestScore = score;
        bestBonus = bonus;
        bestTypeScore = typeScore;
      }
    }
    return best;
  }

  /** Badge `best` as the suggestion and record the terms that justified it. */
  private markEventTemplateSuggestion(best: HubSpotMarketingEmail, eventTerms: EventTemplateTerms): void {
    this.emailTemplateSuggestionId.set(best.id);
    // The DECISIVE terms only. These are what justified offering the suggestion at all, and they
    // are what an operator needs to judge it -- listing a city or year match here would present
    // as a reason something that could never have been sufficient on its own.
    // Generic terms are filtered out for the same reason they cannot justify the suggestion: a
    // reason the operator is shown must be a reason that counted. Listing "community" beside a
    // suggestion the word could never have earned overstates the evidence.
    this.emailTemplateSuggestionTerms.set(this.matchedEventTerms(best, eventTerms.decisive).filter((t) => !EVENT_TERM_GENERIC.has(t)));

    // RECOMMEND, never select (#2057). `selectedEmailTemplateId` is deliberately not written.
    //
    // The evidence cannot carry a selection. A lone unlisted term of six-plus characters clears the
    // threshold, and the selected id becomes `hubspotConfig.sourceEmailId` on stage -- so
    // "Developer Conference" chose an unrelated "Developer newsletter", and that branded draft would
    // have been cloned with nobody having picked it. Real events yield exactly ONE decisive term
    // ("KubeCon Europe 2026" -> kubecon, "PyTorch Conference 2026" -> pytorch), identical in shape to
    // `developer`, so no threshold separates a conference brand from a job title. The row is always
    // drawn (pinned past the render cap if it has to be), badged, and explains its match; accepting
    // it is one click, and that click is what turns a guess into the operator's decision.
  }

  /**
   * How strongly a template's name says it belongs to THIS event.
   *
   * Long terms count double, because corroboration is the wrong bar for a distinctive brand token.
   * Found against the live portal: "KubeCon North America" reduces to `kubecon|salt|lake|city`,
   * and "KubeCon NA 2026 - Registration" matches only `kubecon` — one hit, which a
   * count-everything-equally score withholds despite the template naming the event unambiguously.
   * A short token like `dev` or `mcp` genuinely does need a second term, since it turns up in
   * unrelated names, so the two cases must not be scored the same.
   */
  private eventMatchScore(template: HubSpotMarketingEmail, terms: EventTemplateTerms): number {
    const matched = this.matchedEventTerms(template, terms.decisive);
    // CORROBORATION, not length alone. Length was standing in for distinctiveness, and it cannot
    // carry that weight: `register`, `webinar`, `keynote`, `session` and `speaker` are all six-plus
    // characters and all generic, so each cleared the threshold on a single hit. The deny-list
    // closes the words someone has already noticed; every un-listed one is a fresh false positive.
    //
    // A term is double-weighted only when it is long AND not a known generic. Corroboration was
    // the first thing tried -- withhold unless a second term matched -- and it broke the case the
    // feature exists for: "KubeCon Munchen" has two decisive terms, a template named only
    // "KubeCon Munchen - Registrierung" matched both, but one named "KubeCon NA 2026" matched
    // only `kubecon` and was withheld, though `kubecon` names the event unambiguously.
    //
    // EVENT_TERM_GENERIC is a vocabulary, not a length rule, so a word is excluded for being
    // generic rather than for being short. It is still a list and still needs appending, but the
    // failure mode is now a MISSED suggestion rather than a wrong one -- the safe direction.
    return matched.reduce(
      (score, term) => score + (term.length >= EVENT_TERM_DISTINCTIVE_LENGTH && !EVENT_TERM_GENERIC.has(term) ? EVENT_TERM_WEIGHT * 2 : EVENT_TERM_WEIGHT),
      0
    );
  }

  /**
   * The part of the match score that may JUSTIFY a suggestion, as opposed to merely rank one.
   *
   * Excluding generic terms from the double weight was not enough. They still scored
   * `EVENT_TERM_WEIGHT` apiece, so TWO of them reached `EVENT_TEMPLATE_SUGGESTION_MIN_SCORE`
   * (3 + 3 = 6) and auto-selected on generic vocabulary alone: "Community Training Workshop"
   * against a template named "Community training newsletter" scores 6 with every matching term
   * in `EVENT_TERM_GENERIC`. That is the exact claim the deny-list was introduced to make true --
   * generic words may rank, but they cannot be the evidence that this is the right template.
   *
   * So ranking and justification are now different questions asked of the same matches.
   * `eventMatchScore` still counts everything, because among templates the event has ALREADY
   * identified a generic word is a real signal of which one. This one counts only non-generic
   * terms, and it is what the threshold is applied to.
   */
  //
  // KNOWN LIMIT, measured rather than assumed: a single unlisted term of six-plus characters
  // clears the threshold alone, so "Developer Conference" SUGGESTS an unrelated "Developer
  // newsletter" until `developer` is added to the deny-list. It is only a suggestion: since #2057
  // nothing is selected, and so nothing is staged, until the operator clicks a row.
  //
  // Corroboration (require a second non-generic term) was the obvious fix and is WRONG here:
  // real events yield exactly ONE decisive term. "KubeCon Europe 2026" -> [kubecon],
  // "PyTorch Conference 2026" -> [pytorch], "Developer Conference" -> [developer]. The year is
  // a tie-break, the city is ranking-only, and "Europe"/"Conference" are stopword or generic. So
  // corroboration would withhold every real suggestion, not just the risky one -- it cannot
  // separate `kubecon` from `developer`, because nothing about their SHAPE differs.
  //
  // Distinguishing them needs a source of event identity this component does not have (an
  // allow-list, a brand mapping, or an upstream confidence signal). That is a design change, so
  // the limit is pinned by a test rather than papered over here -- and why the suggestion
  // recommends instead of selecting.
  private eventSuggestionScore(template: HubSpotMarketingEmail, terms: EventTemplateTerms): number {
    return this.matchedEventTerms(template, terms.decisive)
      .filter((term) => !EVENT_TERM_GENERIC.has(term))
      .reduce((score, term) => score + (term.length >= EVENT_TERM_DISTINCTIVE_LENGTH ? EVENT_TERM_WEIGHT * 2 : EVENT_TERM_WEIGHT), 0);
  }

  /**
   * How well a template orders among others the event already identified.
   *
   * City terms and the year live here rather than in the decisive score: they sharpen the choice
   * between templates that all name the event, and are not evidence of the event themselves.
   *
   * The RETURN VALUE is not bounded below a decisive term -- `year * (cities + 1)` is deliberately
   * large so the year outranks any number of city tokens. That is safe at the suggestion
   * tie-break, which consults it only after decisive scores have already tied. The ranking sum in
   * `rankTemplatesForSelectedType` CLAMPS it instead, because there it is added to the score and
   * an unclamped value could lift a template matching no decisive term above one that does. An
   * earlier version of this note claimed the value itself was weighted below a decisive term;
   * it is the CALLER that has to hold that line.
   */
  private eventRankBonus(template: HubSpotMarketingEmail, terms: EventTemplateTerms): number {
    const city = this.matchedEventTerms(template, terms.ranking).length;
    const year = terms.year !== '' && this.matchedEventTerms(template, [terms.year]).length > 0 ? 1 : 0;
    // YEAR STRICTLY ABOVE CITY, not summed with it. `city + year` let extra city tokens on a
    // STALE edition outrank the year bit on the current one: for "KubeCon North America 2026" in
    // "Salt Lake City", the 2025 template scored salt+lake+city = 3 against the 2026 template's
    // year = 1, so the PRIOR edition was pre-selected and its HubSpot draft staged. That is the
    // exact failure the year tie-break was added to prevent, and the comment above this method
    // promised an ordered year-then-city tie-break a sum cannot express.
    //
    // Multiplying by `ranking.length + 1` makes one year match worth more than every city token
    // combined, so year decides first and city only orders within the same year outcome.
    return year * (terms.ranking.length + 1) + city;
  }

  /** The cached boundary matcher for one term, compiled on first use. */
  private boundaryMatcher(term: string): RegExp {
    const cached = this.boundaryMatchers.get(term);
    if (cached !== undefined) {
      return cached;
    }
    // Terms carry only letters and digits (the tokenizer splits on everything else), so there
    // are no regex metacharacters to escape.
    const built = new RegExp(`(^|[^\\p{L}\\p{N}])${term}([^\\p{L}\\p{N}]|$)`, 'u');
    this.boundaryMatchers.set(term, built);
    return built;
  }

  /**
   * Which of the event's terms a template actually matched, for the "why" shown to the operator.
   *
   * Matched on WORD BOUNDARIES, not `includes`. A bare substring test lets a distinctive term match
   * inside a longer word — "KubeConference recap" would score as a KubeCon template and, because a
   * distinctive term suggests on its own, would be suggested outright. The boundary is any
   * non-alphanumeric, which keeps every real naming pattern working: `KubeCon + CloudNativeCon`,
   * `KubeCon+CloudNativeCon` with no spaces, `KubeCon: registration`, and `Nairobi, Kenya` all
   * still match. Verified byte-identical against the live portal's templates.
   */
  private matchedEventTerms(template: HubSpotMarketingEmail, eventTerms: readonly string[]): string[] {
    const name = (template.name ?? '').toLowerCase();
    const subject = (template.subject ?? '').toLowerCase();
    return eventTerms.filter((term) => {
      // The boundary class is the SAME alphabet the tokenizer splits on, so "münchen" in a
      // template name is a whole word rather than a letter-run interrupted by the accent.
      // Terms carry only letters and digits (the tokenizer splits on everything else), so there
      // are no regex metacharacters to escape.
      const bounded = this.boundaryMatcher(term);
      return bounded.test(name) || bounded.test(subject);
    });
  }

  /**
   * The terms that identify THIS event in a template's name, derived from the brief.
   *
   * The point of the whole feature: the portal already encodes how each event's email is done, in
   * the names its operators gave those templates. Rather than storing a per-event mapping of our
   * own, this reads the event off the brief and asks HubSpot which templates look like it.
   *
   * Slug and name are tokenized the SAME way -- one `split(/[^\p{L}\p{N}]+/u)` over both, on any
   * non-alphanumeric run -- rather than separators for one and whitespace for the other, which is
   * Both are then filtered:
   * stopwords out (they match everything), tokens under three characters out (too weak to
   * identify an event on their own). What survives is the distinctive part of the event's
   * identity -- "kubecon", "nairobi", "pytorch".
   *
   * The city is included because operators frequently name templates by location where the event
   * brand repeats annually. Themes are NOT: they describe subject matter ("cloud native",
   * "security") and collide across unrelated events in the same portal, which is exactly the
   * false-positive this scoring must avoid.
   */
  private eventTemplateTerms(): EventTemplateTerms {
    const details = this.emailBriefOutput()?.eventDetails;
    if (!details) {
      return { decisive: [], ranking: [], year: '' };
    }
    // SPLIT on punctuation rather than deleting it. Deleting merged "KubeCon+CloudNativeCon" into
    // one unmatchable token, and -- worse -- silently dropped accented letters, so "München"
    // became "mnchen" and could never match a template actually named "München". The event side
    // was mangled while the template side was not, which makes international event names
    // permanently unsuggestable.
    const split = (value: string): string[] => value.split(/[^\p{L}\p{N}]+/u);

    // Lower-cased only. Letters outside a-z are KEPT, and the boundary matcher is built from the
    // same alphabet, so an accented term matches an accented template name.
    const usable = (token: string): boolean => token.length >= 3 && !EVENT_TERM_STOPWORDS.includes(token);

    // CITY TOKENS FIRST, so the decisive pass below can exclude them. Built the other way round
    // -- ranking filtered by `!decisive.has(token)` -- a city repeated in the event name stayed
    // DECISIVE: "Regional Summit Nairobi" in Nairobi made `nairobi` decisive, and being six
    // characters it cleared the threshold alone, auto-selecting an unrelated "Nairobi newsletter".
    // The city is meant to rank, never to justify a suggestion, and that is only true if the same
    // token cannot be both.
    // FOLDED for the comparison only. The city arrives accented ("München" -> `münchen`) while an
    // LF slug is ASCII ("kubecon-munchen-2026" -> `munchen`), so a set of raw tokens could not
    // recognise them as the same word: `münchen` was excluded from decisive while `munchen`, the
    // form that actually reaches the scorer, sailed through and could justify a suggestion alone.
    // That is the accented spelling of the exact false positive the exclusion exists to stop.
    //
    // Folding is applied ONLY when testing membership. The terms themselves stay accented,
    // because the boundary matcher is built from the same alphabet and an accented term has to
    // match an accented template name.
    const fold = stripDiacritics;
    // Two sets, deliberately: `cityTokens` keeps the ORIGINAL spelling because it becomes the
    // ranking terms, which are matched against template names and must stay accented.
    // `cityFolded` exists only to answer "is this decisive candidate the city?".
    const cityTokens = new Set<string>();
    const cityFolded = new Set<string>();
    for (const token of split(details.city ?? '')) {
      const cleaned = token.toLowerCase();
      if (usable(cleaned) && !EVENT_TERM_YEAR_PATTERN.test(cleaned)) {
        cityTokens.add(cleaned);
        cityFolded.add(fold(cleaned));
      }
    }

    const decisive = new Set<string>();
    let year = '';
    for (const token of [...split(details.name ?? ''), ...split(details.slug ?? '')]) {
      const cleaned = token.toLowerCase();
      if (EVENT_TERM_YEAR_PATTERN.test(cleaned)) {
        // The year is a TIE-BREAK, never decisive. Dropping it entirely made annual editions
        // score identically, so the server's order picked between "KubeCon NA 2025" and
        // "KubeCon NA 2026" -- last year's template, pre-selected and stageable. Counting it
        // toward the threshold instead would re-admit "Open newsletter 2028" for an
        // "Open Source Summit 2028" brief, which is why it is neither.
        year = year === '' ? cleaned : year;
        continue;
      }
      // A city token is never decisive, wherever it appears. It stays in `ranking` below.
      if (usable(cleaned) && !cityFolded.has(fold(cleaned))) {
        decisive.add(cleaned);
      }
    }

    // The CITY ranks but never decides. "Salt Lake City visitor guide" matched all three of
    // `salt`, `lake`, `city` for a KubeCon brief and scored 9 against a threshold of 6 -- a
    // template with no relation to the event, pre-selected on location words alone. Operators do
    // name templates by city where a brand repeats annually, so the terms are still worth
    // ordering by; they just cannot be the reason a suggestion is offered.
    const ranking = cityTokens;

    return { decisive: [...decisive], ranking: [...ranking], year };
  }

  /**
   * How many of the type's keywords appear in a template's name or subject.
   *
   * Name and subject are searched INDEPENDENTLY rather than concatenated: joining them would let a
   * keyword match across the boundary between two unrelated fields.
   */
  private templateKeywordScore(template: HubSpotMarketingEmail, keywords: readonly string[]): number {
    const name = (template.name ?? '').toLowerCase();
    const subject = (template.subject ?? '').toLowerCase();
    return keywords.reduce((score, kw) => {
      const needle = kw.toLowerCase();
      return score + (name.includes(needle) || subject.includes(needle) ? 1 : 0);
    }, 0);
  }

  /**
   * Ensure the email brief is persisted and return its id.
   *
   * Email never persists on the Plan tab, but BOTH the audience build and campaign creation are
   * brief-scoped upstream, so each needs an id. Persisting once and caching it here stops the two
   * actions writing two briefs for the same event.
   *
   * Returns '' when the persist could not produce an id; callers must treat that as a failure
   * rather than proceeding with an empty path segment.
   */
  private async ensureEmailBriefId(brief: CampaignBriefOutput, projectSlug: string): Promise<string> {
    // Join a persist already running rather than starting a second. The cache below is only
    // written once the request RESOLVES, so without this two concurrent email actions both find
    // it empty and both save.
    if (this.emailBriefPersistInFlight !== null) {
      return this.emailBriefPersistInFlight;
    }
    const pending = this.persistEmailBrief(brief, projectSlug);
    this.emailBriefPersistInFlight = pending;
    try {
      return await pending;
    } finally {
      // Cleared whatever the outcome: a failed persist must not wedge every later attempt into
      // returning the same rejected promise.
      //
      // ONLY IF IT IS STILL OURS. A reset clears this field, and an action after it starts a new
      // persist -- so an unconditional clear here lets THIS promise, settling late, wipe the
      // NEWER one and let a third action start a second concurrent save. That is exactly the
      // duplicate the dedup exists to prevent, reached through the guard rather than around it.
      if (this.emailBriefPersistInFlight === pending) {
        this.emailBriefPersistInFlight = null;
      }
    }
  }

  /**
   * The message an email action shows when the save produced no brief id.
   *
   * Prefers the conflict's own copy, which names the actual obstacle and the way out. Falls back
   * to the generic sentence for an ordinary failure, where retrying IS the right advice.
   *
   * The CONSEQUENCE is appended either way. Three callers pass a distinct one -- no audience was
   * built, no copy was generated, the send was not staged -- and an earlier revision dropped it on
   * the conflict branch, so all three rendered the same sentence. That told the operator why the
   * save failed but not which action died with it, which matters most for staging: "not staged" is
   * the part they need in order to know nothing reached HubSpot.
   */
  private emailSaveFailureMessage(consequence: string): string {
    const conflict = this.emailBriefConflict;

    // Taken BEFORE the early return, so a staged promotion can never outlive the render that was
    // supposed to grant it. Reading it after meant a plain non-conflict failure returned without
    // dropping the entry, and a LATER unrelated conflict then applied it -- handing out overwrite
    // permission earned by a refusal the operator saw, against a row a different refusal named.
    const pending = this.pendingEmailOverwrite;
    this.pendingEmailOverwrite = null;

    if (conflict === null) {
      return `The brief could not be saved, ${consequence}`;
    }

    // Grant the escape the message below is about to promise. Doing it HERE rather than at the
    // persist is what keeps the promotion and the warning inseparable: a caller that returns
    // before rendering never reaches this line, so it never hands out permission silently.
    //
    // Two things are re-checked, and each closes a different hole:
    //   - the GENERATION, against the current one rather than the one captured when it was
    //     staged: a reset in between means the entry belongs to a brief the page no longer holds.
    //   - the CONFLICT, against the one being rendered: permission belongs to the refusal that
    //     actually warned the operator, not to whichever refusal happens to render next.
    if (pending !== null && pending.generation === this.emailBriefPersistGeneration && pending.conflict === conflict) {
      this.rememberBriefId(pending.key, { id: pending.id, etag: null, absence: 'overwrite' });
    }
    return this.emailConflictText(conflict, consequence);
  }

  /**
   * The conflict's message plus the consequence, with NO side effect. `emailSaveFailureMessage`
   * renders through it after granting the staged overwrite; the Audience tab's brief banner uses it
   * directly, because nothing has shown the warning at the point that text is recorded.
   */
  /**
   * The two conflict tables, read through `Object.hasOwn` instead of indexed directly.
   *
   * Both are plain object literals, so they inherit `Object.prototype`: a `conflict` of
   * `constructor`, `toString`, `valueOf`, `hasOwnProperty` or `__proto__` resolves to a truthy
   * INHERITED member rather than to `undefined`. The value is not ours -- it is read off a JSON
   * response from the BFF -- and the declared union is a compile-time claim the wire does not
   * honour, so the table has to make the check at runtime. Indexed raw, a `__proto__` conflict put
   * `[object Object]`, or a function's source, into the banner the user reads.
   *
   * Same accessor shape as `redditObjectiveParamsFor` / `metaObjectiveParamsFor`, which #3565 added
   * for exactly this defect on the objective tables in this feature. Falling back to the `unknown`
   * sentence rather than to an empty banner: an unrecognised conflict is an outcome this page
   * cannot classify, which is precisely what that sentence describes.
   */
  private approveConflictMessageFor(conflict: CampaignBriefApproveResult['conflict']): string {
    return conflict !== undefined && Object.hasOwn(this.approveConflictMessages, conflict)
      ? this.approveConflictMessages[conflict]
      : this.approveConflictMessages.unknown;
  }

  /**
   * The save table's accessor. See `approveConflictMessageFor` for why the guard is needed.
   *
   * No `unknown` member to fall back to here -- that table's keys are all real refusals -- so the
   * fallback says only what is true of an unrecognised one: the save did not happen and proceeding
   * again is the retry. Named rather than blank, because this string IS the banner.
   */
  private conflictMessageFor(conflict: NonNullable<CampaignBriefPersistResult['conflict']>): string {
    return Object.hasOwn(this.conflictMessages, conflict)
      ? this.conflictMessages[conflict]
      : 'This brief could not be saved. Proceed again to try saving it once more.';
  }

  private emailConflictText(conflict: NonNullable<CampaignBriefPersistResult['conflict']>, consequence: string): string {
    // Capitalised, because the conflict message is a COMPLETE sentence ending in a period while
    // each consequence is a lowercase clause written to follow a comma. Joining them raw produced
    // "...re-enter the event URL to open it. so no audience was built."
    const [first = '', ...rest] = consequence;
    // The re-select step is appended HERE rather than in `conflictMessages`, which the paid
    // surface shares: a reload resets `selectedEmailTypeId` to the default, so under a non-default
    // stage re-entering the URL finds nothing until the operator picks the type back. That advice
    // is meaningless on paid, which has no type selector.
    const reselect = conflict === 'unowned-brief-exists' ? ' Re-select this email type first.' : '';
    return `${this.conflictMessageFor(conflict)}${reselect} ${first.toUpperCase()}${rest.join('')}`.trimEnd();
  }

  /**
   * What an email persist that produced no usable id means for the Audience tab.
   *
   * `unowned-brief-exists` is told apart from a plain failure because Retry cannot clear it: the
   * same save is refused again for as long as the page has not loaded the existing row.
   */
  private emailBriefOutcome(briefId: string, conflict: CampaignBriefPersistResult['conflict']): AudienceBriefState {
    if (conflict === 'unowned-brief-exists') {
      return 'unopened';
    }
    // A conflict is NOT "saved but unapproved" even when it carries an id: `stale-brief`,
    // `unverified-validator` and `superseded-after-write` can return one with `approved: false`.
    // Reading those as unapproved sent the operator to the Plan tab, and never surfaced the conflict
    // message whose render is what grants the overwrite the retry needs -- so proceeding again hit
    // the same conflict indefinitely.
    if (conflict !== undefined) {
      return 'failed';
    }
    return briefId !== '' ? 'unapproved' : 'failed';
  }

  /** The persist itself, wrapped by `ensureEmailBriefId`'s in-flight dedup. */
  private async persistEmailBrief(brief: CampaignBriefOutput, projectSlug: string): Promise<string> {
    const known = this.emailBriefId();
    if (known !== '') {
      return known;
    }

    // Name the row if this session already owns it. A first-save call sends no `brief_id` and is
    // refused as `unowned-brief-exists` against a row that already exists, so reading the
    // ownership record is what lets a second save REPLACE rather than look like a duplicate
    // create. `knownBriefIds` is the same record the paid save consults.
    //
    // The key is all four identity parts, matching upstream (see `ownershipKey`). It used to be
    // (project, event) alone, which was right while a brief was SHARED across delivery types --
    // and became wrong the moment it was not: one event now holds a paid brief and one per stage
    // of its email series, so a two-part key filed them all under one entry and the last one
    // recorded overwrote its siblings' ids.
    // `null` when the brief has no event slug -- there is no row to own, so this falls through to
    // a plain first save exactly as before.
    const ownershipKey = this.ownershipKey(projectSlug, brief);
    const owned = ownershipKey === null ? null : (this.knownBriefIds.get(ownershipKey) ?? null);
    // Captured BEFORE the await, compared after: the only thing that can tell a response
    // belonging to this brief from one belonging to a brief the page has since dropped.
    const generation = this.emailBriefPersistGeneration;
    const persisted = await firstValueFrom(
      this.campaignService.persistBrief(brief, projectSlug, owned?.id ?? null, owned?.etag ?? null, owned?.absence === 'overwrite')
    );
    const briefId = persisted.briefId ?? '';
    // Keyed on the RETURN PATH, not on whether the server sent an id back.
    //
    // `stale-brief` and `unverified-validator` both return a NON-EMPTY briefId with
    // `approved: false`, so testing `briefId === ''` dropped exactly those two: this method still
    // returns `''` for them (the approval gate below refuses the id), and the operator was then
    // shown the generic "Try again" copy for a refusal that retrying alone cannot clear. That is
    // the gap this field exists to close.
    //
    // Recorded provisionally here so a refusal explains itself, and cleared only on the ONE path
    // that actually succeeds -- see the `return briefId` branches below.
    //
    // GENERATION-GUARDED, like every other write on this path. `emailBriefConflict` is single
    // shared state, not per-request: a stage change nulls `emailBriefPersistInFlight` so a newer
    // persist can start, and the abandoned one then resolves and writes ITS outcome over the
    // current send's. The operator sees a generic retry banner for a refusal that belongs to a
    // send they have moved off, and `emailSaveFailureMessage` drops a pending overwrite because
    // the conflict it matches against was already wiped.
    if (generation === this.emailBriefPersistGeneration) {
      this.emailBriefConflict = persisted.conflict ?? null;
    }
    // Grant the escape the message promises, exactly as the paid path does (see the
    // `stale-brief` / `unverified-validator` / `superseded-after-write` promotion below).
    //
    // Recording the conflict makes the refusal EXPLAIN itself; it does not make the next attempt
    // able to succeed. The ownership entry still holds the validator that was just refused, so
    // every retry re-sends it and is refused identically -- while the banner tells the operator
    // that trying again will work. That dead end was fixed once on the paid surface and was
    // reintroduced here by adding the refusal without its escape.
    //
    // Generation-scoped: a reset while this was on the wire means the entry belongs to a brief
    // the page no longer holds, and promoting it would license an overwrite of a row this session
    // has abandoned.
    //
    // STAGED here, APPLIED by `emailSaveFailureMessage`. The promotion's whole justification is
    // that the operator has been warned, so it must not outrun the warning. A same-stage type
    // change bumps `emailCopyGeneration` without bumping `emailBriefPersistGeneration`, so an
    // in-flight persist stays current by its own generation while its caller has already returned
    // early and rendered no banner -- promoting there would hand out overwrite permission for a
    // refusal nobody was told about. The paid path avoids this by promoting after the check that
    // gates its banner; staging the intent is the same ordering expressed through the one function
    // that every email conflict message goes through.
    if (
      ownershipKey !== null &&
      generation === this.emailBriefPersistGeneration &&
      (persisted.conflict === 'stale-brief' || persisted.conflict === 'unverified-validator' || persisted.conflict === 'superseded-after-write')
    ) {
      // `superseded-after-write` records the row it just wrote when the server named one: it is
      // the id the next save must address, and without it that save creates a second brief for an
      // event that already has one. The other two keep the id they already own.
      const owned = this.knownBriefIds.get(ownershipKey);
      const supersededId = persisted.conflict === 'superseded-after-write' ? briefId : '';
      const id = supersededId !== '' ? supersededId : (owned?.id ?? '');
      if (id !== '') {
        this.pendingEmailOverwrite = { key: ownershipKey, id, generation, conflict: persisted.conflict };
      }
    }
    // An id is not enough: campaign-service gates `build-audience` AND campaign creation on the
    // brief having reached `approved`, and `saveBrief` deliberately returns an id with
    // `approved: false` when the approve step failed. Caching that id would make every downstream
    // call fail against a brief this session believes is ready -- and because the cache
    // short-circuits, a retry would never re-attempt the approval that is actually missing.
    if (briefId !== '' && persisted.approved) {
      // A reset while this was on the wire means the id belongs to a brief the page no longer
      // holds. Returning it is fine -- the caller that started this persist asked for it -- but
      // writing it into the SHARED cache is what strands the next action on the abandoned brief.
      if (generation !== this.emailBriefPersistGeneration) {
        // NOT cleared here. An earlier revision did, reasoning that a successful persist should
        // not leave a conflict behind -- true of its OWN send, but this branch is the one where
        // the page has moved on, so the token being cleared belongs to a DIFFERENT send. The
        // caller that started this persist still receives its id; it simply no longer speaks for
        // the state on screen.
        return briefId;
      }
      this.emailBriefConflict = null;
      this.emailBriefSaveOutcome.set('none');
      this.emailBriefSaveMessage.set('');
      this.emailBriefId.set(briefId);
      // Re-read the brief's audience whenever an id lands with none known. A reset (re-proceeding
      // from Plan) clears `emailAudience` while this resolves the SAME brief through the ownership
      // cache -- and only a restore used to read it back, so compose reopened over a brief that
      // already had a master. The read also gates writes while it is in flight.
      if (this.emailAudience() === null && !this.emailAudienceReadPending()) {
        void this.restoreEmailAudience(projectSlug, briefId);
      }
      // Record OWNERSHIP too, not just the id. `emailBriefId` is cleared by
      // `resetEmailBriefDerivedState`, so caching only there meant the next save after a Proceed
      // consulted an empty `knownBriefIds`, found no owned row, and CREATED a second brief for a
      // (project, event) that already had one — while the paid path, which reads the same cache,
      // went on addressing the first. Two rows for one event, each believed to be the only one.
      //
      // Same shape the paid save writes: a null etag is UNKNOWN rather than permission, so the
      // overwrite licence is granted only where the write returned no validator at all.
      if (ownershipKey !== null) {
        const validator = persisted.etag ?? null;
        this.rememberBriefId(ownershipKey, {
          id: briefId,
          etag: validator,
          ...(validator === null ? { absence: 'overwrite' as const } : {}),
        });
      }
      return briefId;
    }
    // Recorded for the Audience tab, which otherwise cannot tell "saved but not approved" from a
    // failed save -- both return ''. Generation-guarded like every other write on this path.
    if (generation === this.emailBriefPersistGeneration) {
      this.emailBriefSaveOutcome.set(this.emailBriefOutcome(briefId, persisted.conflict));
      // The conflict's own recovery, rendered on the Audience tab. Text only: the staged overwrite
      // is NOT granted here, because nothing has shown the warning yet. `onRetryEmailBrief` grants
      // it, from the Retry the operator clicks beside this message. `unowned-brief-exists` has its
      // own fixed copy on the tab.
      this.emailBriefSaveMessage.set(
        persisted.conflict !== undefined && persisted.conflict !== 'unowned-brief-exists'
          ? this.emailConflictText(persisted.conflict, 'so no lists can be attached yet. Use Retry at the top of this tab.')
          : ''
      );
    }
    return '';
  }

  /**
   * The incoming brief with the operator's current callouts, sitelinks and structured snippets
   * (#6737) in place of the ones it was generated with — the narrow exception to the draft clear in {@link onProceedToImplementation}.
   *
   * Only these three fields are carried, and only when the incoming brief still holds the lists the
   * edits were typed over: every other field the draft holds IS reproduced by the brief that
   * replaces it, so carrying those would be the stale-edit bug the clear exists to prevent. Refine
   * for the same event hands back the same extension lists the operator has since edited, so
   * without this the generator's originals silently overwrite their work and the only clue is the
   * editor's contents changing.
   *
   * Two guards, answering two different questions, and the second is the one that matters here.
   * `eventSlug` asks whether the draft belongs to this EVENT — the same check `applyDraft` applies
   * one level down. {@link generatorExtensions} asks whether it belongs to this GENERATION, which
   * the slug cannot: New Brief re-arms Generate without leaving the event, and the Planning tab's
   * own template reaches `reset()` from both its Cancel and its New Brief controls. Without the
   * second guard a re-generated brief opened on the previous generation's extensions and
   * `persistBrief` stored them. Each field is gated independently (the shared
   * `carriesBriefExtensionEdits`), so a brief that regenerates one list and preserves another keeps
   * the carry wherever it is still valid.
   *
   * It rides on the brief rather than on a surviving partial draft because
   * {@link CampaignImplementationDraft} declares most of its members REQUIRED, so an
   * extensions-only draft is not expressible — and `applyDraft` patches its form block
   * unconditionally, so a hypothetical partial one would write `undefined` over the seeded event
   * identity. One substituted brief needs neither.
   *
   * The same object is handed to the child and to `persistBrief`, so what the editor opens on and
   * what the row stores cannot diverge. The restore path is excluded by its caller for exactly that
   * reason: it writes nothing, so substituting there would show values no stored row holds.
   *
   * An empty list is carried as `[]`, not dropped. On {@link CampaignBriefOutput} `[]` CLEARS the
   * editor while absent leaves it untouched, so `[]` is the only value that preserves "the operator
   * removed every entry" — and the polarity is safe to rely on here because this draft was built by
   * `buildDraft` in this same session, which always emits all three fields as arrays. (The opposite rule
   * on the draft itself — absent and empty agree — is about drafts persisted before the fields
   * existed, which this in-memory signal can never hold.)
   *
   * The one case an empty list is NOT written is the brief that carries no list of its own, and
   * that exception exists precisely BECAUSE `buildDraft` always emits arrays: a brief generated
   * before this feature, or for a platform set that produces no extensions, would otherwise come
   * back from a second Proceed carrying `googleCallouts: []` it never had — a field added to the
   * persisted row to record a clearance of a list that was never there. Absent and empty-draft
   * agree only here, where both mean "no extensions were ever in play".
   */
  private briefWithCarriedExtensions(brief: CampaignBriefOutput): CampaignBriefOutput {
    const draft = this.implementationDraft();
    // The same guard `applyDraft` applies one level down: a draft belongs to the event it was typed
    // against, and the brief on screen may be for a different one.
    if (!draft || draft.eventSlug !== brief.eventDetails.slug) return brief;

    // No baseline means no brief has been handed over under this reset, so there is nothing the
    // draft could have been typed over here. Fail closed.
    const generated = this.generatorExtensions;
    if (!generated) return brief;

    const callouts = draft.googleCallouts;
    const sitelinks = draft.googleSitelinks;
    const snippets = draft.googleStructuredSnippets;
    const carryCallouts = carriesBriefExtensionEdits(brief.googleCallouts, generated.googleCallouts, callouts, (a, b) => this.sameCallouts(a, b));
    const carrySitelinks = carriesBriefExtensionEdits(brief.googleSitelinks, generated.googleSitelinks, sitelinks, (a, b) => this.sameSitelinks(a, b));
    // Snippets (#6737) on the same rule. A brief often drafts none, and then absent matches absent: snippets the
    // operator typed by hand carry onto a later brief that drafted none either, where before #6737 the clear dropped
    // them — the rule callouts and sitelinks already followed for a brief without either list.
    const carrySnippets = carriesBriefExtensionEdits(
      brief.googleStructuredSnippets,
      generated.googleStructuredSnippets,
      snippets,
      sameGoogleStructuredSnippets
    );
    if (!carryCallouts && !carrySitelinks && !carrySnippets) return brief;

    return {
      ...brief,
      ...(carryCallouts && callouts ? { googleCallouts: [...callouts] } : {}),
      ...(carrySitelinks && sitelinks ? { googleSitelinks: sitelinks.map((s) => ({ ...s })) } : {}),
      ...(carrySnippets && snippets ? { googleStructuredSnippets: snippets.map((s) => ({ ...s, values: [...s.values] })) } : {}),
    };
  }

  /**
   * Are these the same callout list?
   *
   * Absent and empty are DIFFERENT here, deliberately. Everywhere else in the carry they are
   * reconciled, because there they mean "no extensions were ever in play"; this comparison is
   * asking a narrower question — is the incoming list the same text the baseline recorded — and a
   * brief that lost its list entirely has not kept it. Order is part of the answer: the operator
   * edits positionally, so a reordered list is one their edits no longer line up with.
   */
  private sameCallouts(a: string[] | undefined, b: string[] | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.length === b.length && a.every((value, index) => value === b[index]);
  }

  /**
   * Are these the same sitelink list?
   *
   * Compared field by field rather than by serializing: `JSON.stringify` would make two equal
   * sitelinks differ on key order alone, and an optional field present as `undefined` on one side
   * and absent on the other would serialize differently while meaning the same thing. Both sides
   * of this comparison come from a generator response, so the fields are the four the interface
   * declares — a fifth added later belongs in this list, and until it is, a change confined to it
   * reads as "unchanged" and carries edits it should not.
   */
  private sameSitelinks(a: CampaignSitelink[] | undefined, b: CampaignSitelink[] | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return (
      a.length === b.length &&
      a.every((sitelink, index) => {
        const other = b[index];
        return (
          sitelink.text === other.text &&
          sitelink.finalUrl === other.finalUrl &&
          sitelink.description1 === other.description1 &&
          sitelink.description2 === other.description2
        );
      })
    );
  }

  /**
   * Save the approved brief in the background.
   *
   * Deliberately NOT awaited before the tab switch above: gating the handoff on a network call
   * would trade a working flow for a spinner, and a campaign-service outage would strand the user
   * on the Planning tab with an approved brief and nowhere to take it.
   *
   * The old justification — "nothing in the Implementation tab needs a brief id yet, campaign
   * creation still runs through the vendor-direct path" — is FALSE as of the creation cutover.
   * With the flags on, the create posts to `/briefs/{brief_id}/campaigns` and is terminally
   * refused without that id. The handoff is still not awaited, for the reason above, but the
   * consequence changed: the tab can now be reached before the id exists, so
   * `briefSaveInFlight` disables Create until this save settles. Do not remove that gate on the
   * strength of the sentence this paragraph replaced.
   *
   * `firstValueFrom` rather than `takeUntilDestroyed`: the request must finish and record its
   * outcome even if the user navigates away mid-flight, and one `HttpClient` POST completes on
   * its own. Tearing it down on destroy would abort a save the user was told was in progress.
   *
   * Chained onto `persistChain` so a session's saves run STRICTLY ONE AT A TIME, which is the
   * only place this concurrency can be fixed. `selectTab` is not gated on the save, so the user
   * can return to Planning and proceed again while the first request is open; run both at once
   * and each finds no brief, each POSTs, and one hits the partial unique index on
   * `(project_id, event_slug)`. The server cannot resolve that collision for us — the request
   * that collided is whichever POST arrived second, which is not necessarily the one that
   * started second, so retrying it as a replace would sometimes overwrite a NEWER brief that had
   * already reported success. Serialising here makes the ordering knowable: the second save's
   * find sees the first save's brief and takes the ordinary replace path, so the last Proceed
   * wins, every time.
   *
   * The chain is per-component and never awaited by the caller, so this stays background work.
   * `.catch()` on each link keeps one failed save from poisoning the chain for the next.
   */
  private persistBrief(brief: CampaignBriefOutput, mode: 'merge' | 'replace' = 'merge', confirmed: readonly CampaignPlatform[] = []): void {
    const generation = ++this.briefPersistenceGeneration;
    // NOT incremented — a save does not discard what the page owns. Captured so the response can
    // tell "nothing was discarded during this request" from "a sibling save queued behind it".
    const ownershipAtSend = this.ownershipGeneration;
    // Read now, not when the chain reaches this link: the foundation selected when the user hit
    // Proceed is the one the brief belongs to. A switch while the save is queued bumps the
    // generation and discards the outcome anyway.
    const projectSlug = this.projectContextService.activeContext()?.slug ?? '';

    // Snapshotted for the SAME reason, and here the reason is sharper. A known brief id is the
    // proof that THIS brief came out of storage. Read inside the queued callback instead, a
    // restore landing between Proceed and execution would attach the restored brief's id to a
    // GENERATED brief — handing it ownership of a row it has never seen and inverting the guard
    // into a licence to overwrite, which is precisely what LFXV2-3200 exists to prevent.
    //
    // Only an id issued under THIS foundation is ours to replay; one from another foundation
    // names a row in a different project and would be refused there.
    // The KEY is captured here — it identifies the brief the user hit Proceed on, and reading it
    // later would key this save by whatever is on screen when the queue reaches it.
    //
    // The LOOKUP is deliberately not. Saves are serialized, so this one may sit behind another
    // save of the same event; resolving ownership now would capture null while the predecessor is
    // still in flight, and the queued request would then find the row that predecessor created
    // and be refused as unowned — telling a user their own brief belongs to someone else. It is
    // resolved when this queue item actually begins, below.
    const ownershipKey = this.ownershipKey(projectSlug, brief);
    // Snapshot the ownership EPOCH too. The lookup below is deliberately late so a queued save can
    // pick up an id its predecessor created — but a RESTORE also writes to `knownBriefIds` for the
    // same event, and that is a different source entirely. Without this, a generated brief sitting
    // in the queue would inherit the id of a row it never loaded and silently replace its content.
    //
    // The comment below justifies the late read by the key being `(project, event)`. That covers a
    // different EVENT; it does not cover the same event being restored while this save waits.
    const ownershipEpochAtSend = ownershipKey === null ? 0 : (this.ownershipEpochs.get(ownershipKey) ?? 0);

    // Only once persistence is KNOWN to be on. The flag lives on the server, so the first save
    // of a session cannot know its state until the response arrives — and showing "Saving this
    // brief…" in the meantime would put a persistence banner in front of every user in every
    // environment where the cutover is still dark — no longer the chart default since #1881, but
    // still the state of any override or un-rolled deployment. The cost is
    // that the first save shows no in-flight banner, only its outcome; every later one in the
    // same session shows both.
    if (this.briefPersistenceEnabled()) {
      this.briefPersistence.set({ status: 'saving', briefId: null, message: null, approved: false });
    } else {
      // Clear rather than leave whatever was there. The flag being unknown is the FIRST save of a
      // session — but a first save that FAILED leaves an error banner and does not flip the flag,
      // so the next Proceed took this branch with that banner still on screen and showed the
      // previous brief's failure over the new save until its own request finished.
      //
      // Idle, not `saving`: the reason this branch shows no in-flight banner is unchanged — with
      // the cutover dark, a spinner would appear for every user in an environment where nothing is
      // being saved at all. No longer the chart default since #1881, but still the state of any
      // override or un-rolled deployment.
      this.briefPersistence.set(this.idlePersistence);
    }

    // Set for BOTH branches, unlike the banner above. Whether a save is running has nothing to do
    // with whether we have decided to show a spinner for it.
    //
    // A COUNTER, not a boolean, because saves queue. Both `set(true)` calls run synchronously at
    // enqueue time, but each save appends its own clear to the chain — so with two saves queued,
    // A's clear lands between A finishing and B starting, and B never re-asserts. The flag went
    // false while a save was still pending, which is exactly the window this guard exists to
    // close. The count is decremented in the chain, so it only reaches zero when the queue drains.
    this.pendingBriefSaves += 1;
    this.briefSaveInFlight.set(true);

    this.persistChain = this.persistChain.then(async () => {
      // An approval for THIS row rewrites the validator below, and does it outside the save queue
      // — `approveRestoredBrief` is not enqueued, because queueing an approval behind an unrelated
      // save is what the queue's own docblock argues against. So the one ordering that matters is
      // taken here instead: read the validator only once any approval for this exact key has
      // settled, or this save sends the pre-approval ETag and earns a 412 nobody caused.
      //
      // Swallowed because a FAILED approval is not this save's problem: the approve arm has
      // already reported it, and the recorded validator is then simply unchanged.
      if (ownershipKey !== null) {
        await this.pendingApprovals.get(ownershipKey)?.catch(() => undefined);
      }
      // Resolved as this item starts, so a predecessor's created id is already recorded. Safe to
      // read late because it is keyed by `(project, event)`: only a save of THIS event can have
      // filed it, whatever else happened while this one waited.
      // Refuse an id that arrived from a RESTORE after this save was enqueued. A predecessor
      // save's id is fine — that is the case the late read exists for — but a restore means the
      // user loaded a different brief for this event, and this payload never saw it.
      const known =
        ownershipKey === null || (this.ownershipEpochs.get(ownershipKey) ?? 0) !== ownershipEpochAtSend ? null : (this.knownBriefIds.get(ownershipKey) ?? null);
      // `allowFallback` says the caller has no validator BY CHOICE — see `knownBriefIds` for the
      // reasons that earn `absence: 'overwrite'`. Without it, an absent validator means
      // "unknown", and the server refuses rather than substituting one it read itself.
      // Every Proceed merges into the event's one paid brief (#7313): its platforms are added, a saved one is never
      // removed, and only Replace saved brief writes over the whole row (`briefSaveMergeRequest`). A brief the Plan tab
      // combined with the saved one sends only the sections it adds, with their edits, whoever owns the row, so the saved
      // sections are never offered back as new nor written back from the loader's reading (`briefSaveBody`).
      const merge = mode === 'merge' ? briefSaveMergeRequest(brief, known, confirmed) : null;
      const body = briefSaveBody(brief, merge);
      return firstValueFrom(
        this.campaignService.persistBrief(body, projectSlug, known?.id ?? null, known?.etag ?? null, known?.absence === 'overwrite', merge)
      ).then(
        (result) => {
          // A merge that wrote returns the row as it now is (`CampaignBriefPersistResult.mergedBrief`), adopted only while
          // this save's brief is still the one on Implement. Ownership is recorded either way below: the row was written,
          // and a superseded brief is never saved again, so no stale view of the other platforms is sent as the owner's.
          const adopted = briefAfterSave(brief, result, merge === null ? body : undefined);
          const adoptable = adopted === brief || (generation === this.briefPersistenceGeneration && this.briefOutput() === brief);
          // Latched BEFORE the generation check, unlike everything below it. The check exists to
          // stop a superseded save writing brief-specific state — a `saved` status and a
          // `briefId` — over a brief the page no longer holds. `enabled` is not brief-specific:
          // it is a fact about the deployment, equally true for the brief that was discarded and
          // the one on screen now. Dropping it with the rest would mean a session whose first
          // save happened to resolve after a program switch never learns the cutover is on, and
          // withholds the in-flight banner for the rest of its life.
          //
          // Latched, never cleared, and that direction is the point. During a rollout the two
          // answers come from different replicas, so an `enabled: false` proves only that ONE
          // handler had the flag dark — and a superseded response saying so is the stalest
          // evidence available. Letting it win would put the session back to withholding the
          // banner for good. The reverse mistake costs a `saving` banner on a save that turns
          // out to be a no-op, which is the flicker this latch exists to bound, not to prevent.
          if (result.enabled) {
            this.briefPersistenceEnabled.set(true);
          }

          // Recorded BEFORE the generation check, and deliberately so — the two answer different
          // questions and this round is the third attempt to make one of them serve both.
          //
          // The generation check asks "is this response still worth SHOWING?". Ownership asks
          // "which row does this session hold?", and the answer does not expire because the user
          // navigated. The row exists either way.
          //
          // Both earlier placements were right about one hazard and wrong about the other. Before
          // the check with a bare scalar, a late response re-assigned ownership after
          // `resetToPlanning` had cleared it, so the NEXT brief — a different event — inherited
          // the previous one's row. Moving it after the check fixed that and lost the row a
          // superseded save had created: the next Proceed for the SAME event captured null, found
          // that row and was refused as unowned, telling a user their own brief was someone
          // else's. A comment here once claimed that refusal was "the correct answer"; it is not,
          // it is the bug.
          //
          // Two things make recording here correct. The KEY is `(project, event)` — the server's
          // own identity for a brief — so a late response files its id under the event it
          // actually saved and cannot reach a different event's brief. And the guard is
          // `ownershipGeneration`, which only a DISCARD bumps, so a save superseded by a queued
          // sibling still records while one superseded by a reset does not.
          //
          // Only on a real write — with ONE exception, and the exception is the point. For
          // `unowned-brief-exists` and `stale-brief` the returned id names the row that BLOCKED
          // this save, and adopting it would hand this session ownership of exactly the brief it
          // was told it does not own.
          //
          // `superseded-after-write` is the opposite: that conflict means the write COMMITTED and
          // only its approval was refused, so the id is the row THIS request created. Excluding
          // it lost that id, and with no read path in this phase the next Proceed sent no
          // `brief_id`, found the row, and was permanently refused as unowned — the same
          // stranding the create reconciliation exists to prevent, reached by a different door.
          const wroteTheRow = result.conflict === undefined || result.conflict === 'superseded-after-write';
          if (ownershipAtSend === this.ownershipGeneration && result.enabled && wroteTheRow && result.briefId !== '' && ownershipKey !== null) {
            // The ETag goes with the id: it is this caller's LAST-SEEN version, and sending it
            // on the next save is what makes the If-Match a real precondition rather than a
            // header the save re-derives from its own read.
            // A null etag here is UNKNOWN, not permission: the write returned no validator, or
            // its approval outcome was indeterminate. The next save must not silently fall back
            // to a freshly read one on the strength of it.
            // `approved` is recorded here because this result is where the session LEARNS it: the
            // write and its approval were one call, and `result.approved` is that call's answer
            // for this exact row. A later restore reads it back rather than trusting the offer
            // Planning cached before this save ran.
            this.rememberBriefId(ownershipKey, {
              id: result.briefId,
              etag: result.etag,
              approved: result.approved,
              // This write replaced the stored bytes, so the content stamp must outrank every
              // offer Planning read BEFORE it — including one dispatched under the very token this
              // record is about to take, which is the equality case a plain default would miss.
              contentChanged: true,
              ...(result.etag === null ? { absence: 'unknown' as const } : {}),
            });
          }

          if (generation !== this.briefPersistenceGeneration) return;
          if (adopted !== brief && adoptable) {
            // Implement reseeds from it and re-applies its draft over it, so the operator's edits stay (#7313). Platforms
            // the merged brief adds (the saved brief's other sections after a save-over) and the budget split are taken
            // from the reseed instead; a copy block someone saved in between for a platform on screen drops the draft.
            this.implementationDraft.update((draft) => implementationDraftForAdoption(draft, brief, adopted));
            this.briefOutput.set(adopted);
          }
          // The row now holds exactly the bytes on Implement (Replace saved brief included), so the
          // epoch an earlier read or replace bumped no longer means "newer than Implement" (#4983).
          if (result.enabled && wroteTheRow && ownershipKey !== null && this.briefOutput() === adopted) {
            this.briefOutputEpoch = this.ownershipEpochs.get(ownershipKey) ?? 0;
          }
          if (!result.enabled) {
            this.briefPersistence.set(this.idlePersistence);
            return;
          }
          // A REFUSED save is not a save. `conflict` arrives with `enabled: true` — the flag is
          // on, the request was served — so keying the banner on `enabled` alone would render
          // "Brief saved." over work that was never written, which is the one thing this banner
          // must never say. It carries `error` rather than a new state: the user's position is
          // exactly that of a failed save, and the remedy is the same.
          if (result.conflict !== undefined) {
            // The two conflicts are different situations and must not share a sentence. Both mean
            // "not written", but `unowned-brief-exists` says this session may not replace that
            // brief at all, while `stale-brief` says it may — someone else just got there first.
            //
            // DROP the stale validator, but only HERE — after the generation check, i.e. only on
            // the path that actually shows the warning. Clearing it is not neutral bookkeeping
            // like recording one: it LICENSES the next save to overwrite, because with no
            // last-seen validator the server falls back to its own fresh read and the precondition
            // stops protecting anyone.
            //
            // An earlier round put this beside the record site, before the check, reasoning that
            // both answer "what does this session hold?". That was wrong. A record is a fact about
            // a write that happened; a clear is permission for a write that has not. If save A is
            // refused with a 412 while save B is already queued, clearing early suppresses A's
            // warning as superseded AND hands B a clean slate — B then overwrites the competing
            // writer with nobody ever told. The permission must not outrun the warning that earns
            // it.
            //
            // The cost is the dead end this clear exists to prevent, in exactly the superseded
            // case: A's validator survives, so a retry re-sends it and fails again. That is the
            // correct trade — a repeated refusal is recoverable and visible, a silent overwrite of
            // someone else's work is neither. The next save the user actually sees refused clears
            // it and gets through.
            // `unverified-validator` promotes to `'overwrite'` for the same reason `stale-brief`
            // does: the user has now BEEN WARNED. That is the whole content of the distinction —
            // an unknown validator is only dangerous while nobody has been told, and the banner
            // has just told them. Without this the refusal is permanent: every retry re-sends the
            // same `'unknown'` marker and is refused identically, while the banner says trying
            // again will work. That is the dead end this file already had to fix once for
            // `stale-brief`, reappearing because a refusal was added without its escape.
            // `superseded-after-write` joins the two above, and it did not always need to. Its
            // message reports a state rather than promising a retry, so it looked like a conflict
            // with nothing to escape from — but a later change made that path RECORD ownership
            // with `absence: 'unknown'`, and an unknown validator refuses the next save. So the
            // user is warned, told their write may have been overtaken, and then silently blocked
            // once when they act on it. The two changes were each fine and wrong together.
            if (
              (result.conflict === 'stale-brief' || result.conflict === 'unverified-validator' || result.conflict === 'superseded-after-write') &&
              ownershipKey !== null
            ) {
              const owned = this.knownBriefIds.get(ownershipKey);
              if (owned !== undefined) {
                // EXPLICIT: the user has just been shown the stale-brief warning. The next save
                // may take the freshly read validator, which is what proceeding means.
                //
                // `approved` is REBUILT AWAY, not spread through. An earlier revision spread the
                // record to preserve it, reasoning that a conflict leaves the row untouched — and
                // that reasoning is wrong for two of these three conflicts. `stale-brief` means
                // another writer's PUT landed, and campaign-service's replace resets the row to
                // `status='draft', approved_by=NULL`; `superseded-after-write` means OUR write
                // landed and did exactly the same before being overtaken. In both the stored row
                // is a draft, and a recorded `approved: true` is now a claim about a row that no
                // longer exists. Carrying it forward makes the next restore hand
                // `onProceedToImplementation` an `approved` it never verified, which skips
                // `approveRestoredBrief` and enables Create Campaign against a draft — #3801
                // through a second door.
                //
                // `unverified-validator` is a pure local refusal with no write, so its recorded
                // flag is merely unchanged rather than falsified. It drops the flag anyway: the
                // bump below re-reads the row, so the next restore gets the server's own answer
                // instead of this session's, and the worst case is one redundant approve POST
                // that the version gate makes harmless. One rule for all three beats a per-
                // conflict branch whose correctness depends on upstream SQL staying as it is.
                //
                // `contentChanged` carries that same one-rule-for-all-three. Two of them MOVED THE
                // BYTES — `stale-brief` means another writer's PUT landed, `superseded-after-write`
                // means ours did — so the offer Planning cached beforehand describes content the
                // row no longer holds, and it may carry the very token this record takes, which is
                // the equality a plain content stamp would wave through. `unverified-validator`
                // wrote nothing and is stamped forward anyway, erring the same direction the
                // paragraph above already accepts: it can only cost one re-read of a row this
                // session just refused to write, and never carries a false approval.
                this.rememberBriefId(ownershipKey, { id: owned.id, etag: null, absence: 'overwrite', contentChanged: true });
              }
            }
            // Planning is visibility-toggled, not destroyed, so its lookup cache outlives this
            // conflict and still holds the pair that LOST. Dropping `approved` above only stops
            // this session asserting a stale truth — it falls back on the offer, which is stale in
            // the same way and by the same event. Bump here so the offer is re-read from the row
            // that actually moved; the success path at the end of this method does the same thing
            // for the same reason. The lookup is a GET against a row the user is looking at, and
            // `applySavedBrief` writes only the Restore offer — never the generated plan on
            // screen — so re-reading cannot disturb work in progress.
            this.savedBriefRefreshToken.update((token) => token + 1);
            // The capabilities still answer (#7301): without a brief id the read a landed save makes never runs, and
            // every capability-gated control (the Reddit image URL among them) stayed hidden while the user decided.
            if (readsCapabilitiesAfterRefusedSave(result.conflict)) this.loadCreateCapabilitiesAlone();
            this.briefPersistence.set({
              status: 'error',
              briefId: result.briefId,
              // The paid wording for `unowned-brief-exists` names the two buttons the Implement tab
              // shows right under it, Open to edit and Replace saved brief (#4983).
              message: result.conflict === 'unowned-brief-exists' ? CAMPAIGN_PAID_UNOWNED_BRIEF_MESSAGE : this.conflictMessageFor(result.conflict),
              approved: false,
              conflict: result.conflict,
              // Rule 4 (#7313): the sections the Implementation tab offers to save over after a confirm.
              ...(result.conflict === 'platform-exists' && result.conflictPlatforms?.length
                ? { conflictPlatforms: briefSaveOverPlatforms(confirmed, result.conflictPlatforms) }
                : {}),
            });
            return;
          }
          // `saved` is about DURABILITY, and it is honestly earned here — the write landed. But
          // `approved` is a second, separate call, and `saveBrief` reports `approved: false` for a
          // rejected approval, an indeterminate one, or a missing write ETag. Such a row is
          // durable and unusable: campaign creation and audience building both gate on `approved`.
          //
          // Dropping the flag made this session say only "Brief saved." for exactly the row the
          // LOAD path warns about on the next visit — the same defect, one reload apart. Carried
          // as a `message` on the SAVED state rather than a new status or an `error`: describing a
          // durable write as failed would be its own lie, and the banner already renders a message
          // in this state.
          //
          // The capability read needs a brief id, and THIS is where a first create gets one: the
          // Implementation tab opened before the persist resolved, so the entry-time attempt
          // guarded itself out. Without this the create path never learns the capability.
          this.loadCreateCapabilitiesFor(result.briefId, true);
          // The row on the server is now different from whatever Planning last looked up — it may
          // not even have existed then. Reached only past the conflict and `!enabled` returns
          // above, so it fires exactly when a write actually landed.
          this.savedBriefRefreshToken.update((token) => token + 1);

          this.briefPersistence.set({
            status: 'saved',
            briefId: result.briefId,
            approved: result.approved,
            message: result.approved
              ? null
              : // Names the one action that actually approves a stored brief. It used to say "ask an
                // administrator to approve the stored brief", which described nothing the product
                // could do; the restore now approves the row it hands over.
                //
                // It no longer says to RE-ENTER the event URL, because that instruction could not
                // be followed: `onUrlInput` emits nothing for an unchanged URL and nothing at all
                // for an empty one, so retyping the same address was dropped and no Restore button
                // ever appeared. The save above bumps `savedBriefRefreshToken` instead, which
                // re-runs Planning's lookup against the row this save just created — so the offer
                // is simply there when the user arrives.
                //
                // It names "New Brief" because the offer is not on the screen the user lands on.
                // Proceeding to Implement leaves Planning on its `review` step, and the restore
                // offer renders only under `@if (step() === 'input')` -- so "go back and restore"
                // would send the user to a tab with no Restore button anywhere on it. "New Brief"
                // (`planning-new-brief-btn`) calls `reset()`, which returns to the input step and
                // deliberately keeps the saved-brief offer rather than clearing it with everything
                // else, which is precisely what makes it the step that reveals Restore.
                'This brief was saved but not approved, so campaigns cannot be created from it yet. Go back to Planning, select New Brief, then restore the saved brief to approve it.',
          });
        },
        // The message is intentionally about DURABILITY, not about the HTTP call: what the user
        // needs to know is that the work in front of them is not saved, and that continuing is
        // fine. Rendering the upstream error text here would say "412 Precondition Failed" to
        // someone who has no way to act on it.
        //
        // Shown even when the flag state is still unknown, unlike the `saving` banner above, and
        // the asymmetry is on purpose. A failed request tells us nothing about the flag — but the
        // sentence is true in both worlds: with the cutover dark the brief is not durable either,
        // which is exactly what it says. Suppressing it until the state is known would instead
        // swallow the very first failure of a live cutover, silently.
        //
        // Rejections are absorbed here rather than propagating, so one failed save cannot leave
        // the chain in a rejected state and take every later save down with it.
        () => {
          if (generation !== this.briefPersistenceGeneration) return;
          this.briefPersistence.set({
            status: 'error',
            briefId: null,
            message: 'This brief could not be saved — it will be lost if you reload. You can continue setting up the campaign.',
            approved: false,
          });
        }
      );
    });

    // TERMINAL catch, and the reason it is here rather than only on the request. The two-argument
    // `.then(onFulfilled, onRejected)` above handles a rejected REQUEST, but a throw inside the
    // success handler — a mapping bug, an unexpected shape — rejects `persistChain` itself. The
    // chain is the queue, so a rejected chain means every later Proceed in the session silently
    // never sends a request at all: no banner, no error, just nothing saved.
    //
    // The doc comment above claimed each link had a `.catch()`. It did not; there were zero in
    // this file. Swallowing here restores the property that comment described — one failed save
    // cannot poison the queue for the next.
    this.persistChain = this.persistChain.catch(() => {
      // Absorbing the rejection keeps the queue alive; it must not also leave the USER on a
      // spinner. A throw in the success handler skips both `.then` arms, so nothing else ever
      // clears `saving` — the banner reads "Saving this brief…" for the rest of the session while
      // the brief is not durable, which is the one state this banner must never show falsely.
      //
      // Generation-gated like the two arms above: a throw belonging to a superseded brief must
      // not stamp an error over whatever owns the signal now.
      if (generation === this.briefPersistenceGeneration) {
        this.briefPersistence.set({
          status: 'error',
          briefId: null,
          message: 'This brief could not be saved — it will be lost if you reload. You can continue setting up the campaign.',
          approved: false,
        });
      }
    });

    // Cleared AFTER the terminal catch, so it runs on every outcome — success, refusal and throw
    // alike. Putting it in the success arm would leave the flag stuck on after a failure, which
    // disables Create for the rest of the session.
    //
    // NOT generation-gated, unlike the banner writes above. This says "no save is running", and
    // that is true of the whole component once the chain drains — gating it on generation would
    // leave the flag set forever whenever a superseded save is the last to finish.
    //
    // Decrement-and-test, so a save queued behind this one keeps the flag set: with two enqueued,
    // this clear belongs to A and runs immediately before B's request starts.
    this.persistChain = this.persistChain.then(() => {
      this.pendingBriefSaves = Math.max(0, this.pendingBriefSaves - 1);
      this.briefSaveInFlight.set(this.pendingBriefSaves > 0);
    });
  }

  /**
   * Approve a brief that is ALREADY STORED, after a restore handed it over unapproved.
   *
   * campaign-service writes every brief as `draft` and resets an existing one back to `draft` on
   * every PUT, so a stored-but-unapproved row is the ordinary outcome of a save whose separate
   * approve call did not land -- and campaign creation refuses such a row. The restore path
   * deliberately suppresses the save that would otherwise retry the approval, so this is the only
   * thing in the product that can get that brief out of `draft`.
   *
   * Writes NOTHING. The request carries no body: the stored bytes a restore exists to protect are
   * untouched, which is why approving is safe on a path where re-saving is not.
   *
   * NO in-flight banner, deliberately. The restore leaves `{ status: 'off', briefId, approved:
   * false }`, which the implementation tab renders as nothing and `canSubmit` already reads as
   * "cannot create" — so for the length of one request the user sees the tab they asked for with
   * Create disabled, then either an enabled button or a message. Announcing the wait would need a
   * new member of the `CampaignBriefPersistenceState.status` union (`'saving'` would claim a write
   * that is not happening, and `off` renders no banner at all), a new `@switch` arm, an
   * announcement case, AND a `canSubmit` guard — because a status with no guard falls through to
   * `true` and would ENABLE Create mid-approval. That is a real regression risk bought for a
   * sub-second window in which the button is already correctly disabled.
   *
   * Not queued on `persistChain`, unlike `persistBrief`. That chain serializes WRITES to the row so
   * two saves cannot interleave; this sends no content and is reached only from the restore branch,
   * which has just replaced what is on screen. Queueing it behind an unrelated save of a previous
   * brief would delay the only thing standing between the user and a disabled Create button.
   */
  private approveRestoredBrief(
    ownershipKey: string,
    // `contentAt` is required here rather than optional: the only caller passes a record straight
    // out of `knownBriefIds`, where every entry carries one, and the write below must CARRY that
    // date rather than invent a fresh one. An optional field would let a future caller omit it
    // and silently re-date content an approval never touched.
    known: { id: string; etag: string | null; absence?: 'overwrite' | 'unknown'; approved?: boolean; contentAt: number }
  ): void {
    // NOT `++`. The caller bumped the generation as its first act -- the restore is the event that
    // invalidates whatever was in flight -- and bumping again here would invalidate the restore's
    // own banner writes, which are the ones this approval is about to replace.
    const generation = this.briefPersistenceGeneration;
    // Snapshotted for the same reasons `persistBrief` snapshots them: a DISCARD during the request
    // means this session no longer holds the row, and an ownership epoch change means a different
    // brief arrived for this event. Either way the new ETag below belongs to nobody on screen.
    const ownershipAtSend = this.ownershipGeneration;
    const ownershipEpochAtSend = this.ownershipEpochs.get(ownershipKey) ?? 0;
    const projectSlug = this.activeFoundationSlug();
    if (projectSlug === '') {
      // Never sent blank, for the reason the server refuses a blank one: a brief is approved
      // inside one foundation's project. Reported rather than returned silently -- a bare return
      // leaves Create Campaign disabled with the restore's own `off` banner on screen, which is
      // the no-reason dead end this whole path exists to remove.
      this.briefPersistence.set({
        status: 'error',
        briefId: known.id,
        message: 'No foundation is selected, so this saved brief could not be approved. Reload the campaigns page from the sidebar and restore it again.',
        approved: false,
      });
      return;
    }

    // One request per (key, id, validator), shared by every caller that asks for the same thing
    // while it is in flight. A second restore before the first approval resolves is the ordinary
    // way this happens: Planning still holds the pre-approval offer, so `onRestoreSavedBrief`
    // hands over the same id and the same ETag again. Firing a second version-gated POST with
    // that validator cannot succeed — the first one moved the version — so the only question is
    // whether the second caller gets the first caller's answer or a manufactured refusal.
    //
    // Sharing the RESPONSE, not the whole handler: each caller still attaches its own arms below
    // and so applies the result under its OWN generation and ownership snapshots. The caller the
    // user is actually looking at reports and records; a superseded one discards, exactly as it
    // would have with its own request.
    const inFlight = this.pendingApprovalRequests.get(ownershipKey);
    const reusable = inFlight !== undefined && inFlight.id === known.id && inFlight.etag === known.etag ? inFlight : null;
    const shared = reusable ?? {
      id: known.id,
      etag: known.etag,
      response: firstValueFrom(this.campaignService.approveBrief(projectSlug, known.id, known.etag)),
    };
    // Published only when it is NEW, so every caller sharing one request also shares the one map
    // entry — the first cleanup below removes it and the rest find it already gone, rather than
    // each registering an entry that the others' identity checks then refuse to delete.
    if (reusable === null) {
      this.pendingApprovalRequests.set(ownershipKey, shared);
    }

    const request: Promise<void> = shared.response.then(
      (result) => {
        // Latched before the generation check, for the reason `persistBrief` documents at length:
        // `enabled` is a fact about the deployment, not about this brief, and dropping it with a
        // superseded response would leave the session withholding the in-flight banner for good.
        if (result.enabled) {
          this.briefPersistenceEnabled.set(true);
        }

        // Approval bumps the row's `version`, so the validator the restore filed is now STALE.
        // Recording the new one is what keeps the next save from being refused with a 412 the user
        // did nothing to earn. Recorded before the generation check and under the same ownership
        // guards as `persistBrief`: which row this session holds does not expire because the user
        // navigated, but it does expire if the row was discarded or replaced.
        const stillOurs =
          ownershipAtSend === this.ownershipGeneration &&
          (this.ownershipEpochs.get(ownershipKey) ?? 0) === ownershipEpochAtSend &&
          this.knownBriefIds.get(ownershipKey)?.id === known.id;
        if (result.enabled && result.approved && stillOurs) {
          // With NO validator back, an overwrite permission the restore ALREADY held is carried
          // through, and nothing else is granted: a restore whose own read carried a validator
          // falls to `'unknown'`.
          //
          // The permission is what matters here, not this request. An approve writes no content,
          // so recording `'overwrite'` looks harmless -- but the marker is not a statement about
          // the approve, it is a licence for the next SAVE. `persistBrief(..., owned?.absence ===
          // 'overwrite')` sends `etag_fallback=1`, which tells `replaceBrief` to take the
          // validator it reads itself inside that save (`campaign-service.service.ts`, the
          // `knownEtag ?? existing.etag` fallback). If another editor replaced the brief in
          // between, that PUT carries THEIR freshly-read validator, the precondition cannot fire,
          // and their content is replaced with no conflict ever shown. Granting that silently, off
          // a request the user was told merely approved their brief, is not ours to do.
          //
          // `'unknown'` is not a dead end, which is why it is affordable. It refuses the next save
          // as `unverified-validator`, the banner says in so many words that proceeding again
          // replaces whatever is stored, and the conflict handler promotes the record to
          // `'overwrite'` -- so the user reaches the same place one warned click later. A warned
          // overwrite is the whole difference.
          this.rememberBriefId(ownershipKey, {
            id: known.id,
            etag: result.etag,
            approved: true,
            // CARRIED, not re-dated. An approval moves the row's version and ETag and leaves its
            // content untouched, so the content is still as old as whatever this record already
            // said. Letting it default would claim this session had just written content, and the
            // next replay of an offer read before the approval — the ordinary case, since
            // Planning's cache outlives the request — would be refused as superseded when its
            // content is in fact the same bytes.
            contentAt: known.contentAt,
            ...(result.etag === null ? { absence: known.absence ?? ('unknown' as const) } : {}),
          });
        }

        if (generation !== this.briefPersistenceGeneration) return;
        // `enabled: false` HERE cannot mean "the cutover is dark" the way it does on a save.
        // `loadBrief` is gated on the SAME `CampaignServiceBriefs` flag and answers a dark
        // deployment with `{ status: 'off', briefId: null }`, which offers no restore at all --
        // so a restore that got this far was served by a pod with the flag ON, and this answer
        // came from a pod that has it off. That is a mixed rollout, not a dark one.
        //
        // Reported rather than returned silently, for the same reason as the blank-slug branch
        // above: a bare return leaves the restore's own `off` banner on screen, which renders
        // nothing, and Create Campaign disabled with no reason and no action -- the exact dead
        // end this whole path exists to remove. Retrying is genuinely the remedy, because the
        // next request may well land on one of the pods that already has the flag.
        if (!result.enabled) {
          this.briefPersistence.set({
            status: 'error',
            briefId: known.id,
            message:
              'This saved brief could not be approved because the request reached a server that is still being updated. Reload and try again from the Plan tab (enter the event URL there if it is not already filled in).',
            approved: false,
          });
          return;
        }
        if (!result.approved) {
          // The SAME escape the save path grants, for the same reason and against the same wall.
          // A refused approval leaves this session holding a validator the server has rejected;
          // every retry re-sends it and is refused identically, while the message says to try
          // again. The user has now BEEN WARNED, which is the entire content of `'overwrite'` --
          // something was displayed and something was chosen -- so the next attempt may fall back
          // to a freshly read validator instead of replaying the one that just failed.
          //
          // Guarded on `stillOurs` so a refusal for a row this session no longer holds cannot
          // hand out permission over whatever arrived in its place, and on the id for the same
          // reason: `knownBriefIds` may already describe a different brief under this key.
          //
          // And guarded on the CONFLICT, because `approved: false` is not one outcome. The BFF
          // answers a 412 with `conflict: 'stale-brief'`, a missing row with `'brief-not-found'`,
          // a refusal with `'rejected'`, a request it never sent for want of a validator with
          // `'unverified-validator'` — and a 5xx, a timeout or a reset with NO conflict at all
          // (`campaign-service.service.ts`, the bare `refused` return), because the approval may
          // in fact have landed. Only the first of those tells the user someone else moved the
          // row, and being told that is the entire content of `'overwrite'`: a warning was shown
          // and a choice was made. `'unverified-validator'` is the clearest non-member: nothing
          // was sent, so nothing is known to have moved, and its message sends the user to a
          // fresh read — which the unconditional refresh below is what delivers. Granting the
          // licence on the others hands the next Proceed an
          // ETag fallback off the back of a message that said only "could not be confirmed" —
          // which is how this session silently overwrites an editor nobody was warned about.
          //
          // Every other outcome leaves the record exactly as it was: the validator this session
          // was last shown still describes the row as far as anyone here knows, and a retry that
          // is refused again is the honest result.
          if (stillOurs && result.conflict === 'stale-brief') {
            const owned = this.knownBriefIds.get(ownershipKey);
            if (owned !== undefined) {
              // `approved` is rebuilt away here for the same reason the save path's conflict
              // promotion does it: a refused approval is a `stale-brief` 412, which says another
              // writer's PUT moved the row — and that PUT reset it to `draft`. This used to
              // spread, on the argument that a refusal leaves what the session knew unchanged;
              // the refusal does, but the event that CAUSED it does not. The session's own
              // knowledge is the thing that is now wrong, so it stops asserting it and the next
              // restore asks the server. Nothing is invented either way — an absent flag is read
              // as "not approved", which is the safe side of a gate on campaign creation.
              //
              // `contentChanged` for the same reason the flag is dropped: this branch is reached
              // only on `stale-brief`, which says another writer's PUT landed — and that PUT moved
              // the BYTES, not just the version. The offer Planning cached before it describes
              // content the row no longer holds, and it may carry the very token this record takes.
              this.rememberBriefId(ownershipKey, { id: owned.id, etag: null, absence: 'overwrite', contentChanged: true });
            }
          }
          // Same bump the save path's conflict branch makes, and UNCONDITIONAL unlike the
          // promotion above: whatever the conflict was — or that there was none — a refused
          // approval means this session's picture of the row may be behind, while Planning still
          // holds the pair it read before the request. Re-reading is what makes the offer the next
          // Restore replays describe the row that actually exists. It costs a GET and licenses
          // nothing, so there is no outcome where withholding it is the safer choice.
          this.savedBriefRefreshToken.update((token) => token + 1);
          this.briefPersistence.set({
            status: 'error',
            briefId: known.id,
            message: this.approveConflictMessageFor(result.conflict),
            approved: false,
          });
          return;
        }
        // `off`, not `saved`: nothing was written, and claiming a save here would be the same lie
        // in the opposite direction. The id stays as provenance and `approved` is now earned, which
        // is the whole point -- `canSubmit` reads exactly this.
        this.briefPersistence.set({ status: 'off', briefId: known.id, message: null, approved: true });
        // The row is approved now and its validator has moved, while Planning still holds the
        // pre-approval pair it handed over. Without this a second Restore replays that stale pair
        // -- a stale ETag and `approved: false` -- at this component.
        this.savedBriefRefreshToken.update((token) => token + 1);
      },
      // A failed REQUEST leaves the stored brief exactly as it was: unapproved. Same message as the
      // indeterminate outcome above, because the user's position is identical -- the brief is
      // stored, Create is disabled, and re-entering the event URL is what retries it.
      () => {
        if (generation !== this.briefPersistenceGeneration) return;
        this.briefPersistence.set({
          status: 'error',
          briefId: known.id,
          message: this.approveConflictMessages.unknown,
          approved: false,
        });
      }
    );

    // Published so a save for this SAME key can wait for it. An approval moves the row's version,
    // so a `persistBrief` that reads `knownBriefIds` while this is in flight sends the validator
    // the restore filed and earns a 412 the user did nothing to cause. Per key, never session-wide
    // -- a save for a different event must not queue behind an unrelated approval.
    this.pendingApprovals.set(ownershipKey, request);
    void request
      // Settled, not succeeded: a rejected approval also stops blocking, and the arms above have
      // already reported it. Swallowing here only prevents an unhandled rejection on this
      // bookkeeping branch -- `request` itself never rejects, since both arms are handled.
      .catch(() => undefined)
      .then(() => {
        // Identity-checked, so a later approval for the same key that started while this one was
        // in flight is not deleted by this one finishing.
        if (this.pendingApprovals.get(ownershipKey) === request) {
          this.pendingApprovals.delete(ownershipKey);
        }
        // Same identity check, same reason, for the shared request: a LATER approval for this key
        // (a different id, or the same id with the validator this one just earned) has already
        // replaced the entry, and that one is still in flight.
        if (this.pendingApprovalRequests.get(ownershipKey) === shared) {
          this.pendingApprovalRequests.delete(ownershipKey);
        }
      });
  }

  /**
   * Drop `?event=` from the page address on a program switch (#4756). The paid planner owns the
   * parameter, but it is destroyed and recreated by that switch, so the page clears it here, before
   * the new planner reads it. `replaceState` as the planner writes it: no navigation, no history.
   */
  private clearEventUrlParam(): void {
    if (!isPlatformBrowser(this.platformId) || this.router.getCurrentNavigation()) return;
    const tree = this.router.parseUrl(this.location.path(true));
    if (!(CAMPAIGN_EVENT_URL_QUERY_PARAM in tree.queryParams)) return;
    delete tree.queryParams[CAMPAIGN_EVENT_URL_QUERY_PARAM];
    this.location.replaceState(this.router.serializeUrl(tree));
  }

  /**
   * Switch the program selector to the brief's own program — see `onRestoreSavedBrief` for why this
   * must happen here and under `adoptingRestoredProgram`. Shared by the restore and both Open to edit
   * paths (#4983), which bring a stored brief onto the page the same way.
   */
  private adoptBriefProgram(brief: CampaignBriefOutput): void {
    if (brief.programType !== undefined && brief.programType !== this.selectedProgramType()) {
      this.adoptingRestoredProgram = true;
      try {
        this.selectorForm.controls.programType.setValue(brief.programType);
      } finally {
        // `finally`, so a throw inside the subscription cannot leave the flag set and turn every
        // later program switch into a silent no-reset.
        this.adoptingRestoredProgram = false;
      }
    }
  }

  /**
   * Record ownership of an offered brief that is about to be EDITED (#4983), or report that the offer
   * cannot be trusted for that.
   *
   * Like `onRestoreSavedBrief`'s record, with one rule changed because the next write replaces the
   * content on screen: the recorded validator must name the version whose bytes the user is editing.
   *
   * - Same row and same content as the held record (the offer was read no later than the record and
   *   no earlier than its last content change): the held record stays as it is. Its validator may be
   *   newer — an approval moves the ETag, not the bytes — and it is still a precondition on exactly
   *   what is being edited. No epoch bump either: nothing new arrived, and a bump would discard an
   *   approval of this same row still in flight (`approveRestoredBrief` files its ETag only while the
   *   epoch is unchanged).
   * - Same row, but the content changed after the offer was read, or a save of this session is still
   *   running: the offer may hold bytes this session already replaced. Returns `false`, and the caller
   *   re-reads the row instead of opening the offer.
   * - Otherwise: the offer's own read is recorded, with the epoch bumped as a restore bumps it so a
   *   save queued before this cannot inherit the id.
   */
  private recordEditOwnership(key: string, offer: CampaignSavedBriefOffer): boolean {
    const held = this.knownBriefIds.get(key);
    const sameRow = held !== undefined && held.id === offer.briefId;
    if (this.briefSaveInFlight() || (sameRow && offer.readAt < held.contentAt)) {
      return false;
    }
    if (sameRow && offer.readAt <= held.readAt) {
      return true;
    }
    this.ownershipEpochs.set(key, (this.ownershipEpochs.get(key) ?? 0) + 1);
    // Normalised as in `onRestoreSavedBrief`: an older pod omits the field and JSON yields `undefined`.
    const validator = offer.etag ?? null;
    this.rememberBriefId(key, {
      id: offer.briefId,
      etag: validator,
      readAt: offer.readAt,
      contentAt: offer.readAt,
      ...(validator === null ? { absence: 'overwrite' as const } : {}),
    });
    return true;
  }

  /**
   * Read the stored brief for `seed`'s event and open THAT in Planning's editor (#4983), recording
   * ownership from the read.
   *
   * Runs after every queued save has settled, so the read sees this session's own last write rather
   * than racing it. Recorded with `contentChanged` and Planning refreshed, for `onReplaceSavedBrief`'s
   * reason: this read may be newer than the offer Planning cached, and a later Restore of that offer
   * must read as superseded rather than pair its older content with this newer validator.
   *
   * A discard or a foundation switch while the read is out makes its answer stale, as in
   * `onReplaceSavedBrief`, and it is then dropped.
   */
  private readAndOpenSavedBrief(
    seed: CampaignBriefOutput,
    onUnavailable: (status: CampaignBriefLoadResult['status']) => void,
    onError: () => void = (): void => undefined
  ): void {
    const projectSlug = this.activeFoundationSlug();
    // Nothing to read without a foundation or an event. That is a FAILED open, not an answer about
    // the row, so it goes through `onError`: every caller then says why nothing opened, and none of
    // them mistakes it for persistence going dark (`'off'`), which on the Implement path would clear
    // the unowned-brief refusal and re-enable Create while a stored brief still exists.
    if (projectSlug === '' || this.ownershipKey(projectSlug, seed) === null) {
      onError();
      return;
    }
    const generation = this.briefPersistenceGeneration;
    const ownershipAtSend = this.ownershipGeneration;
    const openGeneration = ++this.planningOpenGeneration;
    const mayAdopt = (): boolean =>
      generation === this.briefPersistenceGeneration &&
      ownershipAtSend === this.ownershipGeneration &&
      openGeneration === this.planningOpenGeneration &&
      projectSlug === this.activeFoundationSlug();

    from(this.persistChain)
      .pipe(
        switchMap(() => this.campaignService.loadBrief(seed.eventDetails.slug, projectSlug, seed.deliveryType ?? 'paid-marketing', seed.emailStage ?? '')),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (result) => {
          if (!mayAdopt()) return;
          const storedKey = result.brief === null ? null : this.ownershipKey(projectSlug, result.brief);
          if (result.status !== 'loaded' || result.brief === null || result.briefId === null || storedKey === null) {
            onUnavailable(result.status);
            return;
          }
          const validator = result.etag ?? null;
          this.adoptBriefProgram(result.brief);
          this.ownershipEpochs.set(storedKey, (this.ownershipEpochs.get(storedKey) ?? 0) + 1);
          this.rememberBriefId(storedKey, {
            id: result.briefId,
            etag: validator,
            contentChanged: true,
            ...(validator === null ? { absence: 'overwrite' as const } : {}),
          });
          this.savedBriefRefreshToken.update((token) => token + 1);
          this.openInPlanningEditor(result.brief);
        },
        error: (err: unknown) => {
          console.error('[campaigns] Failed to read the saved brief to open it', err);
          if (!mayAdopt()) return;
          onError();
        },
      });
  }

  /**
   * Reopen the brief on the Implement tab in Planning's editor, with the extension baseline moved to its lists (#6745).
   *
   * Planning hands back the lists it opened on, and those are this brief's, which may already hold an earlier carried
   * edit. Against the generator's baseline that earlier edit reads as a regeneration, so the next Proceed dropped the
   * edits typed since. Only for Implement's own copy: a different saved brief (Open to edit, a re-read row) was never
   * what the draft was typed over, so its lists must not become the baseline.
   */
  private reopenImplementBrief(brief: CampaignBriefOutput): void {
    this.generatorExtensions = this.extensionBaselineOf(brief);
    this.openInPlanningEditor(brief);
  }

  /** A copy of a brief's extension lists, the baseline {@link briefWithCarriedExtensions} compares against. */
  private extensionBaselineOf(brief: CampaignBriefOutput): Pick<CampaignBriefOutput, 'googleCallouts' | 'googleSitelinks' | 'googleStructuredSnippets'> {
    return {
      googleCallouts: brief.googleCallouts ? [...brief.googleCallouts] : undefined,
      googleSitelinks: brief.googleSitelinks?.map((sitelink) => ({ ...sitelink })),
      googleStructuredSnippets: brief.googleStructuredSnippets?.map((snippet) => ({ ...snippet, values: [...snippet.values] })),
    };
  }

  /** Hand a brief to the paid planner's editor and show the Plan tab (#4983). */
  private openInPlanningEditor(brief: CampaignBriefOutput): void {
    this.planningOpenGeneration++;
    this.planningEditRequestSeq += 1;
    this.planningEditRequest.set({ brief, requestId: this.planningEditRequestSeq });
    this.selectedTab.set('planning');
  }

  /**
   * The four parts the server keys a brief on -- `(project, event_slug, delivery_type, stage)` --
   * as one map key. It was the `(foundation, event)` pair until LFXV2-3198 widened the upstream
   * key; see the body for why all four are load-bearing.
   */
  private ownershipKey(projectSlug: string, brief: CampaignBriefOutput): string | null {
    const eventSlug = brief.eventDetails?.slug ?? '';
    // Trim to TEST emptiness, never to build the key — `deriveEventSlug` returns the untrimmed
    // original and that exact string is what goes on the wire as `event_slug`, which
    // campaign-service compares exactly. Keying on the trimmed form would collapse `" a "` and
    // `"a"` — two separate stored briefs — into one entry, and after the second replaced the
    // first, saving the other would send the wrong brief_id and be refused as unowned.
    if (eventSlug.trim().length === 0) {
      return null;
    }
    // No derivable event slug means no row can be named, so there is no ownership to record or
    // claim. Returning null keeps that case out of the map rather than filing it under a key
    // that would collide with every other unslugged brief.
    //
    // A newline separator, not a hyphen: both slugs are drawn from `[a-z0-9-]`, so a separator
    // from that set could be produced by the slugs themselves and let `("a-b", "c")` collide
    // with `("a", "b-c")`.
    //
    // The key carries ALL FOUR parts of the upstream identity, not just the two slugs. Since
    // campaign-service keys a brief on `(project, event_slug, delivery_type, stage)`, one event
    // holds a paid brief AND every stage of its email series at once. Under the two-part key
    // those all shared one map entry, so restoring one email stage overwrote the cached id and
    // ETag of the paid brief and of every sibling stage -- and the next save of one of THOSE
    // would send the wrong `knownBriefId` and be refused as `unowned-brief-exists`. That is the
    // same failure the event-slug trimming note above guards against, reached a different way.
    //
    // Read off the BRIEF, never off the current selection: this keys the brief in hand, which is
    // not always the one on screen (a restore, a reconcile, or a save that resolves after the
    // operator has switched type). Absence normalizes to paid with an empty stage, matching the
    // wire default on both sides of the request. That is a CONVENTION, not evidence of where a row
    // came from: pre-field email briefs exist (linuxfoundation/lfx-self-serve#2214) and are
    // indistinguishable from paid ones after the backfill.
    const deliveryType = brief.deliveryType ?? 'paid-marketing';
    const stage = brief.emailStage ?? '';
    return `${projectSlug}\n${eventSlug}\n${deliveryType}\n${stage}`;
  }

  /**
   * Discard both sides' briefs and return both to Plan.
   *
   * BOTH, not just the visible one. A program switch changes the brief context for every
   * delivery type — the URL scrape and the generated copy are program-specific — and the two
   * containers stay mounted, so resetting only the side on screen leaves an Events brief sitting
   * under Education on the other, waiting to be handed to Implement the next time the user
   * switches delivery type.
   */
  private resetToPlanning(): void {
    // Before clearing, so an in-flight save for the brief being discarded cannot write its
    // outcome back over the reset state.
    this.briefPersistenceGeneration++;
    this.ownershipGeneration++;
    this.briefOutput.set(null);
    this.briefPersistence.set(this.idlePersistence);
    // Ownership deliberately SURVIVES. `resetToPlanning` discards the brief on screen, which is
    // right — but the row it created upstream still exists, and dropping its id means the next
    // Proceed for that same event is refused as `unowned-brief-exists` with no read path here to
    // recover. A program switch away and back was enough to strand a brief this session made.
    //
    // Nothing else needs the clear: the keys are `(project, event)`, so no other event can
    // inherit an id, and `ownershipGeneration` (bumped just above) already stops a late response
    // re-filing after a discard. The clear was defending against a hazard the key shape and the
    // generation counter already cover.
    // Cleared, unlike ownership above. The distinction is what each thing REFERS to: ownership
    // names a row that outlives this page, so dropping it strands durable state. A draft is the
    // edits to the brief being discarded — keeping it would replay the old copy over whatever is
    // generated next. The child's `eventSlug` guard would catch a DIFFERENT event, but not the
    // same event re-generated, which is exactly what Start Over does.
    this.implementationDraft.set(null);
    this.carriedTwitterDraft.set(null);
    // Cleared WITH the draft, never separately: the baseline only means anything as the answer to
    // "what was that draft typed over", so a baseline outliving its draft is a claim about edits
    // that no longer exist. Clearing the draft alone would already stop the carry; clearing both
    // keeps the pair honest for whoever reads this next.
    this.generatorExtensions = null;
    // The brief Planning was asked to edit is discarded with everything else (#4983).
    this.planningEditRequest.set(null);
    this.selectedTab.set('planning');
    this.emailBriefOutput.set(null);
    this.resetEmailBriefDerivedState();
    this.selectedEmailTab.set('planning');
  }

  /**
   * Drop everything derived from the PREVIOUS email brief.
   *
   * `emailBriefId` is the one that matters: `ensureEmailBriefId` returns the cached id when it is
   * set, so leaving it behind makes the audience build, the copy generation and the staged draft
   * all target the previous event's brief row -- silently, because every call still succeeds. The
   * rest are cleared for the ordinary reason that they describe a brief that is no longer on screen.
   */
  private resetEmailBriefDerivedState(): void {
    // Bumped FIRST, before any signal is cleared: a persist that resolves between the clear and
    // the bump would otherwise still see its own generation and write the stale id back.
    this.emailBriefPersistGeneration++;
    // `selectedEmailTypeId` is deliberately NOT cleared, unlike every signal below it. It is the
    // operator's choice rather than state derived from the brief, and someone working an event's
    // send sequence usually wants the type to persist across briefs. Nothing stale survives with
    // it: the generated copy IS cleared here, so the next generation runs against the new brief.
    this.emailBriefId.set('');
    this.emailAudience.set(null);
    this.emailAudienceOrigin.set(null);
    // Scoped to ONE brief's send -- it says "this campaign's audience is not attached" -- and keyed
    // by that brief, so it stops matching here and reappears on return. Only the brief-less entry
    // is dropped, since every brief-less state shares its key. See `forgetUnattached`.
    this.forgetUnattached();
    // Scoped to one brief like everything around it: the operator skipped THIS send's
    // audience, and carrying that onto the next brief would claim a decision never made.
    this.emailAudienceSkipped.set(false);
    // Scoped to ONE brief, for the reason the stage switch clears it: a failed read for the brief
    // just left would otherwise lock compose for every later brief. See `restoreEmailAudience`.
    this.emailAudienceReadFailed.set(false);
    this.emailAudienceReadPending.set(false);
    this.emailAudienceReadUnavailable.set(false);
    this.emailBriefResolving.set(false);
    this.emailBriefSaveOutcome.set('none');
    this.emailBriefSaveMessage.set('');
    this.emailAudienceReadBriefId = '';
    this.emailAudienceScope.update((n) => n + 1);
    // The newsletter's image choices and what the previous issue was read to hold belong to this
    // brief too. Bumping the scope replaces any mounted header or image control with a fresh one,
    // so a control still on screen (a foundation switch leaves Implement open) cannot keep showing,
    // or report again, the discarded choices.
    this.newsletterImageScope.update((scope) => scope + 1);
    this.newsletterImageChoicesBrief.set(null);
    this.newsletterHeaderChoiceStore.set(NEWSLETTER_HEADER_KEEP_CHOICE);
    this.newsletterBodyImageChoiceStore.set(new Map());
    this.newsletterPreviousHeader.set(null);
    this.newsletterPreviousBodyImages.set([]);
    this.newsletterTemplateIsLatest.set(null);
    this.newsletterImagesReadFor = '';
    this.emailCopy.set(null);
    this.emailCopyState.set('idle');
    // The copy is gone, so the once-per-stage auto-draft latch goes with it: left set, the next
    // arrival for the same stage skipped the draft and Stage cloned the template's old content.
    this.emailCopyAutoGeneratedFor = '';
    this.emailCopyError.set('');
    // The uploaded hero belongs to the survey or report on screen, and a new brief, or a foundation whose HubSpot portal
    // would receive it, is a different one: carried over, it would put the previous survey's banner on this one's draft.
    this.clearSurveyHero();
    // Variant B belongs to the same brief as variant A — reset it alongside for the same reason.
    this.abTestForm.controls.enabled.setValue(false);
    this.abTestForm.controls.subjectB.setValue('');
    this.abTestForm.controls.preheaderB.setValue('');
    this.abTestForm.controls.bodyHtmlB.setValue('');
    this.abTestCopyState.set('idle');
    this.abTestCopyError.set('');
    // Invalidate everything already in flight. Clearing the signals cannot reach a request
    // still on the wire: a copy or audience response landing after this reports work for the
    // PREVIOUS brief -- and for the audience that is not merely stale, it re-enables staging,
    // since `canStageEmail` gates on the audience status. Unsubscribing the poll below is the
    // same idea for the one path that owns a subscription.
    this.emailCopyGeneration++;
    this.emailAudienceGeneration++;
    this.emailStagingGeneration++;
    this.abTestCopyGeneration++;
    // Drop the shared persist too. It is keyed to the brief that started it, so a caller joining
    // it AFTER this reset would receive the PREVIOUS brief's id and address every later write to
    // the wrong row -- the dedup turning into a correctness bug precisely because it succeeded.
    // The in-flight request is left to finish; only the promise other callers can join is cut.
    this.emailBriefPersistInFlight = null;

    // A job settling after a new brief or a foundation switch would otherwise write done/error,
    // announcing a HubSpot draft that belongs to the PREVIOUS brief as though it were this one's.
    this.cancelStagingPoll();
    // Cleared with the rest of the brief-derived state. These counters belong to ONE brief's
    // campaigns; leaving them set would render the previous brief's sends under the new one.
    // Back to `null`/`idle` rather than an empty result, so the panel reads "nothing staged yet"
    // only when a read actually said so.
    //
    // The generation bump is what makes the clear STICK. Clearing the signals does nothing to a
    // request already in flight: start a read on foundation A, switch away and back, and A's
    // response resolves afterwards still holding the generation it was issued under, so
    // `isCurrent()` passes and it writes A's rows into a panel now labelled B. The counter is the
    // only thing that can tell those two apart.
    this.emailMetricsGeneration++;
    this.emailMetrics.set(null);
    this.emailMetricsState.set('idle');
    this.emailMetricsError.set('');
    // The chosen template belongs to the brief that chose it. Left set, it survives into the next
    // event in the same foundation, where it is WRONG (a template for the previous event) and still
    // stageable, and it hides the new event's suggestion banner, which shows only while nothing is
    // selected.
    this.selectedEmailTemplateId.set('');
    this.selectedEmailTemplateRow.set(null);
    // The suggestion is derived from THIS brief's event, so its id and the terms it matched on
    // both belong to the brief and go with it. Only these two signals are reset here.
    this.emailTemplateSuggestionId.set('');
    this.emailTemplateSuggestionTerms.set([]);
    // The survey series is this brief's too: its sends are copies of it under each stage.
    this.retireStagedSeries();
    this.resetSurveySequence();
    // The survey surface hides the picker, so the selection cleared above would otherwise stay
    // empty -- Stage disabled behind "Finding a template" -- until the list was fetched again.
    this.ensureSurveyTemplateSelected();
  }

  /**
   * Choose the survey surface's template, since it does not ask.
   *
   * The picker is hidden there -- every survey send clones the same portal template, so browsing
   * for it per send is a question with one answer. That makes a selection MANDATORY here rather
   * than merely helpful: `canStageEmail` requires a template id, so a hidden picker and an empty
   * selection would leave Stage disabled with its reason pointing at a control that is not on
   * screen.
   *
   * Runs AFTER `applyEventTemplateSuggestion` and only fills an empty selection, so an operator's
   * own choice is never replaced.
   */
  private autoSelectSurveyTemplate(templates: HubSpotMarketingEmail[]): void {
    // Never from a filtered list: an Email search typed before the switch narrowed these rows,
    // and the pick would stick -- this only fills an empty selection, and Survey has no picker.
    // Nor while a search is on the wire: the rows are still the ones it replaces, and the
    // submitted query already names the new search, not them. Its success arm picks instead.
    if (
      !this.isSurvey() ||
      this.selectedEmailTemplateId() !== '' ||
      templates.length === 0 ||
      this.emailTemplateSubmittedQuery() !== '' ||
      this.emailTemplatesLoading()
    ) {
      return;
    }
    // The ranked order, not the raw listing: `rankTemplatesForSelectedType` puts the templates
    // whose names match this send's keywords first, so the fallback is still the best available
    // guess rather than whichever email HubSpot happened to return first.
    //
    // Never one of this app's own staged drafts: survey drafts are named after the survey, so an earlier run's drafts
    // rank FIRST, and every send of a new series cloned one -- each draft then started as that run's email, and any
    // send whose copy write failed still read as staged.
    const best = this.rankTemplatesForSelectedType(templates).find((template) => !isAppStagedEmailDraft(template));
    // Nothing else in the portal: no template is taken, and `surveyTemplateProblem` says why.
    if (best === undefined) {
      return;
    }
    // Selected, not merely suggested as the event picker does (#2057): this surface has no picker
    // to choose from, and the Template note above Stage names the one taken.
    this.selectedEmailTemplateId.set(best.id);
  }

  /**
   * Select the newsletter's clone source: the previous issue the planner chose as its template
   * (the first reference id on the brief), and nothing else. Only fills an empty selection, so the
   * operator's own pick in the picker is never replaced.
   *
   * There is deliberately no "any newsletter in the portal" fallback: a clone takes its sender,
   * subscription type, header and footer from the source, so a guess could stage this brand's
   * issue in another brand's chrome. With no previous issue named, the picker asks instead.
   */
  private autoSelectNewsletterTemplate(templates: HubSpotMarketingEmail[]): void {
    if (!this.isNewsletter() || this.selectedEmailTemplateId() !== '' || templates.length === 0) {
      return;
    }
    const templateId = this.emailBriefOutput()?.eventDetails?.referenceEmailIds?.[0] ?? '';
    const chosen = templateId === '' ? undefined : templates.find((template) => template.id === templateId);
    if (chosen) {
      this.selectedEmailTemplateId.set(chosen.id);
    }
  }

  /**
   * Set a newsletter's recipients without an Audience tab: reuse exactly the lists its previous
   * issue (the clone template, `referenceEmailIds[0]`) was sent to and excluded. When there is no
   * previous issue, or its lists cannot be read or reused, suggest the brand's newsletter
   * subscription lists with the standard and brand suppressions, for the operator to confirm.
   */
  private async prepareNewsletterAudience(brief: CampaignBriefOutput): Promise<void> {
    const projectSlug = this.activeFoundationSlug();
    const brand = (brief.eventDetails?.newsletterBrand ?? '').trim();
    this.newsletterAudienceSuggestion.set(null);
    this.newsletterAudienceError.set('');
    this.newsletterAudiencePrecedent.set('');
    this.newsletterTemplateName.set('');
    // What the previous issue holds is cleared only when the read is for something else: a retry
    // for the same issue keeps the slots on screen while it reads again, rather than unmounting
    // them (and, with them, an upload or a link the operator had already given a slot).
    const templateRef = brief.eventDetails?.referenceEmailIds?.[0] ?? '';
    const readFor = `${projectSlug}|${brand}|${templateRef}`;
    if (readFor !== this.newsletterImagesReadFor) {
      this.newsletterImagesReadFor = readFor;
      this.newsletterPreviousHeader.set(null);
      this.newsletterPreviousBodyImages.set([]);
      this.newsletterTemplateIsLatest.set(null);
    }
    if (projectSlug === '' || brand === '') {
      this.newsletterAudienceState.set('idle');
      return;
    }
    this.newsletterAudienceState.set('loading');
    this.newsletterAudienceStartedAt.set(Date.now());
    const isCurrent = (): boolean => this.emailBriefOutput() === brief && this.activeFoundationSlug() === projectSlug;
    try {
      const briefId = await this.ensureEmailBriefId(brief, projectSlug);
      if (!isCurrent()) {
        return;
      }
      // Read first, even for a brief whose audience is already attached: it also names the issue
      // being cloned. Served from the cache the Plan tab filled, so it costs nothing there.
      const issues = await firstValueFrom(this.campaignService.getAudienceBrandNewsletters(projectSlug, brand, CAMPAIGN_NEWSLETTER_REFERENCE_LIMIT));
      if (!isCurrent()) {
        return;
      }
      const templateId = brief.eventDetails?.referenceEmailIds?.[0];
      const cloned = issues.find((email) => email.emailId === templateId);
      // The issues come from the brand's HubSpot portal, so this read answering is the proof that
      // the channel is connected which the image controls wait for (`newsletterHeaderUploadAvailable`).
      // The template search is what usually answers that, and a newsletter cloned from a known
      // issue never runs it (its arrival branch), so without this the header's and the slots'
      // upload pickers stayed locked behind "once this deployment's image capabilities have
      // loaded" for the whole flow. Recorded in its own signal, not `emailChannelEnabled`, so the
      // Email surface still runs its template search on arrival.
      this.newsletterChannelProven.set(true);
      this.newsletterTemplateName.set(cloned?.emailName ?? '');
      // The images are read from the latest issue only, so an issue cloned from an older one (or
      // from one not among those read) has none to show or replace. See `newsletterTemplateIsLatest`.
      const latest = cloned !== undefined && cloned === issues[0];
      this.newsletterTemplateIsLatest.set(templateRef === '' ? null : latest);
      this.newsletterPreviousHeader.set(latest ? (cloned.headerImage ?? null) : null);
      this.newsletterPreviousBodyImages.set(latest ? (cloned.bodyImages ?? []) : []);
      if (this.emailAudience()?.status === 'built') {
        this.newsletterAudienceState.set('attached');
        return;
      }
      // The page not holding an audience is not the brief not having one. When a saved issue is
      // reopened its stored audience is still being read back as this runs (the issues above come
      // from a cache), so deciding on the signal alone attached the previous issue's lists again:
      // a second audience row on every reopen, and lists the operator had confirmed from the
      // suggestion replaced by the previous issue's. The stored row is the authority, so it is
      // read HERE, by this decision, and nothing is attached unless that read says there is none.
      const stored = await this.builtAudienceFor(projectSlug, briefId);
      if (!isCurrent()) {
        return;
      }
      if (stored.state === 'unknown') {
        this.newsletterAudienceState.set('failed');
        this.newsletterAudienceError.set("This issue's recipients could not be read, so nothing was attached. Try again in a moment.");
        return;
      }
      if (stored.state === 'built') {
        this.adoptStoredEmailAudience(stored.audience);
        this.newsletterAudienceState.set('attached');
        return;
      }
      // The newest issue stands in only when the brief names no template. When it names one that
      // is not among the issues read (it aged out of the newest few, or belongs to another
      // portal), the draft still clones THAT email, so attaching the newest issue's lists would
      // send the clone to a different issue's recipients without anyone choosing them. Nothing is
      // attached then: the suggestion below is shown for the operator to confirm.
      const named = typeof templateId === 'string' && templateId !== '';
      const previous = named ? issues.find((email) => email.emailId === templateId) : issues[0];
      const readable = previous !== undefined && previous.listsUnavailable !== true;
      // Unresolved is a failed READ, not a list: its id may be an unrecovered legacy one, so it is not reused either.
      const resolves = (list: { missing?: boolean; unresolved?: boolean; listId: string }): boolean =>
        !list.missing && list.unresolved !== true && list.listId !== '';
      const include = readable ? previous.includedLists.filter(resolves) : [];
      const exclude = readable ? previous.suppressionLists.filter(resolves) : [];
      // Reused automatically only when EVERY list the previous issue recorded still resolves. With
      // one gone, the rest is a different audience from the one the page would claim to reuse (the
      // past-send flow refuses the same case), so the operator reviews a suggestion instead.
      const allResolve = readable && previous.includedLists.every(resolves) && previous.suppressionLists.every(resolves);
      if (previous !== undefined && allResolve && include.length > 0 && exclude.length > 0) {
        const attached = await this.attachNewsletterLists(
          projectSlug,
          briefId,
          include.map((list) => list.listId),
          exclude.map((list) => list.listId),
          `Same lists as ${previous.emailName}`,
          isCurrent
        );
        // Not for a brief the operator has left: the page now shows another issue, and naming
        // this one's precedent there would say its recipients are attached when they are not.
        if (attached) {
          this.newsletterAudiencePrecedent.set(previous.emailName);
        }
        return;
      }

      // Nothing to reuse as it was: suggest the brand's subscription lists and the suppressions.
      const [found, suppression] = await Promise.all([
        firstValueFrom(this.campaignService.searchAudienceLists(projectSlug, brand)),
        firstValueFrom(this.campaignService.getAudienceSuppressionLists(projectSlug, brand)),
      ]);
      if (!isCurrent()) {
        return;
      }
      this.newsletterAudienceSuggestion.set({
        includeLists: found
          .filter((list) => /newsletter/i.test(list.name))
          .map((list) => ({ listId: list.listId, name: list.name, ...(list.size !== undefined ? { size: list.size } : {}) })),
        suppressionLists: suppression.lists
          .filter((row) => row.listId !== '' && (row.category === 'standard' || row.category === 'brand'))
          .map((row) => ({ listId: row.listId, name: row.name, ...(row.size !== undefined ? { size: row.size } : {}) })),
        ...(previous !== undefined ? { precedentName: previous.emailName } : {}),
      });
      this.newsletterAudienceState.set('suggested');
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      this.newsletterAudienceState.set('failed');
      this.newsletterAudienceError.set(this.sendWorkflowErrorText(error, "The previous issue's recipients could not be read."));
    }
  }

  /**
   * Put a brief's STORED audience on the page, as the read-back after a reload does. For a caller
   * that has just read the row to make a decision, where a second read to show it would only
   * repeat the first.
   */
  private adoptStoredEmailAudience(audience: CampaignAudience): void {
    // Bumped first, like every write to this signal: a read-back still in flight could only
    // return this row or an older one, and must not land on top of it.
    this.emailAudienceGeneration++;
    this.emailAudienceReadPending.set(false);
    this.emailAudienceReadFailed.set(false);
    this.emailAudience.set(audience);
    this.emailAudienceOrigin.set('restored');
  }

  /**
   * Attach existing lists to the newsletter's brief and adopt the recorded audience.
   *
   * Answers whether the page took the result. The write is awaited, so the operator may have
   * moved to another issue by the time it answers: `isCurrent` is asked then, and when it says no
   * the page's newsletter state is left alone (the row itself is the other brief's, and
   * `onAudienceComposed` already refuses a row for a brief the page is not on).
   */
  private async attachNewsletterLists(
    projectSlug: string,
    briefId: string,
    includeListIds: string[],
    suppressionListIds: string[],
    summary: string,
    isCurrent: () => boolean
  ): Promise<boolean> {
    this.emailAudienceWriteInFlight.set(true);
    try {
      const result = await firstValueFrom(
        this.campaignService.attachExistingAudience(projectSlug, { briefId, includeListIds, suppressionListIds, inclusionSummary: summary })
      );
      // The row an attach returns is slim: it names the send lists, not the suppression lists,
      // which arrive beside it in the same response as what upstream recorded. They are kept on
      // the row the page holds, because this surface has no Audience tab to show them: without
      // them "Who this issue goes to" said an issue attached a moment ago went to everyone in the
      // included list, and named its exclusions only once the brief was restored.
      if (!isCurrent()) {
        return false;
      }
      this.onAudienceComposed({ ...result.audience, suppressionListIds: [...result.suppressionListIds] });
      this.newsletterAudienceState.set('attached');
      return true;
    } finally {
      this.emailAudienceWriteInFlight.set(false);
    }
  }

  /** A send's operator-facing name, read off the shared type list so the two cannot disagree. */
  private surveyStageLabel(stage: CampaignSurveyStage): string {
    return CAMPAIGN_SURVEY_TYPES.find((type) => type.stage === stage)?.label ?? stage;
  }

  /**
   * The operator-facing text of a failed workflow build.
   *
   * Upstream's own message is preferred over anything written here, because it is the only part
   * that is actionable: it names the send that is not staged, or both step counts when the chosen
   * workflow's shape does not match. Same extraction order as the repo's other API error readers
   * (`document-form.component.ts`) -- the BFF's envelope puts it under `error`, Goa's under
   * `message`.
   */
  private sendWorkflowErrorText(error: unknown, fallback = 'The workflow could not be built.'): string {
    // The shared reader, which takes a VALIDATION_ERROR's reason from `errors[]` rather than its
    // "Validation failed for name" prefix.
    const fromResponse = error instanceof HttpErrorResponse ? readCampaignWriteErrorMessage(error.error) : undefined;
    if (fromResponse) {
      return fromResponse;
    }
    // A plain Error carries its own message, and this path throws them: a failed staging job's
    // upstream reason arrives that way. Reading only the HTTP envelope replaced those with the
    // fallback below, so the operator was told "the workflow could not be built" when the real
    // answer was "no audience found for this brief".
    if (error instanceof Error && error.message.trim() !== '') {
      return error.message;
    }
    return fallback;
  }

  /**
   * Save ONE send of a sequence, under its own stage.
   *
   * Not `persistEmailBrief`, which returns `emailBriefId()` when the page already holds one. That
   * is right for the single brief on screen and wrong here: in a loop it would hand the second and
   * third sends the FIRST send's id, so their rows would never be created and every step of the
   * workflow would point at one draft -- which upstream then refuses as a repeated brief, after
   * the operator has watched three emails being written.
   *
   * Ownership is keyed on the brief's full identity, stage included, so re-running the generator
   * REPLACES each send's row rather than being refused as a duplicate create.
   */
  private async persistSequenceBrief(brief: CampaignBriefOutput, projectSlug: string, isCurrent: () => boolean): Promise<string> {
    // The FIRST send is the page's own brief, which `warmEmailBriefId` may be saving right now.
    // Joined through `ensureEmailBriefId` rather than saved again beside it: two creates of one
    // identity race, and the loser is refused as a duplicate, aborting the series.
    const primary = this.emailBriefOutput();
    if (primary !== null && (primary.emailStage ?? '') === (brief.emailStage ?? '') && primary.eventDetails?.slug === brief.eventDetails?.slug) {
      const primaryId = await this.ensureEmailBriefId(primary, projectSlug);
      if (primaryId === '') {
        throw new Error(this.emailSaveFailureMessage('so the emails were not written.'));
      }
      return primaryId;
    }

    const ownershipKey = this.ownershipKey(projectSlug, brief);
    const owned = ownershipKey === null ? null : (this.knownBriefIds.get(ownershipKey) ?? null);

    const persisted = await firstValueFrom(
      this.campaignService.persistBrief(brief, projectSlug, owned?.id ?? null, owned?.etag ?? null, owned?.absence === 'overwrite')
    );
    const briefId = persisted.briefId ?? '';
    // A REFUSED save (another editor changed the brief, or this page's version cannot be trusted)
    // still answers with the stored row's id. Generating from that row and recording ownership of
    // it -- with an overwrite licence, since a refusal carries no ETag -- let the next rewrite
    // replace the other editor's brief without the conflict ever being shown. Stop and say why,
    // keeping whatever ownership was held before, as `persistEmailBrief` does.
    if (persisted.conflict !== undefined) {
      // Not the single-brief conflict text: that promises an acknowledge-and-overwrite step this
      // path does not have. The honest recovery is to reload the brief and write again.
      // Unowned: a send saved in an earlier page session. Restore reaches only the page's own
      // stage, so reloading could never clear this; new briefs can, and they never adopt a row
      // whose draft this page knows nothing about.
      if (persisted.conflict === 'unowned-brief-exists') {
        // Only for the series still on screen: a late answer must not lock a series a reset replaced.
        if (isCurrent()) {
          this.sequenceNeedsRestart.set(true);
        }
        throw new Error(
          'This survey already has emails saved from an earlier session. Check HubSpot for their drafts, then start the series over to write new ones.'
        );
      }
      throw new Error(
        'This survey was changed elsewhere since this page loaded it, so the emails were not written. Reload the page, restore the brief, then write the emails again.'
      );
    }
    // Saved but not approved: campaign-service will not stage from it, so writing its copy would
    // only lead to a refusal at staging.
    if (briefId !== '' && !persisted.approved) {
      // The row WAS saved; only its approval failed. Its ownership is kept -- with the validator
      // the write returned, and never an overwrite licence -- so writing again updates and
      // re-approves this row instead of being refused as an unowned duplicate.
      if (ownershipKey !== null) {
        this.rememberBriefId(ownershipKey, { id: briefId, etag: persisted.etag ?? null });
      }
      throw new Error('The campaign was saved but not approved, so the emails were not written. Write them again to retry the approval.');
    }
    if (briefId === '' || ownershipKey === null) {
      return briefId;
    }

    // Same shape the single-brief save records: a null validator is UNKNOWN rather than
    // permission, so the overwrite licence is granted only where the write returned none at all.
    const validator = persisted.etag ?? null;
    this.rememberBriefId(ownershipKey, {
      id: briefId,
      etag: validator,
      ...(validator === null ? { absence: 'overwrite' as const } : {}),
    });
    return briefId;
  }

  /**
   * One send's staging request.
   *
   * The same shape `onStageEmailSend` builds: `CampaignCreateRequest` is the PAID contract, so
   * the paid-only fields are sent empty because the contract requires them present, not because
   * HubSpot reads them. What differs per send is the copy -- each send's own subject, preheader
   * and body, taken from what was generated for its stage rather than from the page's single
   * `emailCopy`, which only ever holds one of them.
   *
   * No A/B variant: the survey surface does not offer a split test. The hero is the one the operator uploaded, if any, and
   * is the same for every send (`hero` is read once by `onStageSequenceSends`); it is never a scraped event banner, because
   * this surface runs no scrape.
   */
  private sequenceStageRequest(
    brief: CampaignBriefOutput,
    send: CampaignSequenceSend,
    sourceEmailId: string,
    hero: CampaignEmailHeroConfig
  ): CampaignCreateRequest {
    const details = brief.eventDetails;
    const content = this.sequenceSendContent(brief, send);
    return {
      eventName: details.name,
      eventSlug: details.slug,
      countryCode: details.countryCode,
      registrationUrl: details.registrationUrl,
      campaignTypes: [],
      budgetUsd: 0,
      searchBudgetPct: 0,
      startDate: '',
      endDate: '',
      keywords: [],
      headlines: [],
      descriptions: [],
      geoTargets: [],
      platforms: ['hubspot'],
      hubspotConfig: {
        sourceEmailId,
        subject: send.copy.subject,
        bodyHtml: content.bodyHtml,
        preheader: send.copy.preheader,
        ...(content.buttonText !== '' ? { buttonText: content.buttonText, buttonUrl: content.buttonUrl } : {}),
        // The links the body was allowed to keep (`sequenceSendContent`), so the controller vouches for the same ones, as the
        // single send's request does.
        ...(this.emailExtractedLinks().length > 0 ? { secondaryLinkUrls: this.emailExtractedLinks() } : {}),
        // Rides with the body, like the single send's: the controller keeps a hero only beside a non-blank body.
        ...hero,
      },
    };
  }

  /**
   * The hero fields of a staged email's `hubspotConfig`, or nothing when there is no hero image.
   *
   * ONE builder for the single send and every send of a series, so the two cannot disagree about which fields a hero carries.
   * Each field is present only when it has a value, because upstream reads an empty string as "blank this field" rather than
   * "leave it alone". `heroLinkUrl` and `heroImageAlt` are never sent without the image they describe.
   */
  private heroConfigFields(heroImageUrl: string, heroLinkUrl: string, heroImageAlt: string): CampaignEmailHeroConfig {
    if (heroImageUrl === '') {
      return {};
    }
    return { heroImageUrl, ...(heroLinkUrl !== '' ? { heroLinkUrl } : {}), ...(heroImageAlt !== '' ? { heroImageAlt } : {}) };
  }

  /**
   * Show why a picked file was not uploaded, leaving the hero already held, and any upload still on the wire, as they are.
   *
   * The status becomes `error` only when nothing is uploading: while an earlier pick is still in flight the status stays
   * `uploading`, because that upload will land and staging must keep waiting for it. Reporting `error` here would release
   * the stage guards (`surveyHeroUploading`) and let a draft be staged without the image about to arrive.
   */
  private refuseSurveyHeroPick(reason: string): void {
    this.surveyHeroError.set(reason);
    if (!this.surveyHeroUploading()) {
      this.surveyHeroStatus.set('error');
    }
  }

  /**
   * Drop the uploaded hero and everything about its upload: the image, its preview, the status and the error.
   *
   * Called by Remove, and by every change of context the hero belongs to: a new brief or a foundation switch
   * (`resetEmailBriefDerivedState`) and a different asset type (`onSelectEmailType`). The generation bump is what makes the
   * clear STICK: an upload still on the wire answers afterwards and would otherwise put the previous context's image back.
   */
  private clearSurveyHero(): void {
    this.surveyHeroGeneration++;
    this.releaseSurveyHeroPreview();
    this.surveyHeroImage.set(null);
    this.surveyHeroStatus.set('idle');
    this.surveyHeroError.set('');
  }

  /**
   * Free the object URL behind the preview and clear it. An object URL holds its file in memory until it is revoked, so
   * every replacement and every clear must pass through here; a URL that was never made (still '') is left alone, which is
   * also what keeps this off the server, where none is ever created.
   */
  private releaseSurveyHeroPreview(): void {
    const url = this.surveyHeroPreviewUrl();
    if (url !== '') {
      URL.revokeObjectURL(url);
      this.surveyHeroPreviewUrl.set('');
    }
  }

  /**
   * One send's body and button, cleaned by the SAME rules the single send applies
   * (`emailBodyHtmlForSend`, `emailCtaLabel`, `emailCtaDestination`), so a series cannot stage
   * markup the single path would have refused.
   *
   * The body loses resource-loading HTML (a tracking pixel or remote stylesheet in generated copy
   * would otherwise reach every reader); the button is staged only when it points at the brief's
   * own promoted URL, and a refused button's label is folded into the body so the call to action
   * does not vanish from the draft.
   */
  private sequenceSendContent(brief: CampaignBriefOutput | null, send: CampaignSequenceSend): { bodyHtml: string; buttonText: string; buttonUrl: string } {
    const destination = ctaDestinationFor(send.copy.ctaUrl, brief?.eventDetails?.registrationUrl);
    // The same allowance the single send's body gets (`generatedDestinations`): the button's destination plus the vouched
    // secondary links, the survey disclosure's Privacy Policy included -- judged against the destination as the relative
    // base, as `emailBodyHtmlPreview` does. With only the destination, the disclosure link lost its href in every send of
    // a series. `sequenceStageRequest` sends the same list as `secondaryLinkUrls`, so the controller judges it alike.
    const body = stripResourceLoadingHtml(send.copy.body ?? '', emailLinkDestinations(destination, this.emailExtractedLinks()), destination);
    const bodyIsStageable = hasVisibleHtmlText(body);
    const label = sanitizeDisplayText(send.copy.cta ?? '');
    const buttonText = destination !== '' && bodyIsStageable ? label : '';
    const unlinkedLabel = destination === '' && bodyIsStageable && send.copy.ctaUrl ? label : '';
    return { bodyHtml: withUnlinkedCta(body, unlinkedLabel), buttonText, buttonUrl: buttonText === '' ? '' : destination };
  }

  /**
   * Point every send at the audience the first one already has.
   *
   * BEST EFFORT. The sends and their copy are already written and saved by this point, so failing
   * the whole generation because a later send could not be pointed at the list would throw away
   * work the operator can still use. Returns the problem, if any, in a sentence for the page --
   * '' when every later send has the audience or there was nothing to share yet.
   *
   * Does nothing when the first send has no built audience yet, which is the ordinary order of
   * work: plan, write, then compose the audience. Staging runs this again, so composing it
   * afterwards still reaches every send.
   */
  private async shareAudienceAcrossSequence(
    sends: readonly CampaignSequenceSend[],
    projectSlug: string,
    isCurrent: () => boolean = () => true
  ): Promise<string> {
    // The audience was composed for the page's own brief. In the original series that is send 1;
    // after a start-over the sends are new briefs, so every one of them takes it from the page's.
    const pageBriefId = this.emailBriefId();
    const sourceBriefId = pageBriefId !== '' && !sends.some((send) => send.briefId === pageBriefId) ? pageBriefId : sends[0]?.briefId;
    const targets = sends.filter((send) => send.briefId !== sourceBriefId);
    if (sourceBriefId === undefined || targets.length === 0) {
      return '';
    }
    // Read the STORED row rather than the one the page is holding. The object a compose returns
    // (`toRecordedAudience`) carries the master list but not the suppression lists, so gating on
    // what the page has meant this returned before issuing a single request -- silently, every
    // time. `listAudiences` returns what was actually recorded.
    const first = await this.builtAudienceFor(projectSlug, sourceBriefId);
    // Checked after every read and before every attach: a series reset meanwhile must not attach
    // the old lists to a brief the new series reuses.
    if (!isCurrent()) {
      return '';
    }
    if (first.state === 'unknown') {
      return `The ${sends[0].label}'s audience could not be read, so it was not shared with the other sends. Try again in a moment.`;
    }
    if (first.state === 'none') {
      return '';
    }
    const source = first.audience;
    // The SAME send lists, in the shape they were recorded: a master list, or several include
    // lists attached directly. Re-attaching only the first include list as a master would give
    // the later sends a narrower audience, and the workflow build refuses briefs whose audiences
    // differ -- a workflow enrols ONE audience.
    const includeListIds = source.includeListIds ?? [];
    const masterListId = source.platformMasterListId ?? '';
    const sendLists = includeListIds.length > 0 ? { includeListIds } : { masterListId };
    // Suppression travels WITH the include list, never dropped: these are the opt-out, GDPR and
    // exclusion lists the first send was composed against, and a later send that kept the
    // audience but lost its suppression would mail people the campaign already excluded.
    // Upstream requires at least one, so an audience recorded without any cannot be shared.
    const suppressionListIds = source.suppressionListIds ?? [];
    if (suppressionListIds.length === 0) {
      return 'The audience has no suppression lists recorded, so it cannot be shared with the other sends. Attach it to each send on the Audience tab.';
    }

    for (const send of targets) {
      const existing = await this.builtAudienceFor(projectSlug, send.briefId);
      if (!isCurrent()) {
        return '';
      }
      // Already has THIS audience: a re-run must not mint a second row for it. A built audience
      // with DIFFERENT lists -- the first send was re-composed since -- is attached over, since
      // the newest row is the one staging uses and the workflow refuses briefs whose audiences
      // differ. An UNREADABLE answer is not "none" either -- attaching then could duplicate one
      // an outage hid -- so it stops here and says so.
      if (existing.state === 'built' && this.sameAudienceLists(existing.audience, source)) {
        continue;
      }
      if (existing.state === 'unknown') {
        return `The ${send.label}'s audience could not be read, so it was not attached. Try again in a moment.`;
      }
      this.surveySequenceProgress.set(`Attaching the audience to the ${send.label}...`);
      try {
        await firstValueFrom(
          this.campaignService.attachExistingAudience(projectSlug, {
            briefId: send.briefId,
            ...sendLists,
            suppressionListIds,
            inclusionSummary: `Shared with the ${this.surveyStageLabel(sends[0].stage)} of this survey.`,
          })
        );
      } catch (error) {
        // Reported with the upstream reason: staging would otherwise refuse this send with "no
        // audience found for this brief", which explains nothing about why there is none.
        return `The audience could not be attached to the ${send.label}: ${this.sendWorkflowErrorText(error, 'the request failed.')}`;
      }
    }
    return '';
  }

  /**
   * The stored, BUILT HubSpot audience under a brief -- or `none`, or `unknown` when the read
   * failed or was not answered.
   *
   * campaign-service lists a brief's audiences NEWEST FIRST, so the first built HubSpot row is the
   * current one, as the restore path reads it. A failed read is kept apart from "none" for the
   * reason the restore path records `emailAudienceReadFailed`: an outage that hid an existing
   * audience would otherwise attach a second one.
   */
  private async builtAudienceFor(
    projectSlug: string,
    briefId: string
  ): Promise<{ state: 'built'; audience: CampaignAudience } | { state: 'none' } | { state: 'unknown' }> {
    try {
      const result = await firstValueFrom(this.campaignService.listAudiences(projectSlug, briefId));
      if (!result.enabled || result.error) {
        return { state: 'unknown' };
      }
      // The NEWEST HubSpot row decides, as campaign-service's staging does: a newer row that is
      // still building or failed is the brief's audience, and falling back past it to an older
      // built one would share lists staging will not use.
      const newest = (result.audiences ?? []).find((row) => row.platform === 'hubspot');
      const usable =
        newest !== undefined && newest.status === 'built' && ((newest.platformMasterListId ?? '') !== '' || (newest.includeListIds ?? []).length > 0);
      return usable ? { state: 'built', audience: newest } : { state: 'none' };
    } catch {
      return { state: 'unknown' };
    }
  }

  /**
   * Before a brief reset drops the series' staging records: if any send reached HubSpot, move the
   * next write of that survey to NEW briefs, as Start the series over does. Otherwise returning to
   * Planning and writing again reuses the briefs, and staging hands back the old drafts.
   */
  private retireStagedSeries(): void {
    const base = this.seriesBase;
    this.seriesBase = null;
    const reachedHubSpot =
      this.sequenceStagedBriefIds().length > 0 ||
      this.sequenceUnresolvedBriefIds().length > 0 ||
      this.sequenceStagingState() === 'staging' ||
      this.sendWorkflowResult() !== null;
    if (base !== null && reachedHubSpot) {
      this.writeSeriesRestart(base.projectSlug, base.baseSlug, this.readSeriesRestart(base.projectSlug, base.baseSlug) + 1);
    }
  }

  /**
   * Drop the survey series: its sends, their staging and the workflow built from them.
   *
   * Every send is a copy of the brief on screen under one stage, so the series belongs to that
   * brief, that asset and that count -- a change to any of them leaves sends that describe
   * something the page no longer holds. The generation bump stops a loop still awaiting upstream
   * from writing the previous series back.
   */
  private resetSurveySequence(): void {
    this.surveySequenceGeneration++;
    this.surveySequenceSends.set([]);
    this.surveySequenceState.set('idle');
    this.surveySequenceError.set('');
    this.surveySequenceProgress.set('');
    this.surveySequenceWarning.set('');
    this.clearSequenceDates();
    this.resetSequenceStaging();
  }

  /**
   * Whether two recorded audiences send to the same lists with the same suppression -- what the
   * workflow build compares across a series. Order-insensitive: the lists are sets.
   */
  private sameAudienceLists(a: CampaignAudience, b: CampaignAudience): boolean {
    const sendLists = (audience: CampaignAudience): string[] =>
      [...((audience.includeListIds ?? []).length > 0 ? (audience.includeListIds ?? []) : [audience.platformMasterListId ?? ''])].sort();
    const suppression = (audience: CampaignAudience): string[] => [...(audience.suppressionListIds ?? [])].sort();
    const same = (x: string[], y: string[]): boolean => x.length === y.length && x.every((value, index) => value === y[index]);
    return same(sendLists(a), sendLists(b)) && same(suppression(a), suppression(b));
  }

  /**
   * How many times this survey's series was started over on this browser tab, so a reload does not
   * write the original briefs (whose drafts already exist) again. 0 when unknown or on the server.
   */
  private readSeriesRestart(projectSlug: string, baseSlug: string): number {
    if (baseSlug === '') {
      return 0;
    }
    if (!isPlatformBrowser(this.platformId)) {
      return this.seriesRestartFallback.get(`${projectSlug}:${baseSlug}`) ?? 0;
    }
    try {
      const stored = Number(sessionStorage.getItem(`${CAMPAIGN_SURVEY_SERIES_RESTART_STORAGE_PREFIX}${projectSlug}:${baseSlug}`) ?? '0');
      const fallback = this.seriesRestartFallback.get(`${projectSlug}:${baseSlug}`) ?? 0;
      return Math.max(Number.isInteger(stored) && stored > 0 ? stored : 0, fallback);
    } catch {
      return this.seriesRestartFallback.get(`${projectSlug}:${baseSlug}`) ?? 0;
    }
  }

  private writeSeriesRestart(projectSlug: string, baseSlug: string, restart: number): void {
    if (baseSlug === '') {
      return;
    }
    this.seriesRestartFallback.set(`${projectSlug}:${baseSlug}`, restart);
    this.seriesRestartVersion.update((n) => n + 1);
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    try {
      sessionStorage.setItem(`${CAMPAIGN_SURVEY_SERIES_RESTART_STORAGE_PREFIX}${projectSlug}:${baseSlug}`, String(restart));
    } catch {
      // Storage refused (private mode, quota): the page-level record above still holds it.
    }
  }

  /** Drop every send's date control; each is added back as its send is written. */
  private clearSequenceDates(): void {
    for (const key of Object.keys(this.sequenceDatesForm.controls)) {
      this.sequenceDatesForm.removeControl(key);
    }
  }

  /** Hold a send whose draft may exist; see `sequenceUnresolvedBriefIds`. */
  private holdUnresolvedSend(briefId: string): void {
    this.sequenceUnresolvedBriefIds.update((ids) => (ids.includes(briefId) ? ids : [...ids, briefId]));
  }

  /** Drop what was staged and built from the series, keeping the written sends themselves. */
  private resetSequenceStaging(): void {
    this.sequenceNeedsRestart.set(false);
    this.sendWorkflowUnconfirmed.set(false);
    this.sequenceStagingState.set('idle');
    this.sequenceStagingMessage.set('');
    this.sequenceStagedBriefIds.set([]);
    this.sequenceUnresolvedBriefIds.set([]);
    this.sendWorkflowState.set('idle');
    this.sendWorkflowError.set('');
    this.sendWorkflowResult.set(null);
  }

  /**
   * What the staging panel says once HubSpot answers. A REUSED result is this send's EARLIER draft,
   * returned instead of a second clone: campaign-service's create is idempotent per brief, and a
   * HubSpot slot takes no new version. It must not read "created" -- observed live, a draft staged a
   * month earlier and since deleted in HubSpot was announced as created, linked to "Email not found".
   * campaign-service now checks before it reuses and stages a new draft when HubSpot says the old one
   * is gone, so staging again is the remedy for a draft deleted in HubSpot.
   */
  private stagedDraftMessage(draftId: string, reused: boolean): string {
    if (reused) {
      const draft = draftId === '' ? 'a HubSpot draft' : `HubSpot draft ${draftId}`;
      return `This send was already staged as ${draft}, so nothing new was created. Open it to review it; if it has been deleted in HubSpot, staging again creates a new one.`;
    }
    return draftId === ''
      ? 'Draft created in HubSpot. Review and send it from there.'
      : `Draft created in HubSpot (id ${draftId}). Review and send it from there.`;
  }

  /** Pick the survey template from the list already loaded, when the selection is empty. */
  private ensureSurveyTemplateSelected(): void {
    // A list filtered by an Email search is not the portal's: fetch the unfiltered one, whose
    // success arm makes the pick.
    if (this.isSurvey() && this.selectedEmailTemplateId() === '' && this.emailTemplateSubmittedQuery() !== '') {
      this.searchEmailTemplates('');
      return;
    }
    const templates = this.emailTemplates();
    if (templates !== null) {
      this.autoSelectSurveyTemplate(templates);
    }
  }

  /**
   * The X fields of the current draft when it was typed against the same event as `brief`, else
   * `null`. The event slug is the brief's identity across a refine: a different event's tweet must
   * never follow onto this one.
   */
  private twitterDraftToCarry(brief: CampaignBriefOutput): CampaignTwitterDraft | null {
    const previous = this.implementationDraft() ?? this.carriedTwitterDraft();
    const slug = brief.eventDetails?.slug ?? '';
    if (!previous || slug === '' || previous.eventSlug !== slug) return null;
    return {
      eventSlug: previous.eventSlug,
      twitterBudget: previous.twitterBudget,
      // A typed tweet only (#7017): the replaced brief's generated seed must not cover the new brief's.
      twitterTweetText: twitterTypedTweet(previous.twitterTweetText, this.briefOutput()?.structuredCopy),
      twitterImageAssetId: previous.twitterImageAssetId,
      twitterImageAssetName: previous.twitterImageAssetName,
      twitterImageAssetBriefId: previous.twitterImageAssetBriefId,
      twitterImageUploadPendingName: previous.twitterImageUploadPendingName,
      twitterImageUploadPendingBriefId: previous.twitterImageUploadPendingBriefId,
      twitterImageUploadFailedMessage: previous.twitterImageUploadFailedMessage,
      twitterImageUploadFailedBriefId: previous.twitterImageUploadFailedBriefId,
      // The X locations as edited (#7015), an empty list included: the brief would otherwise re-seed over them.
      ...(previous.twitterGeoTargets === undefined ? {} : { twitterGeoTargets: [...previous.twitterGeoTargets] }),
      // The X goal and whether its events seed still decides (#7021), so a refine neither drops a choice nor re-seeds over it.
      ...(previous.twitterGoal === undefined ? {} : { twitterGoal: previous.twitterGoal }),
      ...(previous.twitterEventGoalSeedPending === undefined ? {} : { twitterEventGoalSeedPending: previous.twitterEventGoalSeedPending }),
    };
  }
}

/** The type a fresh selection starts on, per send surface. */
function defaultSendTypeId(surface: 'email' | 'survey' | 'newsletter'): string {
  if (surface === 'survey') {
    return DEFAULT_CAMPAIGN_SURVEY_TYPE_ID;
  }
  return surface === 'newsletter' ? DEFAULT_CAMPAIGN_NEWSLETTER_TYPE_ID : DEFAULT_CAMPAIGN_EMAIL_TYPE_ID;
}

/**
 * What the preview says about one image slot: which image the draft carries at its `[Image N]`
 * line and, for an upload, whether it has arrived. The counterpart of the header's
 * `newsletterHeaderPreviewCaption`, with one more case: a slot the notes added beyond the previous
 * issue's images has nothing to replace, so its image is said to be added after the content.
 */
function newsletterBodyImagePreviewCaption(choice: NewsletterBodyImageChoice): string {
  const name = choice.previewName;
  const placed = choice.previous ? 'replaces the previous issue’s image' : 'is added after the content';
  switch (choice.mode) {
    case 'upload':
      if (name === '') return 'Upload an image for this place';
      return choice.ready ? `${name} ${placed}` : `Uploading ${name}…`;
    case 'link':
      if (name === '') return 'Enter an image link for this place';
      return `Image from ${name} ${placed}; it is copied into HubSpot when the draft is staged`;
    case 'notes':
      if (name === '') return 'Pick an image for this place';
      return `Image from ${name}, in the notes, ${placed}; it is copied into HubSpot when the draft is staged`;
    default:
      return name === '' ? 'The previous issue’s image is kept' : `The previous issue’s image is kept: ${name}`;
  }
}
