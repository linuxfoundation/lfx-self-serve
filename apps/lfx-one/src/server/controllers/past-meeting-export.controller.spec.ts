// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const PAST_MEETING_UID = 'a0000000-0000-0000-0000-000000000001';

const { meetingSvc, summaryAccessMock, renderPdfMock, renderDocxMock } = vi.hoisted(() => ({
  meetingSvc: {
    getPastMeetingById: vi.fn(),
    getPastMeetingTranscriptContent: vi.fn(),
    getPastMeetingSummary: vi.fn(),
  },
  summaryAccessMock: vi.fn(),
  renderPdfMock: vi.fn(async () => Buffer.from('%PDF')),
  renderDocxMock: vi.fn(async () => Buffer.from('PK')),
}));

// The `@lfx-one/shared/*` path alias isn't wired into the server-side vitest config.
vi.mock('@lfx-one/shared/constants', async (importOriginal) => importOriginal());
vi.mock('@lfx-one/shared/interfaces', async (importOriginal) => importOriginal());
// The utils barrel and meeting.utils pull in Angular, so load the pure modules and stub the VTT parser tested at its source.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/iso-timestamp.utils')),
  ...(await import('../../../../../packages/shared/src/utils/meeting-export-document.utils')),
  ...(await import('../../../../../packages/shared/src/utils/meeting-export.utils')),
  ...(await import('../../../../../packages/shared/src/utils/past-meeting-summary.utils')),
  parseTranscriptVtt: (vtt: string | null | undefined) => (vtt ? [{ timestamp: '00:00:01', speaker: 'Zoë Ñúñez', text: 'Hello' }] : []),
}));
vi.mock('../helpers/meeting-export.helper', () => ({ renderMeetingExportPdf: renderPdfMock, renderMeetingExportDocx: renderDocxMock }));
vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return meetingSvc;
  }),
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: vi.fn(function () {
    return { addPastMeetingSummaryAccessToResources: summaryAccessMock };
  }),
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), debug: vi.fn() },
}));

import { PastMeetingExportController } from './past-meeting-export.controller';

const VTT = 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nZoë Ñúñez: Hello\n';

function buildReq(format: string, authenticated = true): any {
  return {
    params: { uid: PAST_MEETING_UID, format },
    query: { meta: 'Sep 25, 2026 · 3:00 PM · 1h · TSC' },
    path: '/test',
    oidc: { isAuthenticated: () => authenticated },
  };
}

function buildRes(): any {
  return { setHeader: vi.fn(), send: vi.fn() };
}

function buildSummary(overrides: Record<string, unknown> = {}): any {
  return { uid: 'sum-1', approved: false, requires_approval: true, summary_data: { content: '## Decisions\n- Ship it', edited_content: '' }, ...overrides };
}

describe('PastMeetingExportController with MeetingExportService', () => {
  let controller: PastMeetingExportController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PastMeetingExportController();
    meetingSvc.getPastMeetingById.mockResolvedValue({
      title: 'TSC Weekly Sync',
      scheduled_start_time: '2026-09-25T15:00:00Z',
      // 15:00 UTC is already the 26th in Tokyo, so the file name follows the meeting's zone, not the runner's.
      timezone: 'Asia/Tokyo',
      meeting_and_occurrence_id: PAST_MEETING_UID,
    });
  });

  it('streams the transcript PDF with the cue lines, title, meta and attachment name', async () => {
    meetingSvc.getPastMeetingTranscriptContent.mockResolvedValue({ content: VTT });
    const res = buildRes();
    const next = vi.fn();

    await controller.exportTranscript(buildReq('pdf'), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(renderPdfMock).toHaveBeenCalledWith({
      title: 'TSC Weekly Sync — Transcript',
      meta: 'Sep 25, 2026 · 3:00 PM · 1h · TSC',
      blocks: [{ type: 'paragraph', text: '[00:00:01] Zoë Ñúñez: Hello' }],
    });
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="2026-09-26_tsc-weekly-sync_transcript.pdf"'));
    expect(res.send).toHaveBeenCalledWith(Buffer.from('%PDF'));
  });

  it('rejects an unsupported format before reading any content', async () => {
    const next = vi.fn();

    await controller.exportTranscript(buildReq('txt'), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(meetingSvc.getPastMeetingById).not.toHaveBeenCalled();
  });

  it('answers 404 when the viewer cannot read the transcript', async () => {
    // The query service returns nothing to a viewer the artifact visibility setting excludes.
    meetingSvc.getPastMeetingTranscriptContent.mockResolvedValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.exportTranscript(buildReq('docx'), res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
    expect(renderDocxMock).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });

  it('keeps an unapproved summary from a viewer who is not an organizer or host', async () => {
    meetingSvc.getPastMeetingSummary.mockResolvedValue(buildSummary());
    summaryAccessMock.mockResolvedValue([{ organizer: false, can_review_summary: false }]);
    const res = buildRes();
    const next = vi.fn();

    await controller.exportSummary(buildReq('pdf'), res, next);

    expect(summaryAccessMock).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ id: PAST_MEETING_UID })]);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
    expect(renderPdfMock).not.toHaveBeenCalled();
  });

  it('fails closed when the access check errors or the viewer is anonymous', async () => {
    meetingSvc.getPastMeetingSummary.mockResolvedValue(buildSummary());
    summaryAccessMock.mockRejectedValue(new Error('upstream down'));
    const next = vi.fn();

    await controller.exportSummary(buildReq('pdf'), buildRes(), next);
    await controller.exportSummary(buildReq('pdf', false), buildRes(), next);

    expect(next).toHaveBeenNthCalledWith(1, expect.objectContaining({ statusCode: 404 }));
    expect(next).toHaveBeenNthCalledWith(2, expect.objectContaining({ statusCode: 404 }));
    expect(summaryAccessMock).toHaveBeenCalledTimes(1);
    expect(renderPdfMock).not.toHaveBeenCalled();
  });

  it('gives an organizer the unapproved summary as DOCX, edited text first', async () => {
    meetingSvc.getPastMeetingSummary.mockResolvedValue(buildSummary({ summary_data: { content: 'old', edited_content: '## Edited\n- **Ship** it' } }));
    summaryAccessMock.mockResolvedValue([{ organizer: true, can_review_summary: true }]);
    const res = buildRes();
    const next = vi.fn();

    await controller.exportSummary(buildReq('docx'), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(renderDocxMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'TSC Weekly Sync — AI Summary',
        blocks: [
          { type: 'heading', text: 'Edited' },
          { type: 'bullet', text: 'Ship it' },
        ],
      })
    );
    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('2026-09-26_tsc-weekly-sync_summary.docx'));
  });

  it('gives a meeting host who can review the summary the unapproved summary', async () => {
    meetingSvc.getPastMeetingSummary.mockResolvedValue(buildSummary());
    summaryAccessMock.mockResolvedValue([{ organizer: false, can_review_summary: true }]);
    const next = vi.fn();

    await controller.exportSummary(buildReq('pdf'), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(renderPdfMock).toHaveBeenCalled();
  });

  it('dates the file from start_time when scheduled_start_time is a Go zero-date', async () => {
    meetingSvc.getPastMeetingById.mockResolvedValue({
      title: 'TSC Weekly Sync',
      scheduled_start_time: '0001-01-01T00:00:00Z',
      start_time: '2026-09-25T15:00:00Z',
      timezone: 'UTC',
    });
    meetingSvc.getPastMeetingTranscriptContent.mockResolvedValue({ content: VTT });
    const res = buildRes();

    await controller.exportTranscript(buildReq('pdf'), res, vi.fn());

    expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="2026-09-25_tsc-weekly-sync_transcript.pdf"'));
  });

  it('gives any viewer an approved summary without an access check', async () => {
    meetingSvc.getPastMeetingSummary.mockResolvedValue(buildSummary({ approved: true }));
    const next = vi.fn();

    await controller.exportSummary(buildReq('pdf'), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(summaryAccessMock).not.toHaveBeenCalled();
    expect(renderPdfMock).toHaveBeenCalled();
  });
});
