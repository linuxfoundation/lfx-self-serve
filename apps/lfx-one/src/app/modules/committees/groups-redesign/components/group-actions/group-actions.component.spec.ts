// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';
import { Committee, GroupsPageGroup, MyCommittee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupsHomeStore } from '../../services/groups-home.store';
import { GroupActionsComponent } from './group-actions.component';

const group = (extra: Partial<MyCommittee> = {}): MyCommittee =>
  ({
    uid: 'g1',
    name: 'Docs WG',
    category: 'Technical Advisory Committee',
    public: true,
    total_members: 12,
    my_role: 'Member',
    project_name: 'Synthetic Project',
    ...extra,
  }) as MyCommittee;

describe('GroupActionsComponent', () => {
  let leave$: Subject<void>;
  let join$: Subject<void>;
  let delete$: Subject<void>;
  let added$: Subject<number | undefined>;
  let removeGroup: ReturnType<typeof vi.fn>;
  let store: Record<string, unknown>;
  let navigate: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let show: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;

  const render = async (value: GroupsPageGroup): Promise<ComponentFixture<GroupActionsComponent>> => {
    const fixture = TestBed.createComponent(GroupActionsComponent);
    fixture.componentRef.setInput('group', value);
    await fixture.whenStable();
    return fixture;
  };
  const byTestId = (testId: string): HTMLElement | null => document.querySelector(`[data-testid="${testId}"]`);
  const text = (element: Element | null): string => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const openMenu = async (fixture: ComponentFixture<GroupActionsComponent>): Promise<void> => {
    byTestId('group-actions-trigger')?.querySelector('button')?.click();
    await fixture.whenStable();
  };
  const openLeaveDialog = async (fixture: ComponentFixture<GroupActionsComponent>): Promise<void> => {
    await openMenu(fixture);
    byTestId('group-actions-leave')?.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    leave$ = new Subject();
    join$ = new Subject();
    delete$ = new Subject();
    added$ = new Subject();
    removeGroup = vi.fn();
    store = { scope: 'project', removeGroup, deleteGroup: vi.fn(), refreshAfterJoin: vi.fn(), refreshAfterAdd: vi.fn(), refreshAfterUpdate: vi.fn() };
    navigate = vi.fn(() => Promise.resolve(true));
    openDialog = vi.fn(() => ({ onClose: added$ }));
    show = vi.fn();
    copy = vi.fn(() => true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CommitteeService,
          useValue: {
            leaveCommittee: vi.fn(() => leave$),
            joinCommittee: vi.fn(() => join$),
            deleteCommittee: vi.fn(() => delete$),
            getCommitteeMembers: vi.fn(() => of([{ email: 'member@example.org' }])),
            getCommitteeInvites: vi.fn(() => of([])),
            getCommitteeDetail: vi.fn(() => of({ uid: 'g1', name: 'Docs WG' })),
            updateCommittee: vi.fn(() => of({ uid: 'g1', name: 'Docs WG' })),
          },
        },
        { provide: GroupsHomeStore, useValue: store },
        { provide: Router, useValue: { navigate } },
        { provide: DialogService, useValue: { open: openDialog } },
        { provide: PersonaService, useValue: { currentPersona: signal('contributor') } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: UiToastService, useValue: { show } },
        { provide: Clipboard, useValue: { copy } },
      ],
    });
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((container) => (container.innerHTML = '')));

  it('names the group on the trigger, and offers Copy group link only for a public group', async () => {
    const fixture = await render(group({ public: false }));
    expect(byTestId('group-actions-trigger')?.querySelector('button')?.getAttribute('aria-label')).toBe('More actions for Docs WG');

    await openMenu(fixture);
    expect(byTestId('group-actions-copy-link')).toBeNull();
    expect(byTestId('ui-menu-separator')).toBeNull();
    expect(text(byTestId('group-actions-leave'))).toBe('Leave group');
  });

  it('puts a divider between Copy group link and Leave group', async () => {
    const fixture = await render(group());
    await openMenu(fixture);

    const items = Array.from(byTestId('group-actions-menu')?.querySelectorAll('[data-testid]') ?? []).map((el) => el.getAttribute('data-testid'));
    expect(items.filter((id) => id !== null && /copy-link|separator|leave/.test(id))).toEqual([
      'group-actions-copy-link',
      'ui-menu-separator',
      'group-actions-leave',
    ]);
  });

  it('offers Leave only to a member, and no menu on a private group they are not in', async () => {
    const fixture = await render({ ...group(), my_role: undefined });
    await openMenu(fixture);
    expect(byTestId('group-actions-copy-link')).not.toBeNull();
    expect(byTestId('group-actions-leave')).toBeNull();
    expect(byTestId('group-actions-menu')?.querySelector('[data-testid="ui-menu-separator"]')).toBeNull();

    fixture.componentRef.setInput('group', { ...group({ public: false }), my_role: undefined });
    await fixture.whenStable();
    expect(byTestId('group-actions-trigger')).toBeNull();
  });

  it("copies the group's vanity link", async () => {
    const fixture = await render(group({ sso_group_name: 'docs-wg' }));
    await openMenu(fixture);
    byTestId('group-actions-copy-link')?.click();

    expect(copy).toHaveBeenCalledWith(`${environment.urls.home}/groups/docs-wg`);
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Link copied' });
  });

  it('confirms with the group, its type, members and visibility, then leaves and drops it from the list', async () => {
    const fixture = await render(group());
    await openLeaveDialog(fixture);

    expect(text(byTestId('group-leave-group'))).toContain('Docs WG');
    expect(text(byTestId('group-leave-meta'))).toBe('Technical Advisory Committee · 12 members · Public');

    byTestId('group-leave-confirm')?.querySelector('button')?.click();
    leave$.next();
    leave$.complete();
    await fixture.whenStable();

    expect(removeGroup).toHaveBeenCalledWith('g1');
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'You have left "Docs WG"' });
    expect(byTestId('group-leave-dialog')).toBeNull();
  });

  it('keeps the group and the dialog when leaving fails', async () => {
    const fixture = await render(group());
    await openLeaveDialog(fixture);

    byTestId('group-leave-confirm')?.querySelector('button')?.click();
    leave$.error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(removeGroup).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', description: 'You are not a member of this group.' }));
    expect(byTestId('group-leave-dialog')).not.toBeNull();
  });

  const menuIds = (): (string | null)[] =>
    Array.from(byTestId('group-actions-menu')?.querySelectorAll('[data-testid]') ?? [])
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => id !== null && /^(group-actions-|ui-menu-separator)/.test(id));

  it('gives a manager who is a member every item, with Delete in red after Leave', async () => {
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);

    expect(menuIds()).toEqual([
      'group-actions-copy-link',
      'group-actions-edit',
      'group-actions-add-member',
      'ui-menu-separator',
      'group-actions-leave',
      'group-actions-delete',
    ]);
    expect(byTestId('group-actions-delete')?.className).toContain('text-ui-danger-700');
    expect(byTestId('group-actions-edit')?.textContent?.trim()).toBe('Group settings');
  });

  it('offers Group settings to a group writer on the Me lens too', async () => {
    store['scope'] = 'me';
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    expect(byTestId('group-actions-edit')).not.toBeNull();
  });

  it('offers Join on an open group to a non-member, and a divider before Delete for a manager who is not a member', async () => {
    const fixture = await render({ ...group({ public: false, join_mode: 'open', writer: true }), my_role: undefined });
    await openMenu(fixture);

    expect(menuIds()).toEqual(['group-actions-join', 'group-actions-edit', 'group-actions-add-member', 'ui-menu-separator', 'group-actions-delete']);
  });

  it('joins an open group at once and refreshes the groups', async () => {
    const fixture = await render({ ...group({ join_mode: 'open' }), my_role: undefined });
    await openMenu(fixture);
    byTestId('group-actions-join')?.click();
    join$.next();
    await fixture.whenStable();

    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: "You've joined Docs WG" });
    expect(store['refreshAfterJoin']).toHaveBeenCalledWith('g1');
    await openMenu(fixture);
    expect(byTestId('group-actions-join')).toBeNull();
  });

  it('shows the error and keeps Join when joining fails', async () => {
    const fixture = await render({ ...group({ join_mode: 'open' }), my_role: undefined });
    await openMenu(fixture);
    byTestId('group-actions-join')?.click();
    join$.error(new HttpErrorResponse({ status: 409 }));
    await fixture.whenStable();

    expect(show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Unable to Join' }));
    expect(store['refreshAfterJoin']).not.toHaveBeenCalled();
    expect(byTestId('group-actions-trigger')?.querySelector('button')?.getAttribute('aria-busy')).not.toBe('true');
    await openMenu(fixture);
    expect(byTestId('group-actions-join')).not.toBeNull();
  });

  it('opens the group page, with the list state for Back, to join a group whose settings ask for a company', async () => {
    vi.mocked(TestBed.inject(CommitteeService).getCommitteeDetail).mockReturnValue(of({ uid: 'g1', business_email_required: true } as Committee));
    const linkState = { backLabel: 'Groups', backLens: 'project', backProject: 'prj' };
    const fixture = TestBed.createComponent(GroupActionsComponent);
    fixture.componentRef.setInput('group', { ...group({ join_mode: 'open', project_slug: 'prj' }), my_role: undefined });
    fixture.componentRef.setInput('linkState', linkState);
    await fixture.whenStable();
    await openMenu(fixture);
    byTestId('group-actions-join')?.click();

    expect(navigate).toHaveBeenCalledWith(['/groups', 'g1'], { queryParams: { project: 'prj' }, state: linkState });
    expect(TestBed.inject(CommitteeService).joinCommittee).not.toHaveBeenCalled();
  });

  it('reloads the groups until they show a save from the settings drawer', async () => {
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-edit')?.click();
    await fixture.whenStable();
    const name = byTestId('group-settings-name')?.querySelector('input') as HTMLInputElement;
    name.value = 'Docs';
    name.dispatchEvent(new Event('input'));
    byTestId('group-settings-save')?.click();
    await fixture.whenStable();

    expect(store['refreshAfterUpdate']).toHaveBeenCalledWith('g1', { name: 'Docs', display_name: 'Docs' });
  });

  it('opens the settings drawer, and the add-member dialog, then refreshes until the count includes the new members', async () => {
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-edit')?.click();
    await fixture.whenStable();
    expect(byTestId('group-settings-drawer')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    byTestId('group-settings-cancel')?.click();
    await fixture.whenStable();

    await openMenu(fixture);
    byTestId('group-actions-add-member')?.click();
    expect(openDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          committee: { uid: 'g1', name: 'Docs WG' },
          mode: 'direct-add',
          existingMembers: [{ email: 'member@example.org' }],
          existingInvites: [],
        }),
      })
    );
    added$.next(2);
    expect(store['refreshAfterAdd']).toHaveBeenCalledWith('g1', 2);
  });

  it('shows an error and opens no dialog when the members fail to load', async () => {
    vi.mocked(TestBed.inject(CommitteeService).getCommitteeMembers).mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })) as never);
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-add-member')?.click();
    await fixture.whenStable();

    expect(openDialog).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Unable to Add Member' }));
    await openMenu(fixture);
    byTestId('group-actions-add-member')?.click();
    expect(TestBed.inject(CommitteeService).getCommitteeMembers).toHaveBeenCalledTimes(2);
  });

  it('opens nothing and refreshes nothing once the menu is gone', async () => {
    const members$ = new Subject<{ email: string }[]>();
    vi.mocked(TestBed.inject(CommitteeService).getCommitteeMembers).mockReturnValue(members$ as never);
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-add-member')?.click();
    fixture.destroy();
    members$.next([]);
    members$.complete();

    expect(openDialog).not.toHaveBeenCalled();
    expect(store['refreshAfterAdd']).not.toHaveBeenCalled();
  });

  it('deletes only once the exact name is typed, then drops the group from the list', async () => {
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-delete')?.click();
    await fixture.whenStable();

    expect(text(byTestId('group-delete-message'))).toContain(
      'remove all associated meetings, votes, surveys, and member records. This action cannot be undone.'
    );
    const confirm = (): HTMLButtonElement | null | undefined => byTestId('group-delete-confirm')?.querySelector('button');
    const input = byTestId('group-delete-name')?.querySelector('input') as HTMLInputElement;
    input.value = 'docs wg';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(confirm()?.disabled).toBe(true);

    input.value = ' Docs WG ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    confirm()?.click();
    delete$.next();
    await fixture.whenStable();

    expect(store['deleteGroup']).toHaveBeenCalledWith('g1');
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Group deleted', description: '"Docs WG" and its data were permanently deleted.' });
    expect(byTestId('group-delete-dialog')).toBeNull();
  });

  it('keeps the group and the dialog when deleting fails', async () => {
    const fixture = await render(group({ writer: true }));
    await openMenu(fixture);
    byTestId('group-actions-delete')?.click();
    await fixture.whenStable();
    const input = byTestId('group-delete-name')?.querySelector('input') as HTMLInputElement;
    input.value = 'Docs WG';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    byTestId('group-delete-confirm')?.querySelector('button')?.click();
    delete$.error(new HttpErrorResponse({ status: 412 }));
    await fixture.whenStable();

    expect(store['deleteGroup']).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Unable to Delete' }));
    expect(byTestId('group-delete-dialog')).not.toBeNull();
  });
});
