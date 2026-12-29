// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { UserService } from '@services/user.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_PERMISSION_ROLE_COLOR, PROJECT_PERMISSION_ROLE_OPTIONS } from '@lfx-one/shared/constants';
import { ProjectPermissionRole, ProjectPermissionUser } from '@lfx-one/shared/interfaces';
import { PermissionsService } from '@services/permissions.service';
import { ProjectContextService } from '@services/project-context.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserPermissionsTableComponent } from './user-permissions-table.component';

const buildUser = (username: string, role: ProjectPermissionRole): ProjectPermissionUser => ({
  username,
  name: username,
  email: `${username}@acme-motors.example`,
  role,
});

const MANAGER = buildUser('manager', 'manage');
const VIEWER = buildUser('viewer', 'view');
const COORDINATOR = buildUser('coordinator', 'meeting_coordinator');

describe('UserPermissionsTableComponent role filter', () => {
  let fixture: ComponentFixture<UserPermissionsTableComponent>;
  let component: UserPermissionsTableComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UserPermissionsTableComponent],
      providers: [
        { provide: PermissionsService, useValue: {} },
        { provide: ConfirmationService, useValue: {} },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: {} },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: ProjectContextService, useValue: { activeContext: () => null } },
      ],
    });
    TestBed.overrideComponent(UserPermissionsTableComponent, { set: { template: '', imports: [] } });
    fixture = TestBed.createComponent(UserPermissionsTableComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('users', [MANAGER, VIEWER, COORDINATOR]);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('offers one pill per role, colored by the shared role color map', () => {
    const options = component.roleFilterOptions();
    expect(options.map((option) => option.id)).toEqual(PROJECT_PERMISSION_ROLE_OPTIONS.map((option) => option.value));
    expect(options.find((option) => option.id === 'manage')?.color).toBe('green');
    expect(options.find((option) => option.id === 'view')?.color).toBe('blue');
    expect(options.find((option) => option.id === 'meeting_coordinator')?.color).toBe('purple');
    for (const option of options) {
      expect(option.color).toBe(PROJECT_PERMISSION_ROLE_COLOR[option.id as ProjectPermissionRole]);
    }
  });

  it('shows how many users hold each role on its pill, leaving a role nobody holds unlabeled', () => {
    const labels = () => component.roleFilterOptions().map((option) => option.label);
    expect(labels()).toEqual(['View (1)', 'Manage (1)', 'Meeting Coordinator (1)']);

    fixture.componentRef.setInput('users', [MANAGER, buildUser('manager-2', 'manage'), VIEWER]);
    expect(labels()).toEqual(['View (1)', 'Manage (2)', 'Meeting Coordinator']);
  });

  it('keeps the counts when a role is selected, so every pill still shows its own total', () => {
    component['onRoleFilterToggle']('view');

    expect(component.roleFilterOptions().map((option) => option.label)).toEqual(['View (1)', 'Manage (1)', 'Meeting Coordinator (1)']);
  });

  it('shows every user while no role is selected', () => {
    expect(component.selectedRole()).toBeNull();
    expect(component.filteredUsers()).toEqual([MANAGER, VIEWER, COORDINATOR]);
  });

  it.each([
    ['manage', [MANAGER]],
    ['view', [VIEWER]],
    ['meeting_coordinator', [COORDINATOR]],
  ] as const)('shows only %s users once that role pill is picked', (role, expected) => {
    component['onRoleFilterToggle'](role);

    expect(component.selectedRole()).toBe(role);
    expect(component.filteredUsers()).toEqual(expected);
  });

  it('clears the filter when the active pill is clicked again', () => {
    component['onRoleFilterToggle']('view');
    component['onRoleFilterToggle']('view');

    expect(component.selectedRole()).toBeNull();
    expect(component.filteredUsers()).toEqual([MANAGER, VIEWER, COORDINATOR]);
  });

  it('switches straight to another role when a different pill is clicked', () => {
    component['onRoleFilterToggle']('view');
    component['onRoleFilterToggle']('manage');

    expect(component.selectedRole()).toBe('manage');
    expect(component.filteredUsers()).toEqual([MANAGER]);
  });

  it('returns no rows when nobody holds the selected role', () => {
    fixture.componentRef.setInput('users', [MANAGER, VIEWER]);
    component['onRoleFilterToggle']('meeting_coordinator');

    expect(component.filteredUsers()).toEqual([]);
  });

  describe('pagination', () => {
    it('starts on the first page', () => {
      expect(component.first()).toBe(0);
    });

    it('tracks the page the table reports', () => {
      component['onPageChange']({ first: 20, rows: 10 });

      expect(component.first()).toBe(20);
    });

    it('returns to the first page when a role pill is picked from a later page', () => {
      component['onPageChange']({ first: 20, rows: 10 });
      component['onRoleFilterToggle']('view');

      expect(component.first()).toBe(0);
    });

    it('returns to the first page when switching to another role', () => {
      component['onRoleFilterToggle']('view');
      component['onPageChange']({ first: 10, rows: 10 });
      component['onRoleFilterToggle']('manage');

      expect(component.first()).toBe(0);
    });

    it('returns to the first page when the active pill is cleared', () => {
      component['onRoleFilterToggle']('view');
      component['onPageChange']({ first: 10, rows: 10 });
      component['onRoleFilterToggle']('view');

      expect(component.selectedRole()).toBeNull();
      expect(component.first()).toBe(0);
    });
  });

  it('re-filters when the users input changes', () => {
    component['onRoleFilterToggle']('view');
    expect(component.filteredUsers()).toEqual([VIEWER]);

    const another = buildUser('another-viewer', 'view');
    fixture.componentRef.setInput('users', [MANAGER, VIEWER, another]);

    expect(component.filteredUsers()).toEqual([VIEWER, another]);
  });
});

describe('UserPermissionsTableComponent pending invite', () => {
  let fixture: ComponentFixture<UserPermissionsTableComponent>;

  const PENDING: ProjectPermissionUser = { name: 'Pat Lee', email: 'plee@example.test', username: 'plee@example.test', role: 'manage', pendingInvite: true };

  const render = (users: ProjectPermissionUser[]): HTMLElement => {
    fixture.componentRef.setInput('users', users);
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UserPermissionsTableComponent],
      providers: [
        { provide: PermissionsService, useValue: {} },
        ConfirmationService,
        MessageService,
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DialogService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContext: () => null } },
      ],
    });
    fixture = TestBed.createComponent(UserPermissionsTableComponent);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('shows a Pending invite tag in place of the username for an email-only row', () => {
    const element = render([PENDING]);

    expect(element.querySelector('[data-testid="permissions-pending-invite-tag"]')?.textContent).toContain('Pending invite');
  });

  it('shows the username, and no tag, for a row that has one', () => {
    const element = render([MANAGER]);

    expect(element.querySelector('[data-testid="permissions-pending-invite-tag"]')).toBeNull();
    expect(element.textContent).toContain('manager');
  });
});

describe('UserPermissionsTableComponent while viewing as someone else (#7869)', () => {
  async function render(impersonating: boolean) {
    const removeUserFromProject = vi.fn();
    const confirm = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [UserPermissionsTableComponent],
      providers: [
        provideNoopAnimations(),
        { provide: PermissionsService, useValue: { removeUserFromProject } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContext: () => ({ uid: 'project-1' }) } },
        { provide: UserService, useValue: { impersonating: signal(impersonating) } },
      ],
    });
    // The component injects the root ConfirmationService, shared with its <p-confirmDialog>.
    TestBed.overrideProvider(ConfirmationService, { useValue: { confirm, requireConfirmation$: new Subject(), accept: new Subject() } });
    const fixture = TestBed.createComponent(UserPermissionsTableComponent);
    fixture.componentRef.setInput('users', [MANAGER]);
    fixture.componentRef.setInput('canWrite', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const remove = fixture.componentInstance.userActionMenuItems.find((item) => item.label === 'Remove')!;
    return { el: fixture.nativeElement as HTMLElement, component: fixture.componentInstance, remove, confirm };
  }

  it('says editing is unavailable, disables Remove and asks for nothing', async () => {
    const { el, component, remove, confirm } = await render(true);

    component['onRemoveUser'](MANAGER);

    expect(el.querySelector('[data-testid="settings-permissions-impersonating"]')?.textContent).toContain(
      'Editing is not available while viewing as someone else'
    );
    expect(remove.disabled).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('shows no note and keeps Remove enabled otherwise', async () => {
    const { el, remove } = await render(false);

    expect(el.querySelector('[data-testid="settings-permissions-impersonating"]')).toBeNull();
    expect(remove.disabled).toBeFalsy();
  });
});
