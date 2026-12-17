// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Committee, GroupsPageGroup } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { PersonaService } from '@services/persona.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GroupSettingsDrawerComponent } from './group-settings-drawer.component';

@Component({
  selector: 'lfx-test-group-settings-host',
  imports: [GroupSettingsDrawerComponent],
  template: '<lfx-group-settings-drawer [group]="group" (saved)="saved($event)" (deleteRequested)="deleteRequested()" />',
})
class HostComponent {
  public readonly group = { uid: 'g1', name: 'Docs WG' } as GroupsPageGroup;
  public readonly drawer = viewChild.required(GroupSettingsDrawerComponent);
  public readonly saved = vi.fn();
  public readonly deleteRequested = vi.fn();
}

const committee: Committee = {
  uid: 'g1',
  name: 'Docs WG',
  description: 'Writes the docs',
  category: 'Working Group',
  project_uid: 'p1',
  member_visibility: 'hidden',
  join_mode: 'open',
  enable_voting: false,
  public: true,
} as Committee;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('GroupSettingsDrawerComponent', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((container) => (container.innerHTML = '')));

  async function render(detail: () => Observable<Committee> = () => of(committee)) {
    const updateCommittee = vi.fn((): Observable<Committee> => of(committee));
    const getCommitteeDetail = vi.fn(detail);
    const show = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CommitteeService,
          useValue: {
            getCommitteeDetail,
            updateCommittee,
            getCommitteesByProjectOrThrow: vi.fn(() => of([committee, { uid: 'g2', name: 'Steering' } as Committee])),
          },
        },
        { provide: PersonaService, useValue: { currentPersona: signal('contributor') } },
        { provide: UiToastService, useValue: { show } },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const query = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const flush = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
      fixture.detectChanges();
    };
    const open = async () => {
      host.drawer().open();
      await flush();
    };
    const type = async (testId: string, value: string) => {
      const field = query(testId)?.querySelector<HTMLInputElement>('input, textarea');
      field!.value = value;
      field!.dispatchEvent(new Event('input'));
      await flush();
    };
    const click = async (testId: string) => {
      query(testId)?.click();
      await flush();
    };
    return { fixture, host, query, flush, open, type, click, updateCommittee, getCommitteeDetail, show };
  }

  it('loads the group fresh and opens on General, with only the General and Features tabs', async () => {
    const { query, open, getCommitteeDetail } = await render();
    await open();

    expect(getCommitteeDetail).toHaveBeenCalledWith('g1', { skipCache: true });
    expect(query('group-settings-drawer')?.textContent).toContain('Group Settings');
    expect(query('ui-tab-general')).not.toBeNull();
    expect(query('ui-tab-features')).not.toBeNull();
    expect(query('ui-tab-channels')).toBeNull();
    expect(query('group-settings-name')?.querySelector('input')?.value).toBe('Docs WG');
    expect(query('group-settings-description')?.querySelector('textarea')?.value).toBe('Writes the docs');
    expect(query('group-settings-join-mode-open')?.querySelector('input')?.checked).toBe(true);
  });

  it('saves only the changed fields, then closes and reports the save', async () => {
    const { host, query, open, type, click, updateCommittee, show } = await render();
    await open();
    await type('group-settings-name', '  Docs Working Group ');
    await click('ui-tab-features');
    query('group-settings-feature-enable_voting')?.querySelector<HTMLInputElement>('input')?.click();
    await click('group-settings-save');

    expect(updateCommittee).toHaveBeenCalledWith('g1', { name: 'Docs Working Group', display_name: 'Docs Working Group', enable_voting: true });
    expect(show).toHaveBeenCalledWith({ variant: 'dark', message: 'Settings saved' });
    expect(host.saved).toHaveBeenCalledWith({ name: 'Docs Working Group', display_name: 'Docs Working Group', enable_voting: true });
  });

  it('reads the group again on a rename and keeps an alias another writer set meanwhile', async () => {
    const { open, type, click, updateCommittee, getCommitteeDetail } = await render();
    await open();
    getCommitteeDetail.mockReturnValue(of({ ...committee, display_name: 'Documentation' }));
    await type('group-settings-name', 'Docs Working Group');
    await click('group-settings-save');

    expect(getCommitteeDetail).toHaveBeenCalledTimes(2);
    expect(updateCommittee).toHaveBeenCalledWith('g1', { name: 'Docs Working Group' });
  });

  it('closes without a request when nothing changed', async () => {
    const { host, open, click, updateCommittee } = await render();
    await open();
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(host.saved).not.toHaveBeenCalled();
  });

  it('keeps a blank name from saving', async () => {
    const { query, open, type, click, updateCommittee } = await render();
    await open();
    await type('group-settings-name', '   ');
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(query('group-settings-name')?.textContent).toContain('Group name is required');
  });

  it('confirms a type change before saving it', async () => {
    const { fixture, host, query, open, click, flush, updateCommittee } = await render();
    await open();
    const drawer = host.drawer();
    drawer['form'].controls['category'].setValue('Special Interest Group');
    fixture.detectChanges();
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(query('group-settings-type-dialog')?.textContent?.replace(/\s+/g, ' ')).toContain('from Working Group to Special Interest Group');
    query('group-settings-type-confirm')?.click();
    await flush();
    expect(updateCommittee).toHaveBeenCalledWith('g1', { category: 'Special Interest Group' });
  });

  it('offers a retry when the group cannot be loaded', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { query, open, click, getCommitteeDetail } = await render(() => throwError(() => new Error('boom')));
    await open();
    expect(logged).toHaveBeenCalled();

    expect(query('group-settings-load-failed')).not.toBeNull();
    getCommitteeDetail.mockReturnValue(of(committee));
    await click('group-settings-retry');
    expect(query('group-settings-name')).not.toBeNull();
    logged.mockRestore();
  });

  it('hands Delete Group back to the opener once the drawer has closed', async () => {
    const { host, query, open, click } = await render();
    await open();
    await click('group-settings-delete');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(query('group-settings-drawer')).toBeNull();
    expect(host.deleteRequested).toHaveBeenCalled();
  });

  it('locks the form while a save is in flight', async () => {
    const { host, open, type, click, updateCommittee } = await render();
    const pending = new Subject<Committee>();
    updateCommittee.mockReturnValue(pending);
    await open();
    await type('group-settings-description', 'New purpose');
    await click('group-settings-save');

    expect(host.drawer()['form'].disabled).toBe(true);
    pending.next(committee);
    pending.complete();
    expect(host.drawer()['form'].enabled).toBe(true);
  });
});
