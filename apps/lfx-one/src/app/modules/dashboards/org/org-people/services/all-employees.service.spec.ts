// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORG_PEOPLE_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgCommitFilters } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AllEmployeesService } from './all-employees.service';

const FILTERS: OrgCommitFilters = { projectScope: 'all', commitScope: 'all', metric: 'commits' };

describe('AllEmployeesService', () => {
  let service: AllEmployeesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AllEmployeesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it("sends a roll-up's picked company on the current roster", () => {
    service.getAllEmployees('family-0014100000MgaAAAAA', '730d', FILTERS, 'exclude', 'insights', 'acc-2').subscribe();
    const request = http.expectOne((req) => req.url === '/api/orgs/family-0014100000MgaAAAAA/lens/people/all');

    expect(request.request.params.get(ORG_PEOPLE_COMPANY_QUERY_PARAM)).toBe('acc-2');
    expect(request.request.params.get('range')).toBe('730d');
    request.flush({});
  });

  it("sends a roll-up's picked company on the former roster", () => {
    service.getFormerEmployees('family-0014100000MgaAAAAA', '730d', FILTERS, 'exclude', 'insights', 'acc-2').subscribe();
    const request = http.expectOne((req) => req.url === '/api/orgs/family-0014100000MgaAAAAA/lens/people/former');

    expect(request.request.params.get(ORG_PEOPLE_COMPANY_QUERY_PARAM)).toBe('acc-2');
    request.flush({});
  });

  it('sends no company without a pick, so a single organization and the whole family read as before', () => {
    service.getAllEmployees('org-uid-1', '730d', FILTERS, 'exclude', 'insights').subscribe();
    service.getFormerEmployees('org-uid-1', '730d', FILTERS, 'exclude', 'insights').subscribe();

    const current = http.expectOne((req) => req.url === '/api/orgs/org-uid-1/lens/people/all');
    const former = http.expectOne((req) => req.url === '/api/orgs/org-uid-1/lens/people/former');
    expect(current.request.params.has(ORG_PEOPLE_COMPANY_QUERY_PARAM)).toBe(false);
    expect(former.request.params.has(ORG_PEOPLE_COMPANY_QUERY_PARAM)).toBe(false);
    current.flush({});
    former.flush({});
  });
});
