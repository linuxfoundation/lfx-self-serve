// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CreativeAssetUploadResult } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CampaignService } from './campaign.service';

// The Implementation tab is destroyed on a tab switch. Its upload subscription goes with it, so
// the request must not: an aborted upload left the draft with no image and nothing to say why.
describe('CampaignService creative-asset upload across a tab switch', () => {
  const BRIEF_ID = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const ASSET: CreativeAssetUploadResult = {
    id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
    mimeType: 'image/png',
    byteSize: 16,
    checksum: 'ab'.repeat(32),
    created: true,
  };

  let service: CampaignService;
  let http: HttpTestingController;
  const png = (): File => new File([new Uint8Array(16)], 'promo.png', { type: 'image/png' });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CampaignService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('keeps the request running after its only subscriber leaves, and hands the answer to a resume', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe().unsubscribe();
    const req = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');
    expect(req.cancelled).toBe(false);

    req.flush(ASSET);

    let resumed: CreativeAssetUploadResult | null = null;
    service.resumeCreativeAssetUpload('reddit', BRIEF_ID)?.subscribe((a) => (resumed = a));
    expect(resumed).toEqual(ASSET);
  });

  // #6839: a Google logo field's role reaches the BFF as a query param; an upload without one sends none.
  it('sends the role as a query param only when one is given', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'google', 'logo').subscribe();
    expect(http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets').request.params.get('role')).toBe('logo');
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe();
    expect(http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets').request.params.has('role')).toBe(false);
  });

  it('replays a refusal to a resume instead of uploading again', () => {
    service
      .uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit')
      .subscribe({ error: () => undefined })
      .unsubscribe();
    http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets').flush({ message: 'not an image' }, { status: 400, statusText: 'Bad Request' });

    let status = 0;
    service.resumeCreativeAssetUpload('reddit', BRIEF_ID)?.subscribe({ error: (e: { status: number }) => (status = e.status) });
    expect(status).toBe(400);
    http.expectNone((r) => r.url === '/api/campaigns/brief/creative-assets');
  });

  it('keeps only the latest upload, so an abandoned brief does not hold its image for the session', () => {
    const OTHER_BRIEF = '0f8fad5b-d9cb-469f-a165-70867728950e';
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit');
    const latest = service.uploadCreativeAsset(png(), 'tlf', OTHER_BRIEF, 'reddit');

    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).toBeNull();
    expect(service.resumeCreativeAssetUpload('reddit', OTHER_BRIEF)).toBe(latest);
  });

  it('forgets only the upload it is told to, so a stale answer cannot drop a newer pick', () => {
    const first = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit');
    const second = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit');

    service.forgetCreativeAssetUpload('reddit', first);
    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).toBe(second);
    service.forgetCreativeAssetUpload('reddit', second);
    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).toBeNull();
  });

  // A discarded upload must not run on: it would compete with the next one for campaign-service's
  // upload budget (which sheds with a 503) and store an asset nobody uses.
  it('aborts the previous upload when a new one starts', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe();
    const first = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');

    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe();

    expect(first.cancelled).toBe(true);
    http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets').flush(ASSET);
  });

  it('aborts and drops the upload when it is cancelled', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe();
    const req = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');

    service.cancelCreativeAssetUpload('reddit');

    expect(req.cancelled).toBe(true);
    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).toBeNull();
  });

  // The Meta and Reddit controls each own an upload. One's pick must not abort, replace or hand its
  // answer to the other's: the operator chose both images.
  it("keeps each owner's upload apart: a Meta pick neither aborts nor takes over a Reddit one", () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'reddit').subscribe();
    const reddit = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');
    const meta$ = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'meta');
    meta$.subscribe();

    expect(reddit.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('meta', BRIEF_ID)).toBe(meta$);
    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).not.toBe(meta$);

    service.cancelCreativeAssetUpload('meta');
    expect(reddit.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('meta', BRIEF_ID)).toBeNull();
    expect(service.resumeCreativeAssetUpload('reddit', BRIEF_ID)).not.toBeNull();

    reddit.flush(ASSET);
    http.match((r) => r.url === '/api/campaigns/brief/creative-assets');
  });

  // An X tweet image is its own owner too: cancelling it leaves a LinkedIn upload alone.
  it('keeps an X upload apart from a LinkedIn one', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'linkedin').subscribe();
    const linkedIn = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');
    const twitter$ = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'twitter');
    twitter$.subscribe();

    expect(linkedIn.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('twitter', BRIEF_ID)).toBe(twitter$);

    service.cancelCreativeAssetUpload('twitter');
    expect(linkedIn.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('twitter', BRIEF_ID)).toBeNull();
    expect(service.resumeCreativeAssetUpload('linkedin', BRIEF_ID)).not.toBeNull();

    linkedIn.flush(ASSET);
    http.match((r) => r.url === '/api/campaigns/brief/creative-assets');
  });

  // A LinkedIn pick is a third owner on the same terms: cancelling it leaves the Meta upload alone.
  it('keeps a LinkedIn upload apart from a Meta one', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'meta').subscribe();
    const meta = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');
    const linkedIn$ = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'linkedin');
    linkedIn$.subscribe();

    expect(meta.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('linkedin', BRIEF_ID)).toBe(linkedIn$);

    service.cancelCreativeAssetUpload('linkedin');
    expect(meta.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('linkedin', BRIEF_ID)).toBeNull();
    expect(service.resumeCreativeAssetUpload('meta', BRIEF_ID)).not.toBeNull();

    meta.flush(ASSET);
    http.match((r) => r.url === '/api/campaigns/brief/creative-assets');
  });

  // A Microsoft pick is another owner on the same terms: cancelling it leaves the Meta upload alone.
  it('keeps a Microsoft upload apart from a Meta one', () => {
    service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'meta').subscribe();
    const meta = http.expectOne((r) => r.url === '/api/campaigns/brief/creative-assets');
    const microsoft$ = service.uploadCreativeAsset(png(), 'tlf', BRIEF_ID, 'microsoft');
    microsoft$.subscribe();

    expect(meta.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('microsoft', BRIEF_ID)).toBe(microsoft$);

    service.cancelCreativeAssetUpload('microsoft');
    expect(meta.cancelled).toBe(false);
    expect(service.resumeCreativeAssetUpload('microsoft', BRIEF_ID)).toBeNull();
    expect(service.resumeCreativeAssetUpload('meta', BRIEF_ID)).not.toBeNull();

    meta.flush(ASSET);
    http.match((r) => r.url === '/api/campaigns/brief/creative-assets');
  });

  // A stored video delete (#5764 row 18) is named while it runs, and cleared however it ends, including a caller that
  // unsubscribes because the library was unmounted mid-delete.
  it.each([
    ['answered', true],
    ['abandoned by its caller', false],
  ])('names a video delete while it runs and clears it once %s', (_label, answered) => {
    const sub = service.deleteCreativeAsset('tlf', BRIEF_ID, 'v-1').subscribe();
    expect(service.creativeVideoDeleting()).toEqual({ briefId: BRIEF_ID, id: 'v-1' });
    const req = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/campaigns/brief/creative-assets/v-1');

    if (answered) req.flush(null);
    else sub.unsubscribe();

    expect(service.creativeVideoDeleting()).toBeNull();
  });

  it("leaves a later delete's name in place when an earlier delete ends", () => {
    service.deleteCreativeAsset('tlf', BRIEF_ID, 'v-1').subscribe();
    service.deleteCreativeAsset('tlf', BRIEF_ID, 'v-2').subscribe();
    const [first, second] = http.match((r) => r.method === 'DELETE');

    first.flush(null);
    expect(service.creativeVideoDeleting()).toEqual({ briefId: BRIEF_ID, id: 'v-2' });
    second.flush(null);
    expect(service.creativeVideoDeleting()).toBeNull();
  });
});
