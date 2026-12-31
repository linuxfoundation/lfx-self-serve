// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsWordingPart } from '../interfaces/marketing-os.interface';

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
