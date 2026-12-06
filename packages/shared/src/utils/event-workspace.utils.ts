// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_WORKSPACE_CVENT_ID_PATTERN } from '../constants/event-workspace.constants';

/** Whether an events-list row has a workspace; a link to any other row would land on the unavailable page. */
export function hasEventWorkspace(eventId: string): boolean {
  return EVENT_WORKSPACE_CVENT_ID_PATTERN.test(eventId);
}
