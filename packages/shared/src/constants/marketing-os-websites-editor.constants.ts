// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export const WEBSITE_EDITOR_SELECTION_LIMIT = 3;
export const WEBSITE_EDITOR_SEARCH_LABELS = {
  title: 'Search title',
  description: 'Search description',
  keyword: 'Focus keyword',
  socialTitle: 'Social title',
  socialDescription: 'Social description',
};
export const WEBSITE_EDITOR_STATUS = {
  waiting: 'Awaiting review',
  changes_requested: 'Changes requested',
  withdrawn: 'Withdrawn',
  signed: 'Approved',
  superseded: 'Replaced by a newer draft',
};
export const WEBSITE_EDITOR_RECEIPTS = {
  sending: 'WordPress is processing the update. Check the status before continuing.',
  published: 'Saved in WordPress. The public page hasn’t been checked.',
  restoring: 'WordPress is restoring the previous version. Check the status before continuing.',
  restored: 'Previous version restored in WordPress. The public page hasn’t been checked.',
  unknown: 'WordPress hasn’t confirmed the result. Check the status before making another change.',
};
export const WEBSITE_EDITOR_ERRORS: Record<string, string> = {
  SITE_NOT_FOUND: 'This site isn’t available. Choose another site in Websites.',
  SITE_ITEM_NOT_FOUND: 'This page isn’t available. Choose another page in Websites.',
  SITE_WRITE_UNSETTLED: 'The result is uncertain. Reload to check WordPress before continuing.',
  SITE_ITEM_READ_ONLY: 'This page is read-only. Make changes in WordPress.',
  SITE_UNREACHABLE: 'WordPress didn’t respond. Reload to check the page.',
  SITE_REST_UNAVAILABLE: 'WordPress didn’t expose its pages API. Check REST access and the development connection.',
  SITE_BUSY: 'WordPress is busy. Reload in a moment.',
  SITE_ITEM_CHANGED: 'The page changed in WordPress. Reload it before continuing.',
  SITE_REVIEW_CHANGED: 'The review changed. Reload to see its current status.',
  SITE_DRAFT_CHANGED: 'The draft changed. Reload before making another edit.',
  SITE_PART_CHANGED: 'Someone changed this part. Reload and compare your wording.',
  SITE_PART_IN_REVIEW: 'This part is under review. Finish or withdraw the review first.',
  SITE_PART_LOCKED: 'This part can only be changed in WordPress.',
  SITE_LINK_REFUSED: 'Use an HTTPS address or a path on this site.',
  SITE_SHORTCODE_LOCKED: 'Keep the WordPress codes in square brackets unchanged.',
  SITE_PART_INVALID: 'WordPress can’t save this text here. Check the wording and formatting.',
  SITE_ITEM_HELD: 'Someone else is editing this page. Reload after they finish.',
  SITE_NOTHING_TO_UNDO: 'There is no earlier edit to restore.',
  SITE_CHOICE_TOO_LARGE: 'Select fewer changes and send them separately.',
  CHOOSE_ANOTHER_REVIEWER: 'Choose a different reviewer.',
  FORBIDDEN: 'You don’t have permission for this action. Reload to check your access.',
};
