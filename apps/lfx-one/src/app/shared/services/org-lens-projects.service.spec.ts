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

  it('sends only the company name for a CDP id: the server answers the default list and refuses every account-only parameter', async () => {
    const cdpId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const read = firstValueFrom(service.getProjects(cdpId, 'Acme', ['alpha'], 'insights', 'include', '001Dn00000LabsAAAA'));
    const request = http.expectOne((req) => req.url === `/api/orgs/${cdpId}/lens/projects`);

    expect(request.request.params.keys()).toEqual(['orgName']);
    expect(request.request.params.get('orgName')).toBe('Acme');
    request.flush(EMPTY_RESPONSE);
    await read;
  });

  it('keeps sending the organization scope and team members for an account', async () => {
    const read = firstValueFrom(service.getProjects('001Dn00000CloudAAA', 'Acme Cloud', [], 'all', 'exclude'));
    const request = http.expectOne((req) => req.url === '/api/orgs/001Dn00000CloudAAA/lens/projects');

    expect(request.request.params.get('orgScope')).toBe('all');
    expect(request.request.params.get('teamMembers')).toBe('exclude');
    request.flush(EMPTY_RESPONSE);
    await read;
  });
});
