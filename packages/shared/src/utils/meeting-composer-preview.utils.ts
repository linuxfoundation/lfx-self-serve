// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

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
