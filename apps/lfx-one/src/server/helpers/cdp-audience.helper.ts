// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LF_STAFF_TEAM_ID } from '@lfx-one/shared/constants';
import type { AccessCheckRequest, CdpAudienceAnswer } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { AccessCheckService } from '../services/access-check.service';
import { logger } from '../services/logger.service';
import { isImpersonating } from '../utils/auth-helper';

const accessCheck = new AccessCheckService();

/**
 * Is the caller in the CDP company audience? The audience is LF staff only: one strict authorizer check of
 * `team:lf-staff#member`. Never the fail-soft `isStaff` affordance or `checkLFStaff`, and never the global org admins
 * or any other team.
 *
 * An impersonating session is outside for every CDP request, decided before any check: the token carries the
 * target's identity, and CDP access must not follow a target into a "view as" session.
 * An authorizer failure is `unverifiable`, never `out`, so the caller sees "could not verify".
 *
 * Shared by the `requireCdpAudience` route gate, the CDP key resolver (Overview, Projects), the `/availability` answer and the
 * Participating Companies links.
 */
export async function resolveCdpAudience(req: Request): Promise<CdpAudienceAnswer> {
  if (isImpersonating(req)) {
    return { status: 'out' };
  }

  const check: AccessCheckRequest = { resource: 'team', id: LF_STAFF_TEAM_ID, access: 'member' };
  let membership: Map<string, boolean>;
  try {
    membership = await accessCheck.checkAccessStrict(req, [check]);
  } catch (error) {
    logger.warning(req, 'resolve_cdp_audience', 'CDP audience check failed; caller cannot be verified', { err: error });
    return { status: 'unverifiable' };
  }

  return { status: membership.get(`${LF_STAFF_TEAM_ID}#member`) === true ? 'in' : 'out' };
}
