// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OrganizationSuggestion } from '@lfx-one/shared';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrganizationService } from './organization.service';

const SEARCH_URL = '/api/organizations/search';

describe('OrganizationService.searchOrganizations', () => {
  let service: OrganizationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OrganizationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('sends the query alone by default, so every other caller keeps today’s request', async () => {
    const result = firstValueFrom(service.searchOrganizations('  Acme Motors '));

    const req = http.expectOne((request) => request.url === SEARCH_URL);
    expect(req.request.params.keys()).toEqual(['query']);
    expect(req.request.params.get('query')).toBe('Acme Motors');
    req.flush({ suggestions: [{ name: 'Acme Motors', domain: 'acme-motors.example' }] });

    expect(await result).toEqual([{ name: 'Acme Motors', domain: 'acme-motors.example' }]);
  });

  it('adds cdp_partial=true when the caller opts in', async () => {
    const cdpRow: OrganizationSuggestion = { id: 'cdp-1', name: 'Acme Motors, Inc.', domain: '' };
    const result = firstValueFrom(service.searchOrganizations('acme', { includeCdpPartial: true }));

    const req = http.expectOne((request) => request.url === SEARCH_URL);
    expect(req.request.params.get('query')).toBe('acme');
    expect(req.request.params.get('cdp_partial')).toBe('true');
    req.flush({ suggestions: [cdpRow] });

    expect(await result).toEqual([cdpRow]);
  });

  it('returns both same-name CDP companies without assigning either ID to an ambiguous directory row', async () => {
    const first = { id: 'cdp-1', name: 'Acme Motors', domain: '' };
    const second = { id: 'cdp-2', name: 'Acme Motors', domain: '' };
    const directory = { name: 'Acme Motors', domain: 'acme-motors.example' };
    const result = firstValueFrom(service.searchOrganizations('acme', { includeCdpPartial: true }));

    http.expectOne((request) => request.url === SEARCH_URL).flush({ suggestions: [first, second, directory] });

    expect(await result).toEqual([first, second, directory]);
  });

  it('remembers both selected CDP IDs and keeps the most recent entry per ID', async () => {
    const first = { id: 'cdp-1', name: 'Acme Motors', domain: '', cdpPartial: true };
    const second = { id: 'cdp-2', name: 'Acme Motors', domain: '', cdpPartial: true };
    service.registerSessionOrg(first);
    service.registerSessionOrg(second);
    service.registerSessionOrg(first);
    const result = firstValueFrom(service.searchOrganizations('acme', { includeCdpPartial: true }));

    http.expectOne((request) => request.url === SEARCH_URL).flush({ suggestions: [] });

    expect(await result).toEqual([first, second]);
  });

  it.each([false, true])('excludes remembered partial hits without opt-in even when HTTP fails: %s', async (failure) => {
    const partial = { id: 'cdp-1', name: 'Acme Motors', domain: 'acme-motors.example', cdpPartial: true };
    const ordinary = { name: 'Acme Works', domain: 'acme-works.example' };
    service.registerSessionOrg(partial);
    service.registerSessionOrg(ordinary);

    const result = firstValueFrom(service.searchOrganizations('acme'));
    const request = http.expectOne((req) => req.url === SEARCH_URL);
    if (failure) {
      vi.spyOn(console, 'error').mockImplementationOnce(() => undefined);
      request.flush('down', { status: 502, statusText: 'Bad Gateway' });
    } else {
      request.flush({ suggestions: [] });
    }
    expect(await result).toEqual([ordinary]);
  });

  it('keeps an ID inferred from a remembered partial hit scoped when the enriched pick is remembered again', async () => {
    const ordinary = { name: 'Acme Works', domain: 'acme-works.example' };
    service.registerSessionOrg(ordinary);
    service.registerSessionOrg({ ...ordinary, domain: '', id: 'cdp-1', cdpPartial: true });

    const optedIn = firstValueFrom(service.searchOrganizations('acme', { includeCdpPartial: true }));
    http.expectOne((req) => req.url === SEARCH_URL).flush({ suggestions: [] });
    const [enriched] = await optedIn;
    expect(enriched).toEqual({ ...ordinary, id: 'cdp-1', cdpPartial: true });
    service.registerSessionOrg(enriched);

    const ordinarySearch = firstValueFrom(service.searchOrganizations('acme'));
    http.expectOne((req) => req.url === SEARCH_URL).flush({ suggestions: [] });
    expect(await ordinarySearch).toEqual([ordinary]);
  });

  it('makes no request for a term under two characters, opted in or not', async () => {
    expect(await firstValueFrom(service.searchOrganizations(' a ', { includeCdpPartial: true }))).toEqual([]);

    http.expectNone((request) => request.url === SEARCH_URL);
  });

  it('falls back to the session companies when the search fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    service.registerSessionOrg({ name: 'Acme Motors', domain: 'acme-motors.example' });
    const result = firstValueFrom(service.searchOrganizations('acme', { includeCdpPartial: true }));

    http.expectOne((request) => request.url === SEARCH_URL).flush('down', { status: 502, statusText: 'Bad Gateway' });

    expect(await result).toEqual([{ name: 'Acme Motors', domain: 'acme-motors.example' }]);
  });
});
