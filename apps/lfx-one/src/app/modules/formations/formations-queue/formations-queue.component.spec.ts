// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectService } from '@services/project.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { ProjectContextService } from '@services/project-context.service';
import { createEmptyFormationsQueueResponse } from '@lfx-one/shared/constants';
import { emptyPipelineCounts } from '@lfx-one/shared/utils';
import type { FormationsQueueResponse, ProjectApplication, ProjectContext } from '@lfx-one/shared/interfaces';
import { map, Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { FormationsQueueComponent } from './formations-queue.component';

describe('FormationsQueueComponent — foundation scoping (GH-2367)', () => {
  let fixture: ComponentFixture<FormationsQueueComponent>;
  let getFormationsQueue: ReturnType<typeof vi.fn>;
  let selectedFoundation: ReturnType<typeof signal<ProjectContext | null>>;

  const render = async (): Promise<void> => {
    TestBed.resetTestingModule();
    getFormationsQueue = vi.fn(() => of(createEmptyFormationsQueueResponse()));
    selectedFoundation = signal<ProjectContext | null>(null);

    await TestBed.configureTestingModule({
      imports: [FormationsQueueComponent],
      providers: [
        provideRouter([{ path: 'foundation/overview', children: [] }]),
        { provide: FormationService, useValue: { getFormationsQueue } },
        { provide: ProjectContextService, useValue: { selectedFoundation } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of({ isFormationTeam: false, isLfStaff: false }) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FormationsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('fetches root-scoped (no foundation_uid) when no foundation is selected', async () => {
    await render();

    expect(getFormationsQueue).toHaveBeenCalledWith(undefined, '', undefined);
  });

  // #5619: the formation team's stage name is "Draft", never "Prospect".
  it('words the Formations tab subtitle with Draft, rooted and foundation-scoped', async () => {
    await render();
    expect(fixture.componentInstance['subtitle']()).toBe('Every foundation, project, and child project between Draft and Active.');

    selectedFoundation.set({ uid: 'aaif-uid-1', name: 'AAIF', slug: 'aaif' } as ProjectContext);
    fixture.detectChanges();
    expect(fixture.componentInstance['subtitle']()).toBe("AAIF's formations between Draft and Active.");
  });

  it('forwards the selected foundation uid once a foundation is chosen', async () => {
    await render();

    selectedFoundation.set({ uid: 'aaif-uid-1', name: 'AAIF', slug: 'aaif' } as ProjectContext);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getFormationsQueue).toHaveBeenLastCalledWith(undefined, '', 'aaif-uid-1');
  });

  it('drops the foundation_uid param again once the selection is cleared', async () => {
    await render();

    selectedFoundation.set({ uid: 'aaif-uid-1', name: 'AAIF', slug: 'aaif' } as ProjectContext);
    fixture.detectChanges();
    await fixture.whenStable();

    selectedFoundation.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getFormationsQueue).toHaveBeenLastCalledWith(undefined, '', undefined);
  });
});

describe('FormationsQueueComponent — no checklist health tiles (#7028)', () => {
  const render = async (response: FormationsQueueResponse): Promise<ComponentFixture<FormationsQueueComponent>> => {
    TestBed.resetTestingModule();

    await TestBed.configureTestingModule({
      imports: [FormationsQueueComponent],
      providers: [
        provideRouter([{ path: 'foundation/overview', children: [] }]),
        { provide: FormationService, useValue: { getFormationsQueue: vi.fn(() => of(response)) } },
        { provide: ProjectContextService, useValue: { selectedFoundation: signal<ProjectContext | null>(null) } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of({ isFormationTeam: false, isLfStaff: false }) } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(FormationsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('renders no stat tiles, and no checklist, progress or blocking wording, on the formations list', async () => {
    const fixture = await render({
      rows: [],
      tiles: { total: 5, foundations: 2, projects: 3, exploratory: 1, engaged: 3, on_hold: 1, unmapped: 0, ready: 2, blocked: 1, blocked_items: 3 },
    });

    expect(fixture.nativeElement.querySelector('[data-testid^="stat-card-"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toMatch(/checklist|\d+ of \d+|blocking|blocked|ready to activate/i);
    // The stage pills still carry the server counts.
    expect(fixture.nativeElement.querySelector('[data-testid="filter-pill-all"]')?.textContent?.trim()).toBe('All (5)');
  });
});

function buildApplication(overrides: Partial<ProjectApplication> = {}): ProjectApplication {
  return {
    uid: 'a',
    state: 'submitted',
    revision: 1,
    submitter_username: 'jdoe',
    submitter_name: 'Jane Doe',
    submitter_email: 'jane@example.org',
    target_parent_uid: null,
    application: { project_name: 'Alpha' },
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-01T00:00:00Z',
    ...overrides,
  };
}

describe('FormationsQueueComponent — Project proposals tab (#3037)', () => {
  let getFormationsQueue: ReturnType<typeof vi.fn>;
  let getFormationPipeline: ReturnType<typeof vi.fn>;
  let getApplications: ReturnType<typeof vi.spyOn>;
  let applicationService: ProjectApplicationService;

  const render = async (options: {
    slug: string | null;
    isFormationTeam: boolean | Observable<boolean>;
    isLfStaff?: boolean;
    tab?: string;
    queue?: ProjectApplication[] | Observable<ProjectApplication[]>;
  }): Promise<ComponentFixture<FormationsQueueComponent>> => {
    TestBed.resetTestingModule();
    getFormationsQueue = vi.fn(() => of(createEmptyFormationsQueueResponse()));
    getFormationPipeline = vi.fn(() => of({ rows: [], counts: emptyPipelineCounts(), viewer: 'formation_team' as const }));
    await TestBed.configureTestingModule({
      imports: [FormationsQueueComponent],
      providers: [
        provideRouter([{ path: 'foundation/overview', children: [] }]),
        { provide: FormationService, useValue: { getFormationsQueue, getFormationPipeline } },
        {
          provide: ProjectContextService,
          useValue: {
            selectedFoundation: signal<ProjectContext | null>(
              options.slug ? ({ uid: 'f-uid', name: 'Foundation', slug: options.slug } as ProjectContext) : null
            ),
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(convertToParamMap(options.tab ? { tab: options.tab } : {})),
            snapshot: { queryParamMap: convertToParamMap(options.tab ? { tab: options.tab } : {}) },
          },
        },
        { provide: ProjectService, useValue: { searchProjects: () => of([]) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        ConfirmationService,
        DialogService,
      ],
    }).compileComponents();

    applicationService = TestBed.inject(ProjectApplicationService);
    const isFormationTeam$ = typeof options.isFormationTeam === 'boolean' ? of(options.isFormationTeam) : options.isFormationTeam;
    vi.spyOn(applicationService, 'getAccessState').mockReturnValue(
      isFormationTeam$.pipe(map((isFormationTeam) => ({ isFormationTeam, isLfStaff: options.isLfStaff === true })))
    );
    const queue = options.queue ?? [];
    getApplications = vi.spyOn(applicationService, 'getApplications').mockReturnValue(Array.isArray(queue) ? of(queue) : queue);

    const fixture = TestBed.createComponent(FormationsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const query = (fixture: ComponentFixture<FormationsQueueComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('offers the tab on The Linux Foundation to a formation-team member', async () => {
    const fixture = await render({ slug: 'tlf', isFormationTeam: true });
    expect(query(fixture, 'formations-queue-page-tabs-proposals')).not.toBeNull();
    expect(query(fixture, 'formations-queue-proposals')).toBeNull();
  });

  it('renders the staff queue for ?tab=proposals and skips the formations read', async () => {
    const fixture = await render({ slug: 'tlf', isFormationTeam: true, tab: 'proposals' });
    expect(getFormationsQueue).not.toHaveBeenCalled();
    expect(query(fixture, 'formations-queue-proposals')).not.toBeNull();
    expect(query(fixture, 'project-applications-staff')).not.toBeNull();
  });

  it('holds the formations read on a cold ?tab=proposals load until the access check answers', async () => {
    const access = new Subject<boolean>();
    const fixture = await render({ slug: 'tlf', isFormationTeam: access.asObservable(), tab: 'proposals' });
    expect(getFormationsQueue).not.toHaveBeenCalled();

    // Not on the formation team: the proposals tab isn't available, so the formations list loads now.
    access.next(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(getFormationsQueue).toHaveBeenCalledTimes(1);
  });

  it('keeps the formations read skipped once access confirms a formation-team member', async () => {
    const access = new Subject<boolean>();
    const fixture = await render({ slug: 'tlf', isFormationTeam: access.asObservable(), tab: 'proposals' });
    access.next(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(getFormationsQueue).not.toHaveBeenCalled();
  });

  it('hides the tab from a caller outside the formation team, even with ?tab=proposals', async () => {
    const fixture = await render({ slug: 'tlf', isFormationTeam: false, tab: 'proposals' });
    expect(query(fixture, 'formations-queue-page-tabs')).toBeNull();
    expect(query(fixture, 'formations-queue-proposals')).toBeNull();
  });

  describe('pending count (#5229)', () => {
    const queue = [
      buildApplication({ uid: 'a' }),
      buildApplication({ uid: 'b' }),
      buildApplication({ uid: 'c' }),
      buildApplication({ uid: 'd', state: 'denied' }),
      buildApplication({ uid: 'e', state: 'withdrawn' }),
    ];
    const tab = (fixture: ComponentFixture<FormationsQueueComponent>): HTMLElement => query(fixture, 'formations-queue-page-tabs-proposals') as HTMLElement;
    const count = (fixture: ComponentFixture<FormationsQueueComponent>): string | null =>
      query(fixture, 'formations-queue-page-tabs-proposals-count')?.textContent?.trim() ?? null;

    it('shows only the submitted proposals as the count, with an accessible name that includes it', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, queue });
      expect(count(fixture)).toBe('3');
      expect(tab(fixture).textContent).toContain('Project proposals');
      expect(tab(fixture).getAttribute('aria-label')).toBe('Project proposals, 3 awaiting review');
    });

    it('shows no number for zero pending proposals', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, queue: [buildApplication({ state: 'denied' })] });
      expect(count(fixture)).toBeNull();
      expect(tab(fixture).getAttribute('aria-label')).toBeNull();
    });

    it('shows no number while the read is pending', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, queue: new Subject<ProjectApplication[]>() });
      expect(count(fixture)).toBeNull();
    });

    it('shows no number, never (0), when the read fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, queue: throwError(() => new Error('boom')) });
      expect(count(fixture)).toBeNull();
      expect(tab(fixture).textContent).not.toContain('0');
    });

    it('drops the count as soon as an accept, deny or withdraw lands, without a refetch', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, queue });
      const reads = getApplications.mock.calls.length;
      applicationService.recordWrite('staff', buildApplication({ uid: 'a', state: 'denied', revision: 2 }));
      fixture.detectChanges();
      expect(count(fixture)).toBe('2');
      expect(getApplications.mock.calls.length).toBe(reads);
    });

    it('makes no queue request for a non-team member or a non-LF foundation', async () => {
      await render({ slug: 'tlf', isFormationTeam: false, queue });
      expect(getApplications).not.toHaveBeenCalled();
      await render({ slug: 'cncf', isFormationTeam: true, queue });
      expect(getApplications).not.toHaveBeenCalled();
    });

    it('makes exactly one queue request with the panel open and the count shown', async () => {
      // An in-flight read, as over HTTP: the page's refresh and the panel's must join it rather than add a second.
      const inFlight = new Subject<ProjectApplication[]>();
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, tab: 'proposals', queue: inFlight });
      expect(query(fixture, 'formations-queue-proposals')).not.toBeNull();
      expect(getApplications).toHaveBeenCalledTimes(1);

      inFlight.next(queue);
      inFlight.complete();
      fixture.detectChanges();
      expect(count(fixture)).toBe('3');
      expect(getApplications).toHaveBeenCalledTimes(1);
    });
  });

  describe('Pipeline tab (#5475)', () => {
    it('is the default tab for a formation-team member on The Linux Foundation, first in the bar, beside Project proposals only', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true });
      expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
      expect(query(fixture, 'formations-queue-page-tabs-pipeline')?.getAttribute('aria-selected')).toBe('true');
      expect(
        query(fixture, 'formations-queue-page-tabs-pipeline')?.compareDocumentPosition(query(fixture, 'formations-queue-page-tabs-proposals') as Node)
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      // The older Formations tab is retired (#7028): Pipeline and Project proposals are the whole bar.
      expect(query(fixture, 'formations-queue-page-tabs-formations')).toBeNull();
      const tabIds = Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="formations-queue-page-tabs-"][role="tab"]')).map((tab) =>
        (tab as HTMLElement).getAttribute('data-testid')
      );
      expect(tabIds).toEqual(['formations-queue-page-tabs-pipeline', 'formations-queue-page-tabs-proposals']);
      expect(getFormationPipeline).toHaveBeenCalled();
    });

    it('makes no formations read while Pipeline shows, and holds it until access answers on a bare link', async () => {
      const access = new Subject<boolean>();
      const fixture = await render({ slug: 'tlf', isFormationTeam: access.asObservable() });
      expect(getFormationsQueue).not.toHaveBeenCalled();
      access.next(true);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(getFormationsQueue).not.toHaveBeenCalled();
    });

    it('fires the Formations read and shows no empty state while access is pending, once access answers no', async () => {
      const access = new Subject<boolean>();
      const fixture = await render({ slug: 'tlf', isFormationTeam: access.asObservable() });
      expect(getFormationsQueue).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).not.toContain('No formations yet');

      access.next(false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(getFormationsQueue).toHaveBeenCalledTimes(1);
      expect(query(fixture, 'formations-queue-pipeline')).toBeNull();
    });

    it('fires the Formations read when the access check errors (it fails closed to no)', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: of(false) });
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const real = TestBed.inject(ProjectApplicationService);
      vi.mocked(real.getAccessState).mockRestore();
      const http = TestBed.inject(HttpTestingController);
      const failing = TestBed.createComponent(FormationsQueueComponent);
      getFormationsQueue.mockClear();
      failing.detectChanges();
      http.match((request) => request.url.endsWith('/access')).forEach((request) => request.flush('boom', { status: 500, statusText: 'Server Error' }));
      failing.detectChanges();
      await failing.whenStable();
      failing.detectChanges();

      expect(getFormationsQueue).toHaveBeenCalledTimes(1);
      expect(query(failing, 'formations-queue-pipeline')).toBeNull();
      expect(fixture).toBeTruthy();
    });

    it('drops the Pipeline filter params when switching to another tab, and keeps the Pipeline tab param-free (#5619)', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, tab: 'pipeline' });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      fixture.componentInstance['onPageTabChange']('proposals');
      expect(navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({
          queryParams: { tab: 'proposals', stage: null, foundation: null, type: null, q: null, sort: null, dir: null, tat: null, tech: null, ind: null },
        })
      );

      fixture.componentInstance['onPageTabChange']('pipeline');
      expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab: null } }));
    });

    it('opens ?tab=pipeline directly', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, tab: 'pipeline' });
      expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
    });

    it('lands on Pipeline for the retired ?tab=formations link', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: true, tab: 'formations' });
      expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
      expect(getFormationsQueue).not.toHaveBeenCalled();
      expect(getFormationPipeline).toHaveBeenCalled();
    });

    it('leaves the page unchanged for a non-team member, even with ?tab=pipeline', async () => {
      const fixture = await render({ slug: 'tlf', isFormationTeam: false, tab: 'pipeline' });
      expect(query(fixture, 'formations-queue-pipeline')).toBeNull();
      expect(query(fixture, 'formations-queue-page-tabs-pipeline')).toBeNull();
      expect(getFormationPipeline).not.toHaveBeenCalled();
      expect(getFormationsQueue).toHaveBeenCalled();
    });

    describe('viewers without Pipeline access are sent to the foundation overview (#7028)', () => {
      const redirectsTo = (navigate: { mock: { calls: unknown[][] } }): boolean =>
        navigate.mock.calls.some((call) => Array.isArray(call[0]) && call[0][0] === '/foundation/overview');

      it('redirects an auditor who is neither formation team nor LF staff', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: false });
          expect(redirectsTo(navigate)).toBe(true);
        } finally {
          navigate.mockRestore();
        }
      });

      it('redirects when the selected foundation is not The Linux Foundation, even for the formation team', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'cncf', isFormationTeam: true });
          expect(redirectsTo(navigate)).toBe(true);
        } finally {
          navigate.mockRestore();
        }
      });

      it('names the selected foundation in the redirect, so a stale Router ?project= cannot send the viewer back', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'cncf', isFormationTeam: true });
          expect(navigate).toHaveBeenCalledWith(
            ['/foundation/overview'],
            expect.objectContaining({ queryParams: expect.objectContaining({ project: 'cncf', tab: null }), replaceUrl: true })
          );
        } finally {
          navigate.mockRestore();
        }
      });

      it('makes one navigation, not a competing ?tab= cleanup, when a retired ?tab=formations link also needs the redirect', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'cncf', isFormationTeam: true, tab: 'formations' });
          expect(redirectsTo(navigate)).toBe(true);
          expect(navigate).not.toHaveBeenCalledWith([], expect.anything());
        } finally {
          navigate.mockRestore();
        }
      });

      it('does not redirect the formation team or LF staff on The Linux Foundation, nor before the foundation is known', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'tlf', isFormationTeam: true });
          await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true });
          await render({ slug: null, isFormationTeam: false });
          expect(redirectsTo(navigate)).toBe(false);
        } finally {
          navigate.mockRestore();
        }
      });
    });

    describe('LF staff outside the formation team (#5544)', () => {
      it('shows the Pipeline tab by default, with no Formations tab and no Project proposals tab', async () => {
        const fixture = await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true });
        expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
        expect(query(fixture, 'formations-queue-page-tabs-pipeline')?.getAttribute('aria-selected')).toBe('true');
        expect(query(fixture, 'formations-queue-page-tabs-formations')).toBeNull();
        expect(query(fixture, 'formations-queue-page-tabs-proposals')).toBeNull();
        expect(getFormationPipeline).toHaveBeenCalled();
      });

      it("lands on Pipeline for ?tab=proposals, which stays the formation team's, and reads no staff queue", async () => {
        const fixture = await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true, tab: 'proposals' });
        expect(query(fixture, 'formations-queue-proposals')).toBeNull();
        expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
        expect(getApplications).not.toHaveBeenCalled();
      });

      it('rewrites an ignored ?tab=proposals to the Pipeline tab in the address bar, replacing the history entry', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true, tab: 'proposals' });
          expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true }));
        } finally {
          navigate.mockRestore();
        }
      });

      it('leaves the address alone for the formation team on ?tab=proposals, and for staff on the default tab', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'tlf', isFormationTeam: true, isLfStaff: true, tab: 'proposals' });
          await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true });
          expect(navigate).not.toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: null } }));
        } finally {
          navigate.mockRestore();
        }
      });

      it('strips the retired ?tab=formations from the address bar, replacing the history entry', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true, tab: 'formations' });
          expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true }));
        } finally {
          navigate.mockRestore();
        }
      });

      it('lands on Pipeline for the retired ?tab=formations link', async () => {
        const fixture = await render({ slug: 'tlf', isFormationTeam: false, isLfStaff: true, tab: 'formations' });
        expect(query(fixture, 'formations-queue-pipeline')).not.toBeNull();
        expect(getFormationsQueue).not.toHaveBeenCalled();
      });

      it('leaves any other foundation unchanged', async () => {
        const fixture = await render({ slug: 'cncf', isFormationTeam: false, isLfStaff: true });
        expect(query(fixture, 'formations-queue-pipeline')).toBeNull();
        expect(query(fixture, 'formations-queue-page-tabs-pipeline')).toBeNull();
      });

      it('keeps both tabs for a formation-team member who is also staff', async () => {
        const fixture = await render({ slug: 'tlf', isFormationTeam: true, isLfStaff: true });
        expect(query(fixture, 'formations-queue-page-tabs-proposals')).not.toBeNull();
      });
    });

    it('leaves the page unchanged on any other foundation', async () => {
      const fixture = await render({ slug: 'cncf', isFormationTeam: true });
      expect(query(fixture, 'formations-queue-pipeline')).toBeNull();
      expect(getFormationPipeline).not.toHaveBeenCalled();
    });
  });

  it('hides the tab on any other foundation', async () => {
    const fixture = await render({ slug: 'cncf', isFormationTeam: true, tab: 'proposals' });
    expect(query(fixture, 'formations-queue-page-tabs')).toBeNull();
    expect(query(fixture, 'formations-queue-proposals')).toBeNull();
  });
});

describe('FormationsQueueComponent — "Propose a project" button (#5187)', () => {
  let fixture: ComponentFixture<FormationsQueueComponent>;
  let selectedFoundation: ReturnType<typeof signal<ProjectContext | null>>;

  const render = async (foundation: ProjectContext | null): Promise<void> => {
    TestBed.resetTestingModule();
    selectedFoundation = signal<ProjectContext | null>(foundation);
    await TestBed.configureTestingModule({
      imports: [FormationsQueueComponent],
      providers: [
        provideRouter([{ path: 'foundation/overview', children: [] }]),
        { provide: FormationService, useValue: { getFormationsQueue: vi.fn(() => of(createEmptyFormationsQueueResponse())) } },
        { provide: ProjectContextService, useValue: { selectedFoundation } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of({ isFormationTeam: false, isLfStaff: false }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const button = (): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="formations-queue-propose-project"]');
  const href = (): string | null => button()?.querySelector('a')?.getAttribute('href') ?? null;

  it('links to the propose form with the selected foundation as the parent', async () => {
    await render({ uid: 'aaif-uid-1', name: 'Agentic AI Foundation', slug: 'aaif' } as ProjectContext);

    expect(button()?.textContent).toContain('Propose a project');
    expect(href()).toBe('/formations/propose?parent=aaif-uid-1');
  });

  it('is offered on The Linux Foundation root too, without exposing the proposals tab to a non-team viewer', async () => {
    await render({ uid: 'tlf-uid-1', name: 'The Linux Foundation', slug: 'tlf' } as ProjectContext);

    expect(href()).toBe('/formations/propose?parent=tlf-uid-1');
    expect((fixture.nativeElement as HTMLElement).querySelector('lfx-formation-page-tabs')).toBeNull();
  });

  it('follows the selection, and is hidden until a foundation is selected', async () => {
    await render(null);
    expect(button()).toBeNull();

    selectedFoundation.set({ uid: 'aaif-uid-1', name: 'Agentic AI Foundation', slug: 'aaif' } as ProjectContext);
    fixture.detectChanges();
    expect(href()).toBe('/formations/propose?parent=aaif-uid-1');
  });
});
