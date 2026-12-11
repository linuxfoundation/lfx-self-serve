// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { GroupsIOArtifactQueryResult, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import type { AccessCheckService } from '../services/access-check.service';

/** Soft-deleted artifacts stay in the index so history is kept, so every list built from the index must skip them. */
export function isArtifactDeleted(artifact: Pick<GroupsIOArtifactQueryResult, 'deleted_at'>): boolean {
  return !!artifact.deleted_at;
}

/** The name shown for an artifact: the name set in LFX, else the Groups.io filename, else its link, else `fallback`. */
export function getArtifactDisplayName(artifact: Pick<GroupsIOArtifactQueryResult, 'name' | 'filename' | 'link_url'>, fallback: string): string {
  return artifact.name || artifact.filename || artifact.link_url || fallback;
}

/**
 * The name shown for a mailing list: its title, else its Groups.io group name. Lists synced from v1 carry a blank title and
 * only a group name, so a title-only check would treat every one of them as unresolved.
 */
export function getMailingListDisplayName(list: Pick<GroupsIOMailingList, 'title' | 'group_name'>): string {
  return list.title || list.group_name || '';
}

/**
 * Returns the mailing list uids, out of `mailingListUids`, the viewer has writer access on. One batched access check;
 * a failed check leaves every list out, so a row simply offers no actions rather than the page failing.
 */
export async function getWritableMailingListUids(
  req: Request,
  accessCheckService: AccessCheckService,
  mailingListUids: Iterable<string>
): Promise<Set<string>> {
  const uids = [...new Set(mailingListUids)].filter(Boolean);
  const results = await accessCheckService.checkAccess(
    req,
    uids.map((id) => ({ resource: 'groupsio_mailing_list', id, access: 'writer' }))
  );
  return new Set(uids.filter((uid) => results.get(`${uid}#writer`) === true));
}
