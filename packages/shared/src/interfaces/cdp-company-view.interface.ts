// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Company Lens — CDP companies (lfx-self-serve#2092): what the browser renders for a CDP company page.

import type { CdpCompanyPage, CdpCompanySectionPayloads, CdpDataSectionKey, CdpSectionKey } from './cdp-company.interface';

/**
 * What the company shell renders for `/company/{CDP id}`.
 *
 * `no-company` covers an outsider, an unknown id and a malformed id alike, so the three read the same;
 * `could-not-verify` is a failed audience check; `could-not-load` any other failed page read; the
 * `low-activity-*` states carry no counts.
 */
export type CdpCompanyShellState = 'loading' | 'no-company' | 'could-not-verify' | 'could-not-load' | 'low-activity-none' | 'low-activity-not-enough' | 'ok';

/** The shell's reading of one CDP address: the page only for `ok` and the `low-activity-*` states. */
export interface CdpCompanyShellView {
  state: CdpCompanyShellState;
  page: CdpCompanyPage | null;
}

/** What one CDP section page renders. */
export type CdpCompanySectionViewState = 'loading' | 'ready' | 'empty' | 'off-by-design' | 'could-not-verify' | 'could-not-load';

/** One CDP section read as a page renders it: the payload only when `ready` or `empty`. */
export interface CdpCompanySectionResult<K extends CdpDataSectionKey> {
  state: CdpCompanySectionViewState;
  data: CdpCompanySectionPayloads[K] | null;
}

/** The CDP company on screen, shared with the Company Lens navigation. Never written to cookies or the role-grants cache. */
export interface CdpCompanyNavContext {
  cdpId: string;
  /** The page the server answered; null while loading and when the address opens no page. */
  page: CdpCompanyPage | null;
  /** False until the shell has an answer for this id. */
  settled: boolean;
}

/** Label, icon and header copy of one CDP section (no company name: the page header adds it). */
export interface CdpCompanySectionMeta {
  key: CdpSectionKey;
  label: string;
  icon: string;
  description: string;
}

/** A Company Lens section a CDP company never offers, greyed in its navigation. */
export interface CdpCompanyOffNavItem {
  key: string;
  label: string;
  icon: string;
}

/** A Company Lens page a CDP company opens although its data belongs to a company account. */
export type CdpCompanyNoAccountPageKey = 'easycla' | 'roi';

/** Navigation label, icon and page-header copy of one such page. */
export interface CdpCompanyNoAccountPage {
  key: CdpCompanyNoAccountPageKey;
  label: string;
  icon: string;
  description: string;
  /** What the page would show, opening its "no linked company account" reason ("CLA signatures"). */
  noun: string;
}
