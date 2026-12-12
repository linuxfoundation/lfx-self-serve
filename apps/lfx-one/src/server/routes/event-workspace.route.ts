// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { EventWorkspaceController } from '../controllers/event-workspace.controller';
import { requireDashboardAccess } from '../middleware/require-dashboard-access.middleware';

const router = Router();
const controller = new EventWorkspaceController();

// Foundation lens event workspace (#6720). One guard, the one Health Metrics uses: an executive director of the
// foundation in the path, or LF staff. The guard is per route (not `router.use`) because the path param it reads
// is only populated once the route matches.
router.get('/:foundationSlug/events/:eventId/workspace', requireDashboardAccess, (req, res, next) => controller.getWorkspace(req, res, next));

export default router;
