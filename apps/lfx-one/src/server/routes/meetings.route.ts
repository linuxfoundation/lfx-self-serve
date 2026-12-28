// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { MeetingController } from '../controllers/meeting.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import {
  aiRateLimiter,
  meetingInviteResendRateLimiter,
  meetingMessageRateLimiter,
  meetingMessageTestRateLimiter,
  selfResendInviteRateLimiter,
} from '../middleware/rate-limit.middleware';
import { uploadBodyParser } from '../middleware/upload-body.middleware';

const router = Router();

const meetingController = new MeetingController();

// GET /meetings - get all meetings
router.get('/', (req, res, next) => meetingController.getMeetings(req, res, next));

// GET /meetings/count - get meetings count
router.get('/count', (req, res, next) => meetingController.getMeetingsCount(req, res, next));

// Guest response counts of the meetings a meetings home shows (before '/:uid').
router.get('/rsvp-summaries', (req, res, next) => meetingController.getMeetingRsvpSummaries(req, res, next));

// Roll-up filter options for a foundation or parent project's meetings list (before '/:uid').
router.get('/rollup-filters', (req, res, next) => meetingController.getRollupFilterOptions(req, res, next));

// The user's saved roll-up project selection per root (before '/:uid'); writes blocked during impersonation.
router.get('/rollup-projects', (req, res, next) => meetingController.getRollupProjectsPreference(req, res, next));
router.put('/rollup-projects', blockDuringImpersonation, (req, res, next) => meetingController.saveRollupProjectsPreference(req, res, next));

// GET /meetings/:uid - get a single meeting
router.get('/:uid', (req, res, next) => meetingController.getMeetingById(req, res, next));

// POST /meetings - create a new meeting
router.post('/', (req, res, next) => meetingController.createMeeting(req, res, next));

// PUT /meetings/:uid - update a meeting
router.put('/:uid', (req, res, next) => meetingController.updateMeeting(req, res, next));

// DELETE /meetings/:uid - delete a meeting
router.delete('/:uid', (req, res, next) => meetingController.deleteMeeting(req, res, next));

// DELETE /meetings/:uid/occurrences/:occurrenceId - cancel a meeting occurrence
router.delete('/:uid/occurrences/:occurrenceId', (req, res, next) => meetingController.cancelOccurrence(req, res, next));

// DELETE /meetings/:uid/occurrences/:occurrenceId/following - cancel an occurrence and every later one, keeping earlier dates
router.delete('/:uid/occurrences/:occurrenceId/following', (req, res, next) => meetingController.cancelFollowingOccurrences(req, res, next));

// PUT /meetings/:uid/occurrences/:occurrenceId - reschedule a single meeting occurrence
router.put('/:uid/occurrences/:occurrenceId', (req, res, next) => meetingController.updateOccurrence(req, res, next));

// Registrant routes
router.get('/:uid/registrants', (req, res, next) => meetingController.getMeetingRegistrants(req, res, next));

// GET /meetings/:uid/my-meeting-registrants - get registrants if user is a registrant or organizer (access-controlled)
router.get('/:uid/my-meeting-registrants', (req, res, next) => meetingController.getMyMeetingRegistrants(req, res, next));

// POST /meetings/:uid/registrants - add registrants (handles single or multiple)
router.post('/:uid/registrants', (req, res, next) => meetingController.addMeetingRegistrants(req, res, next));

// PUT /meetings/:uid/registrants - update registrants (handles single or multiple)
router.put('/:uid/registrants', (req, res, next) => meetingController.updateMeetingRegistrants(req, res, next));

// DELETE /meetings/:uid/registrants/self - remove the authenticated user as a registrant
router.delete('/:uid/registrants/self', (req, res, next) => meetingController.removeMyMeetingRegistration(req, res, next));

// POST /meetings/:uid/registrants/self/resend - resend the invitation to the authenticated user's own registrant record.
// Must stay above the `:registrantId/resend` route below, which would otherwise match `self` as a registrant ID.
// Every call emails the caller, so it carries a per-user limiter on top of the global /api one.
router.post('/:uid/registrants/self/resend', selfResendInviteRateLimiter, (req, res, next) => meetingController.resendMyMeetingInvitation(req, res, next));

// POST /meetings/:uid/registrants/resend - an organizer resends the invitation to the guests the body's audience selects (#6840).
// Three segments, so it never matches the four-segment `:registrantId/resend` route below; kept above it for readability.
// Re-emails every selected guest under the caller's identity, so like messages it is blocked during impersonation.
router.post('/:uid/registrants/resend', blockDuringImpersonation, meetingInviteResendRateLimiter, (req, res, next) =>
  meetingController.resendMeetingInvites(req, res, next)
);

// DELETE /meetings/:uid/registrants - delete registrants (handles single or multiple)
router.delete('/:uid/registrants', (req, res, next) => meetingController.deleteMeetingRegistrants(req, res, next));

// POST /meetings/:uid/registrants/:registrantId/resend - resend invitation to specific registrant
router.post('/:uid/registrants/:registrantId/resend', (req, res, next) => meetingController.resendMeetingInvitation(req, res, next));

// RSVP routes
router.post('/:uid/rsvp', (req, res, next) => meetingController.createMeetingRsvp(req, res, next));
router.get('/:uid/rsvp', (req, res, next) => meetingController.getMeetingRsvps(req, res, next));
router.get('/:uid/rsvp/me', (req, res, next) => meetingController.getMeetingRsvpForCurrentUser(req, res, next));

// POST /meetings/:uid/messages - an organizer emails the meeting's guests, or with `test` one copy to themselves (#6840).
// Sent in the organizer's name, so it is blocked during impersonation; per-user limiters cap real and test sends separately.
router.post('/:uid/messages', blockDuringImpersonation, meetingMessageRateLimiter, meetingMessageTestRateLimiter, (req, res, next) =>
  meetingController.sendMeetingMessage(req, res, next)
);

// Meeting attachment routes
router.get('/:uid/attachments', (req, res, next) => meetingController.getMeetingAttachments(req, res, next));

// Files emailed to a governing board's mailing lists for one occurrence (read-only)
router.get('/:uid/mailing-list-materials', (req, res, next) => meetingController.getMeetingMailingListMaterials(req, res, next));

router.post('/:uid/attachments', (req, res, next) => meetingController.createMeetingAttachment(req, res, next));

// Upload a file attachment: presigns internally then streams directly to S3 (server-side upload)
router.post('/:uid/attachments/upload', uploadBodyParser, (req, res, next) => meetingController.uploadMeetingAttachment(req, res, next));

router.post('/:uid/attachments/presign', (req, res, next) => meetingController.presignMeetingAttachment(req, res, next));

router.get('/:uid/attachments/:attachmentId', (req, res, next) => meetingController.getMeetingAttachment(req, res, next));

router.get('/:uid/attachments/:attachmentId/download', (req, res, next) => meetingController.getMeetingAttachmentDownloadUrl(req, res, next));

router.put('/:uid/attachments/:attachmentId', (req, res, next) => meetingController.updateMeetingAttachment(req, res, next));

router.delete('/:uid/attachments/:attachmentId', (req, res, next) => meetingController.deleteMeetingAttachment(req, res, next));

// AI agenda generation endpoint. The composer's Agenda & Resources section is the only caller in the
// app, but this is an ordinary authenticated route any client holding a session can post to — and
// every call costs a LiteLLM completion, so it carries a per-user AI limiter on top of the global
// /api one. The body's descriptors are all optional because in edit mode the section is reachable
// with no title or type set.
router.post('/generate-agenda', aiRateLimiter, (req, res, next) => meetingController.generateAgenda(req, res, next));

export default router;
