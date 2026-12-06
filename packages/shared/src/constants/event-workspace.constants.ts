// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EventWorkspaceBlockReason } from '../interfaces/event-workspace.interface';

/** Warehouse event ids are short opaque strings (some are numeric-looking, e.g. `-5`), never user text. */
export const EVENT_WORKSPACE_EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Cvent events in the warehouse carry a 18-character `lf` id (`lfjF2pAJZ9AeKwPl9i`). The events list also holds Gatewaze
 * (`gatewaze_<uuid>`) and community-calendar (`566_46_a092…`) rows; those are not Health Metrics events, so they have no workspace.
 */
export const EVENT_WORKSPACE_CVENT_ID_PATTERN = /^lf[A-Za-z0-9]{16}$/;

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
