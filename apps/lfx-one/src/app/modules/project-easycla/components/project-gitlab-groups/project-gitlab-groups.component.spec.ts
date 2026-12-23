// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_PERMISSION_CHECKS,
  PROJECT_GITHUB_REPO_COPY,
  PROJECT_GITLAB_GROUP_COPY,
  PROJECT_GITLAB_REPOS_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import type {
  ProjectClaAccess,
  ProjectClaPermissions,
  ProjectGithubOrgSettingsDialogData,
  ProjectGitlabGroup,
  ProjectGitlabGroupList,
  ProjectGitlabGroupRow,
  ProjectGitlabRepository,
} from '@lfx-one/shared/interfaces';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGitlabInstallDialogComponent } from '../project-gitlab-install-dialog/project-gitlab-install-dialog.component';
import { ProjectGitlabGroupsComponent } from './project-gitlab-groups.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const INSTALL_URL = 'https://gitlab.com/oauth/authorize?client_id=synthetic&state=synthetic-state';

@Component({ selector: 'lfx-project-gitlab-groups-state', template: '' })
class GitlabGroupsStateComponent extends ProjectGitlabGroupsComponent {}

function access(permissions: Partial<ProjectClaPermissions>): ProjectClaAccess {
  const none = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...none, ...permissions }, isLfStaff: false };
}

function group(overrides: Partial<ProjectGitlabGroup> = {}): ProjectGitlabGroup {
  const fullPath = overrides.fullPath ?? 'synthetic-group';
  return {
    groupId: 101,
    fullPath,
    url: `https://gitlab.com/${fullPath}`,
    installed: true,
    connectionStatus: 'connected',
    autoEnabled: false,
    branchProtectionEnabled: false,
    repositoryCount: 3,
    ownedByProject: true,
    installUrl: INSTALL_URL,
    repositories: [],
    autoEnabledClaGroupId: '',
    autoEnabledClaGroupName: '',
    ...overrides,
  };
}

const PENDING = group({ fullPath: 'pending-group/sub', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 });
const UNREADABLE = group({ fullPath: 'unreadable-group', connectionStatus: 'connection_failure', repositoryCount: 0 });
const NEW_GROUP = group({ fullPath: 'new-group/team', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 });

describe('ProjectGitlabGroupsComponent (#6712)', () => {
  const impersonating = signal(false);
  const gitlabWriteInFlight = signal(false);
  const gitlabWriteRevision = signal(0);
  let getAccess: ReturnType<typeof vi.fn>;
  let listGitlabGroups: ReturnType<typeof vi.fn>;
  let addGitlabGroup: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let dialogClosed: Subject<unknown>;
  let dialogDestroyed: Subject<null>;
  let closeDialog: ReturnType<typeof vi.fn>;
  let setGitlabRepositoriesEnforced: ReturnType<typeof vi.fn>;
  let updateGitlabGroupConfig: ReturnType<typeof vi.fn>;
  let disassociateGitlabGroup: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    impersonating.set(false);
    gitlabWriteInFlight.set(false);
    gitlabWriteRevision.set(0);
    dialogClosed = new Subject<unknown>();
    dialogDestroyed = new Subject<null>();
    getAccess = vi.fn(() => of(access({ gitlabOrganizationsView: true, gitlabOrganizationsCreate: true })));
    listGitlabGroups = vi.fn(() => of({ projectUid: PROJECT_UID, groups: [group(), PENDING] }));
    addGitlabGroup = vi.fn(() => of(NEW_GROUP));
    closeDialog = vi.fn();
    open = vi.fn(() => ({ onClose: dialogClosed, onDestroy: dialogDestroyed, close: closeDialog }));
    setGitlabRepositoriesEnforced = vi.fn(() => of(undefined));
    updateGitlabGroupConfig = vi.fn(() => of(undefined));
    disassociateGitlabGroup = vi.fn(() => of(undefined));
    confirm = vi.fn();
    add = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            listGitlabGroups,
            addGitlabGroup,
            setGitlabRepositoriesEnforced,
            updateGitlabGroupConfig,
            disassociateGitlabGroup,
            gitlabWriteInFlight,
            gitlabWriteRevision,
          },
        },
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: UserService, useValue: { impersonating } },
        { provide: DialogService, useValue: { open } },
        { provide: MessageService, useValue: { add } },
      ],
    });
  });

  describe('state', () => {
    const mount = (): GitlabGroupsStateComponent => {
      const fixture = TestBed.createComponent(GitlabGroupsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    const connectWith = (component: GitlabGroupsStateComponent, url: string): void => {
      component['addForm'].controls.groupUrl.setValue(url);
      component['connect']();
    };

    it('lists the groups with their project counts, and offers Connect to a caller ACS allows to create them', () => {
      const component = mount();

      expect(listGitlabGroups).toHaveBeenCalledWith(PROJECT_UID);
      expect(component['rows']().map((row) => [row.fullPath, row.repositoryLabel])).toEqual([
        ['synthetic-group', '3 projects'],
        ['pending-group/sub', '0 projects'],
      ]);
      expect(component['canAdd']()).toBe(true);
    });

    it('gives each group a row state from its connection status', () => {
      listGitlabGroups.mockReturnValue(
        of({
          projectUid: PROJECT_UID,
          groups: [group({ fullPath: 'connected-group' }), group({ fullPath: 'partial-group', connectionStatus: 'partial_connection' }), UNREADABLE, PENDING],
        })
      );

      const rows = mount()['rows']();

      expect(rows.map((row) => [row.fullPath, row.rowState])).toEqual([
        ['connected-group', 'installed'],
        ['partial-group', 'installed'],
        ['unreadable-group', 'unreadable'],
        ['pending-group/sub', 'not-installed'],
      ]);
    });

    it('names each Install button with its visible label first, then the group', () => {
      expect(mount()['rows']()[1].installLabel).toBe(`${PROJECT_GITLAB_GROUP_COPY.install} for gitlab.com/pending-group/sub`);
    });

    it('says "1 project" for one', () => {
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [group({ repositoryCount: 1 })] }));
      expect(mount()['rows']()[0].repositoryLabel).toBe('1 project');
    });

    it('does not ask EasyCLA for the list when ACS does not allow viewing GitLab groups', () => {
      getAccess.mockReturnValue(of(access({ gitlabOrganizationsCreate: true, githubOrganizationsView: true })));

      const component = mount();

      expect(component['state']()).toEqual({ kind: 'no-access' });
      expect(listGitlabGroups).not.toHaveBeenCalled();
    });

    it.each([
      ['ACS does not allow creating', () => getAccess.mockReturnValue(of(access({ gitlabOrganizationsView: true, githubOrganizationsCreate: true })))],
      ['the caller is impersonating', () => impersonating.set(true)],
    ])('offers no Connect when %s', (_case, arrange) => {
      arrange();
      expect(mount()['canAdd']()).toBe(false);
    });

    it('reads a failed list as unavailable, and reads again on retry', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listGitlabGroups.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      const component = mount();
      expect(component['state']()).toEqual({ kind: 'unavailable' });

      component['retry']();
      TestBed.tick();

      expect(component['state']().kind).toBe('ready');
    });

    it('reads a list EasyCLA refuses as no access, with no retry', () => {
      listGitlabGroups.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      expect(mount()['state']()).toEqual({ kind: 'no-access' });
    });

    it.each([
      ['a bare path', 'synthetic-group', PROJECT_GITLAB_GROUP_COPY.invalidUrl],
      ['another host', 'https://example.org/synthetic-group', PROJECT_GITLAB_GROUP_COPY.invalidUrl],
      ['an empty value', '   ', PROJECT_GITLAB_GROUP_COPY.invalidUrl],
      ['a group already listed, in any case, with a trailing slash', 'https://gitlab.com/Pending-Group/Sub/', PROJECT_GITLAB_GROUP_COPY.duplicate],
    ])('refuses %s without asking EasyCLA', (_case, url, error) => {
      const component = mount();

      connectWith(component, url);

      expect(component['addError']()).toBe(error);
      expect(addGitlabGroup).not.toHaveBeenCalled();
    });

    it('asks EasyCLA about a group another project owns, so its own answer explains the conflict', () => {
      listGitlabGroups.mockReturnValue(
        of({ projectUid: PROJECT_UID, groups: [group({ fullPath: 'sibling-group', ownedByProject: false, installUrl: null })] })
      );
      addGitlabGroup.mockReturnValue(NEVER);
      const component = mount();

      connectWith(component, 'https://gitlab.com/sibling-group');

      expect(component['addError']()).toBe('');
      expect(addGitlabGroup).toHaveBeenCalledWith(PROJECT_UID, 'https://gitlab.com/sibling-group');
    });

    it('sends nothing while impersonating, even when the form is submitted', () => {
      impersonating.set(true);
      const component = mount();

      connectWith(component, 'https://gitlab.com/new-group/team');

      expect(addGitlabGroup).not.toHaveBeenCalled();
    });

    it('connects the trimmed URL, then opens the install step with the group’s authorization link', () => {
      const component = mount();

      connectWith(component, '  https://gitlab.com/new-group/team ');

      expect(addGitlabGroup).toHaveBeenCalledWith(PROJECT_UID, 'https://gitlab.com/new-group/team');
      expect(open).toHaveBeenCalledWith(
        ProjectGitlabInstallDialogComponent,
        expect.objectContaining({
          header: PROJECT_GITLAB_GROUP_COPY.dialogTitle,
          data: { fullPath: 'new-group/team', projectName: 'Synthetic Project', installUrl: INSTALL_URL },
        })
      );
      expect(component['addForm'].controls.groupUrl.value).toBe('');
      expect(component['addError']()).toBe('');
    });

    it('closes an open install dialog when the tab is torn down, and not one already dismissed', () => {
      const fixture = TestBed.createComponent(GitlabGroupsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      connectWith(fixture.componentInstance, 'https://gitlab.com/new-group/team');

      fixture.destroy();

      expect(closeDialog).toHaveBeenCalledTimes(1);

      closeDialog.mockClear();
      const reopened = TestBed.createComponent(GitlabGroupsStateComponent);
      reopened.componentRef.setInput('projectUid', PROJECT_UID);
      reopened.componentRef.setInput('projectName', 'Synthetic Project');
      reopened.detectChanges();
      connectWith(reopened.componentInstance, 'https://gitlab.com/new-group/team');
      dialogDestroyed.next(null);

      reopened.destroy();

      expect(closeDialog).not.toHaveBeenCalled();
    });

    it('keeps tracking the newest install dialog when an earlier one is destroyed late', () => {
      const dialogs = [0, 1].map(() => ({ onClose: new Subject<unknown>(), onDestroy: new Subject<null>(), close: vi.fn() }));
      open.mockImplementationOnce(() => dialogs[0]).mockImplementationOnce(() => dialogs[1]);
      const fixture = TestBed.createComponent(GitlabGroupsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      const component = fixture.componentInstance;

      component['openInstall'](NEW_GROUP);
      component['openInstall'](NEW_GROUP);
      expect(dialogs[0].close).toHaveBeenCalledTimes(1);

      dialogs[0].onDestroy.next(null);
      fixture.destroy();

      expect(dialogs[1].close).toHaveBeenCalledTimes(1);
    });

    it('shows PCC’s copy when the group is already in another project, and opens no install step', () => {
      addGitlabGroup.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: PROJECT_CLA_ERROR_CODES.rejected,
                error: 'unable to add or update the GitLab Group/Organization - already taken by another project',
              },
            })
        )
      );
      const component = mount();

      connectWith(component, 'https://gitlab.com/new-group/team');

      expect(component['addError']()).toBe('GitLab group already exists in another project');
      expect(open).not.toHaveBeenCalled();
      expect(component['adding']()).toBe(false);
    });

    it('opens the install step when a timed-out connect did add the group', () => {
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      const component = mount();
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [group(), PENDING, NEW_GROUP] }));

      connectWith(component, 'https://gitlab.com/New-Group/Team');

      expect(open).toHaveBeenCalledWith(
        ProjectGitlabInstallDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ fullPath: 'new-group/team', installUrl: INSTALL_URL }) })
      );
      expect(component['addError']()).toBe('');
      expect(component['adding']()).toBe(false);
    });

    it.each([
      ['timed out', 504, PROJECT_GITLAB_GROUP_COPY.stillConnecting],
      ['failed', 502, PROJECT_GITLAB_GROUP_COPY.addFailed],
    ])('says so when a connect that %s did not add the group, and refreshes the list', (_case, status, error) => {
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      const component = mount();

      connectWith(component, 'https://gitlab.com/new-group/team');
      TestBed.tick();

      expect(component['addError']()).toBe(error);
      expect(open).not.toHaveBeenCalled();
      expect(component['adding']()).toBe(false);
      expect(listGitlabGroups).toHaveBeenCalledTimes(3);
      expect(component['connectingPath']()).toBe(status === 504 ? 'new-group/team' : null);
    });

    it('does not take another project’s group with the same path as this connect succeeding', () => {
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      const component = mount();
      listGitlabGroups.mockReturnValue(
        of({ projectUid: PROJECT_UID, groups: [group({ fullPath: 'new-group/team', ownedByProject: false, installUrl: null })] })
      );

      connectWith(component, 'https://gitlab.com/new-group/team');

      expect(open).not.toHaveBeenCalled();
      expect(component['addError']()).toBe(PROJECT_GITLAB_GROUP_COPY.stillConnecting);
    });

    it('keeps the list and Check again on screen when the lookup after a timeout fails', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      const component = mount();
      listGitlabGroups.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      connectWith(component, 'https://gitlab.com/new-group/team');
      TestBed.tick();

      expect(listGitlabGroups).toHaveBeenCalledTimes(2);
      expect(component['state']().kind).toBe('ready');
      expect(component['connectingPath']()).toBe('new-group/team');
    });

    it('checks again for a timed-out group, and opens the install step once EasyCLA has added it', () => {
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      const component = mount();
      connectWith(component, 'https://gitlab.com/new-group/team');
      TestBed.tick();
      expect(open).not.toHaveBeenCalled();

      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [group(), PENDING, NEW_GROUP] }));
      component['checkAgain']();

      expect(open).toHaveBeenCalledWith(
        ProjectGitlabInstallDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ fullPath: 'new-group/team' }) })
      );
      expect(component['connectingPath']()).toBeNull();
      expect(component['addError']()).toBe('');
    });

    it('keeps saying the group is still connecting when checking again finds nothing yet', () => {
      addGitlabGroup.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
      const component = mount();
      connectWith(component, 'https://gitlab.com/new-group/team');
      TestBed.tick();

      component['checkAgain']();
      TestBed.tick();

      expect(open).not.toHaveBeenCalled();
      expect(component['addError']()).toBe(PROJECT_GITLAB_GROUP_COPY.stillConnecting);
      expect(component['connectingPath']()).toBe('new-group/team');
      expect(component['adding']()).toBe(false);
    });

    it('reloads the list once when the install step is destroyed, however it was dismissed, since GitLab sends no callback', () => {
      const component = mount();
      component['openInstall'](PENDING);
      expect(listGitlabGroups).toHaveBeenCalledTimes(1);

      dialogClosed.next(undefined);
      TestBed.tick();
      expect(listGitlabGroups).toHaveBeenCalledTimes(1);

      dialogDestroyed.next(null);
      dialogDestroyed.next(null);
      TestBed.tick();

      expect(listGitlabGroups).toHaveBeenCalledTimes(2);
    });

    it('keeps the current rows while the list reloads after the install step, and shows loading only on the first load', () => {
      const component = mount();
      component['openInstall'](PENDING);
      listGitlabGroups.mockReturnValue(NEVER);

      dialogDestroyed.next(null);
      TestBed.tick();

      expect(listGitlabGroups).toHaveBeenCalledTimes(2);
      expect(component['state']().kind).toBe('ready');
      expect(component['rows']().map((row) => row.fullPath)).toEqual(['synthetic-group', 'pending-group/sub']);
    });
  });

  describe('render', () => {
    const render = async () => {
      const fixture = TestBed.createComponent(ProjectGitlabGroupsComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
      return { fixture, host, query };
    };

    it('shows each group, with its project count or that it is not connected', async () => {
      const { host, query } = await render();

      const text = (id: string): string | undefined => query(id)?.textContent?.trim();
      expect(host.querySelectorAll('[data-testid^="project-gitlab-group-row-"]')).toHaveLength(2);
      expect(text('project-gitlab-group-name-synthetic-group')).toBe('gitlab.com/synthetic-group');
      expect(text('project-gitlab-group-projects-synthetic-group')).toBe('3 projects');
      expect(query('project-gitlab-group-install-synthetic-group')).toBeNull();
      expect(text('project-gitlab-group-name-pending-group/sub')).toBe('gitlab.com/pending-group/sub');
      expect(query('project-gitlab-group-projects-pending-group/sub')).toBeNull();
      expect(text('project-gitlab-group-not-connected-pending-group/sub')).toContain(PROJECT_GITLAB_GROUP_COPY.notConnected);
      expect(text('project-gitlab-group-install-pending-group/sub')).toContain(PROJECT_GITLAB_GROUP_COPY.install);
    });

    it('shows a connection failure as unreadable, with Install and no project count', async () => {
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [UNREADABLE] }));

      const { query } = await render();

      expect(query('project-gitlab-group-unreadable-unreadable-group')?.textContent?.trim()).toBe(PROJECT_GITLAB_GROUP_COPY.unreadable);
      expect(query('project-gitlab-group-projects-unreadable-group')).toBeNull();
      expect(query('project-gitlab-group-install-unreadable-group')?.textContent).toContain(PROJECT_GITLAB_GROUP_COPY.install);
    });

    it('offers no Install for a group this project does not own, and says it is not managed here', async () => {
      const sibling = group({ fullPath: 'sibling-group', installed: false, connectionStatus: 'no_connection', ownedByProject: false, installUrl: null });
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [sibling] }));

      const { query } = await render();

      expect(query('project-gitlab-group-install-sibling-group')).toBeNull();
      expect(query('project-gitlab-group-other-project-sibling-group')?.textContent?.trim()).toBe(PROJECT_GITLAB_GROUP_COPY.otherProject);
    });

    it('announces loading while the list is on its way', async () => {
      getAccess.mockReturnValue(NEVER);

      const { query } = await render();

      const loading = query('project-gitlab-groups-loading');
      expect(loading?.getAttribute('role')).toBe('status');
      expect(loading?.textContent).toContain(PROJECT_GITLAB_GROUP_COPY.loading);
    });

    it('says when no group has been added', async () => {
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [] }));

      const { query } = await render();

      expect(query('project-gitlab-groups-empty')?.textContent?.trim()).toBe(PROJECT_GITLAB_GROUP_COPY.empty);
    });

    it('renders no Connect form and no Install button while impersonating', async () => {
      impersonating.set(true);

      const { query } = await render();

      expect(query('project-gitlab-groups-add')).toBeNull();
      expect(query('project-gitlab-group-install-pending-group/sub')).toBeNull();
      expect(query('project-gitlab-groups-list')).not.toBeNull();
    });

    it('shows the connect error beside the URL field', async () => {
      const { fixture, query } = await render();
      const input = query('project-gitlab-groups-url')?.querySelector('input') as HTMLInputElement;
      input.value = 'gitlab.com/synthetic-group';
      input.dispatchEvent(new Event('input'));

      (query('project-gitlab-groups-add') as HTMLFormElement).dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      expect(query('project-gitlab-groups-add-error')?.textContent?.trim()).toBe(PROJECT_GITLAB_GROUP_COPY.invalidUrl);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('project-gitlab-groups-url-error');
    });

    it('opens the install step from a group that is not connected', async () => {
      const { query } = await render();

      (query('project-gitlab-group-install-pending-group/sub')?.querySelector('button') as HTMLButtonElement).click();

      expect(open).toHaveBeenCalledWith(
        ProjectGitlabInstallDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ fullPath: 'pending-group/sub' }) })
      );
    });
  });
  describe('enforcement, settings and disassociation (#7436)', () => {
    const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
    const OTHER_CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c2';
    const lastConfirmation = (): Confirmation => confirm.mock.calls.at(-1)?.[0] as Confirmation;

    function repo(overrides: Partial<ProjectGitlabRepository> = {}): ProjectGitlabRepository {
      return {
        gitlabId: '7',
        name: 'free',
        url: 'https://gitlab.com/synthetic-group/free',
        enforced: false,
        reachable: true,
        ownership: 'available',
        claGroupId: null,
        ...overrides,
      };
    }

    const mountFixture = (repositories: ProjectGitlabRepository[], overrides: Partial<ProjectGitlabGroup> = {}) => {
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [group({ repositories, repositoryCount: repositories.length, ...overrides })] }));
      const fixture = TestBed.createComponent(GitlabGroupsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      return fixture;
    };
    const mount = (repositories: ProjectGitlabRepository[], overrides: Partial<ProjectGitlabGroup> = {}): GitlabGroupsStateComponent =>
      mountFixture(repositories, overrides).componentInstance;
    const firstRow = (component: GitlabGroupsStateComponent): ProjectGitlabGroupRow => component['rows']()[0];

    beforeEach(() => {
      getAccess.mockReturnValue(
        of(
          access({
            gitlabOrganizationsView: true,
            gitlabRepositoriesUpdate: true,
            gitlabOrganizationsConfigure: true,
            gitlabOrganizationDelete: true,
          })
        )
      );
    });

    it('asks for confirmation before enforcing, and enforces only on accept', () => {
      const component = mount([repo()]);
      const row = firstRow(component).repositoryRows[0];

      component['onToggleRepository'](row, true);

      expect(lastConfirmation().header).toBe(PROJECT_GITLAB_GROUP_COPY.enforceTitle);
      expect(lastConfirmation().message).toBe(`${PROJECT_GITLAB_GROUP_COPY.enforcePrompt} free?`);
      expect(setGitlabRepositoriesEnforced).not.toHaveBeenCalled();

      lastConfirmation().accept?.();

      expect(setGitlabRepositoriesEnforced).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { gitlabIds: ['7'], enforced: true });
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITLAB_GROUP_COPY.enforced }));
    });

    it('unenforces on accept and writes nothing when the confirmation is rejected', () => {
      const component = mount([repo({ enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID })]);
      const row = firstRow(component).repositoryRows[0];

      component['onToggleRepository'](row, false);
      expect(lastConfirmation().header).toBe(PROJECT_GITLAB_GROUP_COPY.unenforceTitle);
      lastConfirmation().reject?.();
      expect(setGitlabRepositoriesEnforced).not.toHaveBeenCalled();

      component['onToggleRepository'](row, false);
      lastConfirmation().accept?.();
      expect(setGitlabRepositoriesEnforced).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { gitlabIds: ['7'], enforced: false });
    });

    it('shows a repository held by another project or CLA Group as locked, with the reason, and never confirms a toggle on it', () => {
      const component = mount([
        repo({ gitlabId: '8', name: 'theirs', enforced: true, ownership: 'other-project' }),
        repo({ gitlabId: '9', name: 'grouped', enforced: true, ownership: 'this-project', claGroupId: OTHER_CLA_GROUP_ID }),
      ]);
      const [theirs, grouped] = firstRow(component).repositoryRows;

      expect(theirs).toMatchObject({ rowState: 'locked', lockReason: PROJECT_GITHUB_REPO_COPY.lockedOtherProjectEnforced });
      expect(grouped).toMatchObject({ rowState: 'locked', lockReason: PROJECT_GITHUB_REPO_COPY.lockedOtherClaGroup });

      component['onToggleRepository'](theirs, false);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('does not offer enforcement when ACS does not allow updating GitLab repositories', () => {
      getAccess.mockReturnValue(of(access({ gitlabOrganizationsView: true })));
      const component = mount([repo()]);

      component['onToggleRepository'](firstRow(component).repositoryRows[0], true);

      expect(component['canEnforce']()).toBe(false);
      expect(confirm).not.toHaveBeenCalled();
    });

    it('keeps an unreadable group’s stored repositories, allowing unenforcement but not enforcement', () => {
      const component = mount([repo({ gitlabId: '8', name: 'mine', enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID }), repo()], {
        connectionStatus: 'connection_failure',
      });
      const [mine, free] = firstRow(component).repositoryRows;

      expect(firstRow(component).rowState).toBe('unreadable');
      expect(mine).toMatchObject({ reachable: false, rowState: 'unreachable' });

      component['onToggleRepository'](free, true);
      expect(confirm).not.toHaveBeenCalled();

      component['onToggleRepository'](mine, false);
      lastConfirmation().accept?.();
      expect(setGitlabRepositoriesEnforced).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { gitlabIds: ['8'], enforced: false });
    });

    it('opens the settings dialog with GitLab group wording, and closes it when the tab is destroyed', () => {
      const fixture = mountFixture([]);

      fixture.componentInstance['openSettings'](firstRow(fixture.componentInstance));

      const config = open.mock.calls.at(-1)?.[1] as { header: string; data: ProjectGithubOrgSettingsDialogData };
      expect(config.header).toBe(PROJECT_GITLAB_GROUP_COPY.settingsTitle);
      expect(config.data.saveFailed).toBe(PROJECT_GITLAB_GROUP_COPY.settingsSaveFailed);

      fixture.destroy();
      expect(closeDialog).toHaveBeenCalled();
    });

    it('saves group settings through the group config call', () => {
      const component = mount([]);

      component['openSettings'](firstRow(component));

      const data = ((open.mock.calls.at(-1) as unknown[] | undefined)?.[1] as { data: ProjectGithubOrgSettingsDialogData }).data;
      expect(data).toMatchObject({ organizationName: 'synthetic-group', host: 'gitlab.com', config: { autoEnabled: false, branchProtectionEnabled: false } });
      data.save({ autoEnabled: true, branchProtectionEnabled: true }).subscribe();
      expect(updateGitlabGroupConfig).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, 101, { autoEnabled: true, branchProtectionEnabled: true });
    });

    it('lets a confirmed enforce finish and report its result after the tab is left, without reloading the list', () => {
      const response = new Subject<void>();
      setGitlabRepositoriesEnforced.mockReturnValue(response);
      const fixture = mountFixture([repo()]);
      fixture.componentInstance['onToggleRepository'](firstRow(fixture.componentInstance).repositoryRows[0], true);
      lastConfirmation().accept?.();
      const listCalls = listGitlabGroups.mock.calls.length;

      fixture.destroy();
      expect(response.observed).toBe(true);
      response.next();
      response.complete();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITLAB_GROUP_COPY.enforced }));
      expect(listGitlabGroups).toHaveBeenCalledTimes(listCalls);
    });

    it('lets a confirmed disassociate finish and report its result after the tab is left', () => {
      const response = new Subject<void>();
      disassociateGitlabGroup.mockReturnValue(response);
      const fixture = mountFixture([]);
      fixture.componentInstance['disassociate'](firstRow(fixture.componentInstance));
      lastConfirmation().accept?.();

      fixture.destroy();
      expect(response.observed).toBe(true);
      response.next();
      response.complete();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITLAB_GROUP_COPY.disassociated }));
    });

    it('keeps a settings save running when the dialog closes with the tab, and reports its result', () => {
      const response = new Subject<void>();
      updateGitlabGroupConfig.mockReturnValue(response);
      const fixture = mountFixture([]);
      fixture.componentInstance['openSettings'](firstRow(fixture.componentInstance));
      const data = ((open.mock.calls.at(-1) as unknown[] | undefined)?.[1] as { data: ProjectGithubOrgSettingsDialogData }).data;
      const dialogSubscription = data.save({ autoEnabled: true, branchProtectionEnabled: false }).subscribe();

      dialogSubscription.unsubscribe();
      fixture.destroy();
      expect(response.observed).toBe(true);
      response.next();
      response.complete();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITLAB_GROUP_COPY.settingsSaved }));
    });

    it('reloads a tab opened while an earlier tab’s write was in flight once that write settles', () => {
      mount([repo()]);
      const listCalls = listGitlabGroups.mock.calls.length;

      gitlabWriteRevision.update((count) => count + 1);
      TestBed.tick();

      expect(listGitlabGroups.mock.calls.length).toBeGreaterThan(listCalls);
    });

    it('starts no write while an earlier tab’s write is still in flight', () => {
      gitlabWriteInFlight.set(true);
      const component = mount([repo()]);

      expect(component['locked']()).toBe(true);
      component['onToggleRepository'](firstRow(component).repositoryRows[0], true);
      component['disassociate'](firstRow(component));

      expect(confirm).not.toHaveBeenCalled();
    });

    it('locks Disassociate, the switches and settings after an enforce until the reload returns, then refuses from the reloaded rows', () => {
      const reloaded = new Subject<ProjectGitlabGroupList>();
      const component = mount([repo()]);
      component['onToggleRepository'](firstRow(component).repositoryRows[0], true);
      listGitlabGroups.mockReturnValue(reloaded);
      lastConfirmation().accept?.();
      gitlabWriteRevision.update((count) => count + 1);
      TestBed.tick();
      confirm.mockClear();

      expect(component['locked']()).toBe(true);
      component['disassociate'](firstRow(component));
      component['openSettings'](firstRow(component));
      component['onToggleRepository'](firstRow(component).repositoryRows[0], false);
      expect(confirm).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();

      const enforced = repo({ enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID });
      reloaded.next({ projectUid: PROJECT_UID, groups: [group({ repositories: [enforced], repositoryCount: 1 })] });
      TestBed.tick();

      expect(component['locked']()).toBe(false);
      component['disassociate'](firstRow(component));
      expect(lastConfirmation()).toMatchObject({ message: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked, rejectVisible: false });
      expect(disassociateGitlabGroup).not.toHaveBeenCalled();
    });

    it('stays locked when a list requested before the write settled arrives after it', () => {
      const [requestedBefore, requestedAfter] = [new Subject<ProjectGitlabGroupList>(), new Subject<ProjectGitlabGroupList>()];
      const list: ProjectGitlabGroupList = { projectUid: PROJECT_UID, groups: [group({ repositories: [repo()], repositoryCount: 1 })] };
      const component = mount([repo()]);
      listGitlabGroups.mockReturnValueOnce(requestedBefore).mockReturnValueOnce(requestedAfter);
      component['retry']();
      TestBed.tick();
      gitlabWriteRevision.update((count) => count + 1);
      TestBed.tick();

      requestedBefore.next(list);
      TestBed.tick();
      expect(component['locked']()).toBe(true);

      requestedAfter.next(list);
      TestBed.tick();
      expect(component['locked']()).toBe(false);
    });

    it('disables the settings button and Disassociate while locked', async () => {
      gitlabWriteInFlight.set(true);
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups: [group({ repositories: [repo()], repositoryCount: 1 })] }));
      const fixture = TestBed.createComponent(ProjectGitlabGroupsComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const disabled = (testId: string): boolean | undefined =>
        (host.querySelector(`[data-testid="${testId}"]`)?.querySelector('button') as HTMLButtonElement | null)?.disabled;
      expect(disabled('project-gitlab-group-settings-synthetic-group')).toBe(true);
      expect(disabled('project-gitlab-group-disassociate-synthetic-group')).toBe(true);
    });

    it('reports a failed settings save after the tab is left', () => {
      const response = new Subject<void>();
      updateGitlabGroupConfig.mockReturnValue(response);
      const fixture = mountFixture([]);
      fixture.componentInstance['openSettings'](firstRow(fixture.componentInstance));
      const data = ((open.mock.calls.at(-1) as unknown[] | undefined)?.[1] as { data: ProjectGithubOrgSettingsDialogData }).data;
      data.save({ autoEnabled: true, branchProtectionEnabled: false }).subscribe({ error: () => undefined });

      fixture.destroy();
      response.error(new Error('boom'));

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITLAB_GROUP_COPY.settingsSaveFailed }));
    });

    it('refuses to disassociate while any repository is enforced, without calling EasyCLA', () => {
      const component = mount([repo({ enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID })]);

      component['disassociate'](firstRow(component));

      expect(lastConfirmation()).toMatchObject({ message: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked, rejectVisible: false });
      lastConfirmation().accept?.();
      expect(disassociateGitlabGroup).not.toHaveBeenCalled();
    });

    it('disassociates a group with nothing enforced after confirmation', () => {
      const component = mount([repo()]);

      component['disassociate'](firstRow(component));

      expect(lastConfirmation().message).toContain('gitlab.com/synthetic-group');
      lastConfirmation().accept?.();
      expect(disassociateGitlabGroup).toHaveBeenCalledWith(PROJECT_UID, 'synthetic-group');
    });

    it('offers Disassociate on a group that is not authorized yet, and sends its full path', () => {
      const component = mount([], { groupId: 0, fullPath: 'pending-group/sub', installed: false, connectionStatus: 'no_connection' });

      expect(component['canDisassociate']()).toBe(true);
      expect(firstRow(component).ownedByProject).toBe(true);
      component['disassociate'](firstRow(component));
      lastConfirmation().accept?.();

      expect(disassociateGitlabGroup).toHaveBeenCalledWith(PROJECT_UID, 'pending-group/sub');
    });

    it('asks to unenforce first when the server refuses because repositories are still enabled', () => {
      disassociateGitlabGroup.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { code: PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories } }))
      );
      const component = mount([repo()]);

      component['disassociate'](firstRow(component));
      lastConfirmation().accept?.();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITLAB_GROUP_COPY.disassociateBlocked }));
    });
  });

  describe('repository paging (#7605)', () => {
    const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

    const repositories = (prefix: string, count: number): ProjectGitlabRepository[] =>
      Array.from({ length: count }, (_, index) => {
        const name = `${prefix}-${String(index + 1).padStart(2, '0')}`;
        return {
          gitlabId: String(index + 1),
          name,
          url: `https://gitlab.com/${prefix}/${name}`,
          enforced: false,
          reachable: true,
          ownership: 'available',
          claGroupId: null,
        };
      });

    const render = async (groups: ProjectGitlabGroup[]) => {
      getAccess.mockReturnValue(of(access({ gitlabOrganizationsView: true, gitlabRepositoriesUpdate: true })));
      listGitlabGroups.mockReturnValue(of({ projectUid: PROJECT_UID, groups }));
      const fixture = TestBed.createComponent(ProjectGitlabGroupsComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const table = (fullPath: string): HTMLElement | null => host.querySelector(`[data-testid="project-gitlab-group-repos-table-${fullPath}"]`);
      const rowNames = (fullPath: string): string[] =>
        Array.from(table(fullPath)?.querySelectorAll('[data-testid^="project-gitlab-repo-row-"]') ?? []).map(
          (row) => row.getAttribute('data-testid')?.replace('project-gitlab-repo-row-', '') ?? ''
        );
      return { fixture, table, rowNames };
    };

    const pagedGroup = (fullPath: string, count: number): ProjectGitlabGroup =>
      group({ fullPath, repositories: repositories(fullPath, count), repositoryCount: count });

    it('shows every repository with no paginator when a group has one page or less', async () => {
      const { table, rowNames } = await render([pagedGroup('small-group', PROJECT_GITLAB_REPOS_PAGE_SIZE)]);

      expect(rowNames('small-group')).toHaveLength(PROJECT_GITLAB_REPOS_PAGE_SIZE);
      expect(table('small-group')?.querySelector('.p-paginator')).toBeNull();
    });

    it('shows one page at a time, and the rest on the next page, for a larger group', async () => {
      const { fixture, table, rowNames } = await render([pagedGroup('large-group', 25)]);

      expect(rowNames('large-group')).toHaveLength(PROJECT_GITLAB_REPOS_PAGE_SIZE);
      expect(rowNames('large-group')[0]).toBe('large-group-01');
      expect(table('large-group')?.querySelector('.p-paginator')).not.toBeNull();

      (table('large-group')?.querySelector('.p-paginator-next') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(rowNames('large-group')).toEqual(['large-group-21', 'large-group-22', 'large-group-23', 'large-group-24', 'large-group-25']);
    });

    it('pages each group on its own', async () => {
      const { fixture, table, rowNames } = await render([pagedGroup('large-group', 25), pagedGroup('other-group', 3)]);

      expect(table('other-group')?.querySelector('.p-paginator')).toBeNull();
      (table('large-group')?.querySelector('.p-paginator-next') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(rowNames('large-group')).toHaveLength(5);
      expect(rowNames('other-group')).toEqual(['other-group-01', 'other-group-02', 'other-group-03']);
    });

    it('enforces the repository whose switch was turned on a later page', async () => {
      const { fixture, table } = await render([pagedGroup('large-group', 25)]);
      (table('large-group')?.querySelector('.p-paginator-next') as HTMLButtonElement).click();
      fixture.detectChanges();
      const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
      const componentConfirm = vi.spyOn(confirmationService, 'confirm').mockReturnValue(confirmationService);

      const toggle = fixture.debugElement
        .queryAll(By.directive(ToggleComponent))
        .find((element) => (element.componentInstance as ToggleComponent).dataTest() === 'project-gitlab-repo-enforce-large-group-22');
      (toggle?.componentInstance as ToggleComponent).checkedChange.emit(true);

      expect(componentConfirm).toHaveBeenCalledTimes(1);
      (componentConfirm.mock.calls[0][0] as Confirmation).accept?.();

      expect(setGitlabRepositoriesEnforced).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { gitlabIds: ['22'], enforced: true });
    });
  });
});
