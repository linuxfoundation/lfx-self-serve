// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsPlaybooksService } from './marketing-os-playbooks.service';
import { MarketingOsService } from './marketing-os.service';

describe('MarketingOsPlaybooksService', () => {
  const base = '/api/marketing-os/projects/project-a';
  const overview = base + '/playbooks/overview';
  const headers = { 'MOS-Account': 'grant-a' };
  const session = {
    project: { uid: 'project-a' },
    foundation: { id: 'sample' },
    person: { id: 'person' },
    role: 'marketing_admin',
    features: { playbooks: true },
  };
  const runs = ['Forum', 'Workshop', 'Meetup', 'Webinar'].map((title, i) => ({ id: '00000000-0000-4000-8000-00000000000' + i, title }));
  let service: MarketingOsPlaybooksService;
  let workspace: MarketingOsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    workspace = TestBed.inject(MarketingOsService);
    service = TestBed.inject(MarketingOsPlaybooksService);
    workspace.open('project-a');
    http.expectOne(base + '/session').flush(session, { headers });
  });

  afterEach(() => http.verify());

  it('shares a pending read and retains only sidebar labels until the next read', () => {
    const receive = vi.fn();
    service.overview().subscribe(receive);
    service.overview().subscribe(receive);
    const request = http.expectOne(overview);
    expect(request.request.headers.get('MOS-Account')).toBe('grant-a');
    expect(request.request.headers.get('X-MOS-Request')).toBe('1');
    request.flush({ runs: [{ id: 'invalid', title: 'Invalid' }, ...runs.map((run) => ({ ...run, milestones: [] }))] });
    expect(receive.mock.calls[0][0].runs).toHaveLength(4);
    expect(receive).toHaveBeenCalledTimes(2);
    expect(service.sidebar()).toEqual({ visible: runs.slice(0, 3), toggle: 'More (1)' });
    service.toggle();
    expect(service.sidebar()).toEqual({ visible: runs, toggle: 'Show fewer' });
    service.overview().subscribe();
    http.expectOne(overview).flush({ runs: [] });
    expect(service.sidebar().visible).toEqual([]);
  });

  it('drops campaign names, pending reads and expansion on project change', () => {
    service.overview().subscribe();
    http.expectOne(overview).flush({ runs });
    service.toggle();
    service.overview().subscribe();
    const pending = http.expectOne(overview);
    workspace.open('project-b');
    expect(pending.cancelled).toBe(true);
    expect(service.sidebar().visible).toEqual([]);
    const next = '/api/marketing-os/projects/project-b';
    http.expectOne(next + '/session').flush({ ...session, project: { uid: 'project-b' } }, { headers: { 'MOS-Account': 'grant-b' } });
    service.overview().subscribe();
    http.expectOne(next + '/playbooks/overview').flush({ runs });
    expect(service.sidebar().visible.length).toBe(3);
  });

  it('clears the sidebar when playbooks become unavailable on the same grant', () => {
    service.overview().subscribe();
    http.expectOne(overview).flush({ runs });
    workspace.checkAccess();
    const revoked = { ...session, features: {} };
    http.expectOne(base + '/session').flush(revoked, { headers });
    expect(service.sidebar().visible).toEqual([]);
    http.expectOne(base + '/session').flush(revoked, { headers });
  });

  it('rejects an invalid campaign address before making a request', () => {
    const error = vi.fn();
    service.run('invalid').subscribe({ error });
    expect(error).toHaveBeenCalledOnce();
  });
});
