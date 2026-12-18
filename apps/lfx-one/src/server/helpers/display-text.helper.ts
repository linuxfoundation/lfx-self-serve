// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** A name or title for display: trimmed, `null` when empty or when it holds an address — no email reaches the client, whatever the warehouse sent. */
export function displayText(value: string | null): string | null {
  const text = value?.trim();
  return text && !text.includes('@') ? text : null;
}
