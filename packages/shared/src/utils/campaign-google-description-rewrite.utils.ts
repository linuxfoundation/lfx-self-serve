// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { googleAdsTrimSpace } from '../constants/campaign.constants';
import { GoogleDescriptionRewriteList, GoogleDescriptionRewriteTarget } from '../interfaces/campaign.interface';
import { googleDescriptionSpan } from './campaign-google-copy-jobs.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/** A full sentence's end: a full stop, question mark or exclamation mark, then at most a closing quote or bracket. */
const ENDS_SENTENCE = /[.!?]["')\]”’]?$/u;

/**
 * The generated Google descriptions to send back to the model once (#7088): each line over its list's limit.
 *
 * The copy prompt asks for 80 to 88 of 90 characters, the paid-media reviewer's span, which leaves little room for the
 * model's miscounts. A line past the limit would otherwise be cut back to its last whole sentence, or dropped, by
 * `fitGoogleDescriptions`. A blank line, or one that is not a string, is skipped. Widths are Google's display widths
 * ({@link googleAdsTextWeight}), measured on the trimmed line.
 */
export function googleDescriptionsToRewrite(lists: readonly GoogleDescriptionRewriteList[]): GoogleDescriptionRewriteTarget[] {
  return lists.flatMap(({ lines, maxWidth }, list) =>
    lines.flatMap((line, index) => {
      if (typeof line !== 'string') return [];
      const text = googleAdsTrimSpace(line);
      return text !== '' && googleAdsTextWeight(text) > maxWidth ? [{ list, index, text, maxWidth }] : [];
    })
  );
}

/**
 * The system and user prompts for the one call that rewrites {@link googleDescriptionsToRewrite}'s lines (#7088). Each line
 * is numbered with the span it should land in, and the answer is a JSON array of the rewrites in the same order. The
 * framing names no program type: it runs on event and course briefs alike, and a rewrite only shortens its own line.
 */
export function googleDescriptionRewritePrompt(targets: readonly GoogleDescriptionRewriteTarget[]): { system: string; user: string } {
  const system = [
    'You shorten Google Ads descriptions.',
    'Rewrite each numbered line as ONE complete sentence inside the character span shown for it, ending in a full stop.',
    'Keep its meaning and its facts. Add no date, price, discount, urgency or claim that the line does not already make.',
    'Count the characters of every rewrite before you answer.',
    'Answer with only a JSON array of strings, one rewrite per line, in the same order, with no other text.',
  ].join(' ');
  const user = targets
    .map((target, index) => {
      const span = googleDescriptionSpan(target.maxWidth);
      return `${index + 1}. (${span.floor} to ${span.ceiling} characters) ${JSON.stringify(target.text)}`;
    })
    .join('\n');
  return { system, user };
}

/**
 * The rewrites to keep, each as its target with the new text (#7088). A rewrite is kept only when it fits its target's
 * limit and ends as a full sentence does; any other answer for a line keeps the original, which the fitting then handles
 * as before. An answer that is not an array of the targets' length keeps every original, since its lines cannot be
 * matched to theirs.
 */
export function acceptedGoogleDescriptionRewrites(targets: readonly GoogleDescriptionRewriteTarget[], answer: unknown): GoogleDescriptionRewriteTarget[] {
  if (!Array.isArray(answer) || answer.length !== targets.length) return [];
  return targets.flatMap((target, index) => {
    const rewrite = answer[index];
    if (typeof rewrite !== 'string') return [];
    const text = googleAdsTrimSpace(rewrite);
    if (text === '' || googleAdsTextWeight(text) > target.maxWidth || !ENDS_SENTENCE.test(text)) return [];
    return [{ ...target, text }];
  });
}
