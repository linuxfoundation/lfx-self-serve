// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GENERATED_GOOGLE_COPY_WIDTHS, googleAdsToLower, googleAdsTrimSpace } from '../constants/campaign.constants';
import { GoogleBriefEventFacts, GoogleCopyRule, GoogleCopyRuleRewriteBlocks, GoogleCopyRuleRewriteTarget } from '../interfaces/campaign.interface';
import { fitAdCopyToWidth } from './campaign-ad-copy.utils';
import { fitGoogleDescriptions } from './campaign-google-brief-check.utils';
import { googleCopyRuleBreaks, repairGoogleCopyPunctuation } from './campaign-google-copy-rules.utils';
import { endsGoogleSentence } from './campaign-google-description-rewrite.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The brief's Google lines that break the paid-media reviewer's ad copy rules (#6995, A6) are sent back to the model, up to
 * `GOOGLE_COPY_RULE_REWRITE_ATTEMPTS` times (#7145), to be rewritten (#7096, the rules doc's "regenerate failing assets"), instead of only being dropped by `truncateAdCopy`.
 * These helpers find the lines, build the prompt and decide which rewrites are kept. Pure, so the proxy uses them and they
 * are tested without it.
 */

/** Each field's width in each block: the widths the brief's copy is fitted to (`GENERATED_GOOGLE_COPY_WIDTHS`). */
const WIDTHS: Record<GoogleCopyRuleRewriteTarget['list'], Record<GoogleCopyRuleRewriteTarget['field'], number>> = {
  search: {
    headlines: GENERATED_GOOGLE_COPY_WIDTHS.searchHeadline,
    long_headlines: GENERATED_GOOGLE_COPY_WIDTHS.displayLongHeadline,
    descriptions: GENERATED_GOOGLE_COPY_WIDTHS.searchDescription,
  },
  demandGen: {
    headlines: GENERATED_GOOGLE_COPY_WIDTHS.demandGenHeadline,
    long_headlines: GENERATED_GOOGLE_COPY_WIDTHS.displayLongHeadline,
    descriptions: GENERATED_GOOGLE_COPY_WIDTHS.demandGenDescription,
  },
};

const FIELDS: readonly GoogleCopyRuleRewriteTarget['field'][] = ['headlines', 'long_headlines', 'descriptions'];

/** What each rule asks of a rewrite, in the prompt. */
const RULE_ASKS: Record<GoogleCopyRule, string> = {
  urgency: 'no early bird, discount, price, urgency or scarcity wording, such as "early bird", "save $200", "last chance" or "limited seats"',
  scholarship: 'no scholarships, financial aid or travel funding',
  'other-event': "no other event's name or city",
  'other-year': "no year other than the event's own",
  punctuation: 'no em dashes, horizontal bars or pipes',
  'parent-org': 'no "Linux Foundation": this event belongs to a project',
};

/** A field's name in the prompt. */
const FIELD_NAMES: Record<GoogleCopyRuleRewriteTarget['field'], string> = {
  headlines: 'headline',
  long_headlines: 'long headline',
  descriptions: 'description',
};

/**
 * Every headline, long headline and description in `blocks` that still breaks a rule once its punctuation is repaired
 * ({@link repairGoogleCopyPunctuation}), with the rules it breaks. A punctuation break alone is never a target: the repair
 * already fixes it.
 */
export function googleCopyRuleRewriteTargets(blocks: GoogleCopyRuleRewriteBlocks, event: Partial<GoogleBriefEventFacts>): GoogleCopyRuleRewriteTarget[] {
  const targets: GoogleCopyRuleRewriteTarget[] = [];
  for (const list of ['search', 'demandGen'] as const) {
    const block = blocks[list];
    for (const field of FIELDS) {
      const lines = block?.[field];
      if (!Array.isArray(lines)) continue;
      lines.forEach((line: unknown, index) => {
        if (typeof line !== 'string') return;
        const breaks = googleCopyRuleBreaks(repairGoogleCopyPunctuation(line), event);
        if (breaks.length > 0) targets.push({ list, field, index, text: line, maxWidth: WIDTHS[list][field], breaks });
      });
    }
  }
  return targets;
}

/** The prompt for one round's call, which rewrites every target of that round, numbered in order, with the rule each breaks. */
export function googleCopyRuleRewritePrompt(
  targets: readonly GoogleCopyRuleRewriteTarget[],
  event: Partial<GoogleBriefEventFacts>
): { system: string; user: string } {
  const system = [
    "You rewrite Google Ads lines for an event so they follow the paid-media reviewer's ad copy rules.",
    'Each numbered line breaks the rules named beside it. Rewrite it to keep its meaning and break none of them.',
    'Keep each rewrite within its character limit. A full-width character, such as Chinese, Japanese or Korean, counts as two. A description stays one complete sentence that ends with a full stop.',
    "Use only the event's facts given. Never add discounts, prices, urgency, scholarships, other events, other years, em dashes or pipes.",
    'Answer with only a JSON array of the rewritten lines, as strings, in the order given.',
  ].join('\n');
  const facts = [
    `Event: ${JSON.stringify(event.name ?? '')}`,
    event.city ? `City: ${JSON.stringify(event.city)}` : '',
    event.dates ? `Dates: ${JSON.stringify(event.dates)}` : '',
  ].filter((line) => line !== '');
  const lines = targets.map((target, i) => {
    const asks = [...new Set(target.breaks.map((found) => RULE_ASKS[found.rule]))].join('; ');
    const found = target.breaks.map((b) => JSON.stringify(b.match)).join(', ');
    return `${i + 1}. (${FIELD_NAMES[target.field]}, at most ${target.maxWidth} characters; ${asks}; breaks on ${found}) ${JSON.stringify(target.text)}`;
  });
  return { system, user: [...facts, '', 'Lines:', ...lines].join('\n') };
}

/**
 * The rewrites from the model's `answer` that are kept (#7096): the answer must be an array with one entry per target,
 * or nothing is kept. A rewrite is kept when, once trimmed and repaired, it is non-empty, fits the target's width
 * (full-width characters counting two), breaks no rule, ends as a full sentence when it is a description, and repeats no
 * other line of its field in `blocks`, or another kept rewrite, ignoring case. Each kept rewrite names where it goes.
 */
export function acceptedGoogleCopyRuleRewrites(
  targets: readonly GoogleCopyRuleRewriteTarget[],
  answer: unknown,
  blocks: GoogleCopyRuleRewriteBlocks,
  event: Partial<GoogleBriefEventFacts>
): Pick<GoogleCopyRuleRewriteTarget, 'list' | 'field' | 'index' | 'text'>[] {
  if (!Array.isArray(answer) || answer.length !== targets.length) return [];
  const taken = new Map<string, Set<string>>();
  const takenIn = (target: GoogleCopyRuleRewriteTarget): Set<string> => {
    const key = `${target.list}.${target.field}`;
    let seen = taken.get(key);
    if (seen === undefined) {
      const lines = blocks[target.list]?.[target.field];
      // Only the lines truncateAdCopy will keep: one still breaking a rule is replaced here or dropped by its rule check, so it
      // never ships and must not refuse a rewrite. Each is keyed as truncateAdCopy will leave it: repaired, then fitted to
      // the field's width. An over-wide line is kept under both its whole and its fitted form, so a rewrite matching the
      // line it will be cut to is refused too.
      const maxWidth = WIDTHS[target.list][target.field];
      const fit = (line: string): string =>
        target.field === 'descriptions'
          ? (fitGoogleDescriptions([line], { maxWidth, minLines: 1, charWidth: googleAdsTextWeight })[0] ?? '')
          : fitAdCopyToWidth(line, maxWidth, googleAdsTextWeight);
      seen = new Set(
        (Array.isArray(lines) ? lines : [])
          .filter((line): line is string => typeof line === 'string')
          .map((line) => repairGoogleCopyPunctuation(googleAdsTrimSpace(line)))
          .filter((line) => googleCopyRuleBreaks(line, event).length === 0)
          .flatMap((line) => [line, fit(line)].map((form) => googleAdsToLower(googleAdsTrimSpace(form))))
          .filter((key) => key !== '')
      );
      taken.set(key, seen);
    }
    return seen;
  };
  return targets.flatMap((target, i) => {
    const value: unknown = answer[i];
    if (typeof value !== 'string') return [];
    const text = repairGoogleCopyPunctuation(googleAdsTrimSpace(value));
    if (text === '' || googleAdsTextWeight(text) > target.maxWidth || googleCopyRuleBreaks(text, event).length > 0) return [];
    if (target.field === 'descriptions' && !endsGoogleSentence(text)) return [];
    const seen = takenIn(target);
    const key = googleAdsToLower(text);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ list: target.list, field: target.field, index: target.index, text }];
  });
}
