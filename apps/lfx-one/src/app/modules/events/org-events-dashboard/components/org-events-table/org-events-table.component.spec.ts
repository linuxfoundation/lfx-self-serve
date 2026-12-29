// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ORG_EVENTS_PAGE_COPY, ORG_EVENTS_ROLL_UP_PAGE_COPY } from '@lfx-one/shared/constants';
import type { OrgEvent, OrgEventCodeCell, OrgEventsResponse } from '@lfx-one/shared/interfaces';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { describe, expect, it } from 'vitest';

import { OrgEventsTableComponent } from './org-events-table.component';

const EVENT: OrgEvent = {
  eventId: 'event-one',
  eventName: 'Open Source Summit',
  eventUrl: null,
  eventRegistrationUrl: null,
  foundation: 'Foundation A',
  eventStartDate: '2027-03-01',
  eventEndDate: '2027-03-03',
  eventCity: 'Denver',
  eventCountry: 'United States',
  eventLocation: null,
  orgAttendeeCount: 3,
  eventRegistrationsGoal: null,
  orgSpeakerAcceptedCount: 0,
  orgSpeakerSubmittedCount: 0,
  isOrgSponsor: true,
};

async function render({
  rollUp = false,
  loadFailed = false,
  events = [EVENT],
  employeeView = false,
}: { rollUp?: boolean; loadFailed?: boolean; events?: OrgEvent[]; employeeView?: boolean } = {}) {
  await TestBed.configureTestingModule({
    imports: [OrgEventsTableComponent],
    providers: [provideNoopAnimations(), { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(employeeView) } }],
  }).compileComponents();

  const fixture = TestBed.createComponent(OrgEventsTableComponent);
  const response: OrgEventsResponse = { data: events, total: events.length, pageSize: 10, offset: 0 };
  fixture.componentRef.setInput('eventsResponse', response);
  fixture.componentRef.setInput('rollUp', rollUp);
  fixture.componentRef.setInput('loadFailed', loadFailed);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('OrgEventsTableComponent', () => {
  it('opens a native registration in the app, in the same tab', async () => {
    const el = await render({ events: [{ ...EVENT, registration: { mode: 'native', url: '/events/my-event/register' } }] });
    const link = el.querySelector<HTMLAnchorElement>('[data-testid^="org-event-action-"] a');

    expect(link?.getAttribute('href')).toBe('/events/my-event/register');
    expect(link?.getAttribute('target')).toBeNull();
  });

  it('opens a cvent registration from the resolved url in a new tab, ahead of the legacy url', async () => {
    const el = await render({
      events: [{ ...EVENT, eventRegistrationUrl: 'https://cvent.me/abc', registration: { mode: 'cvent', url: 'https://cvent.me/abc?utm_source=lfx-one' } }],
    });
    const link = el.querySelector<HTMLAnchorElement>('[data-testid^="org-event-action-"] a');

    expect(link?.getAttribute('href')).toBe('https://cvent.me/abc?utm_source=lfx-one');
    expect(link?.getAttribute('target')).toBe('_blank');
  });

  it('falls back to the legacy registration url when the event has no resolved registration', async () => {
    const el = await render({ events: [{ ...EVENT, eventRegistrationUrl: 'https://cvent.me/abc' }] });

    expect(el.querySelector<HTMLAnchorElement>('[data-testid^="org-event-action-"] a')?.getAttribute('href')).toBe('https://cvent.me/abc');
  });

  it('has no Company column and credits attendees to My Company on a single organization', async () => {
    const el = await render();

    expect(el.querySelector('[data-testid="org-events-company-header"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-event-company-event-one"]')).toBeNull();
    expect(el.querySelector('[data-testid="org-events-attendees-owner"]')?.textContent?.trim()).toBe('My Company');
    expect(el.querySelector('[data-testid="org-event-sponsor-event-one"]')?.textContent?.trim()).toBe('Yes');
  });

  it("follows Event Name with a Company column, one row per company, repeating the event's details", async () => {
    const el = await render({
      rollUp: true,
      events: [
        { ...EVENT, organization: { accountId: 'acc-a', name: 'Acme Motors, Inc.' }, isOrgSponsor: false },
        { ...EVENT, organization: { accountId: 'acc-b', name: 'Acme Robotics' } },
      ],
    });

    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim() ?? '');
    expect(headers.indexOf('Company')).toBe(headers.findIndex((text) => text.startsWith('Event Name')) + 1);
    expect(el.querySelector('[data-testid="org-events-company-header"] button')).toBeNull();
    expect(el.querySelector('[data-testid="org-event-company-event-one-acc-a"]')?.textContent?.trim()).toBe('Acme Motors, Inc.');
    expect(el.querySelector('[data-testid="org-event-company-event-one-acc-b"]')?.textContent?.trim()).toBe('Acme Robotics');
    expect(el.querySelector('[data-testid="org-event-name-event-one-acc-b"]')?.textContent?.trim()).toBe('Open Source Summit');
  });

  it("reads each company's own Event Sponsor flag", async () => {
    const el = await render({
      rollUp: true,
      events: [
        { ...EVENT, organization: { accountId: 'acc-a', name: 'Acme Motors, Inc.' }, isOrgSponsor: false },
        { ...EVENT, organization: { accountId: 'acc-b', name: 'Acme Robotics' } },
      ],
    });

    expect(el.querySelector('[data-testid="org-event-sponsor-event-one-acc-a"]')?.textContent?.trim()).toBe('No');
    expect(el.querySelector('[data-testid="org-event-sponsor-event-one-acc-b"]')?.textContent?.trim()).toBe('Yes');
  });

  it("credits each row's attendees to that company in a roll-up", async () => {
    const el = await render({ rollUp: true, events: [{ ...EVENT, organization: { accountId: 'acc-a', name: 'Acme Motors, Inc.' } }] });

    expect(el.querySelector('[data-testid="org-events-attendees-owner"]')?.textContent?.trim()).toBe(ORG_EVENTS_ROLL_UP_PAGE_COPY.attendeesOwner);
  });

  it("says it could not read the companies' events in a roll-up, and the company's otherwise", async () => {
    const rollUp = await render({ rollUp: true, loadFailed: true, events: [] });
    expect(rollUp.querySelector('[data-testid="org-events-load-error"]')?.textContent).toContain(ORG_EVENTS_ROLL_UP_PAGE_COPY.loadError);
    TestBed.resetTestingModule();

    const single = await render({ loadFailed: true, events: [] });
    expect(single.querySelector('[data-testid="org-events-load-error"]')?.textContent).toContain(ORG_EVENTS_PAGE_COPY.loadError);
  });

  // Epic #5845: the all employee view shows the attendee and speaker numbers as plain text, never as a button that opens the panel.
  it('makes the attendee and speaker numbers buttons in the full view', async () => {
    const el = await render({ events: [{ ...EVENT, orgAttendeeCount: 12, orgSpeakerAcceptedCount: 2, orgSpeakerSubmittedCount: 5 }] });

    expect(el.querySelector('[data-testid="org-event-attendees-event-one"] button')).not.toBeNull();
    expect(el.querySelector('[data-testid="org-event-speakers-event-one"] button')).not.toBeNull();
  });

  it('shows the same numbers as plain text, with no button, in the employee view', async () => {
    const el = await render({ employeeView: true, events: [{ ...EVENT, orgAttendeeCount: 12, orgSpeakerAcceptedCount: 2, orgSpeakerSubmittedCount: 5 }] });

    const attendees = el.querySelector('[data-testid="org-event-attendees-event-one"]');
    const speakers = el.querySelector('[data-testid="org-event-speakers-event-one"]');
    expect(attendees?.querySelector('button')).toBeNull();
    expect(speakers?.querySelector('button')).toBeNull();
    expect(attendees?.textContent).toContain('12');
    expect(speakers?.textContent).toContain('2 / 5');
  });
});

describe('OrgEventsTableComponent company codes (#7832)', () => {
  const PLAIN: OrgEvent = { ...EVENT, eventId: 'event-two', eventName: 'Japan Summit' };
  const CELL: OrgEventCodeCell = { chip: { label: 'Free · 7 of 10 left', tone: 'success' }, sharedCount: 2, hasCode: true };

  async function renderCodes(inputs: Record<string, unknown>, events: OrgEvent[] = [EVENT, PLAIN]) {
    await TestBed.configureTestingModule({
      imports: [OrgEventsTableComponent],
      providers: [provideNoopAnimations(), { provide: OrgLensViewModeService, useValue: { isEmployeeView: signal(false) } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(OrgEventsTableComponent);
    fixture.componentRef.setInput('eventsResponse', { data: events, total: events.length, pageSize: 10, offset: 0 });
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const find = (testId: string) => el.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    return { fixture, el, find };
  }

  it('has no "Your code" column without codes', async () => {
    const { find } = await renderCodes({ codeCells: null });
    expect(find('org-event-code-header')).toBeNull();
    expect(find('org-event-code-event-one')).toBeNull();
  });

  it('shows the status chip and who it is shared with, and a dash for an event without a code', async () => {
    const { find } = await renderCodes({ codeCells: new Map([['event-one', CELL]]) });
    expect(find('org-event-code-header')?.textContent).toContain('Your code');
    expect(find('org-event-code-chip-event-one')?.textContent).toContain('Free · 7 of 10 left');
    expect(find('org-event-code-shared-event-one')?.textContent).toContain('Shared with 2 people');
    expect(find('org-event-code-event-two')?.textContent?.trim()).toBe('—');
    expect(find('org-event-code-menu-event-two')).toBeNull();
  });

  it('offers Share only on the rows it is told to, next to Register, and never on past rows', async () => {
    const upcoming = await renderCodes({ shareEventIds: new Set(['event-two']) });
    expect(upcoming.find('org-event-share-event-one')).toBeNull();
    expect(upcoming.find('org-event-share-event-two')).not.toBeNull();

    TestBed.resetTestingModule();
    const past = await renderCodes({ shareEventIds: new Set(['event-two']), showAction: false });
    expect(past.find('org-event-share-event-two')).toBeNull();
  });

  it('says on past rows how many people it was shared with, read only (#7866)', async () => {
    const { find } = await renderCodes({ showAction: false, sharedCounts: new Map([['event-two', 3]]) });
    expect(find('org-event-code-header')?.textContent?.trim()).toBe('Shared');
    expect(find('org-event-shared-event-two')?.textContent?.trim()).toBe('Shared with 3 people');
    expect(find('org-event-shared-event-one')).toBeNull();
    expect(find('org-event-share-event-two')).toBeNull();
  });

  it('names the link count apart from the code count of a past row, so one person is not counted twice', async () => {
    const { find } = await renderCodes({ showAction: false, codeCells: new Map([['event-one', CELL]]), sharedCounts: new Map([['event-one', 1]]) });
    expect(find('org-event-code-shared-event-one')?.textContent).toContain('Shared with 2 people');
    expect(find('org-event-shared-event-one')?.textContent?.trim()).toBe('Link shared with 1 person');
  });

  it('asks to share the event of the row', async () => {
    const { fixture, find } = await renderCodes({ shareEventIds: new Set(['event-two']) });
    const shared: string[] = [];
    fixture.componentInstance.shareClick.subscribe((event) => shared.push(event.eventId));
    find('org-event-share-event-two')!.click();
    expect(shared).toEqual(['event-two']);
  });

  it('leaves the counts of a row drawn from a code unknown, not zero', async () => {
    const { find } = await renderCodes({}, [{ ...EVENT, codeOnly: true, orgAttendeeCount: 0, isOrgSponsor: null }]);
    expect(find('org-event-attendees-event-one')?.textContent?.trim()).toBe('—');
    expect(find('org-event-speakers-event-one')?.textContent?.trim()).toBe('—');
  });

  it("never shows a goal on an external admin's rows, which carry none (#4432)", async () => {
    const external = Object.fromEntries(Object.entries(EVENT).filter(([field]) => field !== 'eventRegistrationsGoal')) as unknown as OrgEvent;
    const { find } = await renderCodes({ codeCells: new Map([['event-one', CELL]]) }, [external]);
    expect(find('org-events-attendees-owner')?.textContent).not.toContain('Goal');
    expect(find('org-event-attendees-event-one')?.textContent?.trim()).toBe('3');
  });

  it('shows LF staff the goal beside the count and names it in the header (#4432)', async () => {
    const { find } = await renderCodes({ codeCells: new Map([['event-one', CELL]]) }, [{ ...EVENT, eventRegistrationsGoal: 500 }]);
    expect(find('org-events-attendees-owner')?.textContent).toContain('/ Goal');
    expect(find('org-event-attendees-event-one')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 / 500');
  });

  // A working code is a credential: replay must not record it, and it is never a link.
  it('keeps a shown code and a copy-by-hand field out of session replay, and out of every link', async () => {
    const cell: OrgEventCodeCell = { ...CELL, revealed: 'DEMO-CODE', manualValue: 'DEMO-CODE' };
    const { el, find } = await renderCodes({ codeCells: new Map([['event-one', cell]]) });

    expect(find('org-event-code-value-event-one')?.getAttribute('data-dd-privacy')).toBe('hidden');
    expect(find('org-event-code-manual-event-one')?.getAttribute('data-dd-privacy')).toBe('hidden');
    expect([...el.querySelectorAll('a')].some((link) => link.getAttribute('href')?.includes('DEMO-CODE'))).toBe(false);
  });
});
