// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The text the Plan step's Copy buttons put on the clipboard (#6828): the brief's checked copy, pretty-printed, so the
 * clipboard holds what the brief saves. The streamed text is what the model wrote before the server's brief check,
 * which drops unplanned Google blocks and trims or repairs lines. The streamed text is used only when there is no copy yet, or
 * when the model's answer did not parse and nothing else was added (`{ raw }` alone). An unparsed answer the operator then
 * edited keeps `raw` beside the edited blocks: the blocks are copied, without `raw`.
 */
export function campaignBriefCopyText(structuredCopy: Record<string, unknown> | null, streamed: string): string {
  if (structuredCopy === null) return streamed;
  const { raw, ...copy } = structuredCopy;
  if (raw !== undefined && Object.keys(copy).length === 0) return streamed;
  return JSON.stringify(copy, null, 2);
}
