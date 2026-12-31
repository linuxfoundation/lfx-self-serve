// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { FORMATION_ENABLED_FLAG } from '@lfx-one/shared/constants';
import { PendingActionItem, ProjectContext, ProjectSettings } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { PendingActionsService } from '@services/pending-actions.service';
import { catchError, map, Observable, of, Subject, tap, throwError } from 'rxjs';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardCastDrawerHostComponent } from '../components/dashboard-cast-drawer-host/dashboard-cast-drawer-host.component';
import { FormationStatusBlockComponent } from '../components/formation-status-block/formation-status-block.component';
import { DashboardSidebarComponent } from '../components/dashboard-sidebar/dashboard-sidebar.component';
import { MyMeetingsComponent } from '../components/my-meetings/my-meetings.component';
import { PendingActionsComponent } from '../components/pending-actions/pending-actions.component';
import { RecentProgressComponent } from '../components/recent-progress/recent-progress.component';
import { ProjectDashboardComponent } from './project-dashboard.component';

@Component({ selector: 'lfx-dashboard-sidebar', standalone: true, template: '' })
class StubDashboardSidebarComponent {
  public readonly projectUid = input<string>('');
  public readonly staffHeading = input<string>('');
  public readonly showFormationCard = input<boolean>(false);
  public readonly formationBlockShown = input<boolean>(false);
  public readonly canEditFormation = input<boolean>(false);
}

@Component({ selector: 'lfx-formation-status-block', standalone: true, template: '<div data-testid="stub-status-block"></div>' })
class StubFormationStatusBlockComponent {
  public readonly isFormationTeam = input<boolean>(false);
  public readonly canReadSummary = input<boolean>(false);
  public readonly canEdit = input<boolean>(false);
}

@Component({ selector: 'lfx-dashboard-cast-drawer-host', standalone: true, template: '' })
class StubDashboardCastDrawerHostComponent {
  public readonly voteSubmitted = output<string>();

  public open(): void {
    // no-op: exercised only by real vote-casting flows, not these specs
  }
}

// The `@defer (on idle)` children below are stubbed out too — `await fixture.whenStable()`
// (unlike a bare `detectChanges()`) waits for the idle callback that resolves those blocks, so
// without stubs their real, service-heavy implementations would instantiate and need a full DI tree.
@Component({ selector: 'lfx-recent-progress', standalone: true, template: '' })
class StubRecentProgressComponent {}

@Component({ selector: 'lfx-my-meetings', standalone: true, template: '' })
class StubMyMeetingsComponent {
  public readonly projectScoped = input(false);
}

@Component({ selector: 'lfx-pending-actions', standalone: true, template: '' })
class StubPendingActionsComponent {
  public readonly pendingActions = input<PendingActionItem[]>([]);
  public readonly actionClick = output<void>();
  public readonly castVoteRequested = output<string>();
}

function settings(announcementDate: string): ProjectSettings {
  return {
    uid: 'proj-1',
    announcement_date: announcementDate,
    writers: [],
    auditors: [],
    executive_director: null,
    program_manager: null,
    opportunity_owner: null,
    created_at: '',
    updated_at: '',
  };
}

const refreshFailed = signal(false);
const retryActiveProjectRefresh = vi.fn();

describe('ProjectDashboardComponent — Formation badge/subtitle (GH-1955)', () => {
  let fixture: ComponentFixture<ProjectDashboardComponent>;
  let flagEnabled: WritableSignal<boolean>;

  async function render(
    isFormation: boolean,
    settingsResult: Observable<ProjectSettings> = of(settings('2026-09-01')),
    subStage = 'Engaged',
    readable = true,
    stage = 'Formation - Disengaged'
  ): Promise<void> {
    flagEnabled = signal(true);
    TestBed.resetTestingModule();

    // Mirrors ProjectContextService's own tri-state pipeline so the mock behaves like the real
    // shared signals (loading flips false, hasError flips true) rather than hardcoding both false.
    const announcementDateLoading = signal(true);
    const announcementDateHasError = signal(false);
    const announcementDate = signal<string | null>(null);
    settingsResult
      .pipe(
        map((s) => s.announcement_date || null),
        tap((date) => {
          announcementDate.set(date);
          announcementDateLoading.set(false);
        }),
        catchError(() => {
          announcementDateLoading.set(false);
          announcementDateHasError.set(true);
          return of(null);
        })
      )
      .subscribe();

    await TestBed.configureTestingModule({
      imports: [ProjectDashboardComponent],
      providers: [
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => flagEnabled } },
        { provide: PendingActionsService, useValue: { getPendingActions: () => of([]), invalidate: vi.fn() } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of({ isFormationTeam: false, isLfStaff: false }) } },
        {
          provide: ProjectContextService,
          useValue: {
            activeContext: signal<ProjectContext | null>({ uid: 'proj-1', name: 'Project One', slug: 'project-one' }),
            // Not under test here — kept false so the formation entry card (GH-1958) never renders
            // and these badge/subtitle assertions stay about the header only.
            activeProjectStage: signal<string | null>(null),
            canWrite: signal(false),
            activeProjectRefreshFailed: refreshFailed,
            retryActiveProjectRefresh,
            activeProject: signal({ stage: isFormation ? stage : 'Active' }),
            isActiveProjectInFormation: signal(isFormation),
            activeProjectFormationSubStage: signal(isFormation ? subStage : null),
            isActiveProjectConfidential: signal(isFormation && subStage === 'Confidential'),
            activeProjectAnnouncementDate: announcementDate,
            activeProjectAnnouncementDateLoading: announcementDateLoading,
            activeProjectAnnouncementDateHasError: announcementDateHasError,
            activeProjectAnnouncementDateReadable: signal(readable),
          },
        },
      ],
    })
      .overrideComponent(ProjectDashboardComponent, {
        remove: {
          imports: [
            DashboardSidebarComponent,
            DashboardCastDrawerHostComponent,
            RecentProgressComponent,
            MyMeetingsComponent,
            PendingActionsComponent,
            FormationStatusBlockComponent,
          ],
        },
        add: {
          imports: [
            StubDashboardSidebarComponent,
            StubDashboardCastDrawerHostComponent,
            StubRecentProgressComponent,
            StubMyMeetingsComponent,
            StubPendingActionsComponent,
            StubFormationStatusBlockComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProjectDashboardComponent);
    await fixture.whenStable();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('renders the badge and subtitle with the flag off: the flag no longer gates them (#7121)', async () => {
    await render(true);
    flagEnabled.set(false);
    await fixture.whenStable();

    expect(text()).toContain('FORMATION · Engaged');
    expect(fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')).not.toBeNull();
  });

  it('renders no badge or subtitle when the project is not in Formation', async () => {
    await render(false);

    expect(fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')).toBeNull();
    expect(text()).not.toContain('FORMATION');
  });

  it('renders the badge and subtitle when the project is in Formation', async () => {
    await render(true);

    expect(text()).toContain('FORMATION · Engaged');
    expect(fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')).not.toBeNull();
  });

  it('drops the subtitle and the header badge while the status block shows, so the stage appears once (#7083, #7120)', async () => {
    await render(true, of(settings('2026-09-01')), 'Engaged', true, 'Formation - Engaged');

    expect(text()).not.toContain('FORMATION · Engaged');
    expect(fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')).toBeNull();
  });

  it('keeps the header badge when the status block does not show (#7120)', async () => {
    await render(true, of(settings('2026-09-01')), 'Disengaged', true, 'Formation - Disengaged');

    expect(text()).toContain('FORMATION · Disengaged');
  });

  it('shows an em dash placeholder, not "Not set", until the settings fetch resolves', async () => {
    const pending = new Subject<ProjectSettings>();
    await render(true, pending);

    const subtitle = () => fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')?.textContent ?? '';
    expect(subtitle()).toContain('Stage Formation · Engaged');
    expect(subtitle()).toContain('Announcement date —');
    expect(subtitle()).not.toContain('Not set');

    pending.next(settings('2026-09-01'));
    await fixture.whenStable();

    expect(subtitle()).toContain('Announcement date Sep 1, 2026');
  });

  it('omits the announcement date when the caller may not read settings', async () => {
    await render(true, of(settings('2026-09-01')), 'Engaged', false);

    const subtitle = () => fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')?.textContent ?? '';
    expect(subtitle()).toContain('Stage Formation · Engaged');
    expect(subtitle()).not.toContain('Announcement date');
    expect(subtitle()).not.toContain('Not set');
  });

  it('omits the "Announcement date" clause on a failed settings fetch, rather than falsely asserting "Not set"', async () => {
    await render(
      true,
      throwError(() => new Error('network error'))
    );

    const subtitle = () => fixture.nativeElement.querySelector('[data-testid="project-dashboard-formation-subtitle"]')?.textContent ?? '';
    expect(subtitle()).toContain('Stage Formation · Engaged');
    expect(subtitle()).not.toContain('Announcement date');
  });

  it('gives the Confidential sub-stage a distinct amber/lock tag and appends the visibility caption', async () => {
    await render(true, of(settings('2026-09-01')), 'Confidential');

    const tagEl = fixture.nativeElement.querySelector('.p-tag');
    expect(tagEl.className).toContain('amber');
    expect(tagEl.className).not.toContain('violet');
    expect(fixture.nativeElement.querySelector('.fa-lock')).not.toBeNull();
    expect(text()).toContain('Not visible outside LF Formation and LF Legal until invited');
  });

  it('keeps the violet tag and omits the caption for a non-Confidential sub-stage', async () => {
    await render(true, of(settings('2026-09-01')), 'Engaged');

    const tagEl = fixture.nativeElement.querySelector('.p-tag');
    expect(tagEl.className).toContain('violet');
    expect(tagEl.className).not.toContain('amber');
    expect(fixture.nativeElement.querySelector('.fa-lock')).toBeNull();
    expect(text()).not.toContain('Not visible outside LF Formation and LF Legal until invited');
  });
});

/**
 * GH-1958 moved the formation checklist off this dashboard onto its own route. This spec proves
 * the negative (the checklist section is gone) and the replacement (a gated teaser card), stubbing
 * every other child so the spec's failure mode stays about this component's own wiring.
 */
describe('ProjectDashboardComponent — formation entry card', () => {
  let fixture: ComponentFixture<ProjectDashboardComponent>;
  const activeContext = signal<ProjectContext | null>({ uid: 'proj-1', name: 'Test Project', slug: 'test-project' });
  const activeProjectStage = signal<string | null>(null);
  const formationEnabled = signal(false);

  const render = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [ProjectDashboardComponent],
      providers: [
        {
          provide: ProjectContextService,
          useValue: {
            activeContext,
            activeProjectStage,
            canWrite: signal(false),
            activeProjectRefreshFailed: refreshFailed,
            retryActiveProjectRefresh,
            activeProject: signal({ stage: 'Active' }),
            // Not under test here — kept false/null so the GH-1955 header badge never renders and
            // these entry-card assertions stay about the teaser card only.
            isActiveProjectInFormation: signal(false),
            activeProjectFormationSubStage: signal(null),
            isActiveProjectConfidential: signal(false),
            activeProjectAnnouncementDate: signal(null),
            activeProjectAnnouncementDateLoading: signal(false),
            activeProjectAnnouncementDateHasError: signal(false),
            activeProjectAnnouncementDateReadable: signal(false),
          },
        },
        { provide: PendingActionsService, useValue: { getPendingActions: vi.fn(() => of([])), invalidate: vi.fn() } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of({ isFormationTeam: false, isLfStaff: false }) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: (key: string) => (key === FORMATION_ENABLED_FLAG ? formationEnabled : signal(false)) } },
      ],
    })
      .overrideComponent(ProjectDashboardComponent, {
        remove: {
          imports: [
            RecentProgressComponent,
            MyMeetingsComponent,
            PendingActionsComponent,
            DashboardSidebarComponent,
            DashboardCastDrawerHostComponent,
            FormationStatusBlockComponent,
          ],
        },
        add: {
          imports: [
            StubRecentProgressComponent,
            StubMyMeetingsComponent,
            StubPendingActionsComponent,
            StubDashboardSidebarComponent,
            StubDashboardCastDrawerHostComponent,
            StubFormationStatusBlockComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProjectDashboardComponent);
    fixture.detectChanges();
    // @defer(on idle) blocks default to manual rendering in tests — force each to completion so
    // the gated content (present or absent) actually reaches the DOM to assert against.
    const deferBlocks = await fixture.getDeferBlocks();
    await Promise.all(deferBlocks.map((block) => block.render(DeferBlockState.Complete)));
    fixture.detectChanges();
  };

  beforeEach(() => {
    activeContext.set({ uid: 'proj-1', name: 'Test Project', slug: 'test-project' });
    activeProjectStage.set(null);
    formationEnabled.set(false);
  });

  it.each([
    ['the flag is off', false, 'Formation - Exploratory'],
    ['the flag is on and the project is in a Formation stage', true, 'Formation - Exploratory'],
    ['the flag is on and the project is Active', true, 'Active'],
  ])('renders no formation checklist section or entry card when %s', async (_case, flag, stage) => {
    formationEnabled.set(flag);
    activeProjectStage.set(stage);
    await render();

    expect(fixture.nativeElement.querySelector('lfx-formation-checklist-section')).toBeNull();
    expect(fixture.nativeElement.querySelector('lfx-formation-entry-card')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toMatch(/checklist|\d+ of \d+/i);
  });
});

/** #7083: the status block, the team-only parts and Recent Progress, by who is looking and the project's stage. */
describe.each([false, true])('ProjectDashboardComponent — formation status block (#7083, #7121), flag %s', (flag) => {
  let fixture: ComponentFixture<ProjectDashboardComponent>;

  async function render(opts: { stage: string; access: { isFormationTeam: boolean; isLfStaff: boolean }; writer?: boolean }): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ProjectDashboardComponent],
      providers: [
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(flag) } },
        { provide: PendingActionsService, useValue: { getPendingActions: () => of([]), invalidate: vi.fn() } },
        { provide: ProjectApplicationService, useValue: { getAccessState: () => of(opts.access) } },
        {
          provide: ProjectContextService,
          useValue: {
            activeContext: signal<ProjectContext | null>({ uid: 'proj-1', name: 'Project One', slug: 'project-one' }),
            activeProjectRefreshFailed: refreshFailed,
            retryActiveProjectRefresh,
            canWrite: signal(opts.writer === true),
            activeProject: signal({ stage: opts.stage }),
            isActiveProjectInFormation: signal(opts.stage.startsWith('Formation')),
            activeProjectFormationSubStage: signal(opts.stage.startsWith('Formation') ? 'Engaged' : null),
            isActiveProjectConfidential: signal(false),
            activeProjectAnnouncementDate: signal(null),
            activeProjectAnnouncementDateLoading: signal(false),
            activeProjectAnnouncementDateHasError: signal(false),
            activeProjectAnnouncementDateReadable: signal(false),
          },
        },
      ],
    })
      .overrideComponent(ProjectDashboardComponent, {
        remove: {
          imports: [
            RecentProgressComponent,
            MyMeetingsComponent,
            PendingActionsComponent,
            DashboardSidebarComponent,
            DashboardCastDrawerHostComponent,
            FormationStatusBlockComponent,
          ],
        },
        add: {
          imports: [
            StubRecentProgressComponent,
            StubMyMeetingsComponent,
            StubPendingActionsComponent,
            StubDashboardSidebarComponent,
            StubDashboardCastDrawerHostComponent,
            StubFormationStatusBlockComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(ProjectDashboardComponent);
    fixture.detectChanges();
    const deferBlocks = await fixture.getDeferBlocks();
    await Promise.all(deferBlocks.map((block) => block.render(DeferBlockState.Complete)));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const el = (selector: string): Element | null => (fixture.nativeElement as HTMLElement).querySelector(selector);
  const block = (): StubFormationStatusBlockComponent => fixture.debugElement.query(By.directive(StubFormationStatusBlockComponent)).componentInstance;
  const sidebar = (): StubDashboardSidebarComponent => fixture.debugElement.query(By.directive(StubDashboardSidebarComponent)).componentInstance;

  it('formation team: the block with the team parts, the edit button, and no Recent Progress', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: true, isLfStaff: false }, writer: true });

    expect(el('lfx-formation-status-block')).not.toBeNull();
    expect(block().isFormationTeam()).toBe(true);
    expect(block().canReadSummary()).toBe(true);
    expect(block().canEdit()).toBe(true);
    expect(el('lfx-recent-progress')).toBeNull();
  });

  it('formation team without writer access cannot edit', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: true, isLfStaff: false }, writer: false });

    expect(block().canEdit()).toBe(false);
  });

  it('LF staff: the block and the summary read, but no companies and no edit', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: false, isLfStaff: true }, writer: true });

    expect(el('lfx-formation-status-block')).not.toBeNull();
    expect(block().isFormationTeam()).toBe(false);
    expect(block().canReadSummary()).toBe(true);
    expect(block().canEdit()).toBe(false);
  });

  it('ED, PM or invited person: the block only', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: false, isLfStaff: false }, writer: true });

    expect(el('lfx-formation-status-block')).not.toBeNull();
    expect(block().isFormationTeam()).toBe(false);
    expect(block().canReadSummary()).toBe(false);
    expect(block().canEdit()).toBe(false);
  });

  it.each(['Prospect', 'Formation - Exploratory', 'Formation - On Hold', 'Formation - Confidential'])(
    '%s: the block shows and Recent Progress is hidden',
    async (stage) => {
      await render({ stage, access: { isFormationTeam: false, isLfStaff: false } });

      expect(el('lfx-formation-status-block')).not.toBeNull();
      expect(el('lfx-recent-progress')).toBeNull();
    }
  );

  it('Disengaged project: no block, and Recent Progress shows', async () => {
    await render({ stage: 'Formation - Disengaged', access: { isFormationTeam: true, isLfStaff: false }, writer: true });

    expect(el('lfx-formation-status-block')).toBeNull();
    expect(el('lfx-recent-progress')).not.toBeNull();
    expect(sidebar().formationBlockShown()).toBe(false);
    expect(sidebar().showFormationCard()).toBe(true);
    // The status block is not shown, so the rail card carries the edit for the formation team (writer).
    expect(sidebar().canEditFormation()).toBe(true);
    expect(el('[data-testid="project-dashboard-formation-subtitle"]')).not.toBeNull();
  });

  it('a block stage: the sidebar is told the block shows, and the subtitle is gone', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: true, isLfStaff: false }, writer: true });

    expect(sidebar().formationBlockShown()).toBe(true);
    expect(el('[data-testid="project-dashboard-formation-subtitle"]')).toBeNull();
  });

  it('Active project: no block, and Recent Progress is back', async () => {
    await render({ stage: 'Active', access: { isFormationTeam: true, isLfStaff: false }, writer: true });

    expect(el('lfx-formation-status-block')).toBeNull();
    expect(el('lfx-recent-progress')).not.toBeNull();
  });

  it('warns with a Retry while the last refresh of the project failed (#7120)', async () => {
    await render({ stage: 'Formation - Engaged', access: { isFormationTeam: false, isLfStaff: false } });
    const warning = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="project-dashboard-refresh-warning"]');
    expect(warning()).toBeNull();

    refreshFailed.set(true);
    fixture.detectChanges();
    expect(warning()?.textContent).toContain("Couldn't refresh this project");
    fixture.nativeElement.querySelector('[data-testid="project-dashboard-refresh-retry"]')?.click();

    expect(retryActiveProjectRefresh).toHaveBeenCalled();
    refreshFailed.set(false);
  });
});
