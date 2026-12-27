// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { HashAwareSpyLocation } from '@shared/testing/hash-aware-spy-location';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PROJECT_ACCESS_LOOKUP } from '@lfx-one/shared/constants';
import { Project, ProjectContext } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { SsrCookieService } from 'ngx-cookie-service-ssr';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CookieRegistryService } from './cookie-registry.service';
import { FeatureFlagService } from './feature-flag.service';
import { LensService } from './lens.service';
import { PersonaService } from './persona.service';
import { ProjectContextService } from './project-context.service';
import { ProjectService } from './project.service';
import { UserService } from './user.service';

const CONTEXT: ProjectContext = { uid: 'proj-1', name: 'Project One', slug: 'project-one' };

/**
 * Minimal fixture; `stage` is what most assertions care about. `uid` defaults to the shared
 * `proj-1` but must be overridden with a fresh value in any test that also asserts on
 * `activeProjectAnnouncementDate`/`Loading`/`HasError` — `PermissionsService.getProjectSettings`
 * caches per uid (`shareReplay(1)`), so reusing `proj-1` would replay the *first* call this suite
 * ever made for that uid (in the outer `beforeEach`, against the default `{}` HTTP mock) instead of
 * hitting the test's own overridden mock.
 */
function project(stage: string, uid = 'proj-1'): Project {
  return {
    uid,
    slug: 'project-one',
    description: '',
    name: 'Project One',
    public: true,
    parent_uid: '',
    stage,
    category: '',
    funding_model: [],
    charter_url: '',
    legal_entity_type: '',
    legal_entity_name: '',
    legal_parent_uid: '',
    autojoin_enabled: false,
    formation_date: '',
    logo_url: '',
    repository_url: '',
    website_url: '',
    created_at: '',
    updated_at: '',
    mailing_list_count: 0,
  } as Project;
}

describe('ProjectContextService — Formation signals (GH-1955)', () => {
  let getProject: ReturnType<typeof vi.fn>;
  let getProjectStrict: ReturnType<typeof vi.fn>;
  let userService: UserService;
  let service: ProjectContextService;

  beforeEach(() => {
    getProject = vi.fn().mockReturnValue(of(project('Active')));
    // A refresh reads strictly; unless a test says otherwise it answers like `getProject`.
    getProjectStrict = vi.fn((slug: string, options: unknown) => (getProject as (...args: unknown[]) => unknown)(slug, false, options));

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getProject, getProjectStrict, getProjectSfid: vi.fn().mockReturnValue(of(null)) } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: LensService, useValue: { activeLens: signal('project'), menuLens: signal('project'), previewingMenuLens: signal(false) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(false), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: Router, useValue: { getCurrentNavigation: () => null, parseUrl: vi.fn(), serializeUrl: vi.fn(), url: '/' } },
        { provide: Location, useValue: { replaceState: vi.fn(), path: () => '/' } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });

    userService = TestBed.inject(UserService);
    userService.authenticated.set(true);
    service = TestBed.inject(ProjectContextService);
    service.setRouteLensKind('project');
    // `syncUrl: false` — this suite only cares about the Formation signals, not URL sync.
    service.setProject(CONTEXT, false);
    TestBed.inject(ApplicationRef).tick();
  });

  it.each([
    ['Formation - Exploratory', 'Exploratory'],
    ['Formation - Engaged', 'Engaged'],
    ['Formation - On Hold', 'On Hold'],
    ['Formation - Disengaged', 'Disengaged'],
    ['Formation - Confidential', 'Confidential'],
    ['Draft', 'Draft'],
  ])('reports isActiveProjectInFormation=true and the %s sub-stage label for stage %s', (stage, expectedLabel) => {
    getProject.mockReturnValue(of(project(stage)));
    service.setProject({ ...CONTEXT, uid: `${CONTEXT.uid}-${stage}` }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectFormationSubStage()).toBe(expectedLabel);
    expect(service.isActiveProjectInFormation()).toBe(true);
  });

  it.each(['Active', 'Archived', 'Prospect'])('reports isActiveProjectInFormation=false for stage %s', (stage) => {
    getProject.mockReturnValue(of(project(stage)));
    service.setProject({ ...CONTEXT, uid: `${CONTEXT.uid}-${stage}` }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectFormationSubStage()).toBeNull();
    expect(service.isActiveProjectInFormation()).toBe(false);
  });

  describe('a failed refresh (#7120)', () => {
    const tick = (): void => TestBed.inject(ApplicationRef).tick();

    const loadThenRefresh = (status: number): void => {
      getProject.mockReturnValue(of(project('Formation - Engaged', 'uid-refresh')));
      service.setProject({ ...CONTEXT, uid: 'uid-refresh' }, false);
      tick();
      getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      service.refreshActiveProject('uid-refresh');
      tick();
    };

    it.each([0, 500, 503])('keeps the last confirmed project and flags the refresh after a %s', (status) => {
      loadThenRefresh(status);

      expect(service.activeProject()?.uid).toBe('uid-refresh');
      expect(service.activeProjectStage()).toBe('Formation - Engaged');
      expect(service.activeProjectRefreshFailed()).toBe(true);
    });

    it.each([403, 404])('does not treat a %s as transient', (status) => {
      loadThenRefresh(status);

      expect(service.activeProject()).toBeNull();
      expect(service.activeProjectStage()).toBeNull();
      expect(service.activeProjectRefreshFailed()).toBe(false);
    });

    it('re-reads on retry and clears the flag once it succeeds', () => {
      loadThenRefresh(503);
      getProjectStrict.mockReturnValue(of(project('Formation - On Hold', 'uid-refresh')));

      service.retryActiveProjectRefresh();
      tick();

      expect(service.activeProjectStage()).toBe('Formation - On Hold');
      expect(service.activeProjectRefreshFailed()).toBe(false);
    });

    it('ignores a slow refresh that answers after the context has moved on', () => {
      getProject.mockReturnValue(of(project('Formation - Engaged', 'uid-slow')));
      service.setProject({ ...CONTEXT, uid: 'uid-slow' }, false);
      tick();
      const slow = new Subject<Project>();
      getProjectStrict.mockReturnValue(slow);
      service.refreshActiveProject('uid-slow');
      tick();

      getProject.mockReturnValue(of({ ...project('Formation - On Hold', 'uid-next'), slug: 'next' }));
      service.setProject({ uid: 'uid-next', slug: 'next', name: 'Next' }, false);
      tick();
      slow.next(project('Formation - Engaged', 'uid-slow'));

      getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      service.refreshActiveProject('uid-next');
      tick();

      expect(service.activeProject()?.uid).toBe('uid-next');
      expect(service.activeProjectRefreshFailed()).toBe(true);
    });

    it('ignores a superseded refresh of the same project', () => {
      getProject.mockReturnValue(of(project('Formation - Engaged', 'uid-twice')));
      service.setProject({ ...CONTEXT, uid: 'uid-twice' }, false);
      tick();
      const older = new Subject<Project>();
      getProjectStrict.mockReturnValue(older);
      service.refreshActiveProject('uid-twice');
      tick();

      getProjectStrict.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      service.refreshActiveProject('uid-twice');
      tick();
      older.next(project('Formation - Exploratory', 'uid-twice'));

      expect(service.activeProjectRefreshFailed()).toBe(true);
    });

    it('drops the warning once the context moves to another project', () => {
      loadThenRefresh(503);
      getProject.mockReturnValue(of({ ...project('Active', 'uid-other'), slug: 'other' }));

      service.setProject({ uid: 'uid-other', slug: 'other', name: 'Other' }, false);
      tick();

      expect(service.activeProjectRefreshFailed()).toBe(false);
      expect(service.activeProject()?.uid).toBe('uid-other');
    });
  });

  describe('refreshActiveProject (#5134)', () => {
    it('re-fetches the active project and its stage when the uid is the active context', () => {
      getProject.mockReturnValue(of(project('Formation - Engaged')));
      service.setProject({ ...CONTEXT, uid: 'refresh-me' }, false);
      TestBed.inject(ApplicationRef).tick();
      expect(service.activeProjectStage()).toBe('Formation - Engaged');

      getProject.mockReturnValue(of(project('Active')));
      service.refreshActiveProject('refresh-me');
      TestBed.inject(ApplicationRef).tick();

      expect(service.activeProjectStage()).toBe('Active');
      expect(service.isActiveProjectInFormation()).toBe(false);
    });

    it('leaves the foundation context alone when a child project was edited from the drill-down', () => {
      getProject.mockReturnValue(of(project('Formation - Engaged')));
      service.setProject({ ...CONTEXT, uid: 'foundation-context' }, false);
      TestBed.inject(ApplicationRef).tick();
      const callsBefore = getProject.mock.calls.length;

      service.refreshActiveProject('some-child-uid');
      TestBed.inject(ApplicationRef).tick();

      expect(getProject.mock.calls.length).toBe(callsBefore);
      expect(service.activeContext()?.uid).toBe('foundation-context');
    });
  });

  it('reports isActiveProjectConfidential only for the Confidential stage', () => {
    getProject.mockReturnValue(of(project('Formation - Confidential')));
    service.setProject({ ...CONTEXT, uid: 'confidential-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.isActiveProjectConfidential()).toBe(true);
    expect(service.activeProjectFormationSubStage()).toBe('Confidential');

    getProject.mockReturnValue(of(project('Formation - Engaged')));
    service.setProject({ ...CONTEXT, uid: 'engaged-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.isActiveProjectConfidential()).toBe(false);
  });

  it('resolves the announcement date via PermissionsService for a formation-stage writer', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockReturnValue(of({ announcement_date: '2026-09-01' }));
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'announce-project'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'announce-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).toHaveBeenCalledWith('/api/projects/announce-project/permissions');
    expect(service.activeProjectAnnouncementDate()).toBe('2026-09-01');
    expect(service.activeProjectAnnouncementDateLoading()).toBe(false);
    expect(service.activeProjectAnnouncementDateHasError()).toBe(false);
    expect(service.activeProjectAnnouncementDateReadable()).toBe(true);
  });

  it('resolves the announcement date for a formation-stage auditor who is not a writer', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockReturnValue(of({ announcement_date: '2026-10-01' }));
    // One PROJECT_ACCESS_LOOKUP response carries the auditor answer (#6980) — no separate probe.
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'auditor-project'), writer: false, meetingCoordinator: false, auditor: true }));
    service.setProject({ ...CONTEXT, uid: 'auditor-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(getProject).toHaveBeenCalledWith(CONTEXT.slug, false, PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalledWith(expect.anything(), false, { auditor: true });
    expect(httpGet).toHaveBeenCalledWith('/api/projects/auditor-project/permissions');
    expect(service.activeProjectAnnouncementDate()).toBe('2026-10-01');
    expect(service.activeProjectAnnouncementDateReadable()).toBe(true);
  });

  it('does not read project settings for a non-formation project (GH-2794)', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockClear();
    getProject.mockReturnValue(of({ ...project('Active', 'active-project'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'active-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).not.toHaveBeenCalled();
    expect(service.activeProjectAnnouncementDate()).toBeNull();
    expect(service.activeProjectAnnouncementDateLoading()).toBe(false);
    expect(service.activeProjectAnnouncementDateHasError()).toBe(false);
    expect(service.activeProjectAnnouncementDateReadable()).toBe(false);
  });

  it('does not read project settings for a formation-stage caller who is neither writer nor auditor (GH-2794)', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockClear();
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'visitor-project'), writer: false, meetingCoordinator: false, auditor: false }));
    service.setProject({ ...CONTEXT, uid: 'visitor-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(getProject).toHaveBeenCalledWith(CONTEXT.slug, false, PROJECT_ACCESS_LOOKUP);
    expect(getProject).not.toHaveBeenCalledWith(expect.anything(), false, { auditor: true });
    expect(httpGet).not.toHaveBeenCalled();
    expect(service.activeProjectAnnouncementDate()).toBeNull();
    expect(service.activeProjectAnnouncementDateHasError()).toBe(false);
    expect(service.activeProjectAnnouncementDateReadable()).toBe(false);
    expect(service.projectSettingsAccess()).toEqual({ uid: 'visitor-project', canRead: false });
  });

  it('does not read settings when the auditor check fails (GH-2794)', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockClear();
    // The BFF leaves auditor undefined when the check fails — unknown reads as no access.
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'failed-auditor'), writer: false, meetingCoordinator: false }));
    service.setProject({ ...CONTEXT, uid: 'failed-auditor' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).not.toHaveBeenCalled();
    expect(service.projectSettingsAccess()).toEqual({ uid: 'failed-auditor', canRead: false });
    expect(service.activeProjectAnnouncementDateReadable()).toBe(false);
    expect(service.activeProjectAnnouncementDateHasError()).toBe(false);
  });

  it('lets a writer read settings though the server leaves auditor undefined for writers', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockReturnValue(of({ announcement_date: '2026-11-01' }));
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'stale-writer'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'stale-writer' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).toHaveBeenCalledWith('/api/projects/stale-writer/permissions');
    expect(service.activeProjectAnnouncementDate()).toBe('2026-11-01');
    expect(service.projectSettingsAccess()).toEqual({ uid: 'stale-writer', canRead: true });
  });

  it('does not read settings when the project changes before its access lookup resolves', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    httpGet.mockClear();
    const pending = new Subject<Project | null>();
    getProject.mockReturnValue(pending);
    service.setProject({ ...CONTEXT, uid: 'pending-formation' }, false);
    TestBed.inject(ApplicationRef).tick();

    getProject.mockReturnValue(of(project('Active', 'active-after')));
    service.setProject({ ...CONTEXT, uid: 'active-after' }, false);
    TestBed.inject(ApplicationRef).tick();
    pending.next({ ...project('Formation - Engaged', 'pending-formation'), auditor: true });
    TestBed.inject(ApplicationRef).tick();

    expect(httpGet).not.toHaveBeenCalled();
    expect(service.activeProjectAnnouncementDateReadable()).toBe(false);
    expect(service.projectSettingsAccess()).toEqual({ uid: 'active-after', canRead: false });
  });

  it('reports the announcement-date error state independently of the Formation signals', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    httpGet.mockReturnValue(throwError(() => new Error('network error')));
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'error-project'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'error-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectAnnouncementDateHasError()).toBe(true);
    expect(service.activeProjectFormationSubStage()).toBe('Engaged');
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('does not console.error when settings answers 403 (GH-2794)', () => {
    const httpGet = TestBed.inject(HttpClient).get as ReturnType<typeof vi.fn>;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    httpGet.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, statusText: 'Forbidden' })));
    getProject.mockReturnValue(of({ ...project('Formation - Engaged', 'forbidden-project'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'forbidden-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectAnnouncementDateHasError()).toBe(true);
    expect(service.activeProjectAnnouncementDate()).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('stays false with no active project fetched when unauthenticated (LFXV2-3266 auth gate)', () => {
    userService.authenticated.set(false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.isActiveProjectInFormation()).toBe(false);
    expect(service.canWrite()).toBe(false);
  });

  it('derives canWrite from the same shared fetch as the Formation signals', () => {
    getProject.mockReturnValue(of({ ...project('Active'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'writer-project' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.canWrite()).toBe(true);
  });

  it('never emits a transient null/false while a project switch is in flight — evictOnWriteAccessLoss (vote/survey/mailing-list manage pages) takes the first canWrite=false as a permanent access loss', () => {
    getProject.mockReturnValue(of({ ...project('Active'), writer: true }));
    service.setProject({ ...CONTEXT, uid: 'p1' }, false);
    TestBed.inject(ApplicationRef).tick();
    expect(service.canWrite()).toBe(true);

    const pending = new Subject<Project | null>();
    getProject.mockReturnValue(pending);
    service.setProject({ ...CONTEXT, uid: 'p2' }, false);
    TestBed.inject(ApplicationRef).tick();

    // Still p1's value while p2's fetch is in flight — no premature false/null flip.
    expect(service.activeProject()).not.toBeNull();
    expect(service.canWrite()).toBe(true);

    pending.next({ ...project('Active'), writer: false });
    TestBed.inject(ApplicationRef).tick();
    expect(service.canWrite()).toBe(false);
  });

  it('reports the stage as unresolved until its fetch answers, so a nav gated on it can wait instead of guessing (#2754)', () => {
    const pending = new Subject<Project | null>();
    getProject.mockReturnValue(pending);
    service.setProject({ ...CONTEXT, uid: 'stage-pending' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectStageResolved()).toBe(false);
    expect(service.activeProjectStage()).toBeNull();

    pending.next(project('Formation - Engaged'));
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectStageResolved()).toBe(true);
    expect(service.activeProjectStage()).toBe('Formation - Engaged');
  });

  it("drops the previous project's stage while the next fetch is in flight — unlike activeProject, nothing takes a transient null here as an access loss", () => {
    getProject.mockReturnValue(of(project('Formation - Engaged')));
    service.setProject({ ...CONTEXT, uid: 'stage-first' }, false);
    TestBed.inject(ApplicationRef).tick();
    expect(service.activeProjectStage()).toBe('Formation - Engaged');

    const pending = new Subject<Project | null>();
    getProject.mockReturnValue(pending);
    service.setProject({ ...CONTEXT, uid: 'stage-next' }, false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectStageResolved()).toBe(false);
    expect(service.activeProjectStage()).toBeNull();
  });

  it('counts an unauthenticated session as resolved with no stage', () => {
    userService.authenticated.set(false);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProjectStageResolved()).toBe(true);
    expect(service.activeProjectStage()).toBeNull();
  });
});

/**
 * Covers the meeting-authoring gate every meeting surface reads. It is derived on the root singleton,
 * so it resolves on the SSR critical path of *every* page — which makes the number of requests it
 * costs part of the behavior, not just the answer it returns.
 */
describe('ProjectContextService — canWriteMeetings', () => {
  /** Cache keys the stub actually went out for — one entry per HTTP round trip. */
  let fetchedKeys: string[];

  const setup = (response: Partial<Project> | null, authenticated = true): ProjectContextService => {
    fetchedKeys = [];
    // Memoized per cache key, the way `ProjectService.getProject` is (one `shareReplay` entry per
    // `${slug}[:mc][:aud]` key). Without that, two gates reading the same key would look like two
    // requests here and the round-trip assertions below would measure nothing real.
    const cache = new Map<string, Observable<Partial<Project> | null>>();
    const getProject = vi.fn((slug: string, _current: boolean, options?: { meetingCoordinator?: boolean; auditor?: boolean }) => {
      const key = `${slug}${options?.meetingCoordinator ? ':mc' : ''}${options?.auditor ? ':aud' : ''}`;
      if (!cache.has(key)) {
        fetchedKeys.push(key);
        cache.set(key, of(response));
      }
      return cache.get(key)!;
    });

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getProject, getProjectSfid: vi.fn().mockReturnValue(of(null)) } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: LensService, useValue: { activeLens: signal('project'), menuLens: signal('project'), previewingMenuLens: signal(false) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(false), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: Router, useValue: { getCurrentNavigation: () => null, parseUrl: vi.fn(), serializeUrl: vi.fn(), url: '/' } },
        { provide: Location, useValue: { replaceState: vi.fn(), path: () => '/' } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });

    // The gate hangs off `activeContext` *and* the session, so the default here is a resolved one —
    // an unauthenticated fixture would measure the gate's closed branch, not its answer. The two tests
    // at the bottom pass `false` deliberately to measure exactly that.
    TestBed.inject(UserService).authenticated.set(authenticated);

    const service = TestBed.inject(ProjectContextService);
    service.setRouteLensKind('project');
    // `syncUrl: false` — the URL sync is the Router's business and not what these assert.
    service.setProject(CONTEXT, false);
    TestBed.inject(ApplicationRef).tick();

    return service;
  };

  it('grants a project writer from the one shared access lookup', () => {
    const service = setup({ writer: true });

    expect(service.canWriteMeetings()).toBe(true);
    // One PROJECT_ACCESS_LOOKUP key (#6980): the server skips the coordinator check for writers, so
    // a writer pays nothing for asking.
    expect(fetchedKeys).toEqual([`${CONTEXT.slug}:mc:aud`]);
  });

  it('grants a non-writer who holds the coordinator role, from the same single lookup', () => {
    const service = setup({ writer: false, meetingCoordinator: true, auditor: false });

    expect(service.canWriteMeetings()).toBe(true);
    expect(fetchedKeys).toEqual([`${CONTEXT.slug}:mc:aud`]);
  });

  it('refuses a non-writer who holds neither role', () => {
    const service = setup({ writer: false, meetingCoordinator: false, auditor: false });

    expect(service.canWriteMeetings()).toBe(false);
    expect(fetchedKeys).toEqual([`${CONTEXT.slug}:mc:aud`]);
  });

  // The coordinator check returns `undefined` rather than `false` when the FGA call itself failed, so
  // "unknown" must not read as a grant.
  it('refuses when the coordinator check could not be resolved', () => {
    const service = setup({ writer: false, auditor: false });

    expect(service.canWriteMeetings()).toBe(false);
  });

  it('refuses when the project could not be fetched at all', () => {
    const service = setup(null);

    expect(service.canWriteMeetings()).toBe(false);
  });

  it('shares the one access lookup with the writer-only gate and settings access', () => {
    const service = setup({ uid: CONTEXT.uid, writer: true });

    expect(service.canWrite()).toBe(true);
    expect(service.canWriteMeetings()).toBe(true);
    expect(service.projectSettingsAccess()).toEqual({ uid: CONTEXT.uid, canRead: true });
    // Every gate reads the same cache key, which `projectQueryParamGuard` has already populated on
    // every navigation — so between them they add nothing.
    expect(fetchedKeys).toEqual([`${CONTEXT.slug}:mc:aud`]);
  });

  // `/api/projects/:slug` is session-authenticated, so with no session it answers 401 and the gate
  // lands on `false` through its `catchError` — after paying for the round trip on the SSR critical
  // path. The two sibling gates on this service already skip it for exactly that reason.
  it('asks for nothing while the session is unresolved', () => {
    const service = setup({ writer: true }, false);

    expect(service.canWriteMeetings()).toBe(false);
    expect(fetchedKeys).toEqual([]);
  });

  // The half a `catchError` could never cover. Derived from the context alone, the gate resolved once
  // per navigation and never again — so a session that settled after the context left every meeting
  // surface reading a `false` computed before there was anyone to compute it for.
  it('re-resolves once the session lands, rather than staying closed', () => {
    const service = setup({ writer: true }, false);
    expect(service.canWriteMeetings()).toBe(false);

    TestBed.inject(UserService).authenticated.set(true);
    TestBed.inject(ApplicationRef).tick();

    expect(service.canWriteMeetings()).toBe(true);
  });
});

/**
 * The reason the answer is published paired with the project it answers for, rather than left to be
 * recomposed against `activeContextUid()` at the point of use. A consumer watching for *lost* access
 * — the meeting composer, which closes itself on one — has to tell a revoked grant apart from the
 * context simply moving to another project, and can only do that if the uid and the verdict move
 * together.
 */
describe('ProjectContextService — meetingWriteAccess pairing', () => {
  const OTHER: ProjectContext = { uid: 'proj-2', name: 'Project Two', slug: 'project-two' };

  /**
   * One subject per project, so each project's answer lands exactly when the test says it does.
   * `meetingWriteAccessFor` asks once, with `PROJECT_ACCESS_LOOKUP` (#6980), so one reply carries
   * both the writer and the coordinator answer.
   */
  const answers = new Map<string, Subject<Partial<Project> | null>>();

  const answerFor = (slug: string): Subject<Partial<Project> | null> => {
    if (!answers.has(slug)) {
      answers.set(slug, new Subject<Partial<Project> | null>());
    }
    return answers.get(slug)!;
  };

  const setup = (): ProjectContextService => {
    answers.clear();
    const getProject = vi.fn((slug: string) => answerFor(slug).asObservable());

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getProject, getProjectSfid: vi.fn().mockReturnValue(of(null)) } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: LensService, useValue: { activeLens: signal('project'), menuLens: signal('project'), previewingMenuLens: signal(false) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(false), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: Router, useValue: { getCurrentNavigation: () => null, parseUrl: vi.fn(), serializeUrl: vi.fn(), url: '/' } },
        { provide: Location, useValue: { replaceState: vi.fn(), path: () => '/' } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });

    TestBed.inject(UserService).authenticated.set(true);
    const service = TestBed.inject(ProjectContextService);
    service.setRouteLensKind('project');
    return service;
  };

  it('never pairs a project uid with another project\u2019s answer', () => {
    const service = setup();

    // `toObservable` publishes from an effect, so the pipeline is not subscribed to the probe until
    // the first flush. Emitting before that tick would drop the answer on the floor.
    service.setProject(CONTEXT, false);
    TestBed.inject(ApplicationRef).tick();
    answerFor(CONTEXT.slug).next({ writer: true });
    TestBed.inject(ApplicationRef).tick();
    expect(service.meetingWriteAccess()).toEqual({ contextUid: CONTEXT.uid, canWrite: true });

    // Move the context. `activeContextUid()` follows immediately; the new project's answer is still
    // a round trip away. Composed from those two, this instant reads as "proj-2, and you may write
    // it" — an answer nobody gave — and the next instant as a revocation on proj-2.
    service.setProject(OTHER, false);
    TestBed.inject(ApplicationRef).tick();
    expect(service.activeContextUid()).toBe(OTHER.uid);
    expect(service.meetingWriteAccess()).toEqual({ contextUid: CONTEXT.uid, canWrite: true });

    // Not a writer and not a coordinator: the one access lookup answers both before the verdict lands.
    answerFor(OTHER.slug).next({ writer: false, meetingCoordinator: false });
    TestBed.inject(ApplicationRef).tick();
    expect(service.meetingWriteAccess()).toEqual({ contextUid: OTHER.uid, canWrite: false });
  });
});

/**
 * The selector of a lens the mobile drawer only previews (#4208) shows that lens's slot, while `activeContext` — what
 * the page underneath acts on — stays on the slot its route and lens resolve to.
 */
describe('ProjectContextService — menuContext', () => {
  const FOUNDATION: ProjectContext = { uid: 'found-1', name: 'Foundation One', slug: 'foundation-one' };

  const setup = (activeLens: 'me' | 'foundation' | 'project' | 'org', menuLens: 'me' | 'foundation' | 'project' | 'org') => {
    const active = signal(activeLens);
    const menu = signal(menuLens);
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectService, useValue: { getProject: vi.fn().mockReturnValue(of(null)), getProjectSfid: vi.fn().mockReturnValue(of(null)) } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: LensService, useValue: { activeLens: active, menuLens: menu, previewingMenuLens: signal(activeLens !== menuLens) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(false), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: Router, useValue: { getCurrentNavigation: () => null, parseUrl: vi.fn(), serializeUrl: vi.fn(), url: '/' } },
        { provide: Location, useValue: { replaceState: vi.fn(), path: () => '/' } },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    const service = TestBed.inject(ProjectContextService);
    service.setProject(CONTEXT, false);
    service.setFoundation(FOUNDATION, false);
    return service;
  };

  it('follows activeContext when nothing is previewed', () => {
    const service = setup('foundation', 'foundation');
    service.setRouteLensKind('foundation');

    expect(service.menuContext()).toEqual(FOUNDATION);
    expect(service.activeContext()).toEqual(FOUNDATION);
  });

  it("shows the previewed lens's slot while the page's route keeps its own", () => {
    const service = setup('foundation', 'project');
    service.setRouteLensKind('foundation');

    expect(service.menuContext()).toEqual(CONTEXT);
    expect(service.activeContext()).toEqual(FOUNDATION);
  });

  it("shapes the previewed menu by the previewed context's project, not the page's", () => {
    const service = setup('foundation', 'project');
    service.setRouteLensKind('foundation');
    const getProject = TestBed.inject(ProjectService).getProject as ReturnType<typeof vi.fn>;
    getProject.mockImplementation((slug: string) =>
      of(slug === CONTEXT.slug ? { ...project('Formation - Exploratory'), writer: true } : { ...project('Active'), writer: false })
    );
    TestBed.inject(UserService).authenticated.set(true);
    TestBed.inject(ApplicationRef).tick();

    expect(service.menuProjectStage()).toBe('Formation - Exploratory');
    expect(service.menuProjectStageResolved()).toBe(true);
    expect(service.menuCanWrite()).toBe(true);
    expect(service.activeProjectStage()).toBe('Active');
    expect(service.canWrite()).toBe(false);
    // menuProject is the previewed context's record, not the page's.
    expect(service.menuProject()?.stage).toBe('Formation - Exploratory');
    expect(service.activeProject()?.stage).toBe('Active');
  });

  it('menuProject is the active project when nothing is previewed', () => {
    const service = setup('project', 'project');
    service.setRouteLensKind('project');
    const getProject = TestBed.inject(ProjectService).getProject as ReturnType<typeof vi.fn>;
    getProject.mockReturnValue(of(project('Active')));
    TestBed.inject(UserService).authenticated.set(true);
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeProject()?.stage).toBe('Active');
    expect(service.menuProject()).toBe(service.activeProject());
  });

  it("shows the previewed Foundation lens's slot from a Me page", () => {
    const service = setup('me', 'foundation');

    expect(service.menuContext()).toEqual(FOUNDATION);
    expect(service.activeContext()).toEqual(CONTEXT);
  });
});

/**
 * `?project=` is written with `replaceState`, and so are other parameters on the same page — the
 * campaigns page keeps its event URL in `?event=` (#4756). The router never sees a `replaceState`,
 * so the sync must rebuild from the LIVE address, or it drops (or reverts) those parameters.
 * A real router and `HashAwareSpyLocation` stand in for the address bar.
 */
describe('ProjectContextService — project query param sync', () => {
  const foundationA = { uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' } as ProjectContext;
  const foundationB = { uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' } as ProjectContext;
  let location: HashAwareSpyLocation;
  let service: ProjectContextService;

  function param(name: string): string | null {
    return new URL(location.path(), 'https://app.example').searchParams.get(name);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Location, useClass: HashAwareSpyLocation },
        { provide: ProjectService, useValue: { getProject: vi.fn().mockReturnValue(of(null)), getProjectSfid: vi.fn().mockReturnValue(of(null)) } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: LensService, useValue: { activeLens: signal('foundation'), menuLens: signal('foundation'), previewingMenuLens: signal(false) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(false), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: HttpClient, useValue: { get: vi.fn().mockReturnValue(of({})), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    location = TestBed.inject(Location) as HashAwareSpyLocation;
    service = TestBed.inject(ProjectContextService);
    service.setRouteLensKind('foundation');
  });

  it('keeps a parameter another replaceState wrote when the foundation changes', () => {
    location.replaceState('/campaigns?project=foundation-a&event=https%3A%2F%2Fevents.example.com%2Fkubecon');

    service.setFoundation(foundationB);

    expect(param('project')).toBe('foundation-b');
    expect(param('event')).toBe('https://events.example.com/kubecon');
    expect(location.path()).toContain('/campaigns');
  });

  it('keeps the #fragment of the live address', () => {
    location.replaceState('/campaigns?project=foundation-a#implementation');

    service.setFoundation(foundationB);

    expect(location.path(true)).toBe('/campaigns?project=foundation-b#implementation');
  });

  it('keeps the live value, not a stale one, when the active foundation is re-selected', () => {
    service.setFoundation(foundationA, false);
    location.replaceState('/campaigns?project=foundation-a&event=https%3A%2F%2Fevents.example.com%2Fnewer');

    service.setFoundation(foundationA);

    expect(param('project')).toBe('foundation-a');
    expect(param('event')).toBe('https://events.example.com/newer');
  });
});

describe('ProjectContextService — marketing-only foundation seed (#6980)', () => {
  const foundation = {
    uid: 'tlf-uid',
    slug: 'tlf',
    name: 'The Linux Foundation',
    logo_url: '',
    stage: 'Active',
    writer: false,
    meetingCoordinator: false,
    auditor: false,
  } as unknown as Project;

  it('reuses the seed lookup for activeProject, so the seeded foundation costs one project read', () => {
    const httpGet = vi.fn((url: string) => (url === '/api/projects/tlf' ? of(foundation) : of({})));
    TestBed.configureTestingModule({
      providers: [
        // The real ProjectService cache, so the seed → activeProject reuse is what the assertion measures.
        { provide: HttpClient, useValue: { get: httpGet, post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } },
        { provide: SsrCookieService, useValue: { get: vi.fn(), set: vi.fn(), delete: vi.fn() } },
        { provide: CookieRegistryService, useValue: { registerCookie: vi.fn(), unregisterCookie: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(true) } },
        { provide: LensService, useValue: { activeLens: signal('foundation'), menuLens: signal('foundation'), previewingMenuLens: signal(false) } },
        {
          provide: PersonaService,
          useValue: { isMarketingAuditor: signal(true), isCampaignManager: signal(false), marketingGrantSlug: signal(null), currentPersona: signal(null) },
        },
        { provide: Router, useValue: { getCurrentNavigation: () => null, parseUrl: vi.fn(), serializeUrl: vi.fn(), url: '/' } },
        { provide: Location, useValue: { replaceState: vi.fn(), path: () => '/' } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    TestBed.inject(UserService).authenticated.set(true);
    const service = TestBed.inject(ProjectContextService);
    TestBed.inject(ApplicationRef).tick();
    TestBed.inject(ApplicationRef).tick();

    expect(service.activeContext()?.slug).toBe('tlf');
    expect(service.activeProject()).toEqual(foundation);
    expect(httpGet.mock.calls.filter(([url]) => url === '/api/projects/tlf')).toHaveLength(1);
  });
});
