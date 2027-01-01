// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, type Provider } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import {
  CAMPAIGN_BUDGET_BLOCKED_AD_SET_REASON,
  CAMPAIGN_BUDGET_BLOCKED_OTHER_CHANGE_REASON,
  LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  CAMPAIGN_BID_CONFLICT_MESSAGE,
  CAMPAIGN_BID_OUTCOME_UNCONFIRMED,
  CAMPAIGN_BID_UNAVAILABLE_PLATFORM_REASON,
  CAMPAIGN_BUDGET_BLOCKED_PACING_CHECK_REASON,
  CAMPAIGN_BUDGET_CONFLICT_MESSAGE,
  CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED,
  CAMPAIGN_BUDGET_UNAVAILABLE_PLATFORM_REASON,
  CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON,
  CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE,
  CAMPAIGN_BUDGET_X_LIFETIME_REASON,
  CAMPAIGN_FINDING_ALREADY_PAUSED_REASON,
  CAMPAIGN_RESUME_REFUSED_CODE,
  CAMPAIGN_TOGGLE_FAILURE_MESSAGES,
  CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES,
  LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE,
  META_AD_SET_BLOCKED_STALE_REASON,
  META_AD_SET_CONFLICT_MESSAGE,
  META_AD_SET_DELIBERATE_PAUSE_ADVICE,
  META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED,
  META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE,
  META_AD_SET_RESUME_BLOCKED_DEGRADED_REASON,
  META_AD_SET_STATUS_OUTCOME_UNCONFIRMED,
  META_AD_SET_STATUS_UNCONFIRMED_CODE,
  META_AD_SET_UNCONFIRMED_MESSAGE,
  META_AD_SETS_UNAVAILABLE_UNPROVISIONED_REASON,
  MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE,
  CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE,
  campaignResumeAdoptedReason,
  campaignResumeRefusedAdoptedMessage,
  campaignResumeRefusedMessage,
} from '@lfx-one/shared/constants';
import { REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE } from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import {
  BriefMetrics,
  BriefMetricsActionItem,
  CampaignBidUpdateResult,
  CampaignBudgetUpdateResult,
  CampaignIndexDoc,
  CampaignNegativeKeywordsResult,
  CampaignRow,
  CampaignServiceMetaAdSet,
  CampaignServiceMetaAdSets,
  CampaignServiceSettingsReadback,
  CampaignStatusUpdateResult,
  MetaAdAddContent,
  RedditEntityPanelRequest,
} from '@lfx-one/shared/interfaces';
import { CampaignKeywordTargetingService } from '@services/campaign-keyword-targeting.service';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { CampaignService } from '@services/campaign.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignBidFormComponent } from '../campaign-bid-form/campaign-bid-form.component';
import { LinkedInEndDateFormComponent } from '../linkedin-end-date-form/linkedin-end-date-form.component';
import { LinkedInTargetingUpdateFormComponent } from '../linkedin-targeting-update-form/linkedin-targeting-update-form.component';
import { RedditTargetingUpdateFormComponent } from '../reddit-targeting-update-form/reddit-targeting-update-form.component';
import { MetaAdAddFormComponent } from '../meta-ad-add-form/meta-ad-add-form.component';
import { CampaignSettingsDrawerComponent } from '../campaign-settings-drawer/campaign-settings-drawer.component';
import { CampaignBudgetFormComponent } from '../campaign-budget-form/campaign-budget-form.component';
import { CampaignKeywordTargetingPanelComponent } from '../campaign-keyword-targeting-panel/campaign-keyword-targeting-panel.component';
import { CampaignLiveMetricsComponent } from '../campaign-live-metrics/campaign-live-metrics.component';
import { CampaignNegativeKeywordsFormComponent } from '../campaign-negative-keywords-form/campaign-negative-keywords-form.component';
import { MetaAdSetsPanelComponent } from '../meta-ad-sets-panel/meta-ad-sets-panel.component';
import { MicrosoftKeywordsTableComponent } from '../microsoft-keywords-table/microsoft-keywords-table.component';
import { RedditEntitiesPanelComponent } from '../reddit-entities-panel/reddit-entities-panel.component';
import { RedditKeywordsTableComponent } from '../reddit-keywords-table/reddit-keywords-table.component';
import { OptimizationTabComponent } from './optimization-tab.component';
import { OptimizationWriteStateService } from './optimization-write-state.service';

/**
 * Pause/resume from the Optimize tab (LFXV2-3224).
 *
 * These assertions are about the three places this UI could state something false, each of which
 * is a claim about money the user acts on:
 *
 *   1. Rendering "no campaigns" over a FAILED read, for campaigns that may be spending.
 *   2. Rendering a transition the service declined to record (`created_degraded`).
 *   3. Rendering a pause as successful when the request failed, so someone stops watching a
 *      campaign that is still running.
 *
 * The layout is not covered here — that needs a browser. What is covered is every branch where
 * the component decides WHAT to say.
 */
describe('OptimizationTabComponent — pause/resume (LFXV2-3224)', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let updateCampaignStatus: ReturnType<typeof vi.fn>;
  // The toggle now reports its outcome through the app-root toast as well as the row, because the
  // request outlives this component. Captured so the announcement can be asserted rather than
  // merely not-crashing.
  let messageAdd: ReturnType<typeof vi.fn>;

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'google-ads',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  beforeEach(async () => {
    updateCampaignStatus = vi
      .fn()
      .mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused' }));
    messageAdd = vi.fn();

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: messageAdd } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignStatus,
            // A LinkedIn row with a bid reads its live bid currency (#7397).
            getCampaignSettings: vi.fn().mockReturnValue(
              of({
                campaign_id: 'c-1',
                platform_campaign_id: '612',
                platform: 'linkedin-ads',
                read_at: '',
                fields: [{ field: 'unit_cost_currency', upstream: 'EUR', comparison: 'unknown' }],
                diverged_count: 0,
                unknown_count: 0,
              })
            ),
            // The tab loads its own monitor data on init; stub the reads it makes so the
            // component constructs without reaching the network.
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            getLinkedInMonitor: vi.fn().mockReturnValue(of(null)),
            getRedditMonitor: vi.fn().mockReturnValue(of(null)),
            getMetaMonitor: vi.fn().mockReturnValue(of(null)),
            executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  // `toggleEnabled` defaults to TRUE here so the existing cases keep testing what they were
  // written to test — status and platform behaviour — rather than all collapsing onto the new
  // deployment gate. The flag-off case is asserted explicitly by its own test below.
  function render(campaigns: CampaignIndexDoc[] | null, stale = false, unavailable = false, toggleEnabled = true): void {
    fixture.componentRef.setInput('briefCampaigns', campaigns);
    fixture.componentRef.setInput('campaignsPossiblyStale', stale);
    fixture.componentRef.setInput('campaignsUnavailable', unavailable);
    fixture.componentRef.setInput('statusToggleEnabled', toggleEnabled);
    fixture.detectChanges();
  }

  // The distinction the whole section is built around. `null` is "not loaded, or the read failed";
  // rendering an empty state for it would assert the brief has no campaigns on the strength of a
  // failure.
  it('renders NOTHING for a null list, rather than an empty state', () => {
    render(null);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-controls"]')).toBeNull();
  });

  /**
   * The bidding campaign-service RECORDED (#3299), read-only on the row. Absent fields render
   * nothing — an unrecorded strategy is never shown as automatic — and only the two documented
   * strategies are echoed.
   */
  it('shows the recorded bidding read-only, and nothing when none is recorded', () => {
    render([
      doc({ id: 'c-1', platform: 'linkedin-ads', platform_campaign_id: '612', bidding_strategy: 'manual', max_cpc_bid: 2.5 }),
      doc({ id: 'c-2', platform: 'meta-ads', bidding_strategy: 'automatic' }),
      doc({ id: 'c-3', platform: 'reddit-ads' }),
      doc({ id: 'c-4', platform: 'meta-ads', bidding_strategy: 'Manual' }),
    ]);

    const bidding = (id: string): string | null =>
      (fixture.nativeElement.querySelector(`[data-testid="optimization-campaign-bidding-${id}"]`) as HTMLElement | null)?.textContent?.trim() ?? null;
    // LinkedIn's bid is labelled with the currency its live settings report (#7397).
    expect(bidding('c-1')).toBe('Bidding: manual · max CPC bid 2.5 EUR');
    expect(bidding('c-2')).toBe('Bidding: automatic');
    expect(bidding('c-3')).toBeNull();
    expect(bidding('c-4')).toBeNull();
  });

  it('renders an empty state only when the read succeeded and returned nothing', () => {
    render([]);

    const empty = fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-empty"]');
    expect(empty).not.toBeNull();
    expect(empty.textContent).toContain('No campaigns');
  });

  // Indexing is asynchronous. Moments after a create the list is legitimately empty, and saying
  // "no campaigns" there would tell someone their spend does not exist.
  it('softens the empty state while the list may not be indexed yet', () => {
    render([], true);

    const empty = fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-empty"]');
    expect(empty.textContent).toContain('take a little while to appear');
  });

  it('lists each campaign with a toggle', () => {
    render([doc(), doc({ id: 'c-2', campaign_name: 'KubeCon NA', platform: 'linkedin-ads' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]')).not.toBeNull();
  });

  // `enabled` is deliberately absent: it is a Google Ads platform word, not a status
  // campaign-service ever writes, so it belongs with the unknown statuses that fail closed.
  it.each([
    ['created', 'Pause'],
    ['paused', 'Resume'],
  ])('offers %s → %s', (status, label) => {
    render([doc({ status })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent.trim()).toContain(label);
  });

  // Drives the malformed value through the REAL `campaignRows` computed, not through
  // `campaignToggleAction` in isolation. That distinction is the whole finding: the shared helper
  // was already guarded, and the crash simply moved to `unavailableReasonFor`, which the isolated
  // test could not see. A row-level assertion is what fails when any single consumer regresses.
  //
  // The status is typed `string`, so a non-string can only arrive by the route it actually takes
  // in production — the BFF spreading an unvalidated index doc through — and the cast reproduces
  // that wire shape rather than inventing a new one.
  it.each([
    ['a number', 7],
    ['null', null],
    ['undefined', undefined],
    ['an object', {}],
  ])('renders every row when status is %s, instead of blanking the section', (_label, bad) => {
    render([doc({ status: bad as unknown as string }), doc({ id: 'c-2', campaign_name: 'KubeCon NA', status: 'created' })]);

    // The malformed row survives and fails closed...
    const broken = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(broken).not.toBeNull();
    expect(broken.disabled).toBe(true);
    // ...with the unknown-status wording, NOT a new branch of its own.
    expect(fixture.nativeElement.textContent).toContain('not in a state that can be paused or resumed');
    // ...and, the point of the finding, the healthy sibling still renders.
    const healthy = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]');
    expect(healthy).not.toBeNull();
    expect(healthy.textContent.trim()).toContain('Pause');
  });

  // The visible text is just "Pause", which is unambiguous beside its row and useless out of
  // context: a screen-reader user moving button-to-button hears "Pause" N times with no way to
  // tell the campaigns apart. The label must NAME the campaign and CONTAIN the visible word, so
  // speech input ("click Pause") still matches.
  it('names the campaign in the accessible label, keeping the visible word', () => {
    render([doc({ campaign_name: 'KubeCon EU', status: 'created' }), doc({ id: 'c-2', campaign_name: 'KubeCon NA', status: 'paused' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').getAttribute('aria-label')).toBe('Pause KubeCon EU');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').getAttribute('aria-label')).toBe('Resume KubeCon NA');
  });

  // A dangling aria-describedby is worse than none: it points assistive tech at an element that
  // does not render. The row's error only exists after a failure, so the reference must appear
  // with it and not before.
  it('associates the error with its button only once an error exists', () => {
    render([doc({ etag: undefined })]);
    const button = () => fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');

    expect(button().getAttribute('aria-describedby')).toBeNull();

    button().click();
    fixture.detectChanges();

    const described = button().getAttribute('aria-describedby');
    expect(described).toBe('campaign-error-c-1');
    // The referenced element must actually be in the DOM — that is what makes it not dangling.
    expect(fixture.nativeElement.querySelector(`#${described}`)).not.toBeNull();
  });

  it('sends the row etag as the validator, not one cached elsewhere', () => {
    render([doc({ version: 9, etag: '"9"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();

    expect(updateCampaignStatus).toHaveBeenCalledWith(
      expect.objectContaining({ projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', status: 'PAUSED', etag: '"9"' })
    );
  });

  // Upstream answers a missing If-Match with 428. Refusing here names the cause instead of
  // spending a round trip to be told.
  it('refuses a row with no etag without calling the service', () => {
    render([doc({ etag: undefined })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(updateCampaignStatus).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).not.toBeNull();
  });

  // Pausing a `created_degraded` campaign pauses it UPSTREAM while deliberately leaving the row's
  // status unchanged. Echoing the request would claim a transition the service declined to record.
  it('renders the service status, not the requested one, for a degraded campaign', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'created_degraded' })
    );
    render([doc()]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // Asserted through what the ROW RENDERS, not a private method: the claim under test is what
    // the user is told, and a component that computed this correctly but rendered something else
    // would still be lying.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-controls"]').textContent).toContain('created_degraded');
  });

  // The blocking defect dealako found (#1586). campaign-service bumps the row's version on a
  // successful toggle, so the etag the row was READ with dies the moment the first pause commits.
  // Replaying it earns a 412 that surfaces as a generic failure reading like a concurrent edit —
  // and pause-then-resume is the entire two-step interaction this feature exists to enable.
  it('chains the FRESH etag into a second toggle of the same row', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"10"' })
    );
    render([doc({ version: 9, etag: '"9"' })]);

    const button = () => fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    button().click();
    fixture.detectChanges();

    // The row now offers Resume, which is the second half of the interaction.
    expect(button().textContent).toContain('Resume');

    button().click();

    expect(updateCampaignStatus).toHaveBeenCalledTimes(2);
    // The SECOND call must carry the etag the FIRST one returned. Asserting the value rather than
    // the key: `expect.objectContaining({ etag: expect.anything() })` would pass on the stale one.
    expect(updateCampaignStatus.mock.calls[1][0]).toEqual(expect.objectContaining({ etag: '"10"', status: 'ACTIVE' }));
  });

  // A toggle that returns no etag (the legacy per-platform path has no row) must fall back to the
  // INDEXED etag, not to '' — the latter would trip the pre-flight refusal on a row that has a
  // perfectly good validator.
  it('falls back to the indexed etag when a toggle returns none', () => {
    updateCampaignStatus.mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused' }));
    render([doc({ version: 9, etag: '"9"' })]);

    const button = () => fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    button().click();
    fixture.detectChanges();
    button().click();

    expect(updateCampaignStatus).toHaveBeenCalledTimes(2);
    expect(updateCampaignStatus.mock.calls[1][0]).toEqual(expect.objectContaining({ etag: '"9"' }));
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
  });

  // The minor finding: `created_degraded` is LIVE AND SPENDING, and upstream refuses to resume it
  // with 409. Classifying it as stopped offers the one action that cannot succeed, on exactly the
  // campaign where an operator most needs the pause lever.
  it('offers PAUSE for a campaign indexed as created_degraded', () => {
    render([doc({ status: 'created_degraded' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.textContent).toContain('Pause');
    expect(button.getAttribute('aria-label')).toBe('Pause KubeCon EU');

    button.click();

    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'PAUSED' }));
  });

  // The most expensive lie available to this component: reporting a pause that did not happen
  // would stop someone watching a campaign that is still spending.
  it('keeps the old status and says so when the toggle fails', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'Internal server error', code: 'INTERNAL_SERVER_ERROR' } }))
    );
    render([doc({ status: 'created' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // Still offering Pause — the action that did not happen.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Pause');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent).toContain('still running');
  });

  // A failed RESUME leaves the campaign PAUSED. Saying "it has not been paused" there is the exact
  // inversion of the outcome — it describes a campaign that is spending when the campaign is dark.
  it('words a failed resume from what actually happened, not from the pause case', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'Internal server error', code: 'INTERNAL_SERVER_ERROR' } }))
    );
    render([doc({ status: 'paused' })]);

    const button = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button().textContent).toContain('Resume');

    button().click();
    fixture.detectChanges();

    const message = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent;
    expect(message).toContain('Could not resume');
    expect(message).toContain('still paused');
    // The inversion, named: a failed resume must never claim anything about a pause.
    expect(message).not.toContain('has not been paused');
    expect(message).not.toContain('still running');
  });

  /**
   * A 412 is the ONE failure for which "try again" names an action that provably cannot work.
   *
   * The fresh etag is written only on the success arm, so after a refused toggle the row falls
   * back to `toggledEtag()[id] ?? campaign.etag` — the same dead validator the server just
   * rejected. Clicking again replays it and earns the same 412. The remedy is a re-read, and the
   * copy has to say so.
   *
   * Note this is the THIRD-PARTY concurrent edit only. The self-inflicted 412 (pause-then-resume
   * replaying this row's read-time etag) is already prevented by the `toggledEtag` cache, which
   * has its own tests above.
   */
  it('tells the user to refresh, not retry, when the toggle is refused with 412', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } })
      )
    );
    render([doc({ status: 'created' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const message = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent;
    expect(message).toContain('Someone else changed this campaign');
    expect(message).toContain('Refresh');
    // The whole point: the futile instruction must be GONE, not merely accompanied.
    expect(message).not.toContain('It is still running — try again.');
  });

  /**
   * The named remedy has to be reachable. Copy that says "refresh the campaign list" while the tab
   * offers no refresh is a different flavour of the same defect — it moves the dead end one step
   * later. Wired to the EXISTING `retryCampaigns` output, which is the parent's re-read path.
   */
  it('offers the list re-read the 412 copy tells the user to perform', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } })
      )
    );
    render([doc({ status: 'created' })]);
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
    const retry = vi.fn();
    fixture.componentInstance.retryCampaigns.subscribe(retry);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-refresh"]').click();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  /**
   * The other half of the branch, and the reason it must be asserted separately: a fix that simply
   * replaced the per-direction copy with the conflict copy would pass the 412 test above while
   * telling someone whose pause failed on a 500 that a stranger moved their campaign.
   */
  it.each([
    [500, 'created', 'Could not pause this campaign. It is still running — try again.'],
    [409, 'created', 'Could not pause this campaign. It is still running — try again.'],
    [500, 'paused', 'Could not resume this campaign. It is still paused — try again.'],
    [409, 'paused', 'Could not resume this campaign. It is still paused — try again.'],
  ])('keeps the per-direction copy for a BFF %s failure on a %s campaign', (status, campaignStatus, expected) => {
    updateCampaignStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status, statusText: 'nope', error: { error: 'refused', code: 'X' } })));
    render([doc({ status: campaignStatus })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent).toContain(expected);
    // And no conflict banner: nothing proved this list is stale.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  // campaign-service refuses ACTIVATE on every adopted campaign (409). The BFF re-codes that answer
  // CAMPAIGN_RESUME_REFUSED with a message naming where to resume, which replaces the "try again"
  // copy, which cannot help an adopted campaign. Branched on the code, so any other 409 keeps the per-direction copy.
  it('shows the BFF message for a resume refused as CAMPAIGN_RESUME_REFUSED, not "try again"', () => {
    const refusal = campaignResumeRefusedMessage('LinkedIn Ads', 'campaign is not fully provisioned');
    updateCampaignStatus.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: refusal, code: CAMPAIGN_RESUME_REFUSED_CODE } }))
    );
    render([doc({ status: 'paused', platform: 'linkedin-ads' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const message = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent;
    expect(message).toContain(refusal);
    expect(message).toContain('resume it in LinkedIn Ads itself');
    expect(message).not.toContain('try again.');
    // Still offering Resume, and no conflict banner: nothing proved this list is stale.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Resume');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  // The BFF's CAMPAIGN_RESUME_REFUSED_ADOPTED (campaign-service's 409 `reason: campaign_adopted`)
  // replaces the "try again" copy the same way, with the unhedged message.
  it('shows the BFF message for a resume refused as CAMPAIGN_RESUME_REFUSED_ADOPTED', () => {
    const refusal = campaignResumeRefusedAdoptedMessage('Reddit Ads');
    updateCampaignStatus.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: refusal, code: CAMPAIGN_RESUME_REFUSED_ADOPTED_CODE } }))
    );
    render([doc({ status: 'paused', platform: 'reddit-ads' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const message = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent;
    expect(message).toContain('This campaign was adopted from Reddit Ads');
    expect(message).not.toContain('try again.');
  });

  describe('an adopted campaign', () => {
    // campaign-service never resumes an adopted campaign (409 `campaign_adopted`), so a row it marks
    // `adopted: true` withholds Resume up front: aria-disabled (still focusable), described, inert.
    it('shows Resume aria-disabled and described, and a click sends nothing', () => {
      render([doc({ status: 'paused', platform: 'linkedin-ads', adopted: true })]);

      const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
      const reason = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-resume-adopted-c-1"]');
      expect(button.textContent).toContain('Resume');
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      expect(reason.textContent.trim()).toBe(campaignResumeAdoptedReason('LinkedIn Ads'));
      expect(reason.textContent).toContain(
        'This campaign was adopted from LinkedIn Ads, so LFX One can pause it but not resume it — resume it in LinkedIn Ads itself.'
      );
      expect(button.getAttribute('aria-describedby')?.split(' ')).toContain(reason.id);

      button.click();
      fixture.detectChanges();

      expect(updateCampaignStatus).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
    });

    it('keeps Pause available on a running adopted campaign', () => {
      render([doc({ status: 'created', platform: 'linkedin-ads', adopted: true })]);

      const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
      expect(button.textContent).toContain('Pause');
      expect(button.getAttribute('aria-disabled')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-resume-adopted-c-1"]')).toBeNull();

      button.click();
      fixture.detectChanges();

      expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
    });

    it('leaves Resume as today when adopted is absent', () => {
      render([doc({ status: 'paused', platform: 'linkedin-ads' })]);

      const button: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
      expect(button.getAttribute('aria-disabled')).toBeNull();
      expect(button.getAttribute('aria-describedby')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-resume-adopted-c-1"]')).toBeNull();

      button.click();
      fixture.detectChanges();

      expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
    });
  });

  // A non-HTTP failure — a thrown TypeError, an rxjs error with no status — must not be mistaken
  // for a concurrent edit. `err.status` on a plain Error is `undefined`, and a fix that read the
  // property without the type guard would compare `undefined === 412` and land here by luck
  // rather than by design; this pins the behaviour either way.
  it('does not claim a concurrent edit for a failure that carries no HTTP status', () => {
    updateCampaignStatus.mockReturnValue(throwError(() => new Error('upstream unavailable')));
    render([doc({ status: 'created' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent).toContain(
      CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES.pause
    );
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  // The toggle is classified like every other lever. Nothing the BFF wrote says these were refused,
  // so the toggle may have reached the platform: never "it is still running", and a proxy's 412 is
  // not proof of a concurrent edit either.
  it.each([
    ['no answer at all', 'created', 0, null, CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES.pause],
    ["a proxy's HTML 403", 'paused', 403, '<html>Forbidden</html>', CAMPAIGN_TOGGLE_UNCONFIRMED_MESSAGES.resume],
  ])('reports %s on a %s campaign as unconfirmed, with a warning toast', (_label, campaignStatus, status, body, expected) => {
    updateCampaignStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error: body })));
    render([doc({ status: campaignStatus })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const message = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent;
    expect(message).toContain(expected);
    expect(message).not.toContain('still running');
    expect(message).not.toContain('still paused');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: expected, sticky: true }));
  });

  // The class this finding is about, not the instance. Every status campaign-service refuses with
  // `CampaignStatusToggleable` must be UNAVAILABLE — a two-state row files them under Resume and
  // offers an action guaranteed to 409.
  it.each(['pending', 'group_created', 'unconfirmed'])('disables the toggle for the non-toggleable status %s', (status) => {
    render([doc({ status })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.textContent).not.toContain('Resume');
    expect(button.disabled).toBe(true);

    const reason = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]');
    expect(reason).not.toBeNull();
    expect(reason.textContent.trim().length).toBeGreaterThan(0);

    button.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  // Fails CLOSED. `campaigns.status` is unconstrained TEXT upstream, so a status this UI has never
  // seen must land on unavailable rather than on the Resume button that would 409.
  it('treats an unknown status as unavailable rather than resumable', () => {
    render([doc({ status: 'some_future_status' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(true);
    expect(button.textContent).not.toContain('Resume');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]')).not.toBeNull();
  });

  // `paused` is the one status that genuinely SHOULD offer Resume — the guard above must not have
  // swallowed the real resume case along with the doomed ones.
  it('still offers RESUME for a paused campaign', () => {
    render([doc({ status: 'paused' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.textContent).toContain('Resume');
    expect(button.disabled).toBe(false);

    button.click();

    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'ACTIVE' }));
  });

  // `created_degraded` is the asymmetric one: spending (so Pause) but refused a resume with 409.
  // It must stay PAUSEABLE, not be swept into unavailable by the new three-state model.
  it('keeps created_degraded pauseable rather than marking it unavailable', () => {
    render([doc({ status: 'created_degraded' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Pause');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]')).toBeNull();
  });

  // `enabled` is a Google Ads platform word; campaign-service never writes it to `campaigns.status`
  // (the string does not appear in internal/domain/model at all). Listing it as running mapped a
  // value the index cannot produce onto Pause — the fail-OPEN direction. It must fail closed like
  // any other unknown status. Asserting the button is disabled is not enough on its own: the
  // assertion that binds is that a click DISPATCHES NOTHING.
  it('treats enabled as unknown rather than running, dispatching nothing', () => {
    render([doc({ status: 'enabled' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(true);
    expect(button.textContent).not.toContain('Pause');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]')).not.toBeNull();

    button.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  // Platform, not just status. A platform outside TOGGLEABLE_CAMPAIGN_PLATFORMS is refused by the
  // BFF's CAMPAIGN_SERVICE_STATUS_PLATFORMS outright, so status alone would enable a doomed
  // button. Every paid platform is toggleable now that adopted X campaigns are, so the subject is
  // a platform string this app does not know.
  it.each(['tiktok-ads'])('disables the toggle for the unsupported platform %s', (platform) => {
    render([doc({ platform, status: 'created' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(true);
    expect(button.textContent).not.toContain('Pause');

    // The reason must name the PLATFORM. The status reason would tell an operator to wait for
    // something that resolves itself, which is false here — no waiting produces the button.
    const reason = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]');
    expect(reason.textContent).toContain('not available for this platform');

    button.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  // Microsoft (LFXV2-3312) and X are offered for pause. X's CREATE stays disabled, but an adopted
  // X campaign is live and spending, so the toggle is decoupled from the create flag: a `created`
  // X row must be pausable from this tab.
  it.each(['microsoft-ads', 'twitter-ads'])('enables the toggle for %s', (platform) => {
    render([doc({ platform, status: 'created' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]')).toBeNull();
  });

  it('offers Pause on a running X row and dispatches PAUSED', () => {
    render([doc({ platform: 'twitter-ads', status: 'created' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Pause');

    button.click();
    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ platform: 'twitter-ads', status: 'PAUSED' }));
  });

  // TW4: an X row created from LFX One resumes there like any other platform's.
  it('offers Resume on a paused X row and dispatches ACTIVE', () => {
    render([doc({ platform: 'twitter-ads', status: 'paused' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Resume');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]')).toBeNull();

    button.click();
    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ platform: 'twitter-ads', status: 'ACTIVE' }));
  });

  // The platform guard must not swallow the platforms this app DOES offer — the mutation that
  // makes every row unavailable would pass the test above while breaking the feature entirely.
  it.each(['google-ads'])('still offers Pause on the supported platform %s', (platform) => {
    render([doc({ platform, status: 'created' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Pause');

    button.click();
    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'PAUSED' }));
  });

  // The list read is UNGATED while the toggle route refuses every UUID unless
  // LFX_CUTOVER_CAMPAIGN_SERVICE_STATUS_TOGGLE is on. The chart now ships it "true", but the flag
  // is read per request from the environment, so a values override or a not-yet-rolled pod still
  // produces the off case — and that deployment is precisely the one that would otherwise render
  // controls that can only 400.
  // The binding assertion is that the click DISPATCHES NOTHING, not merely that a flag is set.
  it('disables every toggle when the deployment has not enabled status changes', () => {
    render([doc({ status: 'created' }), doc({ id: 'c-2', status: 'paused' })], false, false, false);

    const pauseRow = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    const resumeRow = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]');
    expect(pauseRow.disabled).toBe(true);
    expect(resumeRow.disabled).toBe(true);

    // The reason must name the DEPLOYMENT. A status or platform reason would send the operator
    // hunting for a fault in a campaign that is perfectly healthy.
    const reason = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-unavailable-c-1"]');
    expect(reason.textContent).toContain('not enabled for this deployment');

    pauseRow.click();
    resumeRow.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  // Failure-as-absence. A null list means "not loaded" AND "the read failed", and rendering
  // nothing for both makes a Query Service outage look like a fresh page.
  it('states a failed read rather than rendering it as absence', () => {
    render(null, false, true);

    const banner = fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-unavailable"]');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('could not be loaded');
    // Still no empty state: a failed read cannot support "this brief has no campaigns".
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-empty"]')).toBeNull();
  });

  it('offers a retry on a failed read', () => {
    render(null, false, true);
    const retried = vi.fn();
    fixture.componentInstance.retryCampaigns.subscribe(retried);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-retry"]').click();

    expect(retried).toHaveBeenCalledTimes(1);
  });

  // The other side of the same distinction: a genuine empty must NOT be dressed as a failure.
  it('does not report a failure for a genuinely empty list', () => {
    render([]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-unavailable"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-empty"]')).not.toBeNull();
  });

  /**
   * The 412 RECOVERY path (LFXV2-3224 review).
   *
   * The defect these cover is not that the banner appears — that is asserted above — but that
   * nothing ever took it away, and that the etag cache outlived the list it was minted against.
   * Both are only observable ACROSS a refresh, which is why every case here drives the refresh the
   * way the parent actually performs it rather than calling a clear method.
   *
   * `loadBriefCampaigns` (campaigns.component.ts) sets `briefCampaigns` to `null` synchronously on
   * entry and then to the fetched array on the response arm, so the input this tab sees goes
   * `[rows] → null → [freshRows]`. `refreshFromParent` replays exactly that sequence. A test that
   * pushed the fresh array in one step would still pass against a fix keyed on any input change,
   * but would not prove the fix survives the interim `null` the real path goes through.
   *
   * The component is NOT re-created between the 412 and the refresh, deliberately: it lives under
   * the parent's `@case ('optimization')` and the refresh keeps the user on that tab, so a fix
   * that relied on destruction would be testing a lifecycle the operator never triggers.
   */
  function refreshFromParent(freshCampaigns: CampaignIndexDoc[]): void {
    // Exactly what `loadBriefCampaigns` does on entry, before its request is dispatched.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.detectChanges();
    // ...and what its `next` arm does when the re-read lands.
    fixture.componentRef.setInput('briefCampaigns', freshCampaigns);
    fixture.detectChanges();
  }

  function conflict(): void {
    updateCampaignStatus.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } })
      )
    );
  }

  it('clears the conflict banner when the refresh it asked for delivers a new list', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    // The precondition. Without this the assertion below could pass on a banner that never showed.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    refreshFromParent([doc({ status: 'created', etag: '"7"' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  /**
   * The sharper half, and the one a banner-only fix would leave behind.
   *
   * `toggledEtag` is preferred over the row's own etag, so a SUCCESSFUL toggle followed by a
   * refresh must not keep sending the etag from that toggle: the fresh doc carries the current
   * validator and the cached one is dead upstream. The assertion is on the etag the service was
   * ASKED for, not merely on the absence of an error — a component that swallowed the difference
   * would still render fine while sending the wrong `If-Match`.
   *
   * The two etags are deliberately DIFFERENT values ('"9"' vs '"12"'), and neither equals the
   * row's original '"3"'. If the fixture reused one string the assertion would hold for both the
   * fixed and the broken component, which is exactly the vacuous shape this file has been bitten
   * by before.
   */
  it('sends the re-read etag, not the stale session etag, on the toggle after a refresh', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' })
    );
    render([doc({ status: 'created', etag: '"3"' })]);

    // First toggle succeeds and caches the fresh etag '"9"'.
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"3"');

    // The list is then re-read and comes back at version 12 — someone else moved it too.
    refreshFromParent([doc({ status: 'paused', etag: '"12"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // The whole finding: '"9"' is the dead session validator, '"12"' is what the refresh fetched.
    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"12"');
    expect(updateCampaignStatus.mock.calls[1][0].etag).not.toBe('"9"');
  });

  /**
   * The end-to-end loop dealako and cursor each described from one end: 412 → follow the banner →
   * toggle again. Before the fix the second toggle replayed the same dead etag and earned another
   * 412, so the UI's own named remedy changed nothing.
   */
  it('lets a toggle refused with 412 succeed after the operator refreshes', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).not.toBeNull();

    // The refresh the banner told them to perform, returning the version the other editor wrote.
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"15"' })
    );
    refreshFromParent([doc({ status: 'created', etag: '"14"' })]);

    // The stale row error must be gone too — it described an attempt against a list that no
    // longer exists, and leaving it renders a failure beside rows that were just re-read.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"14"');
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  /**
   * The clear is scoped to DELIVERED data. A refresh that fails leaves the parent at `null` plus
   * `campaignsUnavailable`, and nothing was re-read — so the etags in hand are still the stale
   * ones and the conflict warning is still true. Clearing there would drop the warning while the
   * condition it describes persists, which is strictly worse than the original bug: the operator
   * would toggle against a list nobody refreshed, with no banner to say so.
   */
  it('keeps the conflict banner when the refresh itself fails', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // What `loadBriefCampaigns`'s error arm produces: null list, unavailable flag, no rows.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.componentRef.setInput('campaignsUnavailable', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
  });

  /**
   * A refresh must not erase the outcome of a write that has not answered yet.
   *
   * A toggle dispatched before the refresh landed still owns its id: its response arms write
   * `toggledEtag`, `toggledStatus` and `toggleError` for that campaign AFTERWARDS. So the refresh
   * has to leave that row's keys alone — it has no information about a write that has not answered.
   *
   * Asserted on the ETAG the NEXT toggle sends, not on the error message. The message is written
   * by the response arm after the refresh, so it renders whether or not the refresh cleared it —
   * an assertion on it would pass against a component with no in-flight gate at all, which is
   * precisely the vacuous shape this file has to avoid. The etag is different: the in-flight
   * toggle's own success writes '"31"', the refresh delivered '"20"', and only a component that
   * preserved the in-flight row's entry sends '"31"' on the following click.
   */
  it('keeps the etag returned by a toggle that was still in flight when a refresh landed', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // The refresh lands while that toggle is still out. Its row is pending, so its keys stay.
    refreshFromParent([doc({ status: 'created', etag: '"20"' })]);

    // Only now does the in-flight write answer, with the validator it minted upstream.
    inFlight.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"31"' });
    inFlight.complete();
    fixture.detectChanges();

    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'ACTIVE', success: true, serviceStatus: 'active', etag: '"32"' })
    );
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // '"31"' is the live validator this campaign actually holds; '"20"' predates the write that
    // was in flight, so sending it would 412 a campaign nobody else touched.
    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"31"');
    expect(updateCampaignStatus.mock.calls[1][0].etag).not.toBe('"20"');
  });

  /**
   * The other half of the in-flight gate: a FAILURE that answers after the refresh must still be
   * shown. The operator has not seen it yet, so the refresh must not be what swallows it.
   */
  it('still reports a failure that answers after the refresh landed', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    refreshFromParent([doc({ status: 'created', etag: '"20"' })]);

    inFlight.error(new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }));
    fixture.detectChanges();

    const error = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]');
    expect(error).not.toBeNull();
    expect(error.textContent).toContain('Someone else changed this campaign');
  });

  /**
   * FINDING 1: an eventually-consistent re-read is not proof the conflict resolved.
   *
   * `listBriefCampaigns` reads the QUERY SERVICE index and derives each etag from the indexed
   * `version`, while a toggle writes through campaign-service, which bumps that version at once.
   * Indexing is asynchronous, so a refresh issued immediately after a 412 can hand back a NEW
   * ARRAY carrying the SAME version that was just rejected.
   *
   * The fixture is built to make that the ONLY difference: same id, same status, same etag as the
   * pre-refresh row, delivered as a distinct array object. A component keyed on array identity
   * clears here and re-arms the loop; one keyed on the etag changing correctly concludes nothing
   * moved. Asserting the etag SENT is what keeps this honest — a "stale" fixture carrying a
   * different etag would pass for the wrong reason.
   */
  it('keeps the conflict banner when the re-read returns the same version it just rejected', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // A brand-new array object, but the index has not caught up: identical version.
    refreshFromParent([doc({ status: 'created', etag: '"3"' })]);

    // Nothing advanced, so nothing is proven — the warning has to stand.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
  });

  /**
   * The same skew, asserted on the wire rather than the banner: the cached validator must survive
   * a re-read that did not advance, because it remains the best etag available for that row.
   */
  it('keeps the cached validator when a re-read does not advance the version', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' })
    );
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // The index still reports version 3 — it has not seen the write that produced '"9"'.
    refreshFromParent([doc({ status: 'created', etag: '"3"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // '"9"' came from campaign-service and is AHEAD of the index; '"3"' is the version already
    // known to be behind. Sending '"3"' here is the re-armed 412 loop.
    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"9"');
    expect(updateCampaignStatus.mock.calls[1][0].etag).not.toBe('"3"');
  });

  /**
   * The complement, and the reason finding 1's fix is not simply "never clear": a row whose
   * indexed etag DID advance has demonstrably moved, so its stale state must still be dropped.
   * Without this, the fix for finding 1 could degenerate into clearing nothing at all.
   */
  it('still clears once the re-read actually advances the version', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    refreshFromParent([doc({ status: 'created', etag: '"8"' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
  });

  /**
   * FINDING 2: a toggle that ANSWERS inside the parent's `null` window.
   *
   * `loadBriefCampaigns` sets the input to `null` on entry and to the fetched array on the
   * response arm. A toggle dispatched beforehand can complete between those two pushes — and its
   * `next` arm clears `togglePending` BEFORE writing `toggledEtag`, so by the time the fresh array
   * lands the row is no longer pending yet holds a validator minted by campaign-service, which is
   * ahead of anything the index can report.
   *
   * This is distinct from the previously tested case of a toggle still OUTSTANDING at clear time.
   * That one had no entry to protect; this one does, which is why an in-flight-only guard does not
   * cover it.
   *
   * The delivered etag is deliberately DIFFERENT ('"5"') from the pre-refresh one, so the row does
   * qualify as advanced — proving the protection comes from the write itself, not from the row
   * happening to look unchanged.
   */
  it('keeps an etag written by a toggle that answered inside the refresh window', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // The parent begins its re-read: input goes null first.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.detectChanges();

    // The toggle answers HERE — inside the window, before the fresh array arrives.
    inFlight.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"11"' });
    inFlight.complete();
    fixture.detectChanges();

    // Now the re-read lands, at a version that IS newer than the pre-refresh one but still behind
    // the write that just completed.
    fixture.componentRef.setInput('briefCampaigns', [doc({ status: 'created', etag: '"5"' })]);
    fixture.detectChanges();

    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'ACTIVE', success: true, serviceStatus: 'active', etag: '"12"' })
    );
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"11"');
    expect(updateCampaignStatus.mock.calls[1][0].etag).not.toBe('"5"');
  });

  /**
   * Per-row scoping, stated directly: one row advancing must not drop another row's state. A
   * wholesale clear passes every single-row test above while still discarding a second campaign's
   * validator, which is a money-affecting write sent with the wrong `If-Match`.
   */
  it('clears only the rows whose version advanced, leaving the others intact', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-2', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"77"' })
    );
    render([doc({ id: 'c-1', status: 'created', etag: '"3"' }), doc({ id: 'c-2', status: 'created', etag: '"4"' })]);

    // c-2 is toggled and caches '"77"'.
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').click();
    fixture.detectChanges();

    // c-1 advances in the index; c-2 does not.
    refreshFromParent([doc({ id: 'c-1', status: 'created', etag: '"6"' }), doc({ id: 'c-2', status: 'created', etag: '"4"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').click();
    fixture.detectChanges();

    // c-2 never moved in the index, so its session validator is still the right one to send.
    expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"77"');
  });

  /**
   * `toggledStatus` survives a refresh the index has NOT caught up on.
   *
   * It records what the service CONFIRMED for a row, and it exists because the index lags a
   * toggle. A refresh moments after a pause legitimately returns the OLD status, so clearing the
   * overlay would render a campaign the operator just paused as running — the exact failure the
   * overlay was written to prevent.
   *
   * The lagging row is delivered at its ORIGINAL etag `"3"`, which is what "the index has not
   * caught up" actually looks like on the wire. An earlier version of this test delivered `"12"`
   * — an etag AHEAD of the toggle's own `"9"` — while calling it a lagging index. That fixture
   * was self-contradictory, and it is why the inverse defect below shipped: an advanced etag is
   * proof the index moved PAST this session's write, so the row it describes is not lagging at
   * all. Both halves are now tested, and they are distinguished by the only evidence available:
   * whether the delivered etag moved.
   */
  it('keeps a confirmed status overlay across a refresh that has not caught up yet', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' })
    );
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Resume');

    // The index has not caught up: the re-read reports the pre-pause status AT THE OLD VERSION.
    refreshFromParent([doc({ status: 'created', etag: '"3"' })]);

    // Still Resume — the overlay survived. Had it been cleared this would read Pause, telling
    // someone the campaign they just stopped is running.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Resume');
  });

  /**
   * ...and it is DROPPED once the index proves it moved past this session's write.
   *
   * The inverse of the case above, and the one that was inverted. Clearing the cached etag while
   * keeping the status it was minted with let the row render a confident falsehood: this session
   * pauses at v4, another actor resumes at v5, the refresh adopts v5's etag — and the row went on
   * showing `paused` and offering Resume for a campaign that is spending.
   *
   * The two are one claim about one version, so they are dropped together. The delivered status
   * is deliberately the OPPOSITE of the overlay's, and the assertion is on the ACTION the button
   * offers rather than on the label alone: a row that wrongly believes it is paused offers
   * Resume, which is the click that would actually cost money here.
   */
  it('drops the status overlay once a delivered etag proves the index moved past it', () => {
    updateCampaignStatus.mockReturnValue(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"4"' })
    );
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    // The overlay is in force: the row shows the pause this session confirmed.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Resume');

    // Another actor resumed it at v5. The etag ADVANCED past this session's v4, so the delivered
    // row — not the overlay — is the authority.
    refreshFromParent([doc({ status: 'created', etag: '"5"' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.textContent).toContain('Pause');
    expect(button.textContent).not.toContain('Resume');
    // And the row's rendered status follows the authoritative list rather than the dropped overlay.
    expect(fixture.nativeElement.textContent).toContain('created');
  });

  /**
   * PER-ROW conflict state (second review round).
   *
   * Everything above proved the conflict CLEARS. These prove it clears for the right ROWS, which
   * a single list-wide boolean structurally cannot do: resolution is proved per row by the index
   * advancing, so one flag has to answer "is anything still conflicted?" from evidence about one
   * row, and gets it wrong in both directions.
   */
  describe('per-row conflict state', () => {
    const twoRows = (c1Etag: string, c2Etag: string): CampaignIndexDoc[] => [
      doc({ id: 'c-1', status: 'created', etag: c1Etag }),
      doc({ id: 'c-2', campaign_name: 'KubeCon NA', status: 'created', etag: c2Etag }),
    ];

    /**
     * The finding cursor and copilot each reported independently, which is the strong signal.
     *
     * With `c-1` conflicted, a refresh that still returns `c-1`'s rejected version but a NEWER one
     * for `c-2` proves nothing whatsoever about `c-1`. The old code called `clearConflictStateFor`
     * with `['c-2']` and set the list-wide flag false, hiding the banner and its Refresh control
     * while `c-1` still held the dead validator and per-row copy telling the operator to refresh.
     *
     * Asserted on the BANNER and on `c-1`'s cached validator, not on one of them: a fix that kept
     * the banner but still dropped `c-1`'s etag would leave the 412 loop armed behind a correct-
     * looking UI.
     */
    it('keeps the banner when an unrelated row advances but the conflicted one does not', () => {
      conflict();
      render(twoRows('"3"', '"5"'));
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

      // c-2 advanced (5 → 6); c-1 is still at the version that was just rejected.
      refreshFromParent(twoRows('"3"', '"6"'));

      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).not.toBeNull();
    });

    /**
     * The complement, so the fix cannot degenerate into "never clear when more than one row
     * exists": once the CONFLICTED row itself advances, the banner must go even though `c-2`
     * never moved at all.
     */
    it('clears the banner once the conflicted row itself advances', () => {
      conflict();
      render(twoRows('"3"', '"5"'));
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

      // Only c-1 moves this time.
      refreshFromParent(twoRows('"4"', '"5"'));

      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
    });

    /**
     * Two rows conflicted, one resolved: the banner is not a claim about a row, it is a claim that
     * SOMETHING is unresolved. It must survive a partial resolution and disappear only on the
     * last one — the property a boolean cannot express and a set gets for free.
     */
    it('holds the banner until every conflicted row has advanced', () => {
      conflict();
      render(twoRows('"3"', '"5"'));
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').click();
      fixture.detectChanges();

      // c-1 resolves, c-2 does not.
      refreshFromParent(twoRows('"4"', '"5"'));
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

      // Now c-2 resolves too.
      refreshFromParent(twoRows('"4"', '"6"'));
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
    });

    /**
     * Copilot on the template: after a 412 every row stayed enabled, so clicking the same row
     * resent the exact ETag just rejected and produced another 412 deterministically — while the
     * banner beside it said to refresh first.
     *
     * Asserted on the CONFLICTED row being disabled AND the untouched row staying enabled. The
     * second half is what stops the fix from over-reaching: the other rows' validators are
     * untested, not disproved, and withdrawing controls from campaigns that are spending on no
     * evidence would be its own defect.
     */
    it('disables only the conflicted row, leaving the others clickable', () => {
      conflict();
      render(twoRows('"3"', '"5"'));
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').disabled).toBe(false);
    });

    /**
     * The button must come BACK once the refresh proves the row advanced — a disable that never
     * lifts is a worse bug than the one it fixes, because the operator's only remedy is a page
     * reload. Asserted through the real refresh path.
     */
    it('re-enables the row once the refresh proves it advanced', () => {
      conflict();
      render([doc({ status: 'created', etag: '"3"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(true);

      refreshFromParent([doc({ status: 'created', etag: '"8"' })]);

      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(false);
    });

    /**
     * A toggle that ANSWERS after the context it was dispatched in is gone.
     *
     * `takeUntilDestroyed` does not fire on a foundation or brief switch — the component stays
     * mounted under `@case ('optimization')` — so an in-flight request outlives the context that
     * started it. Its response arms write `toggleError` and the conflicted-id set keyed by campaign
     * id alone, so a 412 landing after the switch re-arms the banner for a brief that was never
     * conflicted. Worse, that id is not in the new list, so no delivery can ever clear it: the
     * per-row clear only removes ids a delivered row advanced. A permanently latched banner — the
     * exact defect this PR exists to remove, reintroduced through the back door.
     *
     * Driven with a `Subject` so the response is delivered under test control, AFTER the switch.
     */
    it('ignores a 412 that lands after the brief has already changed', () => {
      const inFlight = new Subject<CampaignStatusUpdateResult>();
      updateCampaignStatus.mockReturnValue(inFlight.asObservable());
      render([doc({ status: 'created', etag: '"3"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();

      // The operator switches brief while the toggle is still out.
      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.componentRef.setInput('briefId', 'b-2');
      fixture.detectChanges();
      fixture.componentRef.setInput('briefCampaigns', [doc({ status: 'created', etag: '"5"' })]);
      fixture.detectChanges();

      // Only now does the abandoned request fail with a conflict.
      inFlight.error(new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }));
      fixture.detectChanges();

      // The new brief was never conflicted, and its row must stay usable.
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(false);
    });

    /**
     * The success arm needs the same guard, asserted on the CONFIRMED overlay rather than the
     * banner: a late success writes `toggledStatus` and `toggledEtag` for an id that now addresses
     * a different brief's row, so the new row would render a status it never reported.
     */
    it('ignores a late toggle success from an abandoned brief', () => {
      const inFlight = new Subject<CampaignStatusUpdateResult>();
      updateCampaignStatus.mockReturnValue(inFlight.asObservable());
      render([doc({ status: 'created', etag: '"3"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();

      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.componentRef.setInput('briefId', 'b-2');
      fixture.detectChanges();
      fixture.componentRef.setInput('briefCampaigns', [doc({ status: 'created', etag: '"5"' })]);
      fixture.detectChanges();

      inFlight.next({
        platform: 'google-ads',
        campaignId: 'c-1',
        newStatus: 'PAUSED',
        success: true,
        serviceStatus: 'paused',
        etag: '"9"',
      } as CampaignStatusUpdateResult);
      inFlight.complete();
      fixture.detectChanges();

      // The new brief's row is `created`, so it must still offer Pause — not the Resume that the
      // abandoned brief's confirmed pause would have overlaid onto it.
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').textContent).toContain('Pause');

      // And the next toggle must send the NEW brief's validator, not the leaked '"9"'.
      updateCampaignStatus.mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused' }));
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"5"');
    });

    /**
     * The handler's own guard, which the template disable hides from every click-driven test.
     *
     * Copilot asked for the handler to stay fail-closed "as well if it can be invoked outside the
     * template", and it can: `toggleCampaign` takes a `CampaignRow`, so any future caller — a
     * keyboard shortcut, a bulk action, a row re-rendered from a stale computed — reaches it
     * without passing through the disabled button. Driven by CALLING the handler, because a click
     * on a disabled button is a no-op and would pass against a component with no guard at all.
     *
     * Asserted on no request being dispatched, which is the whole point: the etag it would send is
     * already known dead, so the round trip is a guaranteed 412.
     */
    it('refuses a conflicted row when the handler is invoked outside the template', () => {
      conflict();
      render([doc({ status: 'created', etag: '"3"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(updateCampaignStatus).toHaveBeenCalledTimes(1);

      // Reach past the disabled button, the way a non-template caller would.
      const component = fixture.componentInstance as unknown as {
        campaignRows: () => CampaignRow[];
        toggleCampaign: (row: CampaignRow) => void;
      };
      const row = component.campaignRows()[0];
      expect(row.conflicted).toBe(true);
      component.toggleCampaign(row);
      fixture.detectChanges();

      // Still one call: the guard refused before dispatch rather than replaying the dead etag.
      expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]').textContent).toContain('Refresh the campaign list');
    });

    /**
     * Cursor's context-switch finding, driven the way the parent actually performs it.
     *
     * A foundation switch sets `briefCampaigns` to `null`, and when the new foundation has no
     * brief `loadBriefCampaigns` early-returns without dispatching a read — so NO list is ever
     * delivered. The delivery-based clear cannot reach that case, and the component stays mounted
     * under `@case ('optimization')` showing the previous foundation's banner over a context that
     * was never conflicted.
     *
     * The `null` push happens BEFORE the slug change here, matching the parent's real order:
     * the switch effect clears the list, then `loadBriefCampaigns` re-reads the new context.
     */
    it('drops the conflict banner when the foundation changes with no brief to read', () => {
      conflict();
      render([doc({ status: 'created', etag: '"3"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

      // The parent's foundation-switch path: list cleared, then the new context bound. No list
      // ever arrives, because the new foundation has no brief.
      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.componentRef.setInput('projectSlug', 'cncf');
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
    });

    /**
     * The same abandonment must drop the cached VALIDATORS, not merely the banner. An etag minted
     * against brief A is meaningless against brief B, and if the ids ever collide sending it would
     * be a write against the wrong campaign's version.
     *
     * Asserted on the etag the next toggle sends: '"5"' is brief B's own freshly-read validator;
     * '"9"' would be brief A's session leftover.
     *
     * The two briefs deliver the row at the SAME version ('"5"'), and that is what isolates this
     * to the context change. A differing version would advance the row on delivery, so the
     * per-row delivery clear would drop the validator on its own and the assertion would hold
     * against a component with no context handling at all — the vacuous shape this file has been
     * bitten by before. With the versions equal, delivery proves nothing and only abandoning on
     * the brief change can produce '"5"'.
     */
    it('abandons cached validators when the brief changes', () => {
      updateCampaignStatus.mockReturnValue(
        of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' })
      );
      render([doc({ status: 'created', etag: '"5"' })]);
      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();

      // A different brief in the same foundation, delivering a row that happens to share the id
      // AND the version — so nothing about the delivery itself proves the cached etag is stale.
      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.componentRef.setInput('briefId', 'b-2');
      fixture.detectChanges();
      fixture.componentRef.setInput('briefCampaigns', [doc({ status: 'created', etag: '"5"' })]);
      fixture.detectChanges();

      fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
      fixture.detectChanges();

      expect(updateCampaignStatus.mock.calls[1][0].etag).toBe('"5"');
      expect(updateCampaignStatus.mock.calls[1][0].etag).not.toBe('"9"');
    });
  });

  /**
   * Copilot's fail-open finding on row construction.
   *
   * `listBriefCampaigns` spreads index docs through unvalidated, so a doc missing `platform`
   * reaches the row builder as `undefined`. `campaignToggleAction` treats an absent platform as
   * "not asked" and answers on status alone — correct for a status-only caller, fail-OPEN here:
   * the row earned a live Pause button whose every click 400s, because the request omits
   * `body.platform` and the controller refuses it before dispatch.
   *
   * Asserted on the button being DISABLED and on no request being made, rather than on the label:
   * a fix that merely relabelled the button would still let the click through.
   */
  it('refuses a row whose platform the payload omitted, rather than offering a doomed button', () => {
    const noPlatform = { ...doc({ status: 'created' }) } as Partial<CampaignIndexDoc>;
    delete noPlatform.platform;
    render([noPlatform as CampaignIndexDoc]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Unavailable');

    button.click();
    fixture.detectChanges();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  /**
   * dealako follow-up #1: the mutation must not be aborted by leaving the Optimize tab.
   *
   * `lfx-optimization-tab` renders inside the parent's `@case ('optimization')`, so switching tab
   * DESTROYS it. Piping the toggle through `takeUntilDestroyed(this.destroyRef)` therefore
   * cancelled the in-flight pause: the operator clicked Pause, saw "Working", switched tab, and
   * the request they believed they had submitted was aborted with nothing shown.
   *
   * `fixture.destroy()` is exactly what the `@switch` does — this is the lifecycle the operator
   * actually triggers, not a synthetic one.
   *
   * Asserted on the SUBSCRIBER COUNT of the in-flight subject, which is the only thing that
   * distinguishes the two implementations. A completion-based assertion would not: with
   * `takeUntilDestroyed` the observable is unsubscribed (the HTTP layer aborts the XHR) while the
   * subject itself is untouched, so nothing about the subject's own state changes. `observed`
   * answers the actual question — is anyone still listening for this response, or was the
   * mutation cut loose?
   */
  it('does NOT abort an in-flight toggle when the Optimize tab is destroyed', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    // Precondition: the request is genuinely outstanding, so the assertion below is about the
    // teardown rather than about a request that already finished.
    expect(inFlight.observed).toBe(true);

    // What `@switch (selectedTab())` does on a trip to another tab.
    fixture.destroy();

    // The finding. Under `takeUntilDestroyed` this is false: the subscription is torn down and the
    // pause is cancelled mid-flight.
    expect(inFlight.observed).toBe(true);
  });

  /**
   * The other half of #1: surviving the abort is worthless if the operator never learns the result.
   *
   * The row that would have shown it is gone with the component, so the outcome has to reach a
   * surface that outlives the tab. `MessageService` is provided at app root and rendered by
   * `app.component`, above the `@switch`.
   *
   * Asserted on the toast CONTENT, not merely that `add` was called: a component that announced
   * every response with the same generic string would satisfy a call-count assertion while
   * telling the operator nothing about which campaign did what.
   */
  it('tells the operator the toggle landed even though the tab that started it is gone', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    fixture.destroy();

    // The response the operator navigated away from, arriving after the component is gone.
    inFlight.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' });

    expect(messageAdd).toHaveBeenCalledTimes(1);
    const toast = messageAdd.mock.calls[0][0];
    expect(toast.severity).toBe('success');
    expect(toast.summary).toBe('Paused KubeCon EU');
  });

  /**
   * And a FAILED toggle after teardown, which is the arm that actually costs money.
   *
   * A pause that failed leaves the campaign RUNNING. If that failure is swallowed because the tab
   * was destroyed, the operator believes they paused a campaign that is still spending — the
   * exact "silently cancelled" outcome the finding names, reached through the error arm instead.
   *
   * `sticky` is asserted because it is load-bearing rather than cosmetic: a timed toast for "your
   * pause did not happen" can expire unseen while the operator is on another tab.
   */
  it('reports a toggle FAILURE after teardown, rather than swallowing it with the component', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    fixture.destroy();

    inFlight.error(
      new HttpErrorResponse({ status: 500, statusText: 'Server Error', error: { error: 'Internal server error', code: 'INTERNAL_SERVER_ERROR' } })
    );

    expect(messageAdd).toHaveBeenCalledTimes(1);
    const toast = messageAdd.mock.calls[0][0];
    expect(toast.severity).toBe('error');
    expect(toast.summary).toBe('KubeCon EU');
    // The per-direction copy, so the toast states which way the failure left the campaign.
    expect(toast.detail).toBe(CAMPAIGN_TOGGLE_FAILURE_MESSAGES.pause);
    expect(toast.sticky).toBe(true);
  });

  /**
   * dealako follow-up #2: a conflicted row that LEAVES the list must not latch the banner.
   *
   * `clearConflictStateFor` only ever saw ids derived from delivered rows, so a campaign that a
   * 412 conflicted and that was then deleted/archived upstream never re-appeared, never entered
   * `advanced`, and stayed in `conflictedCampaignIds` forever — a banner whose Refresh control
   * provably cannot dismiss it, because the row it is about never comes back.
   *
   * Two rows deliberately: `c-1` conflicts and then vanishes, `c-2` stays. A single-row fixture
   * would pass against a fix that simply wiped the whole set on any delivery, which is the
   * over-broad fix that would re-break the per-row evidence this component was rewritten for.
   */
  it('clears the banner for a conflicted row that is gone from a later full delivery', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' }), doc({ id: 'c-2', status: 'created', etag: '"4"', campaign_name: 'Other' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // `c-1` was deleted upstream. `c-2` comes back UNCHANGED at '"4"', so it contributes no
    // "advance" — nothing here could clear the banner via the etag path, which is what makes this
    // a test of the absence rule specifically.
    refreshFromParent([doc({ id: 'c-2', status: 'created', etag: '"4"', campaign_name: 'Other' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });

  /**
   * The safety half of #2, and the reason absence clears only on a TRUSTWORTHY list.
   *
   * `possiblyStale` is the server's own statement that the delivery may be incomplete — it is set
   * when the index returned nothing (which can just mean "not indexed yet") and on a refusal,
   * which answers `[]` with the flag rather than an error. Reading absence from that list as
   * "the campaign is gone, so its conflict is resolved" would clear a LIVE conflict on the
   * strength of a lagging index: the failure-as-confident-value defect this whole PR exists to
   * remove, re-introduced by its own fix.
   *
   * The row is absent AND the list is stale, so only the staleness gate can keep the banner up.
   */
  it('keeps the banner when the conflicted row is missing from a POSSIBLY STALE delivery', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // The index has not caught up: an empty-but-stale list, which proves nothing about `c-1`.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.detectChanges();
    fixture.componentRef.setInput('campaignsPossiblyStale', true);
    fixture.componentRef.setInput('briefCampaigns', []);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
  });

  /**
   * dealako follow-up #3: the pending state is announced from a live region, and it is tested.
   *
   * The previous announcement swapped the button's `aria-label` to "Working" and set `aria-busy`
   * on the SAME button that goes native-`disabled` in the same tick. A disabled button leaves the
   * focus order and screen readers do not reliably announce attribute changes on an unfocused,
   * disabled element, so the announcement was only perceivable to someone who manually navigated
   * back to a control they could no longer focus.
   *
   * Held in flight with a Subject so the pending branch is actually observed — the prior aria
   * tests all ran against non-pending rows, which is why this branch shipped uncovered.
   *
   * Asserted on the region's TEXT naming both the action and the campaign. A fix that rendered an
   * empty live region, or one saying only "Working", would pass a presence-only assertion while
   * announcing nothing the operator can act on.
   */
  it('announces the pending toggle in a live region, naming the action and the campaign', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    const region = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-toggle-announcement"]');
    // The region must PRE-EXIST its content: a live region created in the same tick as its text
    // is frequently not announced at all.
    expect(region()).not.toBeNull();
    expect((region().textContent ?? '').trim()).toBe('');
    // And it must be a polite status region rather than an ordinary div.
    expect(region().getAttribute('aria-live')).toBe('polite');

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // The pending announcement, while the request is genuinely outstanding.
    expect(inFlight.observed).toBe(true);
    expect(region().textContent).toContain('Pausing');
    expect(region().textContent).toContain('KubeCon EU');
    // The button is disabled and busy, which is precisely why the region has to carry the message.
    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');

    inFlight.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' });
    fixture.detectChanges();

    // On completion the region empties rather than announcing the outcome. `p-toast` is itself a
    // live region (`role="alert"`), so announcing the completion here too would speak one action
    // twice to the same user. The region owns the pending state; the toast owns the outcome — and
    // the toast is also the only surface that still works once this tab is destroyed. It empties
    // because it is COMPUTED from the pending map, which no longer holds this row.
    expect((region().textContent ?? '').trim()).toBe('');
    expect(messageAdd).toHaveBeenCalledTimes(1);
    expect(messageAdd.mock.calls[0][0].summary).toBe('Paused KubeCon EU');
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  /**
   * The live region must not narrate an abandoned brief into the next one.
   *
   * The region is part of THIS list's rendering, unlike the toast, which belongs to the operator's
   * action and is deliberately context-free. A switch of (project, brief) leaves the component
   * mounted under `@case ('optimization')`, so a "Pausing <campaign>" left in the region would sit
   * there describing a campaign the new brief does not contain.
   */
  it('clears the live region when the brief changes mid-toggle', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    const region = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-toggle-announcement"]');
    expect(region().textContent).toContain('Pausing');

    // The operator switches brief while the toggle is still out.
    fixture.componentRef.setInput('briefId', 'b-2');
    render([doc({ id: 'c-9', status: 'created', etag: '"1"', campaign_name: 'Other Brief Campaign' })]);

    expect((region().textContent ?? '').trim()).toBe('');
  });

  /**
   * The button's accessible NAME stays stable across the pending transition.
   *
   * It used to become "Working <campaign>" while in flight. A control whose accessible name
   * changes mid-interaction breaks speech input ("click Pause" no longer matches) and makes the
   * button unidentifiable in a rotor listing. The transient state belongs on `aria-busy` and in
   * the live region; the NAME should keep naming the control.
   */
  it('keeps the button accessible name stable while a toggle is in flight', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.getAttribute('aria-label')).toBe('Pause KubeCon EU');

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-label')).toBe('Pause KubeCon EU');
  });

  /**
   * Group A, the announcement-ownership design (post-`058da8875` review).
   *
   * Three findings landed against the a11y fix, and they pull against each other if taken as
   * three patches: drop the inline `role="alert"`, restore the visible label, and stop one row's
   * completion silencing another's pending message. They resolve to ONE rule:
   *
   *   PENDING is owned by the live region. OUTCOME is owned by the toast.
   *
   * ...plus one structural change that makes the third unrepresentable rather than guarded: the
   * region is COMPUTED from the per-row pending map instead of being an imperatively-written
   * slot. These cases pin the rule at each site it governs.
   */
  it('keeps narrating a row still working when another row finishes', () => {
    const first = new Subject<CampaignStatusUpdateResult>();
    const second = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValueOnce(first.asObservable()).mockReturnValueOnce(second.asObservable());
    render([
      doc({ id: 'c-1', status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' }),
      doc({ id: 'c-2', status: 'created', etag: '"4"', campaign_name: 'Open Source Summit' }),
    ]);

    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').click();
    fixture.detectChanges();

    const region = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-toggle-announcement"]');
    // Both in flight: the region names BOTH, because "which campaign" is exactly what a count
    // would fail to give the operator.
    expect(region().textContent).toContain('KubeCon EU');
    expect(region().textContent).toContain('Open Source Summit');

    // The FIRST finishes. Under the old shared-slot implementation this wiped the region wholesale.
    first.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' });
    fixture.detectChanges();

    // c-2 is still working and must still be narrated; c-1 is done and must not be.
    expect(region().textContent).toContain('Open Source Summit');
    expect(region().textContent).not.toContain('KubeCon EU');
    expect(second.observed).toBe(true);
  });

  /**
   * The same shared-slot defect reached from the other end: a LATE response from an abandoned
   * brief must not silence a live message.
   *
   * The old implementation cleared the region before the `dispatchedIn` context guard, so a
   * response belonging to a brief the operator had already left wiped narration about the brief
   * they were now looking at. Deriving the text from the current rows removes the pathway.
   */
  it('does not let a late response from an abandoned brief silence the current one', () => {
    const abandoned = new Subject<CampaignStatusUpdateResult>();
    const current = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValueOnce(abandoned.asObservable()).mockReturnValueOnce(current.asObservable());
    render([doc({ id: 'c-1', status: 'created', etag: '"3"', campaign_name: 'Old Brief Campaign' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    // Switch brief, then start a toggle in the NEW context.
    fixture.componentRef.setInput('briefId', 'b-2');
    render([doc({ id: 'c-9', status: 'created', etag: '"1"', campaign_name: 'New Brief Campaign' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-9"]').click();
    fixture.detectChanges();

    const region = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-toggle-announcement"]');
    expect(region().textContent).toContain('New Brief Campaign');

    // The abandoned brief's request finally answers.
    abandoned.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' });
    fixture.detectChanges();

    // The live narration about the CURRENT brief survives it.
    expect(region().textContent).toContain('New Brief Campaign');
  });

  /**
   * The inline failure text is a DESCRIPTION, not a second live region.
   *
   * The failure is already announced by the toast, which is itself a live region, so a
   * `role="alert"` here made one failure speak twice. It stays as the button's
   * `aria-describedby` target — read WITH the control on demand rather than fired at the user
   * again — which is why the assertion covers both halves: the role is gone AND the wiring that
   * makes the text still reachable is intact.
   */
  it('renders the inline failure as a description rather than a second live region', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 500, statusText: 'Server Error', error: { error: 'Internal server error', code: 'INTERNAL_SERVER_ERROR' } })
      )
    );
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const error = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-error-c-1"]');
    expect(error).not.toBeNull();
    // Not a live region: the toast already announced this failure.
    expect(error.getAttribute('role')).toBeNull();
    // ...but still reachable, named by the button that failed.
    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button.getAttribute('aria-describedby')).toContain('campaign-error-c-1');
    expect(error.id).toBe('campaign-error-c-1');
  });

  /**
   * Label-in-name: the visible label must remain part of the accessible name while pending.
   *
   * The pending button used to render the word "Working" while its accessible name stayed
   * "Pause <campaign>". A speech-input user says what they SEE, so "click Pause" no longer
   * matched the control. The action word now stays visible throughout and progress is carried by
   * the spinner, `aria-busy` and the live region — none of which change what the control is
   * called.
   */
  it('keeps the visible label inside the accessible name while pending', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    updateCampaignStatus.mockReturnValue(inFlight.asObservable());
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);

    const button = fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    button.click();
    fixture.detectChanges();

    // Genuinely mid-flight, so this is the pending branch and not the resting one.
    expect(inFlight.observed).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');

    const visible = button.textContent.trim();
    const accessibleName = button.getAttribute('aria-label');
    expect(visible).toContain('Pause');
    expect(visible).not.toContain('Working');
    // The actual WCAG 2.5.3 condition, asserted as a relationship rather than two fixed strings.
    expect(accessibleName).toContain(visible);
  });

  /**
   * Round-four findings against `4cc5490d7`, all three caused by the previous round's fixes.
   */

  /**
   * A stale delivery must not erase the etag BASELINE of a row it omitted.
   *
   * `lastDeliveredEtags` was replaced wholesale on every delivery, and an omitted row is not the
   * rare case — `possiblyStale` covers the empty list the index returns before it catches up, and
   * a refusal answers `[]` outright. So: `c-1` conflicts at `"3"` → a stale empty refresh erases
   * its baseline → the next refresh returns `c-1` still at `"3"` → it compares against `undefined`,
   * counts as advanced, and clears the conflict and the cached validator. The row's REJECTED etag
   * is then re-offered as though a re-read had proved it good.
   *
   * The assertion is that the banner survives, which is the observable form of "the baseline was
   * kept": had `"3"` been treated as an advance, `clearConflictStateFor` would have removed the id.
   */
  it('keeps a conflicted row’s etag baseline across a stale delivery that omits it', () => {
    conflict();
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // A stale, empty refresh: the index has not caught up, so it says nothing about `c-1`.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.detectChanges();
    fixture.componentRef.setInput('campaignsPossiblyStale', true);
    fixture.componentRef.setInput('briefCampaigns', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();

    // `c-1` comes back UNCHANGED at the same version it conflicted on. That is not an advance,
    // so nothing has been proved and the conflict must stand.
    fixture.componentRef.setInput('campaignsPossiblyStale', false);
    refreshFromParent([doc({ status: 'created', etag: '"3"' })]);

    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
    // And the dead validator is still withheld rather than re-offered.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(true);
  });

  /**
   * The busy control must keep naming the action it is actually performing.
   *
   * `clearConflictStateFor` now drops `toggledStatus` when a delivery proves the index advanced.
   * Correct for a resting row — but the button's label and accessible name are derived from that
   * status, so for a row with a request IN FLIGHT the refresh flipped "Resume" to "Pause" while
   * the spinner still ran. The control then announced the opposite of what it was doing, and
   * contradicted the live region beside it.
   *
   * Asserted on the label AND the accessible name together, because the label-in-name rule from
   * the previous round ties them: a fix that froze only one would break the other.
   */
  it('keeps a pending row labelled with the direction actually in flight', () => {
    const inFlight = new Subject<CampaignStatusUpdateResult>();
    // The row is already paused this session, so its resting action is Resume.
    updateCampaignStatus.mockReturnValueOnce(
      of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"4"' })
    );
    render([doc({ status: 'created', etag: '"3"', campaign_name: 'KubeCon EU' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();
    const button = (): HTMLButtonElement => fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');
    expect(button().textContent).toContain('Resume');

    // Now RESUME it, and hold that request open.
    updateCampaignStatus.mockReturnValueOnce(inFlight.asObservable());
    button().click();
    fixture.detectChanges();
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(button().textContent).toContain('Resume');

    // A refresh lands mid-flight proving the index advanced past this session's write, which drops
    // the status overlay. The resting action would now be Pause.
    refreshFromParent([doc({ status: 'created', etag: '"5"', campaign_name: 'KubeCon EU' })]);

    // The in-flight request is still a RESUME, so the control must still say so.
    expect(inFlight.observed).toBe(true);
    expect(button().textContent).toContain('Resume');
    expect(button().textContent).not.toContain('Pause');
    expect(button().getAttribute('aria-label')).toBe('Resume KubeCon EU');
  });

  /**
   * The banner's instruction must match what the controls enforce.
   *
   * It told the operator to refresh "before pausing or resuming anything" while only conflicted
   * rows are disabled — every other row stays clickable by design, because their validators are
   * untested rather than disproved. Being told to stop while looking at live buttons reads as a
   * broken page and hides which campaign the warning is about.
   */
  it('scopes the conflict banner to the affected rows, not the whole list', () => {
    conflict();
    render([doc({ id: 'c-1', status: 'created', etag: '"3"' }), doc({ id: 'c-2', status: 'created', etag: '"4"', campaign_name: 'Other' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]');
    expect(banner).not.toBeNull();
    // Singular, because exactly one row conflicted.
    expect(banner.textContent).toContain('A campaign below was');
    // It must not tell the operator to stop using controls that remain enabled...
    expect(banner.textContent).not.toContain('pausing or resuming anything');
    expect(banner.textContent).toContain('Other campaigns are unaffected');
    expect(banner.textContent).toContain('paused or resumed');
    // ...and that claim has to be TRUE, which is the half a copy-only assertion would miss.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').disabled).toBe(false);
  });

  /**
   * ...and it must NOT promise usable siblings when there are none.
   *
   * The reassurance was written as an unconditional sentence, which is false in three ordinary
   * shapes: a brief holding only the conflicted row, every row conflicted, and siblings already
   * `unavailable`. Recovery copy asserting controls that are not on screen is the same defect as
   * the over-broad instruction it replaced, pointed the other way.
   *
   * Two cases in one test because they are one rule with two causes — a sole row, and a sibling
   * that exists but is not offerable.
   */
  it('omits the sibling reassurance when no other row is actionable', () => {
    conflict();
    // Sole row: there is no sibling at all.
    render([doc({ status: 'created', etag: '"3"' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const banner = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]');
    expect(banner()).not.toBeNull();
    expect(banner().textContent).toContain('disabled until you refresh');
    expect(banner().textContent).not.toContain('Other campaigns are unaffected');
  });

  it('omits the sibling reassurance when the only other row is itself unavailable', () => {
    conflict();
    // `c-2` exists but is `pending` upstream, so its toggle is already disabled — it is not a
    // control the operator can fall back on, which is what the sentence would be promising.
    render([doc({ id: 'c-1', status: 'created', etag: '"3"' }), doc({ id: 'c-2', status: 'pending', etag: '"4"', campaign_name: 'Not Ready' })]);
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]').click();
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]');
    expect(banner).not.toBeNull();
    expect(banner.textContent).not.toContain('Other campaigns are unaffected');
    // The claim would have been false: that sibling's control is disabled too.
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-2"]').disabled).toBe(true);
  });
});

/**
 * The wasted-keyword all-clear, and whether it is entitled to say "all".
 *
 * "All keywords with spend are generating conversions" is a claim about EVERY keyword. Upstream
 * caps the keyword set, so over a truncated response the omitted rows can carry exactly the
 * waste the banner says is absent — the same class as a capped subtotal rendered as a total,
 * reached from the other direction.
 */
describe('OptimizationTabComponent — wasted-keyword all-clear completeness', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;

  /** One created campaign, so the keyword block's `!hasCampaigns()` gate lets it render. */
  const campaignDoc = (): CampaignIndexDoc =>
    ({
      id: 'c-1',
      project_id: 'tlf',
      brief_id: 'b-1',
      platform: 'google-ads',
      campaign_name: 'KubeCon EU',
      status: 'created',
      version: 3,
      etag: '"3"',
    }) as CampaignIndexDoc;

  /** No wasted keywords: every row with spend also has a conversion. */
  const cleanKeywords = [
    {
      keyword: 'a',
      matchType: 'EXACT',
      qualityScore: 7,
      status: 'ENABLED',
      adGroup: 'AG',
      adGroupId: '1',
      criterionId: '2',
      campaign: 'C',
      campaignId: '555',
      googleAdsUrl: '',
      impressions: 1000,
      clicks: 40,
      ctr: 4,
      avgCpc: 0.625,
      spend: 25,
      conversions: 12.5,
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignStatus: vi.fn(),
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            getLinkedInMonitor: vi.fn().mockReturnValue(of(null)),
            getRedditMonitor: vi.fn().mockReturnValue(of(null)),
            getMetaMonitor: vi.fn().mockReturnValue(of(null)),
            executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  function renderKeywords(truncated: boolean | undefined): void {
    // At least one campaign: the keyword block sits inside a `!hasCampaigns()` branch, so an
    // empty list replaces it with the no-campaigns empty state and every assertion below would
    // hold against an absent banner rather than a correct one.
    fixture.componentRef.setInput('briefCampaigns', [campaignDoc()]);
    fixture.componentRef.setInput('campaignsPossiblyStale', false);
    fixture.componentRef.setInput('campaignsUnavailable', false);
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.detectChanges();
    // `hasCampaigns()` derives from monitorData, NOT the briefCampaigns input — the keyword
    // block sits behind it, so without a monitor campaign the whole section is replaced by the
    // no-campaigns empty state and every assertion below would hold against an absent banner.
    const instance = fixture.componentInstance as unknown as {
      keywordsData: { set(v: unknown): void };
      monitorData: { set(v: unknown): void };
    };
    instance.monitorData.set({
      pulledAt: '2026-08-28T00:00:00.000Z',
      dateRange: { mode: 'LAST_30_DAYS' },
      campaigns: [
        {
          name: 'C',
          shortName: 'C',
          eventName: 'KubeCon',
          adFormat: 'Search',
          targeting: 'Global',
          status: 'enabled',
          startDate: '2026-08-01',
          endDate: '2026-09-01',
          budgetDay: 100,
          totalBudget: 3000,
          spend: 25,
          impressions: 1000,
          clicks: 40,
          ctr: 4,
          avgCpc: 0.625,
          conversions: 12.5,
          pacingPct: 50,
          pacingLabel: 'on-track',
          campaignId: '555',
          googleAdsUrl: '',
        },
      ],
      accountTotals: { impressions: 1000, clicks: 40, spend: 25, conversions: 12.5 },
      actionItems: [],
    });
    instance.keywordsData.set({
      pulledAt: '2026-08-28T00:00:00.000Z',
      days: 30,
      totalKeywords: cleanKeywords.length,
      totals: { impressions: 1000, clicks: 40, spend: 25, conversions: 12.5, avgCtr: 4 },
      keywords: cleanKeywords,
      ...(truncated === undefined ? {} : { truncated }),
    });
    fixture.detectChanges();
  }

  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  /**
   * The campaign-service Google read (#4526) can return rows it could not read or pace, with zero
   * placeholders: an unread row must not rank as a 0% CTR, and unknown pacing must not read as 0%.
   */
  it('lists only Display and Demand Gen, leaves unread ones out and shows unknown pacing as Unknown', () => {
    fixture.detectChanges();
    const display = (campaignId: string, overrides: Record<string, unknown>): Record<string, unknown> => ({
      name: campaignId,
      shortName: campaignId,
      eventName: 'KubeCon',
      adFormat: 'Display',
      targeting: 'Global',
      status: 'enabled',
      startDate: '2026-08-01',
      endDate: '2026-08-30',
      budgetDay: 100,
      totalBudget: 3000,
      spend: 25,
      impressions: 1000,
      clicks: 40,
      ctr: 4,
      avgCpc: 0.625,
      conversions: 1,
      pacingPct: 50,
      pacingLabel: 'normal',
      campaignId,
      googleAdsUrl: '',
      ...overrides,
    });
    const instance = fixture.componentInstance as unknown as {
      monitorData: { set(v: unknown): void };
      displayCampaigns: () => { campaignId: string; displayPacingPct: number; displayPacingText: string }[];
    };
    instance.monitorData.set({
      pulledAt: '2026-08-30T00:00:00.000Z',
      dateRange: { mode: 'last_30_days' },
      campaigns: [
        display('read', { pacingPct: 120 }),
        display('unread', { fetchFailed: true, ctr: 0, pacingPct: 0 }),
        display('unpaced', { pacingUnknown: true, pacingPct: 0, ctr: 5 }),
        // #7379: only Display and Demand Gen belong in the table, read from the name's channel token.
        display('dg', { adFormat: 'DG Display', ctr: 6 }),
        display('pmax', { adFormat: 'PMax' }),
        display('video', { adFormat: 'Video' }),
        display('search', { adFormat: 'Search' }),
      ],
      accountTotals: { budgetDay: 300, impressions: 3000, clicks: 120, spend: 75, conversions: 3 },
      actionItems: [],
    });

    expect(instance.displayCampaigns().map((c) => [c.campaignId, c.displayPacingPct, c.displayPacingText])).toEqual([
      ['read', 100, '120%'],
      ['unpaced', 0, 'Unknown'],
      ['dg', 50, '50%'],
    ]);
  });

  function renderGoogle(campaigns: Record<string, unknown>[]): void {
    renderKeywords(false);
    const instance = fixture.componentInstance as unknown as { monitorData: { set(v: unknown): void; (): Record<string, unknown> | null } };
    instance.monitorData.set({ ...(instance.monitorData() ?? {}), campaigns, actionItems: [] });
    fixture.detectChanges();
  }

  const googleRow = (campaignId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    name: campaignId,
    shortName: campaignId,
    eventName: 'KubeCon',
    adFormat: 'Display',
    targeting: 'Global',
    status: 'enabled',
    startDate: '2026-08-01',
    endDate: '2026-08-30',
    budgetDay: 100,
    totalBudget: 3000,
    spend: 25,
    impressions: 1000,
    clicks: 40,
    ctr: 4,
    avgCpc: 0.625,
    conversions: 0,
    pacingPct: 50,
    pacingLabel: 'normal',
    campaignId,
    googleAdsUrl: '',
    ...overrides,
  });

  /** campaign-service raises no item for an unread campaign, so "no items" is not an all-clear while one exists. */
  it('replaces the all-clear with an incomplete-check notice when a campaign could not be read', () => {
    renderGoogle([googleRow('read'), googleRow('unread', { fetchFailed: true })]);

    expect(q('optimization-no-actions')).toBeNull();
    expect(q('optimization-actions-incomplete')?.textContent).toContain('1 of 2 campaigns could not be read');
  });

  it('keeps the all-clear when every campaign was read', () => {
    renderGoogle([googleRow('read')]);

    expect(q('optimization-no-actions')).not.toBeNull();
    expect(q('optimization-actions-incomplete')).toBeNull();
  });

  it('shows unmeasured conversions as Not measured, and a measured zero still in red', () => {
    renderGoogle([googleRow('measured', { ctr: 1 }), googleRow('unmeasured', { ctr: 2, conversionsMeasured: false })]);
    const cells = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('td')).map((cell) => cell as HTMLElement);
    const notMeasured = cells.find((cell) => cell.textContent?.trim() === 'Not measured');
    const redZero = cells.find((cell) => cell.textContent?.trim() === '0' && cell.className.includes('text-red-600'));

    expect(notMeasured).toBeDefined();
    expect(notMeasured?.className).not.toContain('text-red-600');
    expect(redZero).toBeDefined();
  });

  /** An item whose campaign campaign-service could not pace carries a 0 placeholder; it must not read as a red 0%. */
  it('shows an action item with unknown pacing as Unknown, and a measured one as its percentage', () => {
    renderKeywords(false);
    const instance = fixture.componentInstance as unknown as { monitorData: { set(v: unknown): void; (): Record<string, unknown> | null } };
    const item = (pacingPct: number, pacingUnknown?: boolean): Record<string, unknown> => ({
      eventName: 'KubeCon',
      campaigns: ['KubeCon'],
      campaignUrls: {},
      priority: 'HIGH',
      issue: 'Budget is $0.00/day',
      action: 'Set a real daily budget',
      metrics: { spend: 0, budget: 0, pacingPct, impressions: 0, clicks: 0, conversions: 0, ...(pacingUnknown === undefined ? {} : { pacingUnknown }) },
    });
    instance.monitorData.set({ ...(instance.monitorData() ?? {}), actionItems: [item(0, true), item(42)] });
    fixture.detectChanges();

    const pacingCell = (i: number): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="action-item-row-${i}"] td:last-child span`);
    expect(pacingCell(0)?.textContent?.trim()).toBe('Unknown');
    expect(pacingCell(0)?.className).not.toContain('text-red-600');
    expect(pacingCell(1)?.textContent?.trim()).toBe('42%');
    expect(pacingCell(1)?.className).toContain('text-red-600');
  });

  /**
   * campaign-service's Google amounts are the connected account's own, unnamed currency (#4807). One
   * fixture exercises every changed binding: the action item, a display campaign, a wasted-spend
   * keyword and a low-quality keyword, each with a recognisable amount.
   */
  function renderGoogleAmounts(inAccountCurrency: boolean): void {
    renderKeywords(false);
    const instance = fixture.componentInstance as unknown as {
      monitorData: { set(v: unknown): void; (): Record<string, unknown> | null };
      keywordsData: { set(v: unknown): void; (): Record<string, unknown> | null };
    };
    const keyword = (overrides: Record<string, unknown>): Record<string, unknown> => ({
      keyword: 'kw',
      matchType: 'PHRASE',
      qualityScore: 8,
      status: 'ENABLED',
      adGroup: 'AG',
      adGroupId: '1',
      criterionId: '2',
      campaign: 'C',
      campaignId: '555',
      googleAdsUrl: '',
      impressions: 100,
      clicks: 10,
      ctr: 10,
      avgCpc: 3.25,
      spend: 0,
      conversions: 1,
      ...overrides,
    });
    instance.monitorData.set({
      ...(instance.monitorData() ?? {}),
      ...(inAccountCurrency ? { amountsInAccountCurrency: true } : {}),
      campaigns: [
        {
          name: 'D',
          shortName: 'D',
          eventName: 'KubeCon',
          adFormat: 'Display',
          targeting: 'Global',
          status: 'enabled',
          startDate: '2026-08-01',
          endDate: '2026-08-30',
          budgetDay: 100,
          totalBudget: 3000,
          spend: 2222.5,
          impressions: 1000,
          clicks: 40,
          ctr: 4,
          avgCpc: 0.625,
          conversions: 1,
          pacingPct: 50,
          pacingLabel: 'normal',
          campaignId: '777',
          googleAdsUrl: '',
        },
      ],
      actionItems: [
        {
          eventName: 'KubeCon',
          campaigns: ['KubeCon'],
          campaignUrls: {},
          priority: 'MED',
          issue: 'Underspending',
          action: 'Broaden targeting',
          metrics: { spend: 1234.5, budget: 100, pacingPct: 40, impressions: 1, clicks: 1, conversions: 0 },
        },
      ],
    });
    instance.keywordsData.set({
      ...(instance.keywordsData() ?? {}),
      ...(inAccountCurrency ? { amountsInAccountCurrency: true } : {}),
      keywords: [
        keyword({ keyword: 'wasted', criterionId: '3', spend: 3333.5, conversions: 0 }),
        keyword({ keyword: 'weak', criterionId: '4', qualityScore: 3, spend: 4444.5 }),
      ],
    });
    fixture.detectChanges();
  }

  const cellText = (id: string): string => q(id)?.textContent?.replace(/\s+/g, ' ') ?? '';

  it("prints a connected account's Google amounts without a dollar sign on every table, and says so", () => {
    renderGoogleAmounts(true);

    expect(cellText('action-item-row-0')).toContain('1,234.50');
    expect(cellText('optimization-display-row-0')).toContain('2,222.50');
    expect(cellText('optimization-wasted-keyword-row-0')).toContain('3,333.50');
    expect(cellText('optimization-wasted-keyword-row-0')).toContain('3.25');
    expect(cellText('optimization-low-quality-row-0')).toContain('4,444.50');
    for (const id of ['action-item-row-0', 'optimization-display-row-0', 'optimization-wasted-keyword-row-0', 'optimization-low-quality-row-0']) {
      expect(cellText(id), id).not.toContain('$');
    }
    // The action-item note covers the issue text too, whose amounts campaign-service formats itself.
    expect(cellText('optimization-google-currency-note-actions')).toContain('the amounts in each issue');
    expect(q('optimization-google-currency-note-display')).not.toBeNull();
    expect(q('optimization-keyword-currency-note')).not.toBeNull();
  });

  it("keeps the legacy read's dollar amounts on every table, with no currency notes", () => {
    renderGoogleAmounts(false);

    expect(cellText('action-item-row-0')).toContain('$1,234.50');
    expect(cellText('optimization-display-row-0')).toContain('$2,222.50');
    expect(cellText('optimization-wasted-keyword-row-0')).toContain('$3,333.50');
    expect(cellText('optimization-low-quality-row-0')).toContain('$4,444.50');
    expect(q('optimization-google-currency-note-actions')).toBeNull();
    expect(q('optimization-google-currency-note-display')).toBeNull();
    expect(q('optimization-keyword-currency-note')).toBeNull();
  });

  it('does not claim ALL keywords are clean when the set was capped', () => {
    renderKeywords(true);

    // The unqualified banner must be gone AND the qualified one present — a bare negative
    // assertion would pass if the whole block failed to render.
    expect(q('wasted-keywords-all-clear')).toBeNull();
    const partial = q('wasted-keywords-partial-clear');
    expect(partial).not.toBeNull();
    expect(partial?.textContent).toContain('top 1');
  });

  it('claims the full all-clear when the whole keyword set was returned', () => {
    renderKeywords(false);

    expect(q('wasted-keywords-all-clear')).not.toBeNull();
    expect(q('wasted-keywords-partial-clear')).toBeNull();
  });

  /**
   * Absence means UNKNOWN on the legacy path (a bare LIMIT with no probe). This used to render
   * the UNQUALIFIED all-clear -- "all keywords with spend are generating conversions" -- which is
   * a claim about EVERY keyword made over a set nobody established was whole, hiding exactly the
   * waste it says is absent. Reporting it as truncated would be the opposite false statement, so
   * unknown gets its own sentence.
   */
  it('does not claim a full all-clear when completeness was never established', () => {
    renderKeywords(undefined);

    expect(q('wasted-keywords-all-clear'), 'an unqualified all-clear over an unverified set').toBeNull();
    expect(q('wasted-keywords-partial-clear'), 'unknown must not be reported as truncated either').toBeNull();
    const unverified = q('wasted-keywords-unverified-clear');
    expect(unverified).not.toBeNull();
    expect(unverified?.textContent).toContain('could not be established');
  });
});

/**
 * A keyword action has THREE outcomes, and the table used to render two.
 *
 * The BFF deliberately surfaces campaign-service's unconfirmed message rather than flattening it,
 * because that is the one distinction a caller must act on. Rendering every non-success as
 * "Failed" threw it away at the last step -- and a retried REMOVE is irreversible, so an operator
 * told "Failed" about a change that may already have applied is being invited to run it twice.
 */
describe('OptimizationTabComponent — keyword action outcome states', () => {
  const keywordMessageAdd = vi.fn();
  let fixture: ComponentFixture<OptimizationTabComponent>;

  // The exact string the BFF sends (CAMPAIGN_OUTCOME_UNCONFIRMED).
  const unconfirmedMessage = 'The change was sent but the confirmation did not match the request. Check the campaign in Google Ads before retrying.';

  beforeEach(async () => {
    keywordMessageAdd.mockClear();
    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: keywordMessageAdd } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignStatus: vi.fn().mockReturnValue(of(null)),
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptimizationTabComponent);
  });

  /**
   * Asserts on the STORED state, which is what the template reads. The classification is derived
   * once at storage time rather than per render, so this exercises the shipped path.
   */
  function isUnconfirmed(result: { success: boolean; message: string }): boolean {
    const outcome = (
      fixture.componentInstance as unknown as {
        toActionOutcome(success: boolean, message: string): { state: string };
      }
    ).toActionOutcome(result.success, result.message);
    return outcome.state === 'unconfirmed';
  }

  /**
   * A browser-to-BFF failure carries NO structured result, so the message predicate cannot see it.
   *
   * If the connection drops, times out, or the BFF returns a 5xx AFTER it dispatched the
   * mutation, the change may already have applied. Classifying that as "Failed" tells the
   * operator nothing happened and invites a retry — and a retried REMOVE is irreversible. Only a
   * 4xx (other than 408) is a definite refusal: the BFF rejected the request at its boundary
   * before anything reached the platform.
   */
  function transportState(status: number): string {
    return (
      fixture.componentInstance as unknown as {
        toTransportOutcome(err: unknown): { state: string };
      }
    ).toTransportOutcome({ status, message: 'Http failure response' }).state;
  }

  it.each([
    [0, 'network failure'],
    [408, 'timeout'],
    [500, 'BFF 5xx'],
    [503, 'BFF unavailable'],
  ])('treats a post-dispatch transport failure (%i, %s) as unconfirmed', (status) => {
    expect(transportState(status), 'a change that may have applied read as a definite failure').toBe('unconfirmed');
  });

  it.each([
    [400, 'bad payload'],
    [422, 'validation refusal'],
  ])('treats a boundary refusal (%i, %s) as a definite failure', (status) => {
    // Refused before dispatch, so nothing reached the platform and a retry is safe to withhold.
    expect(transportState(status)).toBe('failed');
  });

  /**
   * Drives `bulkKeywordAction` rather than the classifier, because the defect was that the BULK
   * path never called the classifier at all: it passed the raw message to `toActionOutcome`,
   * which looks for an unconfirmed marker in the MESSAGE. A transport failure carries no such
   * marker -- the request died before campaign-service could describe its own outcome -- so
   * every dropped bulk mutation rendered "Failed".
   *
   * That is worse in bulk than singly: one dropped response covers the whole selection, so an
   * operator is invited to re-run an irreversible REMOVE across every keyword at once.
   */
  it.each([
    [0, 'network failure'],
    [408, 'timeout'],
    [503, 'BFF unavailable'],
  ])('classifies a bulk transport failure (%i, %s) as unconfirmed, not failed', (status) => {
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(throwError(() => ({ status, message: 'Http failure response' })));

    const keywords = [
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' },
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr2' },
    ];
    const component = fixture.componentInstance as unknown as {
      bulkKeywordAction(keywords: unknown[], action: string): void;
      actionResults: () => Record<string, { state: string }>;
    };
    component.bulkKeywordAction(keywords, 'REMOVE');

    // EVERY key in the selection, not just the first: the failure covers all of them.
    for (const key of ['ag1-cr1', 'ag1-cr2']) {
      expect(component.actionResults()[key]?.state, `${key} read as a definite failure after a dropped bulk mutation`).toBe('unconfirmed');
    }
  });

  it('reports the number of rows in the WORST state, not the size of the selection', () => {
    // dealako (#1923): the toast paired `keys.length` -- the whole selection -- with `worst`, the
    // state of possibly one row. Three keywords with ONE unconfirmed announced "3 keywords",
    // overstating an irreversible-REMOVE hazard by the size of the selection and sending the
    // operator to check two rows that are fine.
    //
    // Drives the real bulk path so the assertion binds the shipped wiring, not a helper.
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(
      of({
        results: [
          { success: true, message: 'ok' },
          { success: true, message: 'ok' },
          { success: false, message: unconfirmedMessage },
        ],
      })
    );

    const keywords = [
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' },
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr2' },
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr3' },
    ];
    (fixture.componentInstance as unknown as { bulkKeywordAction(k: unknown[], a: string): void }).bulkKeywordAction(keywords, 'REMOVE');

    const toast = keywordMessageAdd.mock.calls.at(-1)?.[0] as { detail?: string; summary?: string };
    const text = `${toast?.summary ?? ''} ${toast?.detail ?? ''}`;
    // ONE row is unconfirmed, so the toast must not speak for three.
    expect(text, 'the toast counted the whole selection instead of the rows in the worst state').not.toContain('3 keywords');
    expect(text, 'the single unconfirmed row was not reported as one').toMatch(/\b1 keyword\b|\bkeyword\b/);
  });

  it("holds a Google campaign's Add keywords while its keyword pause or removal runs, past a tab switch, and releases it on each settle (G28)", () => {
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    const single = new Subject<{ results: { success: boolean; message: string }[] }>();
    const bulk = new Subject<{ results: { success: boolean; message: string }[] }>();
    campaignService.executeKeywordActions = vi.fn().mockReturnValueOnce(single.asObservable()).mockReturnValueOnce(bulk.asObservable());

    const component = fixture.componentInstance as unknown as {
      executeKeywordAction(kw: unknown, action: string): void;
      bulkKeywordAction(keywords: unknown[], action: string): void;
    };
    const running = TestBed.inject(CampaignKeywordTargetingService).googleKeywordActionsRunning;
    component.executeKeywordAction({ campaignId: 'g-1', adGroupId: 'ag1', criterionId: 'cr1' }, 'pause');
    component.bulkKeywordAction(
      [
        { campaignId: 'g-1', adGroupId: 'ag1', criterionId: 'cr2' },
        { campaignId: 'g-2', adGroupId: 'ag2', criterionId: 'cr3' },
      ],
      'pause'
    );
    expect(running()).toEqual({ 'g-1': 2, 'g-2': 1 });
    // A tab switch destroys the Optimize tab; the requests carry on (`take(1)`) and so does the hold.
    fixture.destroy();
    expect(running()).toEqual({ 'g-1': 2, 'g-2': 1 });

    single.next({ results: [{ success: true, message: 'Paused.' }] });
    expect(running()).toEqual({ 'g-1': 1, 'g-2': 1 });

    bulk.error({ status: 0, message: 'Http failure response' });
    expect(running()).toEqual({});
  });

  it('completes a keyword REMOVE the operator navigated away from, and says so', () => {
    // Copilot: this component renders inside `@case ('optimization')`, so a tab switch DESTROYS
    // it. Bound to `takeUntilDestroyed`, the XHR was aborted mid-flight -- an irreversible REMOVE
    // that may already have applied upstream, with no outcome shown anywhere. The campaign toggle
    // above already solved this with `take(1)` plus the app-root toast; the keyword paths were
    // still on component lifetime.
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    const inFlight = new Subject<{ results: { success: boolean; message: string }[] }>();
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(inFlight.asObservable());

    const component = fixture.componentInstance as unknown as {
      executeKeywordAction(kw: unknown, action: string): void;
    };
    component.executeKeywordAction({ campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' }, 'REMOVE');
    fixture.destroy();

    // The response arrives after the operator has left the tab.
    inFlight.next({ results: [{ success: true, message: 'Keyword removed.' }] });
    inFlight.complete();

    // The request was NOT aborted -- the handler ran.
    expect(keywordMessageAdd, 'the mutation was cancelled by the tab switch, or its outcome was dropped').toHaveBeenCalledTimes(1);
    const toast = keywordMessageAdd.mock.calls[0][0];
    // Content, not just a call: a generic string would pass a call-count assertion and tell the
    // operator nothing about what happened.
    expect(String(toast.summary)).toMatch(/Removed/);
    expect(toast.severity).toBe('success');
  });

  it('reports a MIXED batch as unconfirmed, not failed', () => {
    // Copilot: the summary ordered `failed` above `unconfirmed`, so a batch carrying both was
    // announced as "Remove failed" -- and a definite failure reads as safe to retry. One of those
    // rows MAY have applied, and re-running an irreversible REMOVE over it is the duplicate this
    // whole classification exists to prevent. The error arm twenty lines below states the same
    // rule in prose; the summary line contradicted it.
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    const inFlight = new Subject<{ results: ({ success: boolean; message: string } | undefined)[] }>();
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(inFlight.asObservable());

    const component = fixture.componentInstance as unknown as {
      bulkKeywordAction(keywords: unknown[], action: string): void;
    };
    component.bulkKeywordAction(
      [
        { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' },
        { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr2' },
      ],
      'REMOVE'
    );
    fixture.destroy();

    // One DEFINITE failure, one row with no result at all -- positional absence is unconfirmed.
    inFlight.next({ results: [{ success: false, message: 'adGroupId must be numeric' }, undefined] });
    inFlight.complete();

    expect(keywordMessageAdd).toHaveBeenCalledTimes(1);
    const toast = keywordMessageAdd.mock.calls[0][0];
    expect(toast.severity, 'a batch containing an unconfirmed row was reported as a definite failure').toBe('warn');
    expect(String(toast.summary), 'summary invited a retry over a row that may already have applied').toMatch(/not confirmed/);
  });

  it('warns stickily when a bulk action the operator left behind does not confirm', () => {
    // The arm that matters most: a partially-unconfirmed bulk REMOVE, surfaced after the table
    // that would have shown the per-row detail is gone. Sticky, because a message that times out
    // on its own is the wrong affordance for an irreversible change that may not have applied.
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    const inFlight = new Subject<unknown>();
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(inFlight.asObservable());

    const component = fixture.componentInstance as unknown as {
      bulkKeywordAction(keywords: unknown[], action: string): void;
    };
    component.bulkKeywordAction(
      [
        { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' },
        { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr2' },
      ],
      'REMOVE'
    );
    fixture.destroy();

    inFlight.error({ status: 503, message: 'Http failure response' });

    expect(keywordMessageAdd, 'a dropped bulk mutation reached the operator nowhere').toHaveBeenCalledTimes(1);
    const toast = keywordMessageAdd.mock.calls[0][0];
    expect(toast.sticky, 'an unconfirmed irreversible REMOVE was allowed to time out').toBe(true);
    expect(toast.severity, 'reported an unconfirmed outcome as a definite failure').toBe('warn');
  });

  it('reads a SHORT 2xx result array as unconfirmed, not as failure', () => {
    // The response is positional -- the client zips results[i] onto the list it sent -- so a 2xx
    // whose array is shorter than the request says nothing about the keywords it omits. `?? false`
    // rendered those as "Failed", inviting a re-run of an irreversible bulk REMOVE.
    const campaignService = TestBed.inject(CampaignService) as unknown as {
      executeKeywordActions: ReturnType<typeof vi.fn>;
    };
    // Two keywords sent, ONE result back.
    campaignService.executeKeywordActions = vi.fn().mockReturnValue(of({ results: [{ success: true, message: 'Paused' }] }));

    const keywords = [
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr1' },
      { campaignId: 'c1', adGroupId: 'ag1', criterionId: 'cr2' },
    ];
    const component = fixture.componentInstance as unknown as {
      bulkKeywordAction(keywords: unknown[], action: string): void;
      actionResults: () => Record<string, { state: string }>;
    };
    component.bulkKeywordAction(keywords, 'REMOVE');

    // The one that came back is reported as it answered.
    expect(component.actionResults()['ag1-cr1']?.state).toBe('done');
    // The one that did NOT is unconfirmed -- never 'failed'.
    expect(component.actionResults()['ag1-cr2']?.state, 'a missing positional result read as a definite failure').toBe('unconfirmed');
  });

  it('distinguishes an unconfirmed outcome from a definite failure', () => {
    expect(isUnconfirmed({ success: false, message: unconfirmedMessage }), 'an unconfirmed change read as a definite failure').toBe(true);
  });

  it("recognises campaign-service's own unconfirmed wording, not just the BFF's", () => {
    // TWO producers reach this predicate. The BFF writes "confirmation did not match" when the
    // returned outcomes do not match the request; campaign-service reports its OWN ambiguity in
    // its own words, and that message passes through verbatim. Recognising only the first left a
    // genuine upstream ambiguity rendering as "Failed" -- the retry-an-irreversible-REMOVE
    // hazard this exists to prevent.
    for (const message of [
      'google-ads keyword actions UNCONFIRMED (2 operation(s); the changes may have been applied — verify in Google Ads before retrying)',
      'the keyword actions are unconfirmed — they may or may not have been applied on the ad platform',
    ]) {
      expect(isUnconfirmed({ success: false, message }), `not recognised: ${message}`).toBe(true);
    }
  });

  it('does not treat an ordinary failure as unconfirmed', () => {
    // The other direction, so the guard cannot be satisfied by calling everything unconfirmed --
    // which would suppress the retry prompt on changes that genuinely did not apply.
    expect(isUnconfirmed({ success: false, message: 'Google Ads rejected the criterion.' })).toBe(false);
  });

  it('never reports a success as unconfirmed', () => {
    expect(isUnconfirmed({ success: true, message: '' })).toBe(false);
  });
});

/**
 * The budget editor on each campaign row (#3299).
 *
 * The budget change is the toggle's sibling write on the same row, so these pin the same
 * contract: the right params and the row's freshest validator go out, the fresh etag that comes
 * back is used for the NEXT write on the row, a 412 sends the operator to refresh, every refusal
 * upstream owns is shown in its own words, and an outcome nobody could confirm is never presented
 * as a plain failure or retried on the operator's behalf.
 */
describe('OptimizationTabComponent — budget change (#3299)', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let updateCampaignBudget: ReturnType<typeof vi.fn>;
  let updateCampaignStatus: ReturnType<typeof vi.fn>;
  let getCampaignSettings: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  /** A live settings readback whose upstream `budget_type` is `pacing` (absent when undefined). */
  const settingsWith = (pacing?: string): CampaignServiceSettingsReadback => ({
    campaign_id: 'c-1',
    platform_campaign_id: '1234567890',
    platform: 'twitter-ads',
    read_at: '2026-10-15T10:00:00Z',
    fields: [{ field: 'budget_type', ...(pacing === undefined ? {} : { upstream: pacing }), comparison: 'unknown' }],
    diverged_count: 0,
    unknown_count: 1,
  });

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'google-ads',
    platform_campaign_id: '1234567890',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  const budgetResult = (over: Partial<CampaignBudgetUpdateResult> = {}): CampaignBudgetUpdateResult => ({
    platform: 'google-ads',
    campaignId: 'c-1',
    budget: 2500,
    budgetType: 'daily',
    etag: '"4"',
    serviceStatus: 'created',
    ...over,
  });

  beforeEach(async () => {
    updateCampaignBudget = vi.fn().mockReturnValue(of(budgetResult()));
    getCampaignSettings = vi.fn().mockReturnValue(of(settingsWith('daily')));
    updateCampaignStatus = vi
      .fn()
      .mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"5"' }));
    messageAdd = vi.fn();

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: messageAdd } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignBudget,
            updateCampaignStatus,
            getCampaignSettings,
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  function render(campaigns: CampaignIndexDoc[] | null): void {
    fixture.componentRef.setInput('briefCampaigns', campaigns);
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  function openEditor(id = 'c-1'): void {
    (q(`optimization-campaign-budget-edit-${id}`) as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function budgetForm(id = 'c-1'): CampaignBudgetFormComponent {
    const form = fixture.debugElement.queryAll(By.directive(CampaignBudgetFormComponent)).find((de) => de.componentInstance.campaignId() === id);
    if (!form) {
      throw new Error(`no budget form open for ${id}`);
    }
    return form.componentInstance as CampaignBudgetFormComponent;
  }

  /** Types an amount the way the browser delivers it: a string into a `type="number"` input. */
  function typeAmount(value: string, id = 'c-1'): void {
    const input = fixture.nativeElement.querySelector(`#campaign-budget-amount-${id}`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function submit(id = 'c-1'): void {
    q(`optimization-campaign-budget-form-${id}`)!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  /** Opens the editor, enters a valid change and submits it. */
  function changeBudget(amount: string, budgetType: 'daily' | 'lifetime' = 'daily', id = 'c-1'): void {
    openEditor(id);
    typeAmount(amount, id);
    budgetForm(id).form.controls.budgetType.setValue(budgetType);
    submit(id);
  }

  it.each(['google-ads', 'twitter-ads'])('offers the budget editor for %s', (platform) => {
    render([doc({ platform })]);

    const button = q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Change budget for KubeCon EU');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(q('optimization-campaign-budget-unavailable-c-1')).toBeNull();

    openEditor();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe('campaign-budget-panel-c-1');
    expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).not.toBeNull();
    // The amount is labelled as the AD ACCOUNT's currency, never as dollars.
    expect(fixture.nativeElement.querySelector('label[for="campaign-budget-amount-c-1"]').textContent).toContain('ad account currency');
  });

  it('withholds the editor, with its reason, for a platform without budget-write support', () => {
    render([doc({ platform: 'hubspot' })]);

    // aria-disabled, not disabled: it stays focusable, and a click opens nothing.
    const button = q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-expanded')).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBe('campaign-budget-unavailable-c-1');
    expect(q('optimization-campaign-budget-unavailable-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_UNAVAILABLE_PLATFORM_REASON);

    button.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();
  });

  it('withholds the editor for a campaign that was never created on its platform', () => {
    render([doc({ platform_campaign_id: undefined })]);

    expect(q('optimization-campaign-budget-edit-c-1')!.getAttribute('aria-disabled')).toBe('true');
    expect(q('optimization-campaign-budget-unavailable-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON);
  });

  // The budget route has no cutover flag, and a paused campaign's budget is still changeable.
  it('does not tie the editor to the status toggle being available', () => {
    fixture.componentRef.setInput('statusToggleEnabled', false);
    fixture.componentRef.setInput('briefCampaigns', [doc({ status: 'paused' })]);
    fixture.detectChanges();

    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect((q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).disabled).toBe(false);
    expect(q('optimization-campaign-budget-edit-c-1')!.getAttribute('aria-disabled')).toBeNull();
  });

  it.each([
    ['zero', '0', 'greater than zero'],
    ['an empty amount', '', 'as a number'],
  ])('refuses %s without calling the service', (_label, amount, expected) => {
    render([doc()]);
    openEditor();
    typeAmount(amount);
    budgetForm().form.controls.budgetType.setValue('daily');
    submit();

    expect(updateCampaignBudget).not.toHaveBeenCalled();
    expect(q('optimization-campaign-budget-amount-error-c-1')!.textContent).toContain(expected);
    const input = fixture.nativeElement.querySelector('#campaign-budget-amount-c-1') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toContain('campaign-budget-amount-error-c-1');
  });

  it('refuses a value that is not a number, rather than coercing it', () => {
    render([doc()]);
    openEditor();
    budgetForm().form.setValue({ budget: '25' as unknown as number, budgetType: 'daily' });
    submit();

    expect(updateCampaignBudget).not.toHaveBeenCalled();
    expect(q('optimization-campaign-budget-amount-error-c-1')).not.toBeNull();
  });

  // Pacing is NOT defaulted: upstream refuses a pacing other than the campaign's own with 409, so
  // a guessed `daily` would turn an omission into a refusal about a choice nobody made.
  it('requires a pacing when the row does not know it, rather than guessing one', () => {
    render([doc()]);
    openEditor();
    expect(budgetForm().form.controls.budgetType.value).toBeNull();
    typeAmount('2500');
    submit();

    expect(updateCampaignBudget).not.toHaveBeenCalled();
    expect(q('optimization-campaign-budget-type-error-c-1')).not.toBeNull();
  });

  it('sends the amount exactly as typed, with the pacing, the brief and the row etag', () => {
    render([doc({ etag: '"9"' })]);
    changeBudget('1234.567', 'lifetime');

    expect(updateCampaignBudget).toHaveBeenCalledTimes(1);
    expect(updateCampaignBudget).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      budget: 1234.567,
      budgetType: 'lifetime',
      etag: '"9"',
      platform: 'google-ads',
    });
  });

  // Only a daily-only platform needs its pacing read; every other one takes either pacing.
  it('does not read live settings for a platform that takes either pacing', () => {
    render([doc()]);
    openEditor();

    expect(getCampaignSettings).not.toHaveBeenCalled();
    expect(budgetForm().dailyOnly()).toBe(false);
  });

  /**
   * X (#3299): campaign-service writes X budgets as a daily amount only and refuses `lifetime` with
   * 409, so the editor offers Daily alone and a lifetime-budgeted campaign is told so up front.
   */
  describe('X (daily only)', () => {
    const xDoc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => doc({ platform: 'twitter-ads', ...over });

    it('reads the live pacing when the editor opens and offers Daily alone, pre-selected', () => {
      render([xDoc()]);
      openEditor();

      expect(getCampaignSettings).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
      expect(budgetForm().dailyOnly()).toBe(true);
      expect(budgetForm().form.controls.budgetType.value).toBe('daily');
      expect(fixture.nativeElement.querySelector('#campaign-budget-type-c-1-lifetime')).toBeNull();
    });

    it('sends a daily change with the X platform hint', () => {
      render([xDoc()]);
      openEditor();
      typeAmount('40');
      submit();

      expect(updateCampaignBudget).toHaveBeenCalledWith(expect.objectContaining({ budget: 40, budgetType: 'daily', platform: 'twitter-ads' }));
    });

    // A pure read: leaving the tab cancels it rather than letting it write after teardown.
    it('cancels an in-flight pacing read when the Optimize tab is destroyed', () => {
      const inFlight = new Subject<CampaignServiceSettingsReadback>();
      getCampaignSettings.mockReturnValue(inFlight.asObservable());
      render([xDoc()]);
      openEditor();
      expect(inFlight.observed).toBe(true);

      fixture.destroy();

      expect(inFlight.observed).toBe(false);
    });

    it('cannot submit while the pacing read is out', () => {
      getCampaignSettings.mockReturnValue(NEVER);
      render([xDoc()]);
      openEditor();
      typeAmount('40');
      submit();

      expect(updateCampaignBudget).not.toHaveBeenCalled();
      expect(q('optimization-campaign-budget-blocked-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_BLOCKED_PACING_CHECK_REASON);
    });

    it('withholds the lever, with its reason, for a lifetime-budgeted campaign rather than letting a 409 happen', () => {
      getCampaignSettings.mockReturnValue(of(settingsWith('lifetime')));
      render([xDoc()]);
      openEditor();
      typeAmount('40');
      submit();

      expect(updateCampaignBudget).not.toHaveBeenCalled();
      expect(q('optimization-campaign-budget-blocked-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_X_LIFETIME_REASON);
      expect(q('optimization-campaign-budget-unavailable-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_X_LIFETIME_REASON);

      // Still closable from its disclosure, then aria-disabled (still focusable) with the reason described.
      const button = q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(button.getAttribute('aria-disabled')).toBeNull();
      button.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();
      expect(button.disabled).toBe(false);
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.getAttribute('aria-describedby')).toBe('campaign-budget-unavailable-c-1');

      // And it stays shut: a click on the unavailable disclosure opens nothing.
      button.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();

      // Known for the session: not read again.
      expect(getCampaignSettings).toHaveBeenCalledTimes(1);
    });

    // Cancel hands focus back to the disclosure; were the now-unavailable disclosure `disabled`, it would be lost.
    it('returns focus to the disclosure when Cancel closes an editor the pacing read made unavailable', () => {
      getCampaignSettings.mockReturnValue(of(settingsWith('lifetime')));
      render([xDoc()]);
      openEditor();
      const cancel = q('optimization-campaign-budget-cancel-c-1')!.querySelector('button') as HTMLButtonElement;
      cancel.focus();
      cancel.click();
      fixture.detectChanges();

      const disclosure = q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement;
      expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();
      expect(disclosure.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(disclosure);
    });

    // A failed read or an unreported pacing does not block: upstream stays the authority.
    it.each([
      ['a failed read', () => throwError(() => new HttpErrorResponse({ status: 503, statusText: 'x' }))],
      ['an unreported pacing', () => of(settingsWith())],
    ])('lets a daily change through after %s, and reads again on the next opening', (_label, answer) => {
      getCampaignSettings.mockImplementation(answer);
      render([xDoc()]);
      openEditor();
      typeAmount('40');
      submit();

      expect(updateCampaignBudget).toHaveBeenCalledWith(expect.objectContaining({ budgetType: 'daily', platform: 'twitter-ads' }));
      openEditor();
      expect(getCampaignSettings).toHaveBeenCalledTimes(2);
    });

    // A read that answers after a project/brief switch belongs to the abandoned context.
    it('drops a pacing read that answers after the context changed, and reads again in the new one', () => {
      const late = new Subject<CampaignServiceSettingsReadback>();
      getCampaignSettings.mockReturnValue(late.asObservable());
      render([xDoc()]);
      openEditor();

      fixture.componentRef.setInput('briefId', 'b-2');
      fixture.detectChanges();
      late.next(settingsWith('lifetime'));
      late.complete();
      fixture.detectChanges();

      const button = q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(q('optimization-campaign-budget-unavailable-c-1')).toBeNull();

      getCampaignSettings.mockReturnValue(of(settingsWith('daily')));
      openEditor();
      expect(getCampaignSettings).toHaveBeenCalledTimes(2);
      expect(getCampaignSettings).toHaveBeenLastCalledWith('tlf', 'b-2', 'c-1');
    });

    it("shows the BFF's X explanation of a 409 in full", () => {
      updateCampaignBudget.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, statusText: 'x', error: { error: CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE, code: 'CONFLICT' } }))
      );
      render([xDoc()]);
      openEditor();
      typeAmount('40');
      submit();

      expect(q('optimization-campaign-budget-error-c-1')!.textContent!.trim()).toBe(CAMPAIGN_BUDGET_X_CONFLICT_MESSAGE);
    });
  });

  it('closes the editor, shows the confirmed budget and toasts the success', () => {
    updateCampaignBudget.mockReturnValue(of(budgetResult({ budget: 1234.567, budgetType: 'lifetime' })));
    render([doc()]);
    changeBudget('1234.567', 'lifetime');

    expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();
    expect(q('optimization-campaign-budget-current-c-1')!.textContent).toContain('1234.567 lifetime');
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Budget changed for KubeCon EU' }));
  });

  it('pre-selects the pacing the row learned from a confirmed change', () => {
    updateCampaignBudget.mockReturnValue(of(budgetResult({ budgetType: 'lifetime' })));
    render([doc()]);
    changeBudget('2500', 'lifetime');

    openEditor();
    expect(budgetForm().form.controls.budgetType.value).toBe('lifetime');
  });

  // The change bumped the row's version; replaying the etag it was read with would 412.
  it('uses the etag the budget change returned for the next budget change on the row', () => {
    render([doc({ etag: '"3"' })]);
    changeBudget('2500');
    updateCampaignBudget.mockReturnValue(of(budgetResult({ etag: '"5"' })));
    changeBudget('3000');

    expect(updateCampaignBudget.mock.calls[0][0].etag).toBe('"3"');
    expect(updateCampaignBudget.mock.calls[1][0].etag).toBe('"4"');
  });

  it('uses the etag the budget change returned for the next pause on the row', () => {
    render([doc({ etag: '"3"' })]);
    changeBudget('2500');
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ etag: '"4"' }));
  });

  it('uses the etag a pause returned for the next budget change on the row', () => {
    render([doc({ etag: '"3"' })]);
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    changeBudget('2500');

    expect(updateCampaignBudget).toHaveBeenCalledWith(expect.objectContaining({ etag: '"5"' }));
  });

  it('disables the editor submit and the toggle while the change is in flight', () => {
    const inFlight = new Subject<CampaignBudgetUpdateResult>();
    updateCampaignBudget.mockReturnValue(inFlight.asObservable());
    render([doc()]);
    changeBudget('2500');

    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect((q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-budget-submit-c-1"] button').disabled).toBe(true);
    expect(q('optimization-toggle-announcement')!.textContent).toContain('Changing the budget of KubeCon EU');

    // A second submit while pending dispatches nothing.
    submit();
    expect(updateCampaignBudget).toHaveBeenCalledTimes(1);

    inFlight.next(budgetResult());
    inFlight.complete();
    fixture.detectChanges();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    [
      409,
      "this campaign's budget could not be changed as requested — the ad platform did not report the budget it is attached to, or that budget is paced differently from the requested budget_type; this endpoint changes an amount, never a pacing model, so change the pacing in the ad platform first",
    ],
  ])('shows a %s refusal in the upstream words, verbatim', (status, message) => {
    updateCampaignBudget.mockReturnValue(throwError(() => new HttpErrorResponse({ status, statusText: 'x', error: { error: message, code: 'X' } })));
    render([doc()]);
    changeBudget('2500');

    expect(q('optimization-campaign-budget-error-c-1')!.textContent!.trim()).toBe(message);
    expect(q('optimization-campaign-budget-unconfirmed-c-1')).toBeNull();
    // The editor stays open with what was typed, so the operator can correct and resubmit.
    expect(budgetForm().form.controls.budget.value).toBe(2500);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: message, sticky: true }));
  });

  it.each([["the BFF's unanswered-write rewrite", 504, CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED]])(
    'warns that %s may already be applied, distinctly from a failure, and does not retry',
    (_label, status, message) => {
      updateCampaignBudget.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status, statusText: 'x', error: { error: message, code: 'SERVICE_UNAVAILABLE' } }))
      );
      render([doc()]);
      changeBudget('2500');

      const warning = q('optimization-campaign-budget-unconfirmed-c-1')!;
      expect(warning).not.toBeNull();
      expect(warning.textContent).toContain('may already be applied');
      expect(warning.textContent).toContain(message);
      expect(q('optimization-campaign-budget-error-c-1')).toBeNull();
      expect(messageAdd).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'warn', summary: 'Budget change not confirmed for KubeCon EU', sticky: true })
      );
      expect(updateCampaignBudget).toHaveBeenCalledTimes(1);

      // Still stated on the row once the editor is closed.
      (q('optimization-campaign-budget-cancel-c-1')!.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(q('optimization-campaign-budget-unconfirmed-note-c-1')).not.toBeNull();
    }
  );

  it('sends the operator to refresh on a 412, and blocks both controls on the row until then', () => {
    updateCampaignBudget.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 412,
            statusText: 'Precondition Failed',
            error: { error: 'the supplied ETag does not match the current version', code: 'PRECONDITION_FAILED' },
          })
      )
    );
    render([doc()]);
    changeBudget('2500');

    expect(q('optimization-campaign-budget-error-c-1')!.textContent).toContain(CAMPAIGN_BUDGET_CONFLICT_MESSAGE);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="optimization-campaign-budget-submit-c-1"] button').disabled).toBe(true);
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);

    // A refresh that proves the row advanced re-arms both, with the re-read etag.
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.detectChanges();
    render([doc({ version: 7, etag: '"7"' })]);
    expect(q('optimization-campaigns-conflict')).toBeNull();
    expect(q('optimization-campaign-budget-error-c-1')).toBeNull();
    updateCampaignBudget.mockReturnValue(of(budgetResult()));
    // The list section re-renders on a re-read, so the editor comes back empty.
    typeAmount('2500');
    budgetForm().form.controls.budgetType.setValue('daily');
    submit();
    expect(updateCampaignBudget.mock.calls.map((c) => c[0].etag)).toEqual(['"3"', '"7"']);
  });

  it('ignores a budget response that lands after the brief has changed, but still toasts it', () => {
    const inFlight = new Subject<CampaignBudgetUpdateResult>();
    updateCampaignBudget.mockReturnValue(inFlight.asObservable());
    render([doc()]);
    changeBudget('2500');

    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.componentRef.setInput('briefId', 'b-2');
    fixture.detectChanges();
    render([doc({ etag: '"8"' })]);

    inFlight.error(new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }));
    fixture.detectChanges();

    expect(q('optimization-campaigns-conflict')).toBeNull();
    expect((q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).disabled).toBe(false);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });
});

/**
 * Monitor findings linked to the lever that resolves them (Optimize first cut).
 *
 * Each finding is campaign-service's brief rule engine output. These pin which control a finding
 * hands the operator, that the control is the row's own (not a copy), and that a finding the UI
 * cannot act on — no lever, unsupported platform, unknown rule, campaign not listed, failed read —
 * says so instead of offering a doomed button or a false all-clear.
 */
describe('OptimizationTabComponent — monitor findings and their levers', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let updateCampaignBudget: ReturnType<typeof vi.fn>;
  let updateCampaignStatus: ReturnType<typeof vi.fn>;
  let getBriefMetrics: ReturnType<typeof vi.fn>;

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'google-ads',
    platform_campaign_id: '1234567890',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  const item = (over: Partial<BriefMetricsActionItem> = {}): BriefMetricsActionItem => ({
    rule: 'underspending',
    priority: 'HIGH',
    campaign_id: 'c-1',
    platform: 'google-ads',
    issue: 'Underspending — 31% of expected spend for this point in the flight',
    action: 'Broaden targeting, raise the bid, or reduce the budget to match realistic delivery',
    ...over,
  });

  const metrics = (items: BriefMetricsActionItem[], okCount = 1, rowCount = 1): BriefMetrics => ({
    brief_id: 'b-1',
    window: 'last_30_days',
    rows: Array.from({ length: rowCount }, (_, i) => ({ campaign_id: `c-${i + 1}`, platform: 'google-ads', status: 'ok' as const })),
    ok_count: okCount,
    action_items: items,
  });

  beforeEach(async () => {
    updateCampaignBudget = vi
      .fn()
      .mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', budget: 2500, budgetType: 'daily', etag: '"4"', serviceStatus: 'created' }));
    updateCampaignStatus = vi
      .fn()
      .mockReturnValue(of({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"5"' }));
    getBriefMetrics = vi.fn().mockReturnValue(of(metrics([])));

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignBudget,
            updateCampaignStatus,
            getBriefMetrics,
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  async function render(campaigns: CampaignIndexDoc[] | null, items: BriefMetricsActionItem[] | BriefMetrics, toggleEnabled = true): Promise<void> {
    getBriefMetrics.mockReturnValue(of(Array.isArray(items) ? metrics(items) : items));
    fixture.componentRef.setInput('briefCampaigns', campaigns);
    fixture.componentRef.setInput('statusToggleEnabled', toggleEnabled);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const lever = (key: string): HTMLButtonElement | null => q(`optimization-finding-lever-${key}`) as HTMLButtonElement | null;

  it('reads the findings for this project and brief', async () => {
    await render([doc()], [item()]);

    expect(getBriefMetrics).toHaveBeenCalledWith('tlf', 'b-1');
  });

  it('renders each finding with its campaign, issue and recommended action', async () => {
    await render([doc()], [item()]);

    const row = q('optimization-finding-c-1-underspending')!;
    expect(row.textContent).toContain('KubeCon EU');
    expect(row.textContent).toContain('Google Ads');
    expect(row.textContent).toContain('Underspending — 31% of expected spend');
    expect(row.textContent).toContain('Broaden targeting');
    expect(row.textContent).toContain('HIGH');
  });

  it.each(['underspending', 'budget_constrained'] as const)('hands a %s finding the budget editor for THAT campaign, focused and unsubmitted', async (rule) => {
    await render([doc(), doc({ id: 'c-2', campaign_name: 'KubeCon NA' })], [item({ rule, campaign_id: 'c-2' })]);

    const button = lever(`c-2-${rule}`)!;
    expect(button.textContent).toContain('Change budget');
    expect(button.getAttribute('aria-label')).toBe('Change budget KubeCon NA');
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-2')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#campaign-budget-panel-c-1')).toBeNull();
    expect(document.activeElement?.id).toBe('campaign-budget-amount-c-2');
    expect(updateCampaignBudget).not.toHaveBeenCalled();
  });

  it('prefills the editor with the budget this session confirmed, and still does not submit', async () => {
    await render([doc()], [item()]);
    // Confirm a budget through the row's own editor first.
    (q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(CampaignBudgetFormComponent)).componentInstance as CampaignBudgetFormComponent;
    form.form.setValue({ budget: 2500, budgetType: 'daily' });
    q('optimization-campaign-budget-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(updateCampaignBudget).toHaveBeenCalledTimes(1);

    lever('c-1-underspending')!.click();
    fixture.detectChanges();

    const reopened = fixture.debugElement.query(By.directive(CampaignBudgetFormComponent)).componentInstance as CampaignBudgetFormComponent;
    expect(reopened.form.controls.budget.value).toBe(2500);
    expect(reopened.form.controls.budgetType.value).toBe('daily');
    expect(updateCampaignBudget).toHaveBeenCalledTimes(1);
  });

  it('hands a zero-delivery finding the row toggle, through the toggle itself', async () => {
    await render([doc()], [item({ rule: 'zero_delivery', priority: 'HIGH' })]);

    const button = lever('c-1-zero_delivery')!;
    expect(button.textContent).toContain('Pause');
    expect(button.getAttribute('aria-label')).toBe('Pause KubeCon EU');
    button.click();
    fixture.detectChanges();

    expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
    expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ campaignId: 'c-1', status: 'PAUSED', etag: '"3"', platform: 'google-ads' }));
  });

  // Money safety: once the finding has paused the campaign it must not turn into a Resume button,
  // because one more click would restart spend on a campaign flagged for delivering nothing.
  it('stops offering the toggle once the finding has paused the campaign, and never offers Resume', async () => {
    await render([doc()], [item({ rule: 'zero_delivery', priority: 'HIGH' })]);

    lever('c-1-zero_delivery')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
    expect(q('optimization-campaign-toggle-c-1')!.textContent).toContain('Resume');
    // Still the Pause lever, disabled with the already-paused reason: the row HAS a control, so
    // "No control for this in LFX One" would be false.
    const button = lever('c-1-zero_delivery')!;
    expect(button.textContent).toContain('Pause');
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe('optimization-finding-blocked-c-1-zero_delivery');
    expect(q('optimization-finding-no-lever-c-1-zero_delivery')).toBeNull();
    expect(q('optimization-finding-c-1-zero_delivery')!.textContent).not.toContain('Resume');
    expect(q('optimization-finding-blocked-c-1-zero_delivery')!.textContent).toContain(CAMPAIGN_FINDING_ALREADY_PAUSED_REASON);
    button.click();
    expect(updateCampaignStatus).toHaveBeenCalledTimes(1);
  });

  it('never offers Resume for a finding about a campaign that is already paused', async () => {
    await render([doc({ status: 'paused' })], [item({ rule: 'zero_delivery' })]);

    expect(q('optimization-campaign-toggle-c-1')!.textContent).toContain('Resume');
    const button = lever('c-1-zero_delivery')!;
    expect(button.textContent).toContain('Pause');
    expect(button.textContent).not.toContain('Resume');
    expect(button.disabled).toBe(true);
    expect(q('optimization-finding-no-lever-c-1-zero_delivery')).toBeNull();
    expect(q('optimization-finding-blocked-c-1-zero_delivery')!.textContent).toContain(CAMPAIGN_FINDING_ALREADY_PAUSED_REASON);
    button.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  it('withholds the toggle lever, with the row reason, when the toggle itself is unavailable', async () => {
    await render([doc()], [item({ rule: 'zero_delivery' })], false);

    const button = lever('c-1-zero_delivery')!;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe('optimization-finding-blocked-c-1-zero_delivery');
    expect(q('optimization-finding-blocked-c-1-zero_delivery')!.textContent!.trim()).not.toBe('');
    button.click();
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  it('withholds the budget lever, with the row reason, for an unprovisioned campaign', async () => {
    await render([doc({ platform_campaign_id: undefined })], [item()]);

    expect(lever('c-1-underspending')!.disabled).toBe(true);
    expect(q('optimization-finding-blocked-c-1-underspending')!.textContent).toContain(CAMPAIGN_BUDGET_UNAVAILABLE_UNPROVISIONED_REASON);
  });

  it.each(['low_ctr', 'no_conversions'] as const)('shows a %s finding with its advice and no lever', async (rule) => {
    await render([doc()], [item({ rule, priority: 'MED' })]);

    expect(lever(`c-1-${rule}`)).toBeNull();
    expect(q(`optimization-finding-no-lever-c-1-${rule}`)).not.toBeNull();
    expect(q(`optimization-finding-c-1-${rule}`)!.textContent).toContain('Broaden targeting');
  });

  it('falls back to no lever for a rule this UI does not know', async () => {
    await render([doc()], [item({ rule: 'paused_should_run' as BriefMetricsActionItem['rule'] })]);

    expect(lever('c-1-paused_should_run')).toBeNull();
    expect(q('optimization-finding-no-lever-c-1-paused_should_run')).not.toBeNull();
  });

  // X budgets are writable (daily only) since #3299, so its findings get the lever too.
  it.each(['twitter-ads'])('offers the budget lever on %s', async (platform) => {
    await render([doc({ platform })], [item({ platform })]);

    expect(lever('c-1-underspending')).not.toBeNull();
  });

  it('offers no lever for a finding whose campaign is not in the list', async () => {
    await render([doc()], [item({ campaign_id: 'c-9' })]);

    expect(lever('c-9-underspending')).toBeNull();
    expect(q('optimization-finding-c-9-underspending')!.textContent).toContain('A campaign not in the list below');
  });

  it('never prints a dollar sign or an amount of its own', async () => {
    await render([doc()], [item(), item({ rule: 'zero_delivery', campaign_id: 'c-1' })]);

    expect(q('optimization-findings')!.textContent).not.toContain('$');
  });

  it('reports a failed read as a failure, not as nothing flagged, and retries it', async () => {
    getBriefMetrics.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    fixture.componentRef.setInput('briefCampaigns', [doc()]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q('optimization-findings-error')).not.toBeNull();
    expect(q('optimization-findings-empty')).toBeNull();

    getBriefMetrics.mockReturnValue(of(metrics([item()])));
    (q('optimization-findings-retry') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getBriefMetrics).toHaveBeenCalledTimes(2);
    expect(q('optimization-finding-c-1-underspending')).not.toBeNull();
  });

  it('qualifies an empty result when not every campaign could be measured', async () => {
    await render([doc()], metrics([], 2, 3));

    expect(q('optimization-findings-empty')!.textContent).toContain('2 of 3 campaigns');
  });

  it('re-reads the findings when the brief changes', async () => {
    await render([doc()], [item()]);
    getBriefMetrics.mockReturnValue(of(metrics([])));

    fixture.componentRef.setInput('briefId', 'b-2');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getBriefMetrics).toHaveBeenLastCalledWith('tlf', 'b-2');
    expect(q('optimization-finding-c-1-underspending')).toBeNull();
  });
});

/**
 * Bid editor, negative keywords and Microsoft keyword actions (#3299).
 *
 * The bid change shares the row's validator with the toggle and the budget editor, so these pin
 * the same etag discipline, the platform gating the BFF enforces, upstream's neutral 409 shown
 * verbatim, and an unconfirmed outcome that is never a plain failure.
 */
describe('OptimizationTabComponent — bid, negatives and Microsoft keyword actions (#3299)', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let updateCampaignBid: ReturnType<typeof vi.fn>;
  let updateCampaignBudget: ReturnType<typeof vi.fn>;
  let updateCampaignTargeting: ReturnType<typeof vi.fn>;
  let updateRedditCampaignTargeting: ReturnType<typeof vi.fn>;
  let updateCampaignSchedule: ReturnType<typeof vi.fn>;
  let executeKeywordActions: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'microsoft-ads',
    platform_campaign_id: '1234567890',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  const bidResult = (over: Partial<CampaignBidUpdateResult> = {}): CampaignBidUpdateResult => ({
    platform: 'microsoft-ads',
    campaignId: 'c-1',
    bid: 1.25,
    bidType: 'cpc',
    etag: '"4"',
    serviceStatus: 'created',
    ...over,
  });

  /** The module this suite renders in; `extraProviders` lets one spec render as a server would (#4983). */
  async function setUp(extraProviders: Provider[] = []): Promise<void> {
    updateCampaignBid = vi.fn().mockReturnValue(of(bidResult()));
    updateCampaignBudget = vi
      .fn()
      .mockReturnValue(of({ platform: 'microsoft-ads', campaignId: 'c-1', budget: 10, budgetType: 'daily', etag: '"5"', serviceStatus: 'created' }));
    executeKeywordActions = vi.fn().mockReturnValue(of({ success: true, total: 1, succeeded: 1, failed: 0, results: [] }));
    updateCampaignTargeting = vi.fn().mockReturnValue(of({ campaignId: 'c-1', etag: '"4"', serviceStatus: 'created' }));
    updateRedditCampaignTargeting = vi.fn().mockReturnValue(of({ campaignId: 'c-1', etag: '"4"', serviceStatus: 'created' }));
    updateCampaignSchedule = vi.fn().mockReturnValue(of({ campaignId: 'c-1', endDate: '2099-03-31', etag: '"4"', serviceStatus: 'created' }));
    messageAdd = vi.fn();

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        ...extraProviders,
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: messageAdd } },
        ConfirmationService,
        {
          provide: CampaignService,
          useValue: {
            updateCampaignBid,
            updateCampaignBudget,
            updateCampaignTargeting,
            updateRedditCampaignTargeting,
            getRedditCampaignTargeting: vi.fn().mockReturnValue(new Subject()),
            updateCampaignSchedule,
            getCampaignTargeting: vi.fn().mockReturnValue(
              of({
                campaign_id: 'c-1',
                platform_campaign_id: '1',
                version: 3,
                etag: '"3"',
                geo_targets: ['urn:li:geo:103644278'],
                location_facet: 'locations',
                targeting: { include: [{ skills: ['urn:li:skill:17'] }] },
                editable: true,
              })
            ),
            getLinkedInAudiences: vi.fn().mockReturnValue(of({ accountId: '1', audiences: [] })),
            searchLinkedInGeoTargets: vi.fn(),
            updateCampaignStatus: vi.fn().mockReturnValue(of(null)),
            addNegativeKeywords: vi.fn(),
            getCampaignSettings: vi
              .fn()
              .mockReturnValue(
                of({ campaign_id: 'c-1', platform_campaign_id: '1', platform: 'linkedin-ads', read_at: '', fields: [], diverged_count: 0, unknown_count: 0 })
              ),
            getKeywordTargeting: vi
              .fn()
              .mockReturnValue(of({ campaign_id: 'c-1', platform: 'reddit-ads', targeting_entity_id: 'ag-1', keywords: [], revision: 'sha256:r1' })),
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            executeKeywordActions,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  }

  beforeEach(async () => {
    await setUp();
  });

  function render(campaigns: CampaignIndexDoc[] | null): void {
    fixture.componentRef.setInput('briefCampaigns', campaigns);
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  /** #4983 ("ss-4"): the labels that tell a brief's campaigns on one platform apart, "—" when absent. */
  it('shows each campaign\'s channel, stage, tactic and created date, and "—" for a legacy campaign', () => {
    render([
      doc({ id: 'g-2', platform: 'google-ads', variant: 'demand-gen', funnel_stage: 'top', tactic: 'prospecting', created_at: '2026-11-02T12:00:00Z' }),
      doc({ id: 'm-1' }),
    ]);

    const labels = (id: string): string[] =>
      ['channel', 'stage', 'tactic', 'created'].map((column) => q(`optimization-campaign-${column}-${id}`)?.textContent?.trim() ?? 'missing');
    // The viewer's own calendar day, so the assertion holds in any CI time zone.
    expect(labels('g-2')).toEqual([
      'Demand Gen',
      'Top of funnel',
      'Prospecting',
      new Date('2026-11-02T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
    ]);
    expect(labels('m-1')).toEqual(['—', '—', '—', '—']);
    const terms = [...(q('optimization-campaign-labels-g-2')?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent?.trim());
    expect(terms).toEqual(['Channel:', 'Stage:', 'Tactic:', 'Created:']);
  });

  it("leaves the created date to the browser during a server render, so the server's day is never shown", async () => {
    TestBed.resetTestingModule();
    await setUp([{ provide: PLATFORM_ID, useValue: 'server' }]);
    render([doc({ id: 'g-2', platform: 'google-ads', variant: 'default', created_at: '2026-11-02T12:00:00Z' })]);

    expect(q('optimization-campaign-created-g-2')?.textContent?.trim()).toBe('—');
    expect(q('optimization-campaign-channel-g-2')?.textContent?.trim()).toBe('Search');
  });

  function bidForm(id = 'c-1'): CampaignBidFormComponent {
    const form = fixture.debugElement.queryAll(By.directive(CampaignBidFormComponent)).find((de) => de.componentInstance.campaignId() === id);
    if (!form) {
      throw new Error(`no bid form open for ${id}`);
    }
    return form.componentInstance as CampaignBidFormComponent;
  }

  function changeBid(bid: number, id = 'c-1'): void {
    (q(`optimization-campaign-bid-edit-${id}`) as HTMLButtonElement).click();
    fixture.detectChanges();
    bidForm(id).form.controls.bid.setValue(bid);
    q(`optimization-campaign-bid-form-${id}`)!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  // LinkedIn joined with campaign-service #318 (its campaign `unitCost`).
  it.each(['microsoft-ads', 'reddit-ads', 'meta-ads', 'twitter-ads', 'linkedin-ads'])('offers the bid editor for %s', (platform) => {
    render([doc({ platform })]);

    const button = q('optimization-campaign-bid-edit-c-1') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-label')).toBe('Change bid for KubeCon EU');
    expect(q('optimization-campaign-bid-unavailable-c-1')).toBeNull();
  });

  // Upstream refuses Google Ads bids with 400; the row says so rather than offering a doomed form.
  it.each(['google-ads'])('withholds the bid editor for %s and says which platforms it supports', (platform) => {
    render([doc({ platform })]);

    const button = q('optimization-campaign-bid-edit-c-1') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe('campaign-bid-unavailable-c-1');
    expect(q('optimization-campaign-bid-unavailable-c-1')!.textContent!.trim()).toBe(CAMPAIGN_BID_UNAVAILABLE_PLATFORM_REASON);
  });

  /**
   * The recorded-bidding line after a bid change (#3299). The index is asynchronous, so right after
   * a change it still holds the old `max_cpc_bid`; the confirmed bid wins, for that campaign only,
   * through refreshes that lag or have caught up, until the brief changes.
   */
  describe('recorded bidding after a bid change', () => {
    const bidding = (id = 'c-1'): string | null => q(`optimization-campaign-bidding-${id}`)?.textContent?.trim() ?? null;

    it('shows the confirmed bid, and keeps it through lagging and caught-up refreshes', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 }), doc({ id: 'c-2', bidding_strategy: 'manual', max_cpc_bid: 0.75, etag: '"7"' })]);
      expect(bidding()).toBe('Bidding: manual · max CPC bid 0.5 in the ad account currency');

      changeBid(1.25);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');
      // Only the campaign that was changed.
      expect(bidding('c-2')).toBe('Bidding: manual · max CPC bid 0.75 in the ad account currency');

      // A refresh whose index has not caught up must not flip it back to the old bid.
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 }), doc({ id: 'c-2', bidding_strategy: 'manual', max_cpc_bid: 0.75, etag: '"7"' })]);
      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');

      // One that has caught up (the write's own version) shows its own value — the same bid.
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 1.25, etag: '"4"', version: 4 })]);
      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');
    });

    it('keeps the confirmed bid against a lagging index (a strictly older version)', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25); // the write answered version 4 ("4")

      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5, etag: '"3"' })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');
      expect(q('optimization-campaign-bid-current-c-1')?.textContent).toContain('1.25');
    });

    it('lets an index that has caught up (the SAME version) win', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25); // version 4

      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 1.3, etag: '"4"', version: 4 })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.3 in the ad account currency');
      expect(q('optimization-campaign-bid-current-c-1')).toBeNull();
    });

    it('shows a v5 refresh at 2.50 over a bid confirmed at v4', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25); // version 4

      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 2.5, etag: '"5"', version: 5 })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 2.5 in the ad account currency');
      expect(q('optimization-campaign-bid-current-c-1')).toBeNull();
    });

    it('gives way to a NEWER indexed bid someone else set, in the row line and the "set here" note alike', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25);

      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 2, etag: '"5"', version: 5 })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 2 in the ad account currency');
      expect(q('optimization-campaign-bid-current-c-1')).toBeNull();
    });

    it('keeps the confirmed bid when the write returned no parseable version', () => {
      updateCampaignBid.mockReturnValue(of(bidResult({ etag: undefined })));
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25);

      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 2, etag: '"9"', version: 9 })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');
    });

    it('reads a confirmed bid as manual, even on a row the index recorded as automatic or not at all', () => {
      render([doc({ bidding_strategy: 'automatic' })]);

      changeBid(1.25);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 1.25 in the ad account currency');
    });

    it('keeps the indexed value when the bid change fails', () => {
      updateCampaignBid.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'automatic strategy' } })));
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);

      changeBid(1.25);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 0.5 in the ad account currency');
    });

    it('drops the confirmed bid when the brief changes', () => {
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);
      changeBid(1.25);

      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.componentRef.setInput('briefId', 'b-2');
      fixture.detectChanges();
      render([doc({ bidding_strategy: 'manual', max_cpc_bid: 0.5 })]);

      expect(bidding()).toBe('Bidding: manual · max CPC bid 0.5 in the ad account currency');
    });
  });

  it('opens the live-settings drawer for the row it was asked from', () => {
    render([doc({ platform: 'linkedin-ads' })]);

    const button = q('optimization-campaign-settings-c-1') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Live settings for KubeCon EU');
    button.click();
    fixture.detectChanges();

    const drawer = fixture.debugElement.query(By.directive(CampaignSettingsDrawerComponent)).componentInstance as CampaignSettingsDrawerComponent;
    expect(drawer.visible()).toBe(true);
    expect(drawer.campaign()?.id).toBe('c-1');
    expect(drawer.briefId()).toBe('b-1');
  });

  it('withholds the bid editor for a campaign never created on its platform', () => {
    render([doc({ platform_campaign_id: undefined })]);

    expect((q('optimization-campaign-bid-edit-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-campaign-bid-unavailable-c-1')!.textContent).toContain('not been created');
  });

  /** #7404: LinkedIn rows replace their targeting; the rules are table-tested in campaign-linkedin-targeting-update.utils.spec.ts. */
  it('offers Change targeting on LinkedIn rows only while the deployment sends custom targeting', () => {
    render([doc({ platform: 'linkedin-ads' }), doc({ id: 'c-2', platform: 'reddit-ads' })]);
    expect(q('optimization-campaign-li-targeting-edit-c-1')).toBeNull();

    fixture.componentRef.setInput('linkedInTargetingEnabled', true);
    fixture.detectChanges();

    expect((q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).disabled).toBe(false);
    expect(q('optimization-campaign-li-targeting-edit-c-2')).toBeNull();
  });

  it('sends the whole targeting with the ETag of the read the panel opened on, then uses the FRESH etag for the next write on the row', () => {
    fixture.componentRef.setInput('linkedInTargetingEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(LinkedInTargetingUpdateFormComponent)).componentInstance as LinkedInTargetingUpdateFormComponent;
    form.submitTargeting.emit({
      change: {
        draft: { clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Kubernetes' }] }], exclude: {}, segmentsAccountId: null },
        geoTargets: [{ urn: 'urn:li:geo:103644278', label: 'United States' }],
      },
      etag: '"5"',
    });
    fixture.detectChanges();

    expect(updateCampaignTargeting).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      targeting: { include: [{ skills: ['urn:li:skill:17'] }] },
      geoTargets: ['urn:li:geo:103644278'],
      etag: '"5"',
    });
    expect(q('optimization-campaign-li-targeting-form-c-1')).toBeNull();
    changeBid(2);
    expect(updateCampaignBid).toHaveBeenLastCalledWith(expect.objectContaining({ etag: '"4"' }));
  });

  it("gives the panel the brief and the row's newest ETag, which an end-date change moves on", () => {
    fixture.componentRef.setInput('linkedInTargetingEnabled', true);
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = (): LinkedInTargetingUpdateFormComponent =>
      fixture.debugElement.query(By.directive(LinkedInTargetingUpdateFormComponent)).componentInstance as LinkedInTargetingUpdateFormComponent;
    expect(form().briefId()).toBe('b-1');
    expect(form().rowEtag()).toBe('"3"');

    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).submitEndDate.emit({
      endDate: '2099-03-31',
    });
    fixture.detectChanges();

    expect(form().rowEtag()).toBe('"4"');
  });

  /** #7462: LinkedIn rows change their end date; the date rules are table-tested in campaign-linkedin-schedule-update.utils.spec.ts. */
  it('offers Change end date on LinkedIn rows only while the deployment turns it on, and sends it with the row etag', () => {
    render([doc({ platform: 'linkedin-ads' }), doc({ id: 'c-2', platform: 'reddit-ads' })]);
    expect(q('optimization-campaign-li-end-date-edit-c-1')).toBeNull();

    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-edit-c-2')).toBeNull();
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent;
    form.submitEndDate.emit({ endDate: '2099-03-31' });
    fixture.detectChanges();

    expect(updateCampaignSchedule).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      endDate: '2099-03-31',
      etag: '"3"',
      platform: 'linkedin-ads',
    });
    expect(q('optimization-campaign-li-end-date-form-c-1')).toBeNull();

    changeBid(2);
    expect(updateCampaignBid).toHaveBeenLastCalledWith(expect.objectContaining({ etag: '"4"' }));
  });

  /** #7515: Reddit rows behind their own flag; the Reddit date rule is table-tested in campaign-schedule-update.utils.spec.ts. */
  it("offers Change end date on Reddit rows behind Reddit's own flag, and sends the Reddit platform to the panel and request", () => {
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'reddit-ads' })]);
    expect(q('optimization-campaign-rd-end-date-edit-c-1')).toBeNull();

    fixture.componentRef.setInput('redditScheduleUpdateEnabled', true);
    fixture.detectChanges();
    (q('optimization-campaign-rd-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent;
    expect(form.platform()).toBe('reddit-ads');
    form.submitEndDate.emit({ endDate: '2099-04-01' });
    fixture.detectChanges();

    expect(updateCampaignSchedule).toHaveBeenCalledWith(expect.objectContaining({ campaignId: 'c-1', endDate: '2099-04-01', platform: 'reddit-ads' }));
    expect(q('optimization-campaign-rd-end-date-form-c-1')).toBeNull();
  });

  /** #7548: Google Ads rows behind their own flag; the panel may send a start date, kept for a retry of an unconfirmed change. */
  it("offers Change end date on Google Ads rows behind Google's own flag, and sends the start date with the end", () => {
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    fixture.componentRef.setInput('redditScheduleUpdateEnabled', true);
    render([doc({ platform: 'google-ads' })]);
    expect(q('optimization-campaign-gg-end-date-edit-c-1')).toBeNull();

    fixture.componentRef.setInput('googleScheduleUpdateEnabled', true);
    fixture.detectChanges();
    updateCampaignSchedule.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    (q('optimization-campaign-gg-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent;
    expect(form.platform()).toBe('google-ads');
    form.submitEndDate.emit({ endDate: '2099-04-30', startDate: '2099-04-01' });
    fixture.detectChanges();

    expect(updateCampaignSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: 'c-1', endDate: '2099-04-30', startDate: '2099-04-01', platform: 'google-ads' })
    );
    expect(form.retryStartDate()).toBe('2099-04-01');
  });

  /** #7952: Meta rows behind their own flag; the date rule is table-tested in campaign-schedule-update.utils.spec.ts. */
  it("offers Change end date on Meta rows behind Meta's own flag, and sends the Meta platform", () => {
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'meta-ads' })]);
    expect(q('optimization-campaign-mt-end-date-edit-c-1')).toBeNull();

    fixture.componentRef.setInput('metaScheduleUpdateEnabled', true);
    fixture.detectChanges();
    (q('optimization-campaign-mt-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent;
    form.submitEndDate.emit({ endDate: '2099-04-01' });

    expect(updateCampaignSchedule).toHaveBeenCalledWith(expect.objectContaining({ campaignId: 'c-1', endDate: '2099-04-01', platform: 'meta-ads' }));
  });

  it('names an end-date change in flight as another change, not an ad set change, on the budget editor', () => {
    updateCampaignSchedule.mockReturnValue(new Subject<never>().asObservable());
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).submitEndDate.emit({
      endDate: '2099-03-31',
    });
    fixture.detectChanges();

    (q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(CAMPAIGN_BUDGET_BLOCKED_OTHER_CHANGE_REASON);
    expect(fixture.nativeElement.textContent).not.toContain(CAMPAIGN_BUDGET_BLOCKED_AD_SET_REASON);
  });

  it("blocks an open end-date panel with the row's reason once a refresh finds the row adopted", () => {
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    render([doc({ platform: 'linkedin-ads', adopted: true })]);
    expect((fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).blockedReason()).toBe(
      LINKEDIN_SCHEDULE_UPDATE_ADOPTED_REASON
    );

    // The disclosure stays focusable for Cancel to hand focus back to, and reads as disabled once the panel closes.
    const disclosure = q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement;
    expect(disclosure.disabled).toBe(false);
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    disclosure.click();
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-form-c-1')).toBeNull();
    expect(disclosure.getAttribute('aria-disabled')).toBe('true');
    disclosure.click();
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-form-c-1')).toBeNull();
  });

  it("shows campaign-service's end-date refusal readably in the panel", () => {
    const gateOff =
      'the requested end date is not accepted: LinkedIn end-date updates are disabled on this deployment (LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED is not "true")';
    updateCampaignSchedule.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: gateOff, code: 'BAD_REQUEST' } })));
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (document.activeElement as HTMLElement | null)?.blur();
    (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).submitEndDate.emit({
      endDate: '2099-03-31',
    });
    fixture.detectChanges();

    expect(q('optimization-campaign-li-end-date-outcome-c-1')!.textContent!.trim()).toBe(LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE);

    // The save's disabled controls dropped focus to the page: the failure hands it back to the field.
    expect(document.activeElement?.id).toBe('campaign-li-end-date-c-1');

    // A definite refusal leaves nothing to retry.
    expect(
      (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).retryEndDate()
    ).toBeNull();

    // An unconfirmed change keeps its date with the row, so the reopened panel can still retry it once it has passed.
    updateCampaignSchedule.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'Internal server error', code: 'INTERNAL_ERROR' } }))
    );
    (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).submitEndDate.emit({
      endDate: '2099-03-30',
    });
    fixture.detectChanges();
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (q('optimization-campaign-li-end-date-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).retryEndDate()).toBe(
      '2099-03-30'
    );

    // A later 412 may also follow a LinkedIn write, so its date replaces the earlier one as the date to retry.
    updateCampaignSchedule.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 412, error: { error: 'version mismatch', code: 'PRECONDITION_FAILED' } }))
    );
    (fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).submitEndDate.emit({
      endDate: '2099-03-29',
    });
    fixture.detectChanges();
    expect((fixture.debugElement.query(By.directive(LinkedInEndDateFormComponent)).componentInstance as LinkedInEndDateFormComponent).retryEndDate()).toBe(
      '2099-03-29'
    );

    // The flag going off takes the open panel with its button, rather than leaving a Save that does nothing.
    fixture.componentRef.setInput('linkedInScheduleUpdateEnabled', false);
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-form-c-1')).toBeNull();
  });

  it('drops a targeting 412 message once a refresh shows the row moved on', () => {
    updateCampaignTargeting.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 412, error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }))
    );
    fixture.componentRef.setInput('linkedInTargetingEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (
      fixture.debugElement.query(By.directive(LinkedInTargetingUpdateFormComponent)).componentInstance as LinkedInTargetingUpdateFormComponent
    ).submitTargeting.emit({
      change: {
        draft: { clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Kubernetes' }] }], exclude: {}, segmentsAccountId: null },
        geoTargets: [{ urn: 'urn:li:geo:103644278', label: 'United States' }],
      },
      etag: '"3"',
    });
    fixture.detectChanges();
    expect(q('optimization-campaign-li-targeting-error-c-1')!.textContent!.trim()).toBe(LINKEDIN_TARGETING_UPDATE_CONFLICT_MESSAGE);

    render([doc({ platform: 'linkedin-ads', version: 4, etag: '"4"' })]);

    expect(q('optimization-campaign-li-targeting-error-c-1')).toBeNull();
  });

  /** #7525: the tab owns the Reddit write; the rules are table-tested in campaign-reddit-targeting-update.utils.spec.ts. */
  it("sends a Reddit panel's change with its read ETag, then hands the panel the FRESH etag, the confirmed status and a reload", () => {
    // Another manager paused the campaign since the list was read: the row adopts the status confirmed with the new ETag (#7537).
    updateRedditCampaignTargeting.mockReturnValue(of({ campaignId: 'c-1', etag: '"4"', serviceStatus: 'paused' }));
    fixture.componentRef.setInput('redditTargetingUpdateEnabled', true);
    render([doc({ platform: 'reddit-ads' })]);
    (q('optimization-campaign-rd-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(RedditTargetingUpdateFormComponent)).componentInstance as RedditTargetingUpdateFormComponent;
    form.submitTargeting.emit({ redditTargeting: { interests: [] }, etag: '"3"' });
    fixture.detectChanges();

    expect(updateRedditCampaignTargeting).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      etag: '"3"',
      redditTargeting: { interests: [] },
    });
    expect(form.rowEtag()).toBe('"4"');
    expect(form.savedCount()).toBe(1);
    expect(form.pending()).toBe(false);
    expect(q('optimization-campaign-toggle-c-1')!.textContent).toContain('Resume');
    // Reddit's keyword revision fingerprints the whole ad-group targeting, so open keyword panels re-read it.
    expect(Object.values(TestBed.inject(CampaignKeywordTargetingService).settledWrites())).toEqual([1]);
  });

  it('refuses a second Reddit targeting change while the row has a write out, and holds the keyword levers meanwhile', () => {
    const response = new Subject<unknown>();
    updateRedditCampaignTargeting.mockReturnValue(response);
    fixture.componentRef.setInput('redditTargetingUpdateEnabled', true);
    render([doc({ platform: 'reddit-ads' })]);
    (q('optimization-campaign-rd-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(RedditTargetingUpdateFormComponent)).componentInstance as RedditTargetingUpdateFormComponent;
    const keywords = TestBed.inject(CampaignNegativeKeywordsService);
    form.submitTargeting.emit({ redditTargeting: { interests: [] }, etag: '"3"' });
    form.submitTargeting.emit({ redditTargeting: { interests: [] }, etag: '"3"' });
    fixture.detectChanges();

    expect(updateRedditCampaignTargeting).toHaveBeenCalledTimes(1);
    expect(keywords.isWriteHeld('tlf', 'c-1')).toBe(true);

    response.next({ campaignId: 'c-1', etag: '"4"', serviceStatus: 'created' });
    response.complete();
    fixture.detectChanges();
    expect(keywords.isWriteHeld('tlf', 'c-1')).toBe(false);
  });

  it('holds the row on a Reddit 412 until Refresh campaigns, whatever the panel re-reads', () => {
    updateRedditCampaignTargeting.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 412, error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }))
    );
    fixture.componentRef.setInput('redditTargetingUpdateEnabled', true);
    render([doc({ platform: 'reddit-ads' })]);
    (q('optimization-campaign-rd-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(RedditTargetingUpdateFormComponent)).componentInstance as RedditTargetingUpdateFormComponent;
    form.submitTargeting.emit({ redditTargeting: { interests: [] }, etag: '"3"' });
    fixture.detectChanges();

    expect(form.pending()).toBe(false);
    expect(form.outcome()).toEqual({ state: 'conflict', message: REDDIT_TARGETING_UPDATE_CONFLICT_MESSAGE });
    expect(form.blockedReason()).not.toBe('');

    // Reload targeting re-reads for display only: it neither dismisses the conflict nor frees the row.
    form.dismissOutcome.emit();
    fixture.detectChanges();
    expect(form.outcome()?.state).toBe('conflict');
    expect(form.blockedReason()).not.toBe('');

    render([doc({ platform: 'reddit-ads', version: 4, etag: '"4"' })]);
    expect(form.outcome()).toBeNull();
    expect(form.blockedReason()).toBe('');
  });

  it('drops a Reddit targeting conflict when a complete list no longer carries the row, so it never returns with it', () => {
    updateRedditCampaignTargeting.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 412, error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } }))
    );
    fixture.componentRef.setInput('redditTargetingUpdateEnabled', true);
    render([doc({ platform: 'reddit-ads' })]);
    (q('optimization-campaign-rd-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = () => fixture.debugElement.query(By.directive(RedditTargetingUpdateFormComponent))?.componentInstance as RedditTargetingUpdateFormComponent;
    form().submitTargeting.emit({ redditTargeting: { interests: [] }, etag: '"3"' });
    fixture.detectChanges();
    expect(form().outcome()?.state).toBe('conflict');

    // A complete list without the row ends its conflict; Refresh campaigns' advanced-etag path never runs for it.
    render([doc({ id: 'c-2' })]);
    // Back at the same version, so nothing advanced: the row is free and the old conflict message is gone with it.
    render([doc({ platform: 'reddit-ads' }), doc({ id: 'c-2' })]);
    expect(form().blockedReason()).toBe('');
    expect(form().outcome()).toBeNull();
  });

  it('frees the row when the brief changes while a targeting change is in flight', () => {
    updateCampaignTargeting.mockReturnValue(new Subject());
    fixture.componentRef.setInput('linkedInTargetingEnabled', true);
    render([doc({ platform: 'linkedin-ads' })]);
    (q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    (
      fixture.debugElement.query(By.directive(LinkedInTargetingUpdateFormComponent)).componentInstance as LinkedInTargetingUpdateFormComponent
    ).submitTargeting.emit({
      change: {
        draft: { clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Kubernetes' }] }], exclude: {}, segmentsAccountId: null },
        geoTargets: [{ urn: 'urn:li:geo:103644278', label: 'United States' }],
      },
      etag: '"3"',
    });
    fixture.detectChanges();
    expect((q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).disabled).toBe(true);

    fixture.componentRef.setInput('briefId', 'b-2');
    fixture.detectChanges();
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.detectChanges();

    expect((q('optimization-campaign-li-targeting-edit-c-1') as HTMLButtonElement).disabled).toBe(false);
  });

  it('sends the bid with the brief, the row etag and the cpc bid type, then uses the FRESH etag for the next write', () => {
    render([doc()]);
    changeBid(1.25);

    expect(updateCampaignBid).toHaveBeenCalledWith({ projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', bid: 1.25, bidType: 'cpc', etag: '"3"' });
    expect(q('optimization-campaign-bid-current-c-1')!.textContent).toContain('1.25 (ad account currency)');
    expect(fixture.nativeElement.textContent).not.toContain('$1.25');
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Bid changed for KubeCon EU' }));

    // The next write on the row (here a second bid) must send the etag the bid change returned.
    changeBid(2);
    expect(updateCampaignBid).toHaveBeenLastCalledWith(expect.objectContaining({ bid: 2, etag: '"4"' }));
  });

  it("shows upstream's neutral 409 verbatim in the editor", () => {
    const message =
      "this campaign's bid cannot be set here: its bidding setup is not a manual per-click bid, or the ad group, ad set or line item this service created for it could not be confirmed; this endpoint never changes a bid strategy — check the campaign in the ad platform";
    updateCampaignBid.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: message, code: 'CONFLICT' } })));
    render([doc()]);
    changeBid(1);

    expect(q('optimization-campaign-bid-error-c-1')!.textContent!.trim()).toBe(message);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: message, sticky: true }));
  });

  it('reports a 503 as "may have applied — verify before retrying", never as a plain failure', () => {
    updateCampaignBid.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503, error: null })));
    render([doc()]);
    changeBid(1);

    expect(q('optimization-campaign-bid-unconfirmed-c-1')!.textContent).toContain(CAMPAIGN_BID_OUTCOME_UNCONFIRMED);
    expect(q('optimization-campaign-bid-error-c-1')).toBeNull();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Bid change not confirmed for KubeCon EU', sticky: true }));

    // Still stated on the row once the editor is closed.
    (q('optimization-campaign-bid-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('optimization-campaign-bid-unconfirmed-note-c-1')!.textContent).toContain('verify it in the ad platform before retrying');
  });

  it('marks the row conflicted on a 412, which blocks the budget editor too', () => {
    updateCampaignBid.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412, error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } })));
    render([doc()]);
    changeBid(1);

    expect(q('optimization-campaign-bid-error-c-1')!.textContent!.trim()).toBe(CAMPAIGN_BID_CONFLICT_MESSAGE);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
  });

  it('holds the toggle and the budget editor while a bid change is in flight', () => {
    const pending = new Subject<CampaignBidUpdateResult>();
    updateCampaignBid.mockReturnValue(pending);
    render([doc()]);
    changeBid(1);

    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-toggle-announcement')!.textContent).toContain('Changing the bid of KubeCon EU');
    pending.next(bidResult());
    pending.complete();
    fixture.detectChanges();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers negative keywords on Google, Microsoft, Reddit and X rows only', () => {
    render([
      doc(),
      doc({ id: 'c-2', platform: 'linkedin-ads', campaign_name: 'Other' }),
      doc({ id: 'c-3', platform: 'reddit-ads', campaign_name: 'Reddit one' }),
      doc({ id: 'c-4', platform: 'twitter-ads', campaign_name: 'X one' }),
      doc({ id: 'c-5', platform: 'google-ads', campaign_name: 'Google one' }),
    ]);

    expect(q('optimization-campaign-negatives-edit-c-1')).not.toBeNull();
    expect(q('optimization-campaign-negatives-edit-c-2')).toBeNull();
    expect(q('optimization-campaign-negatives-edit-c-3')).not.toBeNull();
    expect(q('optimization-campaign-negatives-edit-c-4')).not.toBeNull();
    expect(q('optimization-campaign-negatives-edit-c-5')).not.toBeNull();

    (q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('optimization-campaign-negatives-form-c-1')).not.toBeNull();
    expect(q('optimization-campaign-negatives-edit-c-1')!.getAttribute('aria-expanded')).toBe('true');
  });

  // The editor offers what the row's platform takes: on Reddit, Broad only, and it reads the revision.
  it("hands the row's platform to the negative-keyword editor", () => {
    render([doc({ platform: 'reddit-ads' })]);
    (q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();

    const form = fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent)).componentInstance as CampaignNegativeKeywordsFormComponent;
    expect(form.platform()).toBe('reddit-ads');
    expect(form.form.controls.matchType.value).toBe('Broad');
    expect(TestBed.inject(CampaignService).getKeywordTargeting).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
  });

  it('offers keyword targeting on Reddit and X rows only, and opens the panel for the row', () => {
    render([
      doc(),
      doc({ id: 'c-3', platform: 'reddit-ads', campaign_name: 'Reddit one' }),
      doc({ id: 'c-4', platform: 'twitter-ads', campaign_name: 'X one' }),
    ]);

    expect(q('optimization-campaign-targeting-edit-c-1')).toBeNull();
    expect(q('optimization-campaign-targeting-edit-c-3')).not.toBeNull();
    const disclosure = q('optimization-campaign-targeting-edit-c-4') as HTMLButtonElement;
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');

    disclosure.click();
    fixture.detectChanges();
    const panel = fixture.debugElement.query(By.directive(CampaignKeywordTargetingPanelComponent)).componentInstance as CampaignKeywordTargetingPanelComponent;
    expect(panel.platform()).toBe('twitter-ads');
    expect(panel.campaignId()).toBe('c-4');
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(disclosure.getAttribute('aria-controls')).toBe('campaign-targeting-panel-c-4');

    (q('optimization-campaign-targeting-close-c-4')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('optimization-campaign-targeting-panel-c-4')).toBeNull();
  });

  it("names the brief's Reddit campaigns in the Reddit keyword table and re-reads it on Refresh", () => {
    render([doc({ platform: 'reddit-ads', platform_campaign_id: 't3_abc', campaign_name: 'Reddit one' }), doc({ id: 'c-2', platform_campaign_id: '99' })]);

    const table = fixture.debugElement.query(By.directive(RedditKeywordsTableComponent)).componentInstance as RedditKeywordsTableComponent;
    expect(table.campaignNames()).toEqual({ t3_abc: 'Reddit one' });
    const getRedditKeywords = TestBed.inject(CampaignService).getRedditKeywords as ReturnType<typeof vi.fn>;
    const reads = getRedditKeywords.mock.calls.length;

    q('optimization-refresh')!.click();
    fixture.detectChanges();
    expect(getRedditKeywords.mock.calls.length).toBe(reads + 1);
  });

  // The table's "Add as negative" writes through the same lever as the row's editor, so it is offered
  // for exactly the Reddit rows whose editor is available, and never for a Reddit id two rows share.
  it('hands the Reddit keyword table the brief and the Reddit campaigns that take negatives now', () => {
    render([
      doc({ platform: 'reddit-ads', platform_campaign_id: 't3_abc', campaign_name: 'Reddit one' }),
      doc({ id: 'c-2', platform: 'reddit-ads', platform_campaign_id: 't3_del', status: 'deleted' }),
      doc({ id: 'c-3', platform: 'reddit-ads', platform_campaign_id: undefined }),
      doc({ id: 'c-4', platform: 'reddit-ads', platform_campaign_id: 't3_dup' }),
      doc({ id: 'c-5', platform: 'reddit-ads', platform_campaign_id: 't3_dup' }),
      doc({ id: 'c-6', platform: 'microsoft-ads', platform_campaign_id: '99' }),
    ]);

    const table = fixture.debugElement.query(By.directive(RedditKeywordsTableComponent)).componentInstance as RedditKeywordsTableComponent;
    expect(table.briefId()).toBe('b-1');
    expect(table.negativeTargets()).toEqual({ t3_abc: { campaignId: 'c-1', campaignName: 'Reddit one' } });
  });

  // Unknown is not empty: a list still loading hands the table `null`, which a pending add waits out.
  // A FAILED list read ends nothing on its own, so it hands `{}` and the add stops, saying so.
  it('hands the Reddit keyword table null while the campaign list loads, and no targets once it fails', () => {
    fixture.componentRef.setInput('briefCampaigns', null);
    fixture.componentRef.setInput('campaignsUnavailable', false);
    fixture.detectChanges();
    const table = fixture.debugElement.query(By.directive(RedditKeywordsTableComponent)).componentInstance as RedditKeywordsTableComponent;
    expect(table.negativeTargets()).toBeNull();

    fixture.componentRef.setInput('campaignsUnavailable', true);
    fixture.detectChanges();
    expect(table.negativeTargets()).toEqual({});
  });

  // Closing the panel mid-removal would hide the per-keyword outcome of an irreversible change.
  it('holds the keyword-targeting panel open while its removal is in flight', () => {
    const pending = new Subject<unknown>();
    (TestBed.inject(CampaignService) as unknown as { removeKeywordTargeting: unknown }).removeKeywordTargeting = vi.fn().mockReturnValue(pending);
    render([doc({ platform: 'reddit-ads' })]);
    const disclosure = q('optimization-campaign-targeting-edit-c-1') as HTMLButtonElement;
    disclosure.click();
    fixture.detectChanges();

    TestBed.inject(CampaignKeywordTargetingService).remove({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      campaignName: 'KubeCon EU',
      platform: 'reddit-ads',
      request: { briefId: 'b-1', keywords: [{ keyword: 'kubernetes' }], revision: 'sha256:r1' },
      sent: ['kubernetes'],
    });
    fixture.detectChanges();

    expect(disclosure.disabled).toBe(true);
    // The handler refuses too, not only the disabled button.
    (fixture.componentInstance as unknown as { closeTargetingPanel(id: string): void }).closeTargetingPanel('c-1');
    fixture.detectChanges();
    expect(q('optimization-campaign-targeting-panel-c-1')).not.toBeNull();

    pending.next({ campaign_id: 'c-1', applied_count: 1, results: [{ keyword: 'kubernetes', outcome: 'APPLIED' }] });
    pending.complete();
    fixture.detectChanges();
    expect(disclosure.disabled).toBe(false);
    disclosure.click();
    fixture.detectChanges();
    expect(q('optimization-campaign-targeting-panel-c-1')).toBeNull();
  });

  it('disables keyword targeting, saying why, for a campaign not yet created on its platform', () => {
    render([doc({ platform: 'reddit-ads', platform_campaign_id: '' })]);

    const disclosure = q('optimization-campaign-targeting-edit-c-1') as HTMLButtonElement;
    expect(disclosure.disabled).toBe(true);
    expect(disclosure.getAttribute('aria-describedby')).toBe('campaign-targeting-unavailable-c-1');
    expect(q('optimization-campaign-targeting-unavailable-c-1')!.textContent).toContain('has not been created');
  });

  // Closing the editor mid-request would destroy the form and lose the per-keyword outcomes.
  it('holds the negative-keyword editor open, its disclosure disabled, while a request is in flight', () => {
    const response = new Subject<CampaignNegativeKeywordsResult>();
    (TestBed.inject(CampaignService).addNegativeKeywords as ReturnType<typeof vi.fn>).mockReturnValue(response);
    render([doc()]);
    (q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const formDe = fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent));
    const form = formDe.componentInstance as CampaignNegativeKeywordsFormComponent;
    form.form.setValue({ keywords: 'free', matchType: 'Exact' });
    q('optimization-campaign-negatives-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const disclosure = q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement;
    expect(disclosure.disabled).toBe(true);
    form.cancelEdit.emit();
    fixture.detectChanges();
    expect(q('optimization-campaign-negatives-form-c-1')).not.toBeNull();

    response.next({ campaignId: 'c-1', results: [{ text: 'free', matchType: 'Exact', outcome: 'APPLIED' }], appliedCount: 1 });
    response.complete();
    fixture.detectChanges();
    expect(disclosure.disabled).toBe(false);
    expect(q('optimization-campaign-negatives-results-c-1')).not.toBeNull();

    form.cancelEdit.emit();
    fixture.detectChanges();
    expect(q('optimization-campaign-negatives-form-c-1')).toBeNull();
  });

  // A campaign-list re-read sets the list to null, which unmounts every row and the editor with
  // it, while the request runs on. The pending flag used to be fed by the editor's output, which a
  // destroyed editor cannot emit, so it stayed true: Close was dead and the disclosure disabled.
  it('clears negative-keyword pending when the editor was unmounted mid-request, and keeps the outcome', () => {
    const response = new Subject<CampaignNegativeKeywordsResult>();
    (TestBed.inject(CampaignService).addNegativeKeywords as ReturnType<typeof vi.fn>).mockReturnValue(response);
    render([doc()]);
    (q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent)).componentInstance as CampaignNegativeKeywordsFormComponent;
    form.form.setValue({ keywords: 'free\ncheap', matchType: 'Exact' });
    q('optimization-campaign-negatives-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    // The re-read: the rows (and the editor) go away, then come back with the editor redrawn.
    render(null);
    expect(q('optimization-campaign-negatives-form-c-1')).toBeNull();
    render([doc()]);
    const remounted = () =>
      fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent)).componentInstance as CampaignNegativeKeywordsFormComponent;
    expect(remounted()).not.toBe(form);
    // Still in flight: the redrawn editor holds, and Close does nothing yet.
    remounted().cancelEdit.emit();
    fixture.detectChanges();
    expect(q('optimization-campaign-negatives-form-c-1')).not.toBeNull();

    response.next({
      campaignId: 'c-1',
      appliedCount: 1,
      results: [
        { text: 'free', matchType: 'Exact', outcome: 'APPLIED' },
        { text: 'cheap', matchType: 'Exact', outcome: 'UNCONFIRMED' },
      ],
    });
    response.complete();
    fixture.detectChanges();

    // The redrawn editor shows which keywords the request answered, in the order they were sent.
    const items = Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="optimization-campaign-negatives-result-"]')) as HTMLElement[];
    expect(items.map((item) => item.querySelector('[data-outcome]')!.getAttribute('data-outcome'))).toEqual(['APPLIED', 'UNCONFIRMED']);
    const disclosure = q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement;
    expect(disclosure.disabled).toBe(false);

    // Pending cleared, so Close works; the unconfirmed keyword then stays stated on the row.
    remounted().cancelEdit.emit();
    fixture.detectChanges();
    expect(q('optimization-campaign-negatives-form-c-1')).toBeNull();
    expect(q('optimization-campaign-negatives-unconfirmed-note-c-1')!.textContent).toContain('may have been added');

    // Reopening shows the same outcomes again.
    disclosure.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-testid^="optimization-campaign-negatives-result-"]').length).toBe(2);
    expect(q('optimization-campaign-negatives-unconfirmed-note-c-1')).toBeNull();
  });

  function submitNegatives(response: Subject<CampaignNegativeKeywordsResult>): void {
    (TestBed.inject(CampaignService).addNegativeKeywords as ReturnType<typeof vi.fn>).mockReturnValue(response);
    (q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent)).componentInstance as CampaignNegativeKeywordsFormComponent;
    form.form.setValue({ keywords: 'free', matchType: 'Exact' });
    q('optimization-campaign-negatives-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function settleUnconfirmed(response: Subject<CampaignNegativeKeywordsResult>): void {
    response.next({ campaignId: 'c-1', appliedCount: 0, results: [{ text: 'free', matchType: 'Exact', outcome: 'UNCONFIRMED' }] });
    response.complete();
    fixture.detectChanges();
  }

  function closeNegatives(): void {
    (
      fixture.debugElement.query(By.directive(CampaignNegativeKeywordsFormComponent)).componentInstance as CampaignNegativeKeywordsFormComponent
    ).cancelEdit.emit();
    fixture.detectChanges();
  }

  it("dismisses a row's unconfirmed negative-keywords note", () => {
    render([doc()]);
    const response = new Subject<CampaignNegativeKeywordsResult>();
    submitNegatives(response);
    settleUnconfirmed(response);
    closeNegatives();
    expect(q('optimization-campaign-negatives-unconfirmed-note-c-1')).not.toBeNull();

    q('optimization-campaign-negatives-unconfirmed-dismiss-c-1')!.click();
    fixture.detectChanges();

    expect(q('optimization-campaign-negatives-unconfirmed-note-c-1')).toBeNull();
  });

  it('clears settled negative-keyword results on Refresh, but keeps one in flight', () => {
    render([doc(), doc({ id: 'c-2', campaign_name: 'Other' })]);
    const settled = new Subject<CampaignNegativeKeywordsResult>();
    submitNegatives(settled);
    settleUnconfirmed(settled);
    closeNegatives();
    const service = TestBed.inject(CampaignNegativeKeywordsService);
    // A second campaign's request, still running.
    (TestBed.inject(CampaignService).addNegativeKeywords as ReturnType<typeof vi.fn>).mockReturnValue(new Subject());
    service.submit({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-2',
      campaignName: 'Other',
      platform: 'microsoft-ads',
      keywords: ['x'],
      matchType: 'Exact',
    });

    q('optimization-refresh')!.click();
    fixture.detectChanges();

    expect(q('optimization-campaign-negatives-unconfirmed-note-c-1')).toBeNull();
    expect(service.requests()['tlf|b-1|c-1']).toBeUndefined();
    expect(service.requests()['tlf|b-1|c-2'].pending).toBe(true);
  });

  it('disables negative keywords for a Microsoft campaign never created on the platform', () => {
    render([doc({ platform_campaign_id: '' })]);

    expect((q('optimization-campaign-negatives-edit-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-campaign-negatives-unavailable-c-1')!.textContent).toContain('not been created');
  });

  // The Microsoft row's action carries `platform: 'microsoft-ads'`; a Google row's body is unchanged.
  it("sends platform: 'microsoft-ads' with a Microsoft keyword action, and nothing extra for Google", () => {
    render([doc()]);
    const table = fixture.debugElement.query(By.directive(MicrosoftKeywordsTableComponent)).componentInstance as MicrosoftKeywordsTableComponent;
    const msKeyword = {
      keyword: 'kubernetes',
      matchType: 'Exact',
      qualityScore: null,
      status: 'ENABLED',
      adGroup: 'AG',
      adGroupId: '11',
      criterionId: '22',
      campaign: 'KubeCon EU',
      campaignId: '33',
      impressions: 1,
      clicks: 1,
      ctr: 1,
      avgCpc: 1,
      spend: 1,
      conversions: 0,
    };
    executeKeywordActions.mockReturnValue(
      of({
        success: false,
        total: 1,
        succeeded: 0,
        failed: 1,
        results: [
          {
            success: false,
            action: 'remove',
            keyword: '22',
            message: 'The change was sent but could not be confirmed. Check the keyword in Microsoft Advertising before retrying.',
          },
        ],
      })
    );
    table.keywordAction.emit({ keyword: msKeyword, action: 'remove' });
    fixture.detectChanges();

    expect(executeKeywordActions).toHaveBeenCalledWith('tlf', {
      action: 'remove',
      keywords: [{ campaignId: '33', adGroupId: '11', criterionId: '22', action: 'remove', platform: 'microsoft-ads' }],
    });
    // Microsoft's unconfirmed wording is classified as unconfirmed, under the platform-qualified key.
    const component = fixture.componentInstance as unknown as { actionResults(): Record<string, { state: string }> };
    expect(component.actionResults()['microsoft-ads:11-22'].state).toBe('unconfirmed');
    expect(component.actionResults()['11-22']).toBeUndefined();

    (fixture.componentInstance as unknown as { executeKeywordAction(kw: object, action: string): void }).executeKeywordAction(
      { campaignId: '33', adGroupId: '11', criterionId: '22' },
      'pause'
    );
    expect(executeKeywordActions).toHaveBeenLastCalledWith('tlf', {
      action: 'pause',
      keywords: [{ campaignId: '33', adGroupId: '11', criterionId: '22', action: 'pause' }],
    });
  });

  // A confirmed REMOVE withdraws the keyword's controls for good. Microsoft's rows come from a
  // finished saved report, which can still list the keyword after a re-read; and a re-read while the
  // REMOVE is out must not lose which action the response answers. Both orders are pinned.
  describe('a confirmed Microsoft REMOVE', () => {
    const msRow = {
      keyword: 'kubernetes',
      matchType: 'Exact',
      qualityScore: null,
      status: 'ENABLED',
      adGroup: 'AG',
      adGroupId: '11',
      criterionId: '22',
      campaign: 'KubeCon EU',
      campaignId: '33',
      impressions: 1,
      clicks: 1,
      ctr: 1,
      avgCpc: 1,
      spend: 1,
      conversions: 0,
    };
    const msReport = {
      pulledAt: '2026-10-05T10:00:00Z',
      window: 'last_30_days',
      totalKeywords: 1,
      truncated: false,
      metricsAsOf: '2026-10-05T09:00:00Z',
      metricsPending: false,
      conversionsComplete: true,
      dataIncomplete: false,
      totals: { impressions: 1, clicks: 1, spend: 1, conversions: 0, avgCtr: 1 },
      keywords: [msRow],
    };
    const removed = { success: true, total: 1, succeeded: 1, failed: 0, results: [{ success: true, action: 'remove', keyword: '22', message: 'Removed' }] };

    function renderWithMicrosoftKeywords(): Subject<unknown> {
      (TestBed.inject(CampaignService).getMicrosoftKeywords as ReturnType<typeof vi.fn>).mockReturnValue(of(msReport));
      const response = new Subject<unknown>();
      executeKeywordActions.mockReturnValue(response);
      render([doc()]);
      q('microsoft-keyword-remove-microsoft-ads:11-22')!.click();
      fixture.detectChanges();
      return response;
    }

    function refresh(): void {
      q('optimization-refresh')!.click();
      fixture.detectChanges();
    }

    it('withdraws the controls when the table was re-read while the REMOVE was out', () => {
      const response = renderWithMicrosoftKeywords();
      refresh();

      response.next(removed);
      response.complete();
      fixture.detectChanges();

      expect(q('microsoft-keyword-outcome-microsoft-ads:11-22')!.textContent).toContain('Done');
      expect(q('microsoft-keyword-pause-microsoft-ads:11-22')).toBeNull();
      expect(q('microsoft-keyword-remove-microsoft-ads:11-22')).toBeNull();
    });

    it('keeps them withdrawn after a re-read whose report still lists the keyword', () => {
      const response = renderWithMicrosoftKeywords();
      response.next(removed);
      response.complete();
      fixture.detectChanges();
      expect(q('microsoft-keyword-remove-microsoft-ads:11-22')).toBeNull();

      refresh();

      expect(q('microsoft-keyword-row-microsoft-ads:11-22')).not.toBeNull();
      expect(q('microsoft-keyword-pause-microsoft-ads:11-22')).toBeNull();
      expect(q('microsoft-keyword-remove-microsoft-ads:11-22')).toBeNull();
    });

    // The tab is destroyed on every tab switch (the shell renders it inside `@case`), so the record
    // lives in a root service: a REMOVE confirmed while another tab was open still withdraws the
    // controls when the operator comes back to a report that still lists the keyword.
    it('keeps them withdrawn across a tab switch, even when the response lands while away', () => {
      const response = renderWithMicrosoftKeywords();
      fixture.destroy();

      response.next(removed);
      response.complete();

      // A fresh tab, as the shell creates on the way back to Optimize.
      fixture = TestBed.createComponent(OptimizationTabComponent);
      fixture.componentRef.setInput('projectSlug', 'tlf');
      fixture.componentRef.setInput('briefId', 'b-1');
      render([doc()]);

      expect(q('microsoft-keyword-row-microsoft-ads:11-22')).not.toBeNull();
      expect(q('microsoft-keyword-pause-microsoft-ads:11-22')).toBeNull();
      expect(q('microsoft-keyword-remove-microsoft-ads:11-22')).toBeNull();
    });

    it('keeps the controls after a confirmed PAUSE, and after an unconfirmed REMOVE', () => {
      const response = renderWithMicrosoftKeywords();
      response.next({ ...removed, results: [{ success: false, action: 'remove', keyword: '22', message: 'could not be confirmed' }] });
      response.complete();
      fixture.detectChanges();

      expect(q('microsoft-keyword-remove-microsoft-ads:11-22')).not.toBeNull();
    });
  });

  // A Microsoft action that FAILED definitely is "Failed"; each entry is read at its own position.
  it('classifies a definite Microsoft failure as failed', () => {
    render([doc()]);
    executeKeywordActions.mockReturnValue(
      of({
        success: false,
        total: 1,
        succeeded: 0,
        failed: 1,
        results: [
          {
            success: false,
            action: 'pause',
            keyword: '22',
            message: 'Microsoft Advertising did not apply this keyword change (CampaignServiceInvalidKeyword).',
          },
        ],
      })
    );
    (fixture.componentInstance as unknown as { executeKeywordAction(kw: object, action: string, platform: string): void }).executeKeywordAction(
      { campaignId: '33', adGroupId: '11', criterionId: '22' },
      'pause',
      'microsoft-ads'
    );

    const component = fixture.componentInstance as unknown as { actionResults(): Record<string, { state: string }> };
    expect(component.actionResults()['microsoft-ads:11-22'].state).toBe('failed');
  });
});

describe('OptimizationTabComponent — Meta ad sets (#3299)', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let updateMetaAdSetStatus: ReturnType<typeof vi.fn>;
  let updateMetaAdStatus: ReturnType<typeof vi.fn>;
  let addMetaAd: ReturnType<typeof vi.fn>;
  let listMetaAdSets: ReturnType<typeof vi.fn>;
  let updateCampaignStatus: ReturnType<typeof vi.fn>;
  let getCampaignRecord: ReturnType<typeof vi.fn>;
  let updateRedditEntityStatus: ReturnType<typeof vi.fn>;
  let changeRedditAdCreative: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'meta-ads',
    platform_campaign_id: '120210000000000555',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  const adSet = (over: Partial<CampaignServiceMetaAdSet> = {}): CampaignServiceMetaAdSet => ({
    id: '120210000000000888',
    listed: true,
    name: 'Leads — US',
    status: 'ACTIVE',
    effective_status: 'ACTIVE',
    budget_type: 'daily',
    budget_amount: '50.00',
    impressions: 10,
    clicks: 1,
    cost_micros: 1,
    ctr: 0.1,
    recorded: true,
    deliberately_paused: false,
    ...over,
  });

  const adSets = (sets: CampaignServiceMetaAdSet[]): CampaignServiceMetaAdSets => ({
    campaign_id: 'c-1',
    platform_campaign_id: '120210000000000555',
    window: 'last_30_days',
    currency: 'USD',
    read_at: '2026-10-13T09:30:00Z',
    ad_sets: sets,
    ad_set_count: sets.length,
  });

  /** A BFF error, in its own `{ error, code }` envelope. */
  const bffError = (status: number, code: string, error: string): HttpErrorResponse => new HttpErrorResponse({ status, error: { error, code } });

  beforeEach(async () => {
    updateMetaAdSetStatus = vi
      .fn()
      .mockReturnValue(of({ campaign_id: 'c-1', ad_set_id: '120210000000000888', requested_status: 'PAUSED', outcome: 'APPLIED', etag: '"4"' }));
    updateMetaAdStatus = vi
      .fn()
      .mockReturnValue(
        of({ campaign_id: 'c-1', ad_set_id: '120210000000000888', ad_id: '120210000000000999', requested_status: 'PAUSED', outcome: 'APPLIED', etag: '"4"' })
      );
    addMetaAd = vi
      .fn()
      .mockReturnValue(
        of({ campaign_id: 'c-1', ad_set_id: '120210000000000888', ad_id: '120210000000000777', creative_id: '1', status: 'PAUSED', etag: '"4"' })
      );
    listMetaAdSets = vi.fn().mockReturnValue(of(adSets([adSet()])));
    // The authoritative row read does not answer unless a test says so, so the index path is what
    // releases a hold by default.
    getCampaignRecord = vi.fn().mockReturnValue(NEVER);
    updateRedditEntityStatus = vi.fn().mockReturnValue(NEVER);
    changeRedditAdCreative = vi.fn().mockReturnValue(NEVER);
    updateCampaignStatus = vi
      .fn()
      .mockReturnValue(of({ platform: 'meta-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"9"' }));
    messageAdd = vi.fn();

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: messageAdd } },
        ConfirmationService,
        {
          provide: CampaignService,
          useValue: {
            updateMetaAdSetStatus,
            updateMetaAdStatus,
            addMetaAd,
            listMetaAdSets,
            listMetaAds: vi.fn().mockReturnValue(
              of({
                campaign_id: 'c-1',
                platform_campaign_id: '120210000000000555',
                ad_set_id: '120210000000000888',
                window: 'last_30_days',
                currency: 'USD',
                read_at: '2026-10-15T09:30:00Z',
                truncated: false,
                ads: [{ id: '120210000000000999', listed: true, name: 'Image A', status: 'ACTIVE', impressions: 1, clicks: 0, cost_micros: 0, ctr: 0 }],
                ad_count: 1,
              })
            ),
            getCampaignRecord,
            updateCampaignStatus,
            listRedditEntities: vi.fn().mockReturnValue(NEVER),
            updateRedditEntityStatus,
            changeRedditAdCreative,
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  function render(campaigns: CampaignIndexDoc[] | null): void {
    fixture.componentRef.setInput('briefCampaigns', campaigns);
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  function openPanel(): void {
    (q('optimization-campaign-ad-sets-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function clickToggle(id = '120210000000000888'): void {
    (q(`meta-ad-set-toggle-${id}`) as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  /** #7961: the form's own rules are tested in the shared utils spec and the form's spec. */
  describe('Add ad (#7961)', () => {
    const ad: MetaAdAddContent = { primaryText: 'Text', headline: 'Headline', activate: false, adSetId: '120210000000000888' };
    const form = () => fixture.debugElement.query(By.directive(MetaAdAddFormComponent));

    function openForm(): void {
      render([doc()]);
      fixture.componentRef.setInput('metaAdAdd', { enabled: true, video: false });
      openPanel();
      showForm();
    }

    function showForm(): void {
      (q('meta-ad-set-ads-toggle-120210000000000888') as HTMLButtonElement).click();
      fixture.detectChanges();
      (q('meta-ad-add-open-120210000000000888') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    it('sends the reviewed ad with the row validator, closes the form and uses the new validator next', () => {
      openForm();
      form().componentInstance.submitted.emit(ad);
      fixture.detectChanges();

      expect(addMetaAd).toHaveBeenCalledExactlyOnceWith('tlf', 'c-1', { ...ad, briefId: 'b-1', etag: doc().etag });
      expect(q('meta-ad-sets-outcome-applied')!.textContent).toContain('Added a paused ad');
      expect(form()).toBeNull();
      clickToggle();
      expect(updateMetaAdSetStatus).toHaveBeenCalledWith(expect.objectContaining({ etag: '"4"' }));
    });

    it('closes the form and holds the row when the ad may exist, and keeps the form when it was refused', () => {
      openForm();
      addMetaAd.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'Too long', code: 'BAD_REQUEST' } })));
      form().componentInstance.submitted.emit(ad);
      fixture.detectChanges();
      expect(q('meta-ad-sets-outcome-failed')).not.toBeNull();
      expect(form()).not.toBeNull();

      // The refresh a refusal can ask for removes the panel; the form then starts from the refused ad.
      fixture.componentRef.setInput('briefCampaigns', null);
      fixture.detectChanges();
      expect(form()).toBeNull();
      render([doc()]);
      showForm();
      expect(form().componentInstance['form'].getRawValue()).toMatchObject({ primaryText: 'Text', headline: 'Headline' });

      addMetaAd.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      form().componentInstance.submitted.emit(ad);
      fixture.detectChanges();
      expect(q('meta-ad-sets-outcome-unconfirmed')!.textContent).toContain('could not be confirmed');
      expect(q('meta-ad-sets-record-check-advice')).toBeNull();
      expect(form()).toBeNull();
      expect((q('meta-ad-add-open-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
      expect(getCampaignRecord).toHaveBeenCalledOnce();
    });
  });

  /** #7524: the panel's rules and its own read and write are tested in the shared utils spec and the panel's spec. */
  it('offers Ad groups on Reddit rows only while its flag is on, withheld with its reason for an adopted campaign', () => {
    const reddit = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc =>
      doc({ id: 'r-1', platform: 'reddit-ads', platform_campaign_id: 't2_1', ...over });
    render([doc(), reddit(), reddit({ id: 'r-2', adopted: true })]);
    expect(q('optimization-campaign-reddit-entities-r-1')).toBeNull();

    fixture.componentRef.setInput('redditEntityStatusEnabled', true);
    fixture.detectChanges();

    expect(q('optimization-campaign-reddit-entities-c-1')).toBeNull();
    expect((q('optimization-campaign-reddit-entities-r-2') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-campaign-reddit-entities-unavailable-r-2')!.textContent).toContain('adopted');
    (q('optimization-campaign-reddit-entities-r-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('reddit-entities-panel-r-1')).not.toBeNull();
  });

  describe('Reddit ad-group and ad changes (#7524)', () => {
    const request: RedditEntityPanelRequest = {
      id: 'g1',
      kind: 'ad_group',
      name: 'Group 1',
      status: 'PAUSED',
      recordOnly: false,
      readStatus: 'ACTIVE',
      question: '',
      confirmLabel: '',
    };

    function requestChange(over: Partial<CampaignIndexDoc> = {}, change: RedditEntityPanelRequest = request): void {
      fixture.componentRef.setInput('redditEntityStatusEnabled', true);
      render([doc({ platform: 'reddit-ads', platform_campaign_id: 't2_1', etag: '"7"', ...over })]);
      (q('optimization-campaign-reddit-entities-c-1') as HTMLButtonElement).click();
      fixture.detectChanges();
      const panel = fixture.debugElement.query(By.directive(RedditEntitiesPanelComponent)).componentInstance as RedditEntitiesPanelComponent;
      panel.changeRequested.emit(change);
      fixture.detectChanges();
    }

    it("sends the panel's change with the row's validator, holds and announces the row while it is out, and adopts the answer's", () => {
      const inFlight = new Subject<unknown>();
      updateRedditEntityStatus.mockReturnValue(inFlight);
      requestChange();

      expect(updateRedditEntityStatus).toHaveBeenCalledWith('tlf', 'c-1', 'ad_group', 'g1', { briefId: 'b-1', status: 'PAUSED', etag: '"7"' });
      expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
      expect(q('optimization-toggle-announcement')!.textContent).toContain('Changing an ad group or ad of');

      inFlight.next({ entity: 'ad_group', entity_id: 'g1', requested_status: 'PAUSED', outcome: 'APPLIED', deliberately_paused: true, etag: '"8"' });
      inFlight.complete();
      fixture.detectChanges();
      expect(q('reddit-entities-outcome-applied')).not.toBeNull();
      (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
      expect(updateCampaignStatus).toHaveBeenCalledWith(expect.objectContaining({ etag: '"8"' }));
    });

    it("holds the row after an unconfirmed change until campaign-service's own row is read, and keeps the outcome past the panel", () => {
      updateRedditEntityStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      requestChange();

      expect(getCampaignRecord).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
      expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
      (q('optimization-campaign-reddit-entities-c-1') as HTMLButtonElement).click();
      fixture.detectChanges();
      (q('optimization-campaign-reddit-entities-c-1') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(q('reddit-entities-outcome-unconfirmed')).not.toBeNull();
    });

    it('re-reads an open panel after any completed write on its row, a campaign pause included, so no stale confirmation survives', () => {
      const inFlight = new Subject<CampaignStatusUpdateResult>();
      updateCampaignStatus.mockReturnValue(inFlight.asObservable());
      fixture.componentRef.setInput('redditEntityStatusEnabled', true);
      render([doc({ platform: 'reddit-ads', platform_campaign_id: 't2_1', status: 'active', etag: '"7"' })]);
      (q('optimization-campaign-reddit-entities-c-1') as HTMLButtonElement).click();
      fixture.detectChanges();
      const panel = fixture.debugElement.query(By.directive(RedditEntitiesPanelComponent)).componentInstance as RedditEntitiesPanelComponent;
      expect(panel.reloadToken()).toBe(0);

      (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
      fixture.detectChanges();
      inFlight.next({ platform: 'reddit-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"8"' });
      inFlight.complete();
      fixture.detectChanges();
      expect(panel.reloadToken()).toBe(1);
    });

    it("sends an ad's creative change (#7566) with the row's validator, and holds the row with no retry when it is unconfirmed", () => {
      const creative = { headline: 'Hi', callToAction: 'Learn More', imageUrl: 'https://events.example.org/b.png' };
      changeRedditAdCreative.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 503, error: { error: 'x', code: 'REDDIT_AD_CREATIVE_UNCONFIRMED' } }))
      );
      requestChange({ status: 'created_degraded' }, { ...request, id: 'a1', kind: 'ad', status: 'ACTIVE', readStatus: 'ACTIVE', creative });

      expect(changeRedditAdCreative).toHaveBeenCalledWith('tlf', 'c-1', 'a1', { ...creative, briefId: 'b-1', etag: '"7"' });
      expect(updateRedditEntityStatus).not.toHaveBeenCalled();
      expect(getCampaignRecord).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
      expect(q('reddit-entities-outcome-unconfirmed')!.textContent).toContain('Reddit Ads Manager');
      expect(q('reddit-entities-panel-c-1')!.textContent).not.toContain('Retry');
    });

    it('gives the panel the campaign state: a created_degraded campaign refuses a resume without sending it', () => {
      requestChange({ status: 'created_degraded' }, { ...request, status: 'ACTIVE' });
      const panel = fixture.debugElement.query(By.directive(RedditEntitiesPanelComponent)).componentInstance as RedditEntitiesPanelComponent;
      expect(panel.eligibility()).toEqual(expect.objectContaining({ pause: true, resume: false }));
      expect(updateRedditEntityStatus).not.toHaveBeenCalled();
      expect(q('reddit-entities-outcome-failed')).not.toBeNull();
    });
  });

  it('offers the ad-set panel on Meta rows only', () => {
    render([doc(), doc({ id: 'c-2', platform: 'google-ads' })]);

    expect(q('optimization-campaign-ad-sets-c-1')).not.toBeNull();
    expect(q('optimization-campaign-ad-sets-c-2')).toBeNull();
  });

  it('withholds the panel, with its reason, for a campaign never created on Meta', () => {
    render([doc({ platform_campaign_id: undefined })]);

    expect((q('optimization-campaign-ad-sets-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-campaign-ad-sets-unavailable-c-1')!.textContent).toContain(META_AD_SETS_UNAVAILABLE_UNPROVISIONED_REASON);
  });

  it('lists the ad sets with status, budget and the deliberately-paused badge', () => {
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', effective_status: 'PAUSED', deliberately_paused: true })])));
    render([doc()]);
    openPanel();

    expect(listMetaAdSets).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('meta-ad-set-row-120210000000000888')!.textContent).toContain('Leads — US');
    expect(q('meta-ad-set-status-120210000000000888')!.textContent).toContain('PAUSED');
    expect(q('meta-ad-set-budget-120210000000000888')!.textContent).toContain('50.00 USD daily');
    expect(q('meta-ad-set-deliberately-paused-120210000000000888')).not.toBeNull();
    expect(q('meta-ad-set-toggle-120210000000000888')!.textContent).toContain('Resume');
  });

  it('sends the row ETag as the validator and adopts the one the change returns', () => {
    render([doc()]);
    openPanel();
    clickToggle();

    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);
    expect(updateMetaAdSetStatus).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      adSetId: '120210000000000888',
      status: 'PAUSED',
      etag: '"3"',
    });
    expect(q('meta-ad-sets-outcome-applied')!.textContent).toContain('Paused Leads — US.');

    // The pause bumped the row's version: the next write on the row must send the NEW validator.
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"4"');
  });

  it("pauses one ad from the ad set's Ads section with the row's validator, and adopts the one it returns", () => {
    render([doc()]);
    openPanel();
    (q('meta-ad-set-ads-toggle-120210000000000888') as HTMLButtonElement).click();
    fixture.detectChanges();
    (q('meta-ad-toggle-120210000000000999') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(updateMetaAdSetStatus).not.toHaveBeenCalled();
    expect(updateMetaAdStatus).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      adSetId: '120210000000000888',
      adId: '120210000000000999',
      status: 'PAUSED',
      etag: '"3"',
    });
    expect(q('meta-ad-sets-outcome-applied')!.textContent).toContain('Paused Image A.');
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"4"');
  });

  it('disables every write on the row while the change is in flight, and never sends a second one', () => {
    const response = new Subject<never>();
    updateMetaAdSetStatus.mockReturnValue(response.asObservable());
    render([doc()]);
    openPanel();
    clickToggle();

    expect((q('meta-ad-set-toggle-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    clickToggle();
    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);

    // The budget editor states why it cannot submit.
    (q('optimization-campaign-budget-edit-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(CAMPAIGN_BUDGET_BLOCKED_AD_SET_REASON);
  });

  it('on a 412 re-reads the ad sets, says nothing was changed, and marks the row stale', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(412, 'PRECONDITION_FAILED', 'This campaign changed since it was loaded.')));
    render([doc()]);
    openPanel();
    expect(listMetaAdSets).toHaveBeenCalledTimes(1);
    clickToggle();

    expect(listMetaAdSets).toHaveBeenCalledTimes(2);
    expect(q('meta-ad-sets-outcome-conflict')!.textContent).toContain(META_AD_SET_CONFLICT_MESSAGE);
    expect(q('meta-ad-sets-blocked')!.textContent).toContain(META_AD_SET_BLOCKED_STALE_REASON);
    expect((q('meta-ad-set-toggle-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);
  });

  it('on an UNCONFIRMED pause says it may or may not have applied, re-reads, and prompts a deliberately-paused check', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    render([doc()]);
    openPanel();
    // The re-read shows the ad set paused but NOT recorded as deliberately paused.
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: false })])));
    clickToggle();

    expect(listMetaAdSets).toHaveBeenCalledTimes(2);
    expect(q('meta-ad-sets-outcome-unconfirmed')!.textContent).toContain(META_AD_SET_UNCONFIRMED_MESSAGE);
    expect(q('meta-ad-sets-record-check-advice')!.textContent).toContain(META_AD_SET_DELIBERATE_PAUSE_ADVICE);
    expect(q('meta-ad-sets-record-check-missing')).not.toBeNull();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', sticky: true }));
    // Never retried.
    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);
  });

  it('holds the row on an UNKNOWN validator after an unconfirmed change until a fresh campaign-list read lands, then adopts its etag', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    render([doc()]);
    openPanel();
    clickToggle();

    // The record write may have bumped the row's version: every write on the row waits, and the banner offers Refresh.
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect(q('meta-ad-sets-blocked')!.textContent).toContain(META_AD_SET_BLOCKED_STALE_REASON);
    expect((q('meta-ad-set-toggle-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);

    // The campaign list is re-read (the parent pushes null, then the fresh rows) — even with the SAME
    // indexed etag, a read that started after the change answers the unknown.
    render(null);
    render([doc({ etag: '"7"' })]);
    expect(q('optimization-campaigns-conflict')).toBeNull();
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"7"');
  });

  it('keeps the hold while the index LAGS (a fresh read still carries the pre-write etag)', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    render([doc()]);
    openPanel();
    clickToggle();

    render(null);
    render([doc()]);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    expect(updateCampaignStatus).not.toHaveBeenCalled();
  });

  it('releases the hold with the AUTHORITATIVE etag read from campaign-service, without waiting for the index', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    getCampaignRecord.mockReturnValue(of({ campaign: { id: 'c-1', etag: '"11"' }, statusToggleEnabled: true }));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(getCampaignRecord).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('optimization-campaigns-conflict')).toBeNull();
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"11"');
  });

  it.each([
    ['another campaign', { campaign: { id: 'c-2', etag: '"11"' }, statusToggleEnabled: true }],
    ['no etag', { campaign: { id: 'c-1' }, statusToggleEnabled: true }],
  ])('keeps the hold when the authoritative read names %s', (_label, answer) => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    getCampaignRecord.mockReturnValue(of(answer));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(q('optimization-campaigns-conflict')).not.toBeNull();
  });

  it('asks campaign-service again on Refresh, and keeps the hold when that read fails', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    getCampaignRecord.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    render([doc()]);
    openPanel();
    clickToggle();
    expect(getCampaignRecord).toHaveBeenCalledTimes(1);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();

    getCampaignRecord.mockReturnValue(of({ campaign: { id: 'c-1', etag: '"12"' }, statusToggleEnabled: true }));
    render(null);
    expect(getCampaignRecord).toHaveBeenCalledTimes(2);
    render([doc()]);
    expect(q('optimization-campaigns-conflict')).toBeNull();
  });

  it('keeps the confirmed status overlay while the hold lasts, then hands over to the index that moved past it', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    render([doc({ status: 'active' })]);
    // A confirmed campaign pause first: the row shows "paused" over the index.
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · paused');
    openPanel();
    clickToggle();
    expect(updateMetaAdSetStatus.mock.calls[0][0].etag).toBe('"9"');

    // The index lags on both status and etag: the overlay stays.
    render(null);
    render([doc({ status: 'active', etag: '"9"' })]);
    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · paused');
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    // The index moves past the pre-write etag: released, and from here the index (now carrying the
    // pause) is the row's status and validator, as on any refresh that advanced.
    render(null);
    render([doc({ status: 'paused', etag: '"10"' })]);
    expect(q('optimization-campaigns-conflict')).toBeNull();
    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · paused');
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls.at(-1)?.[0].etag).toBe('"10"');
  });

  it.each([
    [
      409,
      'CONFLICT',
      "the ad set's status was changed on Meta, but this campaign was modified or deleted by another request meanwhile; read the ad sets before retrying",
    ],
    [
      503,
      'SERVICE_UNAVAILABLE',
      'the ad set WAS paused on Meta, but recording it on the campaign failed: a campaign resume would re-activate it; pause it here again',
    ],
    [500, 'INTERNAL_SERVER_ERROR', 'Internal server error'],
  ])('holds the row on an unknown validator after a version-uncertain %i', (status, code, message) => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(status, code, message)));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(q('meta-ad-sets-outcome-failed')!.textContent).toContain(message);
    expect(getCampaignRecord).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    [400, 'VALIDATION_ERROR'],
    [404, 'NOT_FOUND'],
    [428, 'PRECONDITION_REQUIRED'],
  ])('does not hold the row after a pre-send refusal (%i): the version is known', (status, code) => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(status, code, 'refused before anything was sent')));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(getCampaignRecord).not.toHaveBeenCalled();
    expect(q('optimization-campaigns-conflict')).toBeNull();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(false);
  });

  it('ignores an OLDER authoritative read that answers after a newer one released the hold', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    const initial = new Subject<unknown>();
    const refresh = new Subject<unknown>();
    getCampaignRecord.mockReturnValueOnce(initial.asObservable()).mockReturnValueOnce(refresh.asObservable());
    render([doc()]);
    openPanel();
    clickToggle();
    render(null); // Refresh: a second, overlapping record read for the same hold.
    expect(getCampaignRecord).toHaveBeenCalledTimes(2);

    refresh.next({ campaign: { id: 'c-1', etag: '"13"' }, statusToggleEnabled: true });
    initial.next({ campaign: { id: 'c-1', etag: '"12"' }, statusToggleEnabled: true });
    render([doc()]);

    expect(q('optimization-campaigns-conflict')).toBeNull();
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"13"');
  });

  it('ignores an older read that answers FIRST while a newer read for the same hold is still out (last request wins)', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    const initial = new Subject<unknown>();
    const refresh = new Subject<unknown>();
    getCampaignRecord.mockReturnValueOnce(initial.asObservable()).mockReturnValueOnce(refresh.asObservable());
    render([doc()]);
    openPanel();
    clickToggle();
    render(null);

    initial.next({ campaign: { id: 'c-1', etag: '"12"' }, statusToggleEnabled: true });
    render([doc()]);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();

    refresh.next({ campaign: { id: 'c-1', etag: '"13"' }, statusToggleEnabled: true });
    fixture.detectChanges();
    expect(q('optimization-campaigns-conflict')).toBeNull();
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"13"');
  });

  it("never lets a released hold's late read touch the NEW hold that replaced it", () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    const holdARead = new Subject<unknown>();
    getCampaignRecord.mockReturnValueOnce(holdARead.asObservable());
    render([doc()]);
    openPanel();
    clickToggle();

    // Hold A is released by the index moving past its pre-write etag ("3" -> "5").
    render(null);
    render([doc({ etag: '"5"' })]);
    expect(q('optimization-campaigns-conflict')).toBeNull();

    // Hold B: a second uncertain write, sent with "5".
    updateMetaAdSetStatus.mockReturnValue(
      throwError(() => bffError(409, 'CONFLICT', "the ad set's status was changed on Meta, but this campaign was modified"))
    );
    clickToggle();
    expect(updateMetaAdSetStatus.mock.calls.at(-1)?.[0].etag).toBe('"5"');
    expect(q('optimization-campaigns-conflict')).not.toBeNull();

    // A's read finally answers: it must neither release B nor install its etag.
    holdARead.next({ campaign: { id: 'c-1', etag: '"4"' }, statusToggleEnabled: true });
    fixture.detectChanges();
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps a confirmed pause through a Refresh whose index moved but is still OLDER, while held on an unconfirmed ad-set change', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    render([doc({ status: 'active' })]);
    // A confirmed campaign pause: overlay "paused", validator "9".
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    openPanel();
    clickToggle();

    // Refresh: the index has moved ("3" -> "5") but is behind the confirmed "9", and still says active.
    render(null);
    render([doc({ status: 'active', etag: '"5"' })]);

    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · paused');
    expect(q('optimization-campaign-toggle-c-1')!.textContent).toContain('Resume');
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
  });

  it('keeps a confirmed pause through a Refresh whose index is older, with no hold at all, and hands over once the index catches up', () => {
    render([doc({ status: 'active' })]);
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();

    render(null);
    render([doc({ status: 'active', etag: '"5"' })]);
    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · paused');
    expect(q('optimization-campaign-toggle-c-1')!.textContent).toContain('Resume');
    // The next write still sends the CONFIRMED validator, not the older indexed one.
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls.at(-1)?.[0].etag).toBe('"9"');
  });

  it('lets an authoritative record read supersede the confirmed status overlay', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED)));
    const record = new Subject<unknown>();
    getCampaignRecord.mockReturnValueOnce(record.asObservable());
    render([doc({ status: 'active' })]);
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    openPanel();
    clickToggle();

    record.next({ campaign: { id: 'c-1', etag: '"14"', status: 'active' }, statusToggleEnabled: true });
    fixture.detectChanges();
    expect(q('optimization-campaigns-conflict')).toBeNull();
    expect(q('optimization-campaign-row-c-1')!.textContent).toContain('meta-ads · active');
  });

  it('does not release an unknown validator on a list read that was already in flight when the change answered', () => {
    const response = new Subject<never>();
    updateMetaAdSetStatus.mockReturnValue(response.asObservable());
    render([doc()]);
    openPanel();
    clickToggle();
    render(null);
    response.error(bffError(503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED));
    fixture.detectChanges();
    // That read began before the answer: its rows may predate the record write.
    render([doc()]);
    expect(q('optimization-campaigns-conflict')).not.toBeNull();

    render(null);
    render([doc({ etag: '"8"' })]);
    expect(q('optimization-campaigns-conflict')).toBeNull();
  });

  it.each([
    ['another ad set', { ad_set_id: '999', requested_status: 'PAUSED', outcome: 'APPLIED' }],
    ['another status', { ad_set_id: '120210000000000888', requested_status: 'ACTIVE', outcome: 'APPLIED' }],
    ['an outcome campaign-service does not define', { ad_set_id: '120210000000000888', requested_status: 'PAUSED', outcome: 'QUEUED' }],
    ['an empty body', {}],
  ])('treats a 2xx naming %s as UNCONFIRMED: no success toast, no etag adopted, the row held', (_label, body) => {
    updateMetaAdSetStatus.mockReturnValue(of({ campaign_id: 'c-1', etag: '"99"', ...body }));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(q('meta-ad-sets-outcome-unconfirmed')!.textContent).toContain(META_AD_SET_UNCONFIRMED_MESSAGE);
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
    expect(q('optimization-campaigns-conflict')).not.toBeNull();
    // Released by a fresh read, whose etag — not the unverified '"99"' — is what the next write sends.
    render(null);
    render([doc({ etag: '"5"' })]);
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"5"');
  });

  it('returns focus to the Ad sets disclosure when the panel is closed', () => {
    render([doc()]);
    openPanel();
    const disclosure = q('optimization-campaign-ad-sets-c-1') as HTMLButtonElement;
    expect(disclosure.id).toBe('campaign-ad-sets-edit-c-1');
    (q('meta-ad-sets-close')!.querySelector('button') as HTMLButtonElement).focus();
    (q('meta-ad-sets-close')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(q('meta-ad-sets-panel-c-1')).toBeNull();
    expect(document.activeElement).toBe(disclosure);
  });

  it("keeps the BFF's own sentence when only the RECORD is unconfirmed after a pause, and confirms it once the re-read shows it", () => {
    updateMetaAdSetStatus.mockReturnValue(
      throwError(() => bffError(503, META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE, META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED))
    );
    render([doc()]);
    openPanel();
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: true })])));
    clickToggle();

    expect(q('meta-ad-sets-outcome-unconfirmed')!.textContent).toContain(META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED);
    expect(q('meta-ad-sets-record-check-confirmed')).not.toBeNull();
  });

  it('runs the record check in the RESUME direction when only the record clear is unconfirmed after a resume', () => {
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: true })])));
    updateMetaAdSetStatus.mockReturnValue(
      throwError(() => bffError(503, META_AD_SET_PAUSE_RECORD_UNCONFIRMED_CODE, META_AD_SET_PAUSE_RECORD_OUTCOME_UNCONFIRMED))
    );
    render([doc()]);
    openPanel();
    // Meta is ACTIVE now, but the re-read still holds the record.
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'ACTIVE', deliberately_paused: true })])));
    clickToggle();

    expect(updateMetaAdSetStatus.mock.calls[0][0].status).toBe('ACTIVE');
    expect(q('meta-ad-sets-record-check-missing')!.textContent).toContain('still shows Leads — US as deliberately paused');
    expect(q('meta-ad-set-record-action-120210000000000888')!.textContent).toContain('Resume again (clear record)');
  });

  it('treats a response with no BFF envelope (lost connection) as unconfirmed, never as a failure', () => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') })));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(q('meta-ad-sets-outcome-unconfirmed')!.textContent).toContain(META_AD_SET_UNCONFIRMED_MESSAGE);
  });

  it('shows a 409 verbatim and re-reads the ad sets', () => {
    const message = "this campaign's ad sets cannot be activated here: the campaign records no ad set of its own";
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(409, 'CONFLICT', message)));
    render([doc()]);
    openPanel();
    clickToggle();

    expect(q('meta-ad-sets-outcome-failed')!.textContent).toContain(message);
    expect(listMetaAdSets).toHaveBeenCalledTimes(2);
    expect(q('meta-ad-sets-record-check-advice')).toBeNull();
  });

  it('records an unrecorded pause with PAUSED again — never ACTIVE — under the same If-Match, lock and no-retry rules', () => {
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: false })])));
    const response = new Subject<{ campaign_id: string; ad_set_id: string; requested_status: 'PAUSED'; outcome: 'ALREADY_IN_STATE'; etag: string }>();
    updateMetaAdSetStatus.mockReturnValue(response.asObservable());
    render([doc()]);
    openPanel();

    (q('meta-ad-set-record-action-120210000000000888') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(updateMetaAdSetStatus).toHaveBeenCalledWith({
      projectSlug: 'tlf',
      briefId: 'b-1',
      campaignId: 'c-1',
      adSetId: '120210000000000888',
      status: 'PAUSED',
      etag: '"3"',
    });
    // In flight: both of the ad set's actions and the row's own toggle are locked; a second click sends nothing.
    expect((q('meta-ad-set-record-action-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
    expect((q('meta-ad-set-toggle-120210000000000888') as HTMLButtonElement).disabled).toBe(true);
    expect((q('optimization-campaign-toggle-c-1') as HTMLButtonElement).disabled).toBe(true);
    (q('meta-ad-set-record-action-120210000000000888') as HTMLButtonElement).click();
    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);

    // campaign-service answers ALREADY_IN_STATE and records the pause, bumping the row's version.
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: true })])));
    response.next({ campaign_id: 'c-1', ad_set_id: '120210000000000888', requested_status: 'PAUSED', outcome: 'ALREADY_IN_STATE', etag: '"4"' });
    response.complete();
    fixture.detectChanges();

    expect(q('meta-ad-sets-outcome-already')).not.toBeNull();
    expect(q('meta-ad-set-deliberately-paused-120210000000000888')).not.toBeNull();
    expect(q('meta-ad-set-record-action-120210000000000888')).toBeNull();
    (q('optimization-campaign-toggle-c-1') as HTMLButtonElement).click();
    expect(updateCampaignStatus.mock.calls[0][0].etag).toBe('"4"');
  });

  it.each([
    [
      409,
      'CONFLICT',
      "the ad set's status was changed on Meta, but this campaign was modified or deleted by another request meanwhile",
      'Ad set change needs attention',
    ],
    [412, 'PRECONDITION_FAILED', 'This campaign changed since it was loaded.', 'Ad set not changed'],
    [503, META_AD_SET_STATUS_UNCONFIRMED_CODE, META_AD_SET_STATUS_OUTCOME_UNCONFIRMED, 'Ad set change not confirmed'],
  ])('titles the toast for a %i truthfully', (status, code, message, title) => {
    updateMetaAdSetStatus.mockReturnValue(throwError(() => bffError(status, code, message)));
    render([doc()]);
    openPanel();
    clickToggle();

    const toast = messageAdd.mock.calls.at(-1)?.[0] as { summary: string };
    expect(toast.summary).toBe(`${title}: Leads — US (KubeCon EU)`);
  });

  it("passes a created_degraded campaign's state to the panel: Pause allowed, Resume refused with the reason", () => {
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', deliberately_paused: true })])));
    render([doc({ status: 'created_degraded' })]);
    openPanel();

    // The read panel stays available under a non-toggleable campaign state.
    expect(q('meta-ad-set-row-120210000000000888')).not.toBeNull();
    expect(q('meta-ad-sets-campaign-state')!.textContent).toContain(META_AD_SET_RESUME_BLOCKED_DEGRADED_REASON);
    const resume = q('meta-ad-set-toggle-120210000000000888') as HTMLButtonElement;
    expect(resume.textContent).toContain('Resume');
    expect(resume.disabled).toBe(true);
    resume.click();
    expect(updateMetaAdSetStatus).not.toHaveBeenCalled();
  });

  it('refuses, without sending, a direction the campaign state forbids even if one reaches the write', () => {
    render([doc({ status: 'created_degraded' })]);
    const tab = fixture.componentInstance as unknown as {
      campaignRows: () => CampaignRow[] | null;
      changeMetaAdSetStatus(row: CampaignRow, request: { adSetId: string; adSetName: string; status: 'ACTIVE' | 'PAUSED'; kind: 'toggle' | 'record' }): void;
    };
    const row = tab.campaignRows()![0];

    tab.changeMetaAdSetStatus(row, { adSetId: '120210000000000888', adSetName: 'Leads — US', status: 'ACTIVE', kind: 'record' });
    expect(updateMetaAdSetStatus).not.toHaveBeenCalled();

    tab.changeMetaAdSetStatus(row, { adSetId: '120210000000000888', adSetName: 'Leads — US', status: 'PAUSED', kind: 'toggle' });
    expect(updateMetaAdSetStatus).toHaveBeenCalledTimes(1);
    expect(updateMetaAdSetStatus.mock.calls[0][0].status).toBe('PAUSED');
  });

  it('offers no Resume on a paused ad set this service did not create', () => {
    listMetaAdSets.mockReturnValue(of(adSets([adSet({ status: 'PAUSED', recorded: false })])));
    render([doc()]);
    openPanel();

    expect(q('meta-ad-set-toggle-120210000000000888')).toBeNull();
    expect(q('meta-ad-set-no-action-120210000000000888')).not.toBeNull();
  });

  it('mounts the panel with the row it belongs to', () => {
    render([doc()]);
    openPanel();

    const panel = fixture.debugElement.query(By.directive(MetaAdSetsPanelComponent)).componentInstance as MetaAdSetsPanelComponent;
    expect(panel.campaignId()).toBe('c-1');
  });
});

/**
 * Live counters on each campaign row (#3299): rendered from the brief-wide metrics read the tab
 * already makes, so opening the tab adds no per-campaign read; a row reads campaign-service for
 * itself only on Refresh, or when clicked after the brief-wide read could not measure it.
 */
describe('OptimizationTabComponent — live counters (#3299)', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let getCampaignMetrics: ReturnType<typeof vi.fn>;

  const doc = (over: Partial<CampaignIndexDoc> = {}): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'meta-ads',
    platform_campaign_id: '1234567890',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
    ...over,
  });

  const briefMetrics: BriefMetrics = {
    brief_id: 'b-1',
    window: 'last_30_days',
    rows: [
      {
        campaign_id: 'c-1',
        platform: 'meta-ads',
        status: 'ok',
        metrics: {
          campaign_id: 'c-1',
          platform_campaign_id: '1234567890',
          window: 'last_30_days',
          impressions: 1000,
          clicks: 40,
          cost_micros: 5000000,
          ctr: 0.04,
        },
        pacing: { label: 'normal', pct: 100 },
      },
      { campaign_id: 'c-2', platform: 'twitter-ads', status: 'failed', reason: 'the platform read failed' },
    ],
    ok_count: 1,
    action_items: [],
  };

  beforeEach(async () => {
    getCampaignMetrics = vi
      .fn()
      .mockReturnValue(
        of({ campaign_id: 'c-2', platform_campaign_id: '99', window: 'last_7_days', impressions: 500, clicks: 25, cost_micros: 12500000, ctr: 0.05 })
      );

    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            getCampaignMetrics,
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of(briefMetrics)),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.componentRef.setInput('briefCampaigns', [doc(), doc({ id: 'c-2', platform: 'twitter-ads', campaign_name: 'OSS Summit' })]);
    fixture.detectChanges();
  });

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it("hands every row its brief-wide row and shows an ok row's counters without a read of its own", () => {
    const panels = fixture.debugElement.queryAll(By.directive(CampaignLiveMetricsComponent)).map((de) => de.componentInstance as CampaignLiveMetricsComponent);

    expect(panels.map((p) => [p.projectSlug(), p.briefId(), p.campaignId(), p.campaignName(), p.platform(), p.briefRow()?.status])).toEqual([
      ['tlf', 'b-1', 'c-1', 'KubeCon EU', 'meta-ads', 'ok'],
      ['tlf', 'b-1', 'c-2', 'OSS Summit', 'twitter-ads', 'failed'],
    ]);
    expect(q('optimization-campaign-row-c-1')!.contains(q('optimization-campaign-live-counters-c-1'))).toBe(true);
    expect(q('optimization-campaign-live-clicks-c-1')!.textContent?.trim()).toBe('40');
    expect(q('optimization-campaign-live-counters-c-2')).toBeNull();
    expect(getCampaignMetrics).not.toHaveBeenCalled();
  });

  it('reads one campaign only when its row is clicked, for the precise answer', () => {
    (q('optimization-campaign-live-load-c-2') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(getCampaignMetrics).toHaveBeenCalledTimes(1);
    expect(getCampaignMetrics).toHaveBeenCalledWith('tlf', 'b-1', 'c-2');
    expect(q('optimization-campaign-live-counters-c-2')).not.toBeNull();
    expect(q('optimization-campaign-live-window-c-2')!.textContent).toContain('the last 7 days');
  });

  // The tab's Refresh clears its brief-wide read first; a failed re-read must not take a row's own answer with it.
  it("keeps a row's own refreshed counters through a tab Refresh whose brief-wide read fails", () => {
    const service = TestBed.inject(CampaignService) as unknown as { getBriefMetrics: ReturnType<typeof vi.fn> };
    (q('optimization-campaign-live-load-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('optimization-campaign-live-clicks-c-1')!.textContent?.trim()).toBe('25');

    service.getBriefMetrics.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502, statusText: 'Bad Gateway' })));
    (fixture.componentInstance as unknown as { refresh(): void }).refresh();
    fixture.detectChanges();

    expect(service.getBriefMetrics).toHaveBeenCalledTimes(2);
    expect(q('optimization-campaign-live-clicks-c-1')!.textContent?.trim()).toBe('25');
    expect(getCampaignMetrics).toHaveBeenCalledTimes(1);
  });

  it('shows the fresh brief-wide counters once a tab Refresh succeeds after a row Refresh', () => {
    const service = TestBed.inject(CampaignService) as unknown as { getBriefMetrics: ReturnType<typeof vi.fn> };
    (q('optimization-campaign-live-load-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();

    const fresh = structuredClone(briefMetrics);
    fresh.rows[0].metrics!.clicks = 77;
    service.getBriefMetrics.mockReturnValue(of(fresh));
    (fixture.componentInstance as unknown as { refresh(): void }).refresh();
    fixture.detectChanges();

    expect(q('optimization-campaign-live-clicks-c-1')!.textContent?.trim()).toBe('77');
    expect(getCampaignMetrics).toHaveBeenCalledTimes(1);
  });

  it('leaves the row read-only: refreshing counters calls no write', () => {
    const service = TestBed.inject(CampaignService) as unknown as Record<string, ReturnType<typeof vi.fn>>;
    (q('optimization-campaign-live-load-c-1') as HTMLButtonElement).click();
    fixture.detectChanges();

    const called = Object.entries(service)
      .filter(([, fn]) => fn.mock.calls.length > 0)
      .map(([name]) => name);
    expect(called).not.toContain('updateCampaignStatus');
    expect(called).not.toContain('updateCampaignBudget');
    expect(called).toContain('getCampaignMetrics');
  });
});

/**
 * lfx-self-serve-ops#54: a non-root caller is refused the Google Ads monitor, whose customer is shared
 * by every foundation. The tab says so instead of reporting a failure, and still shows the wasted and
 * low-quality-score keyword sections, which read only the project-scoped `/keywords`.
 */
describe('OptimizationTabComponent — shared Google Ads account restriction', () => {
  let fixture: ComponentFixture<OptimizationTabComponent>;
  let service: Record<string, ReturnType<typeof vi.fn>>;

  /** Spend with no conversions (wasted) and a quality score of 3 (low quality), so both sections render. */
  const flaggedKeyword = {
    keyword: 'cheap cloud',
    matchType: 'BROAD',
    qualityScore: 3,
    status: 'ENABLED',
    adGroup: 'AG',
    adGroupId: '1',
    criterionId: '2',
    campaign: 'C',
    campaignId: '555',
    googleAdsUrl: '',
    impressions: 1000,
    clicks: 10,
    ctr: 1,
    avgCpc: 0.5,
    spend: 5,
    conversions: 0,
  };

  beforeEach(async () => {
    service = {
      updateCampaignStatus: vi.fn(),
      getMonitorData: vi.fn().mockReturnValue(of(null)),
      getKeywords: vi.fn().mockReturnValue(of({ keywords: [flaggedKeyword], truncated: false })),
      getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
      getRedditKeywords: vi.fn().mockReturnValue(of(null)),
      getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
      getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
      getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
      getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
      getRedditAccounts: vi.fn().mockReturnValue(of([])),
      getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
      getMetaAccounts: vi.fn().mockReturnValue(of([])),
      getLinkedInMonitor: vi.fn().mockReturnValue(of(null)),
      getRedditMonitor: vi.fn().mockReturnValue(of(null)),
      getMetaMonitor: vi.fn().mockReturnValue(of(null)),
      executeKeywordActions: vi.fn().mockReturnValue(of({ results: [] })),
    };
    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [provideNoopAnimations(), { provide: MessageService, useValue: { add: vi.fn() } }, { provide: CampaignService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('shows the restricted notice and keeps the wasted and low-quality keyword sections', () => {
    service['getMonitorData'].mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'shared account', code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } }))
    );
    fixture.detectChanges();

    expect(el('optimization-restricted')?.textContent).toContain('Google Ads optimization is limited to LF administrators');
    expect(el('optimization-error')).toBeNull();
    expect(el('optimization-wasted-keywords')?.textContent).toContain('cheap cloud');
    expect(el('optimization-low-qs')?.textContent).toContain('cheap cloud');
  });

  it('still reports any other monitor failure as an error', () => {
    service['getMonitorData'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'boom', code: 'INTERNAL_ERROR' } })));
    fixture.detectChanges();

    expect(el('optimization-error')).not.toBeNull();
    expect(el('optimization-restricted')).toBeNull();
    expect(el('optimization-retry')).not.toBeNull();
  });

  // #4837: a role refusal answers 403 again on every retry, so the error offers no Retry.
  it('offers no Retry when the Google read is refused for the caller role', () => {
    service['getMonitorData'].mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403, error: { error: "campaign-service refused to read this project's Google Ads connection." } }))
    );
    fixture.detectChanges();

    expect(el('optimization-error')?.textContent).toContain("campaign-service refused to read this project's Google Ads connection.");
    expect(el('optimization-retry')).toBeNull();
  });

  it('clears cached Google monitor data after a refusal so a pending retry shows loading', () => {
    const payload = { campaigns: [], accountTotals: null, actionItems: [], dateRange: { mode: 'last_30_days' }, pulledAt: '2026-10-01T00:00:00Z' };
    service['getMonitorData'].mockReturnValue(of(payload));
    fixture.detectChanges();
    const instance = fixture.componentInstance as unknown as { fetchData(): void; monitorData(): unknown };
    expect(instance.monitorData()).toEqual(payload);

    service['getMonitorData'].mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403, error: { code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } }))
    );
    instance.fetchData();
    fixture.detectChanges();
    expect(el('optimization-restricted')).not.toBeNull();
    expect(instance.monitorData()).toBeNull();

    service['getMonitorData'].mockReturnValue(new Subject<never>());
    instance.fetchData();
    fixture.detectChanges();
    expect(el('optimization-loading')).not.toBeNull();
    expect(el('optimization-summary')).toBeNull();
  });

  // #7076: every read is account-wide, Microsoft gets a picker from the connection, and an item another project manages
  // keeps no suggested action here.
  it('reads account-wide, offers the Microsoft picker, and withholds actions on campaigns another project manages', () => {
    const connected = (accountId: string, label: string) => ({ state: 'connected', accountId, label });
    const row = (campaignName: string, recordedProjectId: string | null) => ({ campaignId: campaignName, campaignName, recordedProjectId });
    const item = (campaignName: string) => ({ priority: 'HIGH', campaignName, issue: 'Underpacing', action: 'Raise the bid' });
    service['getMonitorConnections'].mockReturnValue(of({ viaCampaignService: true, platforms: { microsoft: connected('187654321', 'CNCF Microsoft') } }));
    service['getLinkedInAccounts'].mockReturnValue(of([{ accountId: '512345678', label: 'LF LinkedIn' }]));
    service['getLinkedInMonitorData'] = vi
      .fn()
      .mockReturnValue(of({ campaigns: [row('kc-other', 'cncf'), row('kc-outside', null)], actionItems: [item('kc-other'), item('kc-outside')] }));
    service['getMicrosoftMonitorData'] = vi.fn().mockReturnValue(of({ campaigns: [], actionItems: [] }));
    // Google items name campaigns by shortName, not the full name.
    const googleMetrics = { spend: 10, budget: 100, pacingPct: 10, impressions: 1, clicks: 0, conversions: 0 };
    service['getMonitorData'].mockReturnValue(
      of({
        campaigns: [
          { campaignId: 'g1', name: 'Events | KubeCon | Search', shortName: 'KubeCon', recordedProjectId: 'cncf', adFormat: 'search', ctr: 0 },
          // A sibling of the same event created outside LFX: the item's campaignId still settles the owner.
          { campaignId: 'g2', name: 'Events | KubeCon | Display', shortName: 'KubeCon', recordedProjectId: null, adFormat: 'search', ctr: 0 },
        ],
        accountTotals: null,
        actionItems: [
          {
            eventName: 'KubeCon',
            campaigns: ['KubeCon'],
            campaignId: 'g1',
            campaignUrls: {},
            priority: 'HIGH',
            issue: 'Underpacing',
            action: 'Raise the budget',
            metrics: googleMetrics,
          },
        ],
        dateRange: { mode: 'last_30_days' },
        pulledAt: '2026-12-11T00:00:00Z',
      })
    );
    fixture.detectChanges();

    expect(service['getMonitorData']).toHaveBeenCalledWith('tlf', 30, true, null);
    expect(el('action-item-row-0')?.textContent).toContain('Managed under cncf');
    expect(service['getLinkedInMonitorData']).toHaveBeenCalledWith('tlf', '512345678', 30, null, true);
    expect(service['getMicrosoftMonitorData']).toHaveBeenCalledWith('tlf', '187654321', 30, true);
    expect(el('microsoft-account-select-opt')).not.toBeNull();
    // No report has finished (no `metricsAsOf`): not checked yet, never the all-clear.
    expect(el('microsoft-opt-unchecked')).not.toBeNull();
    expect(el('microsoft-opt-empty')).toBeNull();
    const items = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="linkedin-action-item"]')).map((n) =>
      (n as HTMLElement).textContent?.replace(/\s+/g, ' ').trim()
    );
    expect(items[0]).toContain('Managed under cncf. Act on it from that project.');
    expect(items[0]).not.toContain('Raise the bid');
    expect(items[1]).toContain('→ Raise the bid');
  });

  // #7076: the Google pick is read; X's discovery list joins its picker; a shared-account refusal hides the X panel.
  it('reads a picked Google account, lists X discovery accounts, and hides X on a shared-account refusal', () => {
    service['getGoogleAdsAccounts'].mockReturnValue(of([{ key: '1000000001', label: 'LF Search' }]));
    service['getMonitorConnections'].mockReturnValue(
      of({ viaCampaignService: true, platforms: { twitter: { state: 'connected', accountId: '18ce54d4x5t', label: 'LF X' } } })
    );
    service['getTwitterAdsAccounts'].mockReturnValue(of({ accounts: [{ key: 'abc123', label: 'Other X' }], connection: { state: 'connected' } }));
    const twitterRead = new Subject<unknown>();
    service['getTwitterMonitorData'] = vi.fn().mockReturnValue(twitterRead);
    fixture.detectChanges();

    const google = el('google-account-select-opt') as HTMLSelectElement;
    google.value = '1000000001';
    google.dispatchEvent(new Event('change'));
    expect(service['getMonitorData']).toHaveBeenLastCalledWith('tlf', 30, true, '1000000001');
    // A pod with the cutover off refuses the pick (409 mismatch): the default account is read, the picker stays.
    service['getMonitorData'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'MONITOR_CUTOVER_MISMATCH' } })));
    google.dispatchEvent(new Event('change'));
    expect(service['getMonitorData']).toHaveBeenLastCalledWith('tlf', 30, true, null);
    service['getMonitorData'].mockReturnValue(of(null));

    fixture.detectChanges();
    const x = el('twitter-account-select-opt') as HTMLSelectElement;
    expect(Array.from(x.options).map((o) => o.value)).toEqual(['18ce54d4x5t', 'abc123']);
    expect(service['getTwitterMonitorData']).toHaveBeenCalledWith('tlf', '18ce54d4x5t', 30, true);

    twitterRead.error(new HttpErrorResponse({ status: 403, error: { code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } }));
    fixture.detectChanges();
    expect(el('twitter-optimization')).toBeNull();
    expect(el('twitter-opt-error')).toBeNull();
  });

  it('replaces refused legacy keywords with a notice, clears cached rows, and recovers on retry', () => {
    const restricted = () => new HttpErrorResponse({ status: 403, error: { code: MONITOR_SHARED_ACCOUNT_RESTRICTED_CODE } });
    service['getMonitorData'].mockReturnValue(throwError(restricted));
    fixture.detectChanges();
    expect(el('optimization-low-qs')?.textContent).toContain('cheap cloud');

    const instance = fixture.componentInstance as unknown as { fetchData(): void; keywordsData(): unknown };
    service['getKeywords'].mockReturnValue(throwError(restricted));
    instance.fetchData();
    fixture.detectChanges();
    expect(el('optimization-keywords-restricted')?.textContent).toContain('keyword insights are limited to LF administrators');
    expect(el('optimization-low-qs')).toBeNull();
    expect(el('wasted-keywords-all-clear')).toBeNull();
    expect(instance.keywordsData()).toBeNull();

    service['getKeywords'].mockReturnValue(of({ keywords: [flaggedKeyword], truncated: false }));
    fixture.componentRef.setInput('projectSlug', 'acme-foundation');
    fixture.detectChanges();
    expect(el('optimization-keywords-restricted')).toBeNull();
    expect(el('optimization-low-qs')?.textContent).toContain('cheap cloud');
    expect(service['getKeywords']).toHaveBeenLastCalledWith('acme-foundation', 30);
  });
});

/**
 * The write state survives a tab switch (#7533). The campaigns page provides `OptimizationWriteStateService`; the
 * parent's `@switch` destroys the tab, and a rebuilt one must still show the row lock and the conflict. Wiring only:
 * the context rule itself is `optimization-write-state.service.spec.ts`'s.
 */
describe('OptimizationTabComponent — write state across a tab switch (#7533)', () => {
  let updateCampaignStatus: ReturnType<typeof vi.fn>;
  const doc = (): CampaignIndexDoc => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'google-ads',
    campaign_name: 'KubeCon EU',
    status: 'created',
    version: 3,
    etag: '"3"',
  });

  beforeEach(async () => {
    updateCampaignStatus = vi.fn();
    await TestBed.configureTestingModule({
      imports: [OptimizationTabComponent],
      providers: [
        provideNoopAnimations(),
        OptimizationWriteStateService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            updateCampaignStatus,
            getMonitorData: vi.fn().mockReturnValue(of(null)),
            getKeywords: vi.fn().mockReturnValue(of({ keywords: [] })),
            getMicrosoftKeywords: vi.fn().mockReturnValue(of(null)),
            getRedditKeywords: vi.fn().mockReturnValue(of(null)),
            getLinkedInAccounts: vi.fn().mockReturnValue(of([])),
            getMonitorConnections: vi.fn().mockReturnValue(of({ viaCampaignService: false, platforms: {} })),
            getGoogleAdsAccounts: vi.fn().mockReturnValue(of([])),
            getTwitterAdsAccounts: vi.fn().mockReturnValue(of({ accounts: [], connection: { state: 'no_connection', accountId: null, label: null } })),
            getRedditAccounts: vi.fn().mockReturnValue(of([])),
            getBriefMetrics: vi.fn().mockReturnValue(of({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] })),
            getMetaAccounts: vi.fn().mockReturnValue(of([])),
            getLinkedInMonitor: vi.fn().mockReturnValue(of(null)),
            getRedditMonitor: vi.fn().mockReturnValue(of(null)),
            getMetaMonitor: vi.fn().mockReturnValue(of(null)),
          },
        },
      ],
    }).compileComponents();
  });

  function mount(briefId = 'b-1'): ComponentFixture<OptimizationTabComponent> {
    const fixture = TestBed.createComponent(OptimizationTabComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', briefId);
    fixture.componentRef.setInput('briefCampaigns', [doc()]);
    fixture.componentRef.setInput('statusToggleEnabled', true);
    fixture.detectChanges();
    return fixture;
  }

  const toggle = (fixture: ComponentFixture<OptimizationTabComponent>): HTMLButtonElement =>
    fixture.nativeElement.querySelector('[data-testid="optimization-campaign-toggle-c-1"]');

  it('keeps the row locked while its write runs, and settles it after the tab that sent it is gone', () => {
    const response = new Subject<unknown>();
    updateCampaignStatus.mockReturnValue(response);
    const first = mount();
    toggle(first).click();
    first.destroy();

    const rebuilt = mount();
    expect(toggle(rebuilt).disabled).toBe(true);

    response.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"4"' });
    response.complete();
    rebuilt.detectChanges();
    expect(toggle(rebuilt).disabled).toBe(false);
    expect(TestBed.inject(OptimizationWriteStateService).toggledEtag()['c-1']).toBe('"4"');
    // The shared panel token moves too, so an entity panel the rebuilt tab opened meanwhile re-reads.
    expect(TestBed.inject(OptimizationWriteStateService).redditEntitiesReload()['c-1']).toBe(1);
  });

  it('lets a provably newer list supersede a validator a read-in-flight marker kept, after the tab was gone', () => {
    const response = new Subject<unknown>();
    updateCampaignStatus.mockReturnValue(response);
    const first = mount();
    toggle(first).click();
    // The parent begins a re-read, then the operator leaves the tab before the toggle answers.
    first.componentRef.setInput('briefCampaigns', null);
    first.detectChanges();
    first.destroy();
    response.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"4"' });
    response.complete();
    const state = TestBed.inject(OptimizationWriteStateService);
    expect(state.toggledEtag()['c-1']).toBe('"4"');

    const rebuilt = TestBed.createComponent(OptimizationTabComponent);
    rebuilt.componentRef.setInput('projectSlug', 'tlf');
    rebuilt.componentRef.setInput('briefId', 'b-1');
    rebuilt.componentRef.setInput('briefCampaigns', [{ ...doc(), status: 'paused', etag: '"5"' }]);
    rebuilt.detectChanges();

    expect(state.toggledEtag()['c-1']).toBeUndefined();
  });

  it('clears a validator a late write cached below a newer baseline the rebuilt tab already took', () => {
    const response = new Subject<unknown>();
    updateCampaignStatus.mockReturnValue(response);
    const first = mount();
    toggle(first).click();
    first.destroy();

    // The rebuilt tab's list arrives at "5" BEFORE the original write answers with "4".
    const rebuilt = TestBed.createComponent(OptimizationTabComponent);
    rebuilt.componentRef.setInput('projectSlug', 'tlf');
    rebuilt.componentRef.setInput('briefId', 'b-1');
    rebuilt.componentRef.setInput('briefCampaigns', [{ ...doc(), status: 'paused', etag: '"5"' }]);
    rebuilt.detectChanges();
    response.next({ platform: 'google-ads', campaignId: 'c-1', newStatus: 'PAUSED', success: true, serviceStatus: 'paused', etag: '"4"' });
    response.complete();
    const state = TestBed.inject(OptimizationWriteStateService);
    expect(state.toggledEtag()['c-1']).toBe('"4"');

    // A refresh still at "5" matches the baseline, but is newer than the cached "4", so it wins.
    rebuilt.componentRef.setInput('briefCampaigns', [{ ...doc(), status: 'paused', etag: '"5"' }]);
    rebuilt.detectChanges();

    expect(state.toggledEtag()['c-1']).toBeUndefined();
  });

  it('keeps a 412 conflict for the same brief, and drops it for another', () => {
    updateCampaignStatus.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 412, statusText: 'Precondition Failed', error: { error: 'etag mismatch', code: 'PRECONDITION_FAILED' } })
      )
    );
    const first = mount();
    toggle(first).click();
    first.destroy();

    const rebuilt = mount();
    expect(rebuilt.nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).not.toBeNull();
    rebuilt.destroy();

    expect(mount('b-2').nativeElement.querySelector('[data-testid="optimization-campaigns-conflict"]')).toBeNull();
  });
});
