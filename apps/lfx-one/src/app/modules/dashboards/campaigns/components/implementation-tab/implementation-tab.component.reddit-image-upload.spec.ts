// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CREATIVE_ASSET_MAX_BYTES, CREATIVE_ASSET_TOO_LARGE_MESSAGE, CREATIVE_ASSET_WRONG_TYPE_MESSAGE } from '@lfx-one/shared/constants';
import type { CampaignBriefOutput, CampaignImplementationDraft } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import { CreativeLibraryUploadComponent } from '../creative-library-upload/creative-library-upload.component';
import { STATE_ONLY, stubCreativeLibraryUpload, tabComponentUnderTest, trackStateOnlyTests } from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();
trackStateOnlyTests();

/**
 * The Reddit image UPLOAD (decision D3): offered only on an explicit yes from BOTH the authored-post
 * capability and `redditAssetUploadEnabled`, it uploads the chosen file for the saved brief and
 * sends the returned id as `imageAssetId` in place of `imageUrl`. With the upload capability off the
 * section is exactly what it was: the pasted image URL, and nothing else.
 */
describe('ImplementationTabComponent reddit image upload', () => {
  const BRIEF_ID = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const ASSET_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

  let createCampaign: ReturnType<typeof vi.fn>;
  let uploadCreativeAsset: ReturnType<typeof vi.fn>;
  let resumeCreativeAssetUpload: ReturnType<typeof vi.fn>;
  let cancelCreativeAssetUpload: ReturnType<typeof vi.fn>;

  interface Internals {
    campaignForm: { controls: Record<string, { setValue(v: unknown): void }> };
    selectedPlatforms: { set(v: string[]): void };
    redditImageAssetId: () => string;
    redditImageUploadStatus: () => string;
    redditImageUploadError: () => string;
    redditImageAssetBlock: () => unknown;
    onRedditImageFileChange(event: Event): void;
    creativeLibraryRevision: () => number;
    canSubmit: () => boolean;
    createBlockedReason: () => string | null;
    submit(): void;
  }
  const at = (f: ComponentFixture<ImplementationTabComponent>): Internals => f.componentInstance as unknown as Internals;

  const brief = (): CampaignBriefOutput =>
    ({
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://example.com/kubecon' },
      totalBudget: 500,
      selectedPlatforms: ['reddit-ads'],
      redditCopy: {
        variants: [{ headline: 'Brief reddit headline', destinationUrl: 'https://example.com/brief' }],
        recommendedSubreddits: ['briefsub'],
        recommendedInterests: [],
        recommendedKeywords: [],
        recommendedGeos: ['US'],
      },
      keywords: [],
      hsUtm: null,
    }) as unknown as CampaignBriefOutput;

  async function mount(
    upload: boolean | null,
    creative = true,
    draft: CampaignImplementationDraft | null = null
  ): Promise<{ fixture: ComponentFixture<ImplementationTabComponent>; latest: () => CampaignImplementationDraft | null }> {
    const f = TestBed.createComponent(tabComponentUnderTest());
    let captured: CampaignImplementationDraft | null = null;
    f.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (captured = d));
    if (draft) f.componentRef.setInput('draft', draft);
    f.componentRef.setInput('redditCreativeEnabled', creative);
    f.componentRef.setInput('redditAssetUploadEnabled', upload);
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: BRIEF_ID, message: null, approved: true });
    f.componentRef.setInput('briefData', brief());
    at(f).selectedPlatforms.set(['reddit-ads']);
    f.detectChanges();
    await f.whenStable();
    return { fixture: f, latest: () => captured };
  }

  const fileInput = (f: ComponentFixture<ImplementationTabComponent>): HTMLInputElement | null =>
    f.nativeElement.querySelector('[data-testid="implementation-reddit-image-file"]') as HTMLInputElement | null;

  /** Drive the real `(change)` binding with a chosen file, as the browser's picker would. */
  function choose(f: ComponentFixture<ImplementationTabComponent>, file: File): void {
    const input = fileInput(f) as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    f.detectChanges();
  }

  const png = (size = 16): File => new File([new Uint8Array(size)], 'promo.png', { type: 'image/png' });

  function submit(f: ComponentFixture<ImplementationTabComponent>): Record<string, unknown> {
    const c = at(f);
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');
    f.detectChanges();
    c.submit();
    expect(createCampaign).toHaveBeenCalled();
    return createCampaign.mock.calls[0][0]['redditConfig'] as Record<string, unknown>;
  }

  function typeImageUrl(f: ComponentFixture<ImplementationTabComponent>, value: string): void {
    const input = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-url"]') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  beforeEach(async () => {
    createCampaign = vi.fn().mockReturnValue(of({ result: { campaigns: [], errors: [] } }));
    uploadCreativeAsset = vi.fn().mockReturnValue(of({ id: ASSET_ID, mimeType: 'image/png', byteSize: 16, checksum: 'ab'.repeat(32), created: true }));
    resumeCreativeAssetUpload = vi.fn().mockReturnValue(null);
    cancelCreativeAssetUpload = vi.fn();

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
            createCampaign,
            uploadCreativeAsset,
            resumeCreativeAssetUpload,
            forgetCreativeAssetUpload: vi.fn(),
            cancelCreativeAssetUpload,
            getLinkedInAccounts: () => of([]),
            getLinkedInTargetingProfiles: () => of([]),
            // The slot grid mounts beside the upload control and reads the plan as soon as this
            // suite's brief is saved. Every list upstream returns is non-nil, so the empty plan
            // is spelled out rather than left undefined.
            getCreativeAssetPlan: () => of({ platforms: [], assignments: [], gaps: [], unclassified: [], unused: [] }),
          },
        },
      ],
    }).compileComponents();
  });

  // The capability matrix is `redditImageCapabilities`' rows; this proves the template reads it.
  it('renders no upload control while the upload capability is unanswered, and keeps the image URL', async () => {
    const f = (await mount(null)).fixture;

    expect(fileInput(f)).toBeNull();
    // The pasted URL is still the authored-post image while the creative capability allows it.
    expect(f.nativeElement.querySelector('[data-testid="implementation-reddit-image-url"]')).not.toBeNull();
  });

  it('labels the upload control and uploads the chosen image for the saved brief, keeping its asset id', async () => {
    const f = (await mount(true)).fixture;
    const revision = at(f).creativeLibraryRevision();
    const input = fileInput(f) as HTMLInputElement;
    expect(f.nativeElement.querySelector(`label[for="${input.id}"]`)?.textContent).toContain('upload an image');
    expect(input.getAttribute('accept')).toBe('image/png,image/jpeg');

    const file = png();
    choose(f, file);

    expect(uploadCreativeAsset).toHaveBeenCalledWith(file, 'tlf', BRIEF_ID, 'reddit');
    expect(at(f).redditImageAssetId()).toBe(ASSET_ID);
    const status = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-status"]') as HTMLElement;
    expect(status.textContent).toContain('Uploaded: promo.png');
    const live = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-status-live"]') as HTMLElement;
    expect(live.getAttribute('role')).toBe('status');
    expect(live.textContent).toContain('Uploaded: promo.png');
    // The library the slot grid reads just gained an asset, so it re-reads.
    expect(at(f).creativeLibraryRevision()).toBe(revision + 1);
  });

  // The slot plan is derived from the stored library, so an upload makes the grid's last answer
  // stale. The revision this bumps is what the grid reads as its reload token.
  // The library upload sits on top of the slot grid it feeds; each image it stores makes the
  // grid's answer, and the Google slots' library, stale.
  it('mounts the library upload for the saved brief and re-reads the library each time it stores an image', async () => {
    const f = (await mount(true)).fixture;
    const upload = f.debugElement.query(By.directive(CreativeLibraryUploadComponent)).componentInstance as CreativeLibraryUploadComponent;
    expect(upload.briefId()).toBe(BRIEF_ID);
    expect(upload.available()).toBe(true);
    const before = at(f).creativeLibraryRevision();

    f.debugElement.query(By.directive(CreativeLibraryUploadComponent)).triggerEventHandler('libraryChanged', 1);
    f.detectChanges();

    expect(at(f).creativeLibraryRevision()).toBe(before + 1);
    // Handed back, so a picker's upload re-reads the library upload's quota too.
    expect(upload.reloadToken()).toBe(before + 1);
  });

  // Unknown is not no: a capability read still pending must not tell the operator uploads are off.
  it('reads the library upload as unknown until every capability says no', async () => {
    const f = (await mount(false)).fixture;
    const upload = (): CreativeLibraryUploadComponent =>
      f.debugElement.query(By.directive(CreativeLibraryUploadComponent)).componentInstance as CreativeLibraryUploadComponent;
    expect(upload().available()).toBeNull();

    for (const flag of ['metaAssetUploadEnabled', 'linkedInAssetUploadEnabled', 'googleAssetUploadEnabled', 'microsoftAssetUploadEnabled']) {
      f.componentRef.setInput(flag, false);
    }
    f.detectChanges();
    // X's capability is still unanswered, so this is unknown rather than a no.
    expect(upload().available()).toBeNull();

    f.componentRef.setInput('twitterCreateEnabled', false);
    f.detectChanges();
    expect(upload().available()).toBe(false);
  });

  // The BFF route admits a library upload on `canCreateTwitter()` alone (the tweet image).
  it('offers the library upload when X creation is the only capability that says yes', async () => {
    const f = (await mount(false)).fixture;
    for (const flag of ['metaAssetUploadEnabled', 'linkedInAssetUploadEnabled', 'googleAssetUploadEnabled', 'microsoftAssetUploadEnabled']) {
      f.componentRef.setInput(flag, false);
    }
    f.componentRef.setInput('twitterCreateEnabled', true);
    f.detectChanges();
    const upload = f.debugElement.query(By.directive(CreativeLibraryUploadComponent)).componentInstance as CreativeLibraryUploadComponent;
    expect(upload.available()).toBe(true);
  });

  it('announces the upload while it is in flight', async () => {
    const pending = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(pending);
    const f = (await mount(true)).fixture;

    choose(f, png());

    const status = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-status"]') as HTMLElement;
    expect(status.textContent).toContain('Uploading image');
    // Not disabled (that would drop keyboard focus), but the create waits for the upload.
    expect(fileInput(f)?.disabled).toBe(false);
    const c = at(f);
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');
    expect(c.canSubmit()).toBe(false);
    pending.next({ id: ASSET_ID, mimeType: 'image/png', byteSize: 16, checksum: 'ab'.repeat(32), created: true });
    expect(c.canSubmit()).toBe(true);
  });

  // A tab switch destroys this component mid-upload. The request runs on in the service, and the
  // remount picks it back up from the draft rather than losing the image the operator chose.
  it('resumes an upload that was still in flight when the tab was left', async () => {
    const pending = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(pending);
    const first = await mount(true);
    choose(first.fixture, png());
    const draft = first.latest() as CampaignImplementationDraft;
    expect(draft.redditImageUploadPendingName).toBe('promo.png');
    first.fixture.destroy();
    resumeCreativeAssetUpload.mockReturnValue(pending);

    const second = await mount(true, true, { ...draft, eventSlug: 'kubecon-eu-2026' });
    expect(resumeCreativeAssetUpload).toHaveBeenCalledWith('reddit', BRIEF_ID);
    expect(at(second.fixture).redditImageUploadStatus()).toBe('uploading');

    pending.next({ id: ASSET_ID, mimeType: 'image/png', byteSize: 16, checksum: 'ab'.repeat(32), created: true });
    second.fixture.detectChanges();

    expect(at(second.fixture).redditImageAssetId()).toBe(ASSET_ID);
    expect(second.latest()?.redditImageAssetId).toBe(ASSET_ID);
    expect(second.latest()?.redditImageUploadPendingName).toBe('');
    expect(submit(second.fixture)['imageAssetId']).toBe(ASSET_ID);
  });

  // Once the upload control is hidden mid-upload, the upload must still hold Create, visibly and
  // with a way out: unanswered, unconfirmed and switched-off support all hide the control, and a
  // resumed upload has no asset id yet, so without this the campaign went out without the image.
  // Which kind each state raises is `redditImageAssetBlock`'s rows; this proves the block reaches the
  // template and Create, and that its Remove clears the upload.
  it('holds Create with a visible Remove for an upload in flight while support is switched off', async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const f = (await mount(true)).fixture;
    choose(f, png());
    const c = at(f);
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');

    f.componentRef.setInput('createCapabilityRead', 'ready');
    f.componentRef.setInput('redditAssetUploadEnabled', false);
    f.detectChanges();

    expect(fileInput(f)).toBeNull();
    expect(f.nativeElement.querySelector('[data-testid="implementation-reddit-image-asset-block-unsupported"]')).not.toBeNull();
    expect(c.canSubmit()).toBe(false);

    (f.nativeElement.querySelector('[data-testid="implementation-reddit-image-asset-block-remove"] button') as HTMLButtonElement).click();
    f.detectChanges();

    expect(c.redditImageUploadStatus()).toBe('idle');
    // The upload no longer holds Create; with no image and no post, the no-ad refusal does (#6877).
    expect(c.createBlockedReason()).toBe('Reddit Ads: add a post or an image, or the campaign has no ad.');
  });

  // The failure is recorded under the brief the upload STARTED for, so a brief switched to mid-upload
  // is never held by it (`redditImageAssetBlock` rows cover the rule; this is the component's half).
  it('does not hold Create on another brief for an upload that failed for the one left behind', STATE_ONLY, async () => {
    const pending = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(pending);
    const f = (await mount(true)).fixture;
    const c = at(f);
    c.onRedditImageFileChange({ target: { files: [png()], value: '' } } as unknown as Event);
    expect(uploadCreativeAsset).toHaveBeenCalled();

    // A foundation switch with the tab open: the brief changes and the capabilities reset.
    f.componentRef.setInput('briefPersistence', { status: 'saved', briefId: '0f8fad5b-d9cb-469f-a165-70867728950e', message: null, approved: true });
    f.componentRef.setInput('redditAssetUploadEnabled', null);
    pending.error(new HttpErrorResponse({ status: 503 }));
    f.detectChanges();

    expect(c.redditImageUploadStatus()).toBe('error');
    expect(c.redditImageAssetBlock()).toBeNull();
  });

  // A stalled upload has no timeout, so the shown control must offer a way out of it, and that way
  // out must abort the request rather than leave it running.
  it('offers Cancel while an upload is in flight, which aborts it and releases Create', async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const f = (await mount(true)).fixture;
    choose(f, png());
    const c = at(f);
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');
    expect(c.canSubmit()).toBe(false);

    (f.nativeElement.querySelector('[data-testid="implementation-reddit-image-cancel"]') as HTMLButtonElement).click();
    f.detectChanges();

    expect(cancelCreativeAssetUpload).toHaveBeenCalled();
    expect(c.redditImageUploadStatus()).toBe('idle');
    // The upload no longer holds Create; with no image and no post, the no-ad refusal does (#6877).
    expect(c.createBlockedReason()).toBe('Reddit Ads: add a post or an image, or the campaign has no ad.');
  });

  // A foundation switch clears the current brief but keeps the draft. The upload belongs to the brief
  // it was started for, so this mount must neither follow it (holding Create, then discarding the
  // answer as a brief change) nor drop it: it stays parked in the draft for when that brief reopens.
  it('parks an upload for another brief, then resumes it when that brief is open again', async () => {
    const pending = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(pending);
    const first = await mount(true);
    choose(first.fixture, png());
    const draft = { ...(first.latest() as CampaignImplementationDraft), eventSlug: 'kubecon-eu-2026' };
    expect(draft.redditImageUploadPendingBriefId).toBe(BRIEF_ID);
    first.fixture.destroy();
    resumeCreativeAssetUpload.mockReturnValue(pending);

    const switched = TestBed.createComponent(ImplementationTabComponent);
    let parked: CampaignImplementationDraft | null = null;
    switched.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (parked = d));
    switched.componentRef.setInput('draft', draft);
    switched.componentRef.setInput('redditCreativeEnabled', true);
    switched.componentRef.setInput('redditAssetUploadEnabled', true);
    switched.componentRef.setInput('briefPersistence', { status: 'idle', briefId: null, message: null, approved: false });
    switched.componentRef.setInput('briefData', brief());
    switched.detectChanges();
    await switched.whenStable();

    expect(resumeCreativeAssetUpload).not.toHaveBeenCalled();
    expect(at(switched).redditImageUploadStatus()).toBe('idle');
    expect(parked).not.toBeNull();
    expect((parked as unknown as CampaignImplementationDraft).redditImageUploadPendingName).toBe('promo.png');
    expect((parked as unknown as CampaignImplementationDraft).redditImageUploadPendingBriefId).toBe(BRIEF_ID);
    switched.destroy();

    const back = await mount(true, true, parked as unknown as CampaignImplementationDraft);
    expect(resumeCreativeAssetUpload).toHaveBeenCalledWith('reddit', BRIEF_ID);
    pending.next({ id: ASSET_ID, mimeType: 'image/png', byteSize: 16, checksum: 'ab'.repeat(32), created: true });
    back.fixture.detectChanges();
    expect(at(back.fixture).redditImageAssetId()).toBe(ASSET_ID);
  });

  // A new pick replaces the previous upload outright, a parked one included, so it is cancelled
  // rather than left running with nothing in the draft pointing at it.
  it('cancels a parked upload when another file is picked, even one that is refused', async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const first = await mount(true);
    choose(first.fixture, png());
    const draft = { ...(first.latest() as CampaignImplementationDraft), eventSlug: 'kubecon-eu-2026', redditImageUploadPendingBriefId: 'another-brief' };
    first.fixture.destroy();
    cancelCreativeAssetUpload.mockClear();

    const second = await mount(true, true, draft);
    expect(at(second.fixture).redditImageUploadStatus()).toBe('idle');
    choose(second.fixture, new File([new Uint8Array(4)], 'promo.gif', { type: 'image/gif' }));

    expect(cancelCreativeAssetUpload).toHaveBeenCalled();
    expect(second.latest()?.redditImageUploadPendingName).toBe('');
  });

  // The live region must exist before the control does: created with it as upload support settles,
  // it would drop the first announcement.
  it('keeps the upload status live region mounted while the upload control is hidden', async () => {
    const f = (await mount(null)).fixture;
    expect(fileInput(f)).toBeNull();
    const live = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-status-live"]') as HTMLElement | null;
    expect(live?.getAttribute('role')).toBe('status');
    expect(live?.getAttribute('aria-live')).toBe('polite');
  });

  // The failure must outlive a second tab switch too, or the block lifts and Create sends the
  // campaign without the image the operator chose and never removed.
  it('keeps a failed upload, and its hold on Create, across another tab switch', async () => {
    const pending = new Subject<unknown>();
    uploadCreativeAsset.mockReturnValue(pending);
    const first = await mount(true);
    choose(first.fixture, png());
    let draft = first.latest() as CampaignImplementationDraft;
    first.fixture.destroy();
    resumeCreativeAssetUpload.mockReturnValue(pending);

    const second = await mount(null, true, { ...draft, eventSlug: 'kubecon-eu-2026' });
    pending.error(new HttpErrorResponse({ status: 503 }));
    second.fixture.detectChanges();
    draft = second.latest() as CampaignImplementationDraft;
    expect(draft.redditImageUploadFailedBriefId).toBe(BRIEF_ID);
    second.fixture.destroy();
    resumeCreativeAssetUpload.mockReturnValue(null);

    const f = (await mount(null, true, { ...draft, eventSlug: 'kubecon-eu-2026' })).fixture;
    const c = at(f);
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');
    f.detectChanges();

    expect(c.redditImageUploadStatus()).toBe('error');
    expect(f.nativeElement.querySelector('[data-testid="implementation-reddit-image-asset-block-uploadFailed"]')).not.toBeNull();
    expect(c.canSubmit()).toBe(false);
  });

  it('says the upload was interrupted when there is nothing left to resume', async () => {
    uploadCreativeAsset.mockReturnValue(new Subject<unknown>());
    const first = await mount(true);
    choose(first.fixture, png());
    const draft = first.latest() as CampaignImplementationDraft;
    first.fixture.destroy();

    const f = (await mount(true, true, { ...draft, eventSlug: 'kubecon-eu-2026' })).fixture;

    expect(at(f).redditImageUploadStatus()).toBe('error');
    expect(at(f).redditImageUploadError()).toBe('The upload of promo.png was interrupted. Choose the image again.');
    expect(at(f).redditImageAssetId()).toBe('');
  });

  it('replaces the previous upload when a new pick is refused, and links the refusal to the input', async () => {
    const f = (await mount(true)).fixture;
    choose(f, png());
    choose(f, new File([new Uint8Array(4)], 'promo.gif', { type: 'image/gif' }));

    expect(at(f).redditImageAssetId()).toBe('');
    expect(fileInput(f)?.getAttribute('aria-describedby')).toContain('reddit-image-file-error');
    expect(fileInput(f)?.getAttribute('aria-invalid')).toBe('true');
    // The id the input names is the upload's own alert, not another platform's error.
    const described = f.nativeElement.querySelector('#reddit-image-file-error') as HTMLElement;
    expect(described.getAttribute('data-testid')).toBe('implementation-reddit-image-error');
    expect(described.textContent?.trim()).toBe(CREATIVE_ASSET_WRONG_TYPE_MESSAGE);
  });

  // The pick clears the old asset in the PARENT's draft too: otherwise a tab switch right after a
  // refused replacement restores the image the operator replaced.
  it('drops the replaced upload from the draft when the replacement is refused', async () => {
    const first = await mount(true);
    choose(first.fixture, png());
    expect(first.latest()?.redditImageAssetId).toBe(ASSET_ID);

    choose(first.fixture, new File([new Uint8Array(4)], 'promo.gif', { type: 'image/gif' }));

    expect(first.latest()?.redditImageAssetId).toBe('');
    const draft = first.latest() as CampaignImplementationDraft;
    first.fixture.destroy();
    const second = await mount(true, true, { ...draft, eventSlug: 'kubecon-eu-2026' });
    // An image URL, so the create has an ad and goes out (#6877).
    typeImageUrl(second.fixture, 'https://example.com/promo.png');
    expect('imageAssetId' in submit(second.fixture)).toBe(false);
  });

  it('sends imageAssetId instead of imageUrl once an image is uploaded, and the URL again once it is removed', async () => {
    const f = (await mount(true)).fixture;
    typeImageUrl(f, 'https://cdn.example.org/promo.png');
    choose(f, png());

    const config = submit(f);

    expect(config['imageAssetId']).toBe(ASSET_ID);
    expect('imageUrl' in config).toBe(false);

    (f.nativeElement.querySelector('[data-testid="implementation-reddit-image-remove"]') as HTMLButtonElement).click();
    f.detectChanges();
    createCampaign.mockClear();
    const fallback = submit(f);

    expect('imageAssetId' in fallback).toBe(false);
    expect(fallback['imageUrl']).toBe('https://cdn.example.org/promo.png');
  });

  it('carries the uploaded image through a tab round-trip', async () => {
    const first = await mount(true);
    choose(first.fixture, png());
    const draft = first.latest();
    first.fixture.destroy();

    expect(draft?.redditImageAssetId).toBe(ASSET_ID);
    expect(draft?.redditImageAssetName).toBe('promo.png');
    expect(draft?.redditImageAssetBriefId).toBe(BRIEF_ID);

    const second = await mount(true, true, { ...(draft as CampaignImplementationDraft), eventSlug: 'kubecon-eu-2026' });
    expect(submit(second.fixture)['imageAssetId']).toBe(ASSET_ID);
  });

  // Each refusal and its order is `redditImageFileRefusal`'s rows; this proves one reaches the alert.
  it('refuses an image over the size limit before uploading, with a readable alert', async () => {
    const f = (await mount(true)).fixture;

    choose(f, png(CREATIVE_ASSET_MAX_BYTES + 1));

    expect(uploadCreativeAsset).not.toHaveBeenCalled();
    const alert = f.nativeElement.querySelector('[data-testid="implementation-reddit-image-error"]') as HTMLElement;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent?.trim()).toBe(CREATIVE_ASSET_TOO_LARGE_MESSAGE);
    expect(at(f).redditImageAssetId()).toBe('');
  });

  it.each([
    [413, {}, CREATIVE_ASSET_TOO_LARGE_MESSAGE],
    [415, {}, CREATIVE_ASSET_WRONG_TYPE_MESSAGE],
    [503, { error: 'busy', code: 'SERVICE_UNAVAILABLE' }, 'The image service is unavailable right now. Try again in a moment, or paste an image URL instead.'],
    [0, {}, 'The image service is unavailable right now. Try again in a moment, or paste an image URL instead.'],
    [400, { error: 'the image is truncated or corrupt', code: 'BAD_REQUEST' }, 'the image is truncated or corrupt'],
  ])('explains an upstream %i readably and keeps no asset', async (status, body, message) => {
    uploadCreativeAsset.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error: body })));
    const f = (await mount(true)).fixture;

    choose(f, png());

    expect(at(f).redditImageUploadStatus()).toBe('error');
    expect(at(f).redditImageUploadError()).toBe(message);
    expect(at(f).redditImageAssetId()).toBe('');
  });

  /**
   * An upload retained across a tab round-trip while the capabilities are cleared (Optimize, then
   * back). The upload control is hidden then and the asset is withheld from the request, so the
   * create must be BLOCKED — never sent with no image — with a way out outside that hidden control.
   */
  describe('a retained upload while the capability is unknown or off', () => {
    async function remount(
      upload: boolean | null,
      creative: boolean | null,
      read: 'unknown' | 'pending' | 'ready' | 'failed'
    ): Promise<ComponentFixture<ImplementationTabComponent>> {
      const first = await mount(true);
      choose(first.fixture, png());
      const draft = { ...(first.latest() as CampaignImplementationDraft), eventSlug: 'kubecon-eu-2026' };
      first.fixture.destroy();
      const f = (await mount(upload, creative as boolean, draft)).fixture;
      f.componentRef.setInput('redditCreativeEnabled', creative);
      f.componentRef.setInput('createCapabilityRead', read);
      const c = at(f);
      c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
      c.campaignForm.controls['registrationUrl'].setValue('https://example.com/kubecon');
      c.campaignForm.controls['startDate'].setValue('2026-09-01');
      c.campaignForm.controls['endDate'].setValue('2026-09-30');
      f.detectChanges();
      await f.whenStable();
      return f;
    }
    const q = (f: ComponentFixture<ImplementationTabComponent>, id: string): HTMLElement | null => f.nativeElement.querySelector(`[data-testid="${id}"]`);

    it('blocks Create while the capability read is pending, then sends the asset once it answers yes', async () => {
      const f = await remount(null, null, 'pending');

      expect(fileInput(f)).toBeNull();
      expect(at(f).canSubmit()).toBe(false);
      expect(q(f, 'implementation-reddit-image-asset-block-pending')?.textContent).toContain('Checking Reddit image upload support');
      expect(q(f, 'implementation-reddit-image-asset-block-live')?.textContent?.trim()).toBe('Checking Reddit image upload support…');
      at(f).submit();
      expect(createCampaign).not.toHaveBeenCalled();

      f.componentRef.setInput('redditCreativeEnabled', true);
      f.componentRef.setInput('redditAssetUploadEnabled', true);
      f.componentRef.setInput('createCapabilityRead', 'ready');
      f.detectChanges();
      await f.whenStable();

      expect(q(f, 'implementation-reddit-image-asset-block-live')?.textContent?.trim()).toBe('');
      expect(submit(f)['imageAssetId']).toBe(ASSET_ID);
    });

    it('blocks Create with a Retry when the read failed', async () => {
      const f = await remount(null, null, 'failed');
      const retried = vi.fn();
      f.componentRef.instance.retryCreateCapabilities.subscribe(retried);

      expect(at(f).canSubmit()).toBe(false);
      expect(q(f, 'implementation-reddit-image-asset-block-failed')?.textContent).toContain('Could not confirm that Reddit image upload is supported');
      (q(f, 'implementation-reddit-image-asset-block-retry')?.querySelector('button') as HTMLButtonElement).click();

      expect(retried).toHaveBeenCalledTimes(1);
      expect(createCampaign).not.toHaveBeenCalled();
    });
  });
});
