// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PastMeetingTranscriptStateService } from '@services/past-meeting-transcript-state.service';
import { HttpErrorResponse } from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MeetingHomeRow, PastMeeting, PastMeetingArtifactKind, PastMeetingSummary } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingArtifactDeleteService } from '../../services/meeting-artifact-delete.service';
import { MeetingsHomeDialogsService } from '../../services/meetings-home-dialogs.service';
import { MeetingsHomeStore } from '../../services/meetings-home.store';
import { MeetingHomeArtifactsComponent } from './meeting-home-artifacts.component';

const row = (overrides: Partial<PastMeeting> = {}): MeetingHomeRow => {
  const meeting = { id: 'synthetic-past', title: 'Synthetic sync', organizer: false, ...overrides } as PastMeeting;
  return {
    key: 'synthetic-past-key',
    meeting,
    occurrence: null,
    title: meeting.title,
    occurrenceId: null,
    startTime: '2026-10-01T15:00:00Z',
    durationMinutes: 60,
  };
};
const SHARE_URL = 'https://zoom.example/rec';
const summary = (overrides: Partial<PastMeetingSummary> = {}): PastMeetingSummary =>
  ({ uid: 'synthetic-summary', approved: true, requires_approval: true, summary_data: { content: 'Notes' }, ...overrides }) as PastMeetingSummary;

describe('MeetingHomeArtifactsComponent', () => {
  let fixture: ComponentFixture<MeetingHomeArtifactsComponent>;
  let getPastMeetingSummary: ReturnType<typeof vi.fn>;
  let openRecording: ReturnType<typeof vi.fn>;
  let copyRecordingLink: ReturnType<typeof vi.fn>;
  let openSummary: ReturnType<typeof vi.fn>;
  let openTranscript: ReturnType<typeof vi.fn>;
  let toastShow: ReturnType<typeof vi.fn>;
  let deleteArtifact: ReturnType<typeof vi.fn>;
  let applyArtifactDeleted: ReturnType<typeof vi.fn>;
  let restoredRecordingUrl: ReturnType<typeof vi.fn>;
  let isRecordingLinkPending: ReturnType<typeof vi.fn>;
  let lastMeeting: WritableSignal<MeetingHomeRow | null>;
  let applySummaryChange: ReturnType<typeof vi.fn>;
  let lastMeetingSummary: WritableSignal<PastMeetingSummary | null | undefined>;
  let approvedSummaries: WritableSignal<ReadonlyMap<string, string>>;
  let deletedArtifacts: WritableSignal<ReadonlyMap<string, ReadonlySet<PastMeetingArtifactKind>>>;

  const render = async (value: MeetingHomeRow): Promise<void> => {
    fixture = TestBed.createComponent(MeetingHomeArtifactsComponent);
    fixture.componentRef.setInput('row', value);
    await fixture.whenStable();
  };
  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = async (testId: string): Promise<void> => {
    query(testId)?.querySelector('button')?.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    getPastMeetingSummary = vi.fn(() => of(summary()));
    openRecording = vi.fn();
    copyRecordingLink = vi.fn();
    openSummary = vi.fn();
    openTranscript = vi.fn();
    toastShow = vi.fn();
    deleteArtifact = vi.fn((_id: string, _kind: PastMeetingArtifactKind, _uid: string | null, onDeleted: () => void) => onDeleted());
    applyArtifactDeleted = vi.fn();
    restoredRecordingUrl = vi.fn(() => null);
    isRecordingLinkPending = vi.fn(() => false);
    lastMeeting = signal(null);
    lastMeetingSummary = signal(undefined);
    approvedSummaries = signal(new Map());
    deletedArtifacts = signal(new Map());
    // Records approvals as the store does; the store spec covers the Last card side.
    applySummaryChange = vi.fn((key: string, change: PastMeetingSummary) => {
      if (change.approved || !change.requires_approval) approvedSummaries.update((approved) => new Map(approved).set(key, change.uid));
    });

    TestBed.configureTestingModule({
      providers: [
        { provide: MeetingService, useValue: { getPastMeetingSummary } },
        { provide: MeetingsHomeDialogsService, useValue: { openRecording, copyRecordingLink, openSummary, openTranscript } },
        { provide: UiToastService, useValue: { show: toastShow } },
        { provide: MeetingArtifactDeleteService, useValue: { delete: deleteArtifact } },
        {
          provide: MeetingsHomeStore,
          useValue: {
            lastMeeting,
            lastMeetingSummary,
            approvedSummaries,
            applySummaryChange,
            deletedArtifacts,
            applyArtifactDeleted,
            restoredRecordingUrl,
            isRecordingLinkPending,
            isArtifactDeleted: (value: MeetingHomeRow, kind: PastMeetingArtifactKind) => !!deletedArtifacts().get(value.key)?.has(kind),
          },
        },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('renders nothing when the feed has no recording link or summary, or the lookup failed', async () => {
    await render(row({ has_recording: false, has_ai_summary: undefined }));

    expect(query('meetings-home-row-artifacts')).toBeNull();
  });

  it('offers no transcript once any surface deleted it this session', async () => {
    await render(row({ has_transcript: true }));
    TestBed.inject(PastMeetingTranscriptStateService).record('synthetic-past-key', 'deleted');
    fixture.detectChanges();

    expect(query('meetings-home-row-transcript')).toBeNull();
  });

  it('offers a transcript restored this session over a stale flag and deletion marker', async () => {
    deletedArtifacts.set(new Map([['synthetic-past-key', new Set<PastMeetingArtifactKind>(['transcript'])]]));
    await render(row({ has_transcript: false }));
    TestBed.inject(PastMeetingTranscriptStateService).record('synthetic-past-key', 'restored');
    fixture.detectChanges();

    expect(query('meetings-home-row-transcript')).not.toBeNull();
  });

  it.each([false, undefined])('offers no transcript when has_transcript is %s', async (hasTranscript) => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL, has_transcript: hasTranscript }));

    expect(query('meetings-home-row-transcript')).toBeNull();
  });

  it('opens the transcript dialog from a row that has one, and records a delete made there', async () => {
    const value = row({ has_transcript: true });
    await render(value);
    await click('meetings-home-row-transcript');

    expect(openTranscript).toHaveBeenCalledWith(value.key, value, expect.objectContaining({ onDeleted: expect.any(Function) }));
    openTranscript.mock.calls[0][2].onDeleted();
    expect(applyArtifactDeleted).toHaveBeenCalledWith(value.key, 'transcript');
  });

  it('drops the transcript button once the transcript is deleted this session', async () => {
    deletedArtifacts.set(new Map([['synthetic-past-key', new Set<PastMeetingArtifactKind>(['transcript'])]]));
    await render(row({ has_transcript: true }));

    expect(query('meetings-home-row-transcript')).toBeNull();
  });

  it('shows only the available artifact', async () => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: false }));

    expect(query('ui-split-button-main')?.textContent?.trim()).toBe('Recording');
    expect(query('meetings-home-row-summary')).toBeNull();
  });

  it('keeps Recording and AI Summary labelled and 28px at every width', async () => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: true }));

    expect(query('meetings-home-row-recording')?.textContent?.trim()).toBe('Recording');
    expect(query('meetings-home-row-summary')?.textContent?.trim()).toBe('AI Summary');
    expect(query('ui-split-button-main')?.querySelector('button')?.className).toContain('h-ui-xsmall');
    expect(query('meetings-home-row-summary')?.querySelector('button')?.className).toContain('h-ui-xsmall');
    expect(fixture.nativeElement.querySelector('[data-testid$="-icon"]')).toBeNull();
  });

  it.each<{ state: string; deleted: PastMeetingArtifactKind[]; testIds: string[] }>([
    { state: 'both available', deleted: [], testIds: ['meetings-home-row-summary', 'meetings-home-row-recording'] },
    { state: 'a deleted recording', deleted: ['recording'], testIds: ['meetings-home-row-summary', 'meetings-home-row-recording-deleted'] },
    { state: 'a deleted summary', deleted: ['summary'], testIds: ['meetings-home-row-summary-deleted', 'meetings-home-row-recording'] },
  ])('puts Recording last, with $state', async ({ deleted, testIds }) => {
    deletedArtifacts.set(new Map([['synthetic-past-key', new Set<PastMeetingArtifactKind>(deleted)]]));
    await render(row({ has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: true }));

    const buttons = Array.from(query('meetings-home-row-artifacts')?.children ?? []);
    expect(buttons.map((button) => button.getAttribute('data-testid'))).toEqual(testIds);
  });

  it('opens the recording link from the Recording button without fetching it', async () => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL }));

    await click('ui-split-button-main');

    expect(openRecording.mock.calls).toEqual([[SHARE_URL]]);
  });

  it('copies the recording link from the split half', async () => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL }));

    const more = query('ui-split-button-chevron') as HTMLButtonElement;
    more.click();
    await fixture.whenStable();
    (document.querySelector('[data-testid="meetings-home-row-recording-copy"]') as HTMLElement).click();
    await fixture.whenStable();

    expect(more.getAttribute('aria-label')).toBe('More recording actions');
    expect(copyRecordingLink).toHaveBeenCalledWith(SHARE_URL);
    expect(openRecording).not.toHaveBeenCalled();
  });

  it('fetches the summary on click and opens its dialog', async () => {
    const value = row({ has_ai_summary: true });
    await render(value);

    await click('meetings-home-row-summary');

    expect(getPastMeetingSummary).toHaveBeenCalledWith('synthetic-past-key');
    expect(openSummary).toHaveBeenCalledWith(value, summary(), expect.any(Function), { onDeleted: expect.any(Function) });
    expect(applySummaryChange).not.toHaveBeenCalled();
  });

  it('offers an organizer "Review summary" until the summary is approved from its dialog', async () => {
    await render(row({ has_ai_summary: true, ai_summary_awaiting_approval: true, ai_summary_uid: 'synthetic-summary' }));
    const button = (): HTMLButtonElement | null | undefined => query('meetings-home-row-summary')?.querySelector('button');

    expect(button()?.textContent?.trim()).toBe('Review summary');
    expect(button()?.className).toContain('text-ui-accent-500');
    expect(button()?.querySelector('i')).toBeNull();

    await click('meetings-home-row-summary');
    const onChange = openSummary.mock.calls[0][2] as (change: PastMeetingSummary) => void;
    onChange(summary());
    await fixture.whenStable();

    expect(button()?.textContent?.trim()).toBe('AI Summary');
    expect(button()?.querySelector('i.fa-sparkles')).not.toBeNull();

    // A row hidden and shown again is a new component over the same, not yet re-indexed feed.
    fixture.destroy();
    await render(row({ has_ai_summary: true, ai_summary_awaiting_approval: true, ai_summary_uid: 'synthetic-summary' }));
    expect(button()?.textContent?.trim()).toBe('AI Summary');

    // A refreshed feed that selects a newer pending summary asks for review again.
    fixture.destroy();
    await render(row({ has_ai_summary: true, ai_summary_awaiting_approval: true, ai_summary_uid: 'newer-summary' }));
    expect(button()?.textContent?.trim()).toBe('Review summary');
  });

  it('keeps "Review summary" after an edit that leaves the summary pending', async () => {
    await render(row({ has_ai_summary: true, ai_summary_awaiting_approval: true, ai_summary_uid: 'synthetic-summary' }));

    await click('meetings-home-row-summary');
    const onChange = openSummary.mock.calls[0][2] as (change: PastMeetingSummary) => void;
    onChange(summary({ approved: false }));
    await fixture.whenStable();

    expect(approvedSummaries().size).toBe(0);
    expect(query('meetings-home-row-summary')?.textContent?.trim()).toBe('Review summary');
  });

  it('follows the Last meeting card when the row is the last meeting', async () => {
    const value = row({ has_ai_summary: true, ai_summary_awaiting_approval: true });
    lastMeeting.set(value);
    await render(value);

    lastMeetingSummary.set(summary());
    await fixture.whenStable();

    expect(query('meetings-home-row-summary')?.textContent?.trim()).toBe('AI Summary');
  });

  it('keeps the Last meeting card in step with a summary edited from its row', async () => {
    const value = row({ has_ai_summary: true });
    lastMeeting.set(value);
    await render(value);

    await click('meetings-home-row-summary');
    const onChange = openSummary.mock.calls[0][2] as (change: PastMeetingSummary) => void;
    onChange(summary({ summary_data: { content: 'Edited' } } as Partial<PastMeetingSummary>));

    expect(applySummaryChange).toHaveBeenCalledWith(value.key, expect.objectContaining({ summary_data: { content: 'Edited' } }));
  });

  it('keeps a summary awaiting approval from an invitee', async () => {
    getPastMeetingSummary.mockReturnValue(of(summary({ approved: false })));
    await render(row({ has_ai_summary: true }));

    await click('meetings-home-row-summary');

    expect(openSummary).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'error', message: 'AI Summary unavailable', description: "This summary isn't available yet." })
    );
  });

  it('shows an error toast when the summary is missing or fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getPastMeetingSummary
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })))
      .mockReturnValueOnce(throwError(() => new Error('boom')));
    await render(row({ has_ai_summary: true }));

    await click('meetings-home-row-summary');
    await click('meetings-home-row-summary');

    expect(openSummary).not.toHaveBeenCalled();
    expect(toastShow.mock.calls.map(([config]) => config.description)).toEqual([
      "This summary isn't available yet.",
      "We couldn't load this summary. Please try again.",
    ]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it('offers the organizer a delete for the recording and AI summary, and records the deletion', async () => {
    await render(row({ organizer: true, has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: true, ai_summary_uid: 'synthetic-summary' }));

    const [summaryMore, recordingMore] = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="ui-split-button-chevron"]')) as HTMLButtonElement[];
    recordingMore.click();
    await fixture.whenStable();
    (document.querySelector('[data-testid="meetings-home-row-recording-delete"]') as HTMLElement).click();
    expect(deleteArtifact).toHaveBeenCalledWith('synthetic-past-key', 'recording', 'synthetic-summary', expect.any(Function));
    expect(applyArtifactDeleted).toHaveBeenCalledWith('synthetic-past-key', 'recording');

    summaryMore.click();
    await fixture.whenStable();
    (document.querySelector('[data-testid="meetings-home-row-summary-delete"]') as HTMLElement).click();
    expect(deleteArtifact).toHaveBeenCalledWith('synthetic-past-key', 'summary', 'synthetic-summary', expect.any(Function));
  });

  it.each([true, false])('keeps a deleted recording as a disabled, struck-through button with no menu, organizer: %s', async (organizer) => {
    deletedArtifacts.set(new Map([['synthetic-past-key', new Set<PastMeetingArtifactKind>(['recording'])]]));
    await render(row({ organizer, recording_deleted: true }));

    const deleted = query('meetings-home-row-recording-deleted');
    expect(deleted?.getAttribute('aria-label')).toBe('Recording deleted by meeting organizer');
    expect(deleted?.getAttribute('tabindex')).toBe('0');
    const tooltip = fixture.debugElement.query(By.css('[data-testid="meetings-home-row-recording-deleted"]')).injector.get(UiTooltipDirective);
    expect(tooltip.noWrap()).toBe(true);
    expect(deleted?.querySelector('button')?.disabled).toBe(true);
    expect(deleted?.querySelector('.line-through')?.textContent).toBe('Recording');
    // Restore lives in the row's options menu.
    expect(query('ui-split-button-chevron')).toBeNull();
  });

  it("shows a restored recording's link from the store while the feed row has none", async () => {
    restoredRecordingUrl.mockReturnValue(SHARE_URL);
    await render(row({ organizer: false, has_recording: true }));

    expect(query('meetings-home-row-recording')).not.toBeNull();
  });

  it('keeps a disabled Recording button while a restored recording waits for its link', async () => {
    isRecordingLinkPending.mockReturnValue(true);
    await render(row({ has_recording: true }));

    const pending = query('meetings-home-row-recording-pending');
    expect(pending?.getAttribute('aria-label')).toContain('Restored');
    expect(query('meetings-home-row-recording')).toBeNull();
    expect(query('meetings-home-row-recording-deleted')).toBeNull();
  });

  it('gives an invitee no delete option', async () => {
    await render(row({ has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: true, ai_summary_uid: 'synthetic-summary' }));

    query('ui-split-button-chevron')?.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();

    expect(document.querySelector('[data-testid="meetings-home-row-recording-copy"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="meetings-home-row-recording-delete"]')).toBeNull();
    expect(query('meetings-home-row-summary')?.tagName.toLowerCase()).toBe('lfx-ui-button');
  });

  it('keeps a deleted AI summary as a disabled, struck-through button beside the deleted recording', async () => {
    deletedArtifacts.set(new Map([['synthetic-past-key', new Set<PastMeetingArtifactKind>(['summary', 'recording'])]]));
    await render(row({ organizer: true, has_recording: true, recording_share_url: SHARE_URL, has_ai_summary: true, ai_summary_uid: 'synthetic-summary' }));

    expect(query('meetings-home-row-recording')).toBeNull();
    expect(query('meetings-home-row-summary')).toBeNull();
    expect(query('meetings-home-row-recording-deleted')).not.toBeNull();
    const deleted = query('meetings-home-row-summary-deleted');
    expect(deleted?.getAttribute('aria-label')).toBe('AI summary deleted by meeting organizer');
    expect(deleted?.querySelector('button')?.disabled).toBe(true);
    expect(deleted?.querySelector('.line-through')?.textContent).toBe('AI Summary');
  });
});
