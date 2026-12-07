// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isUuid } from './string.utils';

/**
 * The query-service `parent` ref that campaign-service indexes briefs and campaigns under: the project's
 * UID, as `project:<uid>` (#6777). campaign-service resolves the project slug to its UID before it
 * publishes (`INDEXER_RESOLVE_PROJECT_UID`, campaign-service #596), because platform FGA keys projects
 * by UID, so a read that names the project by slug matches nothing.
 *
 * Returns `null` for anything that is not a UUID, a slug included, so a caller cannot send a parent that
 * is certain to match nothing and report the empty answer as "no briefs" or "no campaigns".
 */
export function campaignIndexProjectParent(projectUid: string): string | null {
  const uid = projectUid.trim();
  return isUuid(uid) ? `project:${uid}` : null;
}
