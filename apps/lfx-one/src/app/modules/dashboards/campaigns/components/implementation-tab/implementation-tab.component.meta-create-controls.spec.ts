// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { META_CREATE_CONTROL_OFF_MESSAGES } from '@lfx-one/shared/constants';
import type { CampaignBriefOutput, MetaCreateCapabilities, ProjectContext } from '@lfx-one/shared/interfaces';
import { emptyMetaCreateControlsDraft, emptyMetaDetailedTargetingPicks } from '@lfx-one/shared/utils';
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
 * Wiring only (#7418, Meta brief E6–E8). What each control sends and what holds Create are rules in
 * `campaign-meta-create-controls.utils.ts`, tested there; the pixel picker and the controls are tested in their own specs.
 * Here: the pixel list capability swaps the typed box for the picker, the helpers' answers reach the request and Create.
 */
describe('ImplementationTabComponent meta create controls', () => {
  let createCampaign: ReturnType<typeof vi.fn>;
  const ALL_ON: MetaCreateCapabilities = {
    pixelList: true,
    instagramAccountList: null,
    audienceEstimate: null,
    spendCap: true,
    brandSafety: true,
    advantageCreative: true,
    advantagePlacements: true,
    campaignBudget: true,
    advantagePlus: true,
    specialAdCategories: true,
    valueBidding: true,
    customConversionId: true,
    dynamicCreative: true,
    boostPost: true,
    boostInstagramMedia: true,
    messageApp: true,
    callPhoneNumber: true,
    partnerPageId: true,
    partnerInstagramUserId: true,
    costCap: true,
    morePlacements: true,
    storyImageUrl: true,
    storyImageAssetId: true,
    adSets: true,
  };

  const brief = (): CampaignBriefOutput =>
    ({
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://example.com/kubecon' },
      totalBudget: 500,
      selectedPlatforms: ['meta-ads'],
      metaCopy: { variants: [{ primaryText: 'Primary', headline: 'Headline', description: '' }], recommendedGeos: ['US'] },
      keywords: [],
      hsUtm: null,
    }) as unknown as CampaignBriefOutput;
  const c = (f: ComponentFixture<ImplementationTabComponent>): Record<string, any> => f.componentInstance as unknown as Record<string, any>;

  async function mount(capabilities: MetaCreateCapabilities): Promise<ComponentFixture<ImplementationTabComponent>> {
    const f = TestBed.createComponent(tabComponentUnderTest());
    f.componentRef.setInput('createCapabilityRead', 'ready');
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-1', message: null, approved: true });
    f.componentRef.setInput('metaCreateCapabilities', capabilities);
    f.componentRef.setInput('briefData', brief());
    f.detectChanges();
    await f.whenStable();
    c(f)['selectedPlatforms'].set(['meta-ads']);
    c(f)['campaignForm'].controls['eventName'].setValue('KubeCon EU 2026');
    c(f)['campaignForm'].controls['registrationUrl'].setValue('https://example.com/kubecon');
    c(f)['campaignForm'].controls['startDate'].setValue('2026-09-01');
    c(f)['campaignForm'].controls['endDate'].setValue('2026-09-30');
    c(f)['onMetaObjectiveChange']({ target: { value: 'conversions' } });
    f.detectChanges();
    await f.whenStable();
    return f;
  }

  beforeEach(async () => {
    createCampaign = vi.fn().mockReturnValue(of({ result: { campaigns: [], errors: [] } }));
    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            createCampaign,
            getLinkedInAccounts: () => of([]),
            getLinkedInTargetingProfiles: () => of([]),
            getCreativeAssetPlan: () => of({ platforms: [], assignments: [], gaps: [], unclassified: [], unused: [] }),
            listCreativeAssets: () => of({ assets: [{ id: '33333333-3333-4333-8333-333333333333', checksum: 'abcdef0123456789' }], documents: [], videos: [] }),
            getMetaPixels: () => of({ accountId: 'act_1', pixels: [{ id: '111', name: 'Events site' }], pixelCount: 1 }),
            getMetaInstagramAccounts: () => of({ accountId: 'act_1', instagramAccounts: [{ id: '11', username: 'cncf' }] }),
            getMetaPublisherBlockLists: () => of({ accountId: 'act_1', blockLists: [], blockListCount: 0 }),
            getMetaCustomConversions: () => of({ accountId: 'act_1', customConversions: [] }),
          },
        },
      ],
    }).compileComponents();
    TestBed.inject(ProjectContextService).setRouteLensKind('foundation');
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'uid-tlf', slug: 'tlf', name: 'tlf' } as ProjectContext, false);
  });

  it('offers the pixel picker and the controls on an explicit yes, and the typed box otherwise', async () => {
    const on = await mount(ALL_ON);
    expect(on.nativeElement.querySelector('[data-testid="implementation-meta-pixel-picker"]')).not.toBeNull();
    expect(on.nativeElement.querySelector('[data-testid="implementation-meta-pixel-id"]')).toBeNull();
    expect(on.nativeElement.querySelector('[data-testid="implementation-meta-create-controls"]')).not.toBeNull();
    on.destroy();

    const off = await mount({
      pixelList: null,
      instagramAccountList: null,
      audienceEstimate: null,
      spendCap: null,
      brandSafety: null,
      advantageCreative: null,
      advantagePlacements: null,
      campaignBudget: null,
      advantagePlus: null,
      specialAdCategories: null,
      valueBidding: null,
      customConversionId: null,
      dynamicCreative: null,
      boostPost: null,
      boostInstagramMedia: null,
      messageApp: null,
      callPhoneNumber: null,
      partnerPageId: null,
      partnerInstagramUserId: null,
      costCap: null,
      morePlacements: null,
      storyImageUrl: null,
      storyImageAssetId: null,
      adSets: null,
    });
    expect(off.nativeElement.querySelector('[data-testid="implementation-meta-pixel-picker"]')).toBeNull();
    expect(off.nativeElement.querySelector('[data-testid="implementation-meta-pixel-id"]')).not.toBeNull();
    expect(off.nativeElement.querySelector('[data-testid="implementation-meta-create-controls"]')).toBeNull();
  });

  it('holds the audience estimate while Create leaves out a choice that shapes the audience (#8105)', async () => {
    const f = await mount({ ...ALL_ON, audienceEstimate: true, specialAdCategories: null });
    expect(c(f)['metaEstimateHold']()).toBeNull();
    c(f)['metaCreateControls'].update((controls: Record<string, unknown>) => ({ ...controls, specialAdCategories: ['HOUSING'] }));
    expect(c(f)['metaEstimateHold']()).toContain("can't be sent yet");
    expect(c(f)['canSubmit']()).toBe(false);

    // A lead form kept while this deployment offers none is left out of the request too.
    c(f)['metaCreateControls'].set(emptyMetaCreateControlsDraft());
    c(f)['metaObjective'].set('leads');
    f.componentRef.setInput('metaLeadFormsEnabled', null);
    expect(c(f)['metaEstimateHold']()).toBeNull();
    c(f)['metaLeadFormId'].set('123456');
    expect(c(f)['metaEstimateHold']()).toContain("can't be sent yet");
  });

  it('sends the Instagram account picked from the list (#8104)', async () => {
    const f = await mount({ ...ALL_ON, instagramAccountList: true });
    f.componentRef.setInput('metaInstagramDsaEnabled', true);
    f.detectChanges();
    expect(f.nativeElement.querySelector('#meta-instagram-user-id')).toBeNull();
    f.debugElement.query(By.css('[data-testid="implementation-meta-instagram-picker"]')).triggerEventHandler('accountIdChange', '11');
    c(f)['onMetaPixelIdChange']('111');
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ instagramUserId: '11' });
  });

  it('asks for an estimate with what the create sends (#8105)', async () => {
    const f = await mount({ ...ALL_ON, audienceEstimate: true });
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), spendCap: '500', advantagePlacements: true });
    f.detectChanges();
    const panel = f.debugElement.query(By.css('[data-testid="implementation-meta-audience-estimate"]')).componentInstance;
    expect(panel.config()).toMatchObject({ objective: 'conversions', geoTargets: ['US'], pixelId: '111', advantagePlacements: true });
    expect(panel.config()).not.toHaveProperty('spendCap');
    expect(panel.hold()).toBeNull();
  });

  it('sends the picked pixel and the controls on metaConfig', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaCreateControlsChange']({
      ...emptyMetaCreateControlsDraft(),
      spendCap: '500',
      contentFilterLevels: { FEED: 'STRICT' },
      advantageCreative: true,
    });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({
      pixelId: '111',
      spendCap: 500,
      brandSafety: { contentFilterLevels: ['FEED_STRICT'] },
      advantageCreative: true,
    });
  });

  it('sends no placement of its own while Meta chooses them, and disables the checkboxes (#7972)', async () => {
    const f = await mount(ALL_ON);
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaPlacementChange']('reels', { target: { checked: true } });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), advantagePlacements: true });
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="implementation-meta-placement-reels"]').disabled).toBe(true);
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ advantagePlacements: true, placements: {} });
  });

  it('holds Create for a campaign budget beside an ad schedule (#7973)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAdScheduleEnabled', true);
    c(f)['metaDelivery'].set({ adSchedule: { days: [1], startMinute: 0, endMinute: 60 }, frequencyCap: null });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), campaignBudget: true });
    expect(c(f)['metaCreateControlsError']()).toContain('an ad schedule');
  });

  it('names what an Advantage+ campaign still needs from the rest of the form, until it has it (#7974)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAudienceTargetingEnabled', true);
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), advantagePlus: true, campaignBudget: true, advantagePlacements: true });
    expect(c(f)['metaCreateControlsError']()).toContain('needs Advantage+ audience');

    c(f)['metaAudienceTargeting'].update((targeting: object) => ({ ...targeting, advantageAudience: true }));
    expect(c(f)['metaCreateControlsError']()).toBeNull();
  });

  it('holds Create for a special ad category beside a chosen age, and sends it once the age is cleared (#7975)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAudienceTargetingEnabled', true);
    c(f)['onMetaPixelIdChange']('111');
    const targeting = c(f)['metaAudienceTargeting']();
    c(f)['metaAudienceTargeting'].set({ ...targeting, ageMin: 30 });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), specialAdCategories: ['EMPLOYMENT'] });
    expect(c(f)['metaCreateControlsError']()).toContain('leave the minimum age at 18');

    c(f)['metaAudienceTargeting'].set(targeting);
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ specialAdCategories: ['EMPLOYMENT'] });
  });

  it('holds Create for purchase value beside another conversion event (#7976)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAdOptionsEnabled', { conversionEvent: true });
    c(f)['metaAdOptions'].set({ conversionEvent: 'COMPLETE_REGISTRATION' });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), valueBidding: true });
    expect(c(f)['metaCreateControlsError']()).toContain('needs the Purchase conversion event');

    c(f)['metaAdOptions'].set({ conversionEvent: 'PURCHASE' });
    expect(c(f)['metaCreateControlsError']()).toBeNull();
  });

  it('sends a custom conversion in place of the pixel and its event, and brings both back when it is cleared (#7979)', async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAdOptionsEnabled', { conversionEvent: true });
    c(f)['onMetaPixelIdChange']('111');
    c(f)['metaAdOptions'].set({ conversionEvent: 'LEAD' });
    const chosen = { ...emptyMetaCreateControlsDraft(), customConversionId: '11' };
    c(f)['onMetaCreateControlsChange'](chosen);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="implementation-meta-pixel-picker"]')).toBeNull();
    c(f)['onMetaCreateControlsChange'](emptyMetaCreateControlsDraft());
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-testid="implementation-meta-pixel-picker"]')).not.toBeNull();
    expect(c(f)['metaAdOptionsField']()).toEqual({ conversionEvent: 'LEAD' });

    c(f)['onMetaCreateControlsChange'](chosen);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    const sent = createCampaign.mock.calls.at(-1)?.[0]['metaConfig'];
    expect(sent).toMatchObject({ customConversionId: '11' });
    expect(sent).not.toHaveProperty('pixelId');
    expect(sent).not.toHaveProperty('conversionEvent');
  });

  it(
    'pauses the events objective seed while a custom conversion or a promoted post is held, so clearing it brings the clicks warning back (#7979, #7981)',
    STATE_ONLY,
    async () => {
      const f = await mount(ALL_ON);
      f.componentRef.setInput('metaAdOptionsEnabled', { conversionEvent: true });
      f.componentRef.setInput('briefData', { ...brief(), programType: 'events' });
      TestBed.tick();
      expect(c(f)['metaEventClicksNote']()).not.toBeNull();
      c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), customConversionId: '11' });
      expect(c(f)['metaPixelShown']()).toBe(false);
      c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), boostPost: '11_22' });
      expect(c(f)['metaPixelShown']()).toBe(false);
      expect(c(f)['metaEventClicksNote']()).toBeNull();

      c(f)['onMetaCreateControlsChange'](emptyMetaCreateControlsDraft());
      expect(c(f)['metaPixelShown']()).toBe(true);
      expect(c(f)['metaEventClicksNote']()).not.toBeNull();
    }
  );

  it('takes a custom conversion in place of the lead form, and clears it on a foundation switch (#7979)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaLeadFormsEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'leads' } });
    expect(c(f)['metaLeadFormError']()).not.toBeNull();
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), customConversionId: '11', spendCap: '500' });
    expect(c(f)['metaLeadFormRequested']()).toBe(false);
    expect(c(f)['createBlockedReason']()).toBeNull();
    // A carousel keeps Leads on offer then, since there is no lead form for it to lack.
    f.componentRef.setInput('metaCarouselEnabled', true);
    f.componentRef.setInput('metaCreativeEnabled', true);
    c(f)['metaFormat'].set('carousel');
    expect(c(f)['metaCarouselSelected']()).toBe(true);
    expect(c(f)['metaObjectiveIsUnavailable']()).toBe(false);
    c(f)['metaFormat'].set('single');

    TestBed.inject(ProjectContextService).setFoundation({ uid: 'uid-cncf', slug: 'cncf', name: 'cncf' } as ProjectContext, false);
    TestBed.tick();
    expect(c(f)['metaCreateControls']()).toEqual({ ...emptyMetaCreateControlsDraft(), spendCap: '500' });
  });

  it('holds Create for dynamic creative without an image, and sends the switch beside the variants once there is one (#7980)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaCreativeEnabled', true);
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), dynamicCreative: true });
    expect(c(f)['createBlockedReason']()).toContain('Dynamic creative needs an image');

    c(f)['metaImageUrl'].set('https://cdn.example/x.png');
    f.componentRef.setInput('metaCreativeEnabled', false);
    expect(c(f)['createBlockedReason']()).toBe('Meta Ads: resolve the image notice.');
    f.componentRef.setInput('metaCreativeEnabled', true);
    const whole = c(f)['metaVariants']();
    c(f)['metaVariants'].set([
      { ...whole[0], headline: '' },
      { ...whole[0], primaryText: '' },
    ]);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['metaVariants'].set(whole);
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({
      dynamicCreative: true,
      variants: [{ primaryText: 'Primary', headline: 'Headline', imageUrl: 'https://cdn.example/x.png' }],
    });
  });

  it('promotes an existing post in place of the brief ads and their image, which come back once it is cleared (#7981)', async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaCreativeEnabled', true);
    c(f)['metaImageUrl'].set('https://cdn.example/x.png');
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), boostPost: '11_22' });
    f.detectChanges();
    const shown = (testId: string): boolean => f.nativeElement.querySelector(`[data-testid="${testId}"]`) !== null;
    expect([shown('implementation-meta-boost-note'), shown('implementation-meta-variant-0'), shown('implementation-meta-image')]).toEqual([true, false, false]);
    c(f)['onMetaCreateControlsChange'](emptyMetaCreateControlsDraft());
    f.detectChanges();
    expect([shown('implementation-meta-boost-note'), shown('implementation-meta-variant-0'), shown('implementation-meta-image')]).toEqual([false, true, true]);

    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), boostPost: '11_22' });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ boostPost: '11_22', variants: [] });
  });

  it('promotes an Instagram post in place of the ads once its account is there, and clears it on a foundation switch (#7988)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    expect(c(f)['metaCreateControlsShown']().boostInstagramMedia).toBe(false);
    f.componentRef.setInput('metaInstagramDsaEnabled', true);
    expect(c(f)['metaCreateControlsShown']().boostInstagramMedia).toBe(true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), boostInstagramMedia: '33' });
    expect(c(f)['createBlockedReason']()).toContain('Instagram account ID');
    c(f)['metaInstagramDsaForm'].patchValue({ instagramUserId: '444' });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ boostInstagramMedia: '33', instagramUserId: '444', variants: [] });

    TestBed.inject(ProjectContextService).setFoundation({ uid: 'uid-cncf', slug: 'cncf', name: 'cncf' } as ProjectContext, false);
    TestBed.tick();
    expect(c(f)['metaCreateControls']()).toEqual(emptyMetaCreateControlsDraft());
  });

  it('holds Create for an Instagram chat until the account, a placement and an image are there, then sends it (#7982)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaCreativeEnabled', true);
    f.componentRef.setInput('metaInstagramDsaEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'engagement' } });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), messageApp: 'instagram' });
    expect(c(f)['createBlockedReason']()).toContain('Instagram account ID');
    c(f)['metaInstagramDsaForm'].patchValue({ instagramUserId: '17841400000000000' });
    c(f)['metaPlacements'].set({ ...c(f)['metaPlacements'](), instagramFeed: false });
    expect(c(f)['createBlockedReason']()).toContain('a placement on Instagram');
    c(f)['metaPlacements'].set({ ...c(f)['metaPlacements'](), instagramFeed: true });
    expect(c(f)['createBlockedReason']()).toContain('an image or a video in every ad');
    c(f)['metaImageUrl'].set('https://cdn.example/x.png');
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ messageApp: 'instagram', instagramUserId: '17841400000000000' });
  });

  it('takes a phone number in place of the lead form, for one country, and clears it on a foundation switch (#7984)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaLeadFormsEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'leads' } });
    c(f)['metaLeadFormId'].set('222');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), callPhoneNumber: '+14155550100' });
    c(f)['metaGeoTargets'].set(['US', 'CA']);
    expect(c(f)['createBlockedReason']()).toContain('exactly one target country');
    c(f)['metaGeoTargets'].set(['US']);
    f.componentRef.setInput('metaRegionTargetingEnabled', true);
    c(f)['metaDetailedTargeting'].set({ ...emptyMetaDetailedTargetingPicks(), regions: [{ id: '3843', name: 'Ontario, CA', countryCode: 'CA' }] });
    expect(c(f)['createBlockedReason']()).toContain('exactly one target country');
    c(f)['metaDetailedTargeting'].set(emptyMetaDetailedTargetingPicks());
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    const sent = createCampaign.mock.calls.at(-1)?.[0]['metaConfig'];
    expect(sent).toMatchObject({ callPhoneNumber: '+14155550100' });
    expect(sent).not.toHaveProperty('leadFormId');

    TestBed.inject(ProjectContextService).setFoundation({ uid: 'uid-cncf', slug: 'cncf', name: 'cncf' } as ProjectContext, false);
    TestBed.tick();
    expect(c(f)['metaCreateControls']()).toEqual(emptyMetaCreateControlsDraft());
  });

  it("sends a partner beside the campaign's own Instagram account, and refuses that account as the partner (#7985)", STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaInstagramDsaEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['metaInstagramDsaForm'].patchValue({ instagramUserId: '333' });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), partnerInstagramUserId: '333' });
    expect(c(f)['createBlockedReason']()).toContain("can't be the campaign's own");
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), partnerPageId: '111', partnerInstagramUserId: '222' });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ partnerPageId: '111', partnerInstagramUserId: '222', instagramUserId: '333' });
  });

  it('holds Create until the cost per result goal is below the Meta budget, then sends it (#7989)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['metaBudgetUsd'].set(20);
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), costCap: '25' });
    expect(c(f)['createBlockedReason']()).toContain('must be below the budget');
    c(f)['metaBudgetUsd'].set(500);
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ costCap: 25, budgetUsd: 500 });
  });

  it('sends the Instagram account when only one of the more placements is on Instagram (#7990)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaInstagramDsaEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['metaInstagramDsaForm'].patchValue({ instagramUserId: '444' });
    c(f)['metaPlacements'].set({ ...c(f)['metaPlacements'](), instagramFeed: false });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), morePlacements: ['threadsFeed', 'instagramSearch'] });
    expect(c(f)['createBlockedReason']()).toContain('only together with Instagram Feed');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), morePlacements: ['instagramSearch'] });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ morePlacements: ['instagramSearch'], instagramUserId: '444' });
  });

  it('holds Create until a Stories image has Stories on and an image to stand beside, then sends it (#7991)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaCreativeEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), storyImageUrl: 'https://example.com/story.png' });
    expect(c(f)['createBlockedReason']()).toContain('needs the Stories placement');
    c(f)['metaPlacements'].set({ ...c(f)['metaPlacements'](), stories: true });
    expect(c(f)['createBlockedReason']()).toContain('an image of their own');
    c(f)['metaImageUrl'].set('https://example.com/own.png');
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({
      storyImageUrl: 'https://example.com/story.png',
      placements: { stories: true },
    });
  });

  it('offers the stored images for Stories, and holds one that is no longer stored (#7992)', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaCreativeEnabled', true);
    f.componentRef.setInput('metaAssetUploadEnabled', true);
    c(f)['onMetaObjectiveChange']({ target: { value: 'traffic' } });
    c(f)['metaPlacements'].set({ ...c(f)['metaPlacements'](), stories: true });
    c(f)['metaImageUrl'].set('https://example.com/own.png');
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaStoredImages']().assets).toHaveLength(1);
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), storyImageAssetId: '44444444-4444-4444-8444-444444444444' });
    expect(c(f)['createBlockedReason']()).toContain('no longer in');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), storyImageAssetId: '33333333-3333-4333-8333-333333333333' });
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({ storyImageAssetId: '33333333-3333-4333-8333-333333333333' });
  });

  it('holds Create for a control this deployment does not send', STATE_ONLY, async () => {
    const f = await mount({ ...ALL_ON, spendCap: false });
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), spendCap: '500' });
    expect(c(f)['createBlockedReason']()).toContain(META_CREATE_CONTROL_OFF_MESSAGES.spendCap);
  });

  it('keeps the controls over a re-seed of the same brief, and clears them for another', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    const controls = { ...emptyMetaCreateControlsDraft(), spendCap: '500' };
    c(f)['onMetaCreateControlsChange'](controls);
    f.componentRef.setInput('briefData', brief());
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaCreateControls']()).toEqual(controls);

    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-2', message: null, approved: true });
    f.componentRef.setInput('briefData', brief());
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaCreateControls']()).toEqual(emptyMetaCreateControlsDraft());
  });

  it('keeps controls entered before the brief had an id once it gets one for the same event', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('briefPersistence', { status: 'error', briefId: null, message: null, approved: false });
    const controls = { ...emptyMetaCreateControlsDraft(), spendCap: '500' };
    c(f)['onMetaCreateControlsChange'](controls);
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-9', message: null, approved: true });
    f.componentRef.setInput('briefData', brief());
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaCreateControls']()).toEqual(controls);

    // Re-bound to b-9 by that keep, so another saved brief for the same event starts empty.
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-10', message: null, approved: true });
    f.componentRef.setInput('briefData', brief());
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaCreateControls']()).toEqual(emptyMetaCreateControlsDraft());
  });

  it('sends several ad sets in place of the one budget and its countries, and holds Create while one is unfinished (#7998)', async () => {
    const f = await mount(ALL_ON);
    c(f)['onMetaPixelIdChange']('111');
    const editor = f.debugElement.query(By.css('[data-testid="implementation-meta-ad-sets"]'));
    expect(editor.componentInstance.tabAudience()).toEqual(c(f)['metaTabAudience']());
    expect(editor.componentInstance.audienceOffer()).toEqual(c(f)['metaAdSetAudienceOffer']());
    editor.triggerEventHandler('adSetsChange', [
      { key: 1, name: 'US', budget: '20', countries: 'US' },
      { key: 2, name: 'Japan', budget: '10', countries: '' },
    ]);
    f.detectChanges();
    expect(c(f)['createBlockedReason']()).toContain('Ad set 2: Add a country');
    expect(f.nativeElement.querySelector('[data-testid="implementation-meta-budget"]')).toBeNull();
    expect(f.nativeElement.querySelector('[data-testid="implementation-meta-geo-add"]')).toBeNull();
    editor.triggerEventHandler('adSetsChange', [
      { key: 1, name: 'US', budget: '20', countries: 'US' },
      { key: 2, name: 'Japan', budget: '10', countries: 'JP' },
    ]);
    f.detectChanges();
    expect(c(f)['createBlockedReason']()).toBeNull();
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig']).toMatchObject({
      budgetUsd: 0,
      geoTargets: [],
      adSets: [
        { name: 'US', budgetUsd: 20, geoTargets: ['US'] },
        { name: 'Japan', budgetUsd: 10, geoTargets: ['JP'] },
      ],
    });
  });

  it("sends an ad set's own audience in place of the tab's, and drops its custom audiences on a foundation switch (#8034)", STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    f.componentRef.setInput('metaAudienceTargetingEnabled', true);
    f.detectChanges();
    c(f)['onMetaPixelIdChange']('111');
    c(f)['onMetaAudienceTargetingChange']({ ...c(f)['metaAudienceTargeting'](), ageMin: 25 });
    const audience = { ...c(f)['metaTabAudience'](), targeting: { ...c(f)['metaAudienceTargeting'](), ageMin: 40 } };
    const own = (targeting: object) => [
      { key: 1, name: 'US', budget: '20', countries: 'US' },
      { key: 2, name: 'Japan', budget: '10', countries: 'JP', audience: { ...audience, targeting: { ...audience.targeting, ...targeting } } },
    ];
    c(f)['onMetaAdSetsChange'](own({ customAudiences: ['123'] }));
    expect(c(f)['createBlockedReason']()).toContain('Ad set 2: ');
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'uid-cncf', slug: 'cncf', name: 'cncf' } as ProjectContext, false);
    f.detectChanges();
    await f.whenStable();
    expect(c(f)['metaCreateControls']().adSets[1]?.audience.targeting.customAudiences).toEqual([]);

    c(f)['onMetaAudienceTargetingChange']({ ...c(f)['metaAudienceTargeting'](), ageMin: 25 });
    c(f)['onMetaAdSetsChange'](own({}));
    c(f)['submit']();
    await f.whenStable();
    expect(createCampaign.mock.calls.at(-1)?.[0]['metaConfig'].adSets).toMatchObject([{ targeting: { ageMin: 25 } }, { targeting: { ageMin: 40 } }]);

    // An audience no ad set gets holds nothing.
    c(f)['onMetaAudienceTargetingChange']({ ...c(f)['metaAudienceTargeting'](), ageMin: 40, ageMax: 30 });
    expect(c(f)['createBlockedReason']()).not.toBeNull();
    c(f)['onMetaAdSetsChange'](own({}).map((adSet) => ({ audience, ...adSet })));
    expect(c(f)['createBlockedReason']()).toBeNull();
  });

  it('offers Retry only for an unanswered control, never beside a value error', STATE_ONLY, async () => {
    const f = await mount(ALL_ON);
    c(f)['onMetaCreateControlsChange']({ ...emptyMetaCreateControlsDraft(), spendCap: '50' });
    expect(c(f)['metaCreateControlsError']()).not.toBeNull();
    expect(c(f)['metaCreateControlsRetry']()).toBe(false);
    f.componentRef.setInput('metaCreateCapabilities', { ...ALL_ON, spendCap: null });
    f.componentRef.setInput('createCapabilityRead', 'failed');
    expect(c(f)['metaCreateControlsRetry']()).toBe(true);
  });

  it('offers Retry for a check cleared with no read in flight, not only a failed one', STATE_ONLY, async () => {
    const f = await mount({ ...ALL_ON, spendCap: null });
    f.componentRef.setInput('createCapabilityRead', 'unknown');
    expect(c(f)['metaCreateControlsCheck']()).toBe('failed');
    f.componentRef.setInput('createCapabilityRead', 'pending');
    expect(c(f)['metaCreateControlsCheck']()).toBe('pending');
    f.componentRef.setInput('briefPersistence', { status: 'off', briefId: null, message: null, approved: false });
    f.componentRef.setInput('createCapabilityRead', 'unknown');
    expect(c(f)['metaCreateControlsCheck']()).toBe('unsaved');
  });
});
