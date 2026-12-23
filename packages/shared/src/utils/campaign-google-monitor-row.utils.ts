// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { GoogleMonitorRowName } from '../interfaces/campaign.interface';

/**
 * How a Google Ads row of the Monitor tab's campaign table is named (#7246).
 *
 * The bold title is the event name parsed from the campaign name (`Program | Base Name | Region | …`), and the
 * line under it is the FULL campaign name, so campaigns that share an event (five `Evergreen` campaigns on one
 * account, told apart only by region, objective or format) can be told apart, and checked against Google Ads.
 * A name outside the convention has no event name: the full name is the title, and nothing repeats it below.
 */
export function googleMonitorRowName(name: string, eventName: string | null | undefined): GoogleMonitorRowName {
  const fullName = name.trim();
  const title = (eventName ?? '').trim() || fullName;
  return { title, fullName: fullName !== '' && fullName !== title ? fullName : null };
}
