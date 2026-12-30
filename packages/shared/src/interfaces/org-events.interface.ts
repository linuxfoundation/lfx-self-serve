// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OffsetPaginatedResponse } from './api.interface';
import type { EventRegistration } from './event-registration.interface';
import type { OrgEventsParticipation, OrgEventsScope } from './org-events-filters.interface';
import type { OrgLensTimeRange } from './org-lens-time-range.interface';
import type { OrgLensRowOrganization } from './org-memberships.interface';
import type { OrgLensRollUpCoverage, OrgRollUpSetOrg } from './org-selector.interface';

/** Tab identifier for the Org Events page tab strip. */
export type OrgEventsTabId = 'upcoming' | 'past';

/** Stat-card filter identifier for the Org Events page. */
export type OrgEventStatFilterId = 'total' | 'past' | 'upcoming';

/** Tab definition for the Org Events page. */
export interface OrgEventsTabConfig {
  readonly id: OrgEventsTabId;
  readonly label: string;
  readonly icon: string;
}

/** A single event in the org events list. */
export interface OrgEvent {
  /** A row drawn from a company code for an event the list does not hold (#7832): its counts are unknown. */
  codeOnly?: boolean;
  readonly eventId: string;
  readonly eventName: string;
  readonly foundation: string | null;
  readonly eventStartDate: string | null;
  readonly eventEndDate: string | null;
  readonly eventLocation: string | null;
  readonly eventCity: string | null;
  readonly eventCountry: string | null;
  readonly eventUrl: string | null;
  readonly eventRegistrationUrl: string | null;
  /** Resolved registration mode and URL (#6530); `eventRegistrationUrl` is kept for compatibility. */
  readonly registration?: EventRegistration;
  /** Distinct people whose own registration carries a company email, for the served `participation` (Upcoming events always count registrations). */
  readonly orgAttendeeCount: number;
  /**
   * Event-wide registration goal; `null` when the event has none, or when its goal is 0.
   *
   * OPTIONAL as well as nullable, and the two mean different things: ABSENT means the caller may not
   * see it — not LF staff, or LF staff impersonating another user, since "view as" shows the member's
   * view and that view has no goal in it. #4432 requires the figure to be missing from the payload
   * rather than merely unrendered for external admins. `null` means the caller may see it and there is
   * none to see.
   */
  readonly eventRegistrationsGoal?: number | null;
  readonly orgSpeakerAcceptedCount: number;
  /** `null`: not measured for the company (a CDP company, whose submitted talks are not credited to it). */
  readonly orgSpeakerSubmittedCount: number | null;
  /** `null`: not measured for the company (a CDP company, whose sponsorships no account records). */
  readonly isOrgSponsor: boolean | null;
  readonly organization?: OrgLensRowOrganization;
}

/** Paginated response for org events. */
export type OrgEventsResponse = OffsetPaginatedResponse<OrgEvent>;

/** Org event row with presentation fields pre-baked for template rendering (avoids method calls in template). */
export interface OrgEventRowVm extends OrgEvent {
  readonly dateRange: string;
  readonly rowKey: string;
}

/** Frontend query params for GET /api/orgs/:accountId/lens/events. */
export interface GetOrgEventsParams {
  /** Events the company holds a code for (#7832). */
  codeEvents?: string[];
  onlyCodeEvents?: boolean;
  readonly isPast?: boolean;
  readonly searchQuery?: string;
  readonly status?: string | null;
  readonly pageSize?: number;
  readonly offset?: number;
  readonly sortField?: string;
  readonly sortOrder?: 'ASC' | 'DESC';
  /** "Count"; omitted means the default. Ignored on the Upcoming tab. */
  readonly participation?: OrgEventsParticipation;
  /** "Show"; omitted means the default. */
  readonly eventScope?: OrgEventsScope;
  /** Foundation id; omitted or `''` is All Foundations. */
  readonly foundation?: string;
  /** Applies to the Past tab only; omitted means the default. */
  readonly range?: OrgLensTimeRange;
  readonly company?: string;
}

export interface OrgEventsPageCopy {
  readonly description: string;
  readonly upcomingEmpty: string;
  readonly pastEmpty: string;
  readonly attendeesOwner: string;
  readonly loadError: string;
}

/** Summary counts for the Org Events stat strip. */
export interface OrgEventsSummary {
  readonly totalEvents: number;
  readonly pastEvents: number;
  readonly upcomingEvents: number;
  readonly organizations?: readonly OrgLensRowOrganization[];
  readonly rollUp?: OrgLensRollUpCoverage;
}

/** Backend options for OrgLensEventsService.getOrgEvents. */
export interface GetOrgEventsOptions {
  /** Events the company holds a code for: listed whatever the scope (#7832). */
  codeEventIds?: string[];
  onlyCodeEvents?: boolean;
  readonly isPast: boolean;
  readonly searchQuery?: string;
  readonly status?: string | null;
  readonly pageSize: number;
  readonly offset: number;
  readonly sortField: string;
  readonly sortOrder: 'ASC' | 'DESC';
  readonly participation: OrgEventsParticipation;
  readonly eventScope: OrgEventsScope;
  readonly foundation: string;
  readonly range: OrgLensTimeRange;
}

export interface OrgEventsFamilyScope {
  readonly rollUpKey: string;
  readonly members: readonly OrgRollUpSetOrg[];
  readonly organizations: readonly OrgRollUpSetOrg[];
  readonly coverage: OrgLensRollUpCoverage;
}

/** A single person in the per-event attendees drawer: everyone the picked option credits to the organization, by name (title only for roster employees). */
export interface OrgEventAttendee {
  readonly contactId: string;
  readonly name: string;
  readonly jobTitle: string | null;
}

/** Attendee row with presentation fields pre-baked for template rendering (avoids method calls in template). */
export interface OrgEventAttendeeVm extends OrgEventAttendee {
  readonly initials: string;
  readonly avatarColorClass: string;
}

/** Response for GET /api/orgs/:accountId/lens/events/:eventId/attendees */
export interface OrgEventAttendeesDrawerResponse {
  readonly eventId: string;
  readonly eventName: string;
  /** People in `data`: everyone the picked option counts for the event, narrowed by any name search. */
  readonly total: number;
  readonly data: readonly OrgEventAttendee[];
}

/** Foundation dropdown option on the Events page. */
export interface OrgEventFoundationOption {
  readonly id: string;
  readonly name: string;
}

/** Response for GET /api/orgs/:accountId/lens/events/foundations — foundations that have events under the picked `eventScope`. */
export interface OrgEventFoundationsResponse {
  readonly data: readonly OrgEventFoundationOption[];
}

/** A single org employee in the per-event speakers drawer. */
export interface OrgEventSpeaker {
  readonly contactId: string;
  readonly name: string;
  readonly jobTitle: string | null;
  readonly status: 'ACCEPTED' | 'SUBMITTED';
}

/** Speaker row with presentation fields pre-baked for template rendering (avoids method calls in template). */
export interface OrgEventSpeakerVm extends OrgEventSpeaker {
  readonly initials: string;
  readonly avatarColorClass: string;
}

/** Response for GET /api/orgs/:accountId/lens/events/:eventId/speakers */
export interface OrgEventSpeakersResponse {
  readonly eventId: string;
  readonly eventName: string;
  readonly acceptedCount: number;
  /** `null`: not measured for the company (a CDP company lists accepted speakers only). */
  readonly submittedCount: number | null;
  readonly data: readonly OrgEventSpeaker[];
}
