// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { OrgAuditLogQuery, OrgAuditLogResponse } from '@lfx-one/shared/interfaces';

import { OrgAuditLogService } from './org-audit-log.service';

const QUERY: OrgAuditLogQuery = {
  from: '2026-11-29',
  to: '2026-12-29',
  performedBy: 'lf_staff',
  types: ['board'],
  highImpactOnly: true,
  search: 'seat',
  sort: 'date',
  direction: 'desc',
  page: 2,
  pageSize: 50,
};

describe('OrgAuditLogService', () => {
  let service: OrgAuditLogService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgAuditLogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the company audit log with every filter, the sort and the page in the query string', () => {
    const response: OrgAuditLogResponse = {
      total: 0,
      data: [],
      page: 2,
      pageSize: 50,
      summary: { companyEmployee: 0, lfStaff: 0, automated: 0, highImpact: 0 },
      complete: true,
      excludedCount: 0,
    };
    let received: OrgAuditLogResponse | undefined;

    service.getAuditLog('0014100000MgaAAAAA', QUERY).subscribe((value) => (received = value));

    const request = http.expectOne((req) => req.url === '/api/orgs/0014100000MgaAAAAA/lens/audit-log');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(
      ['direction', 'from', 'highImpact', 'page', 'pageSize', 'performedBy', 'search', 'sort', 'to', 'types'].sort()
    );
    expect(request.request.params.get('types')).toBe('board');
    expect(request.request.params.get('highImpact')).toBe('true');
    expect(request.request.params.get('page')).toBe('2');
    request.flush(response);
    expect(received).toEqual(response);
  });

  it('encodes the company segment and leaves unset filters out', () => {
    service.getAuditLog('acme/../x', { ...QUERY, performedBy: null, types: [], highImpactOnly: false, search: '' }).subscribe();

    const request = http.expectOne((req) => req.url === '/api/orgs/acme%2F..%2Fx/lens/audit-log');
    expect(request.request.params.has('performedBy')).toBe(false);
    expect(request.request.params.has('types')).toBe(false);
    request.flush({});
  });
});
