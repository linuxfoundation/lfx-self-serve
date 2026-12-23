// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import type { Committee, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { SearchService } from '@services/search.service';
import { UserService } from '@services/user.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupComposerComponent } from './group-composer.component';
import { GroupComposerService } from './group-composer.service';

describe('GroupComposerComponent', () => {
  let fixture: ComponentFixture<GroupComposerComponent>;
  let composer: GroupComposerService;
  let getCommittees: ReturnType<typeof vi.fn>;
  let clearContextLens: ReturnType<typeof vi.fn>;
  let getMailingLists: ReturnType<typeof vi.fn>;
  let createCommittee: ReturnType<typeof vi.fn>;
  let bulkCreate: ReturnType<typeof vi.fn>;
  let updateMailingList: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;

  const committees = [
    { uid: 'tsc', name: 'TSC' },
    { uid: 'sub', name: 'Sub', parent_uid: 'tsc' },
  ] as Committee[];
  const lists = [
    { uid: 'ml-1', title: 'Dev list', group_name: 'dev', domain: 'lists.acme.example', public: true, writer: true },
    { uid: 'ml-2', title: 'Read only', group_name: 'ro', domain: 'lists.acme.example', public: false, writer: false },
  ] as GroupsIOMailingList[];

  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"] button`);
  const fromDocument = (testId: string): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`);
  const typeInto = async (testId: string, value: string): Promise<void> => {
    const input = query(testId)?.querySelector('input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await flush();
  };
  const openSettings = async (type: string): Promise<void> => {
    await pickType(type);
    button('group-composer-next')?.click();
    await flush();
    await typeInto('group-composer-name', 'Steering');
    button('group-composer-next')?.click();
    await flush();
  };
  const pickTypeFromRail = async (value: string): Promise<void> => {
    query('group-composer-rail-type')?.click();
    await flush();
    await pickType(value);
  };
  const pickType = async (value: string): Promise<void> => {
    query(`group-composer-type-${value}`)?.querySelector<HTMLInputElement>('input')?.click();
    await flush();
  };

  const openMembers = async (): Promise<void> => {
    await openSettings('Working Group');
    button('group-composer-next')?.click();
    await flush();
  };
  const goToBasicInfo = async (): Promise<void> => {
    await pickType('Board');
    button('group-composer-next')?.click();
    await flush();
  };
  const field = (testId: string): HTMLInputElement => query(testId)?.querySelector('input, textarea') as HTMLInputElement;
  const fieldError = (testId: string): string => query(testId)?.querySelector('[data-testid$="-error"]')?.textContent?.trim() ?? '';

  beforeEach(async () => {
    getCommittees = vi.fn(() => of(committees));
    getMailingLists = vi.fn(() => of(lists));
    clearContextLens = vi.fn();
    createCommittee = vi.fn(() => of({ uid: 'new-group', name: 'Steering' }));
    bulkCreate = vi.fn(() => of({ results: [], added: 1, skipped: 0, failed: 0 }));
    updateMailingList = vi.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: CommitteeService,
          useValue: { getCommitteesByProjectOrThrow: getCommittees, createCommittee, bulkCreateCommitteeMembers: bulkCreate },
        },
        { provide: LensService, useValue: { clearContextLens } },
        {
          provide: MailingListService,
          useValue: {
            getMailingListsByProject: getMailingLists,
            getMailingList: vi.fn(() => of(lists[0])),
            getMailingListForEdit: vi.fn(() => of({ mailingList: lists[0], etag: null })),
            updateMailingList,
          },
        },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
        { provide: UserService, useValue: { user: signal({ email: 'ada@acme.example', given_name: 'Ada', family_name: 'Lovelace' }) } },
      ],
    });
    toast = vi.spyOn(TestBed.inject(UiToastService), 'show') as unknown as ReturnType<typeof vi.fn>;
    composer = TestBed.inject(GroupComposerService);
    composer.open({ uid: 'project-1', name: 'Acme', slug: 'acme' });
    fixture = TestBed.createComponent(GroupComposerComponent);
    await flush();
  });

  it('lists every group type and filters them by search', async () => {
    expect(query('group-composer-type-list')?.querySelectorAll('lfx-ui-choicebox').length).toBe(21);

    const search = query('group-composer-type-search')?.querySelector('input') as HTMLInputElement;
    search.value = 'cve';
    search.dispatchEvent(new Event('input'));
    await flush();

    expect(query('group-composer-type-list')?.querySelectorAll('lfx-ui-choicebox').length).toBe(1);
    expect(query('group-composer-type-Product Security')).not.toBeNull();
  });

  it('locks Next and the later steps until a type is picked', async () => {
    expect(button('group-composer-next')?.disabled).toBe(true);
    expect(query('group-composer-rail-basic')?.getAttribute('aria-disabled')).toBe('true');

    await pickType('Board');

    expect(button('group-composer-next')?.disabled).toBe(false);
    expect(query('group-composer-rail-basic')?.getAttribute('aria-disabled')).toBeNull();
    expect(query('group-composer-preview-type')?.textContent?.trim()).toBe('Board');
  });

  it('offers only top-level groups as parents and shows the parent row once Basic information is reached', async () => {
    await pickType('Board');
    button('group-composer-next')?.click();
    await flush();

    expect(query('group-composer-basic-step')).not.toBeNull();
    expect(query('group-composer-preview-parent')?.textContent?.trim()).toBe('Top-level group');
    expect(fixture.componentInstance['parentOptions']().map((option) => option.value)).toEqual([null, 'tsc']);
    expect(button('group-composer-next')?.disabled).toBe(true);
  });

  it('shows each field error when that field is left, even after another field was touched', async () => {
    await goToBasicInfo();
    field('group-composer-description').dispatchEvent(new Event('blur'));
    await flush();
    field('group-composer-name').dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-name')).toBe('Group name is required');

    field('group-composer-website').value = 'not a url';
    field('group-composer-website').dispatchEvent(new Event('input'));
    field('group-composer-website').dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-website')).toBe('Please enter a valid URL');
  });

  it('accepts a pasted website with surrounding spaces and stores it trimmed', async () => {
    await goToBasicInfo();
    field('group-composer-name').value = 'Docs WG';
    field('group-composer-name').dispatchEvent(new Event('input'));
    const website = field('group-composer-website');
    website.value = '  https://example.org  ';
    website.dispatchEvent(new Event('input'));
    website.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    website.dispatchEvent(new Event('blur'));
    await flush();

    expect(fieldError('group-composer-website')).toBe('');
    expect(button('group-composer-next')?.disabled).toBe(false);
    expect(fixture.componentInstance['form'].controls.website.value).toBe('https://example.org');
  });

  it('shows a load error on the parent group and retries without losing the form', async () => {
    getCommittees.mockReturnValueOnce(throwError(() => new Error('offline')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    composer.close();
    composer.open({ uid: 'project-2', name: 'Beta', slug: 'beta' });
    await goToBasicInfo();
    field('group-composer-name').value = 'Docs WG';
    field('group-composer-name').dispatchEvent(new Event('input'));
    await flush();

    expect(fieldError('group-composer-parent')).toBe('Couldn’t load this project’s groups.');

    button('group-composer-parent-retry')?.click();
    await flush();

    expect(query('group-composer-parent-retry')).toBeNull();
    expect(fixture.componentInstance['parentOptions']().map((option) => option.value)).toEqual([null, 'tsc']);
    expect(field('group-composer-name').value).toBe('Docs WG');
  });

  it('ends the picker lens override when it closes', async () => {
    button('group-composer-cancel')?.click();
    await flush();

    expect(clearContextLens).toHaveBeenCalled();
  });

  it('holds the settings rows in the preview until Settings is reached', async () => {
    await pickType('Board');
    expect(query('group-composer-preview-join-mode')).toBeNull();

    await openSettings('Board');

    expect(query('group-composer-settings-step')).not.toBeNull();
    expect(query('group-composer-preview-join-mode')?.textContent?.trim()).toBe('Invite only');
    expect(query('group-composer-preview-visibility')?.textContent?.trim()).toBe('Private group');
    expect(query('group-composer-preview-voting')?.textContent?.trim()).toBe('Voting disabled');
  });

  it('detects the chat platform and blocks Next on an invalid URL', async () => {
    await openSettings('Board');

    await typeInto('group-composer-chat', 'https://acme.slack.com/archives/C1');
    expect(query('group-composer-chat')?.textContent).toContain('Slack detected');
    expect(query('group-composer-preview-chat')?.textContent?.trim()).toBe('acme.slack.com/archives/C1');

    await typeInto('group-composer-repository', '  https://github.com/acme/repo  ');
    query('group-composer-repository')?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await flush();
    expect(fixture.componentInstance['form'].controls.repository.value).toBe('https://github.com/acme/repo');
    expect(query('group-composer-repository')?.textContent).toContain('GitHub detected');

    await typeInto('group-composer-repository', 'nope');
    expect(query('group-composer-repository')?.querySelector('[data-testid="ui-input-error"]')?.textContent?.trim()).toBe('Please enter a valid URL');
    expect(button('group-composer-next')?.disabled).toBe(true);
  });

  it('accepts any scheme case and rejects URLs that do not parse', () => {
    const { repository } = fixture.componentInstance['form'].controls;

    repository.setValue('https://github.com:bad/acme/repo');
    expect(repository.valid).toBe(false);
    repository.setValue('HTTPS://github.com/acme/repo');
    expect(repository.valid).toBe(true);
    repository.setValue('  https://github.com/acme/repo  ');
    expect(repository.valid).toBe(true);
    repository.setValue('ftp://github.com/acme/repo');
    expect(repository.valid).toBe(false);
  });

  it('says the mailing lists are loading until the request answers', async () => {
    const pending = new Subject<GroupsIOMailingList[]>();
    getMailingLists.mockReturnValueOnce(pending);
    composer.close();
    composer.open({ uid: 'project-2', name: 'Beta', slug: 'beta' });
    await openSettings('Board');

    expect(query('group-composer-mailing-list-loading')).not.toBeNull();
    expect(query('group-composer-mailing-list-empty')).toBeNull();

    pending.next(lists);
    pending.complete();
    await flush();

    expect(query('group-composer-mailing-list-loading')).toBeNull();
    expect(query('group-composer-mailing-list-empty')).not.toBeNull();
  });

  it('accepts links on private hosts or with scheme-like text in the path', () => {
    const { repository } = fixture.componentInstance['form'].controls;

    repository.setValue('https://192.168.1.10/acme/repo?ref=data:main');
    expect(repository.valid).toBe(true);
  });

  it('shows a mailing list load error and retries in place', async () => {
    getMailingLists.mockReturnValueOnce(throwError(() => new Error('offline')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    composer.close();
    composer.open({ uid: 'project-2', name: 'Beta', slug: 'beta' });
    await openSettings('Board');

    expect(query('group-composer-mailing-list-error')).not.toBeNull();
    expect(query('group-composer-mailing-list-empty')).toBeNull();

    button('group-composer-mailing-list-retry')?.click();
    await flush();

    expect(query('group-composer-mailing-list-error')).toBeNull();
    expect(fixture.componentInstance['mailingLists']().map((list) => list.uid)).toEqual(['ml-1']);
  });

  it('keeps keyboard focus on the mailing list controls as a list is picked and removed', async () => {
    await openSettings('Board');

    fixture.debugElement.query((el) => el.name === 'lfx-group-settings-step').componentInstance['setMailingList']('ml-1');
    await flush();
    expect(document.activeElement).toBe(button('group-composer-mailing-list-remove'));

    button('group-composer-mailing-list-remove')?.click();
    await flush();
    expect(query('group-composer-mailing-list-row')).toBeNull();
    expect(document.activeElement).toBe(button('group-composer-mailing-list-add'));
  });

  it('stages one writable mailing list', async () => {
    await openSettings('Board');

    expect(fixture.componentInstance['mailingLists']().map((list) => list.uid)).toEqual(['ml-1']);
    fixture.componentInstance['form'].controls.mailing_list_uid.setValue('ml-1');
    await flush();

    expect(query('group-composer-mailing-list-row')?.textContent).toContain('dev@lists.acme.example');
    expect(query('group-composer-mailing-list-add')).toBeNull();
    expect(query('group-composer-preview-mailing-lists')?.textContent?.trim()).toBe('1 mailing list');
  });

  it('shows Social Listening for a Board only and turns it off for another type', async () => {
    await openSettings('Board');
    expect(query('group-composer-feature-members_can_view_social_listening')).not.toBeNull();
    fixture.componentInstance['form'].controls.members_can_view_social_listening.setValue(true);

    await pickTypeFromRail('Other');

    expect(fixture.componentInstance['form'].controls.members_can_view_social_listening.value).toBe(false);
  });

  it('closes without asking when nothing was entered', async () => {
    button('group-composer-cancel')?.click();
    await flush();

    expect(composer.isOpen()).toBe(false);
  });

  it('asks before discarding entered work', async () => {
    await pickType('Board');
    button('group-composer-close')?.click();
    await flush();

    expect(composer.isOpen()).toBe(true);
    fromDocument('group-composer-discard-confirm')?.click();
    await flush();

    expect(composer.isOpen()).toBe(false);
  });

  it('starts with the creator as Chair and offers Add myself once they are removed', async () => {
    await openMembers();

    expect(query('group-composer-members')?.textContent).toContain('Members (1)');
    expect(query('group-composer-member-ada@acme.example')?.textContent).toContain('Ada Lovelace');
    expect(fixture.componentInstance['members']()[0].role?.name).toBe('Chair');
    expect(query('group-composer-add-myself')).toBeNull();
    expect(query('group-composer-member-voting')).toBeNull();

    button('group-composer-member-remove')?.click();
    await flush();

    expect(query('group-composer-members')?.textContent).toContain('Members (0)');
    expect(query('group-composer-members-empty')?.textContent).toContain('No members yet');
    expect(query('group-composer-add-myself')).not.toBeNull();
  });

  it('creates the group, links the list, adds the members, then opens the group', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await openMembers();
    const form = fixture.componentInstance['form'];
    form.patchValue({ chat_channel: 'https://acme.slack.com/archives/C1', repository: 'https://github.com/acme/repo', mailing_list_uid: 'ml-1' });
    await flush();

    button('group-composer-create')?.click();
    await flush();

    const payload = createCommittee.mock.calls[0][0];
    expect(payload).toMatchObject({
      name: 'Steering',
      display_name: 'Steering',
      category: 'Working Group',
      parent_uid: null,
      project_uid: 'project-1',
      chat_channel: 'https://acme.slack.com/archives/C1',
      repository: 'https://github.com/acme/repo',
    });
    expect(payload).not.toHaveProperty('mailing_list_uid');
    expect(updateMailingList).toHaveBeenCalledWith('ml-1', expect.objectContaining({ committee_uid: 'new-group' }), null);
    expect(bulkCreate).toHaveBeenCalledWith('new-group', [{ email: 'ada@acme.example', first_name: 'Ada', last_name: 'Lovelace', role: { name: 'Chair' } }], {
      skipNotification: true,
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Group created', description: '“Steering” · 1 member added' }));
    expect(navigate).toHaveBeenCalledWith(['/groups', 'new-group']);
    expect(composer.isOpen()).toBe(false);
  });

  it('links the staged list with unfiltered auto-sync from the group to the list', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await openMembers();
    fixture.componentInstance['form'].controls.mailing_list_uid.setValue('ml-1');

    button('group-composer-create')?.click();
    await flush();

    expect(updateMailingList).toHaveBeenCalledWith(
      'ml-1',
      expect.objectContaining({ committee_uid: 'new-group', sync_mode: 'auto_c_to_ml', committee_filters: [], committee_role_filters: [] }),
      null
    );
  });

  it('tells the user to link the list again when the link is refused with 412', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    updateMailingList.mockReturnValue(throwError(() => ({ status: 412 })));
    await openMembers();
    fixture.componentInstance['form'].controls.mailing_list_uid.setValue('ml-1');

    button('group-composer-create')?.click();
    await flush();

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Group created with problems', description: expect.stringContaining('link it again from the group settings') })
    );
  });

  it('sends link schemes lowercase, as upstream matches them case-sensitively', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await openMembers();
    fixture.componentInstance['form'].patchValue({
      website: 'HTTPS://acme.example',
      repository: 'Https://github.com/Acme/Repo',
      chat_channel: 'HTTP://acme.slack.com/archives/C1',
    });

    button('group-composer-create')?.click();
    await flush();

    expect(createCommittee.mock.calls[0][0]).toMatchObject({
      website: 'https://acme.example',
      repository: 'https://github.com/Acme/Repo',
      chat_channel: 'http://acme.slack.com/archives/C1',
    });
  });

  it('caps the name at the upstream 100 characters', async () => {
    await goToBasicInfo();
    expect(field('group-composer-name').maxLength).toBe(100);

    await typeInto('group-composer-name', 'x'.repeat(101));

    expect(button('group-composer-next')?.disabled).toBe(true);
  });

  it('freezes the steps and the rail while the group is saving', async () => {
    createCommittee.mockReturnValue(new Subject());
    await openMembers();

    button('group-composer-create')?.click();
    await flush();

    expect((query('group-composer-body') as HTMLElement & { inert: boolean }).inert).toBe(true);
    expect((query('group-composer-rail') as HTMLElement & { inert: boolean }).inert).toBe(true);
  });

  it('stays open when the group can’t be created', async () => {
    createCommittee.mockReturnValue(throwError(() => new Error('nope')));
    await openMembers();

    button('group-composer-create')?.click();
    await flush();

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error', message: 'Couldn’t create group' }));
    expect(bulkCreate).not.toHaveBeenCalled();
    expect(composer.isOpen()).toBe(true);
    expect(button('group-composer-create')?.disabled).toBe(false);
  });

  it('blocks Create until voting members have a company, role and voting status', async () => {
    await openMembers();
    fixture.componentInstance['form'].controls.enable_voting.setValue(true);
    await flush();

    expect(query('group-composer-member-missing')?.textContent).toContain('company name and HTTPS website');
    button('group-composer-create')?.click();
    await flush();

    expect(createCommittee).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Member details required' }));
  });
});
