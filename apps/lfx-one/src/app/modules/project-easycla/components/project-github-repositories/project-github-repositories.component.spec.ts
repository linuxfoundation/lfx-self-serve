// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { GITHUB_REPOSITORY_ENFORCE_MAX, PROJECT_CLA_ERROR_CODES, PROJECT_GITHUB_REPO_COPY } from '@lfx-one/shared/constants';
import type { ProjectGithubOrganization, ProjectGithubRepository } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { ProjectGithubOrgSettingsDialogComponent } from '../project-github-org-settings-dialog/project-github-org-settings-dialog.component';
import { ProjectGithubRepositoriesComponent } from './project-github-repositories.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const OTHER_GROUP_ID = '00000000-0000-4000-8000-0000000000c2';
const CONFIGURE_URL = 'https://github.com/organizations/synthetic-org/settings/installations/7';

@Component({ selector: 'lfx-project-github-repositories-state', template: '' })
class GithubRepositoriesStateComponent extends ProjectGithubRepositoriesComponent {}

function repo(overrides: Partial<ProjectGithubRepository> = {}): ProjectGithubRepository {
  return {
    repositoryId: '',
    githubId: '101',
    name: 'synthetic-org/free',
    enforced: false,
    reachable: true,
    ownership: 'available',
    claGroupId: null,
    ...overrides,
  };
}

const FREE = repo();
const HERE = repo({ repositoryId: 'r-here', githubId: '102', name: 'synthetic-org/here', enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID });
const ELSEWHERE = repo({ repositoryId: 'r-elsewhere', githubId: '103', name: 'synthetic-org/elsewhere', enforced: true, ownership: 'other-project' });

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
    configureUrl: CONFIGURE_URL,
    repositories: [FREE, HERE, ELSEWHERE],
    ...overrides,
  };
}

describe('ProjectGithubRepositoriesComponent (#6711)', () => {
  const writeInFlight = signal(false);
  const githubWriteInFlight = (projectUid: string): boolean => projectUid === PROJECT_UID && writeInFlight();
  const writeRevisions = signal<Record<string, number>>({});
  const githubWriteRevision = (projectUid: string): number => writeRevisions()[projectUid] ?? 0;
  let trackGithubWrites: ReturnType<typeof vi.fn>;
  let enforceGithubRepositories: ReturnType<typeof vi.fn>;
  let unenforceGithubRepository: ReturnType<typeof vi.fn>;
  let updateGithubOrganizationConfig: ReturnType<typeof vi.fn>;
  let disassociateGithubOrganization: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let windowOpen: MockInstance<typeof window.open>;
  let confirmationService: ConfirmationService;
  let confirm: MockInstance<(confirmation: Confirmation) => ConfirmationService>;

  const lastConfirmation = (): Confirmation => confirm.mock.calls.at(-1)?.[0] as Confirmation;

  beforeEach(() => {
    writeInFlight.set(false);
    writeRevisions.set({});
    trackGithubWrites = vi.fn((_projectUid: string, writes: Observable<void>) => writes);
    enforceGithubRepositories = vi.fn(() => of(undefined));
    unenforceGithubRepository = vi.fn(() => of(undefined));
    updateGithubOrganizationConfig = vi.fn(() => of(undefined));
    disassociateGithubOrganization = vi.fn(() => of(undefined));
    add = vi.fn();
    open = vi.fn();
    windowOpen = vi.spyOn(window, 'open').mockImplementation(() => null);
    confirmationService = new ConfirmationService();
    confirm = vi.spyOn(confirmationService, 'confirm');

    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        {
          provide: ProjectEasyclaService,
          useValue: {
            enforceGithubRepositories,
            unenforceGithubRepository,
            updateGithubOrganizationConfig,
            disassociateGithubOrganization,
            githubWriteInFlight,
            githubWriteRevision,
            trackGithubWrites,
          },
        },
        { provide: ConfirmationService, useValue: confirmationService },
        { provide: MessageService, useValue: { add } },
        { provide: DialogService, useValue: { open } },
      ],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  describe('state', () => {
    const mount = (org = organization(), permissions = { canEnforce: true, canManage: true, canDisassociate: true }) => {
      const fixture = TestBed.createComponent(GithubRepositoriesStateComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.componentRef.setInput('githubOrg', org);
      fixture.componentRef.setInput('canEnforce', permissions.canEnforce);
      fixture.componentRef.setInput('canManage', permissions.canManage);
      fixture.componentRef.setInput('canDisassociate', permissions.canDisassociate);
      const changed = vi.fn();
      fixture.componentInstance.changed.subscribe(changed);
      fixture.detectChanges();
      return { component: fixture.componentInstance, changed, fixture };
    };

    it('builds each row with its state, lock reason, GitHub link and switch label', () => {
      const rows = mount().component['rows']();

      expect(rows.map((row) => [row.name, row.rowState, row.lockReason])).toEqual([
        ['synthetic-org/free', 'enforceable', ''],
        ['synthetic-org/here', 'enforced', ''],
        ['synthetic-org/elsewhere', 'locked', PROJECT_GITHUB_REPO_COPY.lockedOtherProjectEnforced],
      ]);
      expect(rows[0].url).toBe('https://github.com/synthetic-org/free');
      expect(rows[0].switchLabel).toBe(`${PROJECT_GITHUB_REPO_COPY.enforceFor} synthetic-org/free`);
    });

    it('enforces one repository for the CLA Group after confirmation, then asks for a reload', () => {
      const { component, changed } = mount();

      component['onToggle'](component['rows']()[0], true);
      expect(lastConfirmation().header).toBe(PROJECT_GITHUB_REPO_COPY.enforceTitle);
      expect(lastConfirmation().message).toBe(`${PROJECT_GITHUB_REPO_COPY.enforcePrompt} synthetic-org/free?`);
      expect(enforceGithubRepositories).not.toHaveBeenCalled();

      lastConfirmation().accept?.();

      expect(enforceGithubRepositories).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { organizationName: 'synthetic-org', githubIds: ['101'] });
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITHUB_REPO_COPY.enforced }));
      expect(changed).toHaveBeenCalledTimes(1);
    });

    it('unenforces one repository by its EasyCLA id after confirmation', () => {
      const { component } = mount();

      component['onToggle'](component['rows']()[1], false);
      expect(lastConfirmation().header).toBe(PROJECT_GITHUB_REPO_COPY.unenforceTitle);
      lastConfirmation().accept?.();

      expect(unenforceGithubRepository).toHaveBeenCalledWith(PROJECT_UID, 'r-here');
    });

    it('keeps the switches locked after a write until the reloaded list arrives, then unenforces by the new id', () => {
      const { component, fixture } = mount(organization({ repositories: [FREE] }));

      component['onToggle'](component['rows']()[0], true);
      lastConfirmation().accept?.();
      confirm.mockClear();

      expect(component['locked']()).toBe(true);
      component['onToggle'](component['rows']()[0], false);
      expect(confirm).not.toHaveBeenCalled();
      expect(unenforceGithubRepository).not.toHaveBeenCalled();

      const enforcedFree = { ...FREE, repositoryId: 'r-free', enforced: true, ownership: 'this-project' as const, claGroupId: CLA_GROUP_ID };
      fixture.componentRef.setInput('githubOrg', organization({ repositories: [enforcedFree] }));
      fixture.componentRef.setInput('listRevision', 1);

      expect(component['locked']()).toBe(false);
      component['onToggle'](component['rows']()[0], false);
      lastConfirmation().accept?.();
      expect(unenforceGithubRepository).toHaveBeenCalledWith(PROJECT_UID, 'r-free');
    });

    it('keeps the organization written to locked across a switch to another organization and back, until its own rows reload', () => {
      const pending = new Subject<void>();
      enforceGithubRepositories.mockReturnValueOnce(pending);
      const orgA = organization({ repositories: [FREE] });
      const orgB = organization({ organizationName: 'synthetic-other', repositories: [HERE] });
      const { component, fixture } = mount(orgA);

      component['onToggle'](component['rows']()[0], true);
      lastConfirmation().accept?.();
      fixture.componentRef.setInput('githubOrg', orgB);
      pending.next();
      pending.complete();

      expect(component['locked']()).toBe(false);

      fixture.componentRef.setInput('githubOrg', orgA);
      confirm.mockClear();
      expect(component['locked']()).toBe(true);
      component['onToggle'](component['rows']()[0], false);
      expect(confirm).not.toHaveBeenCalled();
      expect(unenforceGithubRepository).not.toHaveBeenCalled();

      fixture.componentRef.setInput('githubOrg', organization({ repositories: [{ ...FREE, repositoryId: 'r-free', enforced: true }] }));
      fixture.componentRef.setInput('listRevision', 1);
      expect(component['locked']()).toBe(false);
    });

    it('stays locked when a list that was already loading lands during the write, until the reload after the write', () => {
      const pending = new Subject<void>();
      enforceGithubRepositories.mockReturnValueOnce(pending);
      const { component, fixture } = mount(organization({ repositories: [FREE] }));

      component['onToggle'](component['rows']()[0], true);
      lastConfirmation().accept?.();
      fixture.componentRef.setInput('githubOrg', organization({ repositories: [FREE] }));
      fixture.componentRef.setInput('listRevision', 1);
      pending.next();
      pending.complete();

      expect(component['locked']()).toBe(true);

      fixture.componentRef.setInput('githubOrg', organization({ repositories: [{ ...FREE, repositoryId: 'r-free', enforced: true }] }));
      fixture.componentRef.setInput('listRevision', 2);
      expect(component['locked']()).toBe(false);
    });

    it('never sends an unenforce without a repository id, and asks for a reload instead', () => {
      const pending = repo({ enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID });
      const { component, changed } = mount(organization({ repositories: [pending] }));

      component['onToggle'](component['rows']()[0], false);
      lastConfirmation().accept?.();

      expect(unenforceGithubRepository).not.toHaveBeenCalled();
      expect(changed).toHaveBeenCalledTimes(1);
      expect(component['locked']()).toBe(true);
    });

    it('unenforces by the id in the latest list when it lands while the confirmation is open', () => {
      const pending = repo({ enforced: true, ownership: 'this-project', claGroupId: CLA_GROUP_ID });
      const { component, fixture } = mount(organization({ repositories: [pending] }));

      component['onToggle'](component['rows']()[0], false);
      fixture.componentRef.setInput('githubOrg', organization({ repositories: [{ ...pending, repositoryId: 'r-fresh' }] }));
      lastConfirmation().accept?.();

      expect(unenforceGithubRepository).toHaveBeenCalledTimes(1);
      expect(unenforceGithubRepository).toHaveBeenCalledWith(PROJECT_UID, 'r-fresh');
    });

    it('sends nothing and rebuilds the rows when the confirmation is cancelled', () => {
      const { component } = mount();
      const before = component['rows']();

      component['onToggle'](before[0], true);
      lastConfirmation().reject?.();

      expect(enforceGithubRepositories).not.toHaveBeenCalled();
      expect(component['rows']()).not.toBe(before);
    });

    it('asks nothing of a caller who may not enforce', () => {
      const { component } = mount(organization(), { canEnforce: false, canManage: true, canDisassociate: true });

      component['onToggle'](component['rows']()[0], true);
      component['onToggleAll'](true);

      expect(confirm).not.toHaveBeenCalled();
    });

    it('enforces every enforceable repository in one request from the header switch', () => {
      const { component } = mount(organization({ repositories: [FREE, repo({ githubId: '104', name: 'synthetic-org/more' }), HERE, ELSEWHERE] }));

      component['onToggleAll'](true);
      expect(lastConfirmation().header).toBe(PROJECT_GITHUB_REPO_COPY.enforceAllTitle);
      lastConfirmation().accept?.();

      expect(enforceGithubRepositories).toHaveBeenCalledTimes(1);
      expect(enforceGithubRepositories).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, { organizationName: 'synthetic-org', githubIds: ['101', '104'] });
    });

    it('unenforces this CLA Group’s repositories one at a time and reports how many were done when one fails', () => {
      const second = repo({
        repositoryId: 'r-second',
        githubId: '105',
        name: 'synthetic-org/second',
        enforced: true,
        ownership: 'this-project',
        claGroupId: CLA_GROUP_ID,
      });
      unenforceGithubRepository.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      const { component, changed } = mount(organization({ repositories: [HERE, second, ELSEWHERE] }));

      component['onToggleAll'](false);
      lastConfirmation().accept?.();

      expect(unenforceGithubRepository.mock.calls.map((call) => call[1])).toEqual(['r-here', 'r-second']);
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: `${PROJECT_GITHUB_REPO_COPY.unenforcedPartPrefix} 1 ${PROJECT_GITHUB_REPO_COPY.partOf} 2 ${PROJECT_GITHUB_REPO_COPY.partSuffix}`,
        })
      );
      expect(changed).toHaveBeenCalledTimes(1);
      expect(component['busy']()).toBe(false);
    });

    it('finishes every confirmed write after the page is left, and reports it without asking for a reload', () => {
      const second = repo({
        repositoryId: 'r-second',
        githubId: '105',
        name: 'synthetic-org/second',
        enforced: true,
        ownership: 'this-project',
        claGroupId: CLA_GROUP_ID,
      });
      const pending = new Subject<void>();
      unenforceGithubRepository.mockReturnValueOnce(pending).mockReturnValueOnce(of(undefined));
      const { component, changed, fixture } = mount(organization({ repositories: [HERE, second, ELSEWHERE] }));

      component['onToggleAll'](false);
      lastConfirmation().accept?.();
      fixture.destroy();
      pending.next();
      pending.complete();

      expect(unenforceGithubRepository.mock.calls.map((call) => call[1])).toEqual(['r-here', 'r-second']);
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITHUB_REPO_COPY.unenforced }));
      expect(changed).not.toHaveBeenCalled();
    });

    it('lets a repository this CLA Group enforces be unenforced when the app can no longer reach it, but not enforced again', () => {
      const gone = repo({
        repositoryId: 'r-gone',
        githubId: '106',
        name: 'synthetic-org/gone',
        enforced: true,
        reachable: false,
        ownership: 'this-project',
        claGroupId: CLA_GROUP_ID,
      });
      const { component } = mount(organization({ repositories: [gone] }));
      const row = component['rows']()[0];

      component['onToggle'](row, true);
      expect(confirm).not.toHaveBeenCalled();

      component['onToggle'](row, false);
      lastConfirmation().accept?.();
      expect(unenforceGithubRepository).toHaveBeenCalledWith(PROJECT_UID, 'r-gone');
    });

    it('reports how many repositories were enforced when a later batch of Enforce all fails', () => {
      const many = Array.from({ length: GITHUB_REPOSITORY_ENFORCE_MAX + 1 }, (_, index) =>
        repo({ githubId: String(1000 + index), name: `synthetic-org/repo-${index}` })
      );
      enforceGithubRepositories.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      const { component } = mount(organization({ repositories: many }));

      component['onToggleAll'](true);
      lastConfirmation().accept?.();

      expect(enforceGithubRepositories).toHaveBeenCalledTimes(2);
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: `${PROJECT_GITHUB_REPO_COPY.enforcedPartPrefix} ${GITHUB_REPOSITORY_ENFORCE_MAX} ${PROJECT_GITHUB_REPO_COPY.partOf} ${GITHUB_REPOSITORY_ENFORCE_MAX + 1} ${PROJECT_GITHUB_REPO_COPY.partSuffix}`,
        })
      );
    });

    it('explains why an organization with an enforced repository cannot be disassociated, and sends nothing', () => {
      const { component } = mount(organization({ repositories: [FREE, ELSEWHERE] }));

      component['disassociate']();

      expect(lastConfirmation().message).toBe(`${PROJECT_GITHUB_REPO_COPY.disassociateBlocked} ${PROJECT_GITHUB_REPO_COPY.disassociateBlockedOtherProject}`);
      expect(lastConfirmation().rejectVisible).toBe(false);
      lastConfirmation().accept?.();
      expect(disassociateGithubOrganization).not.toHaveBeenCalled();
    });

    it('disassociates an organization with no enforced repository after confirmation', () => {
      const { component, changed } = mount(organization({ repositories: [FREE] }));

      component['disassociate']();
      expect(lastConfirmation().message).toBe(
        `${PROJECT_GITHUB_REPO_COPY.disassociatePrompt} github.com/synthetic-org from Synthetic Project? ${PROJECT_GITHUB_REPO_COPY.disassociateConsequence}`
      );
      lastConfirmation().accept?.();

      expect(disassociateGithubOrganization).toHaveBeenCalledWith(PROJECT_UID, 'synthetic-org');
      expect(changed).toHaveBeenCalledTimes(1);
    });

    it('says to unenforce first when the server refuses a disassociate', () => {
      disassociateGithubOrganization.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { code: PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories } }))
      );
      const { component } = mount(organization({ repositories: [FREE] }));

      component['disassociate']();
      lastConfirmation().accept?.();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITHUB_REPO_COPY.disassociateBlocked }));
    });

    it('opens the app’s GitHub settings in a new tab only after confirmation', () => {
      const { component } = mount();

      component['configureApp']();
      expect(lastConfirmation().header).toBe(PROJECT_GITHUB_REPO_COPY.configureTitle);
      expect(windowOpen).not.toHaveBeenCalled();
      lastConfirmation().accept?.();

      expect(windowOpen).toHaveBeenCalledWith(CONFIGURE_URL, '_blank', 'noopener,noreferrer');
    });

    it('opens the settings dialog with the current values, and reloads after a save', () => {
      const closed = new Subject<unknown>();
      open.mockReturnValue({ onClose: closed });
      const { component, changed } = mount(organization({ autoEnabled: true }));

      component['openSettings']();
      const data = open.mock.calls[0][1].data;
      expect(open.mock.calls[0][0]).toBe(ProjectGithubOrgSettingsDialogComponent);
      expect(data.config).toEqual({ autoEnabled: true, branchProtectionEnabled: false });
      data.save({ autoEnabled: false, branchProtectionEnabled: true }).subscribe();
      expect(updateGithubOrganizationConfig).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, 'synthetic-org', {
        autoEnabled: false,
        branchProtectionEnabled: true,
      });

      closed.next(true);

      expect(changed).toHaveBeenCalledTimes(1);
    });

    it('locks every switch and Disassociate while a GitHub write for this project is still in flight from a tab that was left (#7604)', () => {
      writeInFlight.set(true);
      const { component } = mount(organization({ repositories: [FREE] }));

      expect(component['locked']()).toBe(true);
      component['onToggle'](component['rows']()[0], true);
      component['onToggleAll'](true);
      component['disassociate']();
      expect(confirm).not.toHaveBeenCalled();

      writeInFlight.set(false);
      expect(component['locked']()).toBe(false);
    });

    it('stays locked after a write for this project settles, until a list requested after it arrives (#7604)', () => {
      const { component, fixture } = mount(organization({ repositories: [FREE] }));
      expect(component['locked']()).toBe(false);

      writeRevisions.set({ [PROJECT_UID]: 1 });
      expect(component['locked']()).toBe(true);
      component['onToggle'](component['rows']()[0], true);
      expect(confirm).not.toHaveBeenCalled();

      fixture.componentRef.setInput('listRevision', 1);
      expect(component['locked']()).toBe(true);

      fixture.componentRef.setInput('listRevision', 2);
      fixture.componentRef.setInput('listWriteRevision', 1);
      expect(component['locked']()).toBe(false);
    });

    it('stays locked when a tab opened during a write sees it settle before a list requested after it arrives (#7604)', () => {
      writeInFlight.set(true);
      const { component, fixture } = mount(organization({ repositories: [FREE] }));
      expect(component['locked']()).toBe(true);

      writeInFlight.set(false);
      writeRevisions.set({ [PROJECT_UID]: 1 });
      expect(component['locked']()).toBe(true);

      fixture.componentRef.setInput('listRevision', 1);
      expect(component['locked']()).toBe(true);

      fixture.componentRef.setInput('listRevision', 2);
      fixture.componentRef.setInput('listWriteRevision', 1);
      expect(component['locked']()).toBe(false);
    });

    it('stays unlocked when a write settles in another project (#7604)', () => {
      const { component } = mount(organization({ repositories: [FREE] }));

      writeRevisions.set({ 'another-project': 1 });

      expect(component['locked']()).toBe(false);
    });

    it('counts every request of an Enforce all as one GitHub write for the project (#7604)', () => {
      const many = Array.from({ length: GITHUB_REPOSITORY_ENFORCE_MAX + 1 }, (_, index) =>
        repo({ githubId: String(1000 + index), name: `synthetic-org/repo-${index}` })
      );
      const { component } = mount(organization({ repositories: many }));

      component['onToggleAll'](true);
      lastConfirmation().accept?.();

      expect(trackGithubWrites).toHaveBeenCalledTimes(1);
      expect(trackGithubWrites.mock.calls[0][0]).toBe(PROJECT_UID);
      expect(enforceGithubRepositories).toHaveBeenCalledTimes(2);
    });

    it('closes the settings dialog when the tab is left, so it cannot save from another page (#7604)', () => {
      const close = vi.fn();
      open.mockReturnValue({ onClose: new Subject<unknown>(), close });
      const { component, fixture } = mount();

      component['openSettings']();
      fixture.destroy();

      expect(close).toHaveBeenCalledTimes(1);
    });

    it('finishes a settings save after the tab is left, and reports it (#7604)', () => {
      const pending = new Subject<void>();
      updateGithubOrganizationConfig.mockReturnValue(pending);
      open.mockReturnValue({ onClose: new Subject<unknown>(), close: vi.fn() });
      const { component, fixture } = mount();

      component['openSettings']();
      open.mock.calls[0][1].data.save({ autoEnabled: true, branchProtectionEnabled: false }).subscribe();
      fixture.destroy();
      pending.next();
      pending.complete();

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITHUB_REPO_COPY.saved }));
    });

    it('reports a settings save that fails after the tab is left (#7604)', () => {
      const pending = new Subject<void>();
      updateGithubOrganizationConfig.mockReturnValue(pending);
      open.mockReturnValue({ onClose: new Subject<unknown>(), close: vi.fn() });
      const { component, fixture } = mount();

      component['openSettings']();
      open.mock.calls[0][1].data.save({ autoEnabled: true, branchProtectionEnabled: false }).subscribe({ error: () => undefined });
      fixture.destroy();
      pending.error(new HttpErrorResponse({ status: 502 }));

      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITHUB_REPO_COPY.saveFailed }));
    });

    it('leaves the toast to the dialog flow while the tab is still open (#7604)', () => {
      open.mockReturnValue({ onClose: new Subject<unknown>(), close: vi.fn() });
      const { component } = mount();

      component['openSettings']();
      open.mock.calls[0][1].data.save({ autoEnabled: true, branchProtectionEnabled: false }).subscribe();

      expect(add).not.toHaveBeenCalled();
    });

    it.each([
      [false, '', '', `${PROJECT_GITHUB_REPO_COPY.autoEnableChip}: ${PROJECT_GITHUB_REPO_COPY.off}`],
      [true, CLA_GROUP_ID, 'Synthetic CLA Group', `${PROJECT_GITHUB_REPO_COPY.autoEnableChip}: ${PROJECT_GITHUB_REPO_COPY.on}`],
      [true, OTHER_GROUP_ID, 'Another CLA Group', `${PROJECT_GITHUB_REPO_COPY.autoEnableChip}: ${PROJECT_GITHUB_REPO_COPY.onForGroup} Another CLA Group`],
    ])('labels auto-enable %s for group %s', (autoEnabled, autoEnabledClaGroupId, autoEnabledClaGroupName, expected) => {
      expect(mount(organization({ autoEnabled, autoEnabledClaGroupId, autoEnabledClaGroupName })).component['autoEnableLabel']()).toBe(expected);
    });
  });

  describe('render', () => {
    const render = async (org = organization(), permissions = { canEnforce: true, canManage: true, canDisassociate: true }) => {
      const fixture = TestBed.createComponent(ProjectGithubRepositoriesComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.componentRef.setInput('githubOrg', org);
      fixture.componentRef.setInput('canEnforce', permissions.canEnforce);
      fixture.componentRef.setInput('canManage', permissions.canManage);
      fixture.componentRef.setInput('canDisassociate', permissions.canDisassociate);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
      const toggle = (name: string): HTMLInputElement | null => host.querySelector(`[data-test="project-github-repo-enforce-${name}"] input`);
      return { host, query, toggle };
    };

    it('lists the repositories, locks one owned elsewhere with its reason, and links each to GitHub', async () => {
      const { host, query, toggle } = await render();

      expect(host.querySelectorAll('[data-testid^="project-github-repo-row-"]')).toHaveLength(3);
      expect(query('project-github-repo-link-synthetic-org/free')?.getAttribute('href')).toBe('https://github.com/synthetic-org/free');
      expect(query('project-github-repo-link-synthetic-org/free')?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(toggle('synthetic-org/free')?.disabled).toBe(false);
      expect(toggle('synthetic-org/here')?.checked).toBe(true);
      expect(toggle('synthetic-org/elsewhere')?.disabled).toBe(true);
      const lock = query('project-github-repo-locked-synthetic-org/elsewhere');
      expect(lock?.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe(
        `${PROJECT_GITHUB_REPO_COPY.locked} — ${PROJECT_GITHUB_REPO_COPY.lockedOtherProjectEnforced}`
      );
      expect(lock?.querySelector('[aria-label]')?.getAttribute('tabindex')).toBe('0');
      expect(query('project-github-repo-locked-synthetic-org/free')).toBeNull();
    });

    it('tags a repository the app can no longer reach, leaving its switch only to turn enforcement off', async () => {
      const gone = repo({
        repositoryId: 'r-gone',
        githubId: '',
        name: 'synthetic-org/gone',
        enforced: true,
        reachable: false,
        ownership: 'this-project',
        claGroupId: CLA_GROUP_ID,
      });
      const lost = repo({ githubId: '', name: 'synthetic-org/lost', reachable: false });
      const { query, toggle } = await render(organization({ repositories: [gone, lost] }));

      expect(toggle('synthetic-org/gone')?.disabled).toBe(false);
      expect(toggle('synthetic-org/lost')?.disabled).toBe(true);
      expect(query('project-github-repo-status-synthetic-org/gone')?.textContent?.trim()).toBe(PROJECT_GITHUB_REPO_COPY.unreachable);
    });

    it('shows the settings chips, Additional settings and Configure to a caller who may manage the organization', async () => {
      const { query } = await render(organization({ branchProtectionEnabled: true }));

      expect(query('project-github-repos-branch-protection')?.textContent?.trim()).toBe(
        `${PROJECT_GITHUB_REPO_COPY.branchProtectionChip}: ${PROJECT_GITHUB_REPO_COPY.on}`
      );
      expect(query('project-github-repos-settings')).not.toBeNull();
      expect(query('project-github-repos-configure')).not.toBeNull();
      expect(query('project-github-repos-disassociate')?.textContent).toContain(PROJECT_GITHUB_REPO_COPY.disassociate);
    });

    it('offers no settings, Configure or Disassociate, and disables every switch, without the permissions', async () => {
      const { query, toggle } = await render(organization(), { canEnforce: false, canManage: false, canDisassociate: false });

      expect(query('project-github-repos-settings')).toBeNull();
      expect(query('project-github-repos-configure')).toBeNull();
      expect(query('project-github-repos-disassociate')).toBeNull();
      expect(toggle('synthetic-org/free')?.disabled).toBe(true);
      expect(toggle('synthetic-org/here')?.disabled).toBe(true);
    });

    it('offers no Configure when EasyCLA gave no GitHub settings address', async () => {
      const { query } = await render(organization({ configureUrl: null }));

      expect(query('project-github-repos-configure')).toBeNull();
    });

    it('turns the header switch off as soon as the reloaded rows show the only repository unenforced', async () => {
      const fixture = TestBed.createComponent(ProjectGithubRepositoriesComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.componentRef.setInput('githubOrg', organization({ repositories: [HERE] }));
      fixture.componentRef.setInput('canEnforce', true);
      const settle = async (): Promise<void> => {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      };
      const header = (): HTMLInputElement | null =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-test="project-github-repos-enforce-all"] input');
      await settle();
      expect(header()?.checked).toBe(true);

      const unenforced = { ...HERE, repositoryId: '', enforced: false, ownership: 'available' as const, claGroupId: null };
      fixture.componentRef.setInput('githubOrg', organization({ repositories: [unenforced] }));
      await settle();

      expect(header()?.checked).toBe(false);
    });

    it('says the app is not installed, with no repository table', async () => {
      const { query } = await render(organization({ installed: false, connectionStatus: 'no_connection', repositories: [] }));

      expect(query('project-github-repos-not-installed')?.textContent).toContain(PROJECT_GITHUB_REPO_COPY.notInstalledTitle);
      expect(query('project-github-repos-table')).toBeNull();
    });
  });
});
