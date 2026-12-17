// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '@environments/environment';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_PERMISSION_CHECKS, PROJECT_GITHUB_ORG_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaAccess, ProjectClaPermissions, ProjectGithubOrganization } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGithubOrganizationsComponent } from './project-github-organizations.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';

/** State-only: the same component with no template, for flows that need no DOM. */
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
    branchProtectionEnabled: false,
    repositoryCount: 3,
    ...overrides,
  };
}

describe('ProjectGithubOrganizationsComponent (#6711)', () => {
  const impersonating = signal(false);
  let getAccess: ReturnType<typeof vi.fn>;
  let listGithubOrganizations: ReturnType<typeof vi.fn>;
  let addGithubOrganization: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    impersonating.set(false);
    getAccess = vi.fn(() => of(access({ githubOrganizationsView: true, githubOrganizationsCreate: true })));
    listGithubOrganizations = vi.fn(() =>
      of({
        projectUid: PROJECT_UID,
        organizations: [
          organization(),
          organization({ organizationName: 'pending-org', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 }),
        ],
      })
    );
    addGithubOrganization = vi.fn(() =>
      of(organization({ organizationName: 'new-org', installed: false, connectionStatus: 'no_connection', repositoryCount: 0 }))
    );
    add = vi.fn();
    copy = vi.fn(() => true);

    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: ProjectEasyclaService, useValue: { getAccess, listGithubOrganizations, addGithubOrganization } },
        { provide: UserService, useValue: { impersonating } },
        { provide: MessageService, useValue: { add } },
        { provide: Clipboard, useValue: { copy } },
      ],
    });
  });

  describe('state', () => {
    const mount = (): GithubOrganizationsStateComponent => {
      const fixture = TestBed.createComponent(GithubOrganizationsStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      return fixture.componentInstance;
    };

    it('lists the organizations and offers Add to a caller ACS allows to create them', () => {
      const component = mount();

      expect(listGithubOrganizations).toHaveBeenCalledWith(PROJECT_UID);
      expect(component['organizations']().map((org) => org.organizationName)).toEqual(['synthetic-org', 'pending-org']);
      expect(component['canAdd']()).toBe(true);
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
      listGithubOrganizations.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      const component = mount();
      expect(component['state']()).toEqual({ kind: 'unavailable' });

      component['retry']();
      TestBed.tick();

      expect(component['state']().kind).toBe('ready');
    });

    it.each([
      ['a name GitHub would refuse', '-bad--name-', PROJECT_GITHUB_ORG_COPY.invalidName],
      ['an empty name', '   ', PROJECT_GITHUB_ORG_COPY.invalidName],
      ['an organization already listed, in any case', 'Synthetic-Org', PROJECT_GITHUB_ORG_COPY.duplicate],
    ])('refuses %s without asking EasyCLA', (_case, name, error) => {
      const component = mount();
      component['nameControl'].setValue(name);

      component['connect']();

      expect(component['addError']()).toBe(error);
      expect(addGithubOrganization).not.toHaveBeenCalled();
    });

    it('adds the trimmed name, then opens the install step for it', () => {
      const component = mount();
      component['nameControl'].setValue('  new-org ');

      component['connect']();

      expect(addGithubOrganization).toHaveBeenCalledWith(PROJECT_UID, 'new-org');
      expect(component['installOrganization']()).toBe('new-org');
      expect(component['nameControl'].value).toBe('');
      expect(component['addError']()).toBe('');
    });

    it('shows PCC’s copy when EasyCLA refuses the name, and opens no install step', () => {
      addGithubOrganization.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: 'github organization name not found' } }))
      );
      const component = mount();
      component['nameControl'].setValue('new-org');

      component['connect']();

      expect(component['addError']()).toBe('GitHub organization name not found, please ensure it is correct');
      expect(component['installOrganization']()).toBeNull();
      expect(component['adding']()).toBe(false);
    });

    it('reloads the list when the install step closes, since GitHub sends no callback', () => {
      const component = mount();
      component['openInstall']('pending-org');

      component['closeInstall']();
      TestBed.tick();

      expect(component['installOrganization']()).toBeNull();
      expect(listGithubOrganizations).toHaveBeenCalledTimes(2);
    });

    it('copies install steps naming the project, the organization and this environment’s app address', () => {
      const component = mount();
      component['openInstall']('pending-org');

      component['copyInstructions']();

      const text = copy.mock.calls[0][0] as string;
      expect(text).toContain('GitHub organization "pending-org" so Synthetic Project can check');
      expect(text).toContain(`1. Go to ${environment.urls.easyclaGithubApp}`);
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITHUB_ORG_COPY.copied }));
    });

    it('says so when the clipboard refuses', () => {
      copy.mockReturnValue(false);
      const component = mount();
      component['openInstall']('pending-org');

      component['copyInstructions']();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITHUB_ORG_COPY.copyFailed }));
    });
  });

  describe('render', () => {
    const render = async () => {
      const fixture = TestBed.createComponent(ProjectGithubOrganizationsComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const query = (id: string, root: ParentNode = host): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
      return { fixture, host, query };
    };

    it('shows each organization, with its repository count or that the app is not installed', async () => {
      const { host } = await render();

      const rows = Array.from(host.querySelectorAll('[data-testid="project-github-org"]')).map((row) => row.textContent?.replace(/\s+/g, ' ').trim());
      expect(rows[0]).toBe('github.com/synthetic-org 3 repositories');
      expect(rows[1]).toContain('github.com/pending-org');
      expect(rows[1]).toContain(PROJECT_GITHUB_ORG_COPY.appNotInstalled);
      expect(rows[1]).toContain(PROJECT_GITHUB_ORG_COPY.install);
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
      expect(query('project-github-org-install')).toBeNull();
      expect(query('project-github-orgs-list')).not.toBeNull();
    });

    it('shows the add error beside the name field', async () => {
      const { fixture, query } = await render();
      const input = query('project-github-orgs-name') as HTMLInputElement;
      input.value = 'bad--name';
      input.dispatchEvent(new Event('input'));

      (query('project-github-orgs-add') as HTMLFormElement).dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      expect(query('project-github-orgs-add-error')?.textContent?.trim()).toBe(PROJECT_GITHUB_ORG_COPY.invalidName);
      expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    it('opens the install dialog with this environment’s app in a new tab', async () => {
      const { fixture, query } = await render();

      (query('project-github-org-install')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();

      const link = query('project-github-install-app', document.body)?.querySelector('a');
      expect(query('project-github-install-organization', document.body)?.textContent).toContain('github.com/pending-org');
      expect(link?.getAttribute('href')).toBe(environment.urls.easyclaGithubApp);
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(query('project-github-install-done', document.body)?.textContent).toContain(PROJECT_GITHUB_ORG_COPY.done);
    });
  });
});
