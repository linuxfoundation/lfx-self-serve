// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// No imports, on purpose: the BFF deep-imports this file, and the utils barrel pulls Angular in.

/** Region names an event title spells out and LF campaign names abbreviate (`KubeCon-EU-2027`). */
const REGION_ALIASES: readonly (readonly [RegExp, string])[] = [
  [/\bnorth america\b/g, 'na'],
  [/\blatin america\b/g, 'latam'],
  [/\basia pacific\b/g, 'apac'],
  [/\beurope\b/g, 'eu'],
];

const YEAR = /^20\d{2}$/;

/** The words of a name, lowercased, split on anything not a letter or digit, regions abbreviated. */
function eventWords(value: string): string[] {
  let text = value.toLowerCase();
  for (const [pattern, alias] of REGION_ALIASES) text = text.replace(pattern, alias);
  return text.split(/[^a-z0-9]+/).filter((word) => word !== '');
}

/** The four-digit year a name carries (`2027`), or null. */
export function hubspotNameYear(value: string): string | null {
  return eventWords(value).find((word) => YEAR.test(word)) ?? null;
}

/**
 * The broad term a HubSpot campaign search adds to the event's own name (#6505): the event's first
 * word of four or more characters that is not a year, such as `Kubecon`. HubSpot's search needs every
 * word of the query in the name, and LF names its campaigns `KubeCon-EU-2027`, so a search for
 * "Kubecon Cloudnativecon Europe" never returns them. Null when the name has no such word, or when
 * the term would be the whole name and the second search would repeat the first.
 */
export function hubspotEventSearchTerm(eventName: string): string | null {
  const words = eventName
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== '');
  const term = words.find((word) => word.length >= 4 && !YEAR.test(word)) ?? null;
  return term === null || words.length === 1 ? null : term;
}

/**
 * Whether a HubSpot campaign name names this event (#6505), word by word: every word of the campaign
 * name, regions abbreviated and the year aside, is a word of the event's name; there are at least two
 * such words, one of them four characters or more; and when the event carries a year, the campaign
 * carries the same one. So `KubeCon-EU-2027` names "KubeCon + CloudNativeCon Europe 2027", while
 * `KubeCon-NA-2026`, "KubeCon 2025 social" and a generic parent such as `KubeCon` do not. An event
 * name with no year, as the registration URL's slug usually is, matches every edition, so the
 * operator sees each and picks.
 */
export function hubspotNameMatchesEvent(campaignName: string, eventName: string): boolean {
  const eventYear = hubspotNameYear(eventName);
  if (eventYear !== null && hubspotNameYear(campaignName) !== eventYear) return false;
  const event = new Set(eventWords(eventName).filter((word) => !YEAR.test(word)));
  const campaign = eventWords(campaignName).filter((word) => !YEAR.test(word));
  return campaign.length >= 2 && campaign.every((word) => event.has(word)) && campaign.some((word) => word.length >= 4);
}

/**
 * The campaigns the broad search found that name the event and the event search did not return
 * (#6505), each once. The broad search alone would list every KubeCon campaign ever run, so only the
 * ones {@link hubspotNameMatchesEvent} accepts are kept. A row with no string id or name is left out.
 */
export function relatedEventCampaigns<T extends { id: unknown; name: unknown }>(eventRows: readonly T[], broadRows: readonly T[], eventName: string): T[] {
  const seen = new Set(eventRows.map((row) => row?.id));
  const related: T[] = [];
  for (const row of broadRows) {
    if (typeof row?.id !== 'string' || typeof row.name !== 'string' || seen.has(row.id) || !hubspotNameMatchesEvent(row.name, eventName)) continue;
    seen.add(row.id);
    related.push(row);
  }
  return related;
}

/**
 * The lookup's answer with each related campaign added to its choices (#6505): one that has a UTM
 * token and is not listed yet. Only the choices change. Whether a campaign was found, whether the
 * search was complete, and with them whether Create is offered, stay the event search's, so a past
 * edition matched by a year-less event name never holds back creating this edition's campaign.
 */
export function withRelatedMatches<R extends { all_matches: { name: string; hs_utm: string }[] }>(
  result: R,
  related: readonly { name: string; utm?: string }[]
): R {
  const listed = new Set(result.all_matches.map((match) => match.name));
  const added: { name: string; hs_utm: string }[] = [];
  for (const campaign of related) {
    if (!campaign.utm || listed.has(campaign.name)) continue;
    listed.add(campaign.name);
    added.push({ name: campaign.name, hs_utm: campaign.utm });
  }
  return added.length === 0 ? result : { ...result, all_matches: [...result.all_matches, ...added] };
}

/**
 * The lookup's choice that names the event edition's year (P1, #6935): the one match whose name carries `year`
 * ({@link hubspotNameYear}), such as `KubeCon-EU-2027` for the 2027 edition. `null` when the year is unknown, or when
 * no match or more than one names it, so a tie is still the operator's to settle.
 */
export function hubspotEditionMatch<T extends { name: string }>(matches: readonly T[], year: number | null): T | null {
  if (year === null) return null;
  const named = matches.filter((match) => hubspotNameYear(match.name) === String(year));
  return named.length === 1 ? named[0] : null;
}
