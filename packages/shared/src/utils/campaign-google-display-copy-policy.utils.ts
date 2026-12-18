// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { GoogleDisplayCreative } from '../interfaces/campaign.interface';

/**
 * Google's editorial policy for responsive display ad text, mirrored rule for rule from campaign-service's
 * `DisplayCopyPolicyViolation` (`internal/platform/googleads/display_copy_policy.go`, lfx-v2-campaign-service#842).
 * campaign-service refuses such copy before the budget mutate; this lets the Implement tab flag the field before
 * Create instead. The contract is the cs table test `display_copy_policy_test.go`, copied row for row into this
 * file's spec. Only Google's DOCUMENTED rules: a false refusal would cost the operator a campaign Google would run.
 */

/** The responsive display ad text field a line is for: the words campaign-service's refusal uses. */
export type GoogleDisplayCopyField = 'headline' | 'long headline' | 'description' | 'business name';

/** Six-letter or longer all-capitals words are shouting; five or fewer (CNCF, OSPO, FINOS) are acronyms. */
const MIN_ALL_CAPS_WORD_LETTERS = 6;
/** An entirely upper-case line is refused only with this many letters, words, and one word of five letters or more. */
const MIN_ALL_CAPS_TEXT_LETTERS = 15;
const MIN_ALL_CAPS_TEXT_WORDS = 3;
const MIN_ALL_CAPS_LINE_WORD_LETTERS = 5;

/** LF projects and sponsors officially written in capitals: names, not shouting. campaign-service's `allCapsAcronyms`. */
const ALL_CAPS_ACRONYMS: ReadonlySet<string> = new Set(['AGNTCY', 'CAMARA', 'CHAOSS', 'ELISA', 'FINOS', 'NVIDIA', 'OPNFV', 'SPIFFE', 'SPIRE']);

/**
 * A word or phrase wrapped in asterisks, "*flowers*"; not "5* hotel", "Free entry*" or "3*2*1". Go's `\s` is ASCII
 * whitespace only, so it is spelled out rather than read as JS's Unicode `\s`.
 */
const ASTERISK_WRAPPED = /(?:^|[^\p{L}\p{N}*])\*[^\t\n\f\r *](?:[^*]*[^\t\n\f\r *])?\*(?:$|[^\p{L}\p{N}*])/u;

/** Four or more single letters each followed by a period, "F.L.O.W.E.R.S"; "U.S.A." and "e.g." pass. */
const LETTER_DOTS = /(?:^|[^\p{L}.])(?:\p{L}\.){3,}\p{L}(?:\.|$|[^\p{L}])/u;

/** Marks refused twice in a row. Not '-', '+', '/', ':' or '.' (the period is counted on its own: "..." is an ellipsis). */
const REPEATABLE_PUNCTUATION = '!?*@#$%&=~^|_<>,;！？';

/** Bullet glyphs; the middle dot U+00B7 is an ordinary separator and passes. */
const BULLET_RUNES: ReadonlySet<string> = new Set(['•', '‣', '⁃', '∙', '▪', '▫', '●', '○', '◦', '►', '▸', '▹', '▶', '➤', '➢']);

/**
 * The editorial rule `text` breaks in `field`, as campaign-service words it, or `''` when it breaks none. `text` is
 * the line as sent (trimmed). Rules in cs's order: emoji and half-width katakana (every field); `!` in a headline or
 * long headline; bullets and `*emphasis*`; the same mark repeated, or ".." / "...."; letters separated by periods;
 * gimmicky capitals. The business name, a brand name, gets only the character rule.
 */
export function googleDisplayCopyPolicyViolation(field: GoogleDisplayCopyField, text: string): string {
  if (hasEmoji(text)) return 'contains an emoji, which Google refuses in ad text as an unsupported character';
  if (hasHalfWidthKatakana(text)) return 'contains single-byte (half-width) katakana, which Google refuses in ad text as an unsupported character';
  if ((field === 'headline' || field === 'long headline') && /[!！]/u.test(text)) return 'uses an exclamation mark, which Google does not allow in a headline';
  if (field === 'business name') return '';
  if (hasBullet(text) || ASTERISK_WRAPPED.test(text)) return 'uses bullet points or asterisks for emphasis, which Google refuses as non-standard symbols';
  if (hasRepeatedPunctuation(text)) return 'repeats the same punctuation or symbol consecutively, which Google refuses';
  if (LETTER_DOTS.test(text)) return 'separates letters with periods, which Google refuses as gimmicky punctuation';
  if (hasGimmickyCapitals(text)) {
    return 'uses capital letters for emphasis (an all-capitals word or alternating case), which Google refuses as gimmicky capitalisation';
  }
  return '';
}

/**
 * The first line of a responsive display ad that campaign-service would refuse on Google's editorial policy, as one
 * sentence naming the field ("headline 2 "Register now!" uses an exclamation mark, …"), or `null`. Fields are checked
 * in cs's `checkDisplayCopyPolicy` order — headlines, long headline, descriptions, business name — and numbered from 1
 * as cs and Google number them. Blank lines are skipped: the payload drops them before the wire.
 */
export function googleDisplayCopyPolicyProblem(
  creative: Pick<GoogleDisplayCreative, 'headlines' | 'longHeadline' | 'descriptions' | 'businessName'>
): string | null {
  const check = (field: GoogleDisplayCopyField, lines: readonly (string | undefined)[], numbered: boolean): string | null => {
    for (const [i, raw] of lines.entries()) {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (text === '') continue;
      const why = googleDisplayCopyPolicyViolation(field, text);
      if (why !== '') return `${numbered ? `${field} ${i + 1}` : field} "${text}" ${why}. Change the copy before Create.`;
    }
    return null;
  };
  return (
    check('headline', creative.headlines ?? [], true) ??
    check('long headline', [creative.longHeadline], false) ??
    check('description', creative.descriptions ?? [], true) ??
    check('business name', [creative.businessName], false)
  );
}

/** Each code point of `s` with the one before it (-1 first), as Go's `for _, r := range s` reads them. */
function codePoints(s: string): number[] {
  return Array.from(s, (ch) => ch.codePointAt(0) ?? 0);
}

/** cs `hasEmoji`: a pictograph, an Emoji_Presentation symbol, a keycap, or an emoji-capable base followed by U+FE0F. ©, ® and ™ pass. */
function hasEmoji(s: string): boolean {
  let prev = -1;
  for (const r of codePoints(s)) {
    if (emojiPictograph(r) || r === 0x20e3 || emojiPresentationBmp(r)) return true;
    if (r === 0xfe0f && (emojiTextDefaultSupplementary(prev) || emojiBlock(prev))) return true;
    prev = r;
  }
  return false;
}

const inRange = (r: number, lo: number, hi: number): boolean => r >= lo && r <= hi;

/** cs `emojiPictograph`: the emoji blocks of the supplementary plane, not the whole plane (copyleft 🄯 and arrows-C pass). */
function emojiPictograph(r: number): boolean {
  return (
    inRange(r, 0x1f300, 0x1f64f) ||
    inRange(r, 0x1f680, 0x1f6ff) ||
    inRange(r, 0x1f900, 0x1f9ff) ||
    inRange(r, 0x1fa70, 0x1faff) ||
    inRange(r, 0x1f1e6, 0x1f1ff) ||
    inRange(r, 0x1f7e0, 0x1f7eb) ||
    r === 0x1f7f0 ||
    r === 0x1f004 ||
    r === 0x1f0cf ||
    r === 0x1f18e ||
    inRange(r, 0x1f191, 0x1f19a) ||
    r === 0x1f201 ||
    r === 0x1f21a ||
    r === 0x1f22f ||
    inRange(r, 0x1f232, 0x1f236) ||
    inRange(r, 0x1f238, 0x1f23a) ||
    inRange(r, 0x1f250, 0x1f251)
  );
}

/** cs `emojiTextDefaultSupplementary`: 🅰 🅱 🅾 🅿 🈂 🈷, an emoji only with U+FE0F after them. */
function emojiTextDefaultSupplementary(r: number): boolean {
  return [0x1f170, 0x1f171, 0x1f17e, 0x1f17f, 0x1f202, 0x1f237].includes(r);
}

/** cs `emojiBlock`: text-presentation symbols that become an emoji with U+FE0F after them. Not ©, ®, ™. */
function emojiBlock(r: number): boolean {
  return (
    inRange(r, 0x2300, 0x23ff) ||
    inRange(r, 0x25a0, 0x27bf) ||
    inRange(r, 0x2900, 0x297f) ||
    inRange(r, 0x2b00, 0x2bff) ||
    r === 0x203c ||
    r === 0x2049 ||
    r === 0x2139 ||
    inRange(r, 0x2194, 0x2199) ||
    inRange(r, 0x21a9, 0x21aa) ||
    r === 0x24c2 ||
    r === 0x3030 ||
    r === 0x303d ||
    r === 0x3297 ||
    r === 0x3299
  );
}

/** cs `emojiPresentationBMP`: Unicode's Emoji_Presentation=Yes set below U+10000. */
function emojiPresentationBmp(r: number): boolean {
  return (
    inRange(r, 0x231a, 0x231b) ||
    inRange(r, 0x23e9, 0x23ec) ||
    r === 0x23f0 ||
    r === 0x23f3 ||
    inRange(r, 0x25fd, 0x25fe) ||
    inRange(r, 0x2614, 0x2615) ||
    inRange(r, 0x2648, 0x2653) ||
    r === 0x267f ||
    r === 0x2693 ||
    r === 0x26a1 ||
    inRange(r, 0x26aa, 0x26ab) ||
    inRange(r, 0x26bd, 0x26be) ||
    inRange(r, 0x26c4, 0x26c5) ||
    r === 0x26ce ||
    r === 0x26d4 ||
    r === 0x26ea ||
    inRange(r, 0x26f2, 0x26f3) ||
    r === 0x26f5 ||
    r === 0x26fa ||
    r === 0x26fd ||
    r === 0x2705 ||
    inRange(r, 0x270a, 0x270b) ||
    r === 0x2728 ||
    r === 0x274c ||
    r === 0x274e ||
    inRange(r, 0x2753, 0x2755) ||
    r === 0x2757 ||
    inRange(r, 0x2795, 0x2797) ||
    r === 0x27b0 ||
    r === 0x27bf ||
    inRange(r, 0x2b1b, 0x2b1c) ||
    r === 0x2b50 ||
    r === 0x2b55
  );
}

/** Single-byte katakana, U+FF61–U+FF9F. */
function hasHalfWidthKatakana(s: string): boolean {
  return codePoints(s).some((r) => inRange(r, 0xff61, 0xff9f));
}

function hasBullet(s: string): boolean {
  return Array.from(s).some((ch) => BULLET_RUNES.has(ch));
}

/** The same repeatable mark twice in a row, or a run of exactly two periods or of four or more. */
function hasRepeatedPunctuation(s: string): boolean {
  let prev = '';
  let dots = 0;
  for (const ch of s) {
    if (ch === '.') {
      dots++;
    } else {
      if (dots === 2 || dots >= 4) return true;
      dots = 0;
    }
    if (ch === prev && REPEATABLE_PUNCTUATION.includes(ch)) return true;
    prev = ch;
  }
  return dots === 2 || dots >= 4;
}

/**
 * cs `hasGimmickyCapitals`, a word at a time. Tokens are runs of letters and decimal digits (Go's `unicode.IsLetter`,
 * `unicode.IsDigit`); a token with a digit is a code ("SUMMER26", "K8S") and skipped, though one with lower case still
 * keeps the line mixed. A word is a run of cased letters (`\p{Lu}`/`\p{Ll}`, Go's `IsUpper`/`IsLower`), so "RISC-V"
 * is "RISC" and "V" and a caseless script splits off.
 */
function hasGimmickyCapitals(s: string): boolean {
  let capsWords = 0;
  let capsLetters = 0;
  let lettered = 0;
  const words: string[] = [];
  for (const tok of s.split(/[^\p{L}\p{Nd}]+/u)) {
    if (tok === '') continue;
    if (/\p{Nd}/u.test(tok)) {
      if (/\p{Ll}/u.test(tok)) lettered++;
      continue;
    }
    words.push(...tok.split(/[^\p{Lu}\p{Ll}]+/u).filter((w) => w !== ''));
  }
  let longCaps = false;
  for (const w of words) {
    const n = Array.from(w).length;
    if (ALL_CAPS_ACRONYMS.has(w)) continue;
    lettered++;
    if (!/\p{Ll}/u.test(w)) {
      if (n >= MIN_ALL_CAPS_WORD_LETTERS) return true;
      capsWords++;
      capsLetters += n;
      if (n >= MIN_ALL_CAPS_LINE_WORD_LETTERS) longCaps = true;
    }
    if (isAlternatingCase(w)) return true;
  }
  return lettered >= MIN_ALL_CAPS_TEXT_WORDS && capsWords === lettered && capsLetters >= MIN_ALL_CAPS_TEXT_LETTERS && longCaps;
}

/** "FlOwErS": three or more lower-to-upper changes in one word, with case runs averaging under three letters. */
function isAlternatingCase(w: string): boolean {
  let changes = 0;
  let prevLower = false;
  let n = 0;
  for (const ch of w) {
    n++;
    if (/\p{Lu}/u.test(ch) && prevLower) changes++;
    prevLower = /\p{Ll}/u.test(ch);
  }
  return changes >= 3 && n < 3 * (changes + 1);
}
