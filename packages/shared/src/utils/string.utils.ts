// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Validates if a string is a valid UUID (v1-v5 format)
 * @param value - The string to validate
 * @returns true if the string is a valid UUID, false otherwise
 */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Validates a mailing list id as it appears in a path: a UUID, or the numeric Groups.io group id that lists synced from v1
 * use as their uid. Digits only, so the value is safe to interpolate into an upstream request path.
 * @param value - The string to validate
 * @returns true if the string is a UUID or a whole number, false otherwise
 */
export function isMailingListId(value: string): boolean {
  return isUuid(value) || /^\d{1,19}$/.test(value);
}

/**
 * Converts arbitrary label text into a kebab-case, testid-safe slug (lowercase,
 * alphanumerics only, words joined by single hyphens).
 * @param text - The label text to slugify
 * @returns A kebab-case slug, e.g. "Meetings Attended" -> "meetings-attended"
 */
export function slugify(text: string): string {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const start = slug.startsWith('-') ? 1 : 0;
  const end = slug.endsWith('-') ? slug.length - 1 : slug.length;
  return slug.slice(start, end);
}

/**
 * Normalise campaign names for case- and whitespace-insensitive matching.
 */
export function normaliseForMatch(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Removes combining marks after canonical decomposition, so accented and unaccented letters compare
 * equal (`München` -> `Munchen`). Case is untouched; callers that want case-insensitive matching
 * lowercase the result themselves.
 */
export function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}+/gu, '');
}

/**
 * Folds text into a key for client-side substring search, so a query matches text that looks the same
 * but differs at the code-point level (linuxfoundation/lfx-self-serve-ops#1472). Apply it to both the
 * query and each searched field, then compare with `includes`.
 *
 * 1. `null`/`undefined` become `''`.
 * 2. NFKC maps compatibility forms to their canonical ones: CJK compatibility ideographs (`U+F92E` -> `冷`),
 *    full-width letters (`ＪＯＳＥ` -> `JOSE`), and the ideographic and no-break spaces to a plain space.
 * 3. {@link stripDiacritics} drops accents (`José` -> `Jose`).
 * 4. Lowercase.
 * 5. Every whitespace and default-ignorable character (zero-width spaces and joiners, BOM, soft hyphen) is
 *    removed, so `王小 冷` and `王小冷` fold to the same key.
 */
export function foldForSearch(value: string | null | undefined): string {
  return stripDiacritics((value ?? '').normalize('NFKC'))
    .toLowerCase()
    .replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}]+/gu, '');
}

/**
 * The {@link foldForSearch} keys a person's name matches in either order (linuxfoundation/lfx-self-serve#5687): the name
 * itself, every rotation of its space-separated parts (`明华 李` -> `李明华`, `Juan Carlos Pérez` -> `perezjuancarlos` and
 * `carlosperezjuan`), and both orders of `firstName` and `lastName` when present, for names whose parts are stored separately.
 * Keep the original separators as well as word-boundary-aware and compact forms: lowercasing Greek sigma depends on
 * its surrounding characters. Folding removes separators afterward. Empty keys are dropped and duplicates collapsed.
 */
export function nameSearchKeys(name: string | null | undefined, firstName: string | null | undefined, lastName: string | null | undefined): string[] {
  const tokens = (name ?? '')
    .normalize('NFKC')
    .split(/[\p{White_Space}\p{Default_Ignorable_Code_Point}]+/u)
    .filter(Boolean);
  const keys = tokens.flatMap((_, i) => {
    const parts = [...tokens.slice(i), ...tokens.slice(0, i)];
    return [foldForSearch(parts.join(' ')), foldForSearch(parts.join(''))];
  });
  const first = foldForSearch(firstName);
  const last = foldForSearch(lastName);
  if (first && last) {
    for (const parts of [
      [lastName, firstName],
      [firstName, lastName],
    ]) {
      keys.push(foldForSearch(parts.join(' ')), foldForSearch(parts.join('').replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}]+/gu, '')));
    }
  }
  return [...new Set([foldForSearch(name), ...keys].filter(Boolean))];
}

/**
 * Wraps a text string into multiple lines, breaking on word boundaries.
 * Used to produce multi-line Chart.js axis labels (which accept `string[]`).
 * @param text - The label text to wrap
 * @param maxWidth - Maximum character width per line
 * @returns Array of line strings
 */
export function wrapLabel(text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines;
}

/**
 * Parse a value to integer, handling both string and number inputs.
 * Useful for v1 meetings which return numeric fields as strings.
 * @param value - The value to parse (string or number)
 * @returns The parsed integer, or undefined if the value is undefined, null, or cannot be parsed
 */
export function parseToInt(value: string | number | undefined | null): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'number') {
    return value;
  }
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? undefined : parsed;
}

/**
 * Convert a hyphen- or space-separated string to Title Case.
 * Example: `toTitleCase('executive-director')` → `'Executive Director'`.
 */
export function toTitleCase(value: string): string {
  return value
    .split(/[-\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Humanize a snake_case / kebab-case / camelCase field key into a readable
 * Title Case label. Used by the newsletter block-composer when a field schema
 * omits an explicit `label`.
 * Example: `humanizeFieldKey('blog_link')` → `'Blog Link'`.
 */
export function humanizeFieldKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim();
  return toTitleCase(spaced);
}

/**
 * Stable 0/1 parity for zebra-striping by row identity (not list position): positional
 * `index % 2` flips when a list filters and produces a `transition-colors` cross-fade on rows
 * the user didn't touch. Trade-off: adjacency isn't guaranteed alternating.
 */
export function stableKeyParity(key: string): 0 | 1 {
  let sum = 0;
  for (let i = 0; i < key.length; i++) sum += key.charCodeAt(i);
  return (sum & 1) as 0 | 1;
}

/**
 * Stable bucket for a key, for picking a palette entry by identity. Mixes every character
 * rather than seeding on the first one, so keys sharing an initial still spread across buckets.
 */
export function stableKeyIndex(key: string, buckets: number): number {
  if (buckets <= 0) return 0;
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(hash) % buckets;
}

/**
 * Splits plain text (e.g. a textarea-submitted comment) into paragraphs on blank lines.
 * Two or more consecutive line breaks (lines containing only spaces/tabs count as blank)
 * separate paragraphs; single line breaks are preserved inside the paragraph for the
 * template to render (e.g. via `whitespace-pre-line`). Paragraphs are trimmed and empty
 * results dropped, so empty/whitespace-only input returns `[]`.
 * @param text - The raw plain-text input
 * @returns One entry per paragraph, in source order
 */
export function splitIntoParagraphs(text: string): string[] {
  return text
    .split(/(?:\r?\n[ \t]*){2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

/**
 * Count the Unicode code points in a string (like Go's `len([]rune(s))`), so an emoji or
 * non-BMP char counts once where `String.length` would count its two UTF-16 units.
 * @param value - The string to measure
 * @returns The number of Unicode code points
 */
export function codePointLength(value: string): number {
  // The string iterator (via spread) walks by code point, so a surrogate pair counts once.
  return [...value].length;
}

/**
 * Count the UTF-8 bytes in a string (like Go's `len(s)`), so an accented letter counts two and an
 * emoji four. Works in the browser and in Node.
 * @param value - The string to measure
 * @returns The number of UTF-8 bytes
 */
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Mirror of the CLA backend's `utils.SanitizePlainText` for free-text a user sends upstream:
 * CR and CRLF become LF, other control characters are dropped, and the result is trimmed.
 * Validate the sanitized value, because the producer validates what it stores, not what was
 * typed — a control-character-only message is blank to it, and its length cap counts the
 * sanitized runes, so measuring the raw input rejects text the producer would accept.
 * @param value - The raw user-supplied text
 * @returns The text as the producer will store it
 */
export function sanitizePlainText(value: string): string {
  return (
    value
      .replace(/\r\n?/gu, '\n')
      // \p{Cc} is the Unicode control category, which is exactly what Go's `unicode.IsControl`
      // matches; newline and tab survive because the producer keeps them.
      .replace(/\p{Cc}/gu, (control) => (control === '\n' || control === '\t' ? control : ''))
      .trim()
  );
}

/**
 * Clip `next` to `max` code points by trimming only the region that changed vs `previous`, so a
 * mid-string insertion into a full field drops the excess input rather than unrelated trailing text.
 * @param previous - The last within-cap value (must itself be <= max code points)
 * @param next - The candidate value after an edit
 * @param max - The maximum allowed number of code points
 * @returns `next` unchanged when within the cap, otherwise clipped at the changed region to exactly `max`
 *
 * Known limitation: string-only prefix/suffix diffing can't distinguish a select-all replace from a
 * mid-selection replace, so an over-cap paste-over-selection that coincidentally shares a trailing (or
 * leading) code point with `previous` can displace one boundary code point. The result is still `<= max`
 * code points; a fully faithful fix needs the input's real selection range rather than a `(prev, next)` diff.
 */
export function capCodePointEdit(previous: string, next: string, max: number): string {
  const nextCP = [...next];
  if (nextCP.length <= max) return next;

  const prevCP = [...previous];
  // Common prefix, then common suffix (bounded so prefix and suffix never overlap in either string).
  let prefix = 0;
  while (prefix < prevCP.length && prefix < nextCP.length && prevCP[prefix] === nextCP[prefix]) prefix++;
  let suffix = 0;
  while (suffix < prevCP.length - prefix && suffix < nextCP.length - prefix && prevCP[prevCP.length - 1 - suffix] === nextCP[nextCP.length - 1 - suffix])
    suffix++;

  const allowedInsert = Math.max(0, max - prefix - suffix);
  const head = nextCP.slice(0, prefix);
  const inserted = nextCP.slice(prefix, prefix + allowedInsert);
  const tail = nextCP.slice(nextCP.length - suffix);
  return [...head, ...inserted, ...tail].join('');
}

/**
 * Truncate to at most `max` UTF-16 code units without *creating* a lone surrogate.
 * @param value - The string to truncate
 * @param max - The maximum number of UTF-16 code units
 * @returns `value` unchanged when within the cap, `''` when `max` is not a positive number, otherwise
 * clipped to `max` units (or `max - 1` when the cut would land inside a surrogate pair)
 *
 * The guarantee is about the cut, not about the input: a lone surrogate the caller already had is
 * carried through untouched, wherever it sits. Deliberate — this is a length cap, not a sanitiser,
 * and the callers that pass untrusted JSON (public registration, the AI prompt descriptors) need the
 * value they were given rather than a silently repaired one. Nothing downstream breaks on it either:
 * `JSON.stringify` has escaped lone surrogates as `\uXXXX` since ES2019. A caller that needs
 * well-formed UTF-16 has to ask for it explicitly, before or after this call.
 *
 * Deliberately measured in UTF-16 units rather than code points, unlike {@link codePointLength} and
 * {@link capCodePointEdit}. That matters where the truncated value is handed to `Validators.maxLength`
 * or a native `maxlength` attribute, both of which count UTF-16 units: truncating by code point would
 * let a string full of emoji pass a code-point cap and still fail the validator on the other side —
 * which, for the meeting composer's agenda, means an invalid form and a Save button that does nothing.
 * Callers whose value never reaches a form control (the AI prompt descriptors) get only the
 * no-new-lone-surrogate guarantee above, which is reason enough on its own.
 *
 * Surrogate pairs are the only unit kept whole — a cut can still split a ZWJ sequence or orphan a
 * combining mark. Honouring grapheme clusters would break parity with the UTF-16 counts these caps
 * exist to satisfy.
 */
export function truncateToUtf16Units(value: string, max: number): string {
  if (!(max > 0)) {
    return '';
  }

  if (value.length <= max) {
    return value;
  }

  // A high surrogate at the last kept position splits a pair only when the unit being cut is its low
  // half; drop it in that case rather than emit an unpaired code unit. Both halves are checked because
  // the guarantee is about the cut: a high surrogate the caller already had unpaired is not a pair
  // this function broke, and dropping it would discard a code unit of the value it was handed — the
  // opposite of the contract above.
  const lastKept = value.charCodeAt(max - 1);
  const firstDropped = value.charCodeAt(max);
  const splitsPair = lastKept >= 0xd800 && lastKept <= 0xdbff && firstDropped >= 0xdc00 && firstDropped <= 0xdfff;

  return value.slice(0, splitsPair ? max - 1 : max);
}

/**
 * Joins labels the way a sentence does — `"A"`, `"A and B"`, `"A, B and C"` — for user-facing copy
 * that names a variable number of fields. A plain `join(' and ')` reads as a chant past two items
 * ("Meeting ID and Email address and First name"), and a plain `join(', ')` drops the conjunction the
 * last item needs.
 *
 * No Oxford comma, matching the rest of the app's copy.
 */
export function joinAsSentenceList(labels: readonly string[]): string {
  if (labels.length < 2) {
    return labels[0] ?? '';
  }

  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/** Best-effort split of a display name into [firstName, lastName]; `null` parts when nothing usable (e.g. an email used as the name). */
export function splitDisplayName(name: string | null): [string | null, string | null] {
  const trimmed = (name ?? '').trim();
  if (!trimmed || trimmed.includes('@')) {
    return [null, null];
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return [parts[0], null];
  }
  return [parts[0], parts.slice(1).join(' ')];
}

/** Uppercases the first character only (unlike `toTitleCase`, the rest of the string is untouched). */
export function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Formats a raw snake_case tag for display (`ai_agents` -> `AI Agents`). Standalone so non-template
 * consumers share it with the `formatTag` pipe (rule: pipes wrap a function). Lives in the generic
 * bucket rather than a domain's utils: first written for Social Listening tags, it is also the
 * off-enum fallback for formation owner-team labels (#2689), and a domain util importing another
 * domain's module for a plain string transform drags that domain's constants along with it.
 */
export function formatTag(value: string): string {
  if (!value) {
    return '';
  }

  return value
    .split('_')
    .map((word) => (word === 'ai' ? 'AI' : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

/** Strips markdown syntax for plain-text contexts (e.g. a mailto: body): images dropped, links collapse to their label, emphasis/list/quote markers flattened. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/!\[[^\][]*\]\([^()]*\)/g, '')
    .replace(/\[([^\][]*)\]\([^()]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*{1,3}|_{1,3})(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')
    .replace(/^[\s]*[-*+]\s+/gm, '- ')
    .replace(/^[\s]*\d+\.\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
