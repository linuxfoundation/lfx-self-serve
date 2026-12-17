// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MailingListMeetingMaterial } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MailingListMaterialsComponent } from './mailing-list-materials.component';

const FILE: MailingListMeetingMaterial = {
  artifact_id: 'a1',
  name: 'board-deck.pdf',
  type: 'file',
  url: 'https://lists.example/dl/a1',
  mailing_list_name: 'Acme Governing Board',
  received_at: '2026-12-11T09:00:00Z',
  email: { subject: 'Agenda for Dec 16', sender_name: 'The ED', sent_at: '2026-12-11T08:59:00Z', url: 'https://lists.example/g/acme+board/message/77' },
};

const LINK: MailingListMeetingMaterial = {
  artifact_id: 'a2',
  name: 'Pre-read',
  type: 'link',
  url: 'https://example.org/pre-read',
  received_at: '2026-12-12T09:00:00Z',
};

describe('MailingListMaterialsComponent', () => {
  let fixture: ComponentFixture<MailingListMaterialsComponent>;
  let getMeeting: ReturnType<typeof vi.fn>;
  let getPastMeeting: ReturnType<typeof vi.fn>;

  const root = (): HTMLElement => fixture.nativeElement;
  const items = (): HTMLElement[] => Array.from(root().querySelectorAll('[data-testid="mailing-list-materials-item"]'));

  const render = async (inputs: { pastMeetingId?: string; meetingId?: string; occurrenceId?: string }): Promise<void> => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    getMeeting = vi.fn().mockReturnValue(of([FILE, LINK]));
    getPastMeeting = vi.fn().mockReturnValue(of([FILE]));
    TestBed.configureTestingModule({
      providers: [{ provide: MeetingService, useValue: { getMeetingMailingListMaterials: getMeeting, getPastMeetingMailingListMaterials: getPastMeeting } }],
    });
    fixture = TestBed.createComponent(MailingListMaterialsComponent);
  });

  it('reads one occurrence of a scheduled meeting and lists each file with its email', async () => {
    await render({ meetingId: 'meeting-1', occurrenceId: 'occ-1' });

    expect(getMeeting).toHaveBeenCalledWith('meeting-1', 'occ-1');
    expect(getPastMeeting).not.toHaveBeenCalled();
    expect(items()).toHaveLength(2);
    expect(items()[0].textContent).toContain('board-deck.pdf');
    expect(items()[0].textContent).toContain('Acme Governing Board');
    const emailLink = items()[0].querySelector<HTMLAnchorElement>('[data-testid="mailing-list-materials-email-link"]');
    expect(emailLink?.textContent?.trim()).toBe('Agenda for Dec 16');
    expect(emailLink?.getAttribute('href')).toBe('https://lists.example/g/acme+board/message/77');
    expect(emailLink?.getAttribute('rel')).toContain('noopener');
  });

  it('offers Download for a file and Open for a link, and shows no email line for a link without one', async () => {
    await render({ meetingId: 'meeting-1' });

    expect(items()[0].querySelector('[data-testid="mailing-list-materials-open"]')?.textContent).toContain('Download');
    expect(items()[1].querySelector('[data-testid="mailing-list-materials-open"]')?.textContent).toContain('Open');
    expect(items()[1].querySelector('[data-testid="mailing-list-materials-email"]')).toBeNull();
  });

  it('reads a past meeting when a past meeting id is given, ahead of the meeting inputs', async () => {
    await render({ pastMeetingId: 'past-1', meetingId: 'meeting-1' });

    expect(getPastMeeting).toHaveBeenCalledWith('past-1');
    expect(getMeeting).not.toHaveBeenCalled();
    expect(items()).toHaveLength(1);
  });

  it('renders nothing, not even a heading, when nothing arrived for the occurrence', async () => {
    getMeeting.mockReturnValue(of([]));

    await render({ meetingId: 'meeting-1' });

    expect(root().querySelector('[data-testid="mailing-list-materials"]')).toBeNull();
    expect(root().textContent?.trim()).toBe('');
  });

  it('reads nothing without a meeting', async () => {
    await render({});

    expect(getMeeting).not.toHaveBeenCalled();
    expect(getPastMeeting).not.toHaveBeenCalled();
    expect(items()).toHaveLength(0);
  });
});
