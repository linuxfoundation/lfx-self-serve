// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Client-facing public profile shape. The proxy projects the S3 artifact down to only the fields
 * the public page renders (see `projectPublicProfile`), so unrendered PII never ships to the client.
 */
export interface PublicProfile {
  /**
   * Normalized public gate written by the proxy. `true` only when the upstream artifact's public
   * flag is explicitly boolean `true`; a missing or non-boolean flag fails closed to `false`.
   */
  isPublic: boolean;
  basic?: PublicProfileBasic;
  /**
   * Legacy About me (HTML or markdown) from the owner's previous profile (v1 `platform.user_aboutme`). The
   * user-service generator includes it only when the owner's About me switch (`aboutMe`) is on, and the hero
   * shows it only when `basic.Bio` is empty.
   */
  About?: string;
  technical_contribution?: PublicProfileTechnicalContribution;
  badges?: PublicProfileBadge[];
}

/**
 * UI state for the public profile page: loading spinner, unexpected-error fallback, the resolved
 * profile, or the inline not-found view (`isPrivate` selects the private vs. missing-profile copy).
 */
export interface PublicProfilePageState {
  loading: boolean;
  error: boolean;
  notFound: boolean;
  isPrivate: boolean;
  profile: PublicProfile | null;
}

/**
 * The owner's identity block, from v1 Salesforce data. The user-service generator includes every upstream field only when
 * the owner's Personal information switch (`personalInfo`) is on; it does not read the General profile information
 * switch (`basic`). The generator always writes `basic` (empty when the switch is off), and the proxy adds `avatarUrl`
 * to it regardless of the switch, so an LFX-uploaded photo shows even with Personal information off.
 */
export interface PublicProfileBasic {
  Name?: string;
  LogoURL?: string;
  /**
   * Proxy-derived avatar URL (camelCase — unlike the PascalCase fields above, not sourced from the
   * upstream artifact). Guessed from the profile's username using the same key convention as the
   * avatar-upload service; existence is not verified server-side. The client should prefer this
   * over LogoURL and fall back to LogoURL on load error, since it reflects any avatar the user has
   * uploaded through this app, which LogoURL (a separate, batch-generated artifact) does not.
   */
  avatarUrl?: string;
  LinkedInID?: string;
  GithubID?: string;
  /** v1 job title (`merged_user.title`), synced from the job title in Personal information. */
  Title?: string;
  /** v1 bio (`bio__c`), synced from About me in Personal information. Takes precedence over the legacy `About`. */
  Bio?: string;
  /**
   * Current employer/affiliation shown as "{Title} at {AccountName}"; a value containing "Individual" is a placeholder and is hidden.
   * Read from the v1 account (`merged_user.accountid`): a company change in Personal information does not reach it until
   * https://github.com/linuxfoundation/lfx-self-serve/issues/7282 ships.
   */
  AccountName?: string;
  AccountLogoURL?: string;
  Identities?: PublicProfileIdentity[];
}

export interface PublicProfileIdentity {
  Username?: string;
}

export interface PublicProfileTechnicalContribution {
  projects: PublicProfileProject[];
}

export interface PublicProfileContributionCounts {
  commits: number;
  deleted: number;
  added: number;
  prs: number;
  issues: number;
}

// One yearly row from the upstream `contributions[]`, whose relative `date` label (`current_year`,
// `last_year`, `2nd_last_year`, …) is resolved to a calendar year by the BFF.
export interface PublicProfileYearContribution extends PublicProfileContributionCounts {
  year: number;
}

// Backed by upstream `ProjectContribution` — `Name`/`Slug`/`LogoURL` are PascalCase and `omitempty`
// (render a fallback rather than assuming `Name`), while the contribution counts are lowercase.
// Upstream leaves the top-level counts at 0 and only fills `contributions[]`, so the BFF sums the
// yearly rows into the counts here and exposes them per year in `years` (newest first).
export interface PublicProfileProject extends PublicProfileContributionCounts {
  LogoURL?: string;
  Name?: string;
  Slug?: string;
  years: PublicProfileYearContribution[];
}

// Upstream Badge (user-service preference.Badge): both fields carry `omitempty`, so each may be
// absent. JSON keys are PascalCase `Image` / `Url`, consumed without transformation.
export interface PublicProfileBadge {
  Image?: string;
  Url?: string;
}

/** A visitor's theme for the redesigned public profile (#6091). */
export type PublicProfileTheme = 'light' | 'dark';

/** A project on the redesigned public profile's Foundations & projects involvement (#6093). */
export interface PublicProfileInvolvementItem {
  id: string;
  name: string;
  logo: string;
  /** True when the latest year with activity is the current year. */
  current: boolean;
  /** "Since 2021" or "2019 – 2022" from the years with activity; '' when none are on record. */
  years: string;
  commits: number;
  prs: number;
  issues: number;
}

/** A badge on the redesigned public profile's Recognitions (#6092). */
export interface PublicProfileBadgeItem {
  id: string;
  /** "Credly badge 3 of 12": the data carries no badge name, so the position names it. */
  label: string;
  image: string;
  /** The Credly link, or null when it isn't an http(s) URL. */
  href: string | null;
}
