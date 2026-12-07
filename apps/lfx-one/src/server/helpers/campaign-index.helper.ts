// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { campaignIndexProjectParent } from '@lfx-one/shared/utils/campaign-index.utils';
import { Request } from 'express';

import type { ProjectService } from '../services/project.service';

/**
 * The query-service `parent` for reading a project's campaign-service documents, resolved from the
 * project's slug: `project:<uid>`, the key campaign-service indexes under (#6777, rule in the shared
 * `campaignIndexProjectParent`).
 *
 * `null` when the slug names no project, or the lookup answers something that is not a UUID: there is
 * nothing to read, and the caller says so in its own terms. A lookup that FAILS (timeout, no responder)
 * throws instead (`unavailableAsMissing: false`), so an outage is the request's error rather than an
 * empty list that reads as "nothing indexed".
 *
 * Call it only once the caller is authorized for the project (the campaign routes' `requireCampaignManager`):
 * the slug lookup itself checks no permission, so on an open route it would answer "does this project exist".
 */
export async function campaignIndexParentForSlug(req: Request, projectService: ProjectService, projectSlug: string): Promise<string | null> {
  const { uid, exists } = await projectService.getProjectIdBySlug(req, projectSlug, { unavailableAsMissing: false });
  return exists ? campaignIndexProjectParent(uid) : null;
}
