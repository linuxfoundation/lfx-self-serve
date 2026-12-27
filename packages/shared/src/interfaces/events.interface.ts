// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EVENT_REQUEST_SOURCE_TABLES, MY_EVENT_STATUS } from '../constants/events.constants';

import type { OffsetPaginatedResponse } from './api.interface';
import type { EventRegistration } from './event-registration.interface';

/**
 * The set of valid status filter values for foundation events.
 * Raw EVENT_STATUS DB values ('Active', 'Planned', 'Pending', 'Completed') are passed
 * directly as SQL bind parameters. 'coming-soon' is a synthetic sentinel that the server
 * maps to `EVENT_STATUS IN ('Pending', 'Planned')`.
 */
export type EventStatusFilter = 'Active' | 'Planned' | 'Pending' | 'Completed' | 'coming-soon';

/** The foundation events list's Type filter: the raw EVENT_CATEGORY values it can narrow to. */
export type EventTypeFilter = 'Conference' | 'Project Event';

/**
 * Canonical display values for a user's My Events registration status.
 * Derived from the {@link MY_EVENT_STATUS} constant so the union stays in sync with it.
 */
export type MyEventStatus = (typeof MY_EVENT_STATUS)[keyof typeof MY_EVENT_STATUS];

/**
 * Event item for the My Events dashboard
 */
export interface MyEvent {
  /** Unique event identifier */
  id: string;
  /** Event display name */
  name: string;
  /** External event URL */
  url: string;
  /** Event registration URL */
  registrationUrl: string | null;
  /** Resolved registration mode and URL (#6530). `registrationUrl` is kept for compatibility. */
  registration?: EventRegistration;
  /** Server-evaluated rollout (#6561): the wallet pass is on for this user and this event. Absent or false hides "Your pass". */
  walletPassAvailable?: boolean;
  /** Foundation short name (e.g. "CNCF", "OpenSSF") */
  foundation: string;
  /** ISO 8601 event start date string (e.g. "2026-11-10T00:00:00.000Z"); null for the undated travel fund community event */
  startDate: string | null;
  /** Human-readable date string (e.g. "Nov 10–13, 2026"); empty when the event has no dates */
  date: string;
  /** Human-readable location string (e.g. "Salt Lake City, UT") */
  location: string;
  /** User's role at the event (e.g. "Speaker", "Attendee", "Organizer"); empty string when not registered */
  role: string;
  /** Registration status (e.g. "Registered", "Not Registered", "Attended") */
  status: string;
  /** Whether the current user has registered for this event */
  isRegistered: boolean;
  /** ISO 8601 absolute timestamp (with offset) for the cutoff after which travel fund applications are no longer accepted; null when not set */
  travelFundEnd: string | null;
  /**
   * Travel fund and visa letter pickers only: the platform event ID, so a deep link can use either ID. `id` is the
   * Salesforce event ID there (for visa letters, the platform event ID when the event has no Salesforce match).
   */
  platformEventId?: string;
  /** Travel fund picker only: the standing community event, which needs the applicant's own event details */
  isCommunityEvent?: boolean;
  /** Travel fund picker only: the event's Salesforce project ID, which decides the project-specific questions (CNCF, PyTorch) */
  projectId?: string;
}

/**
 * Row shape for the my-events reads (ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS)
 * and the travel fund picker read (TRAVEL_FUND_EVENTS_TABLE).
 */
export interface MyEventRow {
  EVENT_ID: string;
  /**
   * Travel fund and visa letter picker reads only. EVENT_ID is the Salesforce event ID there
   * (for visa letters, falling back to the platform EVENT_ID when the event has no Salesforce match).
   */
  PLATFORM_EVENT_ID?: string | null;
  /** Travel fund picker read only: the undated, always-open community event */
  IS_COMMUNITY_EVENT?: boolean;
  EVENT_NAME: string;
  /** Null only for the travel fund community event */
  EVENT_START_DATE: Date | string | null;
  EVENT_END_DATE: Date | string | null;
  EVENT_LOCATION: string | null;
  EVENT_CITY: string | null;
  EVENT_COUNTRY: string | null;
  PROJECT_ID: string;
  PROJECT_NAME: string;
  /** Null on the travel fund picker read; the travel fund table does not carry it */
  PROJECT_SLUG: string | null;
  /** Null on the travel fund picker read; the travel fund table does not carry it */
  ACCOUNT_NAME: string | null;
  ACCOUNT_LOGO_URL: string | null;
  /** Null when the user has not registered for this event */
  USER_ROLE: string | null;
  /** Null when the user has not registered for this event */
  REGISTRATION_STATUS: string | null;
  TF_REQUEST_STATUS: string | null;
  VL_REQUEST_STATUS: string | null;
  /** Null when the user has not registered for this event */
  GROSS_REVENUE: number | null;
  /** Null when the user has not registered for this event */
  TAX_AMOUNT: number | null;
  /** Null when the user has not registered for this event */
  NET_REVENUE: number | null;
  IS_PAST_EVENT: boolean;
  /**
   * Origin of the event record (e.g. 'backfill' for CSV-imported historical attendance).
   * Null when the upstream row carries no source. See EVENT_SOURCE_BACKFILL.
   */
  EVENT_SOURCE: string | null;
  EVENT_URL: string | null;
  EVENT_REGISTRATION_URL: string | null;
  /** Null when the user has not registered for this event */
  USER_ATTENDED: number | null;
  /** True when the user has registered for this event */
  IS_REGISTERED: boolean;
  TOTAL_RECORDS: number;
  /** Cutoff timestamp (TIMESTAMP) after which travel fund applications are no longer accepted for this event; null when not set */
  TRAVEL_FUND_END_TS: Date | string | null;
}

/** The action a Recommended-for-you row offers, named from the server-resolved registration mode. */
export interface RecommendedEventAction {
  label: string;
  icon: string;
  /** Set where the visible label does not say enough, e.g. that the action opens a new tab. */
  ariaLabel?: string;
  target: { href: string; internal: boolean };
}

/**
 * Paginated API response for my events
 */
export type MyEventsResponse = OffsetPaginatedResponse<MyEvent>;

/**
 * Raw row returned from ANALYTICS.SILVER_DIM.EVENTS
 */
export interface EventRow {
  EVENT_ID: string;
  EVENT_NAME: string;
  EVENT_CATEGORY: string | null;
  EVENT_START_DATE: Date | string;
  EVENT_END_DATE: Date | string | null;
  EVENT_LOCATION: string | null;
  EVENT_CITY: string | null;
  EVENT_COUNTRY: string | null;
  EVENT_STATUS: string | null;
  IS_PAST_EVENT: boolean;
  EVENT_URL: string | null;
  EVENT_REGISTRATION_URL: string | null;
  ATTENDEES: number | null;
  TOTAL_RECORDS: number;
}

/**
 * Event item for the Foundation Events dashboard
 */
export interface FoundationEvent {
  /** Unique event identifier */
  id: string;
  /** Event display name */
  name: string;
  /** Event category (e.g. "Conference", "Summit") */
  category: string | null;
  /** External event URL */
  url: string;
  /** Event registration URL */
  registrationUrl: string | null;
  /** Human-readable date string (e.g. "Nov 10–13, 2026") */
  date: string;
  /** Human-readable location string (e.g. "Salt Lake City, UT") */
  location: string;
  /** Raw EVENT_STATUS value from the database (e.g. 'Active', 'Planned', 'Completed') */
  status: string | null;
  /** Whether the event is in the past */
  isPast: boolean;
  /** Number of attendees (only populated for past events) */
  attendees: number | null;
  /**
   * True when the row links to the event workspace: the shared Health Metrics service holds a record for the event id and
   * the caller may see it. A `servedOnly` row has no such record, so only the caller's access is checked.
   */
  hasWorkspace: boolean;
  /** Known only to the event service (#7626): no event page, type, status or attendees. */
  servedOnly?: true;
}

/**
 * Foundation event with computed action properties for the events table
 */
export interface FoundationEventWithActions extends FoundationEvent {
  /** Display label derived from raw status (e.g. 'Active' → 'Registration Open') */
  displayStatus: string | null;
  actionLabel: string;
  isOutlined: boolean;
}

/**
 * Paginated API response for foundation events
 */
export type EventsResponse = OffsetPaginatedResponse<FoundationEvent>;

/**
 * Response for distinct event organizations (ACCOUNT_NAME values)
 */
export interface MyEventOrganizationsResponse {
  data: string[];
}

/**
 * Sort change event emitted by the events table
 */
export interface SortChangeEvent {
  field: string;
}

/**
 * Page change event emitted by the events table
 */
export interface PageChangeEvent {
  offset: number;
  pageSize: number;
}

/**
 * Tab identifier for the events list component
 */
export type EventTabId = 'upcoming' | 'registration-open' | 'past' | 'visa-letters' | 'travel-funding';

/** The two reorderable blocks of the My Events page. */
export type MyEventsSectionId = 'events' | 'recommended';

/**
 * Tab definition for the events list component
 */
export interface EventTab {
  id: EventTabId;
  label: string;
  countKey?: 'upcoming' | 'registrationOpen' | 'past';
}

/**
 * Step identifiers for the visa letter application dialog
 */
export type VisaRequestStep = 'select-event' | 'terms' | 'apply';

/**
 * Step identifiers for the travel fund application dialog
 */
export type TravelFundStep = 'select-event' | 'terms' | 'about-me' | 'expenses';

/**
 * Represents the render state of a single step in a multi-step dialog's step indicator
 */
export interface DialogStepState {
  id: string;
  label: string;
  number: number;
  isActive: boolean;
  isCompleted: boolean;
}

/**
 * Parameters for fetching event requests (visa letters or travel fund) from the API
 */
export interface GetEventRequestsParams {
  eventId?: string;
  projectName?: string;
  searchQuery?: string;
  status?: string;
  sortField?: string;
  pageSize?: number;
  offset?: number;
  sortOrder?: 'ASC' | 'DESC';
}

/**
 * Parameters for fetching my events from the API
 */
export interface GetMyEventsParams {
  isPast?: boolean;
  eventId?: string;
  projectName?: string;
  searchQuery?: string;
  role?: string;
  status?: string;
  sortField?: string;
  pageSize?: number;
  offset?: number;
  sortOrder?: 'ASC' | 'DESC';
  /** When true, only events the user has registered for are returned */
  registeredOnly?: boolean;
  /** ISO 8601 date string — include only events starting on or after this date */
  startDateFrom?: string;
  /** ISO 8601 date string — include only events starting on or before this date */
  startDateTo?: string;
  /** Filter events by country (e.g. "United States") */
  country?: string;
  isVisaRequestAccepted?: boolean;
}

/**
 * Parameters for fetching upcoming events that accept travel fund applications
 */
export interface GetTravelFundEventsParams {
  eventId?: string;
  searchQuery?: string;
  /** ISO 8601 date string — include only events starting on or after this date */
  startDateFrom?: string;
  /** ISO 8601 date string — include only events starting on or before this date */
  startDateTo?: string;
  /** Filter events by country (e.g. "United States") */
  country?: string;
  pageSize?: number;
  offset?: number;
}

/**
 * Parameters for fetching event organizations from the API
 */
export interface GetEventOrganizationsParams {
  projectName?: string;
  /** When true, returns only foundations from the user's registered past events */
  isPast?: boolean;
  /** Limits upcoming foundations to accepted user registrations rather than affiliated discovery. */
  registeredOnly?: boolean;
}

/**
 * Parameters for fetching foundation events from the API
 */
export interface GetEventsParams {
  isPast?: boolean;
  eventId?: string;
  projectNames?: string[];
  searchQuery?: string;
  /** Filter by event status. See {@link EventStatusFilter} for supported values. */
  status?: EventStatusFilter;
  /** Narrow to one event category (Conference or Project Event). */
  category?: EventTypeFilter;
  /** The selected foundation's slug; with it the response marks which rows have an event workspace. */
  foundationSlug?: string;
  sortField?: string;
  pageSize?: number;
  offset?: number;
  sortOrder?: 'ASC' | 'DESC';
}

/**
 * Parameters for fetching certificate from the API
 */
export interface GetCertificateParams {
  eventId: string;
}

export interface PDFTemplateDetails {
  address: string;
  link: string;
  name: string;
  desc: string;
  onBehalf: string;
  logo: string;
  /** Rendered logo width in PDF points; falls back to DEFAULT_LOGO_WIDTH when omitted */
  logoWidth?: number;
  signature: string;
  signatureText: string;
}

export interface CertificateEventRow {
  EVENT_NAME: string;
  EVENT_START_DATE: Date | string;
  EVENT_END_DATE: Date | string | null;
  EVENT_LOCATION: string | null;
  EVENT_CITY: string | null;
  EVENT_COUNTRY: string | null;
  /** Origin system for the event (cvent, regfox, bevy, backfill); 'backfill' identifies CSV-imported events */
  EVENT_SOURCE: string | null;
  PROJECT_ID: string;
  /** Attendance flag (1 = attended); certificates are only issued for attended events */
  USER_ATTENDED: number | null;
}

/**
 * Who a "my events" query matches: the user's Salesforce ID from user-service (null when the lookup
 * failed) OR their session email, so merged accounts still see registrations made under another email.
 */
export interface EventRegistrantIdentity {
  email: string;
  userId: string | null;
}

export interface CertificateData {
  eventId: string;
  registrant: EventRegistrantIdentity;
  userName: string;
}

/**
 * Result of generating a Certificate of Attendance PDF: the buffer plus its download filename.
 * Typed as `Uint8Array` (which `Buffer` structurally satisfies) so this browser-consumed shared
 * package doesn't couple its type surface to Node's `Buffer` global.
 */
export interface CertificateResult {
  pdf: Uint8Array;
  fileName: string;
}

/**
 * Upstream letter-system state for a visa letter request (user-service `hsTicketStatus`).
 * Snowflake collapses these into four labels, so this is the authoritative value — see #2740.
 */
export type VisaLetterTicketStatus = 'submitted' | 'approved' | 'denied' | 'letter_issued' | 'letter_issued_archived' | 'expired';

/** Who pays for the delegate's travel and accommodation, as recorded on the letter request */
export type VisaLetterPaidBy = AttendeeAccommodationPaidBy;

/** Attendee block of a user-service visa letter request (only the fields the letter prints) */
export interface VisaLetterAttendee {
  nameAsPerPassport?: string;
  passportNumber?: string;
  birthDate?: string;
  birthCountry?: string;
  jobTitle?: string;
  contactNumber?: string;
  Account?: { Name?: string };
  Address?: {
    Street?: string;
    City?: string;
    State?: string;
    PostalCode?: string;
    Country?: string;
  };
}

/** Event block of a user-service visa letter request */
export interface VisaLetterEvent {
  id?: string;
  name?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  city?: string;
  state?: string;
  country?: string;
}

/** One entry of `GET /user-service/v1/users/{salesforceID}/visaletterrequests` */
export interface VisaLetterRequest {
  id: string;
  hsTicketID?: number;
  hsTicketStatus?: VisaLetterTicketStatus;
  isManualVisaLetter?: boolean;
  visaLetterIssuedDate?: string;
  CreatedDate?: string;
  attendeeType?: 'attendee' | 'speaker';
  attendeeAccommodationPaidBy?: VisaLetterPaidBy;
  attendee?: VisaLetterAttendee;
  event?: VisaLetterEvent;
}

/** Envelope of the user-service visa letter request list */
export interface VisaLetterRequestsResponse {
  Data?: VisaLetterRequest[];
}

/** Legal entity whose letterhead and wording a visa letter carries, chosen by event country */
export interface VisaLetterEntity {
  name: string;
  address: string;
  link: string;
  logo: string;
  logoWidth: number;
  /** Organization printed under the signature */
  signatureOrg: string;
  /** Print the event name under the signature instead of `signatureOrg` (LF Open Source letters) */
  signatureOrgFromEvent: boolean;
  /** Whether the body links the LF members page (omitted for LF Open Source) */
  showMembersLink: boolean;
  /** Day-first long dates (e.g. "05 March 2026") instead of "Mar 05, 2026" */
  dayFirstDates: boolean;
}

/** Result of generating a visa support letter PDF: the buffer plus its download filename */
export interface VisaLetterResult {
  pdf: Uint8Array;
  fileName: string;
}

/**
 * Raw row returned from ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS for visa letter requests
 */
export interface VisaRequestRow {
  EVENT_ID: string;
  EVENT_NAME: string;
  EVENT_URL: string | null;
  EVENT_LOCATION: string | null;
  EVENT_CITY: string | null;
  EVENT_COUNTRY: string | null;
  /** Date the visa letter was applied for */
  APPLICATION_DATE: Date | string | null;
  /** Visa letter request status. Actual Snowflake values: "Submitted", "Approved", "Denied", "Expired" */
  REQUEST_STATUS: string;
  TOTAL_RECORDS: number;
  /** Cutoff timestamp (TIMESTAMP) after which travel fund applications are no longer accepted for this event; null when not set. Carried on visa request rows for shape parity but suppressed in rendering (travel-fund only). */
  TRAVEL_FUND_END_TS: Date | string | null;
  /** True once the event has ended (end date, falling back to start date); null when both dates are missing */
  EVENT_ENDED: boolean | null;
}

/**
 * Visa letter request item for the My Events visa-letters tab
 */
export interface VisaRequest {
  /** Unique event identifier */
  id: string;
  /** Event display name */
  name: string;
  /** External event URL */
  url: string;
  /** Human-readable location string (e.g. "Salt Lake City, UT") */
  location: string;
  /** Human-readable application date string (e.g. "Jan 15, 2026") */
  applicationDate: string;
  /** Visa letter request status (e.g. "Submitted", "Approved", "Denied", "Expired") */
  status: string;
  /** ISO 8601 absolute timestamp (with offset) for the cutoff after which travel fund applications are no longer accepted; null when not set. Present on visa request rows but suppressed in rendering (travel-fund only). */
  travelFundEnd: string | null;
  /** True once the event has ended; gates the visa letter download (presentational only, the server re-checks issuance) */
  eventEnded: boolean;
}

/**
 * Paginated API response for visa letter requests
 */
export type VisaRequestsResponse = OffsetPaginatedResponse<VisaRequest>;

/**
 * Travel fund request item — identical shape to VisaRequest (event name, location, application date, status)
 */
export type TravelFundRequest = VisaRequest;

/**
 * Paginated API response for travel fund requests
 */
export type TravelFundRequestsResponse = OffsetPaginatedResponse<TravelFundRequest>;

/**
 * Valid sort order values for event queries
 */
export type EventSortOrder = 'ASC' | 'DESC';

/** Snowflake table an event request list reads. */
export type EventRequestSourceTable = (typeof EVENT_REQUEST_SOURCE_TABLES)[keyof typeof EVENT_REQUEST_SOURCE_TABLES];

/**
 * Server-side options for fetching event requests (visa letters or travel fund) — required pagination/sort fields
 */
export interface GetEventRequestsOptions {
  eventId?: string;
  projectName?: string;
  searchQuery?: string;
  status?: string;
  sortField?: string;
  pageSize: number;
  offset: number;
  sortOrder: EventSortOrder;
}

/**
 * Server-side options for fetching user events (required pagination/sort fields)
 */
export interface GetMyEventsOptions {
  isPast?: boolean;
  eventId?: string;
  projectName?: string;
  searchQuery?: string;
  role?: string;
  status?: string;
  sortField?: string;
  pageSize: number;
  offset: number;
  sortOrder: EventSortOrder;
  /** When true, only events the user has registered for are returned */
  registeredOnly?: boolean;
  /** ISO 8601 date string — include only events starting on or after this date */
  startDateFrom?: string;
  /** ISO 8601 date string — include only events starting on or before this date */
  startDateTo?: string;
  /** Filter events by country (e.g. "United States") */
  country?: string;
  /** Project slugs from persona detection — scopes upcoming events to affiliated projects */
  affiliatedProjectSlugs?: string[];
  /** When true, only events that offer visa letters (IS_VISA_REQUEST_ACCEPTED) are returned */
  isVisaRequestAccepted?: boolean;
}

/**
 * Server-side options for fetching travel fund events (required pagination fields)
 */
export interface GetTravelFundEventsOptions extends GetTravelFundEventsParams {
  pageSize: number;
  offset: number;
}

/**
 * Response for distinct event countries
 */
export interface GetUpcomingCountriesResponse {
  data: string[];
}

/**
 * Server-side options for fetching foundation events (required pagination/sort fields)
 */
export interface GetEventsOptions {
  isPast?: boolean;
  eventId?: string;
  projectNames?: string[];
  searchQuery?: string;
  /** Filter by event status. See {@link EventStatusFilter} for supported values. */
  status?: EventStatusFilter;
  /** Narrow to one event category (Conference or Project Event). */
  category?: EventTypeFilter;
  sortField?: string;
  pageSize: number;
  offset: number;
  sortOrder: EventSortOrder;
}

/**
 * Server-side options for fetching distinct event organizations
 */
export interface GetEventOrganizationsOptions {
  projectName?: string;
  /** When true, returns only foundations from the authenticated user's registered past events */
  isPast?: boolean;
  /** Limits upcoming foundations to accepted user registrations rather than affiliated discovery. */
  registeredOnly?: boolean;
  /** Project slugs from persona detection — scopes upcoming foundations to affiliated projects */
  affiliatedProjectSlugs?: string[];
}

// ---------------------------------------------------------------------------
// Travel Fund Application
// ---------------------------------------------------------------------------

export interface TravelFundAboutMe {
  firstName: string;
  lastName: string;
  email: string;
  citizenshipCountry: string;
  /** Immutable id of the linked GitHub account the applicant connected; the server re-reads the handle from the identity provider */
  githubId: string;
  /** Bare LinkedIn vanity slug (optional) */
  linkedinHandle?: string;
  /** Personal website URL (optional) */
  websiteUrl?: string;
  company: string;
  organizationID: string;
  canReceiveFunds: string;
  travelFromCountry: string;
  accommodationNumberOfNights: number;
  openSourceInvolvement: string;
  isLgbtqia: boolean;
  isWoman: boolean;
  isPersonWithDisability: boolean;
  isDiversityOther: boolean;
  /** The applicant's own group, asked only when isDiversityOther is checked */
  diversityOtherDescription?: string;
  preferNotToAnswer: boolean;
  attendingForCompany: string;
  willingToBlog: string;
  /** Partial funding description, asked only when canReceiveFunds is 'partial_assistance' */
  companyPayDescription?: string;
  /** CNCF events only */
  scholarshipReason?: string;
  /** CNCF events only: 'yes' | 'no' */
  receivedTravelFundingLast12Months?: string;
  /** CNCF events only: 'yes' | 'no' */
  isActiveKubernetesMaintainer?: string;
  /** CNCF events only: 'yes' | 'no' */
  isCncfAmbassador?: string;
  /** CNCF events only: 'yes' | 'no' */
  isActiveCncfProjectMaintainer?: string;
  /** CNCF events only */
  contributedCncfProjectsList?: string;
  /** PyTorch events only: 'yes' | 'no' */
  isActivePytorchContributorOrMaintainer?: string;
}

/** The linked GitHub account a travel fund application is made with. */
export interface TravelFundGithubAccount {
  /** Immutable GitHub account number */
  githubId: string;
  /** GitHub username (Auth0 nickname) */
  githubUsername: string;
}

/** The emails a travel fund applicant can choose from: exactly the ones the server accepts on submit. */
export interface TravelFundEmails {
  /** Lowercased, primary first, then verified alternates; only the session email when the lookup fails */
  emails: string[];
}

/** What the About Me step's Online presence cards start from. */
export interface TravelFundOnlinePresence {
  /** First linked GitHub identity with a username; null when none is linked */
  githubAccount: TravelFundGithubAccount | null;
  /** LinkedIn slug to pre-fill from the profile's LinkedIn; '' when there is none */
  linkedinHandle: string;
}

/** An in-progress travel fund application saved to sessionStorage while the applicant leaves to connect GitHub. */
export interface TravelFundPendingApplication {
  /** Epoch ms when saved; older than the TTL is discarded */
  savedAt: number;
  /** Session subject of the applicant who saved it; anyone else signed in to the tab never gets it back */
  ownerSub: string;
  eventId: string;
  step: TravelFundStep;
  /** About Me answers, without the underrepresented-group answers (see TRAVEL_FUND_PENDING_OMITTED_FIELDS) */
  aboutMe: Partial<TravelFundAboutMe>;
  communityEvent?: TravelFundCommunityEvent;
  expenses?: TravelFundExpenses;
}

/** What the My Events page hands the travel fund dialog to reopen a saved application. */
export interface TravelFundRestoredApplication {
  application: TravelFundPendingApplication;
  /** The GitHub connect outcome the return carried */
  connectOutcome: TravelFundGithubConnectOutcome;
}

/** How a GitHub connect round trip ended, as the About Me step reports it. */
export type TravelFundGithubConnectOutcome = 'none' | 'failed' | 'already-linked' | 'linked';

/** How the applicant's company will fund the trip — maps to fundingTypeFromOrganization in the user-service API. 'yes' is CNCF only. */
export type TravelFundOrgFundingType = 'yes' | 'partial_assistance' | 'no_funding';

export interface TravelFundExpenses {
  airfareCost: number;
  airfareNotes: string;
  hotelCost: number;
  hotelNotes: string;
  groundTransportCost: number;
  groundTransportNotes: string;
  estimatedTotal: number;
}

/** The event outside the LF calendar a community travel fund application is for. Dates are YYYY-MM-DD. */
export interface TravelFundCommunityEvent {
  name: string;
  country: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  startDate: string;
  endDate: string;
}

export interface TravelFundApplication {
  eventId: string;
  eventName: string;
  /** Required when the selected event is the community event */
  communityEvent?: TravelFundCommunityEvent;
  termsAccepted: boolean;
  aboutMe: TravelFundAboutMe;
  expenses: TravelFundExpenses;
}

/**
 * The community-event fields of a user-service travel fund request. myprofile sends every one of them for every
 * event: for an event other than the community event, the text fields are '' and the dates are tomorrow's.
 */
export interface TravelFundUserServiceCommunityEventFields {
  isCommunityEvent: boolean;
  communityEventName: string;
  communityEventLocationName: string;
  communityEventLocationAddress: string;
  communityEventLocationCity: string;
  communityEventLocationState: string;
  communityEventLocationZip: string;
  communityEventLocationCountry: string;
  /** YYYY-MM-DDT00:00:00Z */
  communityEventStartDate: string;
  /** YYYY-MM-DDT00:00:00Z */
  communityEventEndDate: string;
  /** The open source involvement answer; '' for CNCF events, which don't ask it */
  communityEventJustificationForFunding: string;
}

/** The funding and project-specific fields of a user-service travel fund request; each is always sent. */
export interface TravelFundUserServiceProjectFields {
  fundingRequestOption: string;
  fundingTypeFromOrganization: string;
  fundedFromOrganization: boolean;
  fundingFromOrgPartialDescription: string;
  scholarshipReason: string;
  projectInvolvementDescription: string;
  receivedTravelFundingLast12Months: boolean;
  isActiveKubernetesMaintainer: boolean;
  isCNCFAmbassador: boolean;
  isActiveCNCFProjectMaintainer: boolean;
  isActivePytorchProjectContributorOrMaintainer: boolean;
  contributedCNCFProjectsList: string;
  attendingOnBehalfOfOrg: boolean;
  isCNCFEvent: boolean;
  isPyTorchEvent: boolean;
}

/**
 * The body of `POST /user-service/v1/users/{id}/travelfundrequests`: the keys and values myprofile sent,
 * plus `username`, which only self-serve sends.
 */
export interface TravelFundUserServiceRequest extends TravelFundUserServiceCommunityEventFields, TravelFundUserServiceProjectFields {
  accommodationNumberOfNights: number;
  citizenshipCountry: string;
  email: string;
  /** The event's user-service ID; 'community' for the community event */
  eventID: string;
  firstName: string;
  lastName: string;
  onBehalfRequest: boolean;
  organizationID: string;
  requestingUserID: string;
  travelCostEstimationUSD: number;
  travelingFromCountry: string;
  userID: string;
  /** Self-serve only: the applicant's chosen email */
  username: string;
  isDiversityLGBTQIAPlus: boolean;
  isDiversityOther: boolean;
  /** The "Other" group description; '' when Other isn't checked */
  diversityGroupOtherDescription: string;
  isDiversityPersonWithDisability: boolean;
  isDiversityPreferNotToAnswer: boolean;
  isDiversityWoman: boolean;
  githubHandle: string;
  publicProfileLink: string;
  willingToWriteBlogOnEvent: boolean;
}

/** Server-side result of resolving a submitted travel fund event ID against the open travel fund events */
export interface OpenTravelFundEvent {
  /**
   * The event ID user-service accepts: its `platform.event_view.sfid`, which is the platform event ID when the event has one
   * and the Salesforce event ID otherwise. Sending the Salesforce ID for a platform event fails with a 404.
   */
  userServiceEventId: string;
  isCommunityEvent: boolean;
  /** Salesforce project ID; null for the community event */
  projectId: string | null;
}

/** Server-derived project flags for a travel fund event; sent to user-service as isCNCFEvent / isPyTorchEvent */
export interface TravelFundProjectFlags {
  isCNCFEvent: boolean;
  isPyTorchEvent: boolean;
}

export interface TravelFundApplicationResponse {
  success: boolean;
  message: string;
}

// ---------------------------------------------------------------------------
// Visa Request Application
// ---------------------------------------------------------------------------

/** Who pays for the attendee's accommodation — maps to attendeeAccommodationPaidBy in the user-service API */
export type AttendeeAccommodationPaidBy = 'delegate' | 'delegates_company' | 'the_linux_foundation' | 'cncf';

/** Attendee role at the event — maps to attendeeType in the user-service API */
export type AttendeeType = 'attendee' | 'speaker';

export interface VisaRequestApplicantInfo {
  firstName: string;
  lastName: string;
  email: string;
  /** Full name exactly as printed on the passport; the letter prints it as the delegate's name */
  nameAsPerPassport: string;
  passportNumber: string;
  /** Full country name, not an ISO code: user-service stores it as submitted */
  birthCountry: string;
  /** Maps to contactNumber in the user-service API */
  phone: string;
  jobTitle: string;
  /** Organization ID — selected from the autocomplete component */
  organizationID: string;
  company: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  zip: string;
  /** Full country name of the mailing address, not an ISO code */
  addressCountry: string;
  /** Who pays for the attendee's accommodation */
  attendeeAccommodationPaidBy: AttendeeAccommodationPaidBy;
  /** Attendee role at the event */
  attendeeType: AttendeeType;
  /** Date of birth as a `YYYY-MM-DD` calendar date; a `Date` would serialize as an instant and shift the day */
  birthDate: string | null;
}

export interface VisaRequestApplication {
  eventId: string;
  eventName: string;
  termsAccepted: boolean;
  applicantInfo: VisaRequestApplicantInfo;
}

export interface VisaRequestApplicationResponse {
  success: boolean;
  message: string;
}

export type RequestType = 'visa' | 'travel-fund';
export type TimeFilterValue = 'any' | 'this-month' | 'next-3-months';

// ---------------------------------------------------------------------------
// Organization Search
// ---------------------------------------------------------------------------

/**
 * A single organization result from the API Gateway organization search endpoint.
 * Only ID and Name are surfaced — the upstream response contains many additional fields.
 */
export interface OrgSearchResult {
  id: string;
  name: string;
}

/**
 * Response for organization name search
 */
export interface OrgSearchResponse {
  data: OrgSearchResult[];
}

/**
 * Body of `POST /api/events/create-organization`: a company added from the visa letter or travel fund Company field.
 * `website` is the company's lowercase host (`normalizeCompanyWebsite`).
 */
export interface OrgCreateRequest {
  name: string;
  website: string;
}

/** The Add Company dialog's refusal when another company already has the website's domain: names that company. */
export interface AddCompanyDomainTakenError {
  kind: 'domain';
  domain: string;
  company: string;
}

/** The Add Company dialog's refusal when organization-service answers 409: the company already exists. */
export interface AddCompanyExistsError {
  kind: 'exists';
}

/** The Add Company dialog's message for any other failure of the domain check or the create. */
export interface AddCompanyFailedError {
  kind: 'failed';
}

/** Why the Add Company dialog's last Add created nothing. */
export type AddCompanyDialogError = AddCompanyDomainTakenError | AddCompanyExistsError | AddCompanyFailedError;
