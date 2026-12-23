// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OrgInvolvementAnalyticsService } from './org-involvement-analytics.service';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ACCOUNT_ID = '001000000000001AAA';

describe('OrgInvolvementAnalyticsService on a failed read', () => {
  let service: OrgInvolvementAnalyticsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgInvolvementAnalyticsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const fail = (url: string) => http.expectOne((request) => request.url === url).flush(null, { status: 500, statusText: 'Server Error' });

  it('answers a CDP company unknown (null), never a 0 it did not read', async () => {
    const coverage = firstValueFrom(service.getFoundationCoverage(CDP_ID));
    const contributors = firstValueFrom(service.getContributorsMonthly(CDP_ID));
    const events = firstValueFrom(service.getEventAttendanceMonthly(CDP_ID));
    fail('/api/analytics/org-foundation-coverage');
    fail('/api/analytics/org-involvement-contributors-monthly');
    fail('/api/analytics/org-involvement-event-attendance-monthly');

    expect((await coverage).foundationCount).toBeNull();
    expect((await contributors).totalActiveContributors).toBeNull();
    expect(await events).toMatchObject({ totalAttended: null, totalSpeakers: null });
  });

  it('keeps the account fallback of 0 unchanged', async () => {
    const coverage = firstValueFrom(service.getFoundationCoverage(ACCOUNT_ID));
    const contributors = firstValueFrom(service.getContributorsMonthly(ACCOUNT_ID));
    const events = firstValueFrom(service.getEventAttendanceMonthly(ACCOUNT_ID));
    fail('/api/analytics/org-foundation-coverage');
    fail('/api/analytics/org-involvement-contributors-monthly');
    fail('/api/analytics/org-involvement-event-attendance-monthly');

    expect((await coverage).foundationCount).toBe(0);
    expect((await contributors).totalActiveContributors).toBe(0);
    expect(await events).toMatchObject({ totalAttended: 0, totalSpeakers: 0 });
  });
});
