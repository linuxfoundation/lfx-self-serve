// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EventWorkspaceBlockReason } from '../interfaces/event-workspace.interface';

/** Warehouse event ids are short opaque strings (some are numeric-looking, e.g. `-5`), never user text. */
export const EVENT_WORKSPACE_EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** The workspace read's 404 code for an ID outside the foundation's event list, which a flag-off 404 does not carry. */
export const EVENT_WORKSPACE_NOT_LISTED_CODE = 'EVENT_NOT_LISTED';

/** Session storage key: the page address the workspace last left for sign-in, so a 401 that survives it does not loop. */
export const EVENT_WORKSPACE_SIGN_IN_ATTEMPT_KEY = 'lfx:event-workspace-sign-in';

/** Shown on the page for blocks the data layer cannot fill yet. */
export const EVENT_WORKSPACE_REASON_COPY: Record<EventWorkspaceBlockReason, string> = {
  'not-available-in-data-layer': 'This number is not available per event in the data layer yet.',
  'editions-not-linked': 'Earlier editions are not linked in the data layer, so this shows this edition only.',
  'not-measured': 'No data has been measured for this event yet.',
  'not-applicable': 'This does not apply to this event.',
  'source-unavailable': 'This number is unavailable right now. Try again shortly.',
  'not-yet-integrated': 'This panel is not connected to its data source yet.',
};

/** Company figures come from registrations that carry a company, and many carry none. */
export const EVENT_WORKSPACE_COMPANY_FLOOR_NOTE = 'Company figures are a floor: many registrations do not include a company.';
