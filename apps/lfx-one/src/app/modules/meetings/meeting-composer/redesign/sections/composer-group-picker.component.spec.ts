// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import type { Committee, MeetingCommittee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { ProjectContextService } from '@services/project-context.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ComposerGroupPickerComponent } from './composer-group-picker.component';

const TSC = { uid: 'committee-tsc', name: 'TSC', category: 'Technical', total_members: 12, enable_voting: true, writer: true } as Committee;
const LEGAL = { uid: 'committee-legal', name: 'Legal', category: 'Legal', total_members: 1, enable_voting: false, writer: true } as Committee;
const READ_ONLY = { uid: 'committee-read-only', name: 'Read Only', category: 'Other', total_members: 3, enable_voting: false, writer: false } as Committee;

describe('ComposerGroupPickerComponent', () => {
  let fixture: ComponentFixture<ComposerGroupPickerComponent>;
  let form: FormGroup;
  let committees$: () => Observable<Committee[]>;

  const el = (testId: string): HTMLElement | null => document.querySelector(`[data-testid="${testId}"]`);
  const click = (testId: string): void => {
    const target = el(testId);
    (target?.querySelector<HTMLElement>('button, input') ?? target)?.click();
  };
  const render = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const committeesValue = (): MeetingCommittee[] => form.get('committees')?.value;

  const mount = async (options: { visibility?: string; context?: Committee | null; selected?: MeetingCommittee[] } = {}): Promise<void> => {
    form = new FormGroup({
      visibility: new FormControl(options.visibility ?? 'private'),
      committees: new FormControl(options.selected ?? []),
      show_meeting_attendees: new FormControl(false),
      meeting_type: new FormControl('Technical'),
      restricted: new FormControl(false),
      cancel_on_committee_removal: new FormControl('inherit'),
    });
    fixture = TestBed.createComponent(ComposerGroupPickerComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('selectedCommittees', options.selected ?? []);
    fixture.componentRef.setInput('committeeContext', options.context ?? null);
    await render();
  };

  beforeEach(() => {
    committees$ = () => of([TSC, LEGAL]);
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectContextService, useValue: { activeContextUid: () => 'project-1' } },
        {
          provide: CommitteeService,
          useValue: { getCommitteesByProjectOrThrow: () => committees$(), getCommitteeMembers: vi.fn().mockReturnValue(of([])) },
        },
      ],
    });
  });

  it('offers the project groups from the empty state, and disables the ones already added', async () => {
    await mount();
    expect(el('composer-group-empty')?.textContent).toContain('No groups yet');

    click('composer-group-add-empty');
    await render();
    expect(el(`composer-group-option-${TSC.uid}`)?.textContent).toContain('Technical · 12 members');
    expect(el(`composer-group-option-${LEGAL.uid}`)?.textContent).toContain('Legal · 1 member');

    click(`composer-group-option-${TSC.uid}`);
    await render();
    expect(committeesValue().map((committee) => committee.uid)).toEqual([TSC.uid]);
    expect(el('composer-menu')).toBeNull();
    expect(document.activeElement).toBe(el(`meeting-committee-chip-remove-${TSC.uid}`)?.querySelector('button'));

    fixture.componentInstance.addCommittee(TSC.uid);
    await render();
    expect(committeesValue().map((committee) => committee.uid)).toEqual([TSC.uid]);
  });

  it('moves through the group menu with the arrow keys and closes it on Escape', async () => {
    await mount();
    click('composer-group-add-empty');
    await render();
    const option = (uid: string): HTMLElement | null => el(`composer-group-option-${uid}`);
    expect(document.activeElement).toBe(option(TSC.uid));

    option(TSC.uid)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(option(LEGAL.uid));
    option(LEGAL.uid)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(option(TSC.uid));

    option(TSC.uid)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await render();
    expect(el('composer-menu')).toBeNull();
    expect(document.activeElement).toBe(el('composer-group-add-empty')?.querySelector('button'));
  });

  it('adds a picked group to the list and the meeting, and removes it again', async () => {
    await mount();

    fixture.componentInstance['committeesControl'].setValue([TSC.uid]);
    await render();

    expect(el(`meeting-committee-chip-${TSC.uid}`)?.textContent).toContain('Technical · 12 members');
    expect(committeesValue().map((committee) => committee.uid)).toEqual([TSC.uid]);

    click(`meeting-committee-chip-remove-${TSC.uid}`);
    await render();

    expect(el(`meeting-committee-chip-${TSC.uid}`)).toBeNull();
    expect(committeesValue()).toEqual([]);
  });

  it('moves focus to the next group, then the picker, after a keyboard removal', async () => {
    await mount();
    fixture.componentInstance['committeesControl'].setValue([TSC.uid, LEGAL.uid]);
    await render();

    // `click()` reports no click count, as a keyboard activation does.
    click(`meeting-committee-chip-remove-${TSC.uid}`);
    await render();
    expect(document.activeElement).toBe(el(`meeting-committee-chip-remove-${LEGAL.uid}`)?.querySelector('button'));

    click(`meeting-committee-chip-remove-${LEGAL.uid}`);
    await render();
    expect(document.activeElement).toBe(el('composer-group-add-empty')?.querySelector('button'));
  });

  it('leaves focus alone after a pointer removal', async () => {
    await mount();
    fixture.componentInstance['committeesControl'].setValue([TSC.uid, LEGAL.uid]);
    await render();

    el(`meeting-committee-chip-remove-${TSC.uid}`)
      ?.querySelector('button')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await render();

    expect(document.activeElement).toBe(document.body);
  });

  it('sets the voting status from the settings footer once a voting group is picked', async () => {
    await mount({ selected: [{ uid: LEGAL.uid }] });
    expect(el('composer-group-settings')).toBeNull();

    fixture.componentInstance['committeesControl'].setValue([LEGAL.uid, TSC.uid]);
    await render();
    expect(el('composer-group-voting')?.textContent).toContain('Voting status: All');

    click('composer-group-voting');
    await render();
    expect(el('composer-menu')?.textContent).toContain('Only members with the selected voting statuses are invited.');
    const statuses = Array.from(el('composer-menu')?.querySelectorAll('[data-testid^="composer-group-voting-"]') ?? []);
    expect(statuses.map((status) => status.getAttribute('data-testid'))).toEqual([
      'composer-group-voting-all',
      'composer-group-voting-Voting Rep',
      'composer-group-voting-Alternate Voting Rep',
      'composer-group-voting-Observer',
      'composer-group-voting-Emeritus',
    ]);
    click('composer-group-voting-Observer');
    click('composer-group-voting-Voting Rep');
    await render();
    expect(el('composer-menu')).not.toBeNull();
    expect(el('composer-group-voting')?.textContent).toContain('Voting status: Voting Rep, Observer');
    expect(committeesValue().find((committee) => committee.uid === TSC.uid)?.allowed_voting_statuses?.length).toBe(2);

    ['Alternate Voting Rep', 'Emeritus'].forEach((status) => click(`composer-group-voting-${status}`));
    await render();
    expect(fixture.componentInstance['votingStatusesControl'].value).toHaveLength(4);
    expect(el('composer-group-voting')?.textContent).toContain('Voting status: Voting Rep, Alternate Voting Rep, Observer, Emeritus');
    expect(el('composer-group-voting-all')?.getAttribute('aria-selected')).toBe('false');

    click('composer-group-voting-all');
    await render();
    expect(fixture.componentInstance['votingStatusesControl'].value).toEqual([]);
    expect(el('composer-group-voting-all')?.getAttribute('aria-selected')).toBe('true');
  });

  it('sets registration on group removal from the footer, only for public meetings with a group', async () => {
    await mount({ visibility: 'public' });
    expect(el('composer-group-removal')).toBeNull();

    fixture.componentInstance['committeesControl'].setValue([LEGAL.uid]);
    await render();
    expect(el('composer-group-voting')).toBeNull();
    expect(el('composer-group-removal')?.textContent).toContain('Registration on group removal: Project default');

    click('composer-group-removal');
    await render();
    click('cancel-on-committee-removal-cancel');
    await render();
    expect(form.get('cancel_on_committee_removal')?.value).toBe('cancel');
    expect(el('composer-menu')).toBeNull();
    expect(el('composer-group-removal')?.textContent).toContain('Cancel registration');

    form.get('visibility')?.setValue('private');
    await render();
    expect(el('composer-group-removal')).toBeNull();
  });

  it('counts a partial group and asks to invite its removed members again', async () => {
    const members = TestBed.inject(CommitteeService).getCommitteeMembers as ReturnType<typeof vi.fn>;
    members.mockReturnValue(of([{ email: 'ada@acme.example' }, { email: 'grace@acme.example' }]));
    await mount({ selected: [{ uid: TSC.uid }] });
    fixture.componentRef.setInput('invitedEmails', new Set(['ada@acme.example', 'grace@acme.example']));
    await render();
    expect(el(`meeting-committee-add-all-${TSC.uid}`)).toBeNull();

    fixture.componentRef.setInput('invitedEmails', new Set(['ada@acme.example']));
    await render();
    expect(el(`meeting-committee-meta-${TSC.uid}`)?.textContent).toContain('Technical · 1 of 2 members');

    const restored: string[][] = [];
    fixture.componentInstance.restoreMembers.subscribe((emails) => restored.push(emails));
    click(`meeting-committee-add-all-${TSC.uid}`);
    expect(restored).toEqual([['grace@acme.example']]);
    await render();
    expect(document.activeElement).toBe(el(`meeting-committee-chip-remove-${TSC.uid}`)?.querySelector('button'));

    fixture.componentRef.setInput('invitedEmails', null);
    await render();
    expect(el(`meeting-committee-add-all-${TSC.uid}`)).toBeNull();
  });

  it('offers no Add all while a group roster failed to load', async () => {
    const members = TestBed.inject(CommitteeService).getCommitteeMembers as ReturnType<typeof vi.fn>;
    members.mockReturnValue(throwError(() => new Error('down')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mount({ selected: [{ uid: TSC.uid }] });
    fixture.componentRef.setInput('invitedEmails', new Set<string>());
    await render();

    expect(el('meeting-committee-members-error')).not.toBeNull();
    expect(el(`meeting-committee-add-all-${TSC.uid}`)).toBeNull();
  });

  it('shows the group of a group-scoped create locked, without a picker', async () => {
    await mount({ context: TSC });

    expect(fixture.componentInstance.canAddGroups()).toBe(false);
    expect(el(`meeting-committee-chip-${TSC.uid}`)?.textContent).toContain('TSC');
    expect(el('meeting-committee-locked')).not.toBeNull();
    expect(el(`meeting-committee-chip-remove-${TSC.uid}`)).toBeNull();
  });

  it('shows loading while the scoping group resolves', async () => {
    await mount();
    fixture.componentRef.setInput('contextLoading', true);
    await render();

    expect(el('composer-group-picker-loading')).not.toBeNull();
    expect(el('composer-group-add-empty')).toBeNull();
  });

  it('asks the host to retry a scoping group that failed to load', async () => {
    await mount();
    const retry = vi.fn();
    fixture.componentInstance.retryContext.subscribe(retry);
    fixture.componentRef.setInput('contextFailed', true);
    await render();

    expect(el('meeting-committee-context-error')?.getAttribute('role')).toBe('alert');
    click('meeting-committee-context-retry');

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('announces a member load failure and retries it', async () => {
    const members = TestBed.inject(CommitteeService).getCommitteeMembers as ReturnType<typeof vi.fn>;
    members.mockReturnValue(throwError(() => new Error('down')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mount({ selected: [{ uid: TSC.uid }] });

    expect(el('meeting-committee-members-error')?.getAttribute('role')).toBe('alert');

    members.mockReturnValue(of([]));
    click('meeting-committee-members-retry');
    await render();

    expect(el('meeting-committee-members-error')).toBeNull();
  });

  it('offers a retry when the groups fail to load', async () => {
    committees$ = () => throwError(() => new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mount();

    expect(el('meeting-committee-options-error')).not.toBeNull();

    committees$ = () => of([TSC]);
    click('meeting-committee-options-retry');
    await render();

    expect(el('meeting-committee-options-error')).toBeNull();
    expect(fixture.componentInstance.optionRows().map((row) => row.uid)).toEqual([TSC.uid]);
  });

  it('only offers groups the caller can manage, and says so', async () => {
    committees$ = () => of([TSC, READ_ONLY]);
    await mount();

    expect(fixture.componentInstance.optionRows().map((row) => row.uid)).toEqual([TSC.uid]);
    expect(el('meeting-committee-unmanageable-hint')?.textContent).toContain('Only groups you can manage are listed');
  });

  it('shows no hint when every group is manageable', async () => {
    await mount();

    expect(el('meeting-committee-unmanageable-hint')).toBeNull();
  });

  it('keeps an already-picked group the caller cannot manage, so a saved meeting still renders it', async () => {
    committees$ = () => of([TSC, READ_ONLY]);
    await mount({ selected: [{ uid: READ_ONLY.uid, name: READ_ONLY.name }] });

    expect(fixture.componentInstance.optionRows().map((row) => row.uid)).toEqual([TSC.uid, READ_ONLY.uid]);
    expect(el(`meeting-committee-chip-${READ_ONLY.uid}`)?.textContent).toContain('Read Only');
    expect(el('meeting-committee-unmanageable-hint')).toBeNull();
  });
});
