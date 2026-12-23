// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MailingListAudienceAccess, MailingListMemberDeliveryMode, MailingListType } from '../enums/mailing-list.enum';

/**
 * Configurable labels for mailing lists displayed throughout the UI
 * @description This constant allows the user-facing labels to be changed
 * while keeping all code and file names consistent
 * @readonly
 * @example
 * // Use in templates to display the label
 * <h1>{{MAILING_LIST_LABEL.plural}}</h1> // Displays "Mailing Lists"
 * <span>{{MAILING_LIST_LABEL.singular}} Name</span> // Displays "Mailing List Name"
 */
export const MAILING_LIST_LABEL = {
  singular: 'Mailing List',
  plural: 'Mailing Lists',
} as const;

/**
 * Shown when the user lacks the access needed to manage mailing lists for a project.
 * Same wording as the access-denied toast the route guard raises, so an in-page denial reads the same.
 */
export const MAILING_LIST_ACCESS_DENIED_MESSAGE = "You don't have permission to manage mailing lists for this project.";

/**
 * Allowed shape of the name a user types for a mailing list.
 * Groups.io only accepts letters, numbers and single hyphens, so consecutive, leading and
 * trailing hyphens are rejected. Uppercase is allowed: existing lists use it.
 */
export const MAILING_LIST_NAME_PATTERN = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;

/**
 * Configurable labels for mailing list members displayed throughout the UI
 * @description This constant allows the user-facing labels to be changed
 * while keeping all code and file names consistent
 * @readonly
 * @example
 * // Use in templates to display the label
 * <h1>{{MAILING_LIST_MEMBER_LABEL.plural}}</h1> // Displays "Subscribers"
 * <span>Add {{MAILING_LIST_MEMBER_LABEL.singular}}</span> // Displays "Add Subscriber"
 */
export const MAILING_LIST_MEMBER_LABEL = {
  singular: 'Subscriber',
  plural: 'Subscribers',
} as const;

/**
 * Maximum number of linked groups to show before displaying "+N more" badge
 * @description Controls how many group badges are visible in the table before collapsing
 * @readonly
 */
export const MAILING_LIST_MAX_VISIBLE_GROUPS = 2;

/**
 * Type badge display labels
 * @description Human-readable labels for mailing list types
 */
export const MAILING_LIST_TYPE_LABELS = {
  [MailingListType.ANNOUNCEMENT]: 'Announcement',
  [MailingListType.DISCUSSION_MODERATED]: 'Moderated Discussion',
  [MailingListType.DISCUSSION_OPEN]: 'Open Discussion',
} as const;

/**
 * Audience access display labels
 * @description Human-readable labels for mailing list audience access options
 */
export const MAILING_LIST_AUDIENCE_ACCESS_LABELS = {
  [MailingListAudienceAccess.PUBLIC]: 'Public',
  [MailingListAudienceAccess.APPROVAL_REQUIRED]: 'Approval Required',
  [MailingListAudienceAccess.INVITE_ONLY]: 'Invite Only',
} as const;

/**
 * Delivery mode display labels
 * @description Human-readable labels for a member's mailing list delivery mode
 */
export const MAILING_LIST_DELIVERY_MODE_LABELS = {
  [MailingListMemberDeliveryMode.NORMAL]: 'Individual',
  [MailingListMemberDeliveryMode.DIGEST]: 'Digest',
  [MailingListMemberDeliveryMode.NONE]: 'None',
  [MailingListMemberDeliveryMode.SPECIAL]: 'Special',
  [MailingListMemberDeliveryMode.HTML_DIGEST]: 'HTML Digest',
  [MailingListMemberDeliveryMode.SUMMARY]: 'Summary',
} as const;

/**
 * Visibility display labels
 * @description Human-readable labels for mailing list visibility options
 */
export const MAILING_LIST_VISIBILITY_LABELS = {
  true: 'Public',
  false: 'Members Only',
} as const;

/**
 * Step titles for the mailing list manage wizard
 * @description Defines the step labels displayed in the progress indicator
 */
export const MAILING_LIST_STEP_TITLES = ['Basic Information', 'Settings', 'People & Groups'] as const;

/**
 * Total number of steps in the mailing list wizard
 */
export const MAILING_LIST_TOTAL_STEPS = MAILING_LIST_STEP_TITLES.length;

/**
 * Short TTL so the writerGuard probe and manage-page refetch share one request; writes evict
 * explicitly. Mirrors MEETING_DETAIL_CACHE_TTL_MS.
 */
export const MAILING_LIST_DETAIL_CACHE_TTL_MS = 10 * 1000;

/**
 * TTL of the client's My Mailing Lists cache, shared by every lens so switching lenses does not
 * repeat the lookups. Member writes (join, leave, subscription changes) evict it, and the dashboard's
 * refreshes after Join and Leave bypass it (#6982).
 */
export const MY_MAILING_LISTS_CACHE_TTL_MS = 60 * 1000;

/** Present when a My Mailing Lists enrichment batch failed. */
export const MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER = 'X-LFX-Mailing-List-Enrichment-Failed';

/**
 * How long after a successful member write a fetched My Mailing Lists result is not reused from the
 * cache. Join and subscription changes return before the query-service index reflects them, so a
 * fetch in this window can still return the old memberships. The window is longer than the server's
 * default index-poll budget (about 8 s) (#6982).
 */
export const MY_MAILING_LISTS_WRITE_SETTLE_MS = 10 * 1000;

/**
 * How long a confirmed self-service Join or Leave keeps overriding the indexed My Mailing Lists
 * result. A Leave settles on any response that no longer carries the removed member UID, but a Join
 * only settles on a positive match, so a membership the index never returns would otherwise pin the
 * cache off and a phantom row on for the rest of the session. After this window the write degrades
 * back to the indexed truth (#6982).
 */
export const MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS = 3 * MY_MAILING_LISTS_WRITE_SETTLE_MS;

/**
 * Delay before re-fetching membership after a self-service join, giving the query-service index
 * time to catch up with the write (PR #3211 review).
 */
export const MAILING_LIST_JOIN_REFRESH_DELAY_MS = 1000;

/**
 * Upper bound on how long a sync-diff/sync-apply job is polled before giving up — the sync preview
 * dialog gives the user no escape hatch while a poll is active, so a stuck upstream job must not
 * trap them in an unclosable dialog forever (PR #5489 review).
 */
export const MAILING_LIST_SYNC_POLL_DEADLINE_MS = 10 * 60 * 1000;

/**
 * Groups.io subscriber emails that are system/automation accounts, not real subscribers — ITX
 * (and Groups.io itself) subscribe this account to every synced subgroup to drive the webhook
 * integration. It has no business being shown as a subscriber to remove, add, or list, since it
 * isn't a person and its subscription is not something sync or member-management should ever
 * touch. Filtered from display only (the subscription itself is left alone) wherever subscriber
 * data reaches the UI: the mailing list members table and the committee sync diff preview.
 */
export const GROUPSIO_SYSTEM_SUBSCRIBER_EMAILS: readonly string[] = ['groupsio-automation-bot@linuxfoundation.org'];

/** Shown when a mailing list or member update is refused because the record changed after the editor loaded it (HTTP 412). */
export const MAILING_LIST_STALE_WRITE_MESSAGE = 'This record changed after you opened it, so nothing was saved. Reload it and try again.';

/** For a batch where some writes landed and others were refused as stale, so it can't claim nothing was saved. */
export const MAILING_LIST_STALE_WRITE_PARTIAL_MESSAGE =
  'A list changed after you opened it, so it was not updated. Reload and try again for the ones that failed.';
