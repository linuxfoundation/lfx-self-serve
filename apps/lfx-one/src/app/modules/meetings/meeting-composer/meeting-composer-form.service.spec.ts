// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { MEETING_ATTACHMENT_WRITE_CONCURRENCY, MEETING_COMPOSER_SECTIONS, YOUTUBE_MAX_MEETING_TITLE_LENGTH } from '@lfx-one/shared/constants';
import {
  CancelOnCommitteeRemoval,
  CommitteeMemberRole,
  CommitteeMemberVotingStatus,
  MeetingType,
  MeetingVisibility,
  RecurrenceType,
} from '@lfx-one/shared/enums';
import type {
  Committee,
  CommitteeMember,
  Meeting,
  MeetingComposerSection,
  MeetingComposerSectionId,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRegistrantWithState,
  PastMeeting,
  PendingAttachment,
  PresignAttachmentResponse,
} from '@lfx-one/shared/interfaces';
import { detectBrowserTimezoneOption } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerFormService } from './meeting-composer-form.service';
import { MeetingComposerService } from './meeting-composer.service';
import { ComposerAgendaResourcesComponent } from './sections/composer-agenda-resources.component';

/**
 * Covers the submit pipeline's generation guard — the composer host outlives every open, so a save
 * that resolves after a close+reopen must neither emit (the host would toast and close the new open)
 * nor warn when there was nothing queued to attach.
 */
/** The real rail entry, now that `MeetingComposerSection` is derived from the constant. */
const composerSection = (id: MeetingComposerSectionId): MeetingComposerSection => MEETING_COMPOSER_SECTIONS.filter((section) => section.id === id)[0];

describe('MeetingComposerFormService — submit generation guard', () => {
  let service: MeetingComposerFormService;
  let createMeeting: ReturnType<typeof vi.fn>;
  let addMeetingRegistrants: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  const REGISTRANT = { meeting_id: '', email: 'guest@example.com', first_name: 'Guest', last_name: 'One' };

  beforeEach(() => {
    createMeeting = vi.fn();
    addMeetingRegistrants = vi.fn().mockReturnValue(of({ summary: { successful: 1, failed: 0 } }));
    messageAdd = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            createMeeting,
            updateMeeting: vi.fn(),
            addMeetingRegistrants,
            updateMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            deleteMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            createMeetingAttachment: vi.fn(),
            deleteMeetingAttachment: vi.fn(),
            uploadMeetingFile: vi.fn(),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
  });

  it('does not emit when the composer reopened while the save was in flight', () => {
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    service.initialize({ mode: 'create', projectUid: 'project-1' });
    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    expect(emissions).toEqual([]);
    expect(addMeetingRegistrants).not.toHaveBeenCalled();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Partially saved' }));
  });

  it('does not emit when the composer reopened while the dependent work was in flight', () => {
    const registrants = new Subject<unknown>();
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    addMeetingRegistrants.mockReturnValue(registrants);
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    // The save itself already landed, so this exercises the guard after the dependent work — not the
    // one before it.
    expect(addMeetingRegistrants).toHaveBeenCalled();

    service.initialize({ mode: 'create', projectUid: 'project-1' });
    registrants.next({ summary: { successful: 0, failed: 1 } });
    registrants.complete();

    expect(emissions).toEqual([]);
  });

  it('still reports guest failures that landed after the composer reopened', () => {
    const registrants = new Subject<unknown>();
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    addMeetingRegistrants.mockReturnValue(registrants);
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    service.submit().subscribe();
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    const reopened = { toAdd: [REGISTRANT], toUpdate: [], toDelete: [] };
    service.registrantUpdates.set(reopened);

    registrants.next({ summary: { successful: 0, failed: 1 } });
    registrants.complete();

    // The guests belonged to the meeting that was already saved: staying silent would tell the
    // organizer the save was clean when a guest never made it.
    expect(messageAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Partially saved',
        detail: 'The meeting you created saved, but 1 guest(s) did not. Your current draft is unaffected.',
      })
    );
    // The warning is about the previous open, so the queues the reopened composer is holding stay put.
    expect(service.registrantUpdates()).toBe(reopened);
  });

  it('warns about guest failures on a save the composer is still open for', () => {
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    addMeetingRegistrants.mockReturnValue(of({ summary: { successful: 0, failed: 1 } }));
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    // Nothing reopened, so the drawer on screen is still the one that saved: the warning points at a
    // form the organizer can act on, which is what separates this wording from the stale one.
    expect(emissions).toEqual([{ id: 'meeting-1' }]);
    expect(messageAdd).toHaveBeenCalledWith({
      severity: 'warn',
      summary: 'Meeting Created',
      detail: '1 guest(s) could not be saved. You can manage them later.',
    });
  });

  // PCC-1745: a guest picked from a group can land without the group link; the organizer has to be told.
  it('warns which guests were added without their group, even when every guest was saved', () => {
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    addMeetingRegistrants.mockReturnValue(
      of({
        summary: { successful: 1, failed: 0 },
        without_group: [{ email: 'guest@example.com', committee_uid: 'c-1', committee_name: 'Security WG' }],
      })
    );
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(emissions).toEqual([{ id: 'meeting-1' }]);
    expect(messageAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Guests not linked to their group',
        detail: expect.stringContaining('Security WG: guest@example.com'),
        styleClass: 'dd-privacy-mask',
      })
    );
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining('could not be saved') }));
  });

  it('does not show the group notice when no guest lost their group', () => {
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    service.submit().subscribe();

    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ summary: 'Guests not linked to their group' }));
  });

  it('stays silent about partial saves when nothing was queued to attach', () => {
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);

    service.submit().subscribe();

    service.initialize({ mode: 'create', projectUid: 'project-1' });
    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    expect(messageAdd).not.toHaveBeenCalled();
  });

  it('does not count already-saved links as pending attachment work', () => {
    const links = service.form().get('important_links') as FormArray;
    links.push(
      new FormGroup({
        title: new FormControl('Charter'),
        url: new FormControl('https://example.com'),
        uid: new FormControl('link-1'),
      })
    );

    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);

    service.submit().subscribe();

    service.initialize({ mode: 'create', projectUid: 'project-1' });
    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    expect(messageAdd).not.toHaveBeenCalled();
  });

  it('emits the saved meeting so the composer closes when the create response carries no id', () => {
    createMeeting.mockReturnValue(of({} as Meeting));
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(emissions).toHaveLength(1);
    expect(addMeetingRegistrants).not.toHaveBeenCalled();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Partially saved' }));
  });

  it('stamps guests queued before the meeting existed with the created meeting id', () => {
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    service.submit().subscribe();

    expect(addMeetingRegistrants).toHaveBeenCalledWith('meeting-1', [expect.objectContaining({ meeting_id: 'meeting-1' })]);
  });

  /**
   * Closing without reopening deliberately leaves the generation alone, so the save runs to completion.
   * @description Reviewer feedback asked for the token to be invalidated on every close as well, not just
   * on reopen. Doing that would break the create path: `announceCreatedMeeting` in the host is the only
   * route back to a meeting now that creating no longer navigates, and it only fires on an emission. A
   * close that bumped the generation would swallow the emission for a meeting that genuinely was created,
   * and — because the guests were in fact attached — would replace the "Meeting created" toast with the
   * "guests and resources were not attached" warning. The state writes the guard exists to prevent
   * (`meetingId.set`, `reportDependentResults`) are harmless here, because they are all reset by the next
   * `initialize()`. These two cases pin that down so a future change to it has to be deliberate.
   */
  it('emits and attaches guests when the composer closed without reopening', () => {
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);
    service.registrantUpdates.set({ toAdd: [REGISTRANT], toUpdate: [], toDelete: [] });

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    // No `initialize()` — a close on its own touches nothing the submit pipeline reads.
    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    expect(emissions).toEqual([{ id: 'meeting-1' }]);
    expect(addMeetingRegistrants).toHaveBeenCalledWith('meeting-1', [expect.objectContaining({ meeting_id: 'meeting-1' })]);
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ summary: 'Partially saved' }));
  });

  it('clears the submitting flag when the composer closed without reopening', () => {
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);

    service.submit().subscribe();
    expect(service.submitting()).toBe(true);

    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    // The reopen cases leave this to the next `initialize()`; a plain close has no next `initialize()`,
    // so the flag has to be cleared here or the reopened composer would start with Save disabled.
    expect(service.submitting()).toBe(false);
  });
});

describe('MeetingComposerFormService — Zoom expiry refusal toast', () => {
  let service: MeetingComposerFormService;
  let createMeeting: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  const REFUSAL = 'start_time is more than 360 days after 2026-01-10: Zoom deletes meetings that are not started for 12 months';
  const badRequest = (message: string) => new HttpErrorResponse({ status: 400, error: { error: message } });

  beforeEach(() => {
    createMeeting = vi.fn();
    messageAdd = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: { createMeeting } },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
  });

  it("shows the API's own sentence when the API refuses the start", () => {
    createMeeting.mockReturnValue(throwError(() => badRequest(REFUSAL)));

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: REFUSAL }));
  });

  it('shows the generic text for any other 400', () => {
    createMeeting.mockReturnValue(throwError(() => badRequest('title is required')));

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Failed to create meeting. Please try again.' }));
  });

  it('keeps the stale wording when the refusal arrives after the composer reopened', () => {
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);

    service.submit().subscribe();
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    created.error(badRequest(REFUSAL));

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: 'An earlier meeting could not be created. Your current draft is unaffected.' }));
  });
});

/**
 * Covers the attachment-deletion queue across a save.
 * @description `processAttachmentOperations` snapshots the queue up front, so what survives the pass is
 * not simply "the queue, cleared": the ids that failed have to stay, and anything the organizer removed
 * while the requests were in flight has to stay too — clearing wholesale would drop it with no trace,
 * and clearing nothing would retry a delete upstream has already applied.
 */
describe('MeetingComposerFormService — attachment deletion queue', () => {
  let service: MeetingComposerFormService;
  let deleteMeetingAttachment: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    deleteMeetingAttachment = vi.fn().mockReturnValue(of(undefined));
    messageAdd = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            createMeeting: vi.fn().mockReturnValue(of({ id: 'meeting-1' } as Meeting)),
            updateMeeting: vi.fn(),
            addMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            updateMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            deleteMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            createMeetingAttachment: vi.fn(),
            deleteMeetingAttachment,
            uploadMeetingFile: vi.fn(),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
  });

  it('keeps the ids whose delete failed and drops the ones that succeeded', () => {
    deleteMeetingAttachment.mockImplementation((_meetingId: string, attachmentId: string) =>
      attachmentId === 'doc-2' ? throwError(() => new Error('upstream refused')) : of(undefined)
    );
    service.deleteAttachment('doc-1');
    service.deleteAttachment('doc-2');

    service.submit().subscribe();

    expect(service.pendingAttachmentDeletions()).toEqual(['doc-2']);
    // Counted as a resource failure, so the organizer is told the meeting saved but the removal didn't.
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: expect.stringContaining('1 resource(s)') }));
  });

  it('keeps a deletion queued after the pass snapshotted the queue', () => {
    const firstDelete = new Subject<void>();
    deleteMeetingAttachment.mockReturnValue(firstDelete);
    service.deleteAttachment('doc-1');

    service.submit().subscribe();

    // Queued while the request is in flight, so it is not in the snapshot the pass is working from.
    service.deleteAttachment('doc-2');
    firstDelete.next();
    firstDelete.complete();

    expect(service.pendingAttachmentDeletions()).toEqual(['doc-2']);
    expect(deleteMeetingAttachment).toHaveBeenCalledTimes(1);
  });

  it('reports nothing when every queued deletion succeeded', () => {
    service.deleteAttachment('doc-1');
    service.deleteAttachment('doc-2');

    service.submit().subscribe();

    expect(service.pendingAttachmentDeletions()).toEqual([]);
    expect(messageAdd).not.toHaveBeenCalled();
  });

  // A save carrying twenty documents used to open twenty simultaneous requests against the
  // gateway, because every attachment pass fanned out over whatever the organizer had queued.
  it('caps how many attachment writes are in flight at once', () => {
    deleteMeetingAttachment.mockReturnValue(new Subject<void>());
    for (let index = 0; index < MEETING_ATTACHMENT_WRITE_CONCURRENCY + 3; index += 1) {
      service.deleteAttachment(`doc-${index}`);
    }

    service.submit().subscribe();

    expect(deleteMeetingAttachment).toHaveBeenCalledTimes(MEETING_ATTACHMENT_WRITE_CONCURRENCY);
  });

  it('leaves the reopened composer\u2019s deletion queue alone when a stale pass lands', () => {
    const firstDelete = new Subject<void>();
    deleteMeetingAttachment.mockReturnValue(firstDelete);
    service.deleteAttachment('doc-1');

    service.submit().subscribe();

    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.deleteAttachment('doc-1');
    firstDelete.next();
    firstDelete.complete();

    // Same id, different open: dropping it here would silently un-queue a removal the organizer
    // just asked for on a meeting the finished pass knows nothing about.
    expect(service.pendingAttachmentDeletions()).toEqual(['doc-1']);
  });
});

/**
 * Covers the path a picked document takes to the meeting: queued by the Agenda & resources section,
 * held on the form, then uploaded only once the create has returned a meeting id. A file that never
 * reaches `uploadMeetingFile` simply isn't on the saved meeting.
 */
describe('MeetingComposerFormService — selected file uploads', () => {
  let service: MeetingComposerFormService;
  let section: ComposerAgendaResourcesComponent;
  let createMeeting: ReturnType<typeof vi.fn>;
  let createMeetingAttachment: ReturnType<typeof vi.fn>;
  let uploadMeetingFile: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;
  let uploads: Map<string, Subject<PresignAttachmentResponse>>;

  const pdf = (name: string, type = 'application/pdf'): File => new File(['%PDF-1.4'], name, { type });
  const queued = (): PendingAttachment[] => service.form().get('attachments')?.value as PendingAttachment[];
  const finishUpload = (fileName: string): void => {
    uploads.get(fileName)?.next({ uid: `uid-${fileName}`, file_url: 'https://storage.example.test/signed' } as PresignAttachmentResponse);
    uploads.get(fileName)?.complete();
  };

  beforeEach(async () => {
    uploads = new Map();
    createMeeting = vi.fn();
    createMeetingAttachment = vi.fn();
    uploadMeetingFile = vi.fn((_meetingId: string, file: File) => {
      const upload = new Subject<PresignAttachmentResponse>();
      uploads.set(file.name, upload);
      return upload;
    });
    messageAdd = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            createMeeting,
            updateMeeting: vi.fn(),
            addMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            updateMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            deleteMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            createMeetingAttachment,
            deleteMeetingAttachment: vi.fn(),
            uploadMeetingFile,
          },
        },
      ],
    });
    TestBed.overrideComponent(ComposerAgendaResourcesComponent, { set: { template: '', imports: [] } });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });

    const fixture = TestBed.createComponent(ComposerAgendaResourcesComponent);
    fixture.componentRef.setInput('form', service.form());
    section = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads the selected files only after the meeting exists, and emits once they finish', () => {
    const charter = pdf('charter.pdf');
    const minutes = pdf('minutes.md', '');
    section['onFileSelect']({ files: [charter, minutes] });
    const created = new Subject<Meeting>();
    createMeeting.mockReturnValue(created);

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(uploadMeetingFile).not.toHaveBeenCalled();

    created.next({ id: 'meeting-1' } as Meeting);
    created.complete();

    // The original File goes up as the body; the queued metadata — including the MIME type resolved for
    // the blank-typed Markdown file — rides along for the presign.
    expect(uploadMeetingFile).toHaveBeenCalledTimes(2);
    expect(uploadMeetingFile).toHaveBeenCalledWith('meeting-1', charter, { name: 'charter.pdf', file_size: charter.size, file_type: 'application/pdf' });
    expect(uploadMeetingFile).toHaveBeenCalledWith('meeting-1', minutes, { name: 'minutes.md', file_size: minutes.size, file_type: 'text/markdown' });
    expect(emissions).toEqual([]);

    finishUpload('charter.pdf');
    expect(emissions).toEqual([]);

    finishUpload('minutes.md');
    expect(emissions).toEqual([{ id: 'meeting-1' }]);
    // The presigned PUT is the whole upload: nothing else is written for a file.
    expect(createMeetingAttachment).not.toHaveBeenCalled();
    expect(messageAdd).not.toHaveBeenCalled();
  });

  it('does not upload a file that was removed before saving', () => {
    section['onFileSelect']({ files: [pdf('removed.pdf'), pdf('kept.pdf')] });
    section['onRemoveAttachment'](queued()[0].id);
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));

    service.submit().subscribe();

    expect(uploadMeetingFile).toHaveBeenCalledTimes(1);
    expect(uploadMeetingFile).toHaveBeenCalledWith('meeting-1', expect.objectContaining({ name: 'kept.pdf' }), expect.objectContaining({ name: 'kept.pdf' }));
  });

  it('still emits the created meeting and warns about the one file that failed', () => {
    section['onFileSelect']({ files: [pdf('good.pdf'), pdf('bad.pdf')] });
    createMeeting.mockReturnValue(of({ id: 'meeting-1' } as Meeting));

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    finishUpload('good.pdf');
    uploads.get('bad.pdf')?.error(new HttpErrorResponse({ status: 502 }));

    expect(emissions).toEqual([{ id: 'meeting-1' }]);
    expect(messageAdd).toHaveBeenCalledTimes(1);
    expect(messageAdd).toHaveBeenCalledWith({
      severity: 'warn',
      summary: 'Meeting Created',
      detail: '1 resource(s) could not be saved. You can manage them later.',
    });
  });
});

/**
 * Covers the guest list the Guests section renders from. It lives here rather than in the section
 * because the composer host destroys the section on every section change.
 */
describe('MeetingComposerFormService — guest list', () => {
  let service: MeetingComposerFormService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
  });

  it('derives the pending registrant changes from the guest list', () => {
    service.setGuests([
      { email: 'new@example.com', state: 'new' } as MeetingRegistrantWithState,
      { uid: 'guest-2', email: 'gone@example.com', state: 'deleted' } as MeetingRegistrantWithState,
      { uid: 'guest-3', email: 'kept@example.com', state: 'existing' } as MeetingRegistrantWithState,
    ]);

    expect(service.registrantUpdates()).toEqual({
      toAdd: [{ meeting_id: '', email: 'new@example.com' }],
      toUpdate: [],
      toDelete: ['guest-2'],
    });
  });

  it('clears the guest list on reopen', () => {
    service.setGuests([{ email: 'new@example.com', state: 'new' } as MeetingRegistrantWithState]);

    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.guests()).toEqual([]);
    expect(service.registrantUpdates()).toEqual({ toAdd: [], toUpdate: [], toDelete: [] });
  });
});

/**
 * Covers the retry behind the edit-mode load-failure state. `meetingId` is also set by a successful
 * create, so an unguarded retry would hydrate a create form from the meeting it just saved.
 */
describe('MeetingComposerFormService — load retry', () => {
  let service: MeetingComposerFormService;
  let getMeeting: ReturnType<typeof vi.fn>;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;
  let closeComposer: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    getMeeting = vi.fn().mockReturnValue(throwError(() => new Error('not found')));
    getMeetingRegistrants = vi.fn().mockReturnValue(of([] as MeetingRegistrant[]));
    messageAdd = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants,
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    // Spied, not stubbed: the real close still runs, so a test that closes the composer leaves the
    // same state behind as the drawer does.
    closeComposer = vi.spyOn(TestBed.inject(MeetingComposerService), 'close');
  });

  it('re-fetches the meeting after a failed edit-mode load', () => {
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.meetingLoadFailed()).toBe(true);
    expect(getMeeting).toHaveBeenCalledTimes(1);

    service.retryLoadMeeting();

    expect(getMeeting).toHaveBeenCalledTimes(2);
  });

  // GH-1463: the "via [Group]" chip needs `committee_*` metadata, which the registrant listing only
  // returns behind `include_committee`. Dropping that flag would silently restore the missing chip.
  it('asks for committee enrichment when loading the guest list', () => {
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(getMeetingRegistrants).toHaveBeenCalledWith('meeting-1', false, undefined, true, undefined, true);
  });

  it('fails the guest load rather than accepting a truncated page', () => {
    // A partial page reads as "these people are not registered yet", and the organizer's next act
    // is to invite them again — duplicate invites to guests who already have one. The retry banner
    // is the honest answer, and the `catchError` below already raises it.
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(getMeetingRegistrants.mock.calls[0][3]).toBe(true);
  });

  it('leaves a guest list that loaded fine alone on retry', () => {
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    expect(getMeetingRegistrants).toHaveBeenCalledTimes(1);

    service.retryLoadMeeting();

    expect(getMeetingRegistrants).toHaveBeenCalledTimes(1);
  });

  it('re-fetches the guests too when their own request failed', () => {
    getMeetingRegistrants.mockReturnValueOnce(throwError(() => new Error('boom')));
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.guestsLoadFailed()).toBe(true);

    service.retryLoadMeeting();

    expect(getMeetingRegistrants).toHaveBeenCalledTimes(2);
  });

  it('clears the failure and hydrates the form when the retry succeeds', () => {
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    expect(service.meetingLoadFailed()).toBe(true);

    getMeeting.mockReturnValue(of({ id: 'meeting-1', title: 'Retried meeting', organizer: true } as Meeting));
    service.retryLoadMeeting();

    expect(service.meetingLoadFailed()).toBe(false);
    expect(service.meeting()?.title).toBe('Retried meeting');
    expect(service.form().get('title')?.value).toBe('Retried meeting');
  });

  it('ignores a retry while a load is still in flight', () => {
    // A pending fetch leaves `loading` true, which is the state a second click on Try again would hit.
    getMeeting.mockReturnValue(new Subject<Meeting>());
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    expect(service.loading()).toBe(true);

    service.retryLoadMeeting();

    expect(getMeeting).toHaveBeenCalledTimes(1);
  });

  it('does not re-fetch an edit-mode open that never had a meeting uid', () => {
    service.initialize({ mode: 'edit' });

    service.retryLoadMeeting();

    expect(getMeeting).not.toHaveBeenCalled();
  });

  // GH-1464: `aiPrompt` is a scratch field the save payload never carries, but it lives in the group
  // `validateForSubmit()` reads. A validator on it would block the meeting from saving over a value
  // the meeting doesn't even have, with no error UI anywhere to explain the dead button.
  it('does not let an over-long AI goal block the meeting save', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({
      title: 'Composer meeting',
      meeting_type: 'Technical',
      visibility: 'private',
      restricted: true,
      // Create mode seeds no schedule (GH-1454), so a submittable form has to state one here.
      startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      startTime: '10:00 AM',
      timezone: 'UTC',
    });
    expect(service.validateForSubmit()).toBe(true);

    service.form().get('aiPrompt')?.setValue('x'.repeat(5000));

    expect(service.validateForSubmit()).toBe(true);
  });

  it('leaves the attendee toggle pristine when a submit fails validation', () => {
    // The bulk mark exists to reveal validation messages, and this control has no validators — so
    // marking it displays nothing and instead tells the attendee picker the organizer opted out.
    // The picker seeds their standing choice from `dirty` on every mount, and create mode never
    // hydrates, so one failed save would otherwise suppress group defaults for the whole session.
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.validateForSubmit()).toBe(false);

    expect(service.form().get('show_meeting_attendees')?.dirty).toBe(false);
    // The controls the mark is actually for still get it.
    expect(service.form().get('title')?.dirty).toBe(true);
  });

  it('does not re-fetch in create mode, where meetingId comes from the save', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');

    service.retryLoadMeeting();

    expect(getMeeting).not.toHaveBeenCalled();
  });

  // GH-2037 split these two apart on the full-page editor, and the composer flattened them back
  // into one not-found toast: a 5xx was announced as a missing meeting, and a genuinely missing
  // one still offered a Try again that could only fail the same way.
  it('treats a request that never got through as retryable, and does not call it not found', () => {
    getMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.meetingLoadFailure()).toBe('retryable');
    expect(messageAdd).not.toHaveBeenCalled();

    service.retryLoadMeeting();

    expect(getMeeting).toHaveBeenCalledTimes(2);
  });

  it('treats a 403 as denied, keeps the drawer, and refuses the retry', () => {
    getMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.meetingLoadFailure()).toBe('denied');
    // The drawer's own panel carries the reason, and the meeting is still there: a toast saying
    // "not found" over it is the mislabelling #2037 was filed about, pointed the other way.
    expect(messageAdd).not.toHaveBeenCalled();
    expect(closeComposer).not.toHaveBeenCalled();

    service.retryLoadMeeting();

    expect(getMeeting).toHaveBeenCalledTimes(1);
  });

  /**
   * A 403 is not the only shape a revoked organizer arrives in, and on this endpoint it is not the
   * usual one: `GET /api/meetings/:uid` carries no permission middleware and answers 200 to anyone
   * who can see the meeting, while `organizer` is a separate non-throwing FGA check the controller
   * normalizes to `false`. The loss shows up in the payload, so hydrating past it hands back an
   * editable form for a meeting the organizer can no longer save.
   */
  it('treats a 200 that says the caller is not the organizer as denied', () => {
    getMeeting.mockReturnValue(of({ id: 'meeting-1', title: 'Someone else\u2019s meeting', organizer: false } as Meeting));

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.meetingLoadFailure()).toBe('denied');
    expect(service.isHydrated()).toBe(false);
    expect(service.loading()).toBe(false);
    // Same reasoning as the 403 above: the drawer's own panel carries the reason, and a toast over
    // it would mislabel a permission loss as a failed request.
    expect(messageAdd).not.toHaveBeenCalled();
    expect(closeComposer).not.toHaveBeenCalled();

    service.retryLoadMeeting();

    expect(getMeeting).toHaveBeenCalledTimes(1);
  });

  it('fails closed when the payload carries no organizer field at all', () => {
    // `!== true` rather than `=== false`: a response that drops the field is not evidence of access.
    // The meeting card's own pre-edit probe reads it the same way.
    getMeeting.mockReturnValue(of({ id: 'meeting-1', title: 'Fieldless meeting' } as Meeting));

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.meetingLoadFailure()).toBe('denied');
    expect(service.isHydrated()).toBe(false);
  });

  /**
   * #2037's second criterion: a meeting that genuinely does not exist still says so and returns the
   * organizer to the meetings list. The composer route redirects there and opens over it, so the
   * drawer closing is what that return consists of - left open it is an edit form for nothing, and
   * the list it covers is the one place the organizer can act.
   */
  it('closes the composer on a 404 and names the meeting missing, rather than describing a failure', () => {
    getMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(closeComposer).toHaveBeenCalledTimes(1);
    expect(service.meetingLoadFailure()).toBeNull();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Meeting not found' }));
  });

  it('refuses to submit an edit form that never hydrated', () => {
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // The form is empty because the fetch failed, not because the organizer emptied it. Saving it
    // would write those blanks over the meeting that is still there.
    expect(service.isHydrated()).toBe(false);
    expect(service.validateForSubmit()).toBe(false);
  });
});

/**
 * Covers the save gate the composer footer and the rail both read. Save is gated on whole-form
 * validity, so every control that carries a validator has to be reachable from some section's
 * `isSectionValid` — otherwise the organizer gets a dead Save button and nothing pointing at the
 * cause. These assert the sections that own the easy-to-miss controls.
 */
describe('MeetingComposerFormService — save gate', () => {
  let service: MeetingComposerFormService;
  // Read through a closure rather than baked into the provider: `effectiveProjectUid` reads
  // `activeContextUid()` as a plain call, and `initialize()` writes `contextProjectUid`, which is what
  // actually invalidates the computed — so changing this and reopening is enough.
  let ambientProjectUid: string | null = null;

  beforeEach(() => {
    ambientProjectUid = null;

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => ambientProjectUid } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical', visibility: 'private', restricted: true });
  });

  // `meeting_type` carries `Validators.required` and nothing else, and the control is never disabled,
  // so the `?.value` clause below is the whole of the gate: a `?.valid` clause next to it could never
  // be false. Nothing covered that clause, and losing it would walk an organizer who cleared the type
  // past details-access into a save the validator is silently holding shut.
  it('flags details-access when the meeting type is missing', () => {
    service.form().patchValue({ meeting_type: '' });

    expect(service.isSectionValid('details-access')).toBe(false);

    service.form().patchValue({ meeting_type: 'Technical' });

    expect(service.isSectionValid('details-access')).toBe(true);
  });

  // The API, PCC and Zoom all accept early-join values outside [10, 60], and edit mode patches
  // whatever is stored verbatim — so this is a real state, not a typing-only one.
  it('flags date-schedule when the early-join value falls outside the allowed range', () => {
    service.form().get('early_join_time_minutes')?.setValue(90);

    expect(service.form().valid).toBe(false);
    expect(service.isSectionValid('date-schedule')).toBe(false);
  });

  // The expiry horizon is a group-level error (like futureDateTime), so the date controls' own `.valid`
  // never reflects it: without a check in the section the rail reports complete while Save stays disabled.
  it('flags date-schedule when the start is beyond the Zoom expiry horizon, and clears once it is inside', () => {
    const daysAhead = (days: number): Date => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    service.form().patchValue({ startDate: daysAhead(400), startTime: '10:00 AM', timezone: 'America/New_York', duration: 60 });

    expect(service.form().errors?.['zoomExpiryHorizon']).toBe(true);
    expect(service.isSectionValid('date-schedule')).toBe(false);

    service.form().patchValue({ startDate: daysAhead(30) });

    expect(service.form().errors?.['zoomExpiryHorizon']).toBeUndefined();
    expect(service.isSectionValid('date-schedule')).toBe(true);
  });

  it('flags agenda-resources when the agenda exceeds the cap', () => {
    service.form().get('description')?.setValue('x'.repeat(2001));

    expect(service.form().valid).toBe(false);
    expect(service.isSectionValid('agenda-resources')).toBe(false);
  });

  it('never flags guests, the one section that owns no validated control', () => {
    expect(service.isSectionValid('guests')).toBe(true);
  });

  // `platform-features` is not a required section, but its reminder controls carry validators and are
  // enabled in edit mode. Skipping optional sections is what previously left Save disabled silently.
  it('flags an optional section whose control is invalid', () => {
    service.form().get('reminderHours')?.enable();
    service.form().get('reminderHours')?.setValue(999);

    expect(service.form().valid).toBe(false);
    expect(service.isSectionValid('platform-features')).toBe(false);
    expect(service.sectionNeedsAttention(composerSection('platform-features'), new Set(['platform-features']))).toBe(true);
  });

  it('does not flag an unvisited section in create mode', () => {
    service.form().get('description')?.setValue('x'.repeat(2001));

    expect(service.sectionNeedsAttention(composerSection('agenda-resources'), new Set<MeetingComposerSectionId>())).toBe(false);
  });

  it('routes an off-scale stored duration to Custom rather than leaving the chips unselected', () => {
    service.setDuration(37);

    expect(service.form().get('duration')?.value).toBe('custom');
    expect(service.form().get('customDuration')?.value).toBe(37);
    // Marked so the range error shows, instead of silently deadening submit.
    expect(service.form().get('customDuration')?.touched).toBe(true);
  });

  it('clears the custom control when the duration is back on the chip scale', () => {
    service.setDuration(37);

    service.setDuration(30);

    expect(service.form().get('duration')?.value).toBe(30);
    expect(service.form().get('customDuration')?.value).toBeNull();
  });

  // The rail and the footer both read this one number, so a create-mode organizer cannot use
  // one control to step around the other. It counts required sections that already validate.
  it('stops the advance frontier at the first required section with holes in it', () => {
    // `details-access` is filled by the beforeEach; `date-schedule` is still empty.
    expect(service.sectionAdvanceLimit()).toBe(1);

    service.form().patchValue({ title: '' });

    expect(service.sectionAdvanceLimit()).toBe(0);
  });

  it('lets every section through once the required ones are clear', () => {
    service.form().patchValue({ startDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), startTime: '10:00 AM', timezone: 'America/New_York' });

    expect(service.sectionAdvanceLimit()).toBe(MEETING_COMPOSER_SECTIONS.length);
  });

  // The picker's blur handler returns unconvertible input unchanged, so a free-typed time reaches the
  // control intact. `Validators.required` passes it (non-empty), `combineDateTime` then returns '' and
  // `futureDateTimeValidator` reads that as nothing to check — which left Create enabled and posted an
  // empty `start_time`. The format validator is the only thing standing between the two.
  it('flags date-schedule when the typed start time is not a real time', () => {
    service.form().patchValue({ startDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), startTime: '13:99 PM', timezone: 'America/New_York' });

    expect(service.form().get('startTime')?.hasError('invalidTimeFormat')).toBe(true);
    expect(service.isSectionValid('date-schedule')).toBe(false);
    expect(service.validateForSubmit()).toBe(false);
  });

  it('accepts a start time the picker actually produces', () => {
    service.form().patchValue({ startDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), startTime: '10:00 AM', timezone: 'America/New_York' });

    expect(service.form().get('startTime')?.hasError('invalidTimeFormat')).toBe(false);
    expect(service.isSectionValid('date-schedule')).toBe(true);
  });

  it('resolves the effective project from the open context before the ambient one', () => {
    ambientProjectUid = 'ambient-project';
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.effectiveProjectUid()).toBe('project-1');
  });

  it('falls back to the ambient context when the open carried no project', () => {
    ambientProjectUid = 'ambient-project';
    service.initialize({ mode: 'create' });

    expect(service.effectiveProjectUid()).toBe('ambient-project');
  });
});

/**
 * Covers the meeting type's access defaults, which belong to create mode rather than to one surface:
 * a board meeting opens private and invite-only whether the organizer used the quick dialog or walked
 * the drawer, so switching between the two mid-fill changes nothing about them.
 */
describe('MeetingComposerFormService \u2014 meeting type access defaults', () => {
  let service: MeetingComposerFormService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
  });

  it('keeps recording and AI summary off by default, and turns them on only when asked', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    expect(service.form().get('recording_enabled')?.value).toBe(false);
    expect(service.form().get('zoom_ai_enabled')?.value).toBe(false);
    expect(service.form().get('transcript_enabled')?.disabled).toBe(true);

    service.initialize({ mode: 'create', projectUid: 'project-1' }, { featureDefaultsOn: true });
    expect(service.form().get('recording_enabled')?.value).toBe(true);
    expect(service.form().get('zoom_ai_enabled')?.value).toBe(true);
    expect(service.form().get('transcript_enabled')?.enabled).toBe(true);
    expect(service.form().get('youtube_upload_enabled')?.enabled).toBe(true);
    expect(service.form().dirty).toBe(false);
  });

  it('turns a board meeting private and invite-only in the drawer', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    service.form().get('meeting_type')?.setValue(MeetingType.BOARD);

    expect(service.form().get('visibility')?.value).toBe(MeetingVisibility.PRIVATE);
    expect(service.form().get('restricted')?.value).toBe(true);
    expect(service.form().get('show_meeting_attendees')?.disabled).toBe(true);
    expect(service.form().get('show_meeting_attendees')?.value).toBe(false);
  });

  it('applies the same default in the quick dialog', () => {
    service.initialize({ mode: 'create', variant: 'quick', projectUid: 'project-1' });

    service.form().get('meeting_type')?.setValue(MeetingType.BOARD);

    expect(service.form().get('visibility')?.value).toBe(MeetingVisibility.PRIVATE);
    expect(service.form().get('restricted')?.value).toBe(true);
  });

  it('leaves visibility and join restriction unselected on a new meeting', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.form().get('visibility')?.value).toBeNull();
    expect(service.form().get('restricted')?.value).toBeNull();
  });

  it('requires visibility and join restriction before Details & access is valid', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Sync', meeting_type: MeetingType.TECHNICAL });

    expect(service.isSectionValid('details-access')).toBe(false);

    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC });
    expect(service.isSectionValid('details-access')).toBe(false);

    service.form().patchValue({ restricted: false });
    expect(service.isSectionValid('details-access')).toBe(true);
  });

  it('clears access back to unselected when the type moves off Board', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().get('meeting_type')?.setValue(MeetingType.BOARD);

    service.form().get('meeting_type')?.setValue(MeetingType.TECHNICAL);

    expect(service.form().get('visibility')?.value).toBeNull();
    expect(service.form().get('restricted')?.value).toBeNull();
    expect(service.form().get('show_meeting_attendees')?.enabled).toBe(true);
  });

  it('leaves a manual access choice alone when switching between non-Board types', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().get('meeting_type')?.setValue(MeetingType.TECHNICAL);
    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC, restricted: false });

    service.form().get('meeting_type')?.setValue(MeetingType.MAINTAINERS);

    expect(service.form().get('visibility')?.value).toBe(MeetingVisibility.PUBLIC);
    expect(service.form().get('restricted')?.value).toBe(false);
  });

  it('leaves the saved access settings alone in edit mode', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });

    // Hydration writes `meeting_type` like any other field, so a wired subscription would fire
    // mid-patch and overwrite what the meeting was actually saved with. The type is patched last here
    // precisely so that overwrite would be visible rather than patched back over.
    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC, restricted: false, meeting_type: MeetingType.BOARD });

    expect(service.form().get('visibility')?.value).toBe(MeetingVisibility.PUBLIC);
    expect(service.form().get('restricted')?.value).toBe(false);
  });

  it('leaves attendee visibility to the organizer when the meeting is restricted (composer v2 rule)', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().get('show_meeting_attendees')?.setValue(true);

    service.form().get('restricted')?.setValue(true);

    expect(service.form().get('show_meeting_attendees')?.disabled).toBe(false);
    expect(service.form().get('show_meeting_attendees')?.value).toBe(true);
  });

  it('locks attendee visibility when switching to Board in edit mode without flipping restricted', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.form().patchValue({ meeting_type: MeetingType.TECHNICAL, restricted: false });
    service.form().get('show_meeting_attendees')?.enable();
    service.form().get('show_meeting_attendees')?.setValue(true);

    service.form().get('meeting_type')?.setValue(MeetingType.BOARD);

    expect(service.form().get('restricted')?.value).toBe(false);
    expect(service.form().get('show_meeting_attendees')?.disabled).toBe(true);
    expect(service.form().get('show_meeting_attendees')?.value).toBe(false);
  });
});
/**
 * Covers the reconciliation pass the Guests section runs whenever the group multi-select emits.
 *
 * Most of these are save-path regressions rather than display bugs: what the pass writes into
 * `guests()` is what `registrantUpdates()` derives the create/update/delete batches from, and a wrong
 * row here is a wrong invitation or a lost removal. The saved-guest cases are the mirror image — no
 * write is queued for them at all, so rewriting their attribution would only make the UI claim a move
 * the API cannot make (`UpdateMeetingRegistrantRequest` declares no `committee_uid`).
 */
describe('MeetingComposerFormService — group reconciliation', () => {
  let service: MeetingComposerFormService;

  /** A member of `committee_uid`, with the attribution fields the "via [Group]" chip reads. */
  const member = (committeeUid: string, committeeName: string, email = 'chair@example.com'): CommitteeMember => ({
    uid: `member-${committeeUid}`,
    committee_uid: committeeUid,
    committee_name: committeeName,
    email,
    first_name: 'Ada',
    last_name: 'Lovelace',
    role: { name: CommitteeMemberRole.CHAIR },
    voting: { status: CommitteeMemberVotingStatus.VOTING_REP },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({
              meeting_id: meetingUid,
              email: guest.email,
              committee_uid: guest.committee_uid,
            }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
  });

  it('adds an uninvited group member with that group attribution', () => {
    service.syncCommitteeMembers([member('committee-board', 'Board')]);

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({
      email: 'chair@example.com',
      state: 'new',
      type: 'committee',
      committee_uid: 'committee-board',
      committee_name: 'Board',
      committee_role: CommitteeMemberRole.CHAIR,
      committee_voting_status: CommitteeMemberVotingStatus.VOTING_REP,
    });
  });

  it('gives a group member recorded with no company no company as a guest (#7730)', () => {
    service.syncCommitteeMembers([
      { ...member('committee-board', 'Board'), organization: { name: 'Individual - No Account' } },
      { ...member('committee-board', 'Board', 'vendor@example.com'), organization: { name: 'Vendor Corp' } },
    ]);

    expect(service.guests().map((guest) => guest.org_name)).toEqual([null, 'Vendor Corp']);
  });

  // GH-1463: someone who sits on two selected groups matches the existing row on the second pass, so
  // deselecting the group that first added them used to leave that group's `committee_uid` on the row.
  // The create write then hits `resolveRegistrantCommitteeUids`, which strips a UID no longer attached
  // to the meeting — the guest lands as `direct` and loses attribution outright.
  it('re-reads a matched guest attribution from the group still emitting them', () => {
    service.syncCommitteeMembers([member('committee-board', 'Board')]);
    service.syncCommitteeMembers([member('committee-tac', 'TAC')]);

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({
      state: 'new',
      committee_uid: 'committee-tac',
      committee_name: 'TAC',
    });
    // The batch is what actually reaches the API, so assert the refresh survives `stripMetadata`.
    expect(service.registrantUpdates().toAdd).toEqual([{ meeting_id: '', email: 'chair@example.com', committee_uid: 'committee-tac' }]);
  });

  // The refresh stops at rows that are already saved, because nothing here can move one: a matched
  // guest stays `'existing'` so `registrantUpdates` queues no write, and `UpdateMeetingRegistrantRequest`
  // carries no `committee_uid` anyway — the server strips one that arrives, so `PUT` cannot route
  // around the create path's meeting-scoped allowlist. Rewriting the row would only make the
  // "via [Group]" chip claim a move that never reaches the API and vanishes on the next load.
  it('leaves a saved guest attribution as upstream stored it, rather than claiming a move it cannot save', () => {
    service.setGuests([
      {
        uid: 'registrant-1',
        email: 'chair@example.com',
        state: 'existing',
        type: 'committee',
        committee_uid: 'committee-board',
        committee_name: 'Board',
      } as MeetingRegistrantWithState,
    ]);

    service.syncCommitteeMembers([member('committee-tac', 'TAC')]);

    expect(service.guests()[0]).toMatchObject({ state: 'existing', committee_uid: 'committee-board', committee_name: 'Board' });
    expect(service.registrantUpdates()).toEqual({ toAdd: [], toUpdate: [], toDelete: [] });
  });

  // The same pass, one state earlier: a row queued for deletion is restored by the group that emits
  // it again, and that restore must not smuggle in a re-attribution the save cannot carry either.
  it('restores a saved guest without rewriting the attribution it was saved with', () => {
    service.setGuests([
      {
        uid: 'registrant-1',
        email: 'chair@example.com',
        state: 'deleted',
        type: 'committee',
        committee_uid: 'committee-board',
        committee_name: 'Board',
      } as MeetingRegistrantWithState,
    ]);

    service.syncCommitteeMembers([member('committee-tac', 'TAC')]);

    expect(service.guests()[0]).toMatchObject({ state: 'existing', committee_uid: 'committee-board', committee_name: 'Board' });
    expect(service.registrantUpdates().toDelete).toEqual([]);
  });

  it('queues a guest for deletion once no selected group emits them', () => {
    service.setGuests([
      { uid: 'registrant-1', email: 'chair@example.com', state: 'existing', type: 'committee', committee_uid: 'committee-board' } as MeetingRegistrantWithState,
    ]);

    service.syncCommitteeMembers([]);

    expect(service.guests()[0]).toMatchObject({ state: 'deleted' });
    expect(service.registrantUpdates().toDelete).toEqual(['registrant-1']);
  });

  it('restores a guest a re-selected group emits again', () => {
    service.setGuests([
      { uid: 'registrant-1', email: 'chair@example.com', state: 'existing', type: 'committee', committee_uid: 'committee-board' } as MeetingRegistrantWithState,
    ]);
    service.syncCommitteeMembers([]);

    service.syncCommitteeMembers([member('committee-board', 'Board')]);

    expect(service.guests()[0]).toMatchObject({ state: 'existing' });
    expect(service.registrantUpdates().toDelete).toEqual([]);
  });

  it('keeps a hand-removed guest removed when their group emits again', () => {
    service.setGuests([
      { uid: 'registrant-1', email: 'chair@example.com', state: 'deleted', type: 'committee', committee_uid: 'committee-board' } as MeetingRegistrantWithState,
    ]);
    service.suppressGuestEmail('Chair@Example.com');

    service.syncCommitteeMembers([member('committee-board', 'Board')]);

    expect(service.guests()[0]).toMatchObject({ state: 'deleted' });
    expect(service.registrantUpdates().toDelete).toEqual(['registrant-1']);
  });

  it('leaves a directly-added guest untouched by the group pass', () => {
    service.setGuests([{ email: 'direct@example.com', state: 'new', type: 'direct' } as MeetingRegistrantWithState]);

    service.syncCommitteeMembers([]);

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({ email: 'direct@example.com', state: 'new' });
  });
});

/**
 * Covers what the group pass and a load retry do while the saved guest list is missing.
 *
 * Both are the same hazard from opposite ends: an empty `guests()` that means "not loaded" rather
 * than "nobody invited". Reconciling against it re-invites people who are already registered, and
 * re-hydrating over it un-removes people the organizer has already taken off the list.
 */
describe('MeetingComposerFormService — group reconciliation after a failed guest load', () => {
  let service: MeetingComposerFormService;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getMeetingRegistrants = vi.fn().mockReturnValue(throwError(() => new Error('boom')));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of({ id: 'meeting-1', title: 'Saved meeting', organizer: true } as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants,
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
  });

  it('does not queue invitations for a group while the saved guests are unknown', () => {
    expect(service.guestsLoadFailed()).toBe(true);

    service.syncCommitteeMembers([
      {
        uid: 'member-1',
        committee_uid: 'committee-board',
        committee_name: 'Board',
        email: 'chair@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);

    // Everyone in the group is already registered upstream; the fetch just didn't come back. Queueing
    // them as `new` would re-invite the whole group on save.
    expect(service.guests()).toEqual([]);
    expect(service.registrantUpdates().toAdd).toEqual([]);
  });

  // The banner stays up while the organizer keeps working, so the selection the retry has to honour
  // is their latest one. Returning without replacing the buffered snapshot replays whichever group
  // was in flight when the load failed: members of a group they have since dropped get invited, and
  // the group they picked afterwards is missed entirely.
  it('reconciles the latest group selection, not the one made before the load failed', () => {
    const groupMember = (committeeUid: string, email: string): CommitteeMember =>
      ({
        uid: `member-${email}`,
        committee_uid: committeeUid,
        email,
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      }) as CommitteeMember;

    service.syncCommitteeMembers([groupMember('committee-board', 'chair@example.com')]);
    service.syncCommitteeMembers([groupMember('committee-tac', 'tac-chair@example.com')]);

    getMeetingRegistrants.mockReturnValue(of([] as MeetingRegistrant[]));
    service.retryLoadMeeting();

    expect(service.guests().map((guest) => guest.email)).toEqual(['tac-chair@example.com']);
  });

  it('hydrates the saved guests as already persisted once the retry succeeds', () => {
    getMeetingRegistrants.mockReturnValue(of([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]));

    service.retryLoadMeeting();

    expect(service.guestsLoadFailed()).toBe(false);
    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', state: 'existing' });
    expect(service.registrantUpdates()).toEqual({ toAdd: [], toUpdate: [], toDelete: [] });
  });

  // Holding the snapshot back is only half an answer: the committee is still on the form, so a save
  // here stores the group and invites none of the people it stands for — the one failure the
  // organizer cannot see afterwards. The block is reported through the guests section so the rail
  // has somewhere to point; nothing else in this section owns a validated control.
  it('blocks the save while a picked group is still buffered', () => {
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);

    service.syncCommitteeMembers([
      {
        uid: 'member-1',
        committee_uid: 'committee-board',
        committee_name: 'Board',
        email: 'chair@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);

    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    expect(service.isSectionValid('guests')).toBe(false);
    expect(service.validateForSubmit()).toBe(false);
  });

  // The meeting itself loaded, so the composer-level error state never renders and the retry it
  // carries is unreachable. Without a guests-only retry the failure is terminal for the open: the
  // buffer has nothing to drain into and the only way out is to close and lose the edit.
  it('drains the buffer and clears the block once the guests-only retry succeeds', () => {
    service.syncCommitteeMembers([
      {
        uid: 'member-1',
        committee_uid: 'committee-board',
        committee_name: 'Board',
        email: 'newcomer@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);

    getMeetingRegistrants.mockReturnValue(of([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]));
    service.retryLoadGuests();

    expect(service.guestsLoadFailed()).toBe(false);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
    expect(service.guests().map((guest) => guest.email)).toEqual(['chair@example.com', 'newcomer@example.com']);
    expect(service.registrantUpdates().toAdd).toHaveLength(1);
  });

  // A second failure must leave the retry available rather than pretending the list arrived.
  it('keeps the block when the retry fails again', () => {
    service.syncCommitteeMembers([
      {
        uid: 'member-1',
        committee_uid: 'committee-board',
        committee_name: 'Board',
        email: 'chair@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);

    service.retryLoadGuests();

    expect(service.guestsLoadFailed()).toBe(true);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    expect(service.validateForSubmit()).toBe(false);
  });

  // The picker emits `[]` for a settled empty selection, not only for one the organizer just cleared,
  // so simply mounting Guests on a meeting with no groups buffers an empty snapshot while the load is
  // down. Nothing is being withheld from the payload there, and blocking on the buffer's existence
  // rather than its contents would dead-end the save and blame a group that was never picked.
  it('does not block on an empty group emission', () => {
    service.syncCommitteeMembers([]);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });

  // The other half: clearing the one group that *was* buffered has to lift the block it caused,
  // rather than leaving the organizer with a Save they can only reach by reloading.
  it('lifts the block when the buffered group is cleared', () => {
    service.syncCommitteeMembers([
      {
        uid: 'member-1',
        committee_uid: 'committee-board',
        committee_name: 'Board',
        email: 'chair@example.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);

    service.syncCommitteeMembers([]);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });

  // The retry re-fetches rows the organizer may have removed in the meantime. Hydrating those as
  // `existing` drops the removal from the pending batch with nothing on screen saying so, so a
  // suppressed email comes back queued for deletion rather than silently un-removed.
  it('keeps a removal the organizer made before the retry', () => {
    service.suppressGuestEmail('Chair@Example.com');
    getMeetingRegistrants.mockReturnValue(of([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]));

    service.retryLoadMeeting();

    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', state: 'deleted' });
    expect(service.registrantUpdates().toDelete).toEqual(['registrant-1']);
  });
});

/**
 * Covers the second guest fetch of an open — the one "Try again" fires. The first fetch lands on an
 * empty list, so only a retry can reach a list the organizer has already changed, or race a fetch that
 * is still in flight.
 */
describe('MeetingComposerFormService — guest load merge', () => {
  let service: MeetingComposerFormService;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;

  /** The saved row every case below reloads, so a divergence between fetches is the test's own doing. */
  const savedChair = { uid: 'registrant-1', email: 'chair@acme-motors.example', first_name: 'Ada' } as MeetingRegistrant;

  beforeEach(() => {
    getMeetingRegistrants = vi.fn().mockReturnValue(throwError(() => new Error('boom')));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of({ id: 'meeting-1', title: 'Saved meeting', organizer: true } as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants,
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ first_name: guest.first_name }),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    // The opening fetch fails, so the list is the organizer's to change before the retry runs.
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
  });

  // Only group guests are suppressed on removal, so a removed *direct* guest is nothing but a local
  // row carrying `state: 'deleted'`. Reading the fetch as the authority on that row would drop the
  // deletion out of `registrantUpdates` with nothing on screen saying it had been undone.
  it('keeps a removed direct guest deleted when the retry reloads them', () => {
    service.setGuests([{ ...savedChair, state: 'deleted', originalData: { ...savedChair } }]);
    getMeetingRegistrants.mockReturnValue(of([savedChair]));

    service.retryLoadMeeting();

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', state: 'deleted' });
    expect(service.registrantUpdates().toDelete).toEqual(['registrant-1']);
  });

  // `toUpdate` has no producer in the composer yet, but the merge is what would silently discard the
  // organizer's typing the moment one is added, so the reconciliation is pinned now rather than later.
  it("keeps an edited guest's own values and re-bases them on what upstream now stores", () => {
    service.setGuests([{ ...savedChair, first_name: 'Adaline', state: 'modified', originalData: { ...savedChair } }]);
    // Upstream moved on underneath the edit: someone else renamed the same row between the two fetches.
    getMeetingRegistrants.mockReturnValue(of([{ ...savedChair, first_name: 'Augusta' } as MeetingRegistrant]));

    service.retryLoadMeeting();

    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', first_name: 'Adaline', state: 'modified' });
    // Re-based, so the pending change is measured against the stored row rather than a stale snapshot.
    expect(service.guests()[0].originalData).toMatchObject({ first_name: 'Augusta' });
    expect(service.registrantUpdates().toUpdate).toEqual([{ uid: 'registrant-1', changes: { first_name: 'Adaline' } }]);
  });

  // "Try again" is a button, so two clicks can leave two fetches in flight with nothing ordering their
  // responses. The stamp is what keeps the slower, older one from landing on top of the newer answer.
  it('drops a response that a later fetch has already superseded', () => {
    const first = new Subject<MeetingRegistrant[]>();
    const second = new Subject<MeetingRegistrant[]>();
    getMeetingRegistrants.mockReturnValueOnce(first).mockReturnValueOnce(second);

    service.retryLoadMeeting();
    // `guestsLoadFailed` is cleared by the fetch above, so the second retry needs it set again to pass
    // the guard — which is exactly the state a failing first attempt leaves behind.
    service.guestsLoadFailed.set(true);
    service.retryLoadMeeting();

    second.next([savedChair]);
    second.complete();
    first.next([{ uid: 'registrant-stale', email: 'stale@acme-motors.example' } as MeetingRegistrant]);
    first.complete();

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1' });
    // The superseded fetch completing must not report the newer one as finished, or failed, either.
    expect(service.guestsLoading()).toBe(false);
    expect(service.guestsLoadFailed()).toBe(false);
  });

  it('leaves the newest fetch running when a superseded one fails', () => {
    const inFlight = new Subject<MeetingRegistrant[]>();
    const doomed = new Subject<MeetingRegistrant[]>();
    getMeetingRegistrants.mockReturnValueOnce(doomed).mockReturnValueOnce(inFlight);

    service.retryLoadMeeting();
    service.guestsLoadFailed.set(true);
    service.retryLoadMeeting();

    doomed.error(new Error('boom'));

    // The retry banner belongs to the fetch that is still running, not to the one it replaced.
    expect(service.guestsLoadFailed()).toBe(false);
    expect(service.guestsLoading()).toBe(true);
  });

  // The invariant that makes the merge safe is held up three files away, by where the retry button is
  // rendered: `retryLoadGuests` is offered over a *guests-only* failure, where every row on screen is
  // already `new` and survives the merge's `pending` filter. Reached from anywhere else — a hydrated
  // roster, a second failure — `mergeLoadedGuests` would read the empty list `catchError` substitutes
  // as the authority on what is saved and drop every saved row without a word.
  it('leaves a hydrated roster alone when the retry fetch fails too', () => {
    service.setGuests([{ ...savedChair, state: 'existing', originalData: { ...savedChair } }]);
    getMeetingRegistrants.mockReturnValue(throwError(() => new Error('boom')));

    service.retryLoadGuests();

    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', state: 'existing' });
    expect(service.guestsLoadFailed()).toBe(true);
    // Failed, not still running: the roster surviving is only half of it, the banner has to come back
    // too or the organizer keeps a list with no way left to reconcile it.
    expect(service.guestsLoading()).toBe(false);
  });
});

/**
 * Covers what an edit-mode open puts in the form: the stored meeting type, and the guest list a group
 * emission can race. Both hydrate through `initialize({ mode: 'edit' })`, so each case configures its
 * own upstream responses rather than sharing one `beforeEach`.
 */
describe('MeetingComposerFormService \u2014 edit-mode hydration', () => {
  /** Opens an edit composer over the given saved meeting, with `registrants$` standing in for the guest fetch. */
  function openEdit(meeting: Partial<Meeting>, registrants$: Observable<MeetingRegistrant[]>): MeetingComposerFormService {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of({ id: 'meeting-1', title: 'Saved meeting', organizer: true, ...meeting } as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(registrants$),
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    return service;
  }

  /** A group member carrying the attribution fields `syncCommitteeMembers` reads. */
  const boardMember = (email: string): CommitteeMember => ({
    uid: `member-${email}`,
    committee_uid: 'committee-board',
    committee_name: 'Board',
    email,
    first_name: 'Ada',
    last_name: 'Lovelace',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });

  // `None` is what upstream stores for a meeting created before the type was required. Hydrating it
  // verbatim would show a card nobody can pick and let the save through on a type the form rejects.
  it('blanks the legacy None type so the field asks for a real one', () => {
    const service = openEdit({ meeting_type: MeetingType.NONE }, of([]));

    expect(service.form().get('meeting_type')?.value).toBe('');
    expect(service.form().get('meeting_type')?.hasError('required')).toBe(true);
    expect(service.isSectionValid('details-access')).toBe(false);
  });

  // Upstream types the field as a free-form string, so a stored value this build has no card for is
  // possible. Blanking it would silently rewrite the organizer's meeting on the next save.
  // #5438: the composer writes a restricted meeting's opt-in, so reopening it must show the stored choice.
  it("reopens an existing restricted meeting with the organizer's stored attendee sharing", () => {
    const shared = openEdit({ restricted: true, show_meeting_attendees: true }, of([]));

    expect(shared.form().get('show_meeting_attendees')?.value).toBe(true);
    expect(shared.form().get('show_meeting_attendees')?.disabled).toBe(false);
  });

  it('reopens an existing restricted meeting with sharing off when it stored none', () => {
    const service = openEdit({ restricted: true, show_meeting_attendees: undefined }, of([]));

    expect(service.form().get('show_meeting_attendees')?.value).toBe(false);
    expect(service.form().get('show_meeting_attendees')?.disabled).toBe(false);
  });

  it('keeps a stored type the composer does not recognize', () => {
    const service = openEdit({ meeting_type: 'Retrospective' }, of([]));

    expect(service.form().get('meeting_type')?.value).toBe('Retrospective');
    expect(service.isSectionValid('details-access')).toBe(true);
  });

  it('counts the groups a saved meeting already carries as accounted for', () => {
    const service = openEdit({ committees: [{ uid: 'committee-board', name: 'Board' }] }, of([]));

    // Their members were registered when the meeting was saved and arrive with the guest list, so
    // nothing is owed for them. Without seeding the coverage report from the hydration, "Save changes"
    // — which does not require visiting Guests — would refuse an unrelated edit over a group the
    // organizer never touched.
    expect(service.selectedCommitteeUids()).toEqual(['committee-board']);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });

  it('holds a group selected mid-load back rather than queueing its members as new', () => {
    const registrants = new Subject<MeetingRegistrant[]>();
    const service = openEdit({}, registrants);

    // Mid-flight the guest list is still empty, so reconciling here would read an already-registered
    // member as uninvited. A save that beat the fetch would then invite them a second time. The
    // snapshot is held instead, and nothing is queued in the meantime.
    service.syncCommitteeMembers([boardMember('Chair@Example.com')]);

    expect(service.guests()).toEqual([]);
    expect(service.registrantUpdates().toAdd).toEqual([]);

    // The deliberate case mismatch is what an upstream row and a committee record actually differ by.
    registrants.next([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]);

    // One person, one row, and it is the saved one — the held snapshot is replayed against the real
    // list, which is the whole point of holding it.
    expect(service.guests()).toHaveLength(1);
    expect(service.guests()[0]).toMatchObject({ uid: 'registrant-1', state: 'existing' });
    expect(service.registrantUpdates().toAdd).toEqual([]);
  });

  it('applies a group selected mid-load once the fetch has landed', () => {
    const registrants = new Subject<MeetingRegistrant[]>();
    const service = openEdit({}, registrants);

    service.syncCommitteeMembers([boardMember('newcomer@example.com')]);

    registrants.next([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]);

    // Holding the snapshot must not lose it: a member no saved row covers still has to be invited.
    // They land after the saved rows rather than ahead of them, because the group is now applied on
    // the far side of the fetch instead of racing it.
    expect(service.guests().map((guest) => guest.email)).toEqual(['chair@example.com', 'newcomer@example.com']);
    expect(service.guests()[1]).toMatchObject({ state: 'new', type: 'committee' });
  });

  /*
   * Holding group emissions closes the group half of the mid-load race, not the whole of it: the
   * organizer can still type a guest in by hand while the fetch is open, and that row has no second
   * chance to be replayed. `mergeLoadedGuests` is what keeps it, and keeps it in front, so the person
   * they just added does not appear to have been swallowed by rows that arrived afterwards.
   */
  it('keeps a hand-added mid-load guest ahead of the saved rows', () => {
    const registrants = new Subject<MeetingRegistrant[]>();
    const service = openEdit({}, registrants);

    service.updateGuests((current) => [...current, { ...service.newGuestDefaults(), email: 'typed@example.com' }]);

    registrants.next([{ uid: 'registrant-1', email: 'chair@example.com' } as MeetingRegistrant]);

    expect(service.guests().map((guest) => guest.email)).toEqual(['typed@example.com', 'chair@example.com']);
    expect(service.guests()[0]).toMatchObject({ state: 'new' });
  });
});

/**
 * Covers the organizer picker's contribution to the save payload. Upstream has no owner-removal path
 * and defaults a create's owner to the creator, so what matters is not what the three controls hold
 * but whether `owner` is on the payload at all: sending it when nothing was picked would name the
 * wrong organizer, and sending it on an untouched edit would blank the `profile_picture` this form
 * never carries.
 */
describe('MeetingComposerFormService \u2014 organizer picker payload', () => {
  let service: MeetingComposerFormService;
  let createMeeting: ReturnType<typeof vi.fn>;
  let updateMeeting: ReturnType<typeof vi.fn>;

  const SAVED_OWNER = { username: 'alovelace', name: 'Ada Lovelace', email: 'ada@example.com' };

  /** The payload the save actually sent, from whichever of the two write paths ran. */
  const sentPayload = (): Record<string, unknown> => (createMeeting.mock.calls[0]?.[0] ?? updateMeeting.mock.calls[0]?.[1]) as Record<string, unknown>;

  beforeEach(() => {
    createMeeting = vi.fn().mockReturnValue(of({ id: 'meeting-1' } as Meeting));
    updateMeeting = vi.fn().mockReturnValue(of({ id: 'meeting-1' } as Meeting));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: { createMeeting, updateMeeting } },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
  });

  it('leaves the owner key off entirely when the picker was never touched', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    service.submit().subscribe();

    // Not `owner: undefined` \u2014 the key is absent, which is what lets upstream default the organizer
    // to whoever created the meeting.
    expect(sentPayload()).not.toHaveProperty('owner');
  });

  it('sends only the parts of the organizer that were filled in', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.switchToOwnerManualEntry();
    service.form().patchValue({ ownerName: '  Ada Lovelace  ', ownerEmail: 'ada@example.com' });

    service.submit().subscribe();

    expect(sentPayload()['owner']).toEqual({ name: 'Ada Lovelace', email: 'ada@example.com' });
  });

  it('leaves the owner key off when an edit still holds the saved organizer', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.hydratedOwner.set(SAVED_OWNER);
    service.form().patchValue({ ownerUsername: SAVED_OWNER.username, ownerName: SAVED_OWNER.name, ownerEmail: SAVED_OWNER.email });

    service.submit().subscribe();

    expect(updateMeeting).toHaveBeenCalled();
    expect(sentPayload()).not.toHaveProperty('owner');
  });

  it('sends the organizer once an edit moves it off the saved one', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.hydratedOwner.set(SAVED_OWNER);
    service.form().patchValue({ ownerUsername: 'ghopper', ownerName: 'Grace Hopper', ownerEmail: 'grace@example.com' });

    service.submit().subscribe();

    expect(sentPayload()['owner']).toEqual({ username: 'ghopper', name: 'Grace Hopper', email: 'grace@example.com' });
  });

  it('drops a picked LFID once the hand-typed organizer diverges from it', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ ownerUsername: SAVED_OWNER.username, ownerName: SAVED_OWNER.name, ownerEmail: SAVED_OWNER.email });

    service.switchToOwnerManualEntry();
    service.form().get('ownerEmail')?.setValue('ada@contractor.example');

    // The LFID belonged to the directory entry, so carrying it alongside a hand-typed address would
    // attribute the meeting to an account the organizer is no longer describing.
    expect(service.form().get('ownerUsername')?.value).toBeNull();

    service.submit().subscribe();

    expect(sentPayload()['owner']).toEqual({ name: SAVED_OWNER.name, email: 'ada@contractor.example' });
  });

  it('keeps the restored LFID when the picker reverts to the saved organizer', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.hydratedOwner.set(SAVED_OWNER);
    service.switchToOwnerManualEntry();
    service.form().patchValue({ ownerName: 'Someone Else', ownerEmail: 'else@example.com' });

    service.revertOwnerToSaved();

    // The revert writes all three controls, so leaving manual mode on would have the hand-edit guard
    // wipe the username the revert had just put back.
    expect(service.ownerManualEntry()).toBe(false);
    expect(service.form().get('ownerUsername')?.value).toBe(SAVED_OWNER.username);
    expect(service.form().get('ownerEmail')?.value).toBe(SAVED_OWNER.email);
  });

  it('discards an invalid hand-typed email on the way back to search', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.switchToOwnerManualEntry();
    service.form().patchValue({ ownerName: 'Ada Lovelace', ownerEmail: 'not-an-address' });

    service.backToOwnerSearch();

    // Its error message only renders in manual mode, so left in place it would gate the section with
    // nothing on screen to explain why. A name-only organizer is valid upstream, so the name stays.
    expect(service.form().get('ownerEmail')?.value).toBeNull();
    expect(service.form().get('ownerName')?.value).toBe('Ada Lovelace');
  });
});

/**
 * Covers the per-meeting cancel-on-group-removal override. Upstream reads it only for a public meeting
 * with linked groups, so the composer resolves the other cases to `inherit` rather than letting a value
 * chosen under different settings ride along invisibly.
 */
describe('MeetingComposerFormService \u2014 cancel on committee removal', () => {
  let service: MeetingComposerFormService;
  let createMeeting: ReturnType<typeof vi.fn>;

  const GROUP = [{ uid: 'committee-board', allowed_voting_statuses: [] }];

  const sentOverride = (): unknown => (createMeeting.mock.calls[0][0] as Record<string, unknown>)['cancel_on_committee_removal'];

  beforeEach(() => {
    createMeeting = vi.fn().mockReturnValue(of({ id: 'meeting-1' } as Meeting));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: { createMeeting } },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
  });

  it('sends the override for a public meeting with a linked group', () => {
    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC, committees: GROUP, cancel_on_committee_removal: CancelOnCommitteeRemoval.CANCEL });

    service.submit().subscribe();

    expect(sentOverride()).toBe(CancelOnCommitteeRemoval.CANCEL);
  });

  it('falls back to inherit once the meeting is made private', () => {
    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC, committees: GROUP, cancel_on_committee_removal: CancelOnCommitteeRemoval.KEEP });

    service.form().get('visibility')?.setValue(MeetingVisibility.PRIVATE);
    service.submit().subscribe();

    // The override has nothing to act on here, and a private meeting later reopened to the public
    // should not silently inherit a rule chosen while nobody could see it.
    expect(sentOverride()).toBe(CancelOnCommitteeRemoval.INHERIT);
  });

  it('falls back to inherit once the last group is unlinked', () => {
    service.form().patchValue({ visibility: MeetingVisibility.PUBLIC, committees: GROUP, cancel_on_committee_removal: CancelOnCommitteeRemoval.KEEP });

    service.form().get('committees')?.setValue([]);
    service.submit().subscribe();

    expect(sentOverride()).toBe(CancelOnCommitteeRemoval.INHERIT);
  });
});

/**
 * `effectiveDuration` is the only reader that knows duration lives in two controls, and the agenda
 * field's "apply the estimate" affordance gates on it, so a wrong answer there silently offers to
 * change a duration that is already correct — or refuses to offer when it isn't.
 */
describe('MeetingComposerFormService — effective duration', () => {
  let service: MeetingComposerFormService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
  });

  it('reads the chip control when it holds a preset', () => {
    service.form().get('duration')?.setValue(30);

    expect(service.effectiveDuration()).toBe(30);
  });

  it('ignores a stale custom value while a preset chip is selected', () => {
    // `setDuration` clears the companion, but a form patched from elsewhere need not have, and the
    // chip is what the user sees selected.
    service.form().patchValue({ customDuration: 125, duration: 45 });

    expect(service.effectiveDuration()).toBe(45);
  });

  it('reads the custom control once the chip control says custom', () => {
    service.setDuration(125);

    expect(service.form().get('duration')?.value).toBe('custom');
    expect(service.effectiveDuration()).toBe(125);
  });

  it('coerces the numeric input string the custom control actually holds', () => {
    service.form().patchValue({ customDuration: '125', duration: 'custom' });

    expect(service.effectiveDuration()).toBe(125);
  });

  it('returns null for the empty custom control the form starts with', () => {
    // The trap this guards: `Number('')` is 0, not `NaN`, so an emptied input would otherwise read
    // as a real zero-minute duration rather than "not answered yet".
    service.form().get('duration')?.setValue('custom');

    expect(service.effectiveDuration()).toBeNull();
  });

  it.each([
    ['zero', 0],
    ['a negative number', -30],
    ['a non-numeric string', 'soon'],
  ] as const)('returns null when the custom control holds %s', (_label, value) => {
    service.form().patchValue({ customDuration: value, duration: 'custom' });

    expect(service.effectiveDuration()).toBeNull();
  });

  it('returns null when the chip control itself is cleared', () => {
    service.form().get('duration')?.setValue(null);

    expect(service.effectiveDuration()).toBeNull();
  });
});

/**
 * Pins the one thing that keeps an edit save from silently switching features off. The composer has no
 * step order any more, so Save is reachable from any section and Platform & Features may never have
 * been mounted during the open; the controls it owns start disabled and its enable/disable watchers
 * live with the section rather than on the service. The payload survives that only because it is built
 * from `getRawValue()`, which reads disabled controls too. Swapping it for `form.value` compiles, keeps
 * every other test green, and quietly turns off recording extras and reminder timing on every edit
 * saved from another section.
 */
describe('MeetingComposerFormService \u2014 feature flags on an edit save from another section', () => {
  let updateMeeting: ReturnType<typeof vi.fn>;
  let service: MeetingComposerFormService;

  const SAVED_MEETING = {
    id: 'meeting-1',
    organizer: true,
    project_uid: 'project-1',
    title: 'Saved meeting',
    meeting_type: 'Technical',
    recording_enabled: true,
    transcript_enabled: true,
    youtube_upload_enabled: true,
    show_meeting_attendees: true,
    auto_email_reminder_enabled: true,
    auto_email_reminder_time: 150,
  } as Meeting;

  beforeEach(() => {
    updateMeeting = vi.fn().mockReturnValue(of({ id: 'meeting-1' } as Meeting));

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SAVED_MEETING)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([] as MeetingRegistrant[])),
            createMeeting: vi.fn(),
            updateMeeting,
            addMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            updateMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            deleteMeetingRegistrants: vi.fn().mockReturnValue(of({ summary: { successful: 0, failed: 0 } })),
            createMeetingAttachment: vi.fn(),
            deleteMeetingAttachment: vi.fn(),
            uploadMeetingFile: vi.fn(),
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
  });

  it('hydration enables the controls the recording toggle gates', () => {
    // The premise of the test below: these are disabled at construction and only edit hydration turns
    // them back on, so a hydration that stopped doing it would make the next assertion vacuous.
    expect(service.form().get('transcript_enabled')?.enabled).toBe(true);
    expect(service.form().get('youtube_upload_enabled')?.enabled).toBe(true);
    expect(service.form().get('reminderHours')?.enabled).toBe(true);
    expect(service.form().get('reminderMinutes')?.enabled).toBe(true);
  });

  it('keeps every stored feature flag when its control is disabled at save time', () => {
    // Stands in for an open where Platform & Features was never mounted, so the watchers that own
    // these controls never ran and left them in their constructed, disabled state.
    for (const name of ['transcript_enabled', 'youtube_upload_enabled', 'reminderHours', 'reminderMinutes']) {
      service.form().get(name)?.disable();
    }

    service.submit().subscribe();

    expect(updateMeeting).toHaveBeenCalledWith(
      'meeting-1',
      expect.objectContaining({
        recording_enabled: true,
        transcript_enabled: true,
        youtube_upload_enabled: true,
        show_meeting_attendees: true,
        auto_email_reminder_enabled: true,
        auto_email_reminder_time: 150,
      })
    );
  });
});
/**
 * Legacy rows predate the board/restricted lock, so an edit can hydrate a board meeting that still
 * carries `show_meeting_attendees: true`. Hydration patches the stored value like any other field;
 * only the `syncShowMeetingAttendeesLock` call that trails the patch puts it back. Without this the
 * organizer sees the toggle on for a meeting whose invites never list guests, and a save from any
 * section would send that `true` back for the server to override.
 */
describe('MeetingComposerFormService — hydrating a board meeting with a stale attendee flag', () => {
  let service: MeetingComposerFormService;

  const LEGACY_BOARD_MEETING = {
    id: 'meeting-1',
    organizer: true,
    project_uid: 'project-1',
    title: 'Legacy board meeting',
    meeting_type: 'Board',
    restricted: true,
    show_meeting_attendees: true,
  } as Meeting;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(LEGACY_BOARD_MEETING)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([] as MeetingRegistrant[])),
          },
        },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
  });

  it('shows the toggle off and locked despite the stored true', () => {
    expect(service.form().get('show_meeting_attendees')?.value).toBe(false);
    expect(service.form().get('show_meeting_attendees')?.disabled).toBe(true);
  });
});

/**
 * Covers the two ways a group-scoped create can look ready and save the wrong meeting.
 *
 * The committees control is the only thing on the form that carries the group, and it is empty while
 * the context lookup runs, empty forever if that lookup fails, and populated-but-unbacked while the
 * picker is still fetching the members it stands for. None of the three is expressible as control
 * validity, so without these gates the create-artifact flow saves an unscoped meeting, or a meeting
 * with a group and none of its members, and never says so.
 */
describe('MeetingComposerFormService \u2014 group context and member resolution gates', () => {
  let service: MeetingComposerFormService;
  let getCommittee: ReturnType<typeof vi.fn>;

  const openScopedCreate = (): void => service.initialize({ mode: 'create', projectUid: 'project-1', committeeUid: 'committee-board' });

  beforeEach(() => {
    getCommittee = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: { getCommittee } },
        { provide: ProjectContextService, useValue: { activeContextUid: () => 'project-1' } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
  });

  it('holds the save while the opening group context is still in flight', () => {
    const context = new Subject<Committee>();
    getCommittee.mockReturnValue(context.asObservable());

    openScopedCreate();

    // The reviewer's case exactly: the control is empty and unlocked, so nothing about the form says
    // a group is owed. Only the explicit flag does.
    expect(service.form().get('committees')?.value).toEqual([]);
    expect(service.committeeContextUnresolved()).toBe(true);
    expect(service.isSectionValid('guests')).toBe(false);
    expect(service.validateForSubmit()).toBe(false);

    context.next({ uid: 'committee-board', name: 'Board' } as Committee);
    context.complete();

    expect(service.committeeContextUnresolved()).toBe(false);
    expect(service.form().getRawValue().committees).toEqual([{ uid: 'committee-board', name: 'Board' }]);

    // The lookup is settled, but the group it just wrote still has nobody accounted for. The two gates
    // are separate: resolving the context is what put the debt on the form, not what discharges it.
    expect(service.isSectionValid('guests')).toBe(false);

    service.setResolvedCommitteeUids(['committee-board']);

    expect(service.isSectionValid('guests')).toBe(true);
  });

  it('keeps the save blocked after a failed context lookup until the retry succeeds', () => {
    getCommittee.mockReturnValueOnce(throwError(() => new Error('boom')));

    openScopedCreate();

    // Terminal, not transient: the failure has settled and the loading flag is down, so anything
    // gating on "still loading" alone would have re-enabled the save here.
    expect(service.committeeContextLoading()).toBe(false);
    expect(service.committeeContextFailed()).toBe(true);
    expect(service.committeeContextUnresolved()).toBe(true);
    expect(service.validateForSubmit()).toBe(false);

    getCommittee.mockReturnValueOnce(of({ uid: 'committee-board', name: 'Board' } as Committee));
    service.retryLoadCommitteeContext();

    expect(service.committeeContextFailed()).toBe(false);
    expect(service.committeeContextUnresolved()).toBe(false);
    expect(service.form().getRawValue().committees).toEqual([{ uid: 'committee-board', name: 'Board' }]);
  });

  it('leaves an unscoped create alone', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    // No group was asked for, so there is none to wait on. Gating on the lookup rather than on having
    // asked for one would block every ordinary create.
    expect(getCommittee).not.toHaveBeenCalled();
    expect(service.committeeContextUnresolved()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });

  it('holds the save while the picker still owes the members of the group it wrote', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();

    // Nobody has reported covering the group the context just wrote — and the picker only exists while
    // Guests is mounted, so it may never be in a position to. The form is what makes the debt visible:
    // a group sits on it that no member emission has accounted for.
    expect(service.selectedCommitteeUids()).toEqual(['committee-board']);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    expect(service.isSectionValid('guests')).toBe(false);
    expect(service.validateForSubmit()).toBe(false);

    service.setResolvedCommitteeUids(['committee-board']);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });

  it('reads the selection through the control a scoped create disables', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();

    // The context lock disables the control so the organizer cannot change the group they arrived
    // through, and a disabled control is absent from the group's `value`. Deriving the gate from that
    // would make the one selection it exists for look like no selection at all.
    expect(service.form().get('committees')?.disabled).toBe(true);
    expect(service.form().value.committees).toBeUndefined();
    expect(service.selectedCommitteeUids()).toEqual(['committee-board']);
  });

  it('keeps the save blocked while the coverage report lags the selection', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();
    service.setResolvedCommitteeUids(['committee-board']);

    // A second group is picked while its members are still being fetched. The standing report covers
    // the first group only, so treating "something has reported" as settled would enable the save with
    // nobody in `registrantUpdates` for the new one.
    const committees = service.form().get('committees');
    committees?.enable();
    committees?.setValue([
      { uid: 'committee-board', name: 'Board' },
      { uid: 'committee-legal', name: 'Legal' },
    ]);

    expect(service.hasUnreconciledGroupSelection()).toBe(true);

    service.setResolvedCommitteeUids(['committee-board', 'committee-legal']);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('does not carry a coverage report across a reopen', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();
    service.setResolvedCommitteeUids(['committee-board']);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);

    // The picker is destroyed with the old open and never reports again. A report left standing would
    // vouch for the next open's identical group with nobody fetched for it.
    openScopedCreate();

    expect(service.hasUnreconciledGroupSelection()).toBe(true);
  });

  it('holds the save while a dropped group is still counted in the guest list', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();
    const committees = service.form().get('committees');
    committees?.enable();
    committees?.setValue([
      { uid: 'committee-board', name: 'Board' },
      { uid: 'committee-legal', name: 'Legal' },
    ]);
    service.setResolvedCommitteeUids(['committee-board', 'committee-legal']);

    // Dropping a group sends the picker back for the remaining group's members, and only that round
    // trip queues the dropped group's people for deletion. Treating the standing report as good enough
    // because it still covers everything selected would let a save in the gap unlink the group and
    // keep the people it brought.
    committees?.setValue([{ uid: 'committee-board', name: 'Board' }]);

    expect(service.hasUnreconciledGroupSelection()).toBe(true);

    service.setResolvedCommitteeUids(['committee-board']);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('holds the save while the last group is being cleared', () => {
    getCommittee.mockReturnValue(of({ uid: 'committee-board', name: 'Board' } as Committee));
    openScopedCreate();
    service.setResolvedCommitteeUids(['committee-board']);

    // Clearing every group is the same debt with nothing left on the form to notice it by, so the
    // answer cannot come from the selection alone — it has to be that the report still names a group
    // the form has dropped.
    const committees = service.form().get('committees');
    committees?.enable();
    committees?.setValue([]);

    expect(service.selectedCommitteeUids()).toEqual([]);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);

    service.setResolvedCommitteeUids([]);

    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('invalidates a changed voting filter until successful roster reconciliation, including a return to the original filter', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    const control = service.form().get('committees')!;
    control.setValue([{ uid: 'group-a', allowed_voting_statuses: ['voting_rep'] }]);
    service.setResolvedCommitteeUids(['group-a']);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    control.setValue([{ uid: 'group-a', allowed_voting_statuses: ['observer'] }]);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    expect(service.validateForSubmit()).toBe(false);
    control.setValue([{ uid: 'group-a', allowed_voting_statuses: ['voting_rep'] }]);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    service.setResolvedCommitteeUids(null);
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    service.syncCommitteeMembers([]);
    service.setResolvedCommitteeUids(['group-a']);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('keeps pending or failed roster coverage blocked across unrelated edits and a section unmount', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service
      .form()
      .get('committees')!
      .setValue([{ uid: 'group-a' }]);
    service.setResolvedCommitteeUids(['group-a']);
    service.setResolvedCommitteeUids(null);
    service.form().get('title')!.setValue('Unrelated edit');
    expect(service.hasUnreconciledGroupSelection()).toBe(true);
    expect(service.isSectionValid('guests')).toBe(false);
    service.setResolvedCommitteeUids(['group-a']);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('preserves an unchanged saved group/filter selection without opening Guests', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    (service as any).populateFormWithMeetingData({
      id: 'meeting-1',
      title: 'Example meeting',
      start_time: '2030-01-01T17:00:00Z',
      timezone: 'UTC',
      committees: [{ uid: 'group-a', allowed_voting_statuses: ['voting_rep', 'observer'] }],
    } as Meeting);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    service.form().get('title')!.setValue('Updated title');
    service
      .form()
      .get('committees')!
      .setValue([{ uid: 'group-a', name: 'Updated label', allowed_voting_statuses: ['Observer', 'Voting Rep'] }]);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
  });

  it('leaves a create that picked no group unblocked', () => {
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    // Nothing is owed because nothing was picked. Gating on "has anything reported in yet" rather than
    // on the form would dead-end every ordinary create that never opens Guests.
    expect(service.selectedCommitteeUids()).toEqual([]);
    expect(service.hasUnreconciledGroupSelection()).toBe(false);
    expect(service.isSectionValid('guests')).toBe(true);
  });
});

describe('MeetingComposerFormService — single-occurrence edit', () => {
  const FIRST = { occurrence_id: '1893456000', start_time: '2030-01-01T17:00:00.000Z', duration: 30 };
  const SECOND = { occurrence_id: '1894060800', start_time: '2030-01-08T17:00:00.000Z', duration: 30, title: 'Kickoff', description: 'Week two agenda' };
  const SERIES: Partial<Meeting> = {
    id: 'meeting-1',
    title: 'Weekly sync',
    description: 'Series agenda',
    organizer: true,
    project_uid: 'project-1',
    timezone: 'UTC',
    start_time: FIRST.start_time,
    duration: 60,
    // A legacy type the series form rejects — hidden in this mode, so it must not hold Save hostage.
    meeting_type: MeetingType.NONE,
    recurrence: { type: 2, repeat_interval: 1 } as Meeting['recurrence'],
    occurrences: [FIRST, SECOND],
  };

  let updateOccurrence: ReturnType<typeof vi.fn>;
  let getMeetingRegistrants: ReturnType<typeof vi.fn>;
  let addMeetingRegistrants: ReturnType<typeof vi.fn>;
  let deleteMeetingAttachment: ReturnType<typeof vi.fn>;
  let createMeetingAttachment: ReturnType<typeof vi.fn>;
  let uploadMeetingFile: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;
  let composerClose: ReturnType<typeof vi.fn>;

  function openOccurrence(occurrenceId: string, meeting: Partial<Meeting> = SERIES): MeetingComposerFormService {
    updateOccurrence = vi.fn().mockReturnValue(of(undefined));
    getMeetingRegistrants = vi.fn().mockReturnValue(of([]));
    addMeetingRegistrants = vi.fn().mockReturnValue(of({ summary: { successful: 1, failed: 0 } }));
    deleteMeetingAttachment = vi.fn().mockReturnValue(of(undefined));
    createMeetingAttachment = vi.fn().mockReturnValue(of(undefined));
    uploadMeetingFile = vi.fn().mockReturnValue(of(undefined));
    messageAdd = vi.fn();
    composerClose = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingComposerService, useValue: { context: () => null, close: composerClose } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(meeting as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants,
            addMeetingRegistrants,
            // Like the real shared mapper, this drops `occurrence_id` — the composer adds it itself.
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
            updateMeeting: vi.fn(),
            updateOccurrence,
            deleteMeetingAttachment,
            createMeetingAttachment,
            uploadMeetingFile,
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1', occurrenceId });

    return service;
  }

  it('opens on the picked occurrence, not the series values', () => {
    const service = openOccurrence(SECOND.occurrence_id);

    expect(service.isOccurrenceEdit()).toBe(true);
    expect(service.occurrence()?.occurrence_id).toBe(SECOND.occurrence_id);
    expect(service.form().get('title')?.value).toBe('Kickoff');
    expect(service.form().get('description')?.value).toBe('Week two agenda');
    expect(service.form().get('startTime')?.value).toBe('05:00 PM');
    expect(service.effectiveDuration()).toBe(30);
  });

  it('falls back to the series title and agenda when the occurrence has no override', () => {
    const service = openOccurrence(FIRST.occurrence_id);

    expect(service.form().get('title')?.value).toBe('Weekly sync');
    expect(service.form().get('description')?.value).toBe('Series agenda');
  });

  it('shows only the sections an occurrence can change, and loads the guests', () => {
    const service = openOccurrence(FIRST.occurrence_id);

    expect(service.visibleSections().map((section) => section.id)).toEqual(['details-access', 'date-schedule', 'guests', 'agenda-resources']);
    expect(getMeetingRegistrants).toHaveBeenCalled();
  });

  it('keeps Save closed until something changes, then ignores the hidden series controls', () => {
    const service = openOccurrence(FIRST.occurrence_id);

    // The legacy `None` type left the whole form invalid, which only a series save cares about.
    expect(service.form().valid).toBe(false);
    expect(service.isSavable()).toBe(false);

    service.form().get('title')?.setValue('Planning special');

    expect(service.isSavable()).toBe(true);
  });

  it('saves through the occurrence endpoint with only the fields that changed', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.setDuration(45);

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(updateOccurrence).toHaveBeenCalledWith('meeting-1', SECOND.occurrence_id, { start_time: SECOND.start_time, duration: 45 });
    expect(emissions).toEqual([null]);
    expect(service.submitting()).toBe(false);
  });

  // LFXV2-3393: upstream rejects the occurrence write with 409 once the token it read at open no
  // longer matches (someone else saved this meeting first). The organizer's edits must stay on
  // screen rather than a toast they could mistake for "try Save again" -- that would just 409 again.
  it('raises saveConflict when the occurrence save gets a 412 (stale If-Match)', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.setDuration(45);
    updateOccurrence.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412 })));

    service.submit().subscribe();

    expect(service.saveConflict()).toBe(true);
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ summary: 'Error' }));
  });

  it('raises saveConflict instead of a toast when the occurrence save gets a 409', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.setDuration(45);
    updateOccurrence.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(service.saveConflict()).toBe(true);
    expect(emissions).toEqual([]);
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ summary: 'Error' }));
    expect(service.submitting()).toBe(false);
  });

  it('shows the reason a 4xx occurrence failure gives, and the generic line when it gives none', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.setDuration(45);
    updateOccurrence.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { error: 'That time is outside the series.', code: 'BAD_REQUEST' } }))
    );

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'That time is outside the series.' }));

    messageAdd.mockClear();
    updateOccurrence.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Failed to update occurrence. Please try again.' }));
  });

  it('refuses to clear an agenda the occurrence already has', () => {
    const service = openOccurrence(SECOND.occurrence_id);

    service.form().get('description')?.setValue('   ');

    expect(service.isSectionValid('agenda-resources')).toBe(false);
  });

  it('closes with a warning when the occurrence is gone by the time the meeting loads', () => {
    const service = openOccurrence('1999999999');

    expect(composerClose).toHaveBeenCalled();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Occurrence changed' }));
    expect(service.isHydrated()).toBe(false);
  });

  it('ignores an occurrence id on a create', () => {
    const service = openOccurrence(FIRST.occurrence_id);

    service.initialize({ mode: 'create', projectUid: 'project-1', occurrenceId: FIRST.occurrence_id });

    expect(service.isOccurrenceEdit()).toBe(false);
    expect(service.visibleSections()).toBe(MEETING_COMPOSER_SECTIONS);
  });

  it("rejects an occurrence start inside the series timezone's spring-forward gap", () => {
    const service = openOccurrence(FIRST.occurrence_id, { ...SERIES, timezone: 'America/New_York' });

    // 2:30 AM on 10 Mar 2030 does not exist in New York — clocks jump from 2:00 to 3:00.
    service.form().patchValue({ startDate: new Date(2030, 2, 10), startTime: '02:30 AM' });

    expect(service.form().hasError('nonexistentWallTime')).toBe(true);
    expect(service.isSectionValid('date-schedule')).toBe(false);

    service.form().patchValue({ startTime: '03:30 AM' });

    expect(service.form().hasError('nonexistentWallTime')).toBe(false);
  });

  it('opens an occurrence with no duration of its own on the series duration, without reading as changed', () => {
    const inherits = { occurrence_id: FIRST.occurrence_id, start_time: FIRST.start_time } as MeetingOccurrence;
    const service = openOccurrence(FIRST.occurrence_id, { ...SERIES, meeting_type: MeetingType.TECHNICAL, occurrences: [inherits, SECOND] });

    expect(service.effectiveDuration()).toBe(60);
    expect(service.occurrenceHasChanges()).toBe(false);
    expect(service.isSavable()).toBe(false);
  });

  it('invites a guest added here to this occurrence alone', () => {
    const service = openOccurrence(SECOND.occurrence_id);

    expect(service.newGuestDefaults().occurrence_id).toBe(SECOND.occurrence_id);
  });

  it('saves a guests-only change without writing an occurrence override', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.setGuests([{ ...service.newGuestDefaults(), email: 'guest@example.com' }]);

    expect(service.occurrenceHasChanges()).toBe(false);
    expect(service.isSavable()).toBe(true);

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(updateOccurrence).not.toHaveBeenCalled();
    expect(addMeetingRegistrants).toHaveBeenCalledWith('meeting-1', [
      expect.objectContaining({ email: 'guest@example.com', occurrence_id: SECOND.occurrence_id }),
    ]);
    expect(emissions).toEqual([null]);
  });

  it('never saves documents or links, so nothing reaches the series', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    service.deleteAttachment('attachment-1');

    // A queued attachment change is not occurrence work: it neither opens Save nor runs on submit.
    expect(service.isSavable()).toBe(false);

    service.form().get('title')?.setValue('Planning special');
    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(updateOccurrence).toHaveBeenCalled();
    expect(deleteMeetingAttachment).not.toHaveBeenCalled();
    expect(createMeetingAttachment).not.toHaveBeenCalled();
    expect(uploadMeetingFile).not.toHaveBeenCalled();
    expect(addMeetingRegistrants).not.toHaveBeenCalled();
    expect(emissions).toEqual([null]);
    expect(messageAdd).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it("reads a listed guest's `occurrence` scope into `occurrence_id`", () => {
    const service = openOccurrence(SECOND.occurrence_id);
    const listed = { uid: 'reg-1', email: 'scoped@example.com', occurrence: SECOND.occurrence_id } as unknown as MeetingRegistrant;
    getMeetingRegistrants.mockReturnValue(of([listed]));

    service.retryLoadGuests();

    expect(service.guests()[0].occurrence_id).toBe(SECOND.occurrence_id);
  });

  it('stays open with an error when every guest change in a guests-only save fails', () => {
    const service = openOccurrence(SECOND.occurrence_id);
    addMeetingRegistrants.mockReturnValue(throwError(() => new Error('conflict')));
    service.setGuests([{ ...service.newGuestDefaults(), email: 'guest@example.com' }]);

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(emissions).toEqual([]);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });
});

describe('MeetingComposerFormService — series edit save gate', () => {
  const SAVED: Partial<Meeting> = {
    id: 'meeting-1',
    title: 'Weekly sync',
    description: 'Agenda',
    organizer: true,
    project_uid: 'project-1',
    meeting_type: MeetingType.TECHNICAL,
    timezone: 'UTC',
    start_time: '2030-01-08T15:00:00.000Z',
    duration: 60,
  };

  function openEdit(): MeetingComposerFormService {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SAVED as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
            stripMetadata: (meetingUid: string, guest: MeetingRegistrantWithState) => ({ meeting_id: meetingUid, email: guest.email }),
            getChangedFields: (guest: MeetingRegistrantWithState) => ({ email: guest.email }),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    return service;
  }

  it('keeps Save closed on an untouched meeting', () => {
    const service = openEdit();

    expect(service.form().valid).toBe(true);
    expect(service.hasSeriesChanges()).toBe(false);
    expect(service.isSavable()).toBe(false);
  });

  it('opens Save once a field changes, and closes it again when the change is undone', () => {
    const service = openEdit();

    service.form().get('title')?.setValue('Weekly sync — renamed');
    expect(service.isSavable()).toBe(true);

    service.form().get('title')?.setValue('Weekly sync');
    expect(service.isSavable()).toBe(false);
  });

  it('counts a pending guest change as a change', () => {
    const service = openEdit();

    service.setGuests([{ ...service.newGuestDefaults(), email: 'new@example.com', state: 'new' } as MeetingRegistrantWithState]);

    expect(service.isSavable()).toBe(true);
  });

  it('leaves a create gated on validity alone', () => {
    const service = openEdit();

    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.hasSeriesChanges()).toBe(false);
  });
});

describe('MeetingComposerFormService — recurrence/start date consistency (linuxfoundation/lfx-self-serve-ops#2143)', () => {
  // Local-constructor dates, not an ISO 'Z' string: recurrenceMatchesStartDateValidator reads
  // startDate's own getDay()/getDate() directly (it's already a wall-clock carrier in production,
  // never re-zoned — see recurrenceMatchesWallClockDate's doc). An ISO 'Z' string's local getters
  // depend on the test runner's own system timezone instead of the date actually intended, which
  // is exactly what made this flaky in CI (recurrence.validators.spec.ts's wallClock() exists for
  // the same reason).
  const wallClock = (year: number, month: number, day: number): Date => new Date(year, month - 1, day, 12, 0, 0);
  // The 2nd Monday of January 2030 — matches the pattern below.
  const consistentStartDate = wallClock(2030, 1, 14);
  // The 1st Monday of January 2030 — same weekday, wrong ordinal, the incident's exact shape.
  const inconsistentStartDate = wallClock(2030, 1, 7);
  const monthlySecondMonday = { type: RecurrenceType.MONTHLY, repeat_interval: 3, monthly_week: 2, monthly_week_day: 2 };

  function openCreate(): MeetingComposerFormService {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ startDate: consistentStartDate, timezone: 'UTC' });

    return service;
  }

  it('is valid, with the signal false, when start date matches the recurrence pattern', () => {
    const service = openCreate();

    service.form().get('recurrence')?.patchValue(monthlySecondMonday);
    service.form().patchValue({ startDate: consistentStartDate });

    expect(service.recurrenceStartDateMismatch()).toBe(false);
    expect(service.form().errors?.['recurrenceStartDateMismatch']).toBeUndefined();
  });

  it('is invalid, with the signal true, when start date conflicts with the recurrence pattern', () => {
    const service = openCreate();

    service.form().get('recurrence')?.patchValue(monthlySecondMonday);
    service.form().patchValue({ startDate: inconsistentStartDate });

    expect(service.recurrenceStartDateMismatch()).toBe(true);
    expect(service.form().valid).toBe(false);
  });

  it('skips the check for a single-occurrence edit, where the override date is meant to diverge', () => {
    const SERIES: Partial<Meeting> = {
      id: 'meeting-1',
      title: 'Weekly sync',
      description: 'Series agenda',
      organizer: true,
      project_uid: 'project-1',
      timezone: 'UTC',
      start_time: '2030-01-07T17:00:00.000Z',
      duration: 60,
      meeting_type: MeetingType.NONE,
      recurrence: monthlySecondMonday as Meeting['recurrence'],
      occurrences: [{ occurrence_id: '1894060800', start_time: '2030-01-07T17:00:00.000Z', duration: 60 }],
    };

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1', occurrenceId: '1894060800' });

    // The hydrated occurrence's own start date already conflicts with the series pattern (that's
    // what an override is) — the series-level check must not fire here.
    expect(service.recurrenceStartDateMismatch()).toBe(false);
  });

  it('validates the series origin that will actually be submitted, not the displayed next-occurrence stand-in', () => {
    // The series origin (start_time) is a consistent 2nd Monday; the displayed next occurrence is a
    // moved occurrence on a Wednesday, off-pattern -- exactly what an override is meant to do. An
    // untouched whole-series save resends the origin (prepareMeetingData's own doc), so the check
    // must pass even though the raw displayed field would fail it.
    const SERIES: Partial<Meeting> = {
      id: 'meeting-1',
      title: 'Monthly sync',
      description: 'Series agenda',
      organizer: true,
      project_uid: 'project-1',
      timezone: 'UTC',
      start_time: '2030-01-14T17:00:00.000Z', // the 2nd Monday of January 2030, consistent with the pattern below
      next_occurrence_start_time: '2030-01-16T17:00:00.000Z', // a moved occurrence, Wednesday
      duration: 60,
      meeting_type: MeetingType.NONE,
      recurrence: monthlySecondMonday as Meeting['recurrence'],
      occurrences: [{ occurrence_id: '1894752000', start_time: '2030-01-16T17:00:00.000Z', duration: 60 }],
    };

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // Untouched: Start date/time still show the displayed next-occurrence stand-in.
    expect(service.recurrenceStartDateMismatch()).toBe(false);
  });

  it('does not block an untouched save of an already-inconsistent legacy series (linuxfoundation/lfx-self-serve#6641)', () => {
    const LEGACY_SERIES: Partial<Meeting> = {
      id: 'meeting-1',
      title: 'Legacy sync',
      description: 'Series agenda',
      organizer: true,
      project_uid: 'project-1',
      timezone: 'UTC',
      start_time: '2030-01-07T17:00:00.000Z', // the 1st Monday -- already inconsistent with the pattern below
      duration: 60,
      meeting_type: MeetingType.NONE,
      recurrence: monthlySecondMonday as Meeting['recurrence'],
      occurrences: [{ occurrence_id: '1894060800', start_time: '2030-01-07T17:00:00.000Z', duration: 60 }],
    };

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(LEGACY_SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // Mirrors the BFF's isRecurrencePatternUnchanged exemption (meeting.service.ts): this save's
    // effective start/timezone/pattern are identical to what's already stored, so the mismatch is
    // one this save didn't introduce and must not block an unrelated field like title.
    expect(service.recurrenceStartDateMismatch()).toBe(false);
    expect(service.isSectionValid('date-schedule')).toBe(true);
  });

  it('still blocks a genuinely new mismatch introduced on an already-inconsistent legacy series', () => {
    const LEGACY_SERIES: Partial<Meeting> = {
      id: 'meeting-1',
      title: 'Legacy sync',
      description: 'Series agenda',
      organizer: true,
      project_uid: 'project-1',
      timezone: 'UTC',
      start_time: '2030-01-07T17:00:00.000Z', // the 1st Monday -- already inconsistent with the pattern below
      duration: 60,
      meeting_type: MeetingType.NONE,
      recurrence: monthlySecondMonday as Meeting['recurrence'],
      occurrences: [{ occurrence_id: '1894060800', start_time: '2030-01-07T17:00:00.000Z', duration: 60 }],
    };

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(LEGACY_SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // Deliberately moved to a Wednesday -- a change this save actually makes, so the exemption
    // (which only covers what was already stored) must not swallow it.
    service.form().patchValue({ startDate: wallClock(2030, 1, 9) });

    expect(service.recurrenceStartDateMismatch()).toBe(true);
    expect(service.isSectionValid('date-schedule')).toBe(false);
  });
});

describe('MeetingComposerFormService — moved occurrences (linuxfoundation/lfx-self-serve-ops#2143)', () => {
  const SERIES: Partial<Meeting> = {
    id: 'meeting-1',
    title: 'Weekly sync',
    description: 'Agenda',
    organizer: true,
    project_uid: 'project-1',
    timezone: 'UTC',
    start_time: '2030-01-07T15:00:00.000Z',
    duration: 60,
    recurrence: { type: 2, repeat_interval: 1 } as Meeting['recurrence'],
    occurrences: [
      { occurrence_id: '1894060800', start_time: '2030-01-07T15:00:00.000Z', duration: 60 },
      {
        occurrence_id: '1894752000',
        start_time: '2030-01-16T15:00:00.000Z',
        duration: 60,
        overridden: { original_occurrence_id: '1894665600', original_start_time: '2030-01-15T15:00:00.000Z' },
      },
      {
        occurrence_id: '1895961600',
        start_time: '2030-01-30T15:00:00.000Z',
        duration: 60,
        status: 'cancel',
        overridden: { original_occurrence_id: '1895875200', original_start_time: '2030-01-29T15:00:00.000Z' },
      },
    ],
  };

  function openWholeSeriesEdit(): MeetingComposerFormService {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    return service;
  }

  it('lists only the non-cancelled moved occurrence, with original and current dates', () => {
    const service = openWholeSeriesEdit();

    expect(service.movedOccurrences()).toEqual([{ occurrenceId: '1894752000', originalDate: 'Jan 15', currentDate: 'Jan 16' }]);
  });

  it('is empty on a create', () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: {} },
      ],
    });
    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.movedOccurrences()).toEqual([]);
  });

  it('is empty for a single-occurrence edit, even though the series itself has moved occurrences', () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });
    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1', occurrenceId: '1894752000' });

    expect(service.movedOccurrences()).toEqual([]);
  });

  it('is empty when duplicating a series that has moved occurrences', () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of(SERIES as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });
    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'duplicate', meetingUid: 'meeting-1' });

    expect(service.meeting()).not.toBeNull();
    expect(service.movedOccurrences()).toEqual([]);
  });

  it('is empty when the series has no moved occurrences', () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(of({ ...SERIES, occurrences: [SERIES.occurrences![0]] } as Meeting)),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });
    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.movedOccurrences()).toEqual([]);
  });
});

describe('MeetingComposerFormService — timezone preselect', () => {
  const setup = (platformId: 'browser' | 'server'): MeetingComposerFormService => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: PLATFORM_ID, useValue: platformId },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting: vi.fn().mockReturnValue(throwError(() => new Error('not found'))),
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([] as MeetingRegistrant[])),
          },
        },
      ],
    });

    return TestBed.inject(MeetingComposerFormService);
  };

  it("preselects the browser's own zone on create, leaving the control pristine", () => {
    const service = setup('browser');
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    const timezone = service.form().get('timezone');
    // Whatever the runner's zone resolves to — the same matcher the service calls, or empty if none matches.
    expect(timezone?.value).toBe(detectBrowserTimezoneOption() ?? '');
    expect(timezone?.pristine).toBe(true);
  });

  it('does not preselect on edit — the saved meeting owns the zone', () => {
    const service = setup('browser');
    // The load fails here, so nothing hydrates: whatever the field holds came from initialize() alone.
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    expect(service.form().get('timezone')?.value).toBe('');
  });

  it('leaves the zone empty during SSR, where Intl reports the server', () => {
    const service = setup('server');
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.form().get('timezone')?.value).toBe('');
  });
});

/**
 * Covers the save-payload safety half of GH-4944's fix: Start date now hydrates from the next
 * upcoming occurrence (not the series origin) for an entire-series edit, but an organizer who
 * never touches Start date/time must still have the save resend the true, unmodified start_time
 * -- not the displayed next-occurrence stand-in. Resending the next-occurrence value unconditionally
 * would move the series anchor on every untouched save, and could be misread upstream as a
 * deliberate time change (re-emailing every registrant) when that date came from an individually
 * rescheduled occurrence rather than the recurrence pattern's own next slot.
 */
describe('MeetingComposerFormService — save payload on an untouched Start date (GH-4944)', () => {
  const mountEditing = (meeting: Partial<Meeting>): MeetingComposerFormService => {
    const getMeeting = vi.fn().mockReturnValue(
      of({
        id: 'meeting-1',
        organizer: true,
        timezone: 'America/New_York',
        duration: 30,
        ...meeting,
      } as Meeting)
    );

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    return service;
  };

  it('resends the untouched series origin, not the displayed next-occurrence default', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: '2026-11-11T20:00:00Z',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    // Edit something unrelated; Start date/time are left exactly as hydrated.
    service.form().get('title')?.setValue('Renamed');
    const payload = (service as any).prepareMeetingData();

    expect(new Date(payload.start_time).toISOString()).toBe(new Date('2025-05-27T16:45:00Z').toISOString());
  });

  it('sends the organizer-chosen date when Start date is deliberately changed', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: '2026-11-11T20:00:00Z',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    service
      .form()
      .get('startDate')
      ?.setValue(new Date(2026, 11, 2)); // a deliberate, different date
    const payload = (service as any).prepareMeetingData();

    const saved = new Date(payload.start_time);
    expect(saved.getUTCFullYear()).toBe(2026);
    expect(saved.getUTCMonth()).toBe(11); // December
    expect(saved.getUTCDate()).toBe(2);
  });

  it('falls back to resending the series origin once no future occurrence remains', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: undefined,
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '2' },
    });

    service.form().get('title')?.setValue('Renamed');
    const payload = (service as any).prepareMeetingData();

    expect(new Date(payload.start_time).toISOString()).toBe(new Date('2025-05-27T16:45:00Z').toISOString());
  });

  it('sends a deliberate one-minute Start time edit, not the stale origin', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: '2026-11-11T20:00:00Z',
      timezone: 'America/New_York',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    // The displayed time is 3:00 PM ET (20:00 UTC); move it one minute later, the time picker's
    // smallest increment.
    service.form().get('startTime')?.setValue('03:01 PM');
    const payload = (service as any).prepareMeetingData();

    expect(new Date(payload.start_time).toISOString()).toBe(new Date('2026-11-11T20:01:00Z').toISOString());
  });

  it('sends the displayed date, not the stale series origin, when recurrence is turned off', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: '2026-11-11T20:00:00Z',
      timezone: 'America/New_York',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    // Start date/time are left exactly as hydrated (the next occurrence); only recurrence changes.
    service.form().get('isRecurring')?.setValue(false);
    const payload = (service as any).prepareMeetingData();

    expect(new Date(payload.start_time).toISOString()).toBe(new Date('2026-11-11T20:00:00Z').toISOString());
  });

  it('sends the displayed date under the new timezone when only the timezone is changed', () => {
    const service = mountEditing({
      title: 'Weekly sync',
      start_time: '2025-05-27T16:45:00Z',
      next_occurrence_start_time: '2026-11-11T20:00:00Z', // 3:00 PM America/New_York
      timezone: 'America/New_York',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    // Lima shares New York's November offset (both UTC-5), so the UTC instant for the same
    // displayed wall time coincidentally matches -- the case the timezone guard exists for.
    service.form().get('timezone')?.setValue('America/Lima');
    const payload = (service as any).prepareMeetingData();

    // Must reflect 3:00 PM in the NEW zone (America/Lima, UTC-5 year-round), not the stale 2025
    // origin reinterpreted under it.
    expect(new Date(payload.start_time).toISOString()).toBe(new Date('2026-11-11T20:00:00Z').toISOString());
  });
});

describe('MeetingComposerFormService — whole-series hydration inside the host zone DST gap (lfx-self-serve-ops#2374)', () => {
  it("hydrates Start date on the target zone's own calendar day, not the host zone's", () => {
    // 2027-03-13T17:30Z is 2:30 AM on 2027-03-14 in Tokyo, but that wall time does not exist in
    // America/New_York (spring forward at 2:00 AM that day). `toZonedTime`'s host-local carrier
    // would normalize it to Mar 13 -- one calendar day off the organizer's own series -- which only
    // ever surfaced once the organizer also changed the timezone on a whole-series edit, since the
    // untouched-origin substitution otherwise hides this field from validation/submission entirely.
    // Same instant/zone pair as `toZonedDateCarrier`'s own DST-gap spec.
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const getMeeting = vi.fn().mockReturnValue(
        of({
          id: 'meeting-1',
          organizer: true,
          title: 'Series meeting',
          duration: 30,
          start_time: '2027-01-01T17:30:00Z',
          next_occurrence_start_time: '2027-03-13T17:30:00.000Z',
          timezone: 'Asia/Tokyo',
          recurrence: { type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_day: 14 },
        } as Meeting)
      );

      TestBed.configureTestingModule({
        providers: [
          MeetingComposerFormService,
          { provide: MessageService, useValue: { add: vi.fn() } },
          { provide: CommitteeService, useValue: {} },
          { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
          {
            provide: MeetingService,
            useValue: {
              getMeeting,
              getMeetingAttachments: vi.fn().mockReturnValue(of([])),
              getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
            },
          },
        ],
      });

      const service = TestBed.inject(MeetingComposerFormService);
      service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

      const startDate = service.form().get('startDate')!.value as Date;

      expect(startDate.getFullYear()).toBe(2027);
      expect(startDate.getMonth()).toBe(2);
      expect(startDate.getDate()).toBe(14);
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });
});

/**
 * Covers LFXV2-3393: upstream now rejects a meeting save with 409 once another write has landed since
 * this open read the meeting (PCC-1672/PCC-1676). The composer must surface that as something the
 * organizer can act on -- not a toast worded like a transient failure, which would read as "try Save
 * again" and just 409 a second time -- and must never discard their edits to get there.
 */
describe('MeetingComposerFormService — save conflict', () => {
  let service: MeetingComposerFormService;
  let updateMeeting: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    updateMeeting = vi.fn();
    messageAdd = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: { createMeeting: vi.fn(), updateMeeting } },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
  });

  it('raises saveConflict when an edit save gets a 412 (stale If-Match)', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412 })));

    service.submit().subscribe();

    expect(service.saveConflict()).toBe(true);
    expect(messageAdd).not.toHaveBeenCalled();
  });

  it('raises saveConflict instead of a toast when an edit save gets a 409', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const emissions: (Meeting | null)[] = [];
    service.submit().subscribe((meeting) => emissions.push(meeting));

    expect(service.saveConflict()).toBe(true);
    expect(emissions).toEqual([]);
    expect(messageAdd).not.toHaveBeenCalled();
    expect(service.submitting()).toBe(false);
  });

  it('still shows the generic error toast for a non-409 edit failure', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    service.submit().subscribe();

    expect(service.saveConflict()).toBe(false);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Failed to update meeting. Please try again.' }));
  });

  // PCC-1700: a refused save (a 4xx) names its reason in the body, and the organizer can act on it, so
  // the toast shows that reason instead of "try again" -- retrying the same change just fails again.
  it('shows the reason a 4xx edit failure gives instead of the generic line', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    const reason = 'The time zone cannot be changed because it would discard later changed occurrences.';
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { error: reason, code: 'BAD_REQUEST' } })));

    service.submit().subscribe();

    expect(service.saveConflict()).toBe(false);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Error', detail: reason }));
    expect(service.submitting()).toBe(false);
  });

  it('keeps the generic line for a 4xx edit failure with no usable reason', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Failed to update meeting. Please try again.' }));
  });

  it('keeps the generic line for a 5xx edit failure even when the body has a message', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: { error: 'upstream exploded', code: 'INTERNAL_ERROR' } })));

    service.submit().subscribe();

    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Failed to update meeting. Please try again.' }));
  });

  it('does not treat a 409 on create as a save conflict', () => {
    const createMeeting = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: { createMeeting, updateMeeting } },
      ],
    });
    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });

    service.submit().subscribe();

    // A 409 on create means the meeting already exists, not a version conflict reloading could fix.
    expect(service.saveConflict()).toBe(false);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Failed to create meeting. Please try again.' }));
  });

  it('clears saveConflict on the next open', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    service.submit().subscribe();
    expect(service.saveConflict()).toBe(true);

    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.saveConflict()).toBe(false);
  });

  // A late 409 for a save the organizer has since moved on from (by reopening the composer, which
  // bumps `generation`) is not this meeting's problem to reload over -- reloading would discard the
  // *new* open they're on now, not recover the old one. The existing isStale wording already covers
  // the toast; this proves the same exclusion holds for the saveConflict branch, per @lfx-one's review.
  it('does not raise saveConflict for a 409 that resolves after the composer moved on', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    const pending = new Subject<void>();
    updateMeeting.mockReturnValue(pending);

    service.submit().subscribe();
    service.initialize({ mode: 'create', projectUid: 'project-1' });
    pending.error(new HttpErrorResponse({ status: 409 }));

    expect(service.saveConflict()).toBe(false);
  });

  it('clears a leftover saveConflict when the organizer retries instead of reloading', () => {
    service.initialize({ mode: 'edit', projectUid: 'project-1' });
    service.meetingId.set('meeting-1');
    service.form().patchValue({ title: 'Composer meeting', meeting_type: 'Technical' });
    updateMeeting.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    service.submit().subscribe();
    expect(service.saveConflict()).toBe(true);

    // Retrying (not reloading) must not leave the old banner up while this new save is in flight --
    // both Reload buttons are also guarded on submitting(), but the banner itself should not linger.
    updateMeeting.mockReturnValueOnce(new Subject<void>());
    service.submit().subscribe();

    expect(service.saveConflict()).toBe(false);
  });

  describe('reloadAfterConflict', () => {
    let composer: MeetingComposerService;

    beforeEach(() => {
      composer = TestBed.inject(MeetingComposerService);
    });

    it('reopens the composer with a fresh context instead of reloading the page', () => {
      // No meetingUid: this describe block's MeetingService stub carries no getMeeting, same reason
      // the save-conflict tests above set meetingId directly rather than passing it to initialize().
      const context = { mode: 'edit' as const, projectUid: 'project-1' };
      composer.open(context);
      const open = vi.spyOn(composer, 'open');
      service.initialize(context);
      service.saveConflict.set(true);

      service.reloadAfterConflict();

      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith(context);
      expect(open.mock.calls[0][0]).not.toBe(context);
    });

    it('does nothing while a save is in flight', () => {
      const context = { mode: 'edit' as const, projectUid: 'project-1' };
      composer.open(context);
      const open = vi.spyOn(composer, 'open');
      service.initialize(context);
      service.saveConflict.set(true);
      service.submitting.set(true);

      service.reloadAfterConflict();

      expect(open).not.toHaveBeenCalled();
    });

    it('does nothing when the composer is not open', () => {
      const open = vi.spyOn(composer, 'open');

      service.reloadAfterConflict();

      expect(open).not.toHaveBeenCalled();
    });
  });
});

/**
 * GH-6472: hydrating a whole-series edit patches `startDate` to the next-occurrence stand-in
 * (GH-4944's fix) and `recurrenceType` from the meeting's own stored recurrence, in the same
 * `form.patchValue()` call. `composer-date-schedule.component`'s `startDate`/`recurrenceType`
 * `valueChanges` subscriptions recompute `recurrence.monthly_week`/`monthly_week_day` from
 * whichever `startDate` is live when they fire -- so an unguarded patch reaching that component
 * while mounted would silently recompute the week-of-month from the display stand-in instead of
 * the true origin, overwriting the correct value `populateRecurrenceGroup()` sets immediately
 * after. Observed in prod on meeting 97338822784: stored `monthly_week` flipped from 1 (true
 * origin, 1st Monday) to 2 (the stand-in's week, 2nd Monday). The fix patches the form with
 * `{ emitEvent: false }` during hydration so no reactive subscriber -- in this component or any
 * other -- can react to a value it didn't just type in.
 *
 * Both tests below defer the mocked `getMeeting()` response behind a `Subject` and call
 * `emitMeeting()` only after `initialize()` has run and the real post-initialize form (and any
 * subscriptions under test) are in place. `initialize()` replaces the form signal's FormGroup
 * instance (`this.form.set(this.createMeetingFormGroup())`), so subscribing to
 * `service.form().get(...)` before calling `initialize()` watches a FormGroup that gets discarded
 * and never receives the hydration patch -- which would make the "no emission" assertion pass
 * unconditionally, regardless of whether the `{ emitEvent: false }` fix is present.
 */
describe('MeetingComposerFormService — hydration does not emit valueChanges (GH-6472)', () => {
  const mountEditing = (meeting: Partial<Meeting>): { service: MeetingComposerFormService; emitMeeting: () => void } => {
    const meeting$ = new Subject<Meeting>();
    const getMeeting = vi.fn().mockReturnValue(meeting$);

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    return {
      service: TestBed.inject(MeetingComposerFormService),
      emitMeeting: () => {
        meeting$.next({
          id: 'meeting-1',
          organizer: true,
          timezone: 'America/New_York',
          duration: 30,
          ...meeting,
        } as Meeting);
        meeting$.complete();
      },
    };
  };

  it('never emits startDate, recurrenceType, or recurrence valueChanges while populating an edit form', () => {
    const { service, emitMeeting } = mountEditing({
      title: 'Quarterly briefing',
      start_time: '2026-12-07T20:00:00Z', // true origin: 1st Monday of December
      next_occurrence_start_time: '2026-12-14T20:00:00Z', // display stand-in: 2nd Monday
      recurrence: { type: 3, repeat_interval: 3, monthly_week: 1, monthly_week_day: 2 },
    });

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // Subscribed on the real, post-initialize FormGroup -- this is what actually proves the guard.
    const startDateEmissions: unknown[] = [];
    const recurrenceTypeEmissions: unknown[] = [];
    const recurrenceEmissions: unknown[] = [];
    service
      .form()
      .get('startDate')!
      .valueChanges.subscribe((value) => startDateEmissions.push(value));
    service
      .form()
      .get('recurrenceType')!
      .valueChanges.subscribe((value) => recurrenceTypeEmissions.push(value));
    service
      .form()
      .get('recurrence')!
      .valueChanges.subscribe((value) => recurrenceEmissions.push(value));

    emitMeeting();

    expect(startDateEmissions).toEqual([]);
    expect(recurrenceTypeEmissions).toEqual([]);
    expect(recurrenceEmissions).toEqual([]);
  });

  it('hydrates monthly_week from the true origin, not the displayed next-occurrence date', () => {
    const { service, emitMeeting } = mountEditing({
      title: 'Quarterly briefing',
      start_time: '2026-12-07T20:00:00Z', // true origin: 1st Monday of December
      next_occurrence_start_time: '2026-12-14T20:00:00Z', // display stand-in: 2nd Monday
      recurrence: { type: 3, repeat_interval: 3, monthly_week: 1, monthly_week_day: 2 },
    });

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    emitMeeting();

    expect(service.form().get('recurrence')?.get('monthly_week')?.value).toBe(1);
    expect(service.form().get('recurrence')?.get('monthly_week_day')?.value).toBe(2);
  });

  it('resyncs the YouTube title-length validator on hydration even though the patch suppresses valueChanges', () => {
    const overLongTitle = 'A'.repeat(YOUTUBE_MAX_MEETING_TITLE_LENGTH + 1);
    const { service, emitMeeting } = mountEditing({
      title: overLongTitle,
      youtube_upload_enabled: true,
    });

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    emitMeeting();

    expect(service.form().get('title')?.hasError('maxlength')).toBe(true);
  });

  it('does not apply the YouTube title-length validator when hydrating with the feature off', () => {
    const overLongTitle = 'A'.repeat(YOUTUBE_MAX_MEETING_TITLE_LENGTH + 1);
    const { service, emitMeeting } = mountEditing({
      title: overLongTitle,
      youtube_upload_enabled: false,
    });

    service.initialize({ mode: 'edit', meetingUid: 'meeting-1' });
    emitMeeting();

    expect(service.form().get('title')?.hasError('maxlength')).toBe(false);
  });
});

/**
 * Covers the saved groups the group picker keeps offered.
 * @description The live `committees` control loses a group the moment it is unticked, so the picker needs
 * the saved set from somewhere the form cannot change. It is read from the loaded meeting.
 */
describe('MeetingComposerFormService — saved committee uids', () => {
  let service: MeetingComposerFormService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        { provide: MeetingService, useValue: {} },
      ],
    });

    service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'create', projectUid: 'project-1' });
  });

  it('is empty on a create and until an edit has loaded', () => {
    expect(service.savedCommitteeUids()).toEqual([]);
  });

  it('reads the groups the loaded meeting was saved with', () => {
    service.meeting.set({ committees: [{ uid: 'committee-1' }, { uid: 'committee-2' }] } as Meeting);

    expect(service.savedCommitteeUids()).toEqual(['committee-1', 'committee-2']);
  });

  it('does not lose a saved group when it is unticked in the form', () => {
    service.meeting.set({ committees: [{ uid: 'committee-1' }, { uid: 'committee-2' }] } as Meeting);

    service
      .form()
      .get('committees')
      ?.setValue([{ uid: 'committee-2' }]);

    expect(service.selectedCommitteeUids()).toEqual(['committee-2']);
    expect(service.savedCommitteeUids()).toEqual(['committee-1', 'committee-2']);
  });

  it('clears when the composer is reinitialised', () => {
    service.meeting.set({ committees: [{ uid: 'committee-1' }] } as Meeting);
    service.initialize({ mode: 'create', projectUid: 'project-1' });

    expect(service.savedCommitteeUids()).toEqual([]);
  });
});

describe('MeetingComposerFormService — duplicating a past meeting', () => {
  // What the upstream past-meeting converter returns: no recurrence, AI-summary or YouTube settings.
  const PAST = {
    id: 'past-1',
    meeting_id: 'meeting-1',
    occurrence_id: 'occ-1',
    title: 'Weekly sync',
    organizer: true,
    start_time: '2026-03-02T15:00:00Z',
    timezone: 'UTC',
    duration: 60,
  } as unknown as PastMeeting;

  const LIVE = {
    id: 'meeting-1',
    title: 'Weekly sync',
    organizer: true,
    start_time: '2026-03-02T15:00:00Z',
    timezone: 'UTC',
    duration: 60,
    recurrence: { type: 2, repeat_interval: 1, weekly_days: '2', end_times: 10 },
    recording_enabled: true,
    youtube_upload_enabled: true,
    ai_summary_enabled: true,
    require_ai_summary_approval: true,
  } as unknown as Meeting;

  function setup(getMeeting: ReturnType<typeof vi.fn>, past: PastMeeting = PAST): MeetingComposerFormService {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getPastMeetingById: vi.fn().mockReturnValue(of(past)),
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const service = TestBed.inject(MeetingComposerFormService);
    service.initialize({ mode: 'duplicate', sourcePastMeetingUid: 'past-1' });
    return service;
  }

  it('restores recurrence, AI-summary and YouTube settings from the live meeting', () => {
    const getMeeting = vi.fn().mockReturnValue(of(LIVE));
    const service = setup(getMeeting);

    expect(getMeeting).toHaveBeenCalledWith('meeting-1');
    expect(service.form().get('isRecurring')?.value).toBe(true);
    expect(service.form().get('zoom_ai_enabled')?.value).toBe(true);
    expect(service.form().get('require_ai_summary_approval')?.value).toBe(true);
    expect(service.form().get('youtube_upload_enabled')?.value).toBe(true);
    expect(service.duplicateSettingsUnverified()).toBe(false);
  });

  it('opens with the settings off and says so when the live meeting cannot be read', () => {
    const service = setup(vi.fn().mockReturnValue(throwError(() => new Error('not found'))));

    expect(service.meetingLoadFailed()).toBe(false);
    expect(service.form().get('isRecurring')?.value).toBe(false);
    expect(service.duplicateSettingsUnverified()).toBe(true);
  });

  it('says so, without a lookup, when the past record has no meeting_id', () => {
    const getMeeting = vi.fn();
    const service = setup(getMeeting, { ...PAST, meeting_id: '' } as PastMeeting);

    expect(getMeeting).not.toHaveBeenCalled();
    expect(service.duplicateSettingsUnverified()).toBe(true);
  });

  it('does not raise the notice for a live-meeting duplicate', () => {
    const service = setup(vi.fn().mockReturnValue(of(LIVE)));
    service.initialize({ mode: 'duplicate', meetingUid: 'meeting-1' });

    expect(service.duplicateSettingsUnverified()).toBe(false);
  });
});
