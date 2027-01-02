// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AuditAddress, AuditResult, AuditTest, AuditTopicId } from '../interfaces/marketing-os-websites-audit.interface';

export const AUDIT_BATCH_SIZE = 25;
export const AUDIT_DRAFT_BATCH_SIZE = 50;
export const AUDIT_POLL_MS = 3000;
export const AUDIT_TOPIC_NAMES: Record<AuditTopicId, string> = {
  titles: 'Weak meta tags',
  headings: 'Broken heading hierarchy',
  links: 'Weak internal linking',
  competitors: 'Content gaps vs competitors',
  trust: 'E-E-A-T signals',
};
export const AUDIT_TOPIC_RULES: Record<AuditTopicId, readonly string[]> = {
  titles: ['title-missing', 'title-short', 'title-long', 'title-shared', 'description-missing', 'description-short', 'description-long', 'description-shared'],
  headings: ['heading-missing', 'heading-several', 'heading-skipped'],
  links: ['page-unavailable'],
  competitors: [],
  trust: [],
};
export const AUDIT_TEST_NAMES: Record<AuditTest, string> = {
  opens: 'Page opens',
  'own-address': 'Canonical address',
  title: 'Unique title',
  description: 'Unique description',
  language: 'Page language',
  'image-alt': 'Image descriptions',
  'main-heading': 'Main heading',
  'heading-order': 'Heading order',
};
export const AUDIT_GAPS: Record<AuditResult['gaps'][number], string> = {
  'robots-unknown': 'The site’s crawling rules could not be verified.',
  'sitemap-unread': 'The sitemap could not be read.',
  'page-limit': 'The audit reached its page limit.',
  'address-limit': 'The audit reached its URL limit.',
  'size-limit': 'The audit reached its size limit.',
  'asked-to-stop': 'The site asked the audit to stop.',
  'not-answered': 'Some requests went unanswered.',
  'links-cut': 'Some pages had more links than the audit could check.',
  stopped: 'The audit was stopped.',
  'time-limit': 'The audit ran out of time.',
  restart: 'The service restarted during the audit.',
};
export const AUDIT_ADDRESS_STATES: Record<AuditAddress['state'], string> = {
  read: 'Checked',
  gone: 'Missing',
  error: 'Server error',
  blocked: 'Blocked',
  excluded: 'Excluded',
  failed: 'Could not read',
  waiting: 'Not checked',
};
