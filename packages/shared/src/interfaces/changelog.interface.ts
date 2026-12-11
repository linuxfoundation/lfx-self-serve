// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { UiBadgeTone } from './uikit.interface';

export interface ChangelogViewUnseen {
  productId: string;
  unseenCount: number;
  lastViewedAt: string | null;
}

export interface ChangelogViewUnseenResponse {
  success: boolean;
  data: ChangelogViewUnseen;
}

export interface ChangelogViewMarkViewedData {
  productId: string;
  lastViewedAt: string;
}

export interface ChangelogViewMarkViewedResponse {
  success: boolean;
  data: ChangelogViewMarkViewedData;
}

/** One published entry of the public changelog feed (`/public/api/changelogs`), as the changelog API sends it. */
export interface ChangelogFeedEntry {
  id: string;
  slug: string | null;
  /** Null only on a malformed entry; read as an empty summary. */
  title: string | null;
  /** Markdown, in `## New Features` / `## Bug Fixes` sections of bullet lists. */
  description: string;
  version: string | null;
  publishedAt: string | null;
  createdAt: string;
}

/** Reply of the public changelog feed. */
export interface ChangelogFeedResponse {
  success: boolean;
  data: ChangelogFeedEntry[];
}

/** A run of a release note's text: plain, bold (`**…**`) or a link (`[…](https://…)`). */
export interface ChangelogTextRun {
  text: string;
  bold?: boolean;
  href?: string;
}

/** Kind of a release section, read from its heading; each kind has its own badge icon and colour. `other` shows the heading as written. */
export type ChangelogSectionKind = 'features' | 'fixes' | 'improvements' | 'performance' | 'documentation' | 'security' | 'other';

/** The badge of a release section kind: its colour role and Font Awesome icon. */
export interface ChangelogSectionBadge {
  tone: UiBadgeTone;
  icon: string;
}

/** One headed list of a release, such as its features or its bug fixes. */
export interface ChangelogSection {
  kind: ChangelogSectionKind;
  /** "Features", "Bug Fixes", or the heading as written for any other section; empty for bullets before any heading. */
  label: string;
  /** Each bullet as runs of text. */
  items: ChangelogTextRun[][];
}

/** A release as the What's New drawer shows it: version, date, summary and its sections. */
export interface ChangelogRelease {
  id: string;
  /** Without the leading `v`, e.g. `1.0.359`; null when the entry has none. */
  version: string | null;
  /** ISO date it was published (or created, when unpublished). */
  date: string;
  /** The entry's title, shown as the release summary. */
  summary: string;
  /** Text before the first heading as runs, like an item's; empty when there is none. */
  intro: ChangelogTextRun[];
  sections: ChangelogSection[];
}

/** The server's cached copy of the parsed releases and when it was fetched (epoch ms). */
export interface ChangelogReleasesCacheEntry {
  fetchedAt: number;
  releases: ChangelogRelease[];
}

/** Reply of `GET /api/changelog/releases`. */
export interface ChangelogReleasesResponse {
  data: ChangelogRelease[];
  /**
   * True when `data` was read from the feed for this request, so it holds every release published up to now. False for the server's
   * cached copy. The drawer marks updates as seen only after a fresh read, so a release missing from a cached copy is never marked seen.
   */
  fresh: boolean;
}

/** What the What's New drawer shows: its loading skeleton, the releases, or its error state. */
export type ChangelogDrawerState = { status: 'loading' } | { status: 'ready'; releases: ChangelogRelease[] } | { status: 'error' };
