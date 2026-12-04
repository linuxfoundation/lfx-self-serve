// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignBriefEditionFacts } from '../interfaces/campaign.interface';
import { campaignEventStartDate } from './campaign.utils';

const YEAR_IN_TEXT = /\b(20\d{2})\b/;
/** A year as a whole slug segment: `kubecon-europe-2027`, `open-source-summit-2027-japan`. */
const YEAR_IN_SLUG = /(?:^|-)(20\d{2})(?:-|$)/;

/** How long after an edition starts its Post-Event send is still planned for it: half the yearly cycle. */
const POST_EVENT_EDITION_WINDOW_DAYS = 183;

/**
 * The year of the event edition a brief is about, or `null` when nothing names one.
 *
 * From the event's start date first (`campaignEventStartDate`), so a run across New Year belongs to
 * the year it starts in, however its dates are written. When the dates name no full day, the first
 * year in the dates, then in the event name ("KubeCon EU 2027"), then a year segment of the slug.
 */
export function campaignEventEditionYear(details: CampaignBriefEditionFacts): number | null {
  const start = campaignEventStartDate(details.dates);
  if (start !== null) {
    return Number(start.slice(0, 4));
  }
  for (const text of [details.dates, details.name]) {
    const match = YEAR_IN_TEXT.exec(text ?? '');
    if (match) {
      return Number(match[1]);
    }
  }
  const segment = YEAR_IN_SLUG.exec(details.slug ?? '');
  return segment ? Number(segment[1]) : null;
}

/**
 * The slug a newly generated event brief is saved under: the generated slug with the edition year
 * appended (`kubecon-cloudnativecon-europe` + 2027 → `kubecon-cloudnativecon-europe-2027`).
 *
 * A brief is keyed on `(project, event_slug, delivery_type, stage)`, and event pages are reused
 * every year, so a year-less slug filed every edition on one row: last year's brief blocked this
 * year's, and its campaigns were returned as this year's. Unchanged when the slug is empty, already
 * names a year as one of its segments, or no edition year is known.
 */
export function campaignEditionBriefSlug(slug: string, year: number | null): string {
  if (slug.trim() === '' || year === null || YEAR_IN_SLUG.test(slug)) {
    return slug;
  }
  return `${slug}-${year}`;
}

/**
 * A page slug with its edition year moved from `fromYear` to `toYear`, after the event's dates were
 * corrected on the review step (#6654). A slug that names the old year as a segment
 * (`kubecon-europe-2026`) would otherwise keep it, since {@link campaignEditionBriefSlug} leaves a
 * year-bearing slug alone, and the brief would be saved over the earlier edition's. Unchanged when
 * either year is unknown, they are the same, or the slug does not name `fromYear`.
 */
export function campaignEditedEditionSlug(slug: string, fromYear: number | null, toYear: number | null): string {
  if (fromYear === null || toYear === null || fromYear === toYear) {
    return slug;
  }
  return slug
    .split('-')
    .map((segment) => (segment === String(fromYear) ? String(toYear) : segment))
    .join('-');
}

/**
 * Whether a stored brief is for an edition that has already started by `now`, so it cannot be the
 * one being planned.
 *
 * The Plan tab's URL lookup runs before generation, so it cannot know which edition the user is
 * planning, but it does know what has already happened: KubeCon EU 2026 (March 2026) is not the
 * edition planned in December 2026. Read from the brief's start date (`campaignEventStartDate`).
 * When its dates name no full day, a year before `now`'s counts as earlier. A brief that names no
 * year at all is not skipped.
 *
 * A Post-Event send (thank-you, recordings) is planned after its edition has started, so for it
 * only an edition that started more than {@link POST_EVENT_EDITION_WINDOW_DAYS} days ago is earlier:
 * the one that just ran stays on offer, and last year's, about twelve months back, does not. With no
 * full day, a year before last counts as earlier.
 */
export function campaignBriefIsEarlierEdition(saved: CampaignBriefEditionFacts, now: Date, postEvent = false): boolean {
  const start = campaignEventStartDate(saved.dates);
  if (start !== null) {
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (postEvent ? POST_EVENT_EDITION_WINDOW_DAYS : 0));
    const pad = (value: number): string => String(value).padStart(2, '0');
    return start < `${cutoff.getFullYear()}-${pad(cutoff.getMonth() + 1)}-${pad(cutoff.getDate())}`;
  }
  const year = campaignEventEditionYear(saved);
  return year !== null && year < now.getFullYear() - (postEvent ? 1 : 0);
}

/**
 * The slug a freshly generated brief should be saved under, given the brief the URL lookup offered.
 *
 * Normally the edition slug ({@link campaignEditionBriefSlug}). The exception is a brief saved
 * before edition years were added: when the offered brief sits under the generated year-less slug
 * and is for the same edition (its year matches, or either side names none), its key is kept.
 * That way the save meets that brief as it always did (Open to edit, Replace) and does not file a
 * second brief, and with it a second set of campaigns, for the same edition.
 */
export function campaignGeneratedBriefSlug(generated: CampaignBriefEditionFacts, offered: CampaignBriefEditionFacts | null): string {
  const year = campaignEventEditionYear(generated);
  const editionSlug = campaignEditionBriefSlug(generated.slug, year);
  if (offered === null || editionSlug === generated.slug || offered.slug !== generated.slug) {
    return editionSlug;
  }
  const offeredYear = campaignEventEditionYear(offered);
  return offeredYear === null || offeredYear === year ? generated.slug : editionSlug;
}
