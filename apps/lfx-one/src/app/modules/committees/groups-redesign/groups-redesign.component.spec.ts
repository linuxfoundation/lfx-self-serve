// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { GROUPS_HOME_LINK_STATE, GROUPS_VIEW_MODE_STORAGE_KEY } from '@lfx-one/shared/constants';
import { MyCommittee } from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { CreateArtifactDialogService } from '@services/create-artifact-dialog.service';
import { InvitationAcceptFlowService } from '@services/invitation-accept-flow.service';
import { InvitationService } from '@services/invitation.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { DialogService } from 'primeng/dynamicdialog';
import { EMPTY, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupCardComponent } from './components/group-card/group-card.component';
import { GroupChannelsComponent } from './components/group-channels/group-channels.component';
import { GroupsRedesignComponent } from './groups-redesign.component';
import { GroupsHomeStore } from './services/groups-home.store';

const group = (uid: string, category: string, extra: Partial<MyCommittee> = {}): MyCommittee =>
  ({ uid, name: `Group ${uid}`, category, public: true, enable_voting: false, total_members: 4, my_role: 'Member', ...extra }) as MyCommittee;

describe('GroupsRedesignComponent', () => {
  let groups$: Subject<MyCommittee[]>;
  let openCreateDialog: ReturnType<typeof vi.fn>;
  let observerCallback: IntersectionObserverCallback | null;
  let canWrite: ReturnType<typeof signal<boolean>>;
  let isFoundation: ReturnType<typeof signal<boolean>>;

  const render = async (groups?: MyCommittee[]): Promise<ComponentFixture<GroupsRedesignComponent>> => {
    const fixture = TestBed.createComponent(GroupsRedesignComponent);
    fixture.detectChanges();
    if (groups) {
      groups$.next(groups);
      groups$.complete();
      await fixture.whenStable();
    }
    return fixture;
  };
  const all = (fixture: ComponentFixture<GroupsRedesignComponent>, testId: string): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
  const one = (fixture: ComponentFixture<GroupsRedesignComponent>, testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (element: Element | null): string => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  beforeEach(() => {
    groups$ = new Subject();
    openCreateDialog = vi.fn();
    observerCallback = null;
    canWrite = signal(false);
    isFoundation = signal(false);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe = vi.fn();
        public disconnect = vi.fn();
        public constructor(callback: IntersectionObserverCallback) {
          observerCallback = callback;
        }
      }
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        public observe = vi.fn();
        public unobserve = vi.fn();
        public disconnect = vi.fn();
      }
    );
    TestBed.configureTestingModule({
      providers: [
        DialogService,
        {
          provide: CommitteeService,
          useValue: {
            getMyCommitteesOrError: () => groups$,
            getCommitteesByProjectOrThrow: () => groups$,
            getMyCommittees: () => of([]),
            getMyApplications: () => of([]),
          },
        },
        {
          provide: ProjectContextService,
          useValue: {
            activeContextUid: signal('synthetic-project'),
            activeContext: signal({ uid: 'synthetic-project', slug: 'synthetic-slug', name: 'Synthetic Project' }),
            isFoundationContext: isFoundation,
            canWrite,
          },
        },
        { provide: CommitteeMemberImportService, useValue: { viewerSubject: signal('synthetic-manager'), getSummary: () => undefined, settlements$: EMPTY } },
        { provide: CommitteeMemberImportDialogService, useValue: { accessByUid: signal(new Map()), probeAccess: () => EMPTY, openRun: vi.fn() } },
        {
          provide: InvitationService,
          useValue: { pendingInvitations: signal([]), resolvedInviteUids: signal(new Set()), loadPendingInvitations: () => of([]) },
        },
        { provide: InvitationAcceptFlowService, useValue: {} },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: CreateArtifactDialogService, useValue: { open: openCreateDialog } },
        provideRouter([]),
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows skeleton cards and no tabs while loading', async () => {
    const fixture = await render();

    expect(one(fixture, 'groups-redesign-loading')).not.toBeNull();
    expect(one(fixture, 'groups-redesign-tabs')).toBeNull();
    expect(one(fixture, 'groups-redesign-create')).toBeNull();
  });

  it('shows the empty state with Create Group, and hides the toolbar and header button, without groups', async () => {
    const fixture = await render([]);

    expect(text(one(fixture, 'groups-redesign-empty'))).toContain('No groups yet');
    expect(one(fixture, 'groups-redesign-toolbar')).toBeNull();
    expect(one(fixture, 'groups-redesign-create')).toBeNull();

    one(fixture, 'groups-redesign-empty-create')?.querySelector('button')?.click();
    expect(openCreateDialog).toHaveBeenCalledWith('group');
  });

  it('shows a retry when the groups fail to load', async () => {
    const fixture = await render();
    groups$.error(new Error('offline'));
    await fixture.whenStable();

    expect(text(one(fixture, 'groups-redesign-error'))).toContain("Couldn't load your groups");
    expect(one(fixture, 'groups-redesign-empty')).toBeNull();
    expect(one(fixture, 'groups-redesign-create')).toBeNull();
  });

  it('opens the create dialog from the header, and links cards back to the Me lens', async () => {
    const fixture = await render([group('a', 'Board')]);
    expect(fixture.debugElement.query(By.directive(GroupCardComponent)).componentInstance.linkState()).toEqual(GROUPS_HOME_LINK_STATE);

    one(fixture, 'groups-redesign-create')?.querySelector('button')?.click();
    expect(openCreateDialog).toHaveBeenCalledWith('group');
  });

  it('swaps Create Group for a labelled accent icon button on phones', async () => {
    const fixture = await render([group('a', 'Board')]);
    const icon = one(fixture, 'groups-redesign-create-icon');

    expect(one(fixture, 'groups-redesign-create')?.className).toContain('max-[640px]:hidden');
    expect(icon?.className).toContain('min-[641px]:hidden');
    expect(icon?.querySelector('button')?.getAttribute('aria-label')).toBe('Create Group');
    expect(icon?.querySelector('button')?.className).toContain('text-ui-accent-500');
    icon?.querySelector('button')?.click();
    expect(openCreateDialog).toHaveBeenCalledWith('group');
  });

  it('has no metrics row', async () => {
    const fixture = await render([group('a', 'Board')]);

    expect(one(fixture, 'groups-redesign-metrics')).toBeNull();
  });

  it('shows All plus a tab for each type the viewer has, with counts, and labels All "All types" when collapsed', async () => {
    const fixture = await render([group('a', 'Board'), group('b', 'Working Group'), group('c', 'Working Group')]);
    const tabs = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[role="tab"]')).map(text);

    expect(tabs).toEqual(['All3', 'Boards1', 'Working Groups2']);
    expect(fixture.debugElement.query(By.directive(UiTabsComponent)).componentInstance.tabs()[0].selectLabel).toBe('All types');
  });

  it('filters the cards by the selected tab', async () => {
    const fixture = await render([group('a', 'Board'), group('b', 'Working Group')]);

    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('[role="tab"]'))
      .find((tab) => text(tab).startsWith('Working Groups'))
      ?.click();
    await fixture.whenStable();

    expect(all(fixture, 'groups-home-card-name').map(text)).toEqual(['Group b']);
  });

  it('shows a menu on each card, and switches to the table', async () => {
    localStorage.removeItem(GROUPS_VIEW_MODE_STORAGE_KEY);
    const fixture = await render([group('a', 'Board'), group('b', 'Working Group')]);
    expect(all(fixture, 'group-actions-trigger')).toHaveLength(2);

    one(fixture, 'groups-redesign-view-list')?.querySelector('input')?.click();
    await fixture.whenStable();

    expect(all(fixture, 'groups-home-card')).toHaveLength(0);
    expect(all(fixture, 'groups-table-name').map(text)).toEqual(['Group a', 'Group b']);
    localStorage.removeItem(GROUPS_VIEW_MODE_STORAGE_KEY);
  });

  it('shows 20 cards, then the next 20 when the skeletons scroll into view, then the end label', async () => {
    const fixture = await render(Array.from({ length: 45 }, (_, i) => group(String(i).padStart(2, '0'), 'Working Group')));
    expect(all(fixture, 'groups-home-card')).toHaveLength(20);
    expect(one(fixture, 'groups-redesign-load-more')).not.toBeNull();

    for (const expected of [40, 45]) {
      observerCallback?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      await fixture.whenStable();
      expect(all(fixture, 'groups-home-card')).toHaveLength(expected);
    }

    expect(one(fixture, 'groups-redesign-load-more')).toBeNull();
    expect(text(one(fixture, 'groups-redesign-all-loaded'))).toBe('All 45 groups loaded');
  });

  it('shows no results for a search, and Reset filters clears it', async () => {
    const fixture = await render([group('a', 'Board'), group('b', 'Working Group')]);
    const store = fixture.debugElement.injector.get(GroupsHomeStore);

    store.setSearch('zzz');
    await fixture.whenStable();
    expect(text(one(fixture, 'groups-redesign-no-results'))).toContain('No groups match your search');

    one(fixture, 'groups-redesign-no-results-reset')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(all(fixture, 'groups-home-card')).toHaveLength(2);
  });

  it('shows a chip per applied filter', async () => {
    const fixture = await render([group('a', 'Board', { enable_voting: true }), group('b', 'Working Group')]);
    const store = fixture.debugElement.injector.get(GroupsHomeStore);

    store.setFilters({ scope: null, voting: 'enabled', joinMode: null });
    await fixture.whenStable();

    expect(all(fixture, 'groups-redesign-chip').map(text)).toEqual([expect.stringContaining('Voting: Enabled')]);
    expect(all(fixture, 'groups-home-card-name').map(text)).toEqual(['Group a']);
  });

  describe('on a project or foundation page', () => {
    const renderLens = async (groups: MyCommittee[]): Promise<ComponentFixture<unknown>> => {
      TestBed.configureTestingModule({
        providers: [provideRouter([{ path: 'project/groups', data: { lens: 'project' }, component: GroupsRedesignComponent }])],
      });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/project/groups', GroupsRedesignComponent);
      groups$.next(groups);
      groups$.complete();
      await harness.fixture.whenStable();
      return harness.fixture;
    };
    const find = (fixture: ComponentFixture<unknown>, selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);

    it('describes the project, has no invitations or applications, and hides Create from viewers who cannot write', async () => {
      const fixture = await renderLens([group('a', 'Board')]);

      expect(text(find(fixture, '[data-testid="groups-redesign-description"]'))).toBe('Manage groups and governance for your project.');
      expect(find(fixture, 'lfx-group-applications')).toBeNull();
      expect(find(fixture, 'lfx-group-invitations')).toBeNull();
      expect(find(fixture, '[data-testid="groups-redesign-create"]')).toBeNull();
      expect(find(fixture, '[data-testid="groups-redesign-create-icon"]')).toBeNull();
    });

    it('opens the existing create page for a project writer', async () => {
      canWrite.set(true);
      const fixture = await renderLens([group('a', 'Board')]);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      find(fixture, '[data-testid="groups-redesign-create"] button')?.click();

      expect(navigate).toHaveBeenCalledWith(['/project/groups/create'], { queryParams: { project: 'synthetic-slug' } });
      expect(openCreateDialog).not.toHaveBeenCalled();
    });

    it('links cards back to this lens and context, and the Me lens back to Me', async () => {
      isFoundation.set(true);
      const fixture = await renderLens([group('a', 'Board')]);

      expect(fixture.debugElement.query(By.directive(GroupCardComponent)).componentInstance.linkState()).toEqual({
        backLabel: 'Groups',
        backPath: '/groups',
        fromMeLens: false,
        backLens: 'foundation',
        backProject: 'synthetic-slug',
      });
      expect(fixture.debugElement.query(By.directive(GroupChannelsComponent)).componentInstance.linkState()).toEqual(
        expect.objectContaining({ fromMeLens: false, backLens: 'foundation' })
      );
    });

    it('names the foundation in the empty state, without Create for a viewer who cannot write', async () => {
      isFoundation.set(true);
      const fixture = await renderLens([]);

      expect(text(find(fixture, '[data-testid="groups-redesign-empty"]'))).toContain('This foundation has no groups set up yet.');
      expect(find(fixture, '[data-testid="groups-redesign-empty-create"]')).toBeNull();
    });
  });
});
