// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { Committee, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupComposerComponent } from './group-composer.component';
import { GroupComposerService } from './group-composer.service';

describe('GroupComposerComponent', () => {
  let fixture: ComponentFixture<GroupComposerComponent>;
  let composer: GroupComposerService;
  let getCommittees: ReturnType<typeof vi.fn>;
  let clearContextLens: ReturnType<typeof vi.fn>;
  let getMailingLists: ReturnType<typeof vi.fn>;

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
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: CommitteeService, useValue: { getCommitteesByProjectOrThrow: getCommittees } },
        { provide: LensService, useValue: { clearContextLens } },
        { provide: MailingListService, useValue: { getMailingListsByProject: getMailingLists } },
      ],
    });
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
});
