// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { MailingListController } from '../controllers/mailing-list.controller';
import { auditImpersonatedWrite } from '../middleware/impersonation-readonly.middleware';

const router = Router();

const mailingListController = new MailingListController();

// Groups.io Service routes
router.get('/services', (req, res, next) => mailingListController.getServices(req, res, next));
router.get('/services/count', (req, res, next) => mailingListController.getServicesCount(req, res, next));
router.get('/services/inherited', (req, res, next) => mailingListController.getInheritedServices(req, res, next));
router.get('/services/:id', (req, res, next) => mailingListController.getServiceById(req, res, next));
router.post('/services', auditImpersonatedWrite, (req, res, next) => mailingListController.createService(req, res, next));
router.put('/services/:id', auditImpersonatedWrite, (req, res, next) => mailingListController.updateService(req, res, next));
router.delete('/services/:id', auditImpersonatedWrite, (req, res, next) => mailingListController.deleteService(req, res, next));

// Mailing List routes
router.get('/', (req, res, next) => mailingListController.getMailingLists(req, res, next));
router.get('/count', (req, res, next) => mailingListController.getMailingListsCount(req, res, next));
router.get('/my-mailing-lists', (req, res, next) => mailingListController.getMyMailingLists(req, res, next));
router.get('/:id', (req, res, next) => mailingListController.getMailingListById(req, res, next));
router.post('/', auditImpersonatedWrite, (req, res, next) => mailingListController.createMailingList(req, res, next));
router.put('/:id', auditImpersonatedWrite, (req, res, next) => mailingListController.updateMailingList(req, res, next));
router.delete('/:id', auditImpersonatedWrite, (req, res, next) => mailingListController.deleteMailingList(req, res, next));

// Committee ↔ Mailing List Sync routes
router.get('/:id/sync-diff', (req, res, next) => mailingListController.getSyncDiff(req, res, next));
router.post('/:id/sync-apply', auditImpersonatedWrite, (req, res, next) => mailingListController.applySyncDiff(req, res, next));
router.post('/:id/sync-diff/start', (req, res, next) => mailingListController.startSyncDiff(req, res, next));
router.get('/:id/sync-diff/:jobId/status', (req, res, next) => mailingListController.getSyncDiffStatus(req, res, next));
router.post('/:id/sync-apply/start', auditImpersonatedWrite, (req, res, next) => mailingListController.startSyncApply(req, res, next));
router.get('/:id/sync-apply/:jobId/status', (req, res, next) => mailingListController.getSyncApplyStatus(req, res, next));

// Mailing list documents (artifacts) — rename sets an LFX display name, delete is a soft delete; Groups.io is never changed
router.get('/:id/artifacts', (req, res, next) => mailingListController.getArtifacts(req, res, next));
router.put('/:id/artifacts/:artifactId', auditImpersonatedWrite, (req, res, next) => mailingListController.updateArtifact(req, res, next));
router.delete('/:id/artifacts/:artifactId', auditImpersonatedWrite, (req, res, next) => mailingListController.deleteArtifact(req, res, next));

// Mailing List Member routes
router.get('/:id/members', (req, res, next) => mailingListController.getMembers(req, res, next));
router.get('/:id/members/count', (req, res, next) => mailingListController.getMembersCount(req, res, next));
router.get('/:id/members/:memberId', (req, res, next) => mailingListController.getMemberById(req, res, next));
// Member mutations include a self-service path keyed off the caller's own identity (see
// assertMemberWriteAccess in mailing-list.service.ts), which during impersonation acts on the
// target's membership. They are allowed for LF staff and audited.
router.post('/:id/members', auditImpersonatedWrite, (req, res, next) => mailingListController.createMember(req, res, next));
router.put('/:id/members/:memberId', auditImpersonatedWrite, (req, res, next) => mailingListController.updateMember(req, res, next));
router.delete('/:id/members/:memberId', auditImpersonatedWrite, (req, res, next) => mailingListController.deleteMember(req, res, next));

export default router;
