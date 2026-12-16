// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_HELP,
  MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL,
  MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE,
} from '@lfx-one/shared/constants';
import {
  MentorshipProgram,
  MentorshipProgramDetailTab,
  MentorshipProgramMenuItem,
  MentorshipProgramStatus,
  MentorshipProgramVisibilityAction,
} from '@lfx-one/shared/interfaces';
import { buildMentorshipProgramsUrl } from '@lfx-one/shared/utils';
import { ConfirmationService } from 'primeng/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProgramDetailHeaderComponent } from './program-detail-header.component';

describe('ProgramDetailHeaderComponent — tabs', () => {
  const program = (status: MentorshipProgramStatus): MentorshipProgram => ({
    id: 'mp_1',
    slug: 'thanos-fan-out-query-observability',
    name: 'Thanos: Fan-Out Query Observability',
    projectName: 'CNCF',
    status,
    stats: { mentors: 2, mentees: 0, graduated: 3 },
    createdOn: '2026-03-01T00:00:00.000Z',
    updatedOn: '2026-07-30T00:00:00.000Z',
  });

  let fixture: ComponentFixture<ProgramDetailHeaderComponent>;

  const render = (status: MentorshipProgramStatus, activeTab: MentorshipProgramDetailTab = 'current-mentees'): void => {
    fixture = TestBed.createComponent(ProgramDetailHeaderComponent);
    fixture.componentRef.setInput('program', program(status));
    fixture.componentRef.setInput('tabCounts', { currentMentees: 4, pastMentees: 7, mentors: 2, terms: 3 });
    fixture.componentRef.setInput('activeTab', activeTab);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProgramDetailHeaderComponent],
      providers: [provideNoopAnimations()],
    });
  });

  const tabText = (value: string): string =>
    ((fixture.nativeElement as HTMLElement).querySelector(`[data-testid="mentorship-program-detail-tab-${value}"]`)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();

  it('shows the project name alone as the season line', () => {
    render('accepting');

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="mentorship-program-detail-season"]')?.textContent?.trim()).toBe('CNCF');
  });

  it('shows the created date and the program admin who submitted the program', () => {
    render('accepting');
    fixture.componentRef.setInput('submitter', { name: 'Jane Doe', email: 'jane.doe@example.org', avatarUrl: null });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="mentorship-program-meta-date"]')?.textContent).toContain('Created');
    expect(el.querySelector('[data-testid="mentorship-program-meta-date"]')?.textContent).toContain('Mar 1, 2026');
    expect(el.querySelector('[data-testid="mentorship-program-meta-admin-name"]')?.textContent?.trim()).toBe('Jane Doe');
    expect(el.querySelector('[data-testid="mentorship-program-meta-admin-email"]')?.getAttribute('href')).toBe('mailto:jane.doe@example.org');
  });

  it('leaves the program admin out when the submitter is unknown', () => {
    render('accepting');
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="mentorship-program-meta-date"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="mentorship-program-meta-admin"]')).toBeNull();
  });

  it('renders the four tabs in order, each with its own count', () => {
    render('accepting');

    expect(tabText('current-mentees')).toBe('Current Mentees 4');
    expect(tabText('past-mentees')).toBe('Past Mentees 7');
    expect(tabText('mentors')).toBe('Mentors 2');
    expect(tabText('terms')).toBe('Terms 3');
  });

  it('shows a dash for a count whose read failed', () => {
    render('accepting');
    fixture.componentRef.setInput('tabCounts', { currentMentees: null, pastMentees: 7, mentors: null, terms: 3 });
    fixture.detectChanges();

    expect(tabText('current-mentees')).toBe('Current Mentees –');
    expect(tabText('past-mentees')).toBe('Past Mentees 7');
    expect(tabText('mentors')).toBe('Mentors –');
  });

  const tabValues = (): (string | null)[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]')).map(
      (tab) => tab.getAttribute('data-testid')?.replace('mentorship-program-detail-tab-', '') ?? null
    );

  it('shows a pending program the Terms tab only, with its count', () => {
    render('pending-review', 'terms');

    expect(tabValues()).toEqual(['terms']);
    expect(tabText('terms')).toBe('Terms 3');
  });

  it.each(['accepting', 'in-progress', 'upcoming', 'completed', 'rejected', 'hidden'] as const)('shows a %s program all four tabs', (status) => {
    render(status);

    expect(tabValues()).toEqual(['current-mentees', 'past-mentees', 'mentors', 'terms']);
  });

  it.each(['ArrowRight', 'ArrowLeft', 'Home', 'End'])('keeps a pending program on Terms on %s', (key) => {
    render('pending-review', 'terms');
    const emitted: MentorshipProgramDetailTab[] = [];
    fixture.componentInstance.tabChange.subscribe((tab) => emitted.push(tab));

    (fixture.nativeElement as HTMLElement)
      .querySelector('[data-testid="mentorship-program-detail-tabs"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    expect(emitted).toEqual(['terms']);
  });

  it('keeps the same labels once the program is completed', () => {
    render('completed');

    expect(tabText('current-mentees')).toBe('Current Mentees 4');
    expect(tabText('past-mentees')).toBe('Past Mentees 7');
  });
});

describe('ProgramDetailHeaderComponent — actions', () => {
  const program = (status: MentorshipProgramStatus): MentorshipProgram => ({
    id: 'mp_1',
    slug: 'thanos-fan-out-query-observability',
    name: 'Thanos: Fan-Out Query Observability',
    projectName: 'CNCF',
    status,
    stats: { mentors: 2, mentees: 0, graduated: 3 },
    createdOn: '2026-03-01T00:00:00.000Z',
    updatedOn: '2026-07-30T00:00:00.000Z',
  });

  let fixture: ComponentFixture<ProgramDetailHeaderComponent>;

  const render = (status: MentorshipProgramStatus): void => {
    fixture = TestBed.createComponent(ProgramDetailHeaderComponent);
    fixture.componentRef.setInput('program', program(status));
    fixture.componentRef.setInput('tabCounts', { currentMentees: 4, pastMentees: 7, mentors: 2, terms: 3 });
    fixture.componentRef.setInput('activeTab', status === 'pending-review' ? 'terms' : 'current-mentees');
    fixture.detectChanges();
  };

  /** The `…` menu rows, read from the component since the popup only renders once opened. */
  const menuItems = (): MentorshipProgramMenuItem[] =>
    (fixture.componentInstance as unknown as { moreMenuItems: () => MentorshipProgramMenuItem[] }).moreMenuItems();

  const query = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProgramDetailHeaderComponent],
      providers: [provideNoopAnimations()],
    });
  });

  it('links View Public Page to the program on the public mentorship site, in a new tab', () => {
    render('accepting');

    const link = query('mentorship-program-detail-view-public');
    expect(link?.getAttribute('href')).toBe(buildMentorshipProgramsUrl(environment.urls.mentorship, 'mp_1'));
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each(['accepting', 'in-progress', 'upcoming', 'completed'] as const)('shows View Public Page on a %s program', (status) => {
    render(status);

    expect(query('mentorship-program-detail-view-public')).not.toBeNull();
  });

  it.each(['pending-review', 'rejected', 'hidden'] as const)('hides View Public Page on a %s program', (status) => {
    render(status);

    expect(query('mentorship-program-detail-view-public')).toBeNull();
  });

  it.each(['accepting', 'in-progress', 'upcoming', 'completed'] as const)('offers Hide on a %s program', (status) => {
    render(status);

    expect(menuItems().map((item) => item.action)).toEqual(['hide']);
    expect(query('mentorship-program-detail-more')).not.toBeNull();
  });

  it('offers Unhide on a hidden program', () => {
    render('hidden');

    expect(menuItems().map((item) => item.action)).toEqual(['unhide']);
  });

  it.each(['pending-review', 'rejected'] as const)('shows no menu on a %s program', (status) => {
    render(status);

    expect(menuItems()).toEqual([]);
    expect(query('mentorship-program-detail-more')).toBeNull();
  });

  it.each([
    ['accepting', 'hide'],
    ['hidden', 'unhide'],
  ] as const)('on a %s program, emits %s only once the admin confirms', (status, action) => {
    render(status);
    const confirmationService = fixture.debugElement.injector.get(ConfirmationService);
    const confirm = vi.spyOn(confirmationService, 'confirm');
    const emitted: MentorshipProgramVisibilityAction[] = [];
    fixture.componentInstance.visibilityChange.subscribe((value) => emitted.push(value));

    menuItems()[0].command();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(emitted).toEqual([]);

    confirm.mock.calls[0][0].accept?.();
    expect(emitted).toEqual([action]);
  });

  it('opens the confirm once when the menu activates a row the way its Enter key does', async () => {
    render('accepting');
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    const trigger = query('mentorship-program-detail-more')?.querySelector('button') as HTMLButtonElement;

    trigger.click();
    fixture.detectChanges();
    await fixture.whenStable();
    // The menu reports `onShow` once its overlay has rendered, so read the trigger after one more pass.
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // PrimeNG's Enter and Space click the focused row's `a` or `button`, falling back to the `li` itself.
    const row = document.body.querySelector('li[data-pc-section="menuitem"]');
    const target = row?.querySelector<HTMLElement>('a,button');
    expect(target?.getAttribute('data-testid')).toBe('mentorship-program-detail-menu-hide');
    target?.click();

    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('disables the menu button while a visibility change is saving', () => {
    render('accepting');
    fixture.componentRef.setInput('visibilityBusy', true);
    fixture.detectChanges();

    expect(query('mentorship-program-detail-more')?.querySelector('button')?.disabled).toBe(true);
  });
});

describe('ProgramDetailHeaderComponent — accept mentor requests', () => {
  let fixture: ComponentFixture<ProgramDetailHeaderComponent>;

  const render = (setting: Pick<MentorshipProgram, 'acceptMentorRequests' | 'mentorRequestsOpen'>): void => {
    fixture = TestBed.createComponent(ProgramDetailHeaderComponent);
    fixture.componentRef.setInput('program', {
      id: 'mp_1',
      slug: 'program-one',
      name: 'Program One',
      projectName: 'CNCF',
      status: 'accepting',
      stats: { mentors: 0, mentees: 0, graduated: 0 },
      createdOn: '2026-03-01T00:00:00.000Z',
      updatedOn: '2026-03-01T00:00:00.000Z',
      ...setting,
    } satisfies MentorshipProgram);
    fixture.componentRef.setInput('tabCounts', { currentMentees: 0, pastMentees: 0, mentors: 0, terms: 0 });
    fixture.componentRef.setInput('activeTab', 'current-mentees');
    fixture.detectChanges();
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  /** `ngModel` writes the value after a microtask; render once more so the switch shows it. */
  const settleModel = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const toggleInput = (): HTMLInputElement | null =>
    el().querySelector<HTMLInputElement>('[data-test="mentorship-program-detail-mentor-requests-toggle"] input');

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ProgramDetailHeaderComponent], providers: [provideNoopAnimations()] });
  });

  it('shows the setting with its label and help text', async () => {
    render({ acceptMentorRequests: true, mentorRequestsOpen: true });
    await settleModel();
    const section = el().querySelector('[data-testid="mentorship-program-detail-mentor-requests"]');

    expect(section?.textContent).toContain(MENTORSHIP_ACCEPT_MENTOR_REQUESTS_LABEL);
    expect(section?.textContent).toContain(MENTORSHIP_ACCEPT_MENTOR_REQUESTS_HELP);
    expect(toggleInput()?.checked).toBe(true);
  });

  it('puts the id on the switch input alone, so the label names and toggles it', () => {
    render({ acceptMentorRequests: false });
    const matches = el().querySelectorAll('#mentorship-program-detail-mentor-requests-toggle');

    expect(matches).toHaveLength(1);
    expect(matches[0]).toBe(toggleInput());
  });

  it('reads a program without the setting as off', async () => {
    render({});
    await settleModel();

    expect(toggleInput()?.checked).toBe(false);
  });

  it('emits the new value when the admin flips the toggle', () => {
    render({ acceptMentorRequests: false, mentorRequestsOpen: false });
    const changes: boolean[] = [];
    fixture.componentInstance.mentorRequestsChange.subscribe((accept) => changes.push(accept));

    toggleInput()?.click();

    expect(changes).toEqual([true]);
  });

  it('disables the toggle while the setting is saving', () => {
    render({ acceptMentorRequests: false });
    fixture.componentRef.setInput('mentorRequestsBusy', true);
    fixture.detectChanges();

    expect(toggleInput()?.disabled).toBe(true);
  });

  it.each([
    ['on but closed', { acceptMentorRequests: true, mentorRequestsOpen: false }, true],
    ['on and open', { acceptMentorRequests: true, mentorRequestsOpen: true }, false],
    ['on while saving, open unknown', { acceptMentorRequests: true }, false],
    ['off', { acceptMentorRequests: false, mentorRequestsOpen: false }, false],
  ])('shows the closed note only when the setting is %s', (_label, setting, shown) => {
    render(setting);
    const note = el().querySelector('[data-testid="mentorship-program-detail-mentor-requests-closed"]');

    expect(note !== null).toBe(shown);
    if (shown) expect(note?.textContent?.trim()).toBe(MENTORSHIP_MENTOR_REQUESTS_CLOSED_NOTE);
  });
});
