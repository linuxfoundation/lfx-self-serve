// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignBriefEditionFacts, CampaignBriefLookupHit, CampaignUpcomingEvent } from '../interfaces/campaign.interface';
import { campaignEventStartDate } from './campaign.utils';
import { campaignEventAddress } from './campaign-event-address.utils';

const YEAR_IN_TEXT = /\b(20\d{2})\b/;
/** A year as a whole slug segment: `kubecon-europe-2027`, `open-source-summit-2027-japan`. */
const YEAR_IN_SLUG = /(?:^|-)(20\d{2})(?:-|$)/;

/** How long after an edition starts its Post-Event send is still planned for it: half the yearly cycle. */
const POST_EVENT_EDITION_WINDOW_DAYS = 183;

/**
 * How far ahead of its own edition a Post-Event send may be drafted and still meet that edition's brief. Kept well
 * under half a year, so it never overlaps {@link POST_EVENT_EDITION_WINDOW_DAYS} across a yearly cycle: next year's
 * edition is never on offer while this year's still is (#6666).
 */
const POST_EVENT_ADVANCE_DRAFT_DAYS = 60;

/**
 * The edition an event picked from the upcoming-events list is, as the facts `campaignBriefIsOtherEdition` compares (#6851).
 *
 * The saved-brief lookup runs before generation and knows only the URL, which every edition of a yearly event shares, so
 * it offers the nearest year key holding a brief for an edition that has not started (#6885), whichever edition was
 * picked: the 2027 brief for a pick of KubeCon Europe 2028. A picked event names its edition by its start date, which this carries as `dates`; `null` when the event has no start
 * date the date reader can place, so the lookup keeps its URL-only behaviour.
 */
export function campaignPickedEditionFacts(event: Pick<CampaignUpcomingEvent, 'name' | 'startDate'>): CampaignBriefEditionFacts | null {
  const dates = typeof event.startDate === 'string' ? event.startDate.trim() : '';
  if (campaignEventStartDate(dates) === null) return null;
  return { name: event.name, dates, slug: '' };
}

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
 * Whether a stored brief names no edition at all: no dates with a year, no year in its event name, no year segment in
 * its key ({@link campaignEventEditionYear} is `null`).
 *
 * Such a brief cannot be judged another edition ({@link campaignBriefIsEarlierEdition} keeps it), but it cannot be
 * shown to be this one either. The Plan tab's URL lookup therefore keeps looking past it through the edition keys,
 * offers a dated brief found there, and falls back to this one only when none is (#6803). An undated legacy brief
 * under the year-less key otherwise hid the approved brief for the edition being planned (KubeCon EU 2027).
 */
export function campaignBriefNamesNoEdition(details: CampaignBriefEditionFacts): boolean {
  return campaignEventEditionYear(details) === null;
}

/**
 * Whether the Plan tab's URL lookup asks the next key after `found` (#5492, #6803): after a miss, and after a held answer,
 * which is kept while the later keys are asked: a brief that names no edition ({@link campaignBriefNamesNoEdition}), and,
 * given `currentYear`, an answer under this year's key the started-edition skip cannot judge (#6885). A failed request
 * (`null`) and any other answer stop the lookup.
 */
export function campaignBriefLookupKeepsLooking(found: CampaignBriefLookupHit, currentYear?: number): boolean {
  const result = found.result;
  return result !== null && (result.status === 'none' || isHeldHit(found, currentYear));
}

/**
 * Which answer the URL lookup keeps after asking the next key (#6803, #6885). A held answer (see
 * {@link campaignBriefLookupKeepsLooking}) is kept when the next key misses or its request fails; any other answer there
 * (a dated brief, or an unreadable one, which is that edition's row and the save would meet it) takes its place.
 * Otherwise the next answer is the answer.
 */
export function campaignBriefLookupPick(held: CampaignBriefLookupHit, next: CampaignBriefLookupHit, currentYear?: number): CampaignBriefLookupHit {
  return isHeldHit(held, currentYear) && (next.result === null || next.result.status === 'none') ? held : next;
}

/** An answer the lookup holds while it asks the later keys: undated, or this year's and not placeable. */
function isHeldHit(found: CampaignBriefLookupHit, currentYear: number | undefined): boolean {
  return isUndatedHit(found) || (currentYear !== undefined && isUnplacedCurrentYearHit(found, currentYear));
}

/** A loaded brief that names no edition. */
function isUndatedHit(found: CampaignBriefLookupHit): boolean {
  return found.result?.status === 'loaded' && found.result.brief !== null && campaignBriefNamesNoEdition(found.result.brief.eventDetails);
}

/**
 * An answer under this year's key that may be an edition that has already run, which the started-edition skip
 * ({@link campaignBriefIsEarlierEdition}) cannot tell (#6885): an unreadable row, or a brief for this year whose dates
 * name no full day ("March 2026"). Nearest-first asks this year's key first, so such an answer must not hide the
 * upcoming edition's brief under a later key; it is offered only when no later key holds one.
 */
function isUnplacedCurrentYearHit(found: CampaignBriefLookupHit, currentYear: number): boolean {
  const result = found.result;
  if (result === null || !found.matchedSlug.endsWith(`-${currentYear}`)) return false;
  if (result.status === 'unreadable') return true;
  if (result.status !== 'loaded' || result.brief === null) return false;
  const details = result.brief.eventDetails;
  return campaignEventStartDate(details.dates) === null && campaignEventEditionYear(details) === currentYear;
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
    return start < isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (postEvent ? POST_EVENT_EDITION_WINDOW_DAYS : 0)));
  }
  const year = campaignEventEditionYear(saved);
  return year !== null && year < now.getFullYear() - (postEvent ? 1 : 0);
}

/**
 * Whether a stored brief is for an edition other than the one being planned, so the Plan tab's lookup
 * must not offer it (#6654, #6666). Event briefs only; the caller skips surveys and newsletters.
 *
 * - An edition that has already started is never offered ({@link campaignBriefIsEarlierEdition}).
 * - For a Post-Event send, the generated edition decides nothing, since the event page may already
 *   be about next year's edition. What is refused is a later edition: one that starts more than
 *   {@link POST_EVENT_ADVANCE_DRAFT_DAYS} days after `now`. A post-event send drafted a few weeks ahead
 *   of its own edition still meets that edition's brief. When the dates name no full day, a year after
 *   `now`'s counts as later.
 * - Otherwise, once a brief has been generated (`generated`, kept across a regenerate until the new
 *   event arrives), a brief naming another edition year is refused. When either side names no year,
 *   it is not.
 */
export function campaignBriefIsOtherEdition(
  saved: CampaignBriefEditionFacts,
  now: Date,
  options: { postEvent?: boolean; generated?: CampaignBriefEditionFacts | null } = {}
): boolean {
  const postEvent = options.postEvent ?? false;
  if (campaignBriefIsEarlierEdition(saved, now, postEvent)) {
    return true;
  }
  if (postEvent) {
    const start = campaignEventStartDate(saved.dates);
    if (start !== null) {
      return start > isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + POST_EVENT_ADVANCE_DRAFT_DAYS));
    }
    const year = campaignEventEditionYear(saved);
    return year !== null && year > now.getFullYear();
  }
  const generated = options.generated ?? null;
  if (generated === null) {
    return false;
  }
  const offeredYear = campaignEventEditionYear(saved);
  const generatedYear = campaignEventEditionYear(generated);
  return offeredYear !== null && generatedYear !== null && offeredYear !== generatedYear;
}

/**
 * Whether an unreadable row found under `matchedSlug` belongs to another edition than the one known to be planned
 * (`known`: the generated brief's, or the picked event's), so the URL lookup counts it as a miss (#6885). The row
 * cannot be read, so its key's year segment stands in for its dates: an unreadable `-2027` row must not end the
 * lookup for a pick of the 2028 edition, which the nearest-first keys reach after it. A key with no year, or no
 * known edition, decides nothing.
 */
export function campaignBriefUnreadableRowIsOtherEdition(matchedSlug: string, known: CampaignBriefEditionFacts | null): boolean {
  if (known === null) return false;
  const segment = YEAR_IN_SLUG.exec(matchedSlug);
  const knownYear = campaignEventEditionYear(known);
  return segment !== null && knownYear !== null && Number(segment[1]) !== knownYear;
}

/** A local date as `YYYY-MM-DD`, the form `campaignEventStartDate` returns. */
function isoDay(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The slug a freshly generated brief should be saved under, given the brief the URL lookup offered.
 *
 * Normally the edition slug ({@link campaignEditionBriefSlug}). The exception is a brief saved
 * before edition years were added: when the offered brief sits under the generated year-less slug
 * and is for the same edition (its year matches, or either side names none), its key is kept.
 * That way the save meets that brief as it always did (Open to edit, Replace) and does not file a
 * second brief, and with it a second set of campaigns, for the same edition.
 *
 * The same goes for a brief filed under other wording (#7859): one planned from the same page address,
 * or, when it stores no address, one under the slug the generator wrote (`writtenSlug`).
 */
export function campaignGeneratedBriefSlug(generated: CampaignBriefEditionFacts, offered: CampaignBriefEditionFacts | null, writtenSlug = ''): string {
  const year = campaignEventEditionYear(generated);
  const editionSlug = campaignEditionBriefSlug(generated.slug, year);
  if (offered === null || offered.slug.trim() === '') {
    return editionSlug;
  }
  const offeredYear = campaignEventEditionYear(offered);
  if (offeredYear !== null && year !== null && offeredYear !== year) {
    return editionSlug;
  }
  const offeredAddress = campaignEventAddress(offered.eventPageUrl ?? '');
  const sameEvent =
    offered.slug === generated.slug ||
    (offeredAddress === null
      ? writtenSlug !== '' && [writtenSlug, campaignEditionBriefSlug(writtenSlug, year)].includes(offered.slug)
      : offeredAddress === campaignEventAddress(generated.eventPageUrl ?? ''));
  return sameEvent ? offered.slug : editionSlug;
}
