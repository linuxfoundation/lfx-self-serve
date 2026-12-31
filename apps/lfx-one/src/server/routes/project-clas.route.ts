// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { ProjectClasController } from '../controllers/project-clas.controller';
import {
  blockProjectClaWritesDuringImpersonation,
  requireIclaInvalidationReason,
  requireProjectClaActivityLfStaff,
  requireFreshProjectClaGroup,
  requireProjectClaFlag,
  requireProjectClaGroup,
  requireProjectClaGroupCreateLfStaff,
  requireProjectClaLfStaff,
  requireProjectClaScope,
} from '../middleware/require-project-cla-scope.middleware';

const router = Router({ mergeParams: true });
const projectClasController = new ProjectClasController();

router.use(requireProjectClaFlag);
router.use(blockProjectClaWritesDuringImpersonation);
router.use(requireProjectClaScope);

router.get('/access', (req, res, next) => projectClasController.getAccess(req, res, next));
router.get('/cla-groups', (req, res, next) => projectClasController.listClaGroups(req, res, next));
router.get('/cla-groups/:claGroupId', requireFreshProjectClaGroup, (req, res, next) => projectClasController.getClaGroup(req, res, next));
router.post('/cla-groups', requireProjectClaGroupCreateLfStaff, (req, res, next) => projectClasController.createClaGroup(req, res, next));
router.put('/cla-groups/:claGroupId', requireProjectClaGroup, (req, res, next) => projectClasController.updateClaGroup(req, res, next));
router.get('/cla-groups/:claGroupId/projects', requireFreshProjectClaGroup, (req, res, next) => projectClasController.listClaGroupProjects(req, res, next));
router.put('/cla-groups/:claGroupId/projects/:targetProjectUid', requireFreshProjectClaGroup, (req, res, next) =>
  projectClasController.enrollClaGroupProject(req, res, next)
);
router.delete('/cla-groups/:claGroupId/projects/:targetProjectUid', requireFreshProjectClaGroup, (req, res, next) =>
  projectClasController.unenrollClaGroupProject(req, res, next)
);
router.put('/cla-groups/:claGroupId/template', requireFreshProjectClaGroup, (req, res, next) => projectClasController.updateClaGroupTemplate(req, res, next));
router.get('/cla-group-wizard', requireProjectClaGroupCreateLfStaff, (req, res, next) => projectClasController.getClaGroupWizard(req, res, next));
router.get('/cla-group-wizard/name-check', requireProjectClaGroupCreateLfStaff, (req, res, next) => projectClasController.checkClaGroupName(req, res, next));
router.post('/cla-group-wizard/previews/:claType', requireProjectClaGroupCreateLfStaff, (req, res, next) =>
  projectClasController.getClaGroupTemplatePreview(req, res, next)
);
router.get('/activity', (req, res, next) => projectClasController.listProjectActivity(req, res, next));
router.get('/activity/csv', requireProjectClaActivityLfStaff, (req, res, next) => projectClasController.getProjectActivityCsv(req, res, next));
router.get('/cla-groups/:claGroupId/activity', requireProjectClaGroup, (req, res, next) => projectClasController.listClaGroupActivity(req, res, next));
router.get('/cla-groups/:claGroupId/activity/csv', requireProjectClaActivityLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getClaGroupActivityCsv(req, res, next)
);
router.get('/github/organizations', (req, res, next) => projectClasController.listGithubOrganizations(req, res, next));
router.post('/github/organizations', (req, res, next) => projectClasController.addGithubOrganization(req, res, next));
router.delete('/github/organizations/:organizationName', (req, res, next) => projectClasController.disassociateGithubOrganization(req, res, next));
router.delete('/github/repositories/:repositoryId', (req, res, next) => projectClasController.unenforceGithubRepository(req, res, next));
router.post('/cla-groups/:claGroupId/github/repositories', requireProjectClaGroup, (req, res, next) =>
  projectClasController.enforceGithubRepositories(req, res, next)
);
router.put('/cla-groups/:claGroupId/github/organizations/:organizationName/config', requireProjectClaGroup, (req, res, next) =>
  projectClasController.updateGithubOrganizationConfig(req, res, next)
);
router.get('/gitlab/groups', (req, res, next) => projectClasController.listGitlabGroups(req, res, next));
router.post('/gitlab/groups', (req, res, next) => projectClasController.addGitlabGroup(req, res, next));
router.delete('/gitlab/groups', (req, res, next) => projectClasController.disassociateGitlabGroup(req, res, next));
router.put('/cla-groups/:claGroupId/gitlab/groups/:groupId/config', requireProjectClaGroup, (req, res, next) =>
  projectClasController.updateGitlabGroupConfig(req, res, next)
);
router.put('/cla-groups/:claGroupId/gitlab/repositories', requireProjectClaGroup, (req, res, next) =>
  projectClasController.setGitlabRepositoriesEnforced(req, res, next)
);
router.get('/cla-groups/:claGroupId/gerrit/instances', requireProjectClaGroup, (req, res, next) => projectClasController.listGerritInstances(req, res, next));
router.delete('/cla-groups/:claGroupId/gerrit/instances/:gerritId', requireProjectClaGroup, (req, res, next) =>
  projectClasController.unlinkGerritInstance(req, res, next)
);
router.get('/cla-groups/:claGroupId/icla/signatures', requireProjectClaGroup, (req, res, next) => projectClasController.listIclaSignatures(req, res, next));
router.get('/cla-groups/:claGroupId/icla/signatures/:signatureId/document', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getIclaSignedDocument(req, res, next)
);
router.put('/cla-groups/:claGroupId/icla/users/:userId/invalidate', requireIclaInvalidationReason, requireProjectClaGroup, (req, res, next) =>
  projectClasController.invalidateIcla(req, res, next)
);
router.get('/cla-groups/:claGroupId/icla/pdfs', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getIclaSignedPdfs(req, res, next)
);
router.get('/cla-groups/:claGroupId/icla/csv', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getIclaSignaturesCsv(req, res, next)
);
router.get('/cla-groups/:claGroupId/ccla/signatures', requireProjectClaGroup, (req, res, next) => projectClasController.listCclaSignatures(req, res, next));
router.get('/cla-groups/:claGroupId/ccla/signatures/:signatureId/document', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getCclaSignedDocument(req, res, next)
);
router.get('/cla-groups/:claGroupId/ccla/companies/:companyId/contributors', requireProjectClaGroup, (req, res, next) =>
  projectClasController.listCclaContributors(req, res, next)
);
router.get('/cla-groups/:claGroupId/ccla/companies/:companyId/contributors/csv', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getCclaContributorsCsv(req, res, next)
);
router.get('/cla-groups/:claGroupId/ccla/pdfs', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getCclaSignedPdfs(req, res, next)
);
router.get('/cla-groups/:claGroupId/ccla/csv', requireProjectClaLfStaff, requireProjectClaGroup, (req, res, next) =>
  projectClasController.getCclaSignaturesCsv(req, res, next)
);

export default router;
