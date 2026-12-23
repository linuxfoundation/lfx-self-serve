// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Committee, GroupsPageGroup } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { GroupMailingListsComponent } from '../group-mailing-lists/group-mailing-lists.component';
import { GroupSettingsDrawerComponent } from './group-settings-drawer.component';

// Registered under the real class, so the drawer's view query finds it.
@Component({
  selector: 'lfx-group-mailing-lists',
  template: '<p data-testid="stub-mailing-lists">{{ group().uid }}</p>',
  providers: [{ provide: GroupMailingListsComponent, useFactory: () => inject(MailingListsStubComponent) }],
})
class MailingListsStubComponent {
  public static readonly busy = signal(false);
  public readonly group = input.required<Committee>();
  public readonly locked = input(false);
  public readonly busy = MailingListsStubComponent.busy;
}

@Component({
  selector: 'lfx-test-group-settings-host',
  imports: [GroupSettingsDrawerComponent],
  template:
    '<lfx-group-settings-drawer [group]="group" (saved)="saved($event)" (deleteRequested)="deleteRequested()" (committeeUpdated)="committeeUpdated()" />',
})
class HostComponent {
  public readonly group = { uid: 'g1', name: 'Docs WG' } as GroupsPageGroup;
  public readonly drawer = viewChild.required(GroupSettingsDrawerComponent);
  public readonly saved = vi.fn();
  public readonly deleteRequested = vi.fn();
  public readonly committeeUpdated = vi.fn();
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
  chat_channel: 'https://chat.example.org/docs',
  website: 'https://docs.example.org',
} as Committee;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('GroupSettingsDrawerComponent', () => {
  // With no exit animation running, the drawer closes at once instead of after its slide-out.
  const noMotion = document.createElement('style');
  noMotion.textContent = '* { animation: none !important; }';
  beforeAll(() => document.head.append(noMotion));
  afterAll(() => noMotion.remove());
  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((container) => (container.innerHTML = '')));

  async function render(detail: () => Observable<Committee> = () => of(committee), { webhook = false, impersonating = false } = {}) {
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
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(webhook) } },
        { provide: UserService, useValue: { impersonating: signal(impersonating) } },
        { provide: UiToastService, useValue: { show } },
      ],
    });
    TestBed.overrideComponent(GroupSettingsDrawerComponent, {
      remove: { imports: [GroupMailingListsComponent] },
      add: { imports: [MailingListsStubComponent] },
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

  it('loads the group fresh and opens on General, with the General, Channels and Features tabs', async () => {
    const { query, open, getCommitteeDetail } = await render();
    await open();

    expect(getCommitteeDetail).toHaveBeenCalledWith('g1', { skipCache: true });
    expect(query('group-settings-drawer')?.textContent).toContain('Group Settings');
    expect(query('ui-tab-general')).not.toBeNull();
    expect(query('ui-tab-features')).not.toBeNull();
    expect(query('ui-tab-channels')).not.toBeNull();
    expect(query('group-settings-channels-panel')).toBeNull();
    expect(query('group-settings-name')?.querySelector('input')?.value).toBe('Docs WG');
    expect(query('group-settings-description')?.querySelector('textarea')?.value).toBe('Writes the docs');
    expect(query('group-settings-join-mode-open')?.querySelector('input')?.checked).toBe(true);
    expect(query('group-settings-visibility-hidden')?.querySelector('input')?.checked).toBe(true);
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

  it('closes without a request when nothing changed, refreshing the opener once Channels was seen', async () => {
    const { host, open, click, updateCommittee } = await render();
    await open();
    await click('ui-tab-channels');
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(host.saved).not.toHaveBeenCalled();
    expect(host.committeeUpdated).toHaveBeenCalledTimes(1);
  });

  it('keeps a blank name from saving', async () => {
    const { query, open, type, click, updateCommittee } = await render();
    await open();
    await type('group-settings-name', '   ');
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(query('group-settings-name')?.textContent).toContain('Group name is required');
  });

  it('saves a type change without a confirmation', async () => {
    const { fixture, host, open, click, updateCommittee } = await render();
    await open();
    host.drawer()['form'].controls['category'].setValue('Special Interest Group');
    fixture.detectChanges();
    await click('group-settings-save');

    expect(updateCommittee).toHaveBeenCalledWith('g1', { category: 'Special Interest Group' });
  });

  it('asks before the close button discards unsaved edits', async () => {
    const { query, open, type, click } = await render();
    await open();
    await type('group-settings-description', 'New purpose');
    await click('ui-drawer-close');

    expect(query('group-settings-discard')?.textContent).toContain('Discard your changes?');
    expect(document.activeElement?.closest('[data-testid="group-settings-discard-cancel"]')).not.toBeNull();
    await click('group-settings-discard-cancel');
    expect(query('group-settings-drawer')).not.toBeNull();

    await click('ui-drawer-close');
    await click('group-settings-discard-confirm');
    expect(query('group-settings-drawer')).toBeNull();
  });

  it('closes on Cancel without asking, even with unsaved edits', async () => {
    const { query, open, type, click } = await render();
    await open();
    await type('group-settings-description', 'New purpose');
    await click('group-settings-cancel');

    expect(query('group-settings-discard')).toBeNull();
    expect(query('group-settings-drawer')).toBeNull();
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

  it('hands Delete Group back to the opener once the drawer has closed, without a refresh', async () => {
    const { host, query, open, click } = await render();
    await open();
    await click('ui-tab-channels');
    await click('ui-tab-general');
    await click('group-settings-delete');

    expect(query('group-settings-drawer')).toBeNull();
    expect(host.deleteRequested).toHaveBeenCalled();
    expect(host.committeeUpdated).not.toHaveBeenCalled();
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

  it('opens straight on Channels, shows the mailing lists and links, and saves a changed link', async () => {
    const { host, query, flush, type, click, updateCommittee } = await render();
    host.drawer().open('channels');
    await flush();

    expect(query('stub-mailing-lists')?.textContent).toBe('g1');
    expect(query('group-settings-chat')?.querySelector('input')?.value).toBe('https://chat.example.org/docs');
    expect(query('group-settings-website')?.querySelector('input')?.value).toBe('https://docs.example.org');
    expect(query('group-settings-webhook')).toBeNull();
    await type('group-settings-repository', 'HTTPS://code.example.org/docs');
    await type('group-settings-website', '');
    await click('ui-tab-general');
    expect(query('group-settings-channels-panel')?.classList).toContain('hidden');
    await click('group-settings-save');

    expect(updateCommittee).toHaveBeenCalledWith('g1', { repository: 'https://code.example.org/docs', website: null });
    // `saved` already refreshed the opener.
    expect(host.committeeUpdated).not.toHaveBeenCalled();
  });

  it('removes a configured Slack webhook only through Remove', async () => {
    const { query, open, click, updateCommittee } = await render(() => of({ ...committee, has_slack_webhook: true }), { webhook: true });
    await open();
    await click('ui-tab-channels');

    expect(query('group-settings-webhook-configured')).not.toBeNull();
    await click('group-settings-webhook-remove');
    expect(query('group-settings-webhook-removal')).not.toBeNull();
    await click('group-settings-save');

    expect(updateCommittee).toHaveBeenCalledWith('g1', { chat_webhook_url: null });
  });

  it('saves a typed Slack webhook, and locks it while impersonating', async () => {
    const url = 'https://hooks.slack.com/services/T000/B000/abc123';
    const first = await render(undefined, { webhook: true });
    await first.open();
    await first.click('ui-tab-channels');
    await first.type('group-settings-webhook-input', url);
    await first.click('group-settings-save');
    expect(first.updateCommittee).toHaveBeenCalledWith('g1', { chat_webhook_url: url });
    expect(first.host.saved).toHaveBeenCalledWith({});

    TestBed.resetTestingModule();
    const second = await render(undefined, { webhook: true, impersonating: true });
    await second.open();
    await second.click('ui-tab-channels');
    expect(second.query('group-settings-webhook-input')?.querySelector('input')?.disabled).toBe(true);
    expect(second.query('group-settings-webhook-impersonating')).not.toBeNull();
  });

  it('says nothing was saved when the webhook rejects the save', async () => {
    const { open, type, click, updateCommittee, show } = await render(undefined, { webhook: true });
    updateCommittee.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 403, error: { error: 'Only project writers can configure the Slack webhook', code: 'NOT_PROJECT_WRITER' } })
      )
    );
    await open();
    await click('ui-tab-channels');
    await type('group-settings-webhook-input', 'https://hooks.slack.com/services/T000/B000/abc123');
    await click('group-settings-save');

    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', description: 'Only project writers can configure the Slack webhook. No changes were saved.' })
    );
  });

  it('opens Channels when a saved link blocks a save from another tab', async () => {
    const { query, open, type, click, updateCommittee } = await render(() => of({ ...committee, chat_channel: 'general-chat' }));
    await open();
    await type('group-settings-description', 'New purpose');
    await click('group-settings-save');

    expect(updateCommittee).not.toHaveBeenCalled();
    expect(query('group-settings-channels-panel')?.classList).not.toContain('hidden');
    expect(query('group-settings-chat')?.textContent).toContain('Please enter a valid URL');
  });

  it('stays open, and keeps Save and Delete off, while a mailing-list dialog or link change is in progress', async () => {
    const { query, open, type, click } = await render();
    await open();
    await click('ui-tab-channels');
    await type('group-settings-chat', 'https://chat.example.org/other');
    MailingListsStubComponent.busy.set(true);
    await click('group-settings-cancel');

    expect(query('group-settings-discard')).toBeNull();
    expect(query('group-settings-drawer')).not.toBeNull();
    expect(query('group-settings-save')?.querySelector('button')?.disabled).toBe(true);
    await click('ui-tab-general');
    expect(query('group-settings-delete')?.querySelector('button')?.disabled).toBe(true);
    MailingListsStubComponent.busy.set(false);
  });
});
