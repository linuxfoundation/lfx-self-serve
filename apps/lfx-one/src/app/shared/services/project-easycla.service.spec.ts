// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PROJECT_CLA_PERMISSION_CHECKS, PROJECT_LENS_CLA_M4_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { ProjectClaAccess, ProjectClaPermissions, ProjectIclaSignature } from '@lfx-one/shared/interfaces';
import { concat, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FeatureFlagService } from './feature-flag.service';
import { ProjectContextService } from './project-context.service';
import { ProjectEasyclaService } from './project-easycla.service';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const ACCESS_URL = `/api/projects/${PROJECT_UID}/easycla/access`;

function access(claGroupView: boolean): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView }, isLfStaff: false };
}

describe('ProjectEasyclaService', () => {
  const enabled = signal(true);
  const menuProject = signal<{ uid: string; stage: string } | null>(null);
  const menuContext = signal<{ uid: string } | null>(null);
  let getBooleanFlag: ReturnType<typeof vi.fn>;
  let http: HttpTestingController;

  const setUp = (platform: 'browser' | 'server' = 'browser'): ProjectEasyclaService => {
    TestBed.configureTestingModule({
      providers: [
        ProjectEasyclaService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FeatureFlagService, useValue: { getBooleanFlag } },
        { provide: ProjectContextService, useValue: { menuProject, menuContext } },
        { provide: PLATFORM_ID, useValue: platform },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(ProjectEasyclaService);
  };

  beforeEach(() => {
    enabled.set(true);
    menuProject.set({ uid: PROJECT_UID, stage: ProjectStage.Active });
    menuContext.set({ uid: PROJECT_UID });
    getBooleanFlag = vi.fn(() => enabled);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('reads the M4 flag, off by default', () => {
    setUp();
    expect(getBooleanFlag).toHaveBeenCalledWith(PROJECT_LENS_CLA_M4_ENABLED_FLAG, false);
  });

  describe('getAccess', () => {
    it('fetches a project’s access once and shares it', () => {
      const service = setUp();
      const seen: ProjectClaAccess[] = [];

      service.getAccess(PROJECT_UID).subscribe((value) => seen.push(value));
      service.getAccess(PROJECT_UID).subscribe((value) => seen.push(value));
      http.expectOne(ACCESS_URL).flush(access(true));
      service.getAccess(PROJECT_UID).subscribe((value) => seen.push(value));

      expect(seen).toHaveLength(3);
    });

    it('does not keep a failure, so the next call asks again', () => {
      const service = setUp();
      const errors: unknown[] = [];

      service.getAccess(PROJECT_UID).subscribe({ error: (error) => errors.push(error) });
      http.expectOne(ACCESS_URL).flush({ code: 'EASYCLA_UNAVAILABLE' }, { status: 502, statusText: 'Bad Gateway' });
      service.getAccess(PROJECT_UID).subscribe();
      http.expectOne(ACCESS_URL).flush(access(true));

      expect(errors).toHaveLength(1);
    });

    it('asks again once the cached answer is five minutes old', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const service = setUp();

      service.getAccess(PROJECT_UID).subscribe();
      http.expectOne(ACCESS_URL).flush(access(true));
      vi.advanceTimersByTime(5 * 60 * 1000 - 1);
      service.getAccess(PROJECT_UID).subscribe();
      http.expectNone(ACCESS_URL);

      vi.advanceTimersByTime(1);
      service.getAccess(PROJECT_UID).subscribe();
      http.expectOne(ACCESS_URL).flush(access(true));
    });

    it('asks again after refreshAccess', () => {
      const service = setUp();

      service.getAccess(PROJECT_UID).subscribe();
      http.expectOne(ACCESS_URL).flush(access(true));
      service.refreshAccess(PROJECT_UID);
      service.getAccess(PROJECT_UID).subscribe();
      http.expectOne(ACCESS_URL).flush(access(true));
    });
  });

  it('lists the project’s CLA Groups', () => {
    const service = setUp();

    service.listClaGroups(PROJECT_UID).subscribe();

    http.expectOne(`/api/projects/${PROJECT_UID}/easycla/cla-groups`).flush({ projectUid: PROJECT_UID, claGroups: [] });
  });

  it('reads one CLA Group of the project (#7227)', () => {
    const service = setUp();
    service.getClaGroup(PROJECT_UID, 'group/1 a').subscribe();

    expect(http.expectOne(`/api/projects/${PROJECT_UID}/easycla/cla-groups/group%2F1%20a`).request.method).toBe('GET');
  });

  it('lists the project’s GitHub organizations (#6711)', () => {
    const service = setUp();
    service.listGithubOrganizations('project/1 a').subscribe();

    expect(http.expectOne('/api/projects/project%2F1%20a/easycla/github/organizations').request.method).toBe('GET');
  });

  it('adds a GitHub organization to the project (#6711)', () => {
    const service = setUp();
    service.addGithubOrganization('project/1 a', 'synthetic-org').subscribe();

    const request = http.expectOne('/api/projects/project%2F1%20a/easycla/github/organizations').request;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ organizationName: 'synthetic-org' });
  });

  it('lists the project’s GitLab groups (#6712)', () => {
    const service = setUp();
    service.listGitlabGroups('project/1 a').subscribe();

    expect(http.expectOne('/api/projects/project%2F1%20a/easycla/gitlab/groups').request.method).toBe('GET');
  });

  it("lists a CLA Group's Gerrit instances (#7435)", () => {
    const service = setUp();
    service.listGerritInstances('project/1 a', 'group/1').subscribe();

    expect(http.expectOne('/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/gerrit/instances').request.method).toBe('GET');
  });

  describe('CCLA signatures (#6714)', () => {
    const CCLA_URL = '/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/ccla';

    it('lists a page with the search term and a base64 next key, keeping its + and / on the wire', () => {
      const service = setUp();
      service.listCclaSignatures('project/1 a', 'group/1', { searchTerm: 'Example Corp', nextKey: 'ab+cd/ef==' }).subscribe();

      const request = http.expectOne((req) => req.url === `${CCLA_URL}/signatures`).request;
      expect(request.method).toBe('GET');
      expect(request.urlWithParams).toContain('searchTerm=Example%20Corp');
      expect(request.urlWithParams).toContain('nextKey=ab%2Bcd%2Fef%3D%3D');
    });

    it('sends no empty params for the first unsearched page', () => {
      const service = setUp();
      service.listCclaSignatures('project/1 a', 'group/1', {}).subscribe();

      expect(http.expectOne((req) => req.url === `${CCLA_URL}/signatures`).request.params.keys()).toEqual([]);
    });

    it('reads the contributors of a company and builds the download addresses under the encoded ids', () => {
      const service = setUp();
      service.listCclaContributors('project/1 a', 'group/1', 'company/1').subscribe();
      service.getCclaSignedDocument('project/1 a', 'group/1', 'sig/1').subscribe();
      service.getCclaSignedPdfs('project/1 a', 'group/1').subscribe();

      expect(http.expectOne(`${CCLA_URL}/companies/company%2F1/contributors`).request.method).toBe('GET');
      expect(http.expectOne(`${CCLA_URL}/signatures/sig%2F1/document`).request.method).toBe('GET');
      expect(http.expectOne(`${CCLA_URL}/pdfs`).request.method).toBe('GET');
      expect(service.cclaCsvUrl('project/1 a', 'group/1')).toBe(`${CCLA_URL}/csv`);
      expect(service.cclaContributorsCsvUrl('project/1 a', 'group/1', 'company/1')).toBe(`${CCLA_URL}/companies/company%2F1/contributors/csv`);
    });
  });

  describe('activity log (#6715)', () => {
    const PROJECT_URL = '/api/projects/project%2F1%20a/easycla';

    it("reads the project page's log, then a CLA Group's, with the search term and a base64 next key kept intact", () => {
      const service = setUp();
      service.listActivity('project/1 a', null, { searchTerm: 'Example Corp', nextKey: 'ab+cd/ef==' }).subscribe();
      service.listActivity('project/1 a', 'group/1', {}).subscribe();

      const projectRequest = http.expectOne((req) => req.url === `${PROJECT_URL}/activity`).request;
      expect(projectRequest.method).toBe('GET');
      expect(projectRequest.urlWithParams).toContain('searchTerm=Example%20Corp');
      expect(projectRequest.urlWithParams).toContain('nextKey=ab%2Bcd%2Fef%3D%3D');
      expect(http.expectOne((req) => req.url === `${PROJECT_URL}/cla-groups/group%2F1/activity`).request.params.keys()).toEqual([]);
    });

    it('builds the CSV addresses under the encoded ids', () => {
      const service = setUp();

      expect(service.activityCsvUrl('project/1 a', null)).toBe(`${PROJECT_URL}/activity/csv`);
      expect(service.activityCsvUrl('project/1 a', 'group/1')).toBe(`${PROJECT_URL}/cla-groups/group%2F1/activity/csv`);
    });
  });

  describe('ICLA signatures (#6713)', () => {
    const ICLA_URL = '/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/icla';

    it('lists a page with the search term and next key as query params', () => {
      const service = setUp();
      service.listIclaSignatures('project/1 a', 'group/1', { searchTerm: 'contributor@example.org', nextKey: 'k1' }).subscribe();

      const request = http.expectOne((req) => req.url === `${ICLA_URL}/signatures`).request;
      expect(request.method).toBe('GET');
      expect(request.params.get('searchTerm')).toBe('contributor@example.org');
      expect(request.params.get('nextKey')).toBe('k1');
    });

    it('sends no empty params for the first unsearched page', () => {
      const service = setUp();
      service.listIclaSignatures('project/1 a', 'group/1', {}).subscribe();

      expect(http.expectOne((req) => req.url === `${ICLA_URL}/signatures`).request.params.keys()).toEqual([]);
    });

    it('invalidates with the reason in the body only', () => {
      const service = setUp();
      service.invalidateIcla('project/1 a', 'group/1', { userId: 'user/1', signatureId: 'sig-1' }, 'Covered by the company CCLA').subscribe();

      const request = http.expectOne(`${ICLA_URL}/users/user%2F1/invalidate`).request;
      expect(request.method).toBe('PUT');
      expect(request.body).toEqual({ reason: 'Covered by the company CCLA' });
    });

    it('keeps a plus-addressed search term intact on the wire', () => {
      const service = setUp();
      service.listIclaSignatures('project/1 a', 'group/1', { searchTerm: 'jane+cla@example.org' }).subscribe();

      expect(http.expectOne((req) => req.url === `${ICLA_URL}/signatures`).request.urlWithParams).toContain('searchTerm=jane%2Bcla%40example.org');
    });

    it('counts an invalidation as in flight until it settles, then applies it to later pages', () => {
      const service = setUp();
      const listed = { signatureId: 'sig-1', userId: 'user/1', status: 'active' } as ProjectIclaSignature;

      service.invalidateIcla('project/1 a', 'group/1', { userId: 'user/1', signatureId: 'sig-1' }, 'Covered by the company CCLA').subscribe();
      expect([...service.iclaInvalidationsInFlight('group/1')]).toEqual(['user/1']);
      expect(service.withIclaInvalidations('group/1', [listed])[0].status).toBe('active');

      http.expectOne(`${ICLA_URL}/users/user%2F1/invalidate`).flush(null);

      expect(service.iclaInvalidationsInFlight('group/1').size).toBe(0);
      expect(service.withIclaInvalidations('group/1', [listed])[0]).toMatchObject({ status: 'invalidated', invalidationReason: 'Covered by the company CCLA' });
      expect(service.withIclaInvalidations('group/2', [listed])[0]).toBe(listed);
    });

    it('leaves an ICLA the contributor signs after the invalidation active', () => {
      const service = setUp();
      const resigned = { signatureId: 'sig-2', userId: 'user/1', status: 'active' } as ProjectIclaSignature;

      service.invalidateIcla('project/1 a', 'group/1', { userId: 'user/1', signatureId: 'sig-1' }, 'Covered by the company CCLA').subscribe();
      http.expectOne(`${ICLA_URL}/users/user%2F1/invalidate`).flush(null);

      expect(service.withIclaInvalidations('group/1', [resigned])[0]).toBe(resigned);
    });

    it('records nothing when the invalidation fails', () => {
      const service = setUp();
      const listed = { signatureId: 'sig-1', userId: 'user/1', status: 'active' } as ProjectIclaSignature;

      service
        .invalidateIcla('project/1 a', 'group/1', { userId: 'user/1', signatureId: 'sig-1' }, 'Covered by the company CCLA')
        .subscribe({ error: () => undefined });
      http.expectOne(`${ICLA_URL}/users/user%2F1/invalidate`).flush({}, { status: 400, statusText: 'Bad Request' });

      expect(service.iclaInvalidationsInFlight('group/1').size).toBe(0);
      expect(service.withIclaInvalidations('group/1', [listed])[0]).toBe(listed);
    });

    it('builds the download routes with each segment encoded', () => {
      const service = setUp();
      service.getIclaSignedDocument('project/1 a', 'group/1', 'sig/1').subscribe();
      service.getIclaSignedPdfs('project/1 a', 'group/1').subscribe();

      expect(http.expectOne(`${ICLA_URL}/signatures/sig%2F1/document`).request.method).toBe('GET');
      expect(http.expectOne(`${ICLA_URL}/pdfs`).request.method).toBe('GET');
      expect(service.iclaCsvUrl('project/1 a', 'group/1')).toBe(`${ICLA_URL}/csv`);
    });
  });

  it('unlinks a Gerrit instance by its id, counting it as in flight until it settles (#7435)', () => {
    const service = setUp();
    service.unlinkGerritInstance('project/1 a', 'group/1', 'gerrit/1 a').subscribe();
    expect(service.gerritWriteInFlight()).toBe(true);
    expect(service.gerritWriteRevision()).toBe(0);

    const request = http.expectOne('/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/gerrit/instances/gerrit%2F1%20a');
    expect(request.request.method).toBe('DELETE');
    request.flush(null);
    expect(service.gerritWriteInFlight()).toBe(false);
    expect(service.gerritWriteRevision()).toBe(1);
    expect(service.gitlabWriteRevision('project/1 a')).toBe(0);
  });

  it('connects a GitLab group by its URL (#6712)', () => {
    const service = setUp();
    service.addGitlabGroup('project/1 a', 'https://gitlab.com/synthetic-group').subscribe();

    const request = http.expectOne('/api/projects/project%2F1%20a/easycla/gitlab/groups').request;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ groupUrl: 'https://gitlab.com/synthetic-group' });
  });

  it('counts a GitLab write as in flight until it settles, then moves the write revision on (#7436)', () => {
    const service = setUp();
    expect(service.gitlabWriteInFlight('project/1 a')).toBe(false);

    service.setGitlabRepositoriesEnforced('project/1 a', 'group-1', { gitlabIds: ['7'], enforced: true }).subscribe();
    expect(service.gitlabWriteInFlight('project/1 a')).toBe(true);
    expect(service.gitlabWriteRevision('project/1 a')).toBe(0);

    http.expectOne('/api/projects/project%2F1%20a/easycla/cla-groups/group-1/gitlab/repositories').flush(null);
    expect(service.gitlabWriteInFlight('project/1 a')).toBe(false);
    expect(service.gitlabWriteRevision('project/1 a')).toBe(1);
  });

  it('counts GitLab writes per project, so one still in flight does not lock another project (#7604)', () => {
    const service = setUp();

    service.setGitlabRepositoriesEnforced('project-a', 'group-1', { gitlabIds: ['7'], enforced: true }).subscribe();
    expect(service.gitlabWriteInFlight('project-a')).toBe(true);
    expect(service.gitlabWriteInFlight('project-b')).toBe(false);

    http.expectOne('/api/projects/project-a/easycla/cla-groups/group-1/gitlab/repositories').flush(null);
    expect(service.gitlabWriteRevision('project-a')).toBe(1);
    expect(service.gitlabWriteRevision('project-b')).toBe(0);
  });

  it.each([
    [
      'enforce',
      (service: ProjectEasyclaService) =>
        service.enforceGithubRepositories('project/1 a', 'group-1', { organizationName: 'synthetic-org', githubIds: ['101'] }),
      '/api/projects/project%2F1%20a/easycla/cla-groups/group-1/github/repositories',
    ],
    [
      'unenforce',
      (service: ProjectEasyclaService) => service.unenforceGithubRepository('project/1 a', 'r-1'),
      '/api/projects/project%2F1%20a/easycla/github/repositories/r-1',
    ],
    [
      'settings',
      (service: ProjectEasyclaService) =>
        service.updateGithubOrganizationConfig('project/1 a', 'group-1', 'synthetic-org', { autoEnabled: true, branchProtectionEnabled: false }),
      '/api/projects/project%2F1%20a/easycla/cla-groups/group-1/github/organizations/synthetic-org/config',
    ],
    [
      'disassociate',
      (service: ProjectEasyclaService) => service.disassociateGithubOrganization('project/1 a', 'synthetic-org'),
      '/api/projects/project%2F1%20a/easycla/github/organizations/synthetic-org',
    ],
  ])('counts a GitHub %s as in flight for its project until it settles (#7604)', (_name, write, url) => {
    const service = setUp();

    write(service).subscribe();
    expect(service.githubWriteInFlight('project/1 a')).toBe(true);
    expect(service.githubWriteInFlight('project-b')).toBe(false);
    expect(service.githubWriteRevision('project/1 a')).toBe(0);

    http.expectOne(url).flush(null);
    expect(service.githubWriteInFlight('project/1 a')).toBe(false);
    expect(service.githubWriteRevision('project/1 a')).toBe(1);
    expect(service.gitlabWriteRevision('project/1 a')).toBe(0);
  });

  it('counts a sequence of GitHub writes as one, moving the revision on once after the last (#7604)', () => {
    const service = setUp();
    const first = new Subject<void>();
    const second = new Subject<void>();

    service.trackGithubWrites('project-a', concat(service.trackGithubWrites('project-a', first), service.trackGithubWrites('project-a', second))).subscribe();
    first.complete();
    expect(service.githubWriteInFlight('project-a')).toBe(true);
    expect(service.githubWriteRevision('project-a')).toBe(0);

    second.complete();
    expect(service.githubWriteInFlight('project-a')).toBe(false);
    expect(service.githubWriteRevision('project-a')).toBe(1);
  });

  it('settles a GitHub write that fails, so the tab unlocks and reloads (#7604)', () => {
    const service = setUp();

    service.disassociateGithubOrganization('project-a', 'synthetic-org').subscribe({ error: () => undefined });
    http.expectOne('/api/projects/project-a/easycla/github/organizations/synthetic-org').flush(null, { status: 409, statusText: 'Conflict' });

    expect(service.githubWriteInFlight('project-a')).toBe(false);
    expect(service.githubWriteRevision('project-a')).toBe(1);
  });

  it('disassociates a GitLab group by its full path (#7436)', () => {
    const service = setUp();
    service.disassociateGitlabGroup('project/1 a', 'synthetic-group/sub').subscribe();

    const request = http.expectOne((candidate) => candidate.url === '/api/projects/project%2F1%20a/easycla/gitlab/groups').request;
    expect(request.method).toBe('DELETE');
    expect(request.params.get('fullPath')).toBe('synthetic-group/sub');
  });

  it.each([
    [
      'enforces repositories for a CLA Group',
      (service: ProjectEasyclaService) =>
        service.enforceGithubRepositories('project/1 a', 'group/1', { organizationName: 'synthetic-org', githubIds: ['101'] }),
      '/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/github/repositories',
      'POST',
      { organizationName: 'synthetic-org', githubIds: ['101'] },
    ],
    [
      'unenforces a repository',
      (service: ProjectEasyclaService) => service.unenforceGithubRepository('project/1 a', 'repo/1'),
      '/api/projects/project%2F1%20a/easycla/github/repositories/repo%2F1',
      'DELETE',
      null,
    ],
    [
      'saves organization settings',
      (service: ProjectEasyclaService) =>
        service.updateGithubOrganizationConfig('project/1 a', 'group/1', 'synthetic-org', { autoEnabled: true, branchProtectionEnabled: false }),
      '/api/projects/project%2F1%20a/easycla/cla-groups/group%2F1/github/organizations/synthetic-org/config',
      'PUT',
      { autoEnabled: true, branchProtectionEnabled: false },
    ],
    [
      'disassociates an organization',
      (service: ProjectEasyclaService) => service.disassociateGithubOrganization('project/1 a', 'synthetic-org'),
      '/api/projects/project%2F1%20a/easycla/github/organizations/synthetic-org',
      'DELETE',
      null,
    ],
  ] as const)('%s (#6711)', (_label, act, url, method, body) => {
    const service = setUp();
    act(service).subscribe();

    const request = http.expectOne(url).request;
    expect(request.method).toBe(method);
    expect(request.body).toEqual(body);
  });

  describe('menuEntryVisible', () => {
    it('is true for an Active project when ACS allows cla_group:view', () => {
      const service = setUp();
      TestBed.tick();

      expect(service.menuEntryVisible()).toBe(false);
      http.expectOne(ACCESS_URL).flush(access(true));
      expect(service.menuEntryVisible()).toBe(true);
    });

    it('is false when ACS does not allow cla_group:view', () => {
      const service = setUp();
      TestBed.tick();

      http.expectOne(ACCESS_URL).flush(access(false));
      expect(service.menuEntryVisible()).toBe(false);
    });

    it('is false when the access check fails', () => {
      const service = setUp();
      TestBed.tick();

      http.expectOne(ACCESS_URL).flush({}, { status: 502, statusText: 'Bad Gateway' });
      expect(service.menuEntryVisible()).toBe(false);
    });

    it('is false and asks nothing while the flag is off', () => {
      enabled.set(false);
      const service = setUp();
      TestBed.tick();

      http.expectNone(ACCESS_URL);
      expect(service.menuEntryVisible()).toBe(false);
    });

    it.each([ProjectStage.Archived, ProjectStage.FormationEngaged, ProjectStage.Prospect])('is false and asks nothing for a %s project', (stage) => {
      menuProject.set({ uid: PROJECT_UID, stage });
      const service = setUp();
      TestBed.tick();

      http.expectNone(ACCESS_URL);
      expect(service.menuEntryVisible()).toBe(false);
    });

    it('hides the entry again when the flag turns off', () => {
      const service = setUp();
      TestBed.tick();
      http.expectOne(ACCESS_URL).flush(access(true));
      expect(service.menuEntryVisible()).toBe(true);

      enabled.set(false);
      TestBed.tick();

      expect(service.menuEntryVisible()).toBe(false);
    });

    it('is false and asks nothing while the fetched project is still the previous one', () => {
      menuContext.set({ uid: '00000000-0000-4000-8000-000000000002' });
      const service = setUp();
      TestBed.tick();

      http.expectNone(ACCESS_URL);
      expect(service.menuEntryVisible()).toBe(false);
    });

    it('shows the entry once a refresh succeeds after a failed check', () => {
      const service = setUp();
      TestBed.tick();
      http.expectOne(ACCESS_URL).flush({}, { status: 502, statusText: 'Bad Gateway' });
      expect(service.menuEntryVisible()).toBe(false);

      service.refreshAccess(PROJECT_UID);
      TestBed.tick();

      http.expectOne(ACCESS_URL).flush(access(true));
      expect(service.menuEntryVisible()).toBe(true);
    });

    it('is false and asks nothing on the server', () => {
      const service = setUp('server');
      TestBed.tick();

      http.expectNone(ACCESS_URL);
      expect(service.menuEntryVisible()).toBe(false);
    });
  });

  describe('Create CLA Group wizard (#6716)', () => {
    const WIZARD_URL = `/api/projects/${PROJECT_UID}/easycla/cla-group-wizard`;

    it('reads the wizard context of the project', () => {
      const service = setUp();
      const answers: unknown[] = [];
      service.getClaGroupWizard(PROJECT_UID).subscribe((context) => answers.push(context));

      const request = http.expectOne(WIZARD_URL);
      expect(request.request.method).toBe('GET');
      request.flush({ projectUid: PROJECT_UID });
      expect(answers).toEqual([{ projectUid: PROJECT_UID }]);
    });

    it('sends a plus sign and a space in a name so the server reads them back', () => {
      const service = setUp();
      service.checkClaGroupName(PROJECT_UID, 'Synthetic + CLA').subscribe();

      const request = http.expectOne((candidate) => candidate.url === `${WIZARD_URL}/name-check`);
      expect(request.request.urlWithParams).toBe(`${WIZARD_URL}/name-check?name=Synthetic%20%2B%20CLA`);
      request.flush({ status: 'available', message: null });
    });

    it('creates the CLA Group with one POST of the entries', () => {
      const service = setUp();
      const body = {
        name: 'Synthetic CLA',
        description: '',
        iclaEnabled: true,
        cclaEnabled: false,
        templateId: 'synthetic-template',
        contactEmail: 'cla@project.example',
        projectUids: [PROJECT_UID],
      };
      const answers: unknown[] = [];
      service.createClaGroup(PROJECT_UID, body).subscribe((created) => answers.push(created));

      const request = http.expectOne(`/api/projects/${PROJECT_UID}/easycla/cla-groups`);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual(body);
      request.flush({ claGroupId: '11111111-1111-4111-8111-111111111111', missingDocuments: [] }, { status: 201, statusText: 'Created' });
      expect(answers).toEqual([{ claGroupId: '11111111-1111-4111-8111-111111111111', missingDocuments: [] }]);
    });

    it('sends the edit actions of a CLA Group to its own addresses (#6717)', () => {
      const service = setUp();
      const group = `/api/projects/${PROJECT_UID}/easycla/cla-groups/11111111-1111-4111-8111-111111111111`;
      const target = '22222222-2222-4222-8222-222222222222';

      service.updateClaGroup(PROJECT_UID, '11111111-1111-4111-8111-111111111111', { name: 'Renamed', description: 'New text' }).subscribe();
      const update = http.expectOne(group);
      expect(update.request.method).toBe('PUT');
      expect(update.request.body).toEqual({ name: 'Renamed', description: 'New text' });
      update.flush(null, { status: 204, statusText: 'No Content' });

      service.listClaGroupProjects(PROJECT_UID, '11111111-1111-4111-8111-111111111111').subscribe();
      expect(http.expectOne(`${group}/projects`).request.method).toBe('GET');

      service.setClaGroupProjectEnrolled(PROJECT_UID, '11111111-1111-4111-8111-111111111111', target, true).subscribe();
      expect(http.expectOne(`${group}/projects/${target}`).request.method).toBe('PUT');

      service.setClaGroupProjectEnrolled(PROJECT_UID, '11111111-1111-4111-8111-111111111111', target, false).subscribe();
      expect(http.expectOne(`${group}/projects/${target}`).request.method).toBe('DELETE');

      service.updateClaGroupTemplate(PROJECT_UID, '11111111-1111-4111-8111-111111111111', { contactEmail: 'cla@project.example' }).subscribe();
      const template = http.expectOne(`${group}/template`);
      expect(template.request.method).toBe('PUT');
      expect(template.request.body).toEqual({ contactEmail: 'cla@project.example' });
    });

    it('counts an edit of a CLA Group as in flight until it ends, then moves the write revision on, also when it fails (#6717)', () => {
      const service = setUp();
      const group = `/api/projects/${PROJECT_UID}/easycla/cla-groups/11111111-1111-4111-8111-111111111111`;

      service
        .updateClaGroupTemplate(PROJECT_UID, '11111111-1111-4111-8111-111111111111', { contactEmail: 'cla@project.example' })
        .subscribe({ error: () => undefined });
      expect(service.claGroupWriteInFlight()).toBe(true);
      expect(service.claGroupWriteRevision()).toBe(0);

      http.expectOne(`${group}/template`).flush(null, { status: 502, statusText: 'Bad Gateway' });
      expect(service.claGroupWriteInFlight()).toBe(false);
      expect(service.claGroupWriteRevision()).toBe(1);
    });

    it('asks for a preview with a POST, so the contact email is not in the address, and reads a blob', () => {
      const service = setUp();
      const body = { templateId: 'synthetic-template', contactEmail: 'cla@project.example' };
      service.getClaGroupTemplatePreview(PROJECT_UID, 'ccla', body).subscribe();

      const request = http.expectOne(`${WIZARD_URL}/previews/ccla`);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual(body);
      expect(request.request.responseType).toBe('blob');
      request.flush(new Blob(['%PDF-synthetic']));
    });
  });
});
