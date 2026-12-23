// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express from 'express';

import { PastMeetingExportController } from '../controllers/past-meeting-export.controller';
import { PastMeetingController } from '../controllers/past-meeting.controller';
import { meetingExportRateLimiter } from '../middleware/rate-limit.middleware';
import { uploadBodyParser } from '../middleware/upload-body.middleware';

const router = express.Router();
const pastMeetingController = new PastMeetingController();
const pastMeetingExportController = new PastMeetingExportController();

// Past meeting routes
router.get('/', (req, res, next) => pastMeetingController.getPastMeetings(req, res, next));

// GET /past-meetings/count - get past meetings count
router.get('/count', (req, res, next) => pastMeetingController.getPastMeetingsCount(req, res, next));

// Get past meeting participants by UID
router.get('/:uid/participants', (req, res, next) => pastMeetingController.getPastMeetingParticipants(req, res, next));

// Create a past meeting participant
router.post('/:uid/participants', (req, res, next) => pastMeetingController.createPastMeetingParticipant(req, res, next));

// Update a past meeting participant
router.put('/:uid/participants/:participantId', (req, res, next) => pastMeetingController.updatePastMeetingParticipant(req, res, next));

// Delete a past meeting participant
router.delete('/:uid/participants/:participantId', (req, res, next) => pastMeetingController.deletePastMeetingParticipant(req, res, next));

// Manually trigger AI-assisted attendance reconciliation for a past meeting occurrence
router.post('/:uid/reconcile', (req, res, next) => pastMeetingController.reconcilePastMeetingParticipants(req, res, next));

// Get past meeting recording by UID
router.get('/:uid/recording', (req, res, next) => pastMeetingController.getPastMeetingRecording(req, res, next));

// DELETE /past-meetings/:uid/recording - delete a past meeting's recording (organizer only)
router.delete('/:uid/recording', (req, res, next) => pastMeetingController.deletePastMeetingRecording(req, res, next));

// POST /past-meetings/:uid/recording/restore - restore a deleted recording from Zoom's trash (organizer only)
router.post('/:uid/recording/restore', (req, res, next) => pastMeetingController.restorePastMeetingRecording(req, res, next));

// Get past meeting transcript metadata by UID
router.get('/:uid/transcript', (req, res, next) => pastMeetingController.getPastMeetingTranscript(req, res, next));

// DELETE /past-meetings/:uid/transcript - delete a past meeting's transcript (organizer only)
router.delete('/:uid/transcript', (req, res, next) => pastMeetingController.deletePastMeetingTranscript(req, res, next));

// POST /past-meetings/:uid/transcript/restore - restore a deleted transcript from Zoom's trash (organizer only)
router.post('/:uid/transcript/restore', (req, res, next) => pastMeetingController.restorePastMeetingTranscript(req, res, next));

// Get past meeting transcript content (WebVTT) by UID
router.get('/:uid/transcript/content', (req, res, next) => pastMeetingController.getPastMeetingTranscriptContent(req, res, next));

// Download the transcript as a PDF or DOCX file
router.get('/:uid/transcript/export/:format', meetingExportRateLimiter, (req, res, next) => pastMeetingExportController.exportTranscript(req, res, next));

// Get past meeting summary by UID
router.get('/:uid/summary', (req, res, next) => pastMeetingController.getPastMeetingSummary(req, res, next));

// Get one past meeting summary with its ETag, read when someone starts editing it
router.get('/:uid/summary/:summaryUid', (req, res, next) => pastMeetingController.getPastMeetingSummaryRecord(req, res, next));

// Download the summary as a PDF or DOCX file
router.get('/:uid/summary/export/:format', meetingExportRateLimiter, (req, res, next) => pastMeetingExportController.exportSummary(req, res, next));

// Update past meeting summary
router.put('/:uid/summary/:summaryUid', (req, res, next) => pastMeetingController.updatePastMeetingSummary(req, res, next));

// DELETE /past-meetings/:uid/summary/:summaryUid - delete a past meeting's AI summary (organizer only)
router.delete('/:uid/summary/:summaryUid', (req, res, next) => pastMeetingController.deletePastMeetingSummary(req, res, next));

// Past meeting attachment routes
router.get('/:uid/attachments', (req, res, next) => pastMeetingController.getPastMeetingAttachments(req, res, next));

// Files emailed to a governing board's mailing lists for this past meeting (read-only)
router.get('/:uid/mailing-list-materials', (req, res, next) => pastMeetingController.getPastMeetingMailingListMaterials(req, res, next));

router.post('/:uid/attachments', (req, res, next) => pastMeetingController.createPastMeetingAttachment(req, res, next));

router.post('/:uid/attachments/upload', uploadBodyParser, (req, res, next) => pastMeetingController.uploadPastMeetingAttachment(req, res, next));

router.post('/:uid/attachments/presign', (req, res, next) => pastMeetingController.presignPastMeetingAttachment(req, res, next));

router.get('/:uid/attachments/:attachmentId', (req, res, next) => pastMeetingController.getPastMeetingAttachment(req, res, next));

router.get('/:uid/attachments/:attachmentId/download', (req, res, next) => pastMeetingController.getPastMeetingAttachmentDownloadUrl(req, res, next));

router.delete('/:uid/attachments/:attachmentId', (req, res, next) => pastMeetingController.deletePastMeetingAttachment(req, res, next));

// Get a single past meeting by UID (must be after all /:uid/* routes)
router.get('/:uid', (req, res, next) => pastMeetingController.getPastMeetingById(req, res, next));

export default router;
