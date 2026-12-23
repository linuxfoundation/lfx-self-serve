// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingComposerPreviewHost, MeetingComposerPreviewOrganizer } from '../interfaces';

/** Duration as the composer preview reads it: `45 min`, `1 hour`, `2 hours`, `1 hour 30 min`. */
export function formatComposerPreviewDuration(minutes: number | null): string {
  if (!minutes || minutes <= 0) {
    return '';
  }

  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;

  return rest ? `${hourLabel} ${rest} min` : hourLabel;
}

/** `Tue, Oct 6 · 9:00 AM · 1 hour`, dropping the duration when there is none. */
export function formatComposerPreviewWhen(date: Date, time: string, minutes: number | null): string {
  const day = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  return [day, time, formatComposerPreviewDuration(minutes)].filter(Boolean).join(' · ');
}

/** `3 guests · 1 group`, or `null` when nobody is invited yet. */
export function formatComposerPreviewGuests(guests: number, groups: number): string | null {
  if (guests <= 0) {
    return null;
  }

  const parts = [`${guests} ${guests === 1 ? 'guest' : 'guests'}`];
  if (groups > 0) {
    parts.push(`${groups} ${groups === 1 ? 'group' : 'groups'}`);
  }

  return parts.join(' · ');
}

/** `2 documents · 1 link`, or `null` when there are no resources. */
export function formatComposerPreviewResources(documents: number, links: number): string | null {
  const parts = [
    documents > 0 ? `${documents} ${documents === 1 ? 'document' : 'documents'}` : '',
    links > 0 ? `${links} ${links === 1 ? 'link' : 'links'}` : '',
  ].filter(Boolean);

  return parts.length ? parts.join(' · ') : null;
}

/**
 * `Organized by You +2`: the chosen organizer, or the creator on a create, plus the other hosts.
 * Returns `null` on an edit with no saved organizer, since there is no one to name.
 */
export function buildComposerPreviewOrganizer(
  owner: { name: string; email: string },
  me: string,
  isEdit: boolean,
  guests: MeetingComposerPreviewHost[]
): MeetingComposerPreviewOrganizer | null {
  const ownerName = owner.name.trim();
  const ownerEmail = owner.email.trim().toLowerCase();
  const myEmail = me.trim().toLowerCase();

  if (!ownerName && !ownerEmail && isEdit) {
    return null;
  }

  const ownerIsMe = (!ownerName && !ownerEmail) || (!!ownerEmail && ownerEmail === myEmail);
  const ownerKey = ownerIsMe ? myEmail : ownerEmail;
  const ownerLabel = ownerIsMe ? 'You' : ownerName || ownerEmail;
  const hosts = guests
    .filter((guest) => guest.host && guest.email.toLowerCase() !== ownerKey)
    .map((guest) => (myEmail && guest.email.toLowerCase() === myEmail ? 'You' : guest.name || guest.email));

  return {
    label: `Organized by ${ownerLabel}${hosts.length ? ` +${hosts.length}` : ''}`,
    tip: [ownerLabel, ...hosts].join(', '),
  };
}
