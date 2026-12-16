// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, computed, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meeting, MeetingDetailsState, MeetingHomeRow, PastMeetingArtifactKind, PastMeetingSummary } from '@lfx-one/shared/interfaces';
import { hasMeetingFullAccess } from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingDetailsContext } from '../meeting-details.context';
import { MeetingDetailsSource } from '../meeting-details.source';
import { MeetingDetailsArtifactsService } from './meeting-details-artifacts.service';

const MEETING = { id: 'synthetic-meeting', visibility: 'private', restricted: false, invited: true, organizer: false } as unknown as Meeting;

describe('MeetingDetailsArtifactsService', () => {
  let meeting: WritableSignal<Meeting>;
  let state: WritableSignal<MeetingDetailsState>;
  let meetingService: Record<string, ReturnType<typeof vi.fn>>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let hostDeleted: WritableSignal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>>;
  let hostRestored: WritableSignal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>>;

  const create = async (overrides: Partial<Meeting> = {}, dateState: MeetingDetailsState = 'ended'): Promise<MeetingDetailsArtifactsService> => {
    meeting.set({ ...MEETING, ...overrides });
    state.set(dateState);
    const service = TestBed.inject(MeetingDetailsArtifactsService);
    await TestBed.inject(ApplicationRef).whenStable();
    return service;
  };

  beforeEach(() => {
    meeting = signal(MEETING);
    state = signal<MeetingDetailsState>('ended');
    meetingService = {
      getPastMeetingRecording: vi.fn().mockReturnValue(of({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/rec' }] })),
      getPastMeetingTranscript: vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 }))),
      getPastMeetingSummary: vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 }))),
    };
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    hostDeleted = signal(new Map());
    hostRestored = signal(new Map());
    const row = computed(() => ({ key: meeting().id, meeting: meeting() }) as MeetingHomeRow);
    const context = {
      row,
      meeting,
      state,
      organizer: computed(() => meeting().organizer === true),
      fullAccess: computed(() => hasMeetingFullAccess(meeting(), { organizer: meeting().organizer === true, member: !!meeting().invited })),
      signedIn: signal(true),
      signedInAccess: computed(() => hasMeetingFullAccess(meeting(), { organizer: meeting().organizer === true, member: !!meeting().invited })),
      pastMeetingId: computed(() => (state() === 'ended' ? 'synthetic-meeting-1762362000000' : null)),
    };
    TestBed.configureTestingModule({
      providers: [
        MeetingDetailsArtifactsService,
        { provide: MeetingDetailsContext, useValue: context },
        { provide: MeetingService, useValue: meetingService },
        {
          provide: MeetingDetailsSource,
          useValue: { deletedArtifactsOf: (key: string) => hostDeleted().get(key), restoredArtifactsOf: (key: string) => hostRestored().get(key) },
        },
      ],
    });
  });

  afterEach(() => consoleError.mockRestore());

  it('loads the ended date’s artifacts and treats a failed lookup as none, logging only a failure other than 404', async () => {
    const service = await create();

    expect(service.artifacts()).toEqual({
      recordingUrl: 'https://zoom.example/rec',
      transcriptUrl: null,
      summary: null,
      recordingDeleted: false,
      transcriptDeleted: false,
    });
    expect(service.flags()).toEqual({ recording: true, transcript: false, summary: false });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('Failed to load the past meeting summary:', expect.any(HttpErrorResponse));
  });

  it('shows the other artifacts at once and picks up a restored recording link once the index returns it', async () => {
    hostRestored.set(new Map([['synthetic-meeting-1762362000000', new Set<PastMeetingArtifactKind>(['recording'])]]));
    meetingService['getPastMeetingRecording'].mockImplementation((_id: string, options?: { waitForRestoredLink?: boolean }) =>
      options?.waitForRestoredLink
        ? of({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/back' }] })
        : of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [] })
    );
    const service = await create();

    expect(meetingService['getPastMeetingRecording']).toHaveBeenCalledWith('synthetic-meeting-1762362000000');
    expect(meetingService['getPastMeetingRecording']).toHaveBeenCalledWith('synthetic-meeting-1762362000000', { waitForRestoredLink: true });
    expect(service.artifacts()?.recordingUrl).toBe('https://zoom.example/back');
    expect(service.recordingDeleted()).toBe(false);
  });

  it('reports the recording link as pending while a restored recording waits for the index, and not once the link is back', async () => {
    hostRestored.set(new Map([['synthetic-meeting-1762362000000', new Set<PastMeetingArtifactKind>(['recording'])]]));
    const link$ = new Subject<unknown>();
    meetingService['getPastMeetingRecording'].mockImplementation((_id: string, options?: { waitForRestoredLink?: boolean }) =>
      options?.waitForRestoredLink ? link$ : of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [] })
    );
    const service = await create();

    expect(service.recordingLinkPending()).toBe(true);

    link$.next({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/back' }] });
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.recordingLinkPending()).toBe(false);
  });

  it('does not report the recording link as pending for a recording that was never restored', async () => {
    meetingService['getPastMeetingRecording'].mockReturnValue(of({ sessions: [] }));
    const service = await create();

    expect(service.recordingLinkPending()).toBe(false);
  });

  it('keeps a summary edited and a transcript deleted while the restored recording link is still coming', async () => {
    hostRestored.set(new Map([['synthetic-meeting-1762362000000', new Set<PastMeetingArtifactKind>(['recording'])]]));
    const link$ = new Subject<unknown>();
    meetingService['getPastMeetingRecording'].mockImplementation((_id: string, options?: { waitForRestoredLink?: boolean }) =>
      options?.waitForRestoredLink ? link$ : of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [] })
    );
    meetingService['getPastMeetingTranscript'].mockReturnValue(of({ sessions: [{ share_url: 'https://zoom.example/t' }] }));
    meetingService['getPastMeetingSummary'].mockReturnValue(of({ uid: 's-1', approved: false }));
    const service = await create();
    const edited = { uid: 's-1', approved: true } as unknown as PastMeetingSummary;

    service.summary.set(edited);
    service.transcriptDeleted.set(true);
    link$.next({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/back' }] });
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.artifacts()?.recordingUrl).toBe('https://zoom.example/back');
    expect(service.summary()).toBe(edited);
    expect(service.transcriptDeleted()).toBe(true);
  });

  it('lets a restore outrank a tombstone the index has not dropped yet, and fetches the artifacts again on reload', async () => {
    meetingService['getPastMeetingRecording'].mockReturnValue(of({ deleted_at: '2026-12-07T12:00:00Z', sessions: [] }));
    const service = await create();
    expect(service.recordingDeleted()).toBe(true);

    hostRestored.set(new Map([['synthetic-meeting-1762362000000', new Set<PastMeetingArtifactKind>(['recording'])]]));
    expect(service.recordingDeleted()).toBe(false);

    meetingService['getPastMeetingRecording'].mockReturnValue(of({ sessions: [{ total_size: 1, share_url: 'https://zoom.example/back' }] }));
    service.reload();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(meetingService['getPastMeetingRecording']).toHaveBeenCalledTimes(2);
    expect(service.artifacts()?.recordingUrl).toBe('https://zoom.example/back');
    expect(service.flags()?.recording).toBe(true);
  });

  it('remembers a restore of its own, so a tombstone the standalone page still gets does not bring the deleted state back', async () => {
    meetingService['getPastMeetingTranscript'].mockReturnValue(of({ deleted_at: '2026-12-07T12:00:00Z' }));
    const service = await create();
    expect(service.transcriptDeleted()).toBe(true);

    service.markRestored('synthetic-meeting-1762362000000', 'transcript');
    service.reload();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(service.artifacts()?.transcriptDeleted).toBe(true);
    expect(service.transcriptDeleted()).toBe(false);

    service.clearRestored('synthetic-meeting-1762362000000', 'transcript');
    expect(service.transcriptDeleted()).toBe(true);
  });

  it('ignores a restore recorded for another date', async () => {
    meetingService['getPastMeetingTranscript'].mockReturnValue(of({ deleted_at: '2026-12-07T12:00:00Z' }));
    const service = await create();

    service.markRestored('another-date', 'transcript');

    expect(service.transcriptDeleted()).toBe(true);
  });

  it('shows artifacts deleted from the list behind the drawer as deleted before the index has the tombstones', async () => {
    meetingService['getPastMeetingSummary'].mockReturnValue(of({ uid: 's-1', summary_data: { content: 'Notes', edited_content: '' } }));
    const service = await create();
    expect(service.flags()).toEqual({ recording: true, transcript: false, summary: true });

    hostDeleted.set(new Map([['synthetic-meeting-1762362000000', new Set<PastMeetingArtifactKind>(['recording', 'transcript', 'summary'])]]));

    expect(service.recordingDeleted()).toBe(true);
    expect(service.transcriptDeleted()).toBe(true);
    expect(service.summaryDeleted()).toBe(true);
    expect(service.flags()).toEqual({ recording: false, transcript: false, summary: false });
  });

  it('counts a blank summary as none', async () => {
    meetingService['getPastMeetingSummary'].mockReturnValue(of({ uid: 's-1', summary_data: { content: '  ', edited_content: '' } }));
    const service = await create();

    expect(service.summaryContent()).toBeNull();
    expect(service.flags()?.summary).toBe(false);
  });

  it('loads nothing before the end', async () => {
    const service = await create({}, 'far');

    expect(service.flags()).toBeNull();
    expect(service.artifacts()).toBeNull();
    expect(meetingService['getPastMeetingSummary']).not.toHaveBeenCalled();
  });

  it('badges from the past feed while loading', async () => {
    meetingService['getPastMeetingSummary'].mockReturnValue(NEVER);
    const service = await create({ scheduled_start_time: '2026-11-01T18:00:00Z', has_recording: true, has_ai_summary: true } as Partial<Meeting>);

    expect(service.artifacts()).toBeUndefined();
    expect(service.flags()).toEqual({ recording: true, transcript: false, summary: true });
  });

  it('loads nothing for a viewer without access', async () => {
    const service = await create({ invited: false });

    expect(service.artifacts()).toBeNull();
    expect(meetingService['getPastMeetingSummary']).not.toHaveBeenCalled();
  });
});
