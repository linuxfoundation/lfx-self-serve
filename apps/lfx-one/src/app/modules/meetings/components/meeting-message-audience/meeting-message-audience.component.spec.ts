// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MEETING_MESSAGE_EMPTY_AUDIENCE } from '@lfx-one/shared/constants';
import { Meeting, MeetingRegistrant, MeetingRsvp } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MeetingMessageAudienceComponent } from './meeting-message-audience.component';

/** State-only: counts, roster loading and group toggles need no markup. */
@Component({ selector: 'lfx-meeting-message-audience-state', template: '' })
class AudienceStateComponent extends MeetingMessageAudienceComponent {
  public select(response: 'accepted' | 'pending', checked: boolean): void {
    this.setResponse(response, checked);
  }
  public all(checked: boolean): void {
    this.setAll(checked);
  }
  public committee(uid: string, checked: boolean): void {
    this.setCommittee(uid, checked);
  }
  public shown(): void {
    this.onPanelShow();
  }
  public hidden(): void {
    this.onPanelHide();
  }
  public escape(event: Event): void {
    this.onPanelEscape(event);
  }
  public expanded(): boolean {
    return this.panelOpen();
  }
}

const MEETING = {
  id: 'm-1',
  title: 'Sync',
  start_time: '2099-01-01T13:00:00Z',
  duration: 60,
  organizer: true,
  is_invite_responses_enabled: true,
  committees: [{ uid: 'tsc', name: 'TSC' }],
} as unknown as Meeting;

const accepted = { response_type: 'accepted', scope: 'all', occurrence_id: '' } as MeetingRsvp;
const ROSTER = [
  { uid: 'a', email: 'a@example.com', rsvp: accepted, occurrence_id: null },
  { uid: 'b', email: 'b@example.com', rsvp: null, occurrence_id: null, committee_uid: 'tsc', committee_name: 'TSC', type: 'committee' },
  { uid: 'c', email: '', rsvp: null, occurrence_id: null },
] as MeetingRegistrant[];

async function mount(getMeetingRegistrants = vi.fn().mockReturnValue(of(ROSTER)), meeting: Meeting = MEETING) {
  TestBed.configureTestingModule({ providers: [provideNoopAnimations(), { provide: MeetingService, useValue: { getMeetingRegistrants } }] });
  const fixture = TestBed.createComponent(AudienceStateComponent);
  fixture.componentRef.setInput('meeting', meeting);
  fixture.componentInstance.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true });
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, getMeetingRegistrants };
}

describe('MeetingMessageAudienceComponent', () => {
  it('reads the roster only once active, with RSVPs and v2 committee UIDs for the date', async () => {
    const { fixture, component, getMeetingRegistrants } = await mount();
    expect(getMeetingRegistrants).not.toHaveBeenCalled();

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    expect(getMeetingRegistrants).toHaveBeenCalledWith('m-1', true, undefined, true, undefined, true);
    expect(component.recipientCount()).toBe(2);
    expect(component.missingEmailCount()).toBe(1);
    expect(component.audienceLabel()).toBe('All guests');
    expect(component.committeeGroups()).toEqual([{ value: 'tsc', label: 'TSC', count: 1 }]);
  });

  it('combines groups and leaves "all" when one is picked', async () => {
    const { fixture, component } = await mount();
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    component.select('accepted', true);
    expect(component.audience()).toEqual({ all: false, responses: ['accepted'], committee_uids: [], registrant_uids: [] });
    expect(component.recipientCount()).toBe(1);

    component.select('pending', true);
    expect(component.recipientCount()).toBe(2);
    expect(component.audienceLabel()).toBe('Accepted, Awaiting');

    component.all(false);
    expect(component.recipientCount()).toBe(0);
  });

  it('picks committees from the dropdown and drops them again', async () => {
    const { fixture, component } = await mount();
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();

    component.committee('tsc', true);
    expect(component.audience()).toEqual({ all: false, responses: [], committee_uids: ['tsc'], registrant_uids: [] });
    expect(component.recipientCount()).toBe(1);

    component.committee('tsc', false);
    expect(component.audience().committee_uids).toEqual([]);
    expect(component.recipientCount()).toBe(0);
  });

  it('tracks whether the dropdown is open for aria-expanded', async () => {
    const { component } = await mount();
    expect(component.expanded()).toBe(false);
    component.shown();
    expect(component.expanded()).toBe(true);
    component.hidden();
    expect(component.expanded()).toBe(false);
  });

  it('keeps Escape in the dropdown from reaching the guest list drawer underneath', async () => {
    const { component } = await mount();
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    const stop = vi.spyOn(event, 'stopPropagation');

    component.escape(event);

    expect(stop).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('reports loading, then a failure that can be retried', async () => {
    const pending = new Subject<MeetingRegistrant[]>();
    const getMeetingRegistrants = vi
      .fn()
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValue(of(ROSTER));
    const { fixture, component } = await mount(getMeetingRegistrants);
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(component.loading()).toBe(true);

    component.occurrenceId.set('4070948400');
    fixture.detectChanges();
    expect(component.loadFailed()).toBe(true);
    expect(getMeetingRegistrants).toHaveBeenLastCalledWith('m-1', true, '4070948400', true, undefined, true);

    component.retry();
    fixture.detectChanges();
    expect(component.loadFailed()).toBe(false);
    expect(component.recipientCount()).toBe(2);
  });
});
