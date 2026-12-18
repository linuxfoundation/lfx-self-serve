// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Company Lens — CDP companies (lfx-self-serve#2092): page and navigation copy of a CDP company page.
// User-facing copy says "company" (copy-terminology).

import type { CdpSectionKey } from '../interfaces/cdp-company.interface';
import type {
  CdpCompanyNoAccountPage,
  CdpCompanyNoAccountPageKey,
  CdpCompanyNavItem,
  CdpCompanySectionMeta,
} from '../interfaces/cdp-company-view.interface';

import { ORG_CONTRIBUTIONS_PAGE_DESCRIPTION } from './org-contributions.constants';
import { ORG_EVENTS_PAGE_COPY } from './org-events.constants';
import { ORG_PEOPLE_PAGE_DESCRIPTION } from './org-people.constants';
import { ORG_PROJECTS_PAGE_DESCRIPTION } from './org-lens-projects.constants';
import { ORG_TRAINING_PAGE_DESCRIPTION } from './org-training-view.constants';

/** The section `/company/{CDP id}` opens on, and the one a merge redirect falls back to. */
export const CDP_COMPANY_DEFAULT_SECTION: CdpSectionKey = 'overview';

/**
 * CDP pages that are the Company Lens page an account gets, reading its endpoints with the CDP id: they render their own
 * page header, and the CDP shell decides their off state from the page payload (they have no section loader).
 */
export const CDP_COMPANY_ACCOUNT_PAGE_KEYS: readonly CdpSectionKey[] = ['overview', 'projects', 'people', 'contributions', 'events', 'training'];

/** Navigation label, icon and page-header description of every CDP section (EasyCLA and ROI Metrics: CDP_COMPANY_NO_ACCOUNT_PAGES). */
export const CDP_COMPANY_SECTION_META: Record<CdpSectionKey, CdpCompanySectionMeta> = {
  overview: {
    key: 'overview',
    label: 'Overview',
    icon: 'fa-light fa-grid-2',
    description: "This company's involvement across Linux Foundation foundations and projects.",
  },
  projects: {
    key: 'projects',
    label: 'Projects',
    icon: 'fa-light fa-folders',
    description: ORG_PROJECTS_PAGE_DESCRIPTION,
  },
  people: {
    key: 'people',
    label: 'People',
    icon: 'fa-light fa-people-group',
    description: ORG_PEOPLE_PAGE_DESCRIPTION,
  },
  contributions: {
    key: 'contributions',
    label: 'Code Contributions',
    icon: 'fa-light fa-code',
    description: ORG_CONTRIBUTIONS_PAGE_DESCRIPTION,
  },
  profile: {
    key: 'profile',
    label: 'Company Profile',
    icon: 'fa-light fa-memo',
    description: 'What is known about this company from open source activity.',
  },
  events: {
    key: 'events',
    label: 'Events',
    icon: 'fa-light fa-ticket',
    description: ORG_EVENTS_PAGE_COPY.description,
  },
  training: {
    key: 'training',
    label: 'Training & Certification',
    icon: 'fa-light fa-graduation-cap',
    description: ORG_TRAINING_PAGE_DESCRIPTION,
  },
  meetings: {
    key: 'meetings',
    label: 'Meetings',
    icon: 'fa-light fa-calendar',
    description: "Meeting attendance of this company's people, by project and meeting type.",
  },
  groups: {
    key: 'groups',
    label: 'Groups',
    icon: 'fa-light fa-users-between-lines',
    description: 'Active seats this company holds on Linux Foundation project groups.',
  },
};

/** CDP sections listed in the Company Engagement part of the navigation, in order. */
export const CDP_COMPANY_ENGAGEMENT_SECTION_KEYS: readonly CdpSectionKey[] = ['contributions', 'events', 'training', 'meetings', 'groups'];

/**
 * Company Lens sections a CDP company never offers, greyed in its navigation where the company navigation shows them.
 * Keyed by their Company Lens page.
 */
export const CDP_COMPANY_OFF_NAV_ITEMS = {
  memberships: { key: 'memberships', label: 'Memberships', icon: 'fa-light fa-folder-bookmark' },
  initiatives: { key: 'initiatives', label: 'Crowdfunding Initiatives', icon: 'fa-light fa-box-dollar' },
  donations: { key: 'donations', label: 'Crowdfunding Donations', icon: 'fa-light fa-hand-holding-heart' },
} as const satisfies Record<string, CdpCompanyNavItem>;

/**
 * Company Lens pages a CDP company opens, linked in their usual navigation place, that can never show anything for it:
 * EasyCLA's signatures and ROI Metrics' figures exist only for a company account. Each page reads nothing and says so.
 */
export const CDP_COMPANY_NO_ACCOUNT_PAGES: Record<CdpCompanyNoAccountPageKey, CdpCompanyNoAccountPage> = {
  easycla: {
    key: 'easycla',
    label: 'EasyCLA',
    icon: 'fa-light fa-file-signature',
    description: 'The corporate CLAs a company holds across Linux Foundation projects.',
    noun: 'CLA signatures',
  },
  roi: {
    key: 'roi',
    label: 'ROI Metrics',
    icon: 'fa-light fa-chart-mixed-up-circle-dollar',
    description: 'A modelled view of what a company invested in open source and what came back.',
    noun: 'ROI figures',
  },
};

/** Plural nouns of the CDP table sections, for their "nothing recorded" state. */
export const CDP_COMPANY_SECTION_EMPTY_NOUN: Partial<Record<CdpSectionKey, string>> = {
  meetings: 'meeting attendance',
  groups: 'group seats',
};
