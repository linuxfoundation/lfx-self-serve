// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { googleAdsTrimSpace } from '../constants/campaign.constants';
import { GoogleDescriptionRewriteList, GoogleDescriptionRewriteTarget } from '../interfaces/campaign.interface';
import { googleShortDescriptionCut } from './campaign-google-brief-check.utils';
import { googleDescriptionSpan } from './campaign-google-copy-jobs.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * A full sentence's end: a full stop, question mark or exclamation mark, ASCII or the CJK `。！？` the description fitter
 * also ends a sentence on, then at most one closing quote or bracket.
 */
const ENDS_SENTENCE = /[.!?。！？]["')\]”’」』）]?$/u;

/** Whether `text` ends as a full sentence ({@link ENDS_SENTENCE}); shared with the copy rule rewrite (#7096). */
export function endsGoogleSentence(text: string): boolean {
  return ENDS_SENTENCE.test(text);
}

/**
 * The generated Google descriptions to send back to the model once (#7088): each line over its ad's limit.
 *
 * The copy prompt asks for 80 to 88 of 90 characters, the paid-media reviewer's span, which leaves little room for the
 * model's miscounts. A line past the limit would otherwise be cut back to its last whole sentence, or dropped, by
 * `fitGoogleDescriptions`. A blank line, or one that is not a string, is skipped. Widths are Google's display widths
 * ({@link googleAdsTextWeight}), measured on the trimmed line.
 *
 * The line {@link googleShortDescriptionCut} would cut back to a whole sentence of `shortWidth` or fewer is never sent,
 * judged as if no line were short yet: it is how a brief gets the short description Performance Max needs (#5494,
 * #6850), and a rewrite to 80 characters would take it away. It is kept back even beside a short line, because that
 * line can still be dropped later by the copy rules or the date check, after which this one is the fallback.
 */
export function googleDescriptionsToRewrite(
  ads: { search?: GoogleDescriptionRewriteList; demandGen?: GoogleDescriptionRewriteList },
  shortWidth: number
): GoogleDescriptionRewriteTarget[] {
  // Short lines blanked, index kept, so the cut names the line it would use even when a short one is already there.
  const withoutShort = (ad: GoogleDescriptionRewriteList | undefined): unknown[] =>
    (ad?.lines ?? []).map((line) => (typeof line === 'string' && googleAdsTextWeight(googleAdsTrimSpace(line)) <= shortWidth ? '' : line));
  const shortSource = googleShortDescriptionCut(withoutShort(ads.search), withoutShort(ads.demandGen), shortWidth, googleAdsTextWeight);
  return (['search', 'demandGen'] as const).flatMap((list) => {
    const ad = ads[list];
    if (!ad) return [];
    return ad.lines.flatMap((line, index) => {
      if (typeof line !== 'string' || (shortSource?.list === list && shortSource.index === index)) return [];
      const text = googleAdsTrimSpace(line);
      return text !== '' && googleAdsTextWeight(text) > ad.maxWidth ? [{ list, index, text, maxWidth: ad.maxWidth }] : [];
    });
  });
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
    'Count the characters of every rewrite before you answer, as Google counts them: a full-width character (Chinese, Japanese or Korean) counts as two.',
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
    if (text === '' || googleAdsTextWeight(text) > target.maxWidth || !endsGoogleSentence(text)) return [];
    return [{ ...target, text }];
  });
}
