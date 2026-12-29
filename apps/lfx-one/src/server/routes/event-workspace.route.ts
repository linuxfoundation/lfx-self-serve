// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NextFunction, Request, Response, Router } from 'express';

import { EventCompanyCodesController } from '../controllers/event-company-codes.controller';
import { EventWorkspaceController } from '../controllers/event-workspace.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { requireDashboardAccess } from '../middleware/require-dashboard-access.middleware';

const router = Router();
const controller = new EventWorkspaceController();
const companyCodes = new EventCompanyCodesController();

// Foundation lens event workspace (#6720). One guard, the one Health Metrics uses: an executive director of the
// foundation in the path, or LF staff. The guard is per route (not `router.use`) because the path param it reads
// is only populated once the route matches.
router.get('/:foundationSlug/events/:eventId/workspace', requireDashboardAccess, (req, res, next) => controller.getWorkspace(req, res, next));

// Company codes (#7720): the `event-company-codes` flag first (404 without it), then the workspace's own guard. The
// event service refuses impersonated sessions on reads too, so both verbs block them. Who may issue is its answer.
//
// On a POST the guard reads the foundation from the body, not the path, so the path's is put there first: otherwise a
// director of another foundation, or a body with no slug, would pass.
function scopeToPathFoundation(req: Request, _res: Response, next: NextFunction): void {
  req.body = { ...req.body, foundationSlug: req.params['foundationSlug'] };
  next();
}

const companyCodesGuards = [companyCodes.requireOffered.bind(companyCodes), scopeToPathFoundation, requireDashboardAccess, blockDuringImpersonation];

router.get('/:foundationSlug/events/:eventId/company-codes', ...companyCodesGuards, (req, res, next) => companyCodes.list(req, res, next));
router.post('/:foundationSlug/events/:eventId/company-codes', ...companyCodesGuards, (req, res, next) => companyCodes.create(req, res, next));
router.post('/:foundationSlug/events/:eventId/company-codes/:codeUid/capacity', ...companyCodesGuards, (req, res, next) =>
  companyCodes.addUses(req, res, next)
);
router.post('/:foundationSlug/events/:eventId/company-codes/:codeUid/expiry', ...companyCodesGuards, (req, res, next) =>
  companyCodes.extendExpiry(req, res, next)
);

export default router;
