// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { ProjectClasController } from '../controllers/project-clas.controller';
import { blockProjectClaWritesDuringImpersonation, requireProjectClaGroup, requireProjectClaScope } from '../middleware/require-project-cla-scope.middleware';

// Project Lens EasyCLA (#6709), mounted at `/api/projects/:projectUid/easycla`. Order matters: the impersonation
// block refuses a change before any lookup, then the scope resolves the Salesforce project id every route needs.
// Routes that name a CLA Group add `requireProjectClaGroup`. No feature-flag gate here: the menu and access task
// (#6710) owns `project-lens-cla-m4-enabled`, and EasyCLA authorizes every call against the caller's v1 roles.
const router = Router({ mergeParams: true });
const projectClasController = new ProjectClasController();

router.use(blockProjectClaWritesDuringImpersonation);
router.use(requireProjectClaScope);

router.get('/cla-groups', (req, res, next) => projectClasController.listClaGroups(req, res, next));
router.get('/cla-groups/:claGroupId', requireProjectClaGroup, (req, res) => projectClasController.getClaGroup(req, res));

export default router;
