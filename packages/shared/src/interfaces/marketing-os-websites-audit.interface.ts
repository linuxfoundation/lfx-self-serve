// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsRole } from './marketing-os.interface';

export interface AuditSiteName {
  id: string;
  name: string;
  address: string;
}

export interface AuditSite extends AuditSiteName {
  approved: boolean;
  canStart: boolean;
  canEdit: boolean;
  canPublish: boolean;
  draftSiteId?: string;
}

export type AuditTopicId = 'titles' | 'headings' | 'links' | 'competitors' | 'trust';
export type AuditTopic = { id: AuditTopicId } & (
  | { state: 'measured'; pages: number; total: number; atLeast: boolean }
  | { state: 'not-measured' | 'not-compared' | 'needs-person' }
);
export type AuditTest = 'opens' | 'own-address' | 'title' | 'description' | 'language' | 'image-alt' | 'main-heading' | 'heading-order';
export interface AuditScore {
  score: number | null;
  missing: 'stopped' | 'no-page-read' | null;
  pages: number;
  parts: { id: 'technical' | 'search' | 'accessibility' | 'structure'; weight: number; tests: { id: AuditTest; passed: number; total: number }[] }[];
}

export interface AuditAddress {
  position: number;
  url: string;
  state: 'read' | 'gone' | 'error' | 'blocked' | 'excluded' | 'failed' | 'waiting';
  status?: number;
  reason?: 'robots' | 'other' | 'too-large' | 'unreadable';
  finalUrl?: string;
}
export interface AuditResult {
  score: AuditScore;
  topics: AuditTopic[];
  states: Record<AuditAddress['state'], number>;
  criticalPages: number;
  criticalSite: number;
  staysOut: boolean;
  findings: number;
  complete: boolean;
  gaps: (
    | 'robots-unknown'
    | 'sitemap-unread'
    | 'page-limit'
    | 'address-limit'
    | 'size-limit'
    | 'asked-to-stop'
    | 'not-answered'
    | 'links-cut'
    | 'stopped'
    | 'time-limit'
    | 'restart'
  )[];
  files: Record<'robots' | 'llms' | 'sitemap', 'found' | 'missing' | 'unknown'>;
}

export interface AuditCheck {
  id: string;
  siteId: string;
  home: string;
  status: 'running' | 'stopping' | 'finished' | 'stopped' | 'failed';
  waiting?: true;
  pagesRead: number;
  startedAt: string;
  endedAt: string | null;
  yours: boolean;
  result: AuditResult | null;
}
export interface AuditOverview {
  site: AuditSiteName;
  role: MarketingOsRole;
  approved: boolean;
  canStart: boolean;
  pageLimit: number;
  running: AuditCheck | null;
  last: AuditCheck | null;
  kinds: number;
  before: { id: string; endedAt: string; change: number | null; because: 'pages' | 'rules' | null } | null;
  unscored: AuditCheck | null;
}

export interface AuditRecommendation {
  rule: string;
  severity: 'critical' | 'important' | 'minor';
  title: string;
  fix: string;
  why: string;
}
export interface AuditGroup extends AuditRecommendation {
  count: number;
  wholeSite: boolean;
}
export interface AuditFix extends AuditRecommendation {
  id: string;
  shared: boolean;
  effort: 'quick' | 'medium' | 'involved';
  pages: number;
  examples: string[];
  found: string | null;
  quote: string | null;
  test: AuditTest | null;
  gain: number;
}
export interface AuditFinding {
  position: number;
  page: string | null;
  found: string;
  quote?: string;
  linkedFrom?: { pages: number; sources: string[] };
}
export interface AuditReview {
  siteId: string;
  itemId: number;
  reviewId: string;
  title: string;
  createdAt: string;
}
export interface AuditDraft {
  siteId: string;
  site: Pick<AuditSite, 'name' | 'address'>;
  canEdit?: boolean;
  items: { changes: unknown[] }[];
}
export interface AuditPage {
  type: 'page' | 'post';
  id: number;
  title: string;
  path: string | null;
  modifiedAt?: string;
  status?: string;
}
export interface AuditPages {
  rows: AuditPage[];
  total: number;
}

export interface SitePreviewShot {
  siteId: string;
  url: string;
  width: number;
  height: number;
  capturedAt: string;
  cached: boolean;
  dataUrl: string;
}

export interface SiteDesignColor {
  name: string;
  value: string;
  role: string;
}

export interface SiteDesignFont {
  name: string;
  family: string;
  role: string;
}

export interface SiteDesignTypeStep {
  name: string;
  tag: string;
  fontFamily: string;
  fontSize: string;
  lineHeight: string;
  fontWeight: string;
  letterSpacing: string;
}

export interface SiteDesignSpacingToken {
  name: string;
  value: string;
  usage: string;
}

export interface SiteDesignButtonStyle {
  name: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  borderRadius: string;
  padding: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
}

export interface SiteDesignCardStyle {
  name: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  borderRadius: string;
  padding: string;
}

export type SiteDesignPatternKind = 'hero' | 'feature-grid' | 'two-column' | 'cta' | 'article' | 'callout' | 'custom';

export interface SiteDesignSectionPattern {
  id: string;
  name: string;
  kind: SiteDesignPatternKind;
  description: string;
  htmlTemplate: string;
}

export interface SiteDesignLogo {
  label: string;
  url: string;
  variant?: 'primary' | 'light' | 'dark' | 'mark' | 'favicon';
}

export interface SiteDesignMediaAsset {
  id: string;
  label: string;
  url: string;
  alt: string;
  kind: 'hero' | 'illustration' | 'photo' | 'icon' | 'diagram';
  source: 'live-site' | 'wordpress-media';
}

export interface SiteDesignLayout {
  id: string;
  name: string;
  kind: 'landing' | 'release' | 'event' | 'case-study' | 'blog-post';
  targetType: 'page' | 'post';
  description: string;
  sections: string[];
  heroImageUrl?: string;
  htmlTemplate: string;
}

export interface SiteDesignAttribute {
  name: string;
  description: string;
}

export interface SiteDesignSystemContent {
  colors: SiteDesignColor[];
  fonts: SiteDesignFont[];
  typeScale: SiteDesignTypeStep[];
  spacing: SiteDesignSpacingToken[];
  containerMaxWidth: string;
  buttons: SiteDesignButtonStyle[];
  cards: SiteDesignCardStyle[];
  patterns: SiteDesignSectionPattern[];
  logos: SiteDesignLogo[];
  mediaAssets?: SiteDesignMediaAsset[];
  layouts?: SiteDesignLayout[];
  voiceAndTone: string;
  voiceAttributes: SiteDesignAttribute[];
  writingStyle: string;
}

export interface SiteDesignVersionMeta {
  version: number;
  source: 'extracted' | 'admin' | 'restore';
  summary: string;
  updatedBy: string;
  updatedAt: string;
  sourceUrl: string;
}

export interface SiteDesignVersion extends SiteDesignVersionMeta {
  content: SiteDesignSystemContent;
}

export interface SiteDesignOverview {
  siteId: string;
  siteName: string;
  siteUrl: string;
  current: SiteDesignVersion | null;
  versions: SiteDesignVersionMeta[];
}

export interface SiteWordPressCategory {
  id: number;
  name: string;
  slug: string;
  count: number;
}

export interface SiteWordPressCreatedItem {
  id: number;
  type: 'page' | 'post';
  status: 'draft' | 'publish';
  title: string;
  slug: string;
  path: string | null;
  link: string;
  modifiedAt: string;
  version?: string;
}

export interface SiteWordPressEditableItem extends SiteWordPressCreatedItem {
  content: string;
  excerpt: string;
  categories: number[];
  featuredMedia: number | null;
  version: string;
}

export interface SiteWordPressLiveVerification {
  url: string;
  ok: boolean;
  httpStatus: number;
  titleRendered: boolean;
  renderedTitle: string;
  metaDescriptionRendered: boolean;
  ogTagsFound: boolean;
  jsonLdFound: boolean;
  checkedAt: string;
}

export interface SiteBatchPageRecommendation {
  partId: string;
  field: string;
  label: string;
  category: 'seo' | 'aeo' | 'content' | 'brand';
  currentValue: string;
  suggestedValue: string;
  reason: string;
}

export interface SiteItemRecommendation {
  id: string;
  field: 'title' | 'slug' | 'excerpt' | 'content';
  label: string;
  category: 'seo' | 'aeo' | 'content' | 'brand';
  impact: 'high' | 'medium';
  reason: string;
  currentValue: string;
  suggestedValue: string;
}

export interface SiteItemRecommendationsResult {
  score: number;
  seoScore: number;
  aeoScore: number;
  summary: string;
  source: 'website-bot' | 'grounded-analyzer';
  recommendations: SiteItemRecommendation[];
  jsonLd: string;
  internalLinks: Array<{ anchor: string; path: string; reason: string }>;
  prePublishChecks: Array<{ id: string; label: string; status: 'pass' | 'warning'; detail: string }>;
}

export interface SiteAeoCrawlerStatus {
  bot: string;
  vendor: string;
  purpose: string;
  status: 'allowed' | 'blocked' | 'unspecified';
}

export interface SiteAeoFinding {
  id: string;
  category: 'aeo' | 'seo' | 'freshness' | 'schema' | 'crawlers';
  severity: 'critical' | 'warning' | 'pass';
  title: string;
  detail: string;
  recommendation: string;
  automatable: boolean;
}

export interface SiteAeoAuditReport {
  siteId: string;
  siteName: string;
  siteUrl: string;
  checkedAt: string;
  aeoScore: number;
  seoDiscoverabilityScore: number;
  llmsTxt: {
    present: boolean;
    fullPresent: boolean;
    url: string;
    lineCount: number;
    generatedDraft: string;
  };
  robotsTxt: {
    present: boolean;
    sitemapDeclared: boolean;
    crawlers: SiteAeoCrawlerStatus[];
  };
  sitemap: {
    present: boolean;
    url: string;
  };
  structuredData: {
    detectedTypes: string[];
    missingRecommended: string[];
    recommendedJsonLd: string;
  };
  metadata: {
    title: string;
    titleLength: number;
    metaDescription: string;
    metaDescriptionLength: number;
    hasCanonical: boolean;
    hasOgTags: boolean;
    totalImages: number;
    imagesMissingAlt: number;
    staleDateMentions: string[];
  };
  findings: SiteAeoFinding[];
  edQuickWins: Array<{
    title: string;
    impact: 'high' | 'medium';
    effort: 'low' | 'medium';
    actionKind: 'generate-llms' | 'apply-schema' | 'fix-metadata' | 'create-faq-page' | 'review-stale';
    summary: string;
  }>;
  weeklyDigestPreview: {
    cadence: string;
    mode: string;
    checksIncluded: string[];
    nextActionSummary: string;
  };
}

export interface SiteHistoryEntry {
  id: string;
  siteId: string;
  itemType: 'page' | 'post';
  itemId: number;
  title: string;
  action: 'created' | 'updated' | 'published' | 'restored';
  status: 'draft' | 'publish' | 'restored';
  url: string | null;
  path: string | null;
  actorId: string;
  at: string;
}
