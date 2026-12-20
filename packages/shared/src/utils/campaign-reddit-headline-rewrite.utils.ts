// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_GENERATED_HEADLINE_MAX_CHARS } from '../constants/campaign.constants';
import { RedditHeadlineRewriteTarget } from '../interfaces/campaign.interface';
import { fitCopyToSentence } from './campaign-google-brief-check.utils';
import { endsGoogleSentence } from './campaign-google-description-rewrite.utils';

/**
 * The generated Reddit headlines to send back to the model once (#7476): each one with no whole sentence inside
 * {@link REDDIT_GENERATED_HEADLINE_MAX_CHARS}. `checkRedditGeneratedVariants` leaves such a headline out rather than
 * ship a word-cut fragment, so a brief whose every headline is one long sentence came back with no Reddit copy at all.
 * A headline that can be cut back to an earlier whole sentence is not sent: the check keeps that sentence.
 * Anything that is not an object with a non-blank string `headline` is skipped.
 */
export function redditHeadlinesToRewrite(variants: readonly unknown[]): RedditHeadlineRewriteTarget[] {
  return variants.flatMap((variant, index) => {
    if (variant === null || typeof variant !== 'object' || Array.isArray(variant)) return [];
    const headline = (variant as Record<string, unknown>)['headline'];
    if (typeof headline !== 'string') return [];
    const text = headline.trim();
    return text !== '' && fitCopyToSentence(text, REDDIT_GENERATED_HEADLINE_MAX_CHARS).wordCut ? [{ index, text }] : [];
  });
}

/**
 * The system and user prompts for the one call that rewrites {@link redditHeadlinesToRewrite}'s headlines (#7476). Each
 * headline is numbered, and the answer is a JSON array of the rewrites in the same order. The framing names no program
 * type: it runs on event and course briefs alike, and a rewrite only shortens its own headline.
 */
export function redditHeadlineRewritePrompt(targets: readonly RedditHeadlineRewriteTarget[]): { system: string; user: string } {
  const max = REDDIT_GENERATED_HEADLINE_MAX_CHARS;
  const system = [
    'You shorten Reddit ad headlines.',
    `Rewrite each numbered headline as ONE complete sentence of at most ${max} characters, ending in a full stop, question mark or exclamation mark.`,
    'Keep the event or course name it gives, its meaning and its facts. Add no date, price, discount, urgency or claim that the headline does not already make.',
    'Never use em dashes or en dashes.',
    'Count the characters of every rewrite before you answer.',
    'Answer with only a JSON array of strings, one rewrite per headline, in the same order, with no other text.',
  ].join(' ');
  const user = targets.map((target, index) => `${index + 1}. ${JSON.stringify(target.text)}`).join('\n');
  return { system, user };
}

/**
 * The rewrites to keep, each as its target with the new text (#7476). A rewrite is kept only when it fits
 * {@link REDDIT_GENERATED_HEADLINE_MAX_CHARS} and ends as a full sentence does; any other answer for a headline keeps the
 * original, which `checkRedditGeneratedVariants` then leaves out as before. An answer that is not an array of the
 * targets' length keeps every original, since its headlines cannot be matched to theirs.
 */
export function acceptedRedditHeadlineRewrites(targets: readonly RedditHeadlineRewriteTarget[], answer: unknown): RedditHeadlineRewriteTarget[] {
  if (!Array.isArray(answer) || answer.length !== targets.length) return [];
  return targets.flatMap((target, index) => {
    const rewrite = answer[index];
    if (typeof rewrite !== 'string') return [];
    const text = rewrite.trim();
    if (text === '' || text.length > REDDIT_GENERATED_HEADLINE_MAX_CHARS || !endsGoogleSentence(text)) return [];
    return [{ ...target, text }];
  });
}
