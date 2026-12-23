// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { FilterOption } from '../interfaces';
import type { OrgEventsPageCopy, OrgEventsResponse, OrgEventsTabConfig, OrgEventsTabId } from '../interfaces/org-events.interface';
import { DEFAULT_EVENTS_PAGE_SIZE } from './events.constants';

/** Org Events page tabs in visible order (`upcoming` is the default). */
export const ORG_EVENTS_TABS: readonly OrgEventsTabConfig[] = [
  { id: 'upcoming', label: 'Upcoming', icon: 'fa-light fa-calendar-plus' },
  { id: 'past', label: 'Past', icon: 'fa-light fa-calendar-check' },
] as const;

/** Default tab — URL drops `?tab=` when active to keep deep links clean. */
export const DEFAULT_ORG_EVENTS_TAB_ID: OrgEventsTabId = 'upcoming';

/** Derived from ORG_EVENTS_TABS; used to validate `?tab=` query-param input. */
export const VALID_ORG_EVENTS_TAB_IDS: ReadonlySet<OrgEventsTabId> = new Set(ORG_EVENTS_TABS.map((t) => t.id));

/** Empty response sentinel for the Org Events list. */
export const EMPTY_ORG_EVENTS_RESPONSE: OrgEventsResponse = {
  data: [],
  total: 0,
  pageSize: DEFAULT_EVENTS_PAGE_SIZE,
  offset: 0,
};

/** Status filter options for the Org Events filter bar. */
export const ORG_EVENTS_STATUS_OPTIONS: FilterOption[] = [
  { label: 'All Statuses', value: null },
  { label: 'Registered', value: 'registered' },
  { label: 'Speaker Submitted', value: 'speaker-submitted' },
  { label: 'Speaker Accepted', value: 'speaker-accepted' },
  { label: 'Event Sponsor', value: 'event-sponsor' },
];

/** Valid org event status values for server-side validation. */
export const VALID_ORG_EVENT_STATUS_VALUES: ReadonlySet<string> = new Set(['registered', 'speaker-submitted', 'speaker-accepted', 'event-sponsor']);

/**
 * Statuses a CDP company is not measured on (lfx-self-serve#6613): its submitted talks are not credited to it and no
 * account records its sponsorships. Its Events page does not offer them, and the server refuses them.
 */
export const ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES: ReadonlySet<string> = new Set(['speaker-submitted', 'event-sponsor']);

/** Shown for an Events figure a CDP company is not measured on (submitted talks, sponsorship), never a 0 or a "No". */
export const ORG_EVENTS_NOT_MEASURED_LABEL = 'Not available';
export const ORG_EVENTS_NOT_MEASURED_TOOLTIP = 'Not available for non-member companies: no company account records this.';

export const ORG_EVENTS_PAGE_COPY: OrgEventsPageCopy = {
  description: "Your company's event footprint across LF events.",
  upcomingEmpty: 'No upcoming events were found for your company.',
  pastEmpty: 'No past events were found for your company.',
  attendeesOwner: 'My Company',
  loadError: "Something went wrong reading your company's events.",
};

/** The copy of another company's page: LF staff reading a CDP company, never "your company". */
export const ORG_EVENTS_CDP_PAGE_COPY: OrgEventsPageCopy = {
  description: "This company's event footprint across LF events.",
  upcomingEmpty: 'No upcoming events were found for this company.',
  pastEmpty: 'No past events were found for this company.',
  attendeesOwner: 'Company',
  loadError: "Something went wrong reading this company's events.",
};

export const ORG_EVENTS_ROLL_UP_PAGE_COPY: OrgEventsPageCopy = {
  description: "Your companies' event footprint across LF events.",
  upcomingEmpty: 'No upcoming events were found for your companies.',
  pastEmpty: 'No past events were found for your companies.',
  attendeesOwner: 'My Company',
  loadError: "Something went wrong reading your companies' events.",
};

export const ORG_EVENTS_ALL_COMPANIES_LABEL = 'All Companies';

export const ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE = 'Some companies in this family are not included because you do not have access to them.';

export const ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE = "This family's companies could not all be loaded, so these figures may be incomplete.";
