// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * What a Google keyword or audience panel on the Monitor tab says when it covers fewer days than were picked (#7384).
 * Those reads offer at most 30 days (campaign-service's metrics windows, and the legacy query's own snap), so a 60- or
 * 90-day pick is answered over 30 days and the response's `days` says so. `null` when the panel covers what was picked,
 * or when the response names no usable window.
 */
export function googleInsightsWindowNote(subject: string, requestedDays: number, reportedDays: unknown): string | null {
  if (typeof reportedDays !== 'number' || !Number.isInteger(reportedDays) || reportedDays <= 0 || reportedDays >= requestedDays) {
    return null;
  }
  return `${subject} cover the last ${reportedDays} days, the longest period LFX reads them for.`;
}
