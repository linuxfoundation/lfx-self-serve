// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CampaignBriefOutput, CampaignImplementationDraft } from '@lfx-one/shared/interfaces';
import { emptyLinkedInObjectiveDraft, linkedInLocationFacetCreateRefusal } from '@lfx-one/shared/utils';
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
 * Wiring only (campaign-service#836, #837). What Engagement and the location facet send and refuse are rules in
 * `campaign-linkedin-engagement.utils.ts` and `campaign-linkedin-location-facet.utils.ts`, tested there. Here: Engagement
 * reaches the request with no target cost and Manual refused; the facet reaches it only when permanent, is held while it
 * cannot be sent, and is saved in the draft.
 */
describe('ImplementationTabComponent linkedin engagement and location facet', () => {
  /** The active foundation: a foundation switch keeps the page (and the tab) mounted. */
  const foundation = signal({ slug: 'tlf' });
  const ACCOUNT = { accountId: 'urn:li:sponsoredAccount:111', label: 'First Account', orgId: 'urn:li:organization:1', status: 'ACTIVE' };
  const SECOND = { ...ACCOUNT, accountId: 'urn:li:sponsoredAccount:222', label: 'Second Account' };
  let createCampaign: ReturnType<typeof vi.fn>;

  const brief = (slug = 'kubecon-eu-2026'): CampaignBriefOutput =>
    ({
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

  async function mount(draft: CampaignImplementationDraft | null = null): Promise<{
    f: ComponentFixture<ImplementationTabComponent>;
    latest: () => CampaignImplementationDraft | null;
  }> {
    const f = TestBed.createComponent(tabComponentUnderTest());
    let captured: CampaignImplementationDraft | null = null;
    f.componentInstance.draftChange.subscribe((d: CampaignImplementationDraft) => (captured = d));
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-1', message: null, approved: true });
    f.componentRef.setInput('linkedInEngagementEnabled', true);
    f.componentRef.setInput('linkedInLocationFacetEnabled', true);
    f.componentRef.setInput('linkedInTargetCostEnabled', true);
    f.componentRef.setInput('biddingEnabled', true);
    if (draft !== null) f.componentRef.setInput('draft', draft);
    f.componentRef.setInput('briefData', brief());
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

  const sent = (): Record<string, unknown> => createCampaign.mock.calls.at(-1)?.[0]['linkedInConfig'];

  it('sends Engagement with no target cost, and refuses Manual while it is chosen', STATE_ONLY, async () => {
    const { f } = await mount();
    expect(c(f)['linkedInEngagementOffered']()).toBe(true);
    expect(c(f)['linkedInTargetCostShown']()).toBe(true);
    c(f)['onLinkedInObjectiveDraftChange']({ ...emptyLinkedInObjectiveDraft(), objective: 'engagement', targetCost: '12.50' });

    expect(c(f)['linkedInTargetCostShown']()).toBe(false);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    expect(sent()).toMatchObject({ objective: 'engagement' });
    expect(sent()['bidding']).not.toHaveProperty('targetAmount');
    // A retained target never brings the field back, nor holds Create, while the capability reloads.
    f.componentRef.setInput('linkedInTargetCostEnabled', null);
    expect(c(f)['linkedInTargetCostFieldShown']()).toBe(false);
    expect(c(f)['createBlockedReason']()).toBeNull();

    c(f)['onBiddingChange']('linkedin-ads', { strategy: 'manual', bidAmount: 4.5 });
    expect(c(f)['biddingViews']()['linkedin-ads'].error).toContain('Engagement campaigns take automatic bidding only');
    expect(c(f)['canSubmit']()).toBe(false);

    // Text Ads beside Engagement say to change the objective or format, not to add the manual bid Engagement refuses.
    c(f)['onBiddingChange']('linkedin-ads', { strategy: 'automatic' });
    f.componentRef.setInput('linkedInTextAdsEnabled', true);
    c(f)['linkedInFormat'].set('text');
    expect(c(f)['createBlockedReason']()).toContain('Engagement campaigns have no Text Ads');
  });

  it('sends nothing for the default location, permanent only once chosen, and holds it while the capability is off', STATE_ONLY, async () => {
    const { f } = await mount();
    c(f)['submit']();
    expect(sent()).not.toHaveProperty('locationFacet');

    c(f)['onLinkedInLocationFacetChange']('profileLocations');
    c(f)['submit']();
    expect(sent()).toMatchObject({ locationFacet: 'profileLocations' });

    f.componentRef.setInput('linkedInLocationFacetEnabled', false);
    expect(c(f)['linkedInLocationFacetShown']()).toBe(true);
    expect(c(f)['createBlockedReason']()).toBe(linkedInLocationFacetCreateRefusal('profileLocations', false));
  });

  it('saves the location facet in the draft and restores it', STATE_ONLY, async () => {
    const first = await mount();
    c(first.f)['onLinkedInLocationFacetChange']('profileLocations');
    const saved = first.latest();
    expect(saved).toMatchObject({ linkedInLocationFacet: 'profileLocations' });
    first.f.destroy();

    const { f } = await mount(saved);
    expect(c(f)['linkedInLocationFacet']()).toBe('profileLocations');
  });
});
