// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { OrgLensProjectsResponse } from '@lfx-one/shared/interfaces';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OrgLensProjectsService } from './org-lens-projects.service';

describe('OrgLensProjectsService', () => {
  const EMPTY_RESPONSE: OrgLensProjectsResponse = {
    orgSlug: 'all-acme-companies',
    orgName: 'All Acme Companies',
    dataUpdatedAt: '2026-12-01T00:00:00Z',
    projects: [],
  };

  let service: OrgLensProjectsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrgLensProjectsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it("sends a roll-up's picked company and no project list", async () => {
    const read = firstValueFrom(service.getProjects('family-001Dn00000ExAmPleA', 'All Acme Companies', [], 'insights', 'exclude', '001Dn00000LabsAAAA'));
    const request = http.expectOne((req) => req.url === '/api/orgs/family-001Dn00000ExAmPleA/lens/projects');

    expect(request.request.params.get('company')).toBe('001Dn00000LabsAAAA');
    expect(request.request.params.has('slugs')).toBe(false);
    request.flush(EMPTY_RESPONSE);
    await expect(read).resolves.toEqual(EMPTY_RESPONSE);
  });

  it('sends no company without a pick, so a single company and the whole family read as before', async () => {
    const read = firstValueFrom(service.getProjects('001Dn00000CloudAAA', 'Acme Cloud', ['alpha', 'bravo'], 'insights', 'exclude'));
    const request = http.expectOne((req) => req.url === '/api/orgs/001Dn00000CloudAAA/lens/projects');

    expect(request.request.params.has('company')).toBe(false);
    expect(request.request.params.get('slugs')).toBe('alpha,bravo');
    request.flush(EMPTY_RESPONSE);
    await read;
  });
});
