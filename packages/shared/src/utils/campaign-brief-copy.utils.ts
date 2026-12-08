// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The text the Plan step's Copy buttons put on the clipboard (#6828): the brief's checked copy, pretty-printed, so the
 * clipboard holds what the brief saves. The streamed text is what the model wrote before the server's brief check,
 * which drops unplanned Google blocks and trims or repairs lines. The streamed text is used only when the model's answer did not parse
 * (`{ raw }`) or there is no copy yet.
 */
export function campaignBriefCopyText(structuredCopy: Record<string, unknown> | null, streamed: string): string {
  if (structuredCopy === null || 'raw' in structuredCopy) return streamed;
  return JSON.stringify(structuredCopy, null, 2);
}
