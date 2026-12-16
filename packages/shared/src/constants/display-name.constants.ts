// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * A name value made up only of upstream placeholders, never a real name: one or more double-bracketed
 * tokens such as "[[unknown]]" on committee seats (GH-5643), or the single-bracketed "[unknown]" /
 * "[not provided]" tokens other LFX surfaces emit. Anchored, so a real name that merely carries a
 * bracketed suffix ("Ada [[he/him]]") is kept. Read it through `isPlaceholderName` / `cleanNamePart`.
 */
export const PLACEHOLDER_NAME_PATTERN = /^(?:\s*(?:\[\[[^\]]*\]\]|\[(?:unknown|not provided)\]))+\s*$/i;

/**
 * One placeholder token inside a longer name, e.g. the "[[unknown]]" in a joined "Ada [[unknown]]".
 * Same tokens as `PLACEHOLDER_NAME_PATTERN`, unanchored; read it through `stripPlaceholderNames`.
 */
export const PLACEHOLDER_NAME_TOKEN_PATTERN = /\[\[[^\]]*\]\]|\[(?:unknown|not provided)\]/i;
