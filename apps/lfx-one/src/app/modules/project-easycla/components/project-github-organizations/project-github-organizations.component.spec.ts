// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '@environments/environment';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_PERMISSION_CHECKS, PROJECT_GITHUB_ORG_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaAccess, ProjectClaPermissions, ProjectGithubOrganization } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGithubInstallDialogComponent } from '../project-github-install-dialog/project-github-install-dialog.component';
import { ProjectGithubOrganizationsComponent } from './project-github-organizations.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

@Component({ selector: 'lfx-project-github-organizations-state', template: '' })
class GithubOrganizationsStateComponent extends ProjectGithubOrganizationsComponent {}

function access(permissions: Partial<ProjectClaPermissions>): ProjectClaAccess {
  const none = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...none, ...permissions }, isLfStaff: false };
}

function organization(overrides: Partial<ProjectGithubOrganization> = {}): ProjectGithubOrganization {
  return {
    organizationName: 'synthetic-org',
    installed: true,
    connectionStatus: 'connected',
    autoEnabled: false,
    autoEnabledClaGroupId: '',
    autoEnabledClaGroupName: '',
    branchProtectionEnabled: false,
    repositoryCount: 3,
    configureUrl: null,
    repositories: [],
    ...overrides,
  };
}

const PENDING = organization({ organizationName: 'pending-org', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 });
const UNREADABLE = organization({ organizationName: 'unreadable-org', installed: true, connectionStatus: 'connection_failure', repositoryCount: 0 });

describe('ProjectGithubOrganizationsComponent (#6711)', () => {
  const impersonating = signal(false);
  const writeRevisions = signal<Record<string, number>>({});
  const githubWriteRevision = (projectUid: string): number => writeRevisions()[projectUid] ?? 0;
  const githubWriteInFlight = (): boolean => false;
  let getAccess: ReturnType<typeof vi.fn>;
  let listGithubOrganizations: ReturnType<typeof vi.fn>;
  let addGithubOrganization: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let dialogClosed: Subject<unknown>;
  let dialogDestroyed: Subject<null>;

  beforeEach(() => {
    impersonating.set(false);
    writeRevisions.set({});
    dialogClosed = new Subject<unknown>();
    dialogDestroyed = new Subject<null>();
    getAccess = vi.fn(() => of(access({ githubOrganizationsView: true, githubOrganizationsCreate: true })));
    listGithubOrganizations = vi.fn(() => of({ projectUid: PROJECT_UID, organizations: [organization(), PENDING] }));
    addGithubOrganization = vi.fn(() =>
      of(organization({ organizationName: 'new-org', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 }))
    );
    open = vi.fn(() => ({ onClose: dialogClosed, onDestroy: dialogDestroyed }));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProjectEasyclaService,
          useValue: { getAccess, listGithubOrganizations, addGithubOrganization, githubWriteRevision, githubWriteInFlight },
        },
        { provide: UserService, useValue: { impersonating } },
        { provide: DialogService, useValue: { open } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
  });

  describe('state', () => {
    const mount = (): GithubOrganizationsStateComponent => {
      const fixture = TestBed.createComponent(GithubOrganizationsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    it('lists the organizations with their repository counts, and offers Add to a caller ACS allows to create them', () => {
      const component = mount();

      expect(listGithubOrganizations).toHaveBeenCalledWith(PROJECT_UID);
      expect(component['rows']().map((row) => [row.organizationName, row.repositoryLabel])).toEqual([
        ['synthetic-org', '3 repositories'],
        ['pending-org', '0 repositories'],
      ]);
      expect(component['canAdd']()).toBe(true);
    });

    it('gives each organization a row state from its connection status', () => {
      listGithubOrganizations.mockReturnValue(
        of({
          projectUid: PROJECT_UID,
          organizations: [
            organization({ organizationName: 'connected-org' }),
            organization({ organizationName: 'partial-org', connectionStatus: 'partial_connection' }),
            UNREADABLE,
            PENDING,
          ],
        })
      );

      const rows = mount()['rows']();

      expect(rows.map((row) => [row.organizationName, row.rowState])).toEqual([
        ['connected-org', 'installed'],
        ['partial-org', 'installed'],
        ['unreadable-org', 'unreadable'],
        ['pending-org', 'not-installed'],
      ]);
    });

    it('names each Install button with its visible label first, then the organization', () => {
      expect(mount()['rows']()[1].installLabel).toBe(`${PROJECT_GITHUB_ORG_COPY.install} for github.com/pending-org`);
    });

    it('says "1 repository" for one', () => {
      listGithubOrganizations.mockReturnValue(of({ projectUid: PROJECT_UID, organizations: [organization({ repositoryCount: 1 })] }));
      expect(mount()['rows']()[0].repositoryLabel).toBe('1 repository');
    });

    it('does not ask EasyCLA for the list when ACS does not allow viewing GitHub organizations', () => {
      getAccess.mockReturnValue(of(access({ githubOrganizationsCreate: true })));

      const component = mount();

      expect(component['state']()).toEqual({ kind: 'no-access' });
      expect(listGithubOrganizations).not.toHaveBeenCalled();
    });

    it.each([
      ['ACS does not allow creating', () => getAccess.mockReturnValue(of(access({ githubOrganizationsView: true })))],
      ['the caller is impersonating', () => impersonating.set(true)],
    ])('offers no Add when %s', (_case, arrange) => {
      arrange();
      expect(mount()['canAdd']()).toBe(false);
    });

    it('reads a failed list as unavailable, and reads again on retry', () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listGithubOrganizations.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      const component = mount();
      expect(component['state']()).toEqual({ kind: 'unavailable' });

      component['retry']();
      TestBed.tick();

      expect(component['state']().kind).toBe('ready');
    });

    it('reads a list EasyCLA refuses as no access, with no retry', () => {
      listGithubOrganizations.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      expect(mount()['state']()).toEqual({ kind: 'no-access' });
    });

    it.each([
      ['a name GitHub would refuse', '-bad--name-', PROJECT_GITHUB_ORG_COPY.invalidName],
      ['an empty name', '   ', PROJECT_GITHUB_ORG_COPY.invalidName],
      ['an organization already listed, in any case', 'Synthetic-Org', PROJECT_GITHUB_ORG_COPY.duplicate],
    ])('refuses %s without asking EasyCLA', (_case, name, error) => {
      const component = mount();
      component['addForm'].controls.organizationName.setValue(name);

      component['connect']();

      expect(component['addError']()).toBe(error);
      expect(addGithubOrganization).not.toHaveBeenCalled();
    });

    it('sends nothing while impersonating, even when the form is submitted', () => {
      impersonating.set(true);
      const component = mount();
      component['addForm'].controls.organizationName.setValue('new-org');

      component['connect']();

      expect(addGithubOrganization).not.toHaveBeenCalled();
    });

    it('adds the trimmed name, then opens the install step for it with this environment’s app', () => {
      const component = mount();
      component['addForm'].controls.organizationName.setValue('  new-org ');

      component['connect']();

      expect(addGithubOrganization).toHaveBeenCalledWith(PROJECT_UID, 'new-org');
      expect(open).toHaveBeenCalledWith(
        ProjectGithubInstallDialogComponent,
        expect.objectContaining({
          header: PROJECT_GITHUB_ORG_COPY.dialogTitle,
          data: { organizationName: 'new-org', projectName: 'Synthetic Project', appUrl: environment.urls.easyclaGithubApp },
        })
      );
      expect(component['addForm'].controls.organizationName.value).toBe('');
      expect(component['addError']()).toBe('');
    });

    it('shows PCC’s copy when EasyCLA refuses the name, and opens no install step', () => {
      addGithubOrganization.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: 'github organization name not found' } }))
      );
      const component = mount();
      component['addForm'].controls.organizationName.setValue('new-org');

      component['connect']();

      expect(component['addError']()).toBe('GitHub organization name not found, please ensure it is correct');
      expect(open).not.toHaveBeenCalled();
      expect(component['adding']()).toBe(false);
    });

    it('reloads the list once when the install step is destroyed, however it was dismissed, since GitHub sends no callback', () => {
      const component = mount();
      component['openInstall']('pending-org');
      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);

      dialogClosed.next(undefined);
      TestBed.tick();
      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);

      dialogDestroyed.next(null);
      dialogDestroyed.next(null);
      TestBed.tick();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
    });

    it('keeps the current rows while the list reloads after the install step, and shows loading only on the first load', () => {
      const component = mount();
      component['openInstall']('pending-org');
      listGithubOrganizations.mockReturnValue(NEVER);

      dialogDestroyed.next(null);
      TestBed.tick();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
      expect(component['state']().kind).toBe('ready');
      expect(component['rows']().map((row) => row.organizationName)).toEqual(['synthetic-org', 'pending-org']);
    });

    it('reloads the list, keeping the current rows, when a GitHub write for this project settles (#7604)', () => {
      const component = mount();
      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);
      listGithubOrganizations.mockReturnValue(NEVER);

      writeRevisions.set({ [PROJECT_UID]: 1 });
      TestBed.tick();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
      expect(component['state']().kind).toBe('ready');
    });

    it('tags a list requested before a GitHub write settled with the earlier write revision, even when it arrives after (#7604)', () => {
      const early = new Subject<{ projectUid: string; organizations: ProjectGithubOrganization[] }>();
      listGithubOrganizations.mockReturnValueOnce(early).mockReturnValue(of({ projectUid: PROJECT_UID, organizations: [organization()] }));
      const component = mount();
      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);

      writeRevisions.set({ [PROJECT_UID]: 1 });
      early.next({ projectUid: PROJECT_UID, organizations: [organization()] });

      expect(component['state']().kind).toBe('ready');
      expect(component['listWriteRevision']()).toBe(0);

      TestBed.tick();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
      expect(component['listWriteRevision']()).toBe(1);
    });

    it('does not reload the list when a GitHub write settles in another project (#7604)', () => {
      mount();
      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);

      writeRevisions.set({ 'another-project': 1 });
      TestBed.tick();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(1);
    });
  });

  describe('selected organization and repository permissions', () => {
    const mount = (): GithubOrganizationsStateComponent => {
      const fixture = TestBed.createComponent(GithubOrganizationsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    it('selects the first organization, then the one picked, and keeps it across a reload', () => {
      const component = mount();
      expect(component['selected']()?.organizationName).toBe('synthetic-org');

      component['select']('PENDING-ORG');
      expect(component['selected']()?.organizationName).toBe('pending-org');

      component['retry']();
      TestBed.tick();
      expect(component['selected']()?.organizationName).toBe('pending-org');
    });

    it('moves the list revision on each fresh list, but not when another organization is picked', () => {
      const component = mount();
      const loaded = component['listRevision']();

      component['select']('pending-org');
      expect(component['listRevision']()).toBe(loaded);

      component['retry']();
      TestBed.tick();
      expect(component['listRevision']()).toBe(loaded + 1);
    });

    it('falls back to the first organization when the picked one is gone', () => {
      const component = mount();
      component['select']('pending-org');
      listGithubOrganizations.mockReturnValue(of({ projectUid: PROJECT_UID, organizations: [organization()] }));

      component['retry']();
      TestBed.tick();

      expect(component['selected']()?.organizationName).toBe('synthetic-org');
    });

    it.each([
      [{ githubRepositoriesCreate: true, githubRepositoryRemove: true }, true, false],
      [{ githubRepositoriesCreate: true }, false, false],
      [{ githubRepositoryRemove: true }, false, false],
      [{ githubOrganizationRemove: true }, false, true],
    ])('reads repository permissions %j as enforce %s, disassociate %s', (permissions, canEnforce, canDisassociate) => {
      getAccess.mockReturnValue(of(access({ githubOrganizationsView: true, ...permissions })));

      const component = mount();

      expect(component['canEnforce']()).toBe(canEnforce);
      expect(component['canDisassociate']()).toBe(canDisassociate);
    });

    it('allows no repository write while impersonating', () => {
      impersonating.set(true);
      getAccess.mockReturnValue(
        of(access({ githubOrganizationsView: true, githubRepositoriesCreate: true, githubRepositoryRemove: true, githubOrganizationRemove: true }))
      );

      const component = mount();

      expect(component['canEnforce']()).toBe(false);
      expect(component['canDisassociate']()).toBe(false);
    });
  });

  describe('render', () => {
    const render = async () => {
      const fixture = TestBed.createComponent(ProjectGithubOrganizationsComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
      return { fixture, host, query };
    };

    it('shows each organization, with its repository count or that the app is not installed', async () => {
      const { host, query } = await render();

      const text = (id: string): string | undefined => query(id)?.textContent?.trim();
      expect(host.querySelectorAll('[data-testid^="project-github-org-row-"]')).toHaveLength(2);
      expect(text('project-github-org-name-synthetic-org')).toBe('github.com/synthetic-org');
      expect(text('project-github-org-repositories-synthetic-org')).toBe('3 repositories');
      expect(query('project-github-org-not-installed-synthetic-org')).toBeNull();
      expect(query('project-github-org-install-synthetic-org')).toBeNull();
      expect(text('project-github-org-name-pending-org')).toBe('github.com/pending-org');
      expect(query('project-github-org-repositories-pending-org')).toBeNull();
      expect(text('project-github-org-not-installed-pending-org')).toContain(PROJECT_GITHUB_ORG_COPY.appNotInstalled);
      expect(text('project-github-org-install-pending-org')).toContain(PROJECT_GITHUB_ORG_COPY.install);
    });

    it('shows a connection failure as unreadable, explained to screen readers, with Install and no repository count', async () => {
      listGithubOrganizations.mockReturnValue(of({ projectUid: PROJECT_UID, organizations: [UNREADABLE] }));

      const { query } = await render();

      const tag = query('project-github-org-unreadable-unreadable-org');
      expect(tag?.textContent?.trim()).toBe(PROJECT_GITHUB_ORG_COPY.unreadable);
      expect(tag?.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
        `${PROJECT_GITHUB_ORG_COPY.unreadable} — ${PROJECT_GITHUB_ORG_COPY.unreadableDetail}`
      );
      expect(tag?.querySelector('[aria-label]')?.getAttribute('tabindex')).toBe('0');
      expect(query('project-github-org-repositories-unreadable-org')).toBeNull();
      expect(query('project-github-org-not-installed-unreadable-org')).toBeNull();
      expect(query('project-github-org-install-unreadable-org')?.textContent).toContain(PROJECT_GITHUB_ORG_COPY.install);
    });

    it('keeps the focused Install button on screen while the list reloads after the install step', async () => {
      const { fixture, query } = await render();
      const button = query('project-github-org-install-pending-org')?.querySelector('button') as HTMLButtonElement;
      button.focus();
      button.click();
      listGithubOrganizations.mockReturnValue(NEVER);

      dialogDestroyed.next(null);
      TestBed.tick();
      fixture.detectChanges();

      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
      expect(query('project-github-orgs-loading')).toBeNull();
      expect(query('project-github-org-install-pending-org')?.querySelector('button')).toBe(button);
      expect(document.activeElement).toBe(button);
    });

    it('announces loading while the list is on its way', async () => {
      getAccess.mockReturnValue(NEVER);

      const { query } = await render();

      const loading = query('project-github-orgs-loading');
      expect(loading?.getAttribute('role')).toBe('status');
      expect(loading?.textContent).toContain(PROJECT_GITHUB_ORG_COPY.loading);
    });

    it('says when no organization has been added', async () => {
      listGithubOrganizations.mockReturnValue(of({ projectUid: PROJECT_UID, organizations: [] }));

      const { query } = await render();

      expect(query('project-github-orgs-empty')?.textContent?.trim()).toBe(PROJECT_GITHUB_ORG_COPY.empty);
    });

    it('renders no Add form and no Install button while impersonating', async () => {
      impersonating.set(true);

      const { query } = await render();

      expect(query('project-github-orgs-add')).toBeNull();
      expect(query('project-github-org-install-pending-org')).toBeNull();
      expect(query('project-github-orgs-list')).not.toBeNull();
    });

    it('shows the add error beside the name field', async () => {
      const { fixture, query } = await render();
      const input = query('project-github-orgs-name')?.querySelector('input') as HTMLInputElement;
      input.value = 'bad--name';
      input.dispatchEvent(new Event('input'));

      (query('project-github-orgs-add') as HTMLFormElement).dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      expect(query('project-github-orgs-add-error')?.textContent?.trim()).toBe(PROJECT_GITHUB_ORG_COPY.invalidName);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('project-github-orgs-name-error');
    });

    it('shows the selected organization’s panel and switches it when another organization is picked', async () => {
      const { fixture, query } = await render();

      expect(query('project-github-org-name-synthetic-org')?.getAttribute('aria-pressed')).toBe('true');
      expect(query('project-github-repos')?.getAttribute('aria-label')).toBe('github.com/synthetic-org');

      (query('project-github-org-name-pending-org') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(query('project-github-org-name-pending-org')?.getAttribute('aria-pressed')).toBe('true');
      expect(query('project-github-repos-not-installed')).not.toBeNull();
    });

    it('opens the install step from an organization without the app', async () => {
      const { query } = await render();

      (query('project-github-org-install-pending-org')?.querySelector('button') as HTMLButtonElement).click();

      expect(open).toHaveBeenCalledWith(
        ProjectGithubInstallDialogComponent,
        expect.objectContaining({ data: expect.objectContaining({ organizationName: 'pending-org' }) })
      );
    });
  });
});
