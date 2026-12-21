// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PROJECT_CLA_PERMISSION_CHECKS, PROJECT_GERRIT_INSTANCE_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaAccess, ProjectClaPermissions, ProjectGerritInstance } from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGerritInstancesComponent } from './project-gerrit-instances.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const CLA_GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const GERRIT_ID = '00000000-0000-4000-8000-0000000000e1';
const OTHER_GERRIT_ID = '00000000-0000-4000-8000-0000000000e2';

@Component({ selector: 'lfx-project-gerrit-instances-state', template: '' })
class GerritInstancesStateComponent extends ProjectGerritInstancesComponent {}

function access(permissions: Partial<ProjectClaPermissions>): ProjectClaAccess {
  const none = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...none, ...permissions }, isLfStaff: false };
}

function instance(overrides: Partial<ProjectGerritInstance> = {}): ProjectGerritInstance {
  return {
    gerritId: GERRIT_ID,
    name: 'Synthetic Gerrit',
    url: 'https://gerrit.example.org',
    ownedByProject: true,
    repositoriesReadable: true,
    repositories: [
      { name: 'synthetic/core', claEnabled: true },
      { name: 'synthetic/docs', claEnabled: false },
    ],
    ...overrides,
  };
}

describe('ProjectGerritInstancesComponent (#7435)', () => {
  const impersonating = signal(false);
  const gerritWriteInFlight = signal(false);
  const gerritWriteRevision = signal(0);
  let getAccess: ReturnType<typeof vi.fn>;
  let listGerritInstances: ReturnType<typeof vi.fn>;
  let unlinkGerritInstance: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  let addMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    impersonating.set(false);
    gerritWriteInFlight.set(false);
    gerritWriteRevision.set(0);
    getAccess = vi.fn(() => of(access({ gerritsView: true, gerritsCreate: true, gerritRemove: true })));
    listGerritInstances = vi.fn(() => of({ projectUid: PROJECT_UID, claGroupId: CLA_GROUP_ID, instances: [instance()] }));
    unlinkGerritInstance = vi.fn(() => of(undefined));
    confirm = vi.fn((confirmation: Confirmation) => confirmation.accept?.());
    addMessage = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectEasyclaService, useValue: { getAccess, listGerritInstances, unlinkGerritInstance, gerritWriteInFlight, gerritWriteRevision } },
        { provide: UserService, useValue: { impersonating } },
        { provide: ConfirmationService, useValue: { confirm } },
        { provide: MessageService, useValue: { add: addMessage } },
      ],
    });
  });

  const mount = (): GerritInstancesStateComponent => {
    const fixture = TestBed.createComponent(GerritInstancesStateComponent);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('projectName', 'Synthetic Project');
    fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it("lists the CLA Group's instances with their repositories", () => {
    const component = mount();

    expect(listGerritInstances).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID);
    const state = component['state']();
    expect(state.kind).toBe('ready');
    expect(state.kind === 'ready' ? state.instances : []).toEqual([instance()]);
    expect(component['canCreate']()).toBe(true);
    expect(component['canRemove']()).toBe(true);
  });

  it('reads as no access, without listing, when ACS does not allow viewing Gerrit instances', () => {
    getAccess.mockReturnValue(of(access({ gerritsCreate: true, gerritRemove: true })));

    const component = mount();

    expect(component['state']()).toEqual({ kind: 'no-access' });
    expect(listGerritInstances).not.toHaveBeenCalled();
  });

  it('reads a 403 as no access and anything else as unavailable', () => {
    listGerritInstances.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    expect(mount()['state']()).toEqual({ kind: 'no-access' });

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    listGerritInstances.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    expect(mount()['state']()).toEqual({ kind: 'unavailable' });
  });

  it('hides the contact-support note and Unlink from a caller ACS does not allow, and while impersonating', () => {
    getAccess.mockReturnValue(of(access({ gerritsView: true })));
    const restricted = mount();
    expect(restricted['canCreate']()).toBe(false);
    expect(restricted['canRemove']()).toBe(false);

    getAccess.mockReturnValue(of(access({ gerritsView: true, gerritsCreate: true, gerritRemove: true })));
    impersonating.set(true);
    const impersonator = mount();
    expect(impersonator['canCreate']()).toBe(false);
    expect(impersonator['canRemove']()).toBe(false);
  });

  it('unlinks an instance after the confirmation, then reloads the list', () => {
    const component = mount();

    component['unlink'](instance());

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        header: PROJECT_GERRIT_INSTANCE_COPY.unlinkTitle,
        message: `Unlink Synthetic Gerrit from Synthetic Project? ${PROJECT_GERRIT_INSTANCE_COPY.unlinkConsequence}`,
        acceptLabel: PROJECT_GERRIT_INSTANCE_COPY.unlink,
      })
    );
    expect(unlinkGerritInstance).toHaveBeenCalledWith(PROJECT_UID, CLA_GROUP_ID, GERRIT_ID);
    expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GERRIT_INSTANCE_COPY.unlinked }));
    expect(component['instances']()).toEqual([]);
    TestBed.tick();
    expect(listGerritInstances).toHaveBeenCalledTimes(2);
  });

  it('does nothing when the confirmation is dismissed', () => {
    confirm.mockImplementation(() => undefined);
    const component = mount();

    component['unlink'](instance());

    expect(unlinkGerritInstance).not.toHaveBeenCalled();
  });

  it("never offers to unlink another project's instance", () => {
    const component = mount();

    component['unlink'](instance({ gerritId: OTHER_GERRIT_ID, ownedByProject: false }));

    expect(confirm).not.toHaveBeenCalled();
    expect(unlinkGerritInstance).not.toHaveBeenCalled();
  });

  it('reports a failed unlink with fixed copy and reloads the list', () => {
    unlinkGerritInstance.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'upstream text' } })));
    const component = mount();

    component['unlink'](instance());

    expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GERRIT_INSTANCE_COPY.unlinkFailed }));
    expect(component['unlinkingId']()).toBeNull();
    expect(component['instances']()).toEqual([instance()]);
    TestBed.tick();
    expect(listGerritInstances).toHaveBeenCalledTimes(2);
  });

  it('still reports a confirmed unlink after the user leaves the Gerrit tab, without reloading', () => {
    const result = new Subject<void>();
    unlinkGerritInstance.mockReturnValue(result);
    const fixture = TestBed.createComponent(GerritInstancesStateComponent);
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('projectName', 'Synthetic Project');
    fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
    fixture.detectChanges();

    fixture.componentInstance['unlink'](instance());
    fixture.destroy();
    result.next();
    result.complete();

    expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GERRIT_INSTANCE_COPY.unlinked }));
    expect(listGerritInstances).toHaveBeenCalledTimes(1);
  });

  it('reloads when an unlink started by an earlier Gerrit tab settles', () => {
    const component = mount();
    expect(listGerritInstances).toHaveBeenCalledTimes(1);

    gerritWriteRevision.update((count) => count + 1);
    TestBed.tick();

    expect(listGerritInstances).toHaveBeenCalledTimes(2);
    expect(component['state']().kind).toBe('ready');
  });

  it('offers no second unlink while an earlier Gerrit tab is still unlinking', () => {
    gerritWriteInFlight.set(true);
    const component = mount();

    expect(component['unlinkBusy']()).toBe(true);
    component['unlink'](instance());

    expect(confirm).not.toHaveBeenCalled();
    expect(unlinkGerritInstance).not.toHaveBeenCalled();
  });

  describe('render', () => {
    const render = async () => {
      const fixture = TestBed.createComponent(ProjectGerritInstancesComponent);
      fixture.componentRef.setInput('projectUid', PROJECT_UID);
      fixture.componentRef.setInput('projectName', 'Synthetic Project');
      fixture.componentRef.setInput('claGroupId', CLA_GROUP_ID);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
      return { query };
    };

    it('shows each instance with its repositories, the contact-support note and Unlink', async () => {
      const { query } = await render();

      expect(query(`project-gerrit-instance-name-${GERRIT_ID}`)?.textContent?.trim()).toBe('Synthetic Gerrit');
      expect(query(`project-gerrit-instance-repositories-${GERRIT_ID}`)?.textContent).toContain('synthetic/core');
      expect(query('project-gerrit-instances-contact-support')?.textContent?.trim()).toBe(PROJECT_GERRIT_INSTANCE_COPY.contactSupport);
      expect(query(`project-gerrit-instance-unlink-${GERRIT_ID}`)).not.toBeNull();
    });

    it('says another project manages an instance, and offers no Unlink on it', async () => {
      listGerritInstances.mockReturnValue(
        of({ projectUid: PROJECT_UID, claGroupId: CLA_GROUP_ID, instances: [instance({ gerritId: OTHER_GERRIT_ID, ownedByProject: false })] })
      );

      const { query } = await render();

      expect(query(`project-gerrit-instance-other-project-${OTHER_GERRIT_ID}`)?.textContent?.trim()).toBe(PROJECT_GERRIT_INSTANCE_COPY.otherProject);
      expect(query(`project-gerrit-instance-unlink-${OTHER_GERRIT_ID}`)).toBeNull();
    });

    it("says when EasyCLA couldn't read an instance's repositories", async () => {
      listGerritInstances.mockReturnValue(
        of({ projectUid: PROJECT_UID, claGroupId: CLA_GROUP_ID, instances: [instance({ repositoriesReadable: false, repositories: [] })] })
      );

      const { query } = await render();

      expect(query(`project-gerrit-instance-no-repositories-${GERRIT_ID}`)?.textContent?.trim()).toBe(PROJECT_GERRIT_INSTANCE_COPY.noRepositories);
      expect(query(`project-gerrit-instance-empty-repositories-${GERRIT_ID}`)).toBeNull();
      expect(query(`project-gerrit-instance-repositories-${GERRIT_ID}`)).toBeNull();
    });

    it('says when a readable instance has no repositories, without reporting a read failure', async () => {
      listGerritInstances.mockReturnValue(of({ projectUid: PROJECT_UID, claGroupId: CLA_GROUP_ID, instances: [instance({ repositories: [] })] }));

      const { query } = await render();

      expect(query(`project-gerrit-instance-empty-repositories-${GERRIT_ID}`)?.textContent?.trim()).toBe(PROJECT_GERRIT_INSTANCE_COPY.emptyRepositories);
      expect(query(`project-gerrit-instance-no-repositories-${GERRIT_ID}`)).toBeNull();
    });

    it('shows the empty state when no instance has been added', async () => {
      listGerritInstances.mockReturnValue(of({ projectUid: PROJECT_UID, claGroupId: CLA_GROUP_ID, instances: [] }));

      const { query } = await render();

      const empty = query('project-gerrit-instances-empty');
      expect(empty?.textContent).toContain(PROJECT_GERRIT_INSTANCE_COPY.empty);
      expect(empty?.textContent).toContain(PROJECT_GERRIT_INSTANCE_COPY.emptyDetail);
      expect(query('project-gerrit-instances-list')).toBeNull();
    });

    it('announces loading while the list is on its way', async () => {
      getAccess.mockReturnValue(NEVER);

      const { query } = await render();

      const loading = query('project-gerrit-instances-loading');
      expect(loading?.getAttribute('role')).toBe('status');
      expect(loading?.getAttribute('aria-live')).toBe('polite');
      expect(loading?.textContent).toContain(PROJECT_GERRIT_INSTANCE_COPY.loading);
    });

    it('alerts and offers a retry when the list cannot be loaded', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listGerritInstances.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      const { query } = await render();

      expect(query('project-gerrit-instances-unavailable')?.getAttribute('role')).toBe('alert');
      expect(query('project-gerrit-instances-retry')).not.toBeNull();
    });

    it('renders no contact-support note and no Unlink while impersonating', async () => {
      impersonating.set(true);

      const { query } = await render();

      expect(query('project-gerrit-instances-contact-support')).toBeNull();
      expect(query(`project-gerrit-instance-unlink-${GERRIT_ID}`)).toBeNull();
    });
  });
});
