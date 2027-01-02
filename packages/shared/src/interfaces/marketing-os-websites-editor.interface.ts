// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The site-drafts wire format. Only structured text is rendered. WordPress HTML stays on the server. */
export interface WebsiteItem {
  type: 'page' | 'post';
  id: number;
}

export type WebsiteInline =
  | { type: 'text'; text: string }
  | { type: 'break'; from?: number }
  | { type: 'bold' | 'italic'; children: WebsiteInline[]; from?: number }
  | { type: 'link'; href: string; children: WebsiteInline[]; from?: number }
  | { type: 'kept'; name: string; children: WebsiteInline[]; from: number; fixed?: true };

export type WebsiteValue =
  | { type: 'plain'; text: string }
  | { type: 'rich'; text: WebsiteInline[] }
  | { type: 'button'; label: WebsiteInline[]; href: string }
  | { type: 'picture'; mediaId: number | null; name: string; alt: string };

export type WebsiteBlock = { id: string; label: string; parts: string[] } & (
  | { type: 'heading'; text: WebsiteInline[]; level: number; plain?: true }
  | { type: 'paragraph' | 'list-item'; text: WebsiteInline[]; children?: WebsiteBlock[] }
  | { type: 'button'; text: WebsiteInline[]; href: string }
  | { type: 'picture'; picture: Extract<WebsiteValue, { type: 'picture' }>; caption: WebsiteInline[] | null }
  | { type: 'list' | 'group' | 'columns' | 'column' | 'buttons' | 'quote'; children: WebsiteBlock[] }
  | { type: 'locked'; text: string; reason: string; name: string }
);

export interface WebsiteMedia {
  id: number;
  name: string;
  alt: string;
  url: string;
}

export interface WebsitePage {
  sections?: string[];
  item: WebsiteItem & { status: string; path: string | null };
  title: string;
  summary: string;
  search: Partial<Record<'title' | 'description' | 'keyword' | 'socialTitle' | 'socialDescription', string>>;
  parts: string[];
  blocks: WebsiteBlock[];
  readOnly: string | null;
}

export interface WebsiteDifference {
  id: string;
  label: string;
  partId: string;
  before: WebsiteValue;
  after: WebsiteValue;
}

export interface WebsiteChange extends WebsiteDifference {
  revision: number;
  state: 'ready' | 'site-changed' | 'gone';
  reviewId: string | null;
}

export interface WebsiteDraftItem {
  item: WebsiteItem;
  revision: number;
  source: string;
  changes: WebsiteChange[];
}

export interface WebsiteOpen {
  site: { name: string; address: string };
  view: WebsitePage;
  draft: WebsiteDraftItem;
  you: string;
  canEdit: boolean;
  hold: { personId: string; until: string } | null;
  people: Record<string, string>;
}

export interface WebsiteAccess {
  id: string;
  approved: boolean;
  draftSiteId?: string;
  canEdit: boolean;
  canPublish: boolean;
  canPublishDirect?: boolean;
  canReadReceipts?: boolean;
  canReadDirectReceipts?: boolean;
}

export type WebsiteCommand =
  | { type: 'edit'; item: WebsiteItem; partId: string; seen: number; source: string; value: WebsiteValue }
  | { type: 'undo'; changeId: string; seen: number }
  | { type: 'settle'; changeId: string; seen: number; use: 'site' | 'mine' };

export interface WebsiteSaved {
  revision: number;
  items: WebsiteDraftItem[];
  you: string;
}

export interface WebsiteReview {
  id: string;
  number: number;
  sha256: string;
  senderId: string;
  reviewerId: string;
  status: 'waiting' | 'changes_requested' | 'withdrawn' | 'signed' | 'superseded';
  note: string | null;
  version: { siteId: string; item: WebsiteItem; revision: number; source: string; changes: WebsiteDifference[]; notIncluded: number };
}

export interface WebsiteReviews {
  reviewers: { id: string; name: string }[];
  reviews: WebsiteReview[];
}

export interface WebsiteReviewRequest {
  item: WebsiteItem;
  chosen: { id: string; revision: number }[];
  seen: number;
  reviewerId: string;
  confirm: true;
}

export type WebsiteDecision = Pick<WebsiteReview, 'number' | 'sha256'> &
  ({ action: 'approve'; confirm: true; text?: string } | { action: 'ask-for-change'; text: string } | { action: 'withdraw' });

export interface WebsiteReceipt {
  item: WebsiteItem;
  state: 'sending' | 'published' | 'restoring' | 'restored' | 'unknown';
  version: string | null;
  live: 'not-checked';
}

export interface WebsitePublication extends WebsiteReceipt {
  reviewId: string;
}

export interface DirectPublication extends WebsiteReceipt {
  publicationId: string;
}

export interface DirectPublishRequest extends Omit<WebsiteReviewRequest, 'reviewerId'> {
  source: string;
  requestId: string;
}

export interface WebsitePart {
  id: string;
  label: string;
  kind: WebsiteBlock['type'] | 'title' | 'summary' | 'search' | 'caption' | 'layout';
  editable: boolean;
  value: WebsiteValue;
}

export interface WebsiteField {
  label: string;
  value: string;
  key: string;
  limit: number;
  singleLine: boolean;
}

export interface WebsiteProposal {
  original: WebsiteValue;
  value: WebsiteValue;
  source: string;
  seen: number;
  label: string;
}
