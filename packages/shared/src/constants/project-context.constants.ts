// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectRoleCheckOptions } from '../interfaces/project.interface';

/** Cookie storing the user's selected foundation, persisted across refreshes (board-scoped lenses). */
export const SELECTED_FOUNDATION_COOKIE_KEY = 'lfx-selected-foundation';

/** Cookie storing the user's selected project, persisted across refreshes (project-scoped lenses). */
export const SELECTED_PROJECT_COOKIE_KEY = 'lfx-selected-project';

/**
 * The one project lookup every page-load participant shares (#6980): the selected-project guards
 * (via `ProjectRecoveryService`), `writerGuard`, the Formation checklist gate and
 * `ProjectContextService`. Asking for both role checks on one request lets the client cache answer
 * all of them, and the narrower plain, `meetingCoordinator`-only and `auditor`-only lookups too,
 * with a single `GET /api/projects/:slug`. Writers pay nothing extra: the server skips both role
 * checks once `writer` is true, and runs them as one batched access check for everyone else.
 */
export const PROJECT_ACCESS_LOOKUP: ProjectRoleCheckOptions = { meetingCoordinator: true, auditor: true };
