// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LINKEDIN_CONVERSIONS_OWNER_MESSAGE, LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE } from '@lfx-one/shared/constants';
import type { CampaignBriefOutput, CampaignImplementationDraft, LinkedInConversionsState, LinkedInObjectiveDraft } from '@lfx-one/shared/interfaces';
import { emptyLinkedInObjectiveDraft, linkedInTargetCostCreateRefusal } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import { stubCreativeLibraryUpload, STATE_ONLY, tabComponentUnderTest, trackStateOnlyTests } from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();
trackStateOnlyTests();

/**
 * Wiring only (#5764 rows 2 and 4). What the draft sends, how a stored draft is read and why Create waits are rules in
 * `campaign-linkedin-objective-form.utils.ts`, tested there; the picker is tested in its own spec. Here: the draft
 * reaches the request (and nothing by default), the saved draft and the restore, and its refusal reaches Create. The
 * target cost (campaign-service#674) on the same terms: its rules are in `campaign-linkedin-target-cost.utils.ts`.
 */
describe('ImplementationTabComponent linkedin objective', () => {
  /** The active foundation: a foundation switch keeps the page (and the tab) mounted. */
  const foundation = signal({ slug: 'tlf' });
  const ACCOUNT = { accountId: 'urn:li:sponsoredAccount:111', label: 'First Account', orgId: 'urn:li:organization:1', status: 'ACTIVE' };
  const SECOND = { ...ACCOUNT, accountId: 'urn:li:sponsoredAccount:222', label: 'Second Account' };
  const DRAFT: LinkedInObjectiveDraft = { objective: 'conversions', conversions: ['104012'], conversionsOwner: `tlf|${ACCOUNT.accountId}` };
  let createCampaign: ReturnType<typeof vi.fn>;

  const brief = (slug = 'kubecon-eu-2026', programType?: string): CampaignBriefOutput =>
    ({
      programType,
      eventDetails: { name: 'KubeCon EU 2026', slug, countryCode: 'US', registrationUrl: 'https://example.com/kubecon' },
      totalBudget: 500,
      selectedPlatforms: ['linkedin-ads'],
      linkedInCopy: {
        variants: [{ introText: 'Intro', headline: 'Headline' }],
        recommendedGeoTargets: [{ urn: 'urn:li:geo:103644278', label: 'United States' }],
        recommendedTargetingProfile: 'cloud-native',
      },
      keywords: [],
      hsUtm: null,
    }) as unknown as CampaignBriefOutput;
  const c = (f: ComponentFixture<ImplementationTabComponent>): Record<string, any> => f.componentInstance as unknown as Record<string, any>;

  async function mount(
    draft: CampaignImplementationDraft | null = null,
    programType?: string
  ): Promise<{
    f: ComponentFixture<ImplementationTabComponent>;
    latest: () => CampaignImplementationDraft | null;
  }> {
    const f = TestBed.createComponent(tabComponentUnderTest());
    let captured: CampaignImplementationDraft | null = null;
    f.componentInstance.draftChange.subscribe((d: CampaignImplementationDraft) => (captured = d));
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-1', message: null, approved: true });
    f.componentRef.setInput('linkedInConversionsEnabled', true);
    if (draft !== null) f.componentRef.setInput('draft', draft);
    f.componentRef.setInput('briefData', brief('kubecon-eu-2026', programType));
    c(f)['selectedPlatforms'].set(['linkedin-ads']);
    f.detectChanges();
    await f.whenStable();
    c(f)['campaignForm'].controls['eventName'].setValue('KubeCon EU 2026');
    c(f)['campaignForm'].controls['registrationUrl'].setValue('https://example.com/kubecon');
    c(f)['campaignForm'].controls['startDate'].setValue('2026-09-01');
    c(f)['campaignForm'].controls['endDate'].setValue('2026-09-30');
    f.detectChanges();
    return { f, latest: () => captured };
  }

  beforeEach(async () => {
    createCampaign = vi.fn().mockReturnValue(of({ result: { campaigns: [], errors: [] } }));
    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProjectContextService, useValue: { activeContext: foundation } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            createCampaign,
            getLinkedInAccounts: () => of([ACCOUNT, SECOND]),
            getLinkedInTargetingProfiles: () => of([]),
            getCreativeAssetPlan: () => of({ platforms: [], assignments: [], gaps: [], unclassified: [], unused: [] }),
          },
        },
      ],
    }).compileComponents();
  });

  it('sends nothing by default, and the objective and rules once chosen', STATE_ONLY, async () => {
    const { f } = await mount();
    c(f)['submit']();
    const before = createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig'];
    expect(before).not.toHaveProperty('objective');
    expect(before).not.toHaveProperty('conversions');

    c(f)['onLinkedInObjectiveDraftChange'](DRAFT);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    expect(createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig']).toMatchObject({ objective: 'conversions', conversions: ['104012'] });
  });

  it('saves the objective in the draft, restores it, and drops it on a brief switch', STATE_ONLY, async () => {
    const first = await mount();
    c(first.f)['onLinkedInObjectiveDraftChange'](DRAFT);
    const saved = first.latest();
    expect(saved).toMatchObject({ linkedInObjectiveDraft: DRAFT });
    first.f.destroy();

    const { f } = await mount(saved);
    expect(c(f)['linkedInObjectiveDraft']()).toEqual(DRAFT);

    f.componentRef.setInput('draft', null);
    f.componentRef.setInput('briefData', brief('oss-na-2026'));
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['linkedInObjectiveDraft']()).toEqual(emptyLinkedInObjectiveDraft());
  });

  it('sends a typed target cost inside automatic bidding, holds Create on a refused one, and drops it with manual bidding', STATE_ONLY, async () => {
    const { f } = await mount();
    f.componentRef.setInput('biddingEnabled', true);
    f.componentRef.setInput('linkedInTargetCostEnabled', true);
    c(f)['onLinkedInObjectiveDraftChange']({ ...emptyLinkedInObjectiveDraft(), targetCost: '17.88' });
    expect(c(f)['linkedInObjectivePickerShown']()).toBe(true);
    c(f)['submit']();
    expect(createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig']['bidding']).toEqual({ strategy: 'automatic', targetAmount: 17.88 });

    const refused = { ...emptyLinkedInObjectiveDraft(), targetCost: '0' };
    c(f)['onLinkedInObjectiveDraftChange'](refused);
    expect(c(f)['createBlockedReason']()).toBe(linkedInTargetCostCreateRefusal(refused, true));

    c(f)['onBiddingChange']('linkedin-ads', { strategy: 'manual', bidAmount: 5 });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    expect(createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig']['bidding']).toEqual({ strategy: 'manual', bidAmount: 5 });
  });

  it('holds a typed target cost, keeping its field, while the bidding and target cost capabilities are both unread', STATE_ONLY, async () => {
    const { f } = await mount();
    f.componentRef.setInput('biddingEnabled', null);
    f.componentRef.setInput('linkedInTargetCostEnabled', null);
    const typed = { ...emptyLinkedInObjectiveDraft(), targetCost: '17.88' };
    c(f)['onLinkedInObjectiveDraftChange'](typed);
    expect(c(f)['linkedInTargetCostFieldShown']()).toBe(true);
    expect(c(f)['createBlockedReason']()).toBe(linkedInTargetCostCreateRefusal(typed, false, true));

    f.componentRef.setInput('biddingEnabled', true);
    f.componentRef.setInput('linkedInTargetCostEnabled', true);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    expect(createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig']['bidding']).toEqual({ strategy: 'automatic', targetAmount: 17.88 });
  });

  it('holds Create, never dropping the choice, for rules of another ad account and while the capability is off', STATE_ONLY, async () => {
    const { f } = await mount();
    c(f)['onLinkedInObjectiveDraftChange'](DRAFT);
    c(f)['campaignForm'].controls['linkedInAccountId'].setValue(SECOND.accountId);
    expect(c(f)['createBlockedReason']()).toBe(`LinkedIn Ads: ${LINKEDIN_CONVERSIONS_OWNER_MESSAGE}`);
    expect(c(f)['linkedInObjectiveDraft']()).toEqual(DRAFT);

    c(f)['campaignForm'].controls['linkedInAccountId'].setValue(ACCOUNT.accountId);
    f.componentRef.setInput('linkedInConversionsEnabled', false);
    expect(c(f)['createBlockedReason']()).toBe('LinkedIn Ads: the campaign objective is not available right now. Choose "Set by bidding" as the objective.');
  });

  /** The events default (#6881): its rules are `campaign-linkedin-event-objective.utils.ts`'s; here, the read reaches the draft and the note. */
  const rules = (count: number): LinkedInConversionsState => ({
    status: 'loaded',
    conversions: Array.from({ length: count }, (_, i) => ({ id: `10401${i}`, name: `Rule ${i}`, type: 'REGISTRATION' })),
    failure: null,
  });
  /** The rule read as the picker reports it, for the account the tab names now, then the observed seed's turn. */
  async function report(f: ComponentFixture<ImplementationTabComponent>, state: LinkedInConversionsState): Promise<void> {
    c(f)['onLinkedInConversionRules']({ projectSlug: 'tlf', accountId: c(f)['linkedInAudienceAccountId'](), state });
    f.detectChanges();
    await f.whenStable();
  }

  it(
    'seeds an events brief with Website conversions and its rule once read, after a document ad and per ad account, and leaves a course brief alone',
    STATE_ONLY,
    async () => {
      const event = await mount(null, 'events');
      event.f.componentRef.setInput('linkedInDocumentEnabled', true);
      c(event.f)['linkedInFormat'].set('document');
      await report(event.f, rules(1));
      expect(c(event.f)['linkedInObjectiveDraft']().objective).toBeNull();
      c(event.f)['linkedInFormat'].set('single_image');
      event.f.detectChanges();
      await event.f.whenStable();
      expect(c(event.f)['linkedInObjectiveDraft']()).toEqual({
        objective: 'conversions',
        conversions: ['104010'],
        conversionsOwner: `tlf|${ACCOUNT.accountId}`,
      });
      expect(event.latest()).toMatchObject({ linkedInObjectiveDraft: { objective: 'conversions' } });
      expect(c(event.f)['linkedInEventClicksNote']()).toBeNull();
      const saved = event.latest() as CampaignImplementationDraft;
      event.f.destroy();

      // Back on the tab, the restored seed is still the seed's own: another ad account replaces it with its own default,
      // never relabelling the first's rule, and Create waits for that account's read.
      const back = await mount(saved, 'events');
      expect(c(back.f)['linkedInObjectiveDraft']().objective).toBe('conversions');
      // A failed read for the same account keeps the seed's rule for it.
      await report(back.f, { status: 'unavailable', conversions: [], failure: 'try again' });
      expect(c(back.f)['linkedInObjectiveDraft']()).toMatchObject({ objective: 'conversions', conversions: ['104010'] });
      // The first account named explicitly: seeded and settled for it.
      c(back.f)['campaignForm'].controls['linkedInAccountId'].setValue(ACCOUNT.accountId);
      await report(back.f, rules(1));
      c(back.f)['campaignForm'].controls['linkedInAccountId'].setValue(SECOND.accountId);
      expect(c(back.f)['createBlockedReason']()).toBe(LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE);
      // Its read fails: the first account's choice still goes, leaving the default with the clicks note, and Create goes.
      await report(back.f, { status: 'unavailable', conversions: [], failure: 'try again' });
      expect(c(back.f)['linkedInObjectiveDraft']()).toEqual(emptyLinkedInObjectiveDraft());
      expect(c(back.f)['linkedInEventClicksNote']()).toContain('could not be read');
      expect(c(back.f)['createBlockedReason']()).toBeNull();
      // Back to the first account: its read seeds it again, rather than the clicks default going out unannounced.
      c(back.f)['campaignForm'].controls['linkedInAccountId'].setValue(ACCOUNT.accountId);
      expect(c(back.f)['createBlockedReason']()).toBe(LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE);
      await report(back.f, rules(1));
      expect(c(back.f)['linkedInObjectiveDraft']()).toMatchObject({ objective: 'conversions', conversions: ['104010'] });
      back.f.destroy();

      const course = await mount(null, 'education');
      await report(course.f, rules(1));
      expect(c(course.f)['linkedInObjectiveDraft']()).toEqual(emptyLinkedInObjectiveDraft());
    }
  );

  it('shows the clicks note without a rule, and never seeds over a restored draft or an operator choice', STATE_ONLY, async () => {
    const { f } = await mount(null, 'events');
    // Create waits while the default is still being decided, and goes once the read settles it.
    expect(c(f)['createBlockedReason']()).toBe(LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE);
    await report(f, rules(0));
    expect(c(f)['linkedInObjectiveDraft']().objective).toBeNull();
    expect(c(f)['linkedInEventClicksNote']()).toContain('no enabled conversion rule');
    expect(c(f)['createBlockedReason']()).toBeNull();
    // Another ad account: its read is awaited (the first account's is dropped), and its rule seeds the objective.
    c(f)['campaignForm'].controls['linkedInAccountId'].setValue(SECOND.accountId);
    expect(c(f)['createBlockedReason']()).toBe(LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE);
    await report(f, rules(1));
    expect(c(f)['linkedInObjectiveDraft']()).toMatchObject({ objective: 'conversions', conversions: ['104010'] });
    f.destroy();

    // A draft saved before the seed flag existed: its objective is the operator's answer.
    const first = await mount(null, 'events');
    const { linkedInEventObjectiveSeedPending, ...older } = first.latest() as CampaignImplementationDraft;
    expect(linkedInEventObjectiveSeedPending).toBe(true);
    first.f.destroy();
    const restored = await mount(older, 'events');
    await report(restored.f, rules(1));
    expect(c(restored.f)['linkedInObjectiveDraft']().objective).toBeNull();
    restored.f.destroy();

    const chosen = await mount(null, 'events');
    // A target cost alone is not an answer; changing the objective is.
    c(chosen.f)['onLinkedInObjectiveDraftChange']({ ...emptyLinkedInObjectiveDraft(), targetCost: '17.88' });
    expect(c(chosen.f)['createBlockedReason']()).toBe(LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE);
    c(chosen.f)['onLinkedInObjectiveDraftChange']({ ...emptyLinkedInObjectiveDraft(), objective: 'traffic' });
    c(chosen.f)['onLinkedInObjectiveDraftChange'](emptyLinkedInObjectiveDraft());
    await report(chosen.f, rules(1));
    expect(c(chosen.f)['linkedInObjectiveDraft']().objective).toBeNull();
  });
});
