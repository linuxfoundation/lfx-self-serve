// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The most files and links one meeting occurrence shows. */
export const MAILING_LIST_MATERIALS_MAX = 25;

/**
 * The period in which the existing Groups.io history was bulk imported (start inclusive, end exclusive). An artifact
 * created in it carries the import date in `created_at`, so only its `last_posted_at` says when it was emailed.
 */
export const MAILING_LIST_ARTIFACT_IMPORT_START = '2026-04-09T00:00:00Z';
export const MAILING_LIST_ARTIFACT_IMPORT_END = '2026-04-22T00:00:00Z';

/**
 * What the title of a board's meeting says, and what marks a call held around one instead. Past meeting records carry no
 * meeting type, so the title is what tells a board meeting from the other meetings a board committee is linked to.
 */
export const BOARD_MEETING_TITLE_PATTERN = /\b(board|steering committee)\b/i;
export const BOARD_MEETING_TITLE_EXCLUDE_PATTERN = /\b(planning|rehearsal|prep|check[- ]?ins?|onboarding)\b/i;
