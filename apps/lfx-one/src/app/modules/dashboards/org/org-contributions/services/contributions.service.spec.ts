// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { EMPTY_ORG_CONTRIBUTIONS_RESPONSE } from '@lfx-one/shared/constants';
import type { OrgContributionsQuery } from '@lfx-one/shared/interfaces';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ContributionsService } from './contributions.service';

const QUERY: OrgContributionsQuery = {
  projectScope: 'all',
  commitScope: 'all',
  metric: 'commits',
  view: 'repositories',
  dateRange: '365d',
  search: '',
  foundation: '',
  projects: [],
  employees: [],
  teamMembers: 'exclude',
  orgScope: 'insights',
  sort: 'company',
  dir: 1,
  commitSort: 'date',
  commitDir: -1,
  page: 1,
  size: 10,
};

describe('ContributionsService', () => {
  let service: ContributionsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ContributionsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it("sends a roll-up's picked company and the company sort (#6368)", async () => {
    const read = firstValueFrom(service.getContributions('family-0014100000MgaAAAAA', QUERY, 'acc-2'));
    const request = http.expectOne((req) => req.url === '/api/orgs/family-0014100000MgaAAAAA/lens/contributions');

    expect(request.request.params.get('company')).toBe('acc-2');
    expect(request.request.params.get('sort')).toBe('company');
    expect(request.request.params.get('dir')).toBe('asc');
    request.flush(EMPTY_ORG_CONTRIBUTIONS_RESPONSE);
    await expect(read).resolves.toEqual(EMPTY_ORG_CONTRIBUTIONS_RESPONSE);
  });

  it('sends no company without a pick, so a single organization and the whole family read as before', async () => {
    const read = firstValueFrom(service.getContributions('org-uid-1', { ...QUERY, sort: 'commits' }));
    const request = http.expectOne((req) => req.url === '/api/orgs/org-uid-1/lens/contributions');

    expect(request.request.params.has('company')).toBe(false);
    request.flush(EMPTY_ORG_CONTRIBUTIONS_RESPONSE);
    await read;
  });
});
