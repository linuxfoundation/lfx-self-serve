// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * One page of a company's Audit Log (epic #6960). The page shell reads only the count; the rows and summary counts arrive
 * with the table and summary-card stories, and the read API (#7608) serves the real response.
 */
export interface OrgAuditLogPage {
  /** Changes in the selected period, across every page. */
  total: number;
}

/** What the Audit Log page body shows: skeletons, the load error, the empty period, or the cards, toolbar and table. */
export type OrgAuditLogViewState = 'loading' | 'error' | 'empty' | 'ready';
