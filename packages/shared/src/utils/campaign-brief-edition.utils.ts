// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignEventDetails } from '../interfaces/campaign.interface';

/** What the edition rules read from a brief's event details. */
export type CampaignBriefEditionFacts = Pick<CampaignEventDetails, 'dates' | 'name' | 'slug'>;

const YEAR_IN_TEXT = /\b(20\d{2})\b/;
const YEAR_SUFFIX = /-(20\d{2})$/;

/**
 * The year of the event edition a brief is about, or `null` when nothing names one.
 *
 * Read from the event's dates first, as they name the edition itself. If the dates carry no year, the
 * event name is tried ("KubeCon EU 2027"), then a year already at the end of the slug. The first year
 * in the text wins, so a run across New Year belongs to the year it starts in.
 */
export function campaignEventEditionYear(details: CampaignBriefEditionFacts): number | null {
  for (const text of [details.dates, details.name]) {
    const match = YEAR_IN_TEXT.exec(text ?? '');
    if (match) {
      return Number(match[1]);
    }
  }
  const suffix = YEAR_SUFFIX.exec(details.slug ?? '');
  return suffix ? Number(suffix[1]) : null;
}

/**
 * The slug a newly generated event brief is saved under: the generated slug with the edition year
 * appended (`kubecon-cloudnativecon-europe` + 2027 → `kubecon-cloudnativecon-europe-2027`).
 *
 * A brief is keyed on `(project, event_slug, delivery_type, stage)`, and event pages are reused
 * every year, so a year-less slug filed every edition on one row: last year's brief blocked this
 * year's, and its campaigns were returned as this year's. Unchanged when the slug is empty, already
 * ends in a year, or no edition year is known.
 */
export function campaignEditionBriefSlug(slug: string, year: number | null): string {
  if (slug.trim() === '' || year === null || YEAR_SUFFIX.test(slug)) {
    return slug;
  }
  return `${slug}-${year}`;
}

/**
 * Whether a stored brief is for an edition held in an earlier year than `currentYear`.
 *
 * The Plan tab's URL lookup runs before generation, so it cannot know which edition the user is
 * planning. A brief whose own dates are in a past year, though, cannot be this one, so the lookup
 * skips it instead of offering it to edit. A brief that names no year is not skipped.
 */
export function campaignBriefIsEarlierEdition(saved: CampaignBriefEditionFacts, currentYear: number): boolean {
  const year = campaignEventEditionYear(saved);
  return year !== null && year < currentYear;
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
