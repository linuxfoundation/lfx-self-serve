// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { CommitteeActivityController } from '../controllers/committee-activity.controller';
import { CommitteeController } from '../controllers/committee.controller';
import { CommitteeEngagementController } from '../controllers/committee-engagement.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import {
  committeeInviteAccountReconcileRateLimiter,
  committeeMemberAccountLookupRateLimiter,
  committeeMemberNameLookupRateLimiter,
} from '../middleware/rate-limit.middleware';
import { uploadBodyParser } from '../middleware/upload-body.middleware';

const router = Router();

const committeeController = new CommitteeController();
const committeeEngagementController = new CommitteeEngagementController();
const committeeActivityController = new CommitteeActivityController();

// Committee CRUD routes - using new controller pattern
router.get('/', (req, res, next) => committeeController.getCommittees(req, res, next));
router.get('/count', (req, res, next) => committeeController.getCommitteesCount(req, res, next));
router.get('/engagement-stats', (req, res, next) => committeeController.getGroupsEngagementStats(req, res, next));
router.get('/my-committees', (req, res, next) => committeeController.getMyCommittees(req, res, next));
router.get('/my-committee-uids', (req, res, next) => committeeController.getMyCommitteeUids(req, res, next));
// Must be before /:id so Express does not parse "my-applications" as an ID parameter.
router.get('/my-applications', (req, res, next) => committeeController.getMyApplications(req, res, next));
router.get('/:id', (req, res, next) => committeeController.getCommitteeById(req, res, next));
router.post('/', (req, res, next) => committeeController.createCommittee(req, res, next));
router.put('/:id', (req, res, next) => committeeController.updateCommittee(req, res, next));
router.delete('/:id', (req, res, next) => committeeController.deleteCommittee(req, res, next));

// Committee member routes - now using committee controller
router.get('/:id/members', (req, res, next) => committeeController.getCommitteeMembers(req, res, next));
router.get('/:id/members/:memberId', (req, res, next) => committeeController.getCommitteeMemberById(req, res, next));
router.post('/:id/members', (req, res, next) => committeeController.createCommitteeMember(req, res, next));
router.post('/:id/members/bulk', blockDuringImpersonation, (req, res, next) => committeeController.bulkCreateCommitteeMembers(req, res, next));
// Names for a pasted email list (#7154): refused while impersonating, throttled per user, writer-gated in the
// controller; the addresses travel in the POST body so they stay out of URLs and access logs.
router.post('/:id/members/name-lookup', blockDuringImpersonation, committeeMemberNameLookupRateLimiter, (req, res, next) =>
  committeeController.lookupCommitteeMemberNames(req, res, next)
);
// Exact-email LF account lookup for the Add Member dialog (#7229): writer-gated in the controller,
// throttled per user here; the email travels in the POST body so it stays out of URLs and access logs.
router.post('/:id/members/account-lookup', committeeMemberAccountLookupRateLimiter, (req, res, next) =>
  committeeController.lookupCommitteeMemberAccount(req, res, next)
);
router.put('/:id/members/:memberId', (req, res, next) => committeeController.updateCommitteeMember(req, res, next));
router.delete('/:id/members/:memberId', (req, res, next) => committeeController.deleteCommitteeMember(req, res, next));

// ── Member engagement/attendance rollup (LFXV2-1705) ──────────────────────────
router.get('/:uid/engagement', (req, res, next) => committeeEngagementController.getEngagement(req, res, next));

// ── Activity feed aggregation (LFXV2-1707) ────────────────────────────────────
router.get('/:uid/activity', (req, res, next) => committeeActivityController.getActivity(req, res, next));

// ── Invite routes (invite-by-email add-member) ───────────────────────────────
router.get('/:id/invites', (req, res, next) => committeeController.getCommitteeInvites(req, res, next));
router.post('/:id/invites', (req, res, next) => committeeController.createCommitteeInvite(req, res, next));
// Revokes pending invites for the same LF account after a direct add (#7277): writer-gated in the controller,
// throttled per user here because one call fans out to several directory lookups. Registered before the
// /:id/invites/:inviteId routes.
router.post('/:id/invites/account-reconcile', committeeInviteAccountReconcileRateLimiter, (req, res, next) =>
  committeeController.reconcileCommitteeInviteAccounts(req, res, next)
);
router.delete('/:id/invites/:inviteId', (req, res, next) => committeeController.revokeCommitteeInvite(req, res, next));
router.post('/:id/invites/:inviteId/accept', (req, res, next) => committeeController.acceptCommitteeInvite(req, res, next));
router.post('/:id/invites/:inviteId/decline', (req, res, next) => committeeController.declineCommitteeInvite(req, res, next));

// ── Sub-groups route ───────────────────────────────────────────────────────
router.get('/:id/children', (req, res, next) => committeeController.getCommitteeChildren(req, res, next));

// ── Document routes (folders + links + file uploads) ─────────────────────
router.get('/:id/documents', (req, res, next) => committeeController.getCommitteeDocuments(req, res, next));
router.post('/:id/documents', (req, res, next) => committeeController.createCommitteeDocument(req, res, next));
// Upload a file document — receives raw binary, BFF forwards multipart/form-data to upstream
router.post('/:id/documents/upload', uploadBodyParser, (req, res, next) => committeeController.uploadCommitteeDocument(req, res, next));
// Stream a committee document file binary back to the browser with Content-Disposition.
router.get('/:id/documents/:documentId/download', (req, res, next) => committeeController.downloadCommitteeDocument(req, res, next));
router.patch('/:id/documents/:documentId', (req, res, next) => committeeController.updateCommitteeDocument(req, res, next));
router.delete('/:id/documents/:documentId', (req, res, next) => committeeController.deleteCommitteeDocument(req, res, next));

// ── Join / Leave / Application routes ────────────────────────────────────────
router.post('/:id/join', (req, res, next) => committeeController.joinCommittee(req, res, next));
router.delete('/:id/leave', (req, res, next) => committeeController.leaveCommittee(req, res, next));
router.post('/:id/applications', (req, res, next) => committeeController.submitApplication(req, res, next));
router.get('/:id/applications', (req, res, next) => committeeController.getCommitteeApplications(req, res, next));
router.get('/:id/my-applications', (req, res, next) => committeeController.getMyApplication(req, res, next));
router.post('/:id/applications/:applicationId/approve', (req, res, next) => committeeController.approveApplication(req, res, next));
router.post('/:id/applications/:applicationId/reject', (req, res, next) => committeeController.rejectApplication(req, res, next));
router.post('/:id/applications/:applicationId/withdraw', (req, res, next) => committeeController.withdrawApplication(req, res, next));

export default router;
