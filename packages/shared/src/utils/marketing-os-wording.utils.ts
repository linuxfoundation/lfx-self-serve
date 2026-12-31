// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsBrandFieldChange, MarketingOsWordingPart } from '../interfaces/marketing-os.interface';

const TOKENS = /\s+|[\p{L}\p{N}]+(?:['’\-.,/][\p{L}\p{N}]+)*|[^\s]/gu;
/** Comparing word by word costs before × after. A longer passage is split once, around its change. */
const MOST_COMPARISONS = 1_000_000;

/** One passage with its edit marked: words that stay, words taken out and words put in, in reading order. Never tidied, so joining them gives both texts back. */
export function marketingOsWording(before: string, after: string): MarketingOsWordingPart[] {
  if (before === after) return before ? [{ kind: 'same', text: before }] : [];
  const a = before.match(TOKENS) ?? [];
  const b = after.match(TOKENS) ?? [];
  return joined(a.length * b.length > MOST_COMPARISONS ? around(a, b) : byWord(a, b));
}

function around(a: string[], b: string[]): MarketingOsWordingPart[] {
  const most = Math.min(a.length, b.length);
  let start = 0;
  let end = 0;
  while (start < most && a[start] === b[start]) start++;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [
    { kind: 'same', text: a.slice(0, start).join('') },
    { kind: 'removed', text: a.slice(start, a.length - end).join('') },
    { kind: 'added', text: b.slice(start, b.length - end).join('') },
    { kind: 'same', text: a.slice(a.length - end).join('') },
  ];
}

function byWord(a: string[], b: string[]): MarketingOsWordingPart[] {
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }
  const parts: MarketingOsWordingPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      parts.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
      parts.push({ kind: 'removed', text: a[i++] });
    } else {
      parts.push({ kind: 'added', text: b[j++] });
    }
  }
  return parts;
}

/** Joins what sits together, so a person reads one removed phrase and one added phrase. */
function joined(parts: MarketingOsWordingPart[]): MarketingOsWordingPart[] {
  const out: MarketingOsWordingPart[] = [];
  let removed = '';
  let added = '';
  let same = '';
  const flush = (): void => {
    if (removed) out.push({ kind: 'removed', text: removed });
    if (added) out.push({ kind: 'added', text: added });
    removed = '';
    added = '';
  };
  for (const part of parts) {
    if (part.kind === 'same') {
      same += part.text;
      continue;
    }
    // A space or a comma between two changes is too little to read as unchanged words.
    if (same && (removed || added) && !/[\p{L}\p{N}]/u.test(same)) {
      removed += same;
      added += same;
    } else if (same) {
      flush();
      out.push({ kind: 'same', text: same });
    }
    same = '';
    if (part.kind === 'removed') removed += part.text;
    else added += part.text;
  }
  flush();
  if (same) out.push({ kind: 'same', text: same });
  return out;
}

/** Match v2: only similar passages in their original positions are safe to mark inline. */
export function marketingOsMatchedPassages(before: string[], after: string[]): MarketingOsBrandFieldChange['passages'] {
  if (before.length !== after.length) return [];
  const pairs = before.map((text, i) => ({ from: text, to: after[i] })).filter(({ from, to }) => from !== to);
  if (pairs.some(({ from, to }) => before.includes(to) || !sameWording(from, to))) return [];
  return pairs.map(({ from, to }) => {
    const parts = marketingOsWording(from, to);
    const count = (kind: 'removed' | 'added') => parts.filter((part) => part.kind === kind).length;
    const counts = (['removed', 'added'] as const)
      .filter((kind) => count(kind))
      .map((kind) => `${count(kind)} ${kind}`)
      .join(' · ');
    return { parts, counts, factNote: factNote(from, to, parts) };
  });
}

function factNote(before: string, after: string, parts: MarketingOsWordingPart[]): string | null {
  const fact = changedFact(before, after, parts);
  if (!fact) return null;
  if (fact === 'name') return 'This suggestion changes a name. Check it first.';
  const replacement = replacedFact(before, after, fact);
  if (replacement) return `The ${fact} changes from ${replacement.from} to ${replacement.to}. Check it first.`;
  return fact === 'date' ? 'This suggestion changes wording around a date. Check it first.' : 'This suggestion changes a number. Check it first.';
}

/**
 * Whether the two read as one passage that was edited. Anything less certain keeps the two blocks
 * side by side, so nobody reads a new sentence as a small correction. A name or a two-word title is
 * a replacement rather than an edit, so it stays side by side too.
 */
function sameWording(before: string, after: string): boolean {
  if (!before.trim() || !after.trim() || before === after) return false;
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const a = words(before);
  const left = new Map<string, number>();
  for (const word of a) left.set(word, (left.get(word) ?? 0) + 1);
  const b = words(after);
  if (Math.min(a.length, b.length) < 3) return false;
  let shared = 0;
  for (const word of b) {
    const have = left.get(word) ?? 0;
    if (!have) continue;
    shared++;
    left.set(word, have - 1);
  }
  return shared > 0 && shared / Math.max(a.length, b.length) >= 0.3;
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = new RegExp(
  `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b|\\b${MONTH}\\s+\\d{1,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b|\\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|\\b(?:19|20)\\d{2}\\b`,
  'gi'
);
/**
 * A month on its own. "May" and "March" also start a sentence as plain words, so those two count only
 * inside one ("by May") or where a range or a label follows ("March – June", "May: launch").
 */
const MONTHS =
  /\b(?:January|February|April|June|July|August|September|October|November|December)\b|(?<=[\p{Ll}\p{N},;:(–—-]\s*)\b(?:March|May)\b|\b(?:March|May)\b(?=\s*[–—:-])/gu;
const NUMBERS = /\d+(?:[.,:]\d+)*%?/g;
const found = (text: string, what: RegExp) => (text.match(what) ?? []).map((each) => each.toLowerCase()).join('\n');
/** Capitalised words that do not just start a sentence. */
const names = (text: string) => (text.match(/(?<=[\p{Ll}\p{N},;:]\s+)\p{Lu}[\p{L}\p{N}]*/gu) ?? []).sort().join('\n');

/**
 * A number, date or name the suggestion changes, or a date it rewords right beside. A Brand check
 * can't know whether the new one is true, so the person is told to look before using it.
 */
function changedFact(before: string, after: string, parts: MarketingOsWordingPart[]): 'date' | 'number' | 'name' | null {
  if (!before.trim() || before === after) return null;
  if (found(before, DATE) !== found(after, DATE) || found(before, MONTHS) !== found(after, MONTHS)) return 'date';
  if (found(before, NUMBERS) !== found(after, NUMBERS)) return 'number';

  for (const [index, next] of parts.entries()) {
    if (!index || next.kind !== 'same' || parts[index - 1].kind === 'same') continue;
    // "on 12 March" to "by 12 March" keeps the date and changes what it means.
    const start = next.text.trimStart();
    DATE.lastIndex = 0;
    if (DATE.exec(start)?.index === 0) return 'date';
  }
  return names(before) === names(after) ? null : 'name';
}

/**
 * The one date or number that took another's place, as both are written. Null unless every other one
 * is still there, in the same order: with two of them changed, which became which is a guess.
 */
function replacedFact(before: string, after: string, fact: 'date' | 'number'): { from: string; to: string } | null {
  for (const what of fact === 'date' ? [DATE, MONTHS] : [NUMBERS]) {
    const old = before.match(what) ?? [];
    const now = after.match(what) ?? [];
    if (old.length !== now.length) return null;
    const moved = old.flatMap((from, index) => {
      const to = now[index] ?? '';
      return from.toLowerCase() === to.toLowerCase() ? [] : [{ from, to }];
    });
    if (moved.length) return moved.length === 1 ? moved[0] : null;
  }
  return null;
}
