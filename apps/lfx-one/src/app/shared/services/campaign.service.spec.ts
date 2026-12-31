// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CAMPAIGN_NEWSLETTER_CACHE_TTL_MS, CAMPAIGN_UPCOMING_EVENTS_CACHE_TTL_MS } from '@lfx-one/shared/constants';

import { CampaignService } from './campaign.service';
import { SseService } from './sse.service';

describe('CampaignService', () => {
  let service: CampaignService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SseService, useValue: { connect: vi.fn() } }],
    });
    service = TestBed.inject(CampaignService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends a Meta targeting search with a literal plus encoded, so C++ is not read as C', () => {
    service.searchMetaTargetingOptions('tlf', 'work_position', 'C++ developer').subscribe();
    const req = http.expectOne((r) => r.url === '/api/campaigns/meta/targeting-search');
    expect(req.request.urlWithParams).toBe('/api/campaigns/meta/targeting-search?project=tlf&type=work_position&query=C%2B%2B%20developer');
    req.flush({ type: 'work_position', options: [] });
  });

  it("reads a Reddit campaign's ad groups and ads, and sends each kind's status change to its own lever (#7524)", () => {
    service.listRedditEntities('tlf', 'b-1', 'c-1').subscribe();
    http.expectOne('/api/campaigns/c-1/reddit-entities?project=tlf&briefId=b-1').flush({ entities: [] });

    const body = { briefId: 'b-1', status: 'PAUSED' as const, etag: '"5"' };
    service.updateRedditEntityStatus('tlf', 'c-1', 'ad_group', 'g_1', body).subscribe();
    service.updateRedditEntityStatus('tlf', 'c-1', 'ad', 'a_1', body).subscribe();
    const reqs = http.match((r) => r.method === 'POST' && r.url.includes('/reddit-'));
    expect(reqs.map((req) => [req.request.urlWithParams, req.request.body])).toEqual([
      ['/api/campaigns/c-1/reddit-ad-groups/g_1/status?project=tlf', body],
      ['/api/campaigns/c-1/reddit-ads/a_1/status?project=tlf', body],
    ]);
    reqs.forEach((req) => req.flush({}));
  });

  it("posts a Reddit ad's creative change to its own path, once", () => {
    const body = { briefId: 'b-1', etag: '"3"', headline: 'Hi', callToAction: 'Learn More', imageUrl: 'https://example.org/a.png' };
    service.changeRedditAdCreative('tlf', 'c-1', 'a_1', body).subscribe();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/campaigns/c-1/reddit-ads/a_1/creative');
    expect([req.request.urlWithParams, req.request.body]).toEqual(['/api/campaigns/c-1/reddit-ads/a_1/creative?project=tlf', body]);
    req.flush({});
  });

  it('reads the LinkedIn audiences of the default account, or of the account named', () => {
    service.getLinkedInAudiences('tlf').subscribe();
    service.getLinkedInAudiences('tlf', '100000002').subscribe();
    const reqs = http.match((r) => r.url === '/api/campaigns/linkedin/audiences');
    expect(reqs.map((req) => req.request.urlWithParams)).toEqual([
      '/api/campaigns/linkedin/audiences?project=tlf',
      '/api/campaigns/linkedin/audiences?project=tlf&accountId=100000002',
    ]);
    reqs.forEach((req) => req.flush({ accountId: '', audiences: [] }));
  });

  it('reads the LinkedIn conversion rules of the default account, or of the account named', () => {
    service.getLinkedInConversions('tlf').subscribe();
    service.getLinkedInConversions('tlf', '100000002').subscribe();
    const reqs = http.match((r) => r.url === '/api/campaigns/linkedin/conversions');
    expect(reqs.map((req) => req.request.urlWithParams)).toEqual([
      '/api/campaigns/linkedin/conversions?project=tlf',
      '/api/campaigns/linkedin/conversions?project=tlf&accountId=100000002',
    ]);
    reqs.forEach((req) => req.flush({ accountId: '', conversions: [] }));
  });

  it('reads the LinkedIn lead gen forms of the default account, or of the account named', () => {
    service.getLinkedInLeadForms('tlf').subscribe();
    service.getLinkedInLeadForms('tlf', '100000002').subscribe();
    const reqs = http.match((r) => r.url === '/api/campaigns/linkedin/lead-forms');
    expect(reqs.map((req) => req.request.urlWithParams)).toEqual([
      '/api/campaigns/linkedin/lead-forms?project=tlf',
      '/api/campaigns/linkedin/lead-forms?project=tlf&accountId=100000002',
    ]);
    reqs.forEach((req) => req.flush({ accountId: '', forms: [] }));
  });

  describe('upcoming events', () => {
    const url = '/api/campaigns/audience-builder/events';
    const EVENT = {
      id: '31',
      name: 'Synthetic Summit',
      url: 'https://events.example.org/synthetic-summit/',
      startDate: '2026-12-07',
      endDate: '2026-12-09',
      virtual: false,
    };

    it('shares one read between callers, including one that asks after it has answered', () => {
      const seen: number[] = [];
      service.getUpcomingEvents('tlf').subscribe((result) => seen.push(result.events.length));
      service.getUpcomingEvents('other-project').subscribe((result) => seen.push(result.events.length));

      const req = http.expectOne((r) => r.url === url);
      expect(req.request.params.get('project')).toBe('tlf');
      req.flush({ events: [EVENT], stale: false });

      service.getUpcomingEvents('tlf').subscribe((result) => seen.push(result.events.length));
      http.expectNone((r) => r.url === url);
      expect(seen).toEqual([1, 1, 1]);
    });

    it('reads the listing again once the shared read is an hour old', () => {
      const start = 1_700_000_000_000;
      const now = vi.spyOn(Date, 'now').mockReturnValue(start);
      service.getUpcomingEvents('tlf').subscribe();
      http.expectOne((r) => r.url === url).flush({ events: [EVENT], stale: false });

      now.mockReturnValue(start + CAMPAIGN_UPCOMING_EVENTS_CACHE_TTL_MS - 1);
      service.getUpcomingEvents('tlf').subscribe();
      http.expectNone((r) => r.url === url);

      // An event the site added during a long sitting must reach the picker without a reload.
      now.mockReturnValue(start + CAMPAIGN_UPCOMING_EVENTS_CACHE_TTL_MS);
      service.getUpcomingEvents('tlf').subscribe();
      http.expectOne((r) => r.url === url, 'an hour-old listing was served from the cache').flush({ events: [EVENT], stale: false });
      now.mockRestore();
    });

    it('does not keep an empty or stale listing, so Try again reaches the server', () => {
      service.getUpcomingEvents('tlf').subscribe();
      http.expectOne((r) => r.url === url).flush({ events: [], stale: false });

      service.getUpcomingEvents('tlf').subscribe();
      http.expectOne((r) => r.url === url, 'an empty listing was served from the cache').flush({ events: [EVENT], stale: true });

      service.getUpcomingEvents('tlf').subscribe();
      http.expectOne((r) => r.url === url, 'a stale listing was served from the cache').flush({ events: [EVENT], stale: false });

      service.getUpcomingEvents('tlf').subscribe();
      http.expectNone((r) => r.url === url);
    });

    it('does not keep a failed read, so the next caller tries again', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      let failed = false;
      service.getUpcomingEvents('tlf').subscribe({ error: () => (failed = true) });
      http.expectOne((r) => r.url === url).flush('down', { status: 503, statusText: 'Service Unavailable' });
      expect(failed).toBe(true);

      let stale: boolean | null = null;
      service.getUpcomingEvents('tlf').subscribe((result) => (stale = result.stale));
      http.expectOne((r) => r.url === url).flush({ events: [], stale: true });
      expect(stale).toBe(true);
      consoleError.mockRestore();
    });
  });

  describe('newsletter caches', () => {
    afterEach(() => vi.useRealTimers());

    it("reuses a brand's previous-issue read for a few minutes, then reads again so a newly sent issue shows", () => {
      vi.useFakeTimers();
      const url = '/api/campaigns/audience-builder/brand-newsletters';
      service.getAudienceBrandNewsletters('tlf', 'Acme', 3).subscribe();
      http.expectOne((req) => req.url === url).flush([]);
      service.getAudienceBrandNewsletters('tlf', 'Acme', 3).subscribe();
      http.expectNone((req) => req.url === url);

      vi.advanceTimersByTime(CAMPAIGN_NEWSLETTER_CACHE_TTL_MS + 1);
      service.getAudienceBrandNewsletters('tlf', 'Acme', 3).subscribe();
      http.expectOne((req) => req.url === url).flush([]);
    });
  });
});
