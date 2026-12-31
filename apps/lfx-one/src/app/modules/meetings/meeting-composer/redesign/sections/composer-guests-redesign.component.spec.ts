// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FormControl, FormGroup } from '@angular/forms';
import type { CommitteeMember, ComposerGuestChip, MeetingRegistrantWithState, MeetingSelfGuest } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { MeetingInviteResendService } from '@services/meeting-invite-resend.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { SearchService } from '@services/search.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, NEVER, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerFormService } from '../../meeting-composer-form.service';
import { ComposerGroupPickerComponent } from './composer-group-picker.component';
import { ComposerGuestsRedesignComponent } from './composer-guests-redesign.component';

describe('ComposerGuestsRedesignComponent', () => {
  let fixture: ComponentFixture<ComposerGuestsRedesignComponent>;
  let formService: MeetingComposerFormService;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let selfGuest$: BehaviorSubject<MeetingSelfGuest | null>;

  const SELF_GUEST: MeetingSelfGuest = {
    email: 'pat.doe@acme.example',
    first_name: 'Pat',
    last_name: 'Doe',
    job_title: null,
    org_name: 'Acme',
    username: 'pdoe',
    avatar_url: null,
    matchEmails: ['pat.doe@acme.example'],
  };

  const guest = (overrides: Partial<MeetingRegistrantWithState> = {}): MeetingRegistrantWithState => ({
    uid: 'registrant-1',
    meeting_id: 'meeting-1',
    occurrence_id: null,
    email: 'ada@acme.example',
    first_name: 'Ada',
    last_name: 'Byron',
    job_title: null,
    org_name: null,
    host: false,
    org_is_member: false,
    org_is_project_member: false,
    avatar_url: null,
    username: null,
    linkedin_profile: null,
    created_at: '',
    updated_at: '',
    type: 'direct',
    invite_accepted: null,
    attended: null,
    state: 'existing',
    ...overrides,
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => el(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const click = (testId: string): void => {
    const target = el(testId);
    (target?.querySelector('button') ?? target)?.click();
  };
  const render = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    dialogOpen = vi.fn().mockReturnValue({ onClose: NEVER });
    selfGuest$ = new BehaviorSubject<MeetingSelfGuest | null>(SELF_GUEST);
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveAnnouncer, useValue: { announce: vi.fn().mockResolvedValue(undefined) } },
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open: dialogOpen } },
        { provide: CommitteeService, useValue: { getCommitteesByProjectOrThrow: () => of([]), getCommitteeMembers: () => of([]) } },
        { provide: SearchService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: UserService, useValue: { getMeetingSelfGuest: () => selfGuest$ } },
        { provide: MeetingInviteResendService, useValue: { canResend: () => true, isResending: () => false, confirmAndResend: vi.fn() } },
        {
          provide: MeetingService,
          useValue: {
            createRegistrantFormGroup: () => new FormGroup({ email: new FormControl(''), first_name: new FormControl(''), last_name: new FormControl('') }),
            stripMetadata: (meetingUid: string, registrant: MeetingRegistrantWithState) => ({ ...registrant, meeting_id: meetingUid }),
            getChangedFields: () => ({}),
          },
        },
      ],
    });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(ComposerGuestsRedesignComponent);
    fixture.componentRef.setInput('form', formService.form());
    await render();
  });

  it('shows the empty list with the search, its hint and the actions', () => {
    expect(fixture.nativeElement.querySelector('#composer-guest-search')?.getAttribute('aria-label')).toBe('Search and add guests');
    expect(text('composer-guests-input-hint')).toBe(
      'Searches people in meetings you can see, by name, LF username or email. Select people, or type/paste emails separated by commas.'
    );
    expect(text('composer-guest-actions')).toBe('Add group Add manually');
    expect(text('ui-tab-count-people')).toBe('0');
    // Filling the row keeps the tab list from overflowing into a scrollbar.
    expect(Array.from(el('composer-guests-tabs')?.classList ?? [])).toEqual(expect.arrayContaining(['min-w-0', 'flex-1']));
    expect(text('composer-guests-empty')).toContain('No guests yet');
    expect(el('composer-guests-filter')).toBeNull();
  });

  it("gives the group picker the draft's project, not the globally active one", () => {
    const picker = fixture.debugElement.query(By.directive(ComposerGroupPickerComponent)).componentInstance as ComposerGroupPickerComponent;

    expect(picker.projectUid()).toBe(formService.effectiveProjectUid());
    expect(picker.projectUid()).toBe('project-1');
  });

  it('opens the manual guest dialog from Add manually', () => {
    click('composer-guest-manual-link');

    expect(dialogOpen).toHaveBeenCalledTimes(1);
  });

  it('counts people and groups on the tabs, and switches between them', async () => {
    formService.setGuests([guest(), guest({ uid: 'registrant-2', email: 'grace@acme.example' })]);
    formService
      .form()
      .get('committees')
      ?.setValue([{ uid: 'committee-tsc' }]);
    await render();
    expect(text('ui-tab-count-people')).toBe('2');
    expect(text('ui-tab-count-groups')).toBe('1');
    expect(el('composer-guests-groups')?.classList).toContain('hidden');
    expect(el('composer-guests-people')?.classList).toContain('flex');

    click('ui-tab-groups');
    await render();
    expect(el('composer-guests-people')?.classList).toContain('hidden');
    expect(el('composer-guests-groups')?.classList).toContain('flex');
  });

  it('adds the signed-in user from Add me with a You badge, then hides the button', async () => {
    click('composer-guest-add-self');
    await render();

    const [row] = formService.guests();
    expect(el(`composer-guest-row-${row.tempId}`)?.querySelector('[data-testid="composer-guest-you"]')).not.toBeNull();
    expect(text(`composer-guest-subline-${row.tempId}`)).toBe('pat.doe@acme.example · LFX member · Acme');
    expect(el('composer-guest-add-self')).toBeNull();
  });

  it('adds the guests input chips in order, a directory person marked as an LFX member', async () => {
    const chip = (email: string, first: string, last: string, username: string | null): ComposerGuestChip => ({
      kind: username ? 'person' : 'email',
      email,
      first_name: first,
      last_name: last,
      job_title: null,
      org_name: null,
      username,
      label: email,
      initials: '',
    });
    fixture.componentInstance['onGuestsAdd']([chip('grace@acme.example', 'Grace', 'Hopper', 'ghopper'), chip('sam@acme.example', 'Sam', 'Guest', null)]);
    await render();

    const [first, second] = formService.guests();
    expect([first.email, second.email]).toEqual(['grace@acme.example', 'sam@acme.example']);
    expect([second.first_name, second.last_name]).toEqual(['Sam', 'Guest']);
    expect(text(`composer-guest-subline-${first.tempId}`)).toBe('grace@acme.example · LFX member');
  });

  describe('guests without names', () => {
    const chip = (email: string, first = '', last = ''): ComposerGuestChip => ({
      kind: 'email',
      email,
      first_name: first,
      last_name: last,
      job_title: null,
      org_name: null,
      username: null,
      label: email,
      initials: '',
    });
    let dialogs: { close: Subject<{ guest: Record<string, unknown> } | undefined>; destroy: Subject<void> }[];

    beforeEach(() => {
      dialogs = [];
      dialogOpen.mockImplementation(() => {
        const dialog = { close: new Subject<{ guest: Record<string, unknown> } | undefined>(), destroy: new Subject<void>() };
        dialogs.push(dialog);
        return { onClose: dialog.close, onDestroy: dialog.destroy };
      });
    });

    const finish = (index: number, guest?: Record<string, unknown>): void => {
      dialogs[index].close.next(guest ? { guest } : undefined);
      dialogs[index].destroy.next();
    };

    it('asks for each name in turn once the previous dialog is gone, keeping the field order', () => {
      fixture.componentInstance['onGuestsAdd']([chip('ada@acme.example', 'Ada', 'Lovelace'), chip('one@acme.example'), chip('two@acme.example')]);

      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(dialogOpen.mock.calls[0][1].data.prefill.email).toBe('one@acme.example');
      dialogs[0].close.next({ guest: { email: 'one@acme.example', first_name: 'One', last_name: 'Guest' } });
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      dialogs[0].destroy.next();

      expect(dialogOpen).toHaveBeenCalledTimes(2);
      expect(formService.guests()).toEqual([]);
      finish(1, { email: 'two@acme.example', first_name: 'Two', last_name: 'Guest' });

      expect(formService.guests().map((guest) => guest.email)).toEqual(['ada@acme.example', 'one@acme.example', 'two@acme.example']);
    });

    it('stops on a cancel, adds the rest and puts the unnamed back in the field', async () => {
      fixture.componentInstance['onGuestsAdd']([chip('one@acme.example'), chip('ada@acme.example', 'Ada', 'Lovelace'), chip('two@acme.example')]);
      finish(0);
      await render();

      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(formService.guests().map((guest) => guest.email)).toEqual(['ada@acme.example']);
      expect(el('composer-guests-input-chips')?.textContent).toContain('one@acme.example');
      expect(el('composer-guests-input-chips')?.textContent).toContain('two@acme.example');
    });
  });

  it('names the group a guest came through', async () => {
    formService.setGuests([guest({ type: 'committee', committee_name: 'TSC' })]);
    await render();

    expect(text('composer-guest-subline-registrant-1')).toBe('ada@acme.example · via TSC');
  });

  it('marks a guest as host from the row toggle', async () => {
    formService.setGuests([guest()]);
    await render();

    click('composer-guest-host-toggle-registrant-1');
    await render();

    expect(el('composer-guest-host-toggle-registrant-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(el('composer-guest-host')).not.toBeNull();
  });

  it('marks a guest optional from the row select', async () => {
    formService.setGuests([guest()]);
    await render();

    const select = fixture.debugElement.query(By.css('[data-testid="composer-guest-attendance-registrant-1"]'));
    expect(select.componentInstance.value()).toBe('required');

    select.componentInstance.value.set('optional');
    await render();

    expect(formService.guests()[0].attendance).toBe('optional');
    expect(formService.guests()[0].state).toBe('modified');
  });

  it('removes a guest from the row', async () => {
    formService.setGuests([guest()]);
    await render();

    click('composer-guest-remove-registrant-1');
    await render();

    expect(el('composer-guest-row-registrant-1')).toBeNull();
    expect(formService.guests()[0].state).toBe('deleted');
  });

  it('hands focus to the next remove button, then to the guest search', async () => {
    formService.setGuests([guest(), guest({ uid: 'registrant-2', email: 'grace@acme.example' })]);
    await render();

    click('composer-guest-remove-registrant-1');
    await render();
    expect(document.activeElement).toBe(el('composer-guest-remove-registrant-2'));

    click('composer-guest-remove-registrant-2');
    await render();
    expect(document.activeElement?.id).toBe('composer-guest-search');
  });

  it('moves focus to the guest search when clearing the filter hides it', async () => {
    formService.setGuests([guest()]);
    fixture.componentInstance['onFilterChange']('ada');
    await render();
    expect(el('composer-guests-filter')).not.toBeNull();

    fixture.componentInstance['onFilterChange']('');
    await render();
    expect(el('composer-guests-filter')).toBeNull();
    expect(document.activeElement?.id).toBe('composer-guest-search');
  });

  it('offers a search past ten guests, and a reset when nothing matches', async () => {
    const people = (count: number): MeetingRegistrantWithState[] =>
      Array.from({ length: count }, (_, index) => guest({ uid: `registrant-${index}`, email: `person${index}@acme.example` }));
    formService.setGuests(people(10));
    await render();
    expect(el('composer-guests-filter')).toBeNull();

    formService.setGuests(people(11));
    await render();
    expect(el('composer-guests-filter')).not.toBeNull();

    fixture.componentInstance['onFilterChange']('person3');
    await render();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="composer-guests-list"] li')).toHaveLength(1);

    fixture.componentInstance['onFilterChange']('nobody');
    await render();
    expect(text('composer-guests-filter-empty')).toContain('No guests match');

    click('composer-guests-filter-reset');
    await render();
    expect(document.activeElement).toBe(el('composer-guests-filter')?.querySelector('input'));
    expect(fixture.nativeElement.querySelectorAll('[data-testid="composer-guests-list"] li')).toHaveLength(11);
  });

  it('lets an edit undo a removal and offers to resend invites', async () => {
    formService.mode.set('edit');
    formService.meetingId.set('meeting-1');
    formService.setGuests([guest()]);
    await render();
    expect(el('composer-guest-resend-registrant-1')).not.toBeNull();

    click('composer-guest-remove-registrant-1');
    await render();
    expect(text('composer-guest-undo-message')).toBe('Ada Byron removed.');

    click('composer-guest-undo-button');
    await render();
    expect(el('composer-guest-undo')).toBeNull();
    expect(el('composer-guest-row-registrant-1')).not.toBeNull();
  });

  it('shows the load failure with a retry', async () => {
    const retry = vi.spyOn(formService, 'retryLoadGuests').mockImplementation(() => undefined);
    formService.meetingId.set('meeting-1');
    formService.guestsLoadFailed.set(true);
    await render();

    click('composer-guests-load-retry');

    expect(el('composer-guests-load-error')).not.toBeNull();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows the load failure as unavailable with no retry when there is no meeting to retry against', async () => {
    const retry = vi.spyOn(formService, 'retryLoadGuests').mockImplementation(() => undefined);
    formService.guestsLoadFailed.set(true);
    await render();

    expect(el('composer-guests-load-error')).not.toBeNull();
    expect(el('composer-guests-load-unavailable')).not.toBeNull();
    expect(el('composer-guests-load-retry')).toBeNull();
    expect(retry).not.toHaveBeenCalled();
  });

  it('shows People when Add me is pressed from the Groups tab', async () => {
    click('ui-tab-groups');
    await render();
    click('composer-guest-add-self');
    await render();

    expect(el('composer-guests-people')?.classList).toContain('flex');
    expect(el('composer-guests-groups')?.classList).toContain('hidden');
  });

  it('adds a group from the actions row without leaving the People tab', async () => {
    fixture.componentInstance['groupPicker']()?.addCommittee('committee-tsc');
    await render();

    expect(formService.selectedCommitteeUids()).toEqual(['committee-tsc']);
    expect(el('composer-guests-people')?.classList).toContain('flex');
  });

  it("brings a group's removed member back on Add all", async () => {
    const member = { email: 'ada@acme.example', first_name: 'Ada', last_name: 'Byron' } as CommitteeMember;
    formService.setGuests([guest({ type: 'committee', committee_name: 'TSC' })]);
    await render();
    click('composer-guest-remove-registrant-1');
    await render();
    expect(el('composer-guest-row-registrant-1')).toBeNull();

    const picker = fixture.componentInstance['groupPicker']();
    picker?.restoreMembers.emit(['ada@acme.example']);
    picker?.committeeMembersChange.emit([member]);
    await render();

    expect(el('composer-guest-row-registrant-1')).not.toBeNull();
    expect(formService.guests()[0].state).toBe('existing');
  });

  it('scopes the section to the occurrence when editing one', async () => {
    formService.mode.set('edit');
    formService.occurrenceId.set('1700000000');
    formService.setGuests([guest()]);
    await render();

    expect(fixture.nativeElement.querySelector('#composer-guest-search')?.getAttribute('aria-label')).toBe('Add guests to this occurrence');
    expect(text('composer-guest-subline-registrant-1')).toBe('ada@acme.example · Series guest');
    expect(el('composer-guest-remove-registrant-1')).toBeNull();
    expect(el('composer-guests-groups')).toBeNull();
    expect(el('composer-guests-tabs')).toBeNull();
    expect(el('composer-group-add')).toBeNull();
  });
});
