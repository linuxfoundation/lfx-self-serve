// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * `text` as Go's `github.com/google/uuid` `Parse` reads it, in canonical lower-case form, or `null` when it would refuse
 * it. `Parse` takes the hyphenated 36-character form, that form after `urn:uuid:` (any case) or between any two
 * one-byte characters (meant for braces, but `Parse` checks neither), and the 32 hex digits without hyphens. A
 * non-ASCII wrapper is more than one byte in Go, so it is refused.
 */
export function goParseUuid(text: string): string | null {
  let body = text;
  if (text.length === 45) {
    if (text.slice(0, 9).toLowerCase() !== 'urn:uuid:') return null;
    body = text.slice(9);
  } else if (text.length === 38) {
    if (text.charCodeAt(0) > 0x7f || text.charCodeAt(37) > 0x7f) return null;
    body = text.slice(1, 37);
  }
  let hex: string;
  if (body.length === 36) {
    if (body[8] !== '-' || body[13] !== '-' || body[18] !== '-' || body[23] !== '-') return null;
    hex = body.slice(0, 8) + body.slice(9, 13) + body.slice(14, 18) + body.slice(19, 23) + body.slice(24);
  } else if (body.length === 32 && body === text) {
    hex = body;
  } else {
    return null;
  }
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) return null;
  const lower = hex.toLowerCase();
  return `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`;
}
