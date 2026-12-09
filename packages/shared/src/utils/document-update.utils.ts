// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DocumentUpdatePatch } from '../interfaces/project.interface';

/**
 * Lays the renames and moves a page made in this session over a fetched document list. The list is read through an index
 * that updates after the write returns, so a refetch right after can still hold the old name or folder.
 *
 * A patch applies while it is at least as new as the fetched copy, so a later change someone else makes shows through.
 * A fetched copy with no readable `updated_at` is treated as older, and a patch with none as older.
 *
 * `updated_at` has whole-second resolution, so two writes inside one second cannot be ordered and a tie goes to the patch.
 * The cost is that someone else's edit made in the very same second as ours, after a fetch had already confirmed ours, stays
 * hidden until the page is reopened. The other choice would let a stale indexed copy of our own write win, which is likelier.
 */
export function applyDocumentUpdates<T extends { uid: string; name: string; parent_uid?: string; updated_at?: string }>(
  fetched: T[],
  patches: ReadonlyMap<string, DocumentUpdatePatch>
): T[] {
  if (patches.size === 0) return fetched;

  return fetched.map((doc) => {
    const patch = patches.get(doc.uid);
    if (!patch || !isPatchNewer(patch, doc)) return doc;

    const patched: T = { ...doc };
    if (patch.name !== undefined) patched.name = patch.name;
    if (patch.parent_uid !== undefined) patched.parent_uid = patch.parent_uid ?? undefined;
    if (patch.updated_at !== undefined) patched.updated_at = patch.updated_at;
    return patched;
  });
}

/** Merges a new patch into what is already remembered for the same document, so a rename and a later move both stay. */
export function mergeDocumentUpdate(
  patches: ReadonlyMap<string, DocumentUpdatePatch>,
  uid: string,
  patch: DocumentUpdatePatch
): Map<string, DocumentUpdatePatch> {
  return new Map(patches).set(uid, { ...patches.get(uid), ...patch });
}

function isPatchNewer(patch: DocumentUpdatePatch, doc: { updated_at?: string }): boolean {
  const fetchedAt = Date.parse(doc.updated_at ?? '');
  if (Number.isNaN(fetchedAt)) return true;
  // A tie counts as newer: whole-second timestamps cannot order two writes inside one second, and ours is the later one.
  return Date.parse(patch.updated_at ?? '') >= fetchedAt;
}

/** Prefix of the uid a mailing list document row carries: `groupsio_artifact:<artifact id>`. */
const MAILING_LIST_ARTIFACT_UID_PREFIX = 'groupsio_artifact:';

/** The artifact id inside a mailing list document row's uid. A uid without the prefix is returned as it is. */
export function getArtifactId(documentUid: string): string {
  return documentUid.startsWith(MAILING_LIST_ARTIFACT_UID_PREFIX) ? documentUid.slice(MAILING_LIST_ARTIFACT_UID_PREFIX.length) : documentUid;
}
