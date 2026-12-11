// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The text rules every marketing print shares: parts joined with the middle
// dot (MKTG_PRINT_DOT), and a figure printed with its thousands separators.
// On its own so the constants file exports values only and the plan utils
// and the print utils both import it without a cycle (mktg-print.utils.ts
// imports the layout utils, which must not import the print utils back).

import { MKTG_PRINT_DOT } from '../constants/mktg-print.constants';

/**
 * Parts joined with the middle dot, each trimmed, the empty ones left out: `Goal 1 · Events`. The default is the
 * prints' plain dot; the framework book passes its own, FRAMEWORK_PORTRAIT_SEP.
 */
export function mktgPrintJoin(parts: readonly string[], dot: string = MKTG_PRINT_DOT): string {
  return parts
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(dot);
}

/**
 * The whole-label forms of a key number's label that names a calendar year, so the figure beside it is a date, not a count.
 * A label matches when one form matches all of it (trimmed, any case):
 * - `founded` or `since` as the first word or the whole label: `Founded`, `Founded in`, `Since`, `Since open source began`;
 * - `established` or `est.` alone, or with `in`: `Established`, `Est.`, `Established in` (never `Est. members`, an estimate);
 * - `year` alone, or as the first word with `founded`, `established`, `founding` or `establishment` as the last: `Year`,
 *   `Year founded`, `Year of establishment`, `the year the foundation was founded`;
 * - one word before `year`, with or without `the`: `Founding year`, `The founding year`, `Launch year` (never `Per year`,
 *   `Every year`, `Last year`, `Previous year`, `Current year` and the like, which count over a year);
 * - one word, or a subject and `was`, before `founded` or `established`: `Project founded`, `The project was founded`,
 *   `Foundation established in`;
 * - one or two words before a final `since`: `Open source since`, `Member since`.
 * A label that only mentions a year or a start inside a longer phrase (`downloads per year`, `members added since launch`,
 * `audits published every year since`, `downloads per year since the project was founded`) counts something, and its
 * figure is separated.
 */
const YEAR_LABEL_FORMS: readonly RegExp[] = [
  /^(?:founded|since)(?:\s|$)/i,
  /^(?:established|est\.?)(?:\s+in)?$/i,
  /^(?:the\s+)?year(?:\s+.*\b(?:founded|established|founding|establishment))?$/i,
  /^(?:the\s+)?(?!(?:per|every|each|a|an|one|this|that|last|next|previous|prior|current|following)\s)\S+\s+year$/i,
  /^(?:the\s+)?(?:\S+\s+)?(?:was\s+)?(?:founded|established)(?:\s+in)?$/i,
  /^(?:\S+\s+){1,2}since$/i,
];

/**
 * A key number's figure as it prints: a purely numeric one gets thousands separators ("1000" → "1,000", "$8000" → "$8,000",
 * "10000+" → "10,000+", "1234.5" → "1,234.5"); one already separated, a percentage, and anything that is not a plain number
 * print as stored (the editor's rule, 7 Nov 2026: separators on figures, the rest untouched). A year prints as stored only
 * when it is one: a bare four-digit 1900–2099 integer as the whole value AND a label that names a calendar year
 * (`YEAR_LABEL_FORMS`: `Founded`, `Since`, `Year established`, never a label that merely mentions a year, such as
 * `downloads per year`); a count of 2,000 under any other label is separated (the editor's S1 read of 33584d0ea, where the
 * year rule took the overfull record's "2000" for a date). US grouping: the printed strings are US English (the editor's spelling
 * rule), and `Intl` is not reached for, so the server and the browser print the same string.
 */
export function mktgPrintFigure(figure: string, label = ''): string {
  const trimmed = figure.trim();
  const match = /^([$€£]?)(\d+)(\.\d+)?([+%]?)$/.exec(trimmed);
  if (!match) return trimmed;
  const [, currency, integer, fraction = '', suffix] = match;
  if (suffix === '%' || integer.length < 4) return trimmed;
  const bareYear = currency === '' && fraction === '' && suffix === '' && /^(19|20)\d\d$/.test(integer);
  const trimmedLabel = label.trim();
  if (bareYear && YEAR_LABEL_FORMS.some((form) => form.test(trimmedLabel))) return trimmed;
  const grouped: string[] = [];
  for (let end = integer.length; end > 0; end -= 3) grouped.unshift(integer.slice(Math.max(0, end - 3), end));
  return `${currency}${grouped.join(',')}${fraction}${suffix}`;
}
