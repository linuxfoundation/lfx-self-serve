// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { ProjectController } from '../controllers/project.controller';
import { ProjectParticipatingOrgsController } from '../controllers/project-participating-orgs.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { requireExecutiveOrLFStaff } from '../middleware/require-dashboard-access.middleware';
import { requireProjectParticipatingOrgsAccess } from '../middleware/require-project-participating-orgs-access.middleware';
import { uploadBodyParser } from '../middleware/upload-body.middleware';

const router = Router();

const projectController = new ProjectController();
const participatingOrgsController = new ProjectParticipatingOrgsController();

// Project CRUD routes - using new controller pattern
router.get('/', (req, res, next) => projectController.getProjects(req, res, next));

router.get('/search', (req, res, next) => projectController.searchProjects(req, res, next));

router.get('/pending-action-surveys', (req, res, next) => projectController.getPendingActionSurveys(req, res, next));

router.get('/writer-summary', (req, res, next) => projectController.getWriterSummary(req, res, next));

router.get('/slugs', (req, res, next) => projectController.getProjectSlugs(req, res, next));

router.get('/:slug', (req, res, next) => projectController.getProjectBySlug(req, res, next));

// ── Project Lens → Participating Organizations (#2091), executive director / LF staff + project#viewer gated ──
router.get('/:slug/participating-orgs/summary', requireExecutiveOrLFStaff, requireProjectParticipatingOrgsAccess, (req, res, next) =>
  participatingOrgsController.getSummary(req, res, next)
);
router.get('/:slug/participating-orgs/export', requireExecutiveOrLFStaff, requireProjectParticipatingOrgsAccess, (req, res, next) =>
  participatingOrgsController.export(req, res, next)
);
router.get('/:slug/participating-orgs/org-lens-links', requireExecutiveOrLFStaff, requireProjectParticipatingOrgsAccess, (req, res, next) =>
  participatingOrgsController.getOrgLensLinks(req, res, next)
);
router.get('/:slug/participating-orgs', requireExecutiveOrLFStaff, requireProjectParticipatingOrgsAccess, (req, res, next) =>
  participatingOrgsController.getList(req, res, next)
);

// Every write below is refused while impersonating (#7869): it would be attributed to the person being viewed.
router.get('/:uid/permissions', (req, res, next) => projectController.getProjectPermissions(req, res, next));

router.post('/:uid/permissions', blockDuringImpersonation, (req, res, next) => projectController.addUserToProjectPermissions(req, res, next));

router.put('/:uid/permissions/:username', blockDuringImpersonation, (req, res, next) => projectController.updateUserPermissionRole(req, res, next));

router.delete('/:uid/permissions/:username', blockDuringImpersonation, (req, res, next) => projectController.removeUserFromProjectPermissions(req, res, next));

router.put('/:uid/staff', blockDuringImpersonation, (req, res, next) => projectController.updateProjectStaff(req, res, next));

router.put('/:uid/formation-record', blockDuringImpersonation, (req, res, next) => projectController.updateFormationRecord(req, res, next));

router.get('/:uid/sfid', (req, res, next) => projectController.getProjectSfid(req, res, next));

// ── Document routes (folders + links + file uploads) ─────────────────────
router.get('/:uid/documents', (req, res, next) => projectController.getProjectDocuments(req, res, next));
router.post('/:uid/documents', blockDuringImpersonation, (req, res, next) => projectController.createProjectDocument(req, res, next));
// Upload a file document — receives raw binary, BFF forwards multipart/form-data to upstream
router.post('/:uid/documents/upload', blockDuringImpersonation, uploadBodyParser, (req, res, next) => projectController.uploadProjectDocument(req, res, next));
// Stream a project document file binary back to the browser with Content-Disposition.
router.get('/:uid/documents/:documentId/download', (req, res, next) => projectController.downloadProjectDocument(req, res, next));
router.patch('/:uid/documents/:documentId', blockDuringImpersonation, (req, res, next) => projectController.updateProjectDocument(req, res, next));
router.delete('/:uid/documents/:documentId', blockDuringImpersonation, (req, res, next) => projectController.deleteProjectDocument(req, res, next));

export default router;
