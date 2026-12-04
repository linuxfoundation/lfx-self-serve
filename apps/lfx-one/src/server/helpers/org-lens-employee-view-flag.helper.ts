// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';

import { isServerFeatureEnabled, ServerFeatureFlag } from './server-feature-flag.helper';

/**
 * Whether the Company Lens all employee view (epic #5845) is open for THIS request. Every place that opens the
 * view asks here, so the rollout has one definition:
 *
 * - `LFX_ORG_LENS_EMPLOYEE_VIEW_ENABLED` on: open for every caller who qualifies under the view's own rules.
 * - Off: closed, a complete no-op.
 */
// The request is kept in the signature so every call site stays per-request, should a per-request rule return.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function isOrgLensEmployeeViewEnabled(_req: Request): boolean {
  return isServerFeatureEnabled(ServerFeatureFlag.OrgLensEmployeeView);
}
