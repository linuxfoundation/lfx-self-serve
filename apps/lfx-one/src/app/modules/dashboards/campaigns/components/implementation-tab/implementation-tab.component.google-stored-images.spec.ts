// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CREATIVE_ASSET_WRONG_TYPE_MESSAGE, GOOGLE_ASSET_PLAN_SLOT_CONTROLS, GOOGLE_CREATIVE_FIELD_SPECS } from '@lfx-one/shared/constants';
import type { CampaignBriefOutput, CampaignImplementationDraft, CreativeAssetUploadResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleCreativeImageLibraryComponent } from '../google-creative-image-library/google-creative-image-library.component';
import { ImplementationTabComponent } from './implementation-tab.component';
import {
  DISPLAY_COMPLETE,
  GOOGLE_BASE_DRAFT,
  SEED_KEYWORD,
  stubCreativeLibraryUpload,
  STATE_ONLY,
  tabComponentUnderTest,
  trackStateOnlyTests,
} from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();
trackStateOnlyTests();

/**
 * The Google image slots' stored-image library (`googleAssetUploadEnabled`): picks and uploads ride
 * as `{ imageAssetId }` after the slot's pasted URLs, only images that fit are offered, and a held
 * image the request cannot carry blocks Create rather than vanishing.
 */
describe('ImplementationTabComponent google stored images', () => {
  const BRIEF_ID = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const OTHER_BRIEF = '00000000-0000-4000-8000-000000000001';
  const SQUARE_LOGO = '11111111-0000-4000-8000-000000000001';
  const WIDE_LOGO = '22222222-0000-4000-8000-000000000002';
  const SMALL_WIDE = '33333333-0000-4000-8000-000000000003';
  const UPLOADED = '44444444-0000-4000-8000-000000000004';
  const SLOT = 'displayCreative.logoImages';

  const UNROLED = '55555555-0000-4000-8000-000000000005';

  const asset = (id: string, width?: number, height?: number, role?: 'logo' | 'image') => ({
    id,
    projectId: 'p',
    briefId: BRIEF_ID,
    mimeType: 'image/png' as const,
    byteSize: 10,
    checksum: 'c',
    width,
    height,
    ...(role ? { role } : {}),
  });
  const LIBRARY = [asset(SQUARE_LOGO, 400, 400, 'logo'), asset(WIDE_LOGO, 1200, 300, 'logo'), asset(SMALL_WIDE, 400, 100), asset(UNROLED)];

  let uploadCreativeAsset: ReturnType<typeof vi.fn>;
  let cancelCreativeAssetUpload: ReturnType<typeof vi.fn>;
  let listCreativeAssets: ReturnType<typeof vi.fn>;

  async function mount(
    upload: boolean | null,
    draft: Partial<CampaignImplementationDraft> = {}
  ): Promise<{ f: ComponentFixture<ImplementationTabComponent>; c: Record<string, any>; latest: () => CampaignImplementationDraft | null }> {
    const f = TestBed.createComponent(tabComponentUnderTest());
    let captured: CampaignImplementationDraft | null = null;
    f.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (captured = d));
    f.componentRef.setInput('draft', { ...GOOGLE_BASE_DRAFT, includeDisplay: true, ...draft } as unknown as CampaignImplementationDraft);
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: BRIEF_ID, message: null, approved: true });
    f.componentRef.setInput('briefData', {
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', registrationUrl: 'https://example.com', countryCode: 'US' },
      selectedPlatforms: ['google-ads'],
      keywords: [SEED_KEYWORD],
    } as unknown as CampaignBriefOutput);
    f.detectChanges();
    const c = f.componentInstance as unknown as Record<string, any>;
    c['campaignForm'].patchValue({ includeSearch: false, includeDemandGen: false, includePerformanceMax: false, includeVideo: false, includeDisplay: true });
    f.componentRef.setInput('demandGenEnabled', true);
    f.componentRef.setInput('googleChannelsEnabled', true);
    f.componentRef.setInput('googleCreativeEnabled', true);
    f.componentRef.setInput('googleAssetUploadEnabled', upload);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return { f, c, latest: () => captured };
  }

  const q = (f: ComponentFixture<ImplementationTabComponent>, id: string): HTMLElement | null =>
    f.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const logos = (c: Record<string, any>): unknown => c['googleCreativePayload']()['displayCreative']?.['logoImages'];

  beforeEach(async () => {
    uploadCreativeAsset = vi.fn().mockReturnValue(of({ id: UPLOADED, mimeType: 'image/png', byteSize: 16, checksum: 'ab', created: true }));
    cancelCreativeAssetUpload = vi.fn();
    listCreativeAssets = vi.fn().mockReturnValue(of({ assets: LIBRARY, count: LIBRARY.length, countLimit: 50, bytesUsed: 40, bytesLimit: 1e9 }));

    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProjectContextService, useValue: { activeContext: () => ({ slug: 'tlf' }) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        {
          provide: CampaignService,
          useValue: {
            createCampaign: vi.fn().mockReturnValue(of({ result: { campaigns: [], errors: [] } })),
            uploadCreativeAsset,
            resumeCreativeAssetUpload: vi.fn().mockReturnValue(null),
            forgetCreativeAssetUpload: vi.fn(),
            cancelCreativeAssetUpload,
            listCreativeAssets,
            getLinkedInAccounts: () => of([]),
            getLinkedInTargetingProfiles: () => of([]),
            getCreativeAssetPlan: () => of({ platforms: [], assignments: [], gaps: [], unclassified: [], unused: [] }),
            // The conversion-action picker's read (#4991): this suite is about images, so the list
            // is empty.
            getGoogleAdsConversionActions: () => of({ accountId: '', actions: [] }),
          },
        },
      ],
    }).compileComponents();
  });

  it.each([
    ['unanswered', null],
    ['off', false],
  ])('renders no library controls and reads no library while the capability is %s', async (_label, upload) => {
    const { f, c } = await mount(upload);

    expect(c['googleImageSlots']()).toEqual({});
    expect(q(f, `google-image-library-${SLOT}`)).toBeNull();
    expect(listCreativeAssets).not.toHaveBeenCalled();
  });

  it('renders a library control on every image slot of the section, and none on a text field', async () => {
    const { f, c } = await mount(true);

    expect(Object.keys(c['googleImageSlots']())).toEqual([
      'displayCreative.marketingImages',
      'displayCreative.squareMarketingImages',
      'displayCreative.logoImages',
      'displayCreative.squareLogoImages',
    ]);
    expect(q(f, `google-image-library-${SLOT}`)).not.toBeNull();
    expect(listCreativeAssets).toHaveBeenCalledWith('tlf', BRIEF_ID);
  });

  /** Display's logo is 4:1 at 512x128: the square image, the undersized one and the unmeasured one are not offered. */
  it("offers only the stored images that fit the slot's ratio and minimum size", STATE_ONLY, async () => {
    const { c } = await mount(true);

    const slot = c['googleImageSlots']()[SLOT];
    expect(slot.options.map((o: { value: string }) => o.value)).toEqual([WIDE_LOGO]);
    expect(slot.requirement).toBe('4:1 (within 1%), at least 512x128 px, up to 5 MB');
    expect(c['googleImageSlots']()['displayCreative.squareLogoImages'].options.map((o: { value: string }) => o.value)).toEqual([SQUARE_LOGO]);
    // #7459: a misfit upload is offered as a crop into the channel's open slots of its own kind on 1.91:1, 1:1 or 4:5.
    const cropKeys = (key: string): string[] => c['googleImageSlots']()[key].cropTargets.map((t: { key: string }) => t.key);
    expect(cropKeys('displayCreative.squareMarketingImages')).toEqual(['displayCreative.squareMarketingImages', 'displayCreative.marketingImages']);
    expect(cropKeys(SLOT)).toEqual(['displayCreative.squareLogoImages']);
  });

  it('sends a picked image as { imageAssetId } after the pasted URLs, and persists it in the draft', STATE_ONLY, async () => {
    const { c, latest } = await mount(true);
    c['campaignForm'].controls.displayCreative.controls.logoImages.setValue('https://cdn.example.org/logo.png');
    c['onGoogleImagePick'](SLOT, WIDE_LOGO);

    expect(logos(c)).toEqual(['https://cdn.example.org/logo.png', { imageAssetId: WIDE_LOGO }]);
    expect(latest()?.googleImageAssets?.[SLOT]).toEqual([{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }]);
    expect(c['googleImageAssetBlock']()).toBeNull();
    // Picked, so no longer offered.
    expect(c['googleImageSlots']()[SLOT].options).toEqual([]);
  });

  it('counts a held image toward the slot minimum, as campaign-service does', STATE_ONLY, async () => {
    const { c } = await mount(true, { includeDisplay: false, includePerformanceMax: true } as Partial<CampaignImplementationDraft>);
    c['campaignForm'].patchValue({ includeDisplay: false, includePerformanceMax: true });
    const pmax = c['campaignForm'].controls.performanceMaxCreative.controls;
    pmax.headlines.setValue('A\nB\nC');
    pmax.longHeadlines.setValue('Long');
    pmax.descriptions.setValue('Short one\nAnother');
    pmax.businessName.setValue('LF');
    pmax.marketingImages.setValue('https://cdn.example.org/m.png');
    pmax.squareMarketingImages.setValue('https://cdn.example.org/s.png');

    expect(c['googleCreativeError']()).toContain('Logo images');
    c['onGoogleImagePick']('performanceMaxCreative.logoImages', SQUARE_LOGO);
    expect(c['googleCreativeError']()).toBeNull();
  });

  it('uploads into the library for the saved brief and holds the upload in the slot it was chosen for', STATE_ONLY, async () => {
    const { c } = await mount(true);
    const revision = c['creativeLibraryRevision']();
    const file = new File([new Uint8Array(16)], 'wide-logo.png', { type: 'image/png' });
    c['onGoogleImageUpload'](SLOT, file);

    // A logo field's upload is sent as a logo (#6839); the slot → role rule is `googleUploadRoleForSlot`, tested in shared.
    expect(uploadCreativeAsset).toHaveBeenCalledWith(file, 'tlf', BRIEF_ID, 'google', 'logo');
    expect(c['googleHeldImages']()[SLOT]).toEqual([{ id: UPLOADED, name: 'wide-logo.png', briefId: BRIEF_ID }]);
    expect(c['creativeLibraryRevision']()).toBe(revision + 1);
    expect(logos(c)).toEqual([{ imageAssetId: UPLOADED }]);
  });

  it('refuses a file that is not a PNG or JPEG before any upload, blocking Create until it is removed', STATE_ONLY, async () => {
    const { c, latest } = await mount(true);
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(4)], 'logo.gif', { type: 'image/gif' }));

    expect(uploadCreativeAsset).not.toHaveBeenCalled();
    expect(c['googleImageSlots']()[SLOT].error).toBe(CREATIVE_ASSET_WRONG_TYPE_MESSAGE);
    // The operator chose a file for this slot: its refusal holds Create and survives a tab switch.
    expect(c['googleImageAssetBlock']()?.kind).toBe('uploadFailed');
    expect(latest()?.googleImageUploadFailedMessage).toBe(CREATIVE_ASSET_WRONG_TYPE_MESSAGE);
    expect(latest()?.googleImageUploadFailedSlot).toBe(SLOT);
    c['onGoogleImageBlockRemove']();
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  it('holds Create while an upload runs, and Cancel aborts the Google upload', STATE_ONLY, async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const { c } = await mount(true);
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(16)], 'l.png', { type: 'image/png' }));

    expect(c['googleImageSlots']()[SLOT].uploading).toBe(true);
    expect(c['canSubmit']()).toBe(false);
    c['onGoogleImageUploadCancel']();
    expect(cancelCreativeAssetUpload).toHaveBeenCalledWith('google');
    expect(c['googleImageUploadStatus']()).toBe('idle');

    // #7459: a chosen image still in its crop panel holds Create too, until it is uploaded or cancelled.
    const before = c['canSubmit']();
    c['onGoogleImageCropPending'](SLOT, true);
    expect(c['canSubmit']()).toBe(false);
    c['onGoogleImageCropPending'](SLOT, false);
    expect(c['canSubmit']()).toBe(before);
  });

  it('blocks Create on a failed upload for the brief, until Remove', async () => {
    uploadCreativeAsset.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'image is not decodable' } })));
    const { f, c } = await mount(true);
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(16)], 'l.png', { type: 'image/png' }));
    f.detectChanges();

    expect(c['googleImageAssetBlock']()?.kind).toBe('uploadFailed');
    expect(q(f, 'implementation-google-image-asset-block-uploadFailed')).not.toBeNull();
    expect(c['canSubmit']()).toBe(false);
    c['onGoogleImageBlockRemove']();
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  it.each([
    ['unanswered', null, 'failed'],
    ['off', false, 'unsupported'],
  ])('blocks Create, never drops, a held image while the capability is %s', async (_label, upload, kind) => {
    const { f, c } = await mount(upload, { googleImageAssets: { [SLOT]: [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }] } });
    f.detectChanges();

    expect(logos(c)).toBeUndefined();
    expect(c['googleImageAssetBlock']()?.kind).toBe(kind);
    expect(q(f, `implementation-google-image-asset-block-${kind}`)).not.toBeNull();
    expect(c['canSubmit']()).toBe(false);

    c['onGoogleImageBlockRemove']();
    expect(c['googleHeldImages']()[SLOT]).toEqual([]);
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  it('blocks a held image stored for another brief, and Remove drops only that one', STATE_ONLY, async () => {
    const { c } = await mount(true, {
      googleImageAssets: {
        [SLOT]: [
          { id: WIDE_LOGO, name: '', briefId: BRIEF_ID },
          { id: UPLOADED, name: 'old.png', briefId: OTHER_BRIEF },
        ],
      },
    });

    expect(c['googleImageAssetBlock']()?.kind).toBe('otherBrief');
    expect(logos(c)).toEqual([{ imageAssetId: WIDE_LOGO }]);
    c['onGoogleImageBlockRemove']();
    expect(c['googleHeldImages']()[SLOT]).toEqual([{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }]);
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  it.each([
    ['missing', '99999999-0000-4000-8000-000000000009'],
    ['misfit', SQUARE_LOGO],
  ])('blocks a held image the library read shows as %s, and Remove drops only that one', STATE_ONLY, async (kind, id) => {
    const { c } = await mount(true, {
      googleImageAssets: {
        [SLOT]: [
          { id: WIDE_LOGO, name: '', briefId: BRIEF_ID },
          { id, name: '', briefId: BRIEF_ID },
        ],
      },
    });

    expect(c['googleImageAssetBlock']()?.kind).toBe(kind);
    expect(c['googleImageSlots']()[SLOT].held[1].problem).not.toBe('');
    expect(c['canSubmit']()).toBe(false);

    c['onGoogleImageBlockRemove']();
    expect(c['googleHeldImages']()[SLOT]).toEqual([{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }]);
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  it('refuses a slot whose pasted URLs and held images together pass its cap', STATE_ONLY, async () => {
    const { c } = await mount(true);
    const display = c['campaignForm'].controls.displayCreative.controls;
    display.headlines.setValue('H1');
    display.longHeadline.setValue('Long');
    display.descriptions.setValue('D1');
    display.businessName.setValue('LF');
    display.marketingImages.setValue('https://cdn.example.org/m.png');
    display.squareMarketingImages.setValue('https://cdn.example.org/sq.png');
    c['onGoogleImagePick'](SLOT, WIDE_LOGO);
    display.logoImages.setValue(['1', '2', '3', '4', '5'].map((n) => `https://cdn.example.org/${n}.png`).join('\n'));

    expect(c['googleCreativeError']()).toBe(
      'Display creative has 6 entries in Logo images (4:1) (pasted URLs and stored images together) — 1 over the cap of 5.'
    );
    expect(c['canSubmit']()).toBe(false);
  });

  const FIVE_LOGO_URLS = ['1', '2', '3', '4', '5'].map((n) => `https://cdn.example.org/${n}.png`).join('\n');
  const DISPLAY_COPY = {
    headlines: 'H1',
    longHeadline: 'Long',
    descriptions: 'D1',
    businessName: 'LF',
    marketingImages: 'https://cdn.example.org/m.png',
    squareMarketingImages: 'https://cdn.example.org/sq.png',
  };

  /** A draft can carry an over-cap slot the controls could not have produced; Create must still refuse it. */
  it('refuses a restored draft whose slot is over its cap', STATE_ONLY, async () => {
    const { c } = await mount(true, {
      googleCreatives: { displayCreative: { ...DISPLAY_COPY, logoImages: FIVE_LOGO_URLS } },
      googleImageAssets: { [SLOT]: [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }] },
    });

    expect(c['googleCreativeError']()).toContain('1 over the cap of 5');
    expect(c['canSubmit']()).toBe(false);
  });

  /** An upload started before the slot filled lands after it did: the cap is judged on what is held, not on what was offered. */
  it('refuses a slot an upload completed into after it filled', STATE_ONLY, async () => {
    const upload$ = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(upload$);
    const { c } = await mount(true, { googleCreatives: { displayCreative: { ...DISPLAY_COPY, logoImages: '' } } });
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(16)], 'late.png', { type: 'image/png' }));
    c['campaignForm'].controls.displayCreative.controls.logoImages.setValue(FIVE_LOGO_URLS);
    expect(c['googleCreativeError']()).toBeNull();

    upload$.next({ id: UPLOADED, mimeType: 'image/png', byteSize: 16, checksum: 'ab', created: true });
    upload$.complete();

    expect(c['googleHeldImages']()[SLOT]).toEqual([{ id: UPLOADED, name: 'late.png', briefId: BRIEF_ID }]);
    expect(c['googleCreativeError']()).toContain('6 entries in Logo images (4:1)');
    expect(c['canSubmit']()).toBe(false);
  });

  it('does not block on a failed upload into a section the operator un-ticked', STATE_ONLY, async () => {
    const { f, c } = await mount(true, {
      googleImageUploadFailedMessage: 'image is not decodable',
      googleImageUploadFailedBriefId: BRIEF_ID,
      googleImageUploadFailedSlot: SLOT,
    });
    expect(c['googleImageAssetBlock']()?.kind).toBe('uploadFailed');

    c['campaignForm'].patchValue({ includeDisplay: false, includePerformanceMax: true });
    f.detectChanges();
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  /** campaign-service's Google dispatcher holds at most 5 MiB per image, under the library's 10 MiB. */
  it('neither offers nor accepts an image over the Google byte cap, and refuses one before upload', STATE_ONLY, async () => {
    const big = { ...asset('66666666-0000-4000-8000-000000000006', 1200, 300), byteSize: 6 * 1024 * 1024 };
    listCreativeAssets.mockReturnValue(of({ assets: [...LIBRARY, big], count: 5, countLimit: 50, bytesUsed: 1, bytesLimit: 1e9 }));
    const { c } = await mount(true, { googleImageAssets: { [SLOT]: [{ id: big.id, name: '', briefId: BRIEF_ID }] } });

    expect(c['googleImageSlots']()[SLOT].options.map((o: { value: string }) => o.value)).toEqual([WIDE_LOGO]);
    expect(c['googleImageAssetBlock']()?.kind).toBe('misfit');
    expect(c['googleImageSlots']()[SLOT].held[0].problem).toContain('up to 5 MB');

    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(6 * 1024 * 1024)], 'big.png', { type: 'image/png' }));
    expect(uploadCreativeAsset).not.toHaveBeenCalled();
    expect(c['googleImageSlots']()[SLOT].error).toContain('up to 5 MB');
    expect(c['googleImageAssetBlock']()?.kind).toBe('uploadFailed');
  });

  it('stops holding Create for a running upload once its section is un-ticked', STATE_ONLY, async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const { f, c } = await mount(true);
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(16)], 'l.png', { type: 'image/png' }));
    expect(c['googleImageUploadInReach']()).toBe(true);

    c['campaignForm'].patchValue({ includeDisplay: false, includePerformanceMax: true });
    f.detectChanges();
    expect(c['googleImageUploadInReach']()).toBe(false);
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  /** A failed re-save clears the brief id; held images then match no brief and must hold Create, not vanish. */
  it('blocks on held images while the brief id is unresolved, and Remove clears them', STATE_ONLY, async () => {
    const { f, c } = await mount(true, { googleImageAssets: { [SLOT]: [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }] } });
    f.componentRef.setInput('briefPersistence', { status: 'error', briefId: null, message: 'save failed', approved: true });
    f.detectChanges();

    expect(c['googleImageAssetBlock']()?.kind).toBe('unsaved');
    expect(c['canSubmit']()).toBe(false);
    c['onGoogleImageBlockRemove']();
    expect(c['googleHeldImages']()[SLOT]).toEqual([]);
    expect(c['googleImageAssetBlock']()).toBeNull();
  });

  /** One slug source for the read and the upload, so an upload lands in the library the slot reads. */
  it('uploads under the same project slug the library read uses', STATE_ONLY, async () => {
    const { c } = await mount(true);
    c['onGoogleImageUpload'](SLOT, new File([new Uint8Array(16)], 'l.png', { type: 'image/png' }));

    expect(uploadCreativeAsset.mock.calls[0][1]).toBe(c['activeFoundationSlug']());
    expect(listCreativeAssets.mock.calls[0][0]).toBe(c['activeFoundationSlug']());
  });

  /** A failed read is not evidence of a deletion: campaign-service still refuses a missing asset by name. */
  it('does not call a held image missing when the library read failed', STATE_ONLY, async () => {
    listCreativeAssets.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const { c } = await mount(true, { googleImageAssets: { [SLOT]: [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }] } });

    expect(c['googleCreativeLibrary']().status).toBe('error');
    expect(c['googleImageAssetBlock']()).toBeNull();
    expect(c['googleImageSlots']()[SLOT].optionsNote).toContain("Couldn't load");
  });

  it('keeps an image held in an un-ticked section without sending or blocking on it', STATE_ONLY, async () => {
    const { c } = await mount(true, { googleImageAssets: { 'demandGenCreative.logoImages': [{ id: SQUARE_LOGO, name: '', briefId: OTHER_BRIEF }] } });

    expect(c['googleImageAssetBlock']()).toBeNull();
    expect(c['googleCreativePayload']()['demandGenCreative']).toBeUndefined();
    expect(c['googleHeldImages']()['demandGenCreative.logoImages']).toHaveLength(1);
  });

  it('restores a failed upload from the draft, so a tab switch does not lift its block', STATE_ONLY, async () => {
    const { c } = await mount(true, {
      googleImageUploadFailedMessage: 'image is not decodable',
      googleImageUploadFailedBriefId: BRIEF_ID,
      googleImageUploadFailedSlot: SLOT,
    });

    expect(c['googleImageAssetBlock']()?.kind).toBe('uploadFailed');
    expect(c['googleImageSlots']()[SLOT].error).toBe('image is not decodable');
  });

  /** "Use suggested images" (#4825): the asset plan's assignments fill only EMPTY, rendered Google image fields. */
  describe('applying the asset plan', () => {
    const assignment = (slot: string, assetIds: string[], channel = 'DISPLAY', platform = 'google-ads') => ({
      slotKey: `${platform}/${channel}/${slot}`,
      platform,
      channel,
      slot,
      label: slot,
      requirement: '',
      assetIds,
      minCount: 0,
      maxCount: 5,
    });

    it('fills empty rendered fields and reports how many', STATE_ONLY, async () => {
      const { c, latest } = await mount(true);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [WIDE_LOGO]), assignment('squareLogoImages', [SQUARE_LOGO])]);

      expect(logos(c)).toEqual([{ imageAssetId: WIDE_LOGO }]);
      expect(c['googleCreativePayload']()['displayCreative']['squareLogoImages']).toEqual([{ imageAssetId: SQUARE_LOGO }]);
      expect(latest()?.googleImageAssets?.[SLOT]).toEqual([{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }]);
      expect(c['googleSuggestedApplyResult']()).toBe('Filled 2 empty image slots with suggested images.');
    });

    it('leaves a field the operator filled — by a pick or a pasted URL — exactly as it is', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['onGoogleImagePick'](SLOT, SQUARE_LOGO);
      c['campaignForm'].controls.displayCreative.controls.squareLogoImages.setValue('https://cdn.example.org/square.png');
      c['onApplySuggestedGoogleImages']([
        assignment('logoImages', [WIDE_LOGO]),
        assignment('squareLogoImages', [SQUARE_LOGO]),
        assignment('marketingImages', [UPLOADED]),
      ]);

      expect(logos(c)).toEqual([{ imageAssetId: SQUARE_LOGO }]);
      expect(c['googleCreativePayload']()['displayCreative']['squareLogoImages']).toEqual(['https://cdn.example.org/square.png']);
      expect(c['googleCreativePayload']()['displayCreative']['marketingImages']).toEqual([{ imageAssetId: UPLOADED }]);
      expect(c['googleSuggestedApplyResult']()).toBe('Filled 1 empty image slot with suggested images. Left 2 slots you had already filled as they were.');
    });

    // #6825 (C4): wiring only; the rule is `googleSuggestedLogoInAdSlot`, tested in the shared package.
    it('says when the image suggested as the logo also went into an ad image slot', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['onApplySuggestedGoogleImages']([assignment('squareLogoImages', [UNROLED]), assignment('squareMarketingImages', [UNROLED])]);

      expect(c['googleCreativePayload']()['displayCreative']['squareMarketingImages']).toEqual([{ imageAssetId: UNROLED }]);
      expect(c['googleSuggestedApplyResult']()).toBe(
        'Filled 1 empty image slot with suggested images. An image suggested as your logo also went into an ad image slot. If it is your logo, remove it from the ad image slots.'
      );
    });

    // #7040: wiring only; the rule is `googleSuggestedApplyBlockedMessage`, tested in the shared package.
    it('applies nothing while the image library is still being read', STATE_ONLY, async () => {
      listCreativeAssets.mockReturnValue(new Subject());
      const { c } = await mount(true);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [WIDE_LOGO])]);

      expect(logos(c)).toBeUndefined();
      expect(c['googleSuggestedApplyResult']()).toContain('still loading');
    });

    // #7040: wiring only; the rule is `googleSuggestedAssetsForSlot`, tested in the shared package.
    it('leaves a logo slot empty when the plan suggests an image not stored as a logo', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [UNROLED])]);

      expect(logos(c)).toBeUndefined();
      expect(c['googleSuggestedApplyResult']()).toBe('No suggested images to apply: no Google image field on screen has a suggestion.');
    });

    /** The running upload's file is held when it lands, so filling the field now would put it over its max. */
    it('leaves a field with an upload still running as it is', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['googleImageUploadStatus'].set('uploading');
      c['googleImageUploadSlot'].set(SLOT);
      expect(c['googleImageSlots']()[SLOT].uploading).toBe(true);

      c['onApplySuggestedGoogleImages']([assignment('logoImages', [WIDE_LOGO]), assignment('squareLogoImages', [SQUARE_LOGO])]);

      expect(logos(c)).toBeUndefined();
      expect(c['googleCreativePayload']()['displayCreative']['squareLogoImages']).toEqual([{ imageAssetId: SQUARE_LOGO }]);
      expect(c['googleSuggestedApplyResult']()).toBe('Filled 1 empty image slot with suggested images. Left 1 slot you had already filled as it was.');
    });

    it('fills nothing for another channel, another platform, or a field not on screen', async () => {
      const { c, latest } = await mount(true);
      c['onApplySuggestedGoogleImages']([
        // A real Performance Max slot, mapped, but Performance Max is not the type on screen.
        assignment('LOGO', [WIDE_LOGO], 'PERFORMANCE_MAX'),
        assignment('logoImages', [WIDE_LOGO], 'DISPLAY', 'meta-ads'),
        assignment('youtubeVideoIds', ['x'], 'DISPLAY'),
      ]);

      expect(logos(c)).toBeUndefined();
      expect(latest()?.googleImageAssets?.[SLOT] ?? []).toEqual([]);
      expect(c['googleHeldImages']()['performanceMaxCreative.logoImages'] ?? []).toEqual([]);
      expect(c['googleSuggestedApplyResult']()).toBe('No suggested images to apply: no Google image field on screen has a suggestion.');
    });

    it('caps a field at its own catalogued max', STATE_ONLY, async () => {
      const { c } = await mount(true);
      const max = GOOGLE_CREATIVE_FIELD_SPECS.display.find((f) => f.control === 'marketingImages')?.max ?? 0;
      const many = Array.from({ length: max + 2 }, (_, i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`);
      c['onApplySuggestedGoogleImages']([assignment('marketingImages', many)]);

      expect((c['googleCreativePayload']()['displayCreative']['marketingImages'] as unknown[]).length).toBe(max);
    });

    it('says when every suggested field was already filled, and pressing again changes nothing', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [WIDE_LOGO])]);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [SQUARE_LOGO])]);
      // Each apply bumps the sequence, so the grid announces a repeated sentence again.
      expect(c['googleSuggestedApplySeq']()).toBe(2);

      expect(logos(c)).toEqual([{ imageAssetId: WIDE_LOGO }]);
      expect(c['googleSuggestedApplyResult']()).toBe('Nothing to fill: every image field with a suggestion already has images.');
    });

    /** The slot grid reads the library only; the tab tells it what the form already holds, by plan slot (#4833). */
    it('counts pasted URLs and images held for the open brief per plan slot, for the grid', STATE_ONLY, async () => {
      const { c } = await mount(true);
      expect(c['googleFormFilledSlots']()).toEqual({});

      c['campaignForm'].controls.displayCreative.controls.logoImages.setValue('https://cdn.example.org/a.png\nhttps://cdn.example.org/b.png');
      c['onGoogleImagePick']('displayCreative.logoImages', WIDE_LOGO);
      c['onGoogleImagePick']('displayCreative.squareLogoImages', SQUARE_LOGO);
      // Held for another brief: not sent, so not counted.
      c['googleHeldImages'].update((held: Record<string, unknown[]>) => ({
        ...held,
        'displayCreative.marketingImages': [{ id: UPLOADED, name: '', briefId: OTHER_BRIEF }],
      }));

      expect(c['googleFormFilledSlots']()).toEqual({
        'google-ads/DISPLAY/logoImages': 3,
        'google-ads/DISPLAY/squareLogoImages': 1,
      });
    });

    /** #7387: a slot holding one stored image twice (a restored draft) is flagged and holds Create, as the BFF refuses it. */
    it('flags one stored image held twice in a slot and holds Create', STATE_ONLY, async () => {
      const { c } = await mount(true);
      c['campaignForm'].controls.displayCreative.patchValue(DISPLAY_COMPLETE);
      c['googleHeldImages'].update((held: Record<string, unknown[]>) => ({
        ...held,
        'displayCreative.logoImages': [
          { id: WIDE_LOGO, name: '', briefId: BRIEF_ID },
          { id: WIDE_LOGO, name: '', briefId: BRIEF_ID },
        ],
      }));

      expect(c['creativeFieldErrors']()['displayCreative.logoImages']).toContain('repeats an earlier image');
      expect(c['googleCreativeError']()).toContain('repeats an earlier image');
      expect(c['createBlockedReason']()).toContain('Display ad: Entry 2 in');
      expect(c['canSubmit']()).toBe(false);

      // A touched textarea over its own count still says the reason Create gives for the slot.
      const logos = c['campaignForm'].controls.displayCreative.controls.logoImages;
      logos.setValue(Array.from({ length: 6 }, (_, i) => `https://cdn.example.org/logo-${i}.png`).join('\n'));
      logos.markAsTouched();
      expect(c['createBlockedReason']()).toContain('repeats an earlier image');
      expect(c['creativeFieldErrors']()['displayCreative.logoImages']).toContain('repeats an earlier image');
      expect(c['googleCreativeError']()).toContain('repeats an earlier image');
    });

    /**
     * #7387: the Demand Gen video ad's field says exactly what its judge says, for the same inputs — the
     * logo slot counted over pasted URLs and stored images together, and copy lines normalised as the
     * judge normalises them (Go's trim drops a lone U+0085; a lone surrogate decodes to U+FFFD).
     */
    describe('the video ad field agrees with the video judge', () => {
      const VIDEO = {
        youtubeVideoIds: 'dQw4w9WgXcQ',
        headlines: 'Join us in Salt Lake City',
        longHeadlines: 'Four days of cloud native talks and labs',
        descriptions: 'Register today',
        businessName: 'Acme',
        callToAction: 'SIGN_UP',
        logoImages: 'https://cdn.example.org/logo.png',
      };
      it.each<[string, Partial<typeof VIDEO>, number, 'logoImages' | 'headlines' | 'youtubeVideoIds', string | null]>([
        ['two pasted logos', { logoImages: 'https://cdn.example.org/a.png\nhttps://cdn.example.org/b.png' }, 0, 'logoImages', '2 are set'],
        ['a stored logo beside a malformed pasted URL', { logoImages: 'http://cdn.example.org/a.png' }, 1, 'logoImages', '2 are set'],
        ['a malformed pasted logo', { logoImages: 'http://cdn.example.org/a.png' }, 0, 'logoImages', 'well-formed https image URL'],
        ['one stored logo and nothing pasted', { logoImages: '' }, 1, 'logoImages', null],
        ['one stored logo held twice', { logoImages: '' }, 2, 'logoImages', '2 are set'],
        ['a repeat before a long line', { headlines: `Join us\nJOIN US\n${'h'.repeat(41)}` }, 0, 'headlines', 'headline 2 repeats'],
        ['a long line before a repeat', { headlines: `${'h'.repeat(41)}\nJoin us\nJOIN US` }, 0, 'headlines', 'headline 1 is longer'],
        ['a repeat past a line Go trims to nothing', { headlines: 'Join us\n\u0085\nJOIN US' }, 0, 'headlines', 'headline 2 repeats'],
        ['two lines one lone surrogate apart', { headlines: 'Register\ud800\nRegister\ud801' }, 0, 'headlines', 'headline 2 repeats'],
        ['more headlines than the ad takes', { headlines: 'a\nb\nc\nd\ne\nf' }, 0, 'headlines', 'at most 5 headlines'],
        ['five headlines and a line Go trims to nothing', { headlines: 'a\nb\nc\nd\ne\n\u0085' }, 0, 'headlines', null],
        ['a 40-wide headline with a trailing U+0085', { headlines: `${'h'.repeat(40)}\u0085` }, 0, 'headlines', null],
        ['one logo and a line Go trims to nothing', { logoImages: 'https://cdn.example.org/a.png\n\u0085' }, 0, 'logoImages', null],
        ['a repeated YouTube id', { youtubeVideoIds: 'dQw4w9WgXcQ\ndQw4w9WgXcQ' }, 0, 'youtubeVideoIds', 'YouTube video 2'],
      ])('%s', STATE_ONLY, async (_name, patch, held, control, cause) => {
        const { f, c } = await mount(true);
        c['campaignForm'].patchValue({ includeDisplay: false, includeDemandGen: true, demandGenAdFormat: 'video' });
        f.detectChanges();
        c['campaignForm'].controls.demandGenVideoCreative.patchValue({ ...VIDEO, ...patch });
        c['googleHeldImages'].update((current: Record<string, unknown[]>) => ({
          ...current,
          'demandGenVideoCreative.logoImages': Array.from({ length: held }, () => ({ id: SQUARE_LOGO, name: '', briefId: BRIEF_ID })),
        }));

        const judge = c['googleCreativeError']();
        expect(c['creativeFieldErrors']()[`demandGenVideoCreative.${control}`] ?? null).toBe(judge);
        if (cause === null) {
          expect(judge).toBeNull();
          expect(c['campaignForm'].controls.demandGenVideoCreative.controls[control].valid).toBe(true);
        } else expect(judge).toContain(cause);
      });
    });

    /** Pasted URLs fill a slot whatever the library answers; held images count only where the request would send them. */
    it('counts pasted URLs with the library off, and ignores held images it would not send', STATE_ONLY, async () => {
      const { c } = await mount(false);
      c['campaignForm'].controls.displayCreative.controls.marketingImages.setValue('https://cdn.example.org/wide.png');
      c['googleHeldImages'].update((held: Record<string, unknown[]>) => ({
        ...held,
        'displayCreative.logoImages': [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }],
      }));

      expect(c['googleFormFilledSlots']()).toEqual({ 'google-ads/DISPLAY/marketingImages': 1 });
    });

    /** Performance Max names its slots by Google asset field type; the table maps them onto the request's fields. */
    it("maps Performance Max's asset field types onto its fields", STATE_ONLY, async () => {
      const { f, c } = await mount(true);
      c['campaignForm'].patchValue({ includeDisplay: false, includePerformanceMax: true });
      f.detectChanges();
      c['onApplySuggestedGoogleImages']([
        assignment('MARKETING_IMAGE', [WIDE_LOGO], 'PERFORMANCE_MAX'),
        assignment('marketingImages', [SQUARE_LOGO], 'PERFORMANCE_MAX'),
      ]);

      expect(c['googleCreativePayload']()['performanceMaxCreative']['marketingImages']).toEqual([{ imageAssetId: WIDE_LOGO }]);
    });

    /** #5262: Search's plan slots carry the request's own names, so the table maps them one to one. */
    it("fills Search's ad image and business logo fields from the plan, and offers its three slots", STATE_ONLY, async () => {
      const { f, c } = await mount(true);
      c['campaignForm'].patchValue({ includeDisplay: false, includeSearch: true });
      f.detectChanges();

      expect(c['googleSuggestionTargets']()).toEqual([
        'google-ads/SEARCH/adImages',
        'google-ads/SEARCH/landscapeAdImages',
        'google-ads/SEARCH/businessLogoImages',
      ]);
      c['onApplySuggestedGoogleImages']([assignment('adImages', [SQUARE_LOGO], 'SEARCH'), assignment('businessLogoImages', [SQUARE_LOGO], 'SEARCH')]);

      expect(c['googleCreativePayload']()['searchAssets']).toEqual({
        adImages: [{ imageAssetId: SQUARE_LOGO }],
        businessLogoImages: [{ imageAssetId: SQUARE_LOGO }],
      });
      expect(c['googleFormFilledSlots']()).toEqual({ 'google-ads/SEARCH/adImages': 1, 'google-ads/SEARCH/businessLogoImages': 1 });
    });

    it('maps every planned slot onto an image field of its own channel', STATE_ONLY, () => {
      for (const [channel, slots] of Object.entries(GOOGLE_ASSET_PLAN_SLOT_CONTROLS)) {
        const imageControls = (
          GOOGLE_CREATIVE_FIELD_SPECS[channel as keyof typeof GOOGLE_CREATIVE_FIELD_SPECS] as readonly { control: string; image?: unknown }[]
        )
          .filter((field) => field.image)
          .map((field) => field.control);
        for (const control of Object.values(slots)) {
          expect(imageControls, `${channel} ${control}`).toContain(control);
        }
      }
    });

    it('offers suggestions only while a Google image field is on screen, and drops the result on a brief switch', async () => {
      const { f, c } = await mount(true);
      // Display on screen: its four image fields, in the plan's own vocabulary.
      expect(c['googleSuggestionTargets']()).toEqual([
        'google-ads/DISPLAY/marketingImages',
        'google-ads/DISPLAY/squareMarketingImages',
        'google-ads/DISPLAY/logoImages',
        'google-ads/DISPLAY/squareLogoImages',
      ]);
      c['onApplySuggestedGoogleImages']([assignment('logoImages', [WIDE_LOGO])]);
      expect(c['googleSuggestedApplyResult']()).not.toBe('');

      f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: OTHER_BRIEF, message: null, approved: true });
      f.detectChanges();
      expect(c['googleSuggestedApplyResult']()).toBe('');

      const off = await mount(false);
      expect(off.c['googleSuggestionTargets']()).toEqual([]);
    });
  });
  /** Named Display ad groups (#7402): each group's image slots take the single ad's picker, and the copy starts a group from it. */
  describe('named Display ad groups', () => {
    const GROUP_SLOT = 'displayAdGroups[0].logoImages';
    const splitInto = (c: Record<string, any>, count: number): void => {
      c['campaignForm'].controls.displayAdGroupsSplit.setValue(true);
      c['onDisplayAdGroupsSplitChange']();
      for (let i = 1; i < count; i++) c['addDisplayAdGroup']();
    };

    it('renders the picker on each group image slot and the copy action once the single ad holds something', async () => {
      const { f, c } = await mount(true);
      splitInto(c, 1);
      f.detectChanges();
      expect(q(f, 'implementation-display-ad-group-copy-single-0')).toBeNull();
      c['onGoogleImagePick'](SLOT, WIDE_LOGO);
      f.detectChanges();

      expect(q(f, `google-image-library-${GROUP_SLOT}`)).not.toBeNull();
      // The accessible name keeps the visible label whole (WCAG 2.5.3) and adds the group.
      expect(q(f, 'implementation-display-ad-group-copy-single-0')?.querySelector('button')?.getAttribute('aria-label')).toBe(
        'Copy the single ad into this group (ad group 1)'
      );
    });

    it('drops an upload aimed at a group when another brief is seeded, and keeps it on a same-brief re-seed', STATE_ONLY, async () => {
      const upload$ = new Subject<unknown>();
      uploadCreativeAsset.mockReturnValue(upload$);
      const { f, c } = await mount(true);
      splitInto(c, 1);
      c['onGoogleImageUpload'](GROUP_SLOT, new File([new Uint8Array(16)], 'l.png', { type: 'image/png' }));
      expect(c['googleImageUploadSlot']()).toBe(GROUP_SLOT);

      // A re-seed of the same brief keeps the upload, so the draft restore can resume it.
      c['resetGoogleFields']();
      expect(c['googleImageUploadSlot']()).toBe(GROUP_SLOT);
      expect(c['googleImageUploadStatus']()).toBe('uploading');

      f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: 'b-other', message: null, approved: true });
      c['resetGoogleFields']();
      upload$.next({ id: UPLOADED, mimeType: 'image/png', byteSize: 16, checksum: 'ab', created: true });

      expect(c['googleImageUploadSlot']()).toBe('');
      expect(c['googleImageUploadStatus']()).toBe('idle');
      expect(c['googleHeldImages']()[GROUP_SLOT]).toBeUndefined();
    });

    it('follows a resumed group upload once, so removing an earlier group moves its image rather than duplicating it', STATE_ONLY, async () => {
      const upload$ = new Subject<CreativeAssetUploadResult>();
      const { c } = await mount(true);
      splitInto(c, 2);
      // The upload as first followed, then followed again by the draft restore after a same-brief re-seed.
      c['followGoogleImageUpload'](upload$, BRIEF_ID, 'l.png', 'displayAdGroups[1].logoImages');
      c['followGoogleImageUpload'](upload$, BRIEF_ID, 'l.png', 'displayAdGroups[1].logoImages');
      c['removeDisplayAdGroup'](0);
      upload$.next({ id: UPLOADED, mimeType: 'image/png', byteSize: 16, checksum: 'ab', created: true });

      expect(c['googleHeldImages']()['displayAdGroups[0].logoImages']).toEqual([{ id: UPLOADED, name: 'l.png', briefId: BRIEF_ID }]);
      expect(c['googleHeldImages']()['displayAdGroups[1].logoImages']).toBeUndefined();
    });

    it("wires a group picker's crop: an open crop is marked for Create to wait on, and a confirmed one uploads into the group", async () => {
      const { f, c } = await mount(true);
      splitInto(c, 1);
      f.detectChanges();
      const picker = f.debugElement
        .queryAll(By.directive(GoogleCreativeImageLibraryComponent))
        .find((node) => (node.componentInstance as GoogleCreativeImageLibraryComponent).slot().key === GROUP_SLOT);
      expect(picker).toBeDefined();
      const library = picker!.componentInstance as GoogleCreativeImageLibraryComponent;

      // The mark Create waits on while a crop is open; the group being in reach is what makes it hold.
      library.cropPending.emit(true);
      expect(c['googleImageCropPending']().has(GROUP_SLOT)).toBe(true);
      expect(c['googleCreativeGroupsInReach']().has(GROUP_SLOT.split('.')[0])).toBe(true);

      const file = new File([new Uint8Array(16)], 'cropped.png', { type: 'image/png' });
      library.cropUpload.emit({ slotKey: GROUP_SLOT, file });
      expect(uploadCreativeAsset).toHaveBeenCalledWith(file, 'tlf', BRIEF_ID, 'google', 'logo');
      expect(c['googleHeldImages']()[GROUP_SLOT]).toEqual([{ id: UPLOADED, name: 'cropped.png', briefId: BRIEF_ID }]);
    });

    it('closes open group crops when a group is removed or copied over, so none lands in a shifted group', async () => {
      const { f, c } = await mount(true);
      splitInto(c, 2);
      c['onGoogleImagePick'](SLOT, WIDE_LOGO);
      f.detectChanges();
      const pickerFor = (key: string): GoogleCreativeImageLibraryComponent | undefined =>
        f.debugElement
          .queryAll(By.directive(GoogleCreativeImageLibraryComponent))
          .map((node) => node.componentInstance as GoogleCreativeImageLibraryComponent)
          .find((library) => library.slot().key === key);
      const secondGroup = 'displayAdGroups[1].logoImages';

      // A crop open in the second group, then the first group removed: the second's picker is remounted (its crop
      // closed) and the mark under its old positional key is gone.
      const before = pickerFor(secondGroup);
      before!.cropPending.emit(true);
      c['removeDisplayAdGroup'](0);
      f.detectChanges();
      expect(c['googleImageCropPending']().size).toBe(0);
      expect(pickerFor(GROUP_SLOT)).not.toBe(before);

      // A crop open in a group, then the single ad copied into it: closed the same way.
      const open = pickerFor(GROUP_SLOT);
      open!.cropPending.emit(true);
      c['applyDisplaySingleAdCopy'](c['campaignForm'].controls.displayAdGroups.at(0));
      f.detectChanges();
      expect(c['googleImageCropPending']().size).toBe(0);
      expect(pickerFor(GROUP_SLOT)).not.toBe(open);
    });

    it('sends a group pick as { imageAssetId } in that group, and copies the single ad in', STATE_ONLY, async () => {
      const { c, latest } = await mount(true);
      splitInto(c, 2);
      c['onGoogleImagePick']('displayAdGroups[1].logoImages', WIDE_LOGO);
      expect(c['googleDisplayAdGroupsPayload']().displayAdGroups[1].creative.logoImages).toEqual([{ imageAssetId: WIDE_LOGO }]);
      expect(latest()?.googleImageAssets?.['displayAdGroups[1].logoImages']).toEqual([{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }]);

      c['campaignForm'].controls.displayCreative.controls.headlines.setValue('Join us');
      c['onGoogleImagePick']('displayCreative.squareLogoImages', SQUARE_LOGO);
      c['copyDisplaySingleAdIntoGroup'](0);
      const group = c['googleDisplayAdGroupsPayload']().displayAdGroups[0].creative;
      expect(group.headlines).toEqual(['Join us']);
      expect(group.squareLogoImages).toEqual([{ imageAssetId: SQUARE_LOGO }]);
    });

    it('asks before copying over a group that holds text, and copies only once accepted', STATE_ONLY, async () => {
      const { f, c } = await mount(true);
      splitInto(c, 1);
      const confirmations: Confirmation[] = [];
      f.debugElement.injector.get(ConfirmationService).requireConfirmation$.subscribe((confirmation) => {
        if (confirmation) confirmations.push(confirmation);
      });
      const groupHeadlines = c['campaignForm'].controls.displayAdGroups.at(0).controls.creative.controls.headlines;
      c['campaignForm'].controls.displayCreative.controls.headlines.setValue('Single');
      groupHeadlines.setValue('Mine');

      c['copyDisplaySingleAdIntoGroup'](0);
      expect(confirmations.map((confirmation) => confirmation.key)).toEqual(['display-ad-group-copy']);
      expect(groupHeadlines.value).toBe('Mine');

      confirmations[0].accept?.();
      expect(groupHeadlines.value).toBe('Single');
    });

    it("moves a later group's images down when an earlier group is removed", STATE_ONLY, async () => {
      const { c } = await mount(true);
      splitInto(c, 2);
      c['onGoogleImagePick'](GROUP_SLOT, SQUARE_LOGO);
      c['onGoogleImagePick']('displayAdGroups[1].logoImages', WIDE_LOGO);
      c['removeDisplayAdGroup'](0);

      expect(c['googleHeldImages']()).toEqual({ [GROUP_SLOT]: [{ id: WIDE_LOGO, name: '', briefId: BRIEF_ID }] });
    });

    it('lands an upload still running for a later group in that group after an earlier one is removed', STATE_ONLY, async () => {
      const upload = new Subject<{ id: string; mimeType: string; byteSize: number; checksum: string; created: boolean }>();
      uploadCreativeAsset.mockReturnValue(upload);
      const { c } = await mount(true);
      splitInto(c, 2);
      c['onGoogleImageUpload']('displayAdGroups[1].logoImages', new File(['x'], 'logo.png', { type: 'image/png' }));
      c['removeDisplayAdGroup'](0);
      upload.next({ id: UPLOADED, mimeType: 'image/png', byteSize: 16, checksum: 'ab', created: true });

      expect(c['googleHeldImages']()).toEqual({ [GROUP_SLOT]: [{ id: UPLOADED, name: 'logo.png', briefId: BRIEF_ID }] });
    });
  });
});
