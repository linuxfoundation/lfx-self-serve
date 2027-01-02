// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export interface MarketingOsDocumentInfo {
  id: string;
  kind: 'document';
  title: string;
  currentVersion: number;
  canEdit: boolean;
}

export interface MarketingOsDocumentPage {
  artifacts: MarketingOsDocumentInfo[];
  nextCursor: string | null;
}

export interface MarketingOsDocumentContent {
  artifactId: string;
  kind: 'document';
  content: { markdown: string };
  version: { number: number };
}

export interface MarketingOsSlide {
  heading: string;
  points: string[];
  layout?: string;
  takeaway?: string;
  quote?: { text: string; by: string };
  table?: { columns: string[]; rows: string[][] };
}

export interface MarketingOsDeckRevision {
  deckId: string;
  number: number;
  outline: { audience: string; slides: MarketingOsSlide[] };
}

export interface MarketingOsPresentationList {
  work: { kind: string; id: string; title: string; revision: number }[];
  more: boolean;
  unavailable: string[];
}

/** Keep the version paired with the exact text that was opened, even while the list changes. */
export type MarketingOsArtifact =
  | { kind: 'document'; id: string; number: number; title: string; canEdit: boolean; markdown: string }
  | { kind: 'deck'; id: string; number: number; title: string; canEdit: boolean; outline: MarketingOsDeckRevision['outline'] };
