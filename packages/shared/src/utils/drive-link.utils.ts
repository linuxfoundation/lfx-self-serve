// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** A Google Drive file id: what Drive puts between `/d/` and the next slash, or after `id=`. */
const DRIVE_FILE_ID = /^[A-Za-z0-9_-]{10,}$/;

/**
 * A Drive resource key: the `resourcekey` a share link carries for a file shared under Drive's 2021
 * security update. Without it, "Anyone with the link" access is refused for such a file.
 */
const DRIVE_RESOURCE_KEY = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * The file id a Google Drive share link names, or '' when the value is not one.
 *
 * Recognised, with or without the `/u/<n>/` account segment: `drive.google.com/file/d/<id>/...`,
 * `drive.google.com/open?id=<id>`, and the `uc?id=<id>` download form on either `drive.google.com`
 * or `docs.google.com`. A Docs, Sheets or Slides document link is NOT a file: its `/d/<id>` names a
 * document that only exports, never downloads as an image, so it is left to the URL validator.
 */
export function driveFileId(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const host = url.hostname.toLowerCase();
  if (host !== 'drive.google.com' && host !== 'docs.google.com') return '';
  const path = url.pathname.replace(/^\/u\/\d+(?=\/)/, '');
  if (host === 'drive.google.com') {
    const file = /^\/file\/d\/([^/]+)(?:\/|$)/.exec(path);
    if (file) return DRIVE_FILE_ID.test(file[1]) ? file[1] : '';
    if (/^\/open\/?$/.test(path) || /^\/uc\/?$/.test(path)) {
      const id = (url.searchParams.get('id') ?? '').trim();
      return DRIVE_FILE_ID.test(id) ? id : '';
    }
    return '';
  }
  if (/^\/uc\/?$/.test(path)) {
    const id = (url.searchParams.get('id') ?? '').trim();
    return DRIVE_FILE_ID.test(id) ? id : '';
  }
  return '';
}

/**
 * The direct-download form of a Google Drive share link, or the trimmed value unchanged when it is
 * not one.
 *
 * A share link (`/file/d/<id>/view`) answers with Drive's HTML viewer, which campaign-service's
 * image download refuses as "not an image". The `uc?export=download&id=<id>` form answers with
 * the file's bytes, through a redirect campaign-service follows under its own network guard, when
 * the file is shared as "Anyone with the link". The hint beside the field says so; sharing cannot
 * be read from the URL.
 *
 * The link's `resourcekey`, when it has one (a share link or a download link alike), is kept: a
 * file shared under Drive's 2021 security update cannot be fetched without it. A value that is not
 * a resource key is left out rather than copied into the address.
 */
export function normalizeDriveShareLink(value: string): string {
  const id = driveFileId(value);
  if (id === '') return value.trim();
  const key = driveResourceKey(value);
  return `https://drive.google.com/uc?export=download&id=${id}${key === '' ? '' : `&resourcekey=${key}`}`;
}

/** The `resourcekey` a Drive link carries, or '' when it has none or the value is not one. */
function driveResourceKey(value: string): string {
  try {
    const key = (new URL(value.trim()).searchParams.get('resourcekey') ?? '').trim();
    return DRIVE_RESOURCE_KEY.test(key) ? key : '';
  } catch {
    return '';
  }
}
