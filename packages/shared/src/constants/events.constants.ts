// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FoundationEventStatus } from '../enums';
import type {
  AttendeeAccommodationPaidBy,
  AttendeeType,
  EventTabId,
  FilterOption,
  FilterPillOption,
  MyEventsResponse,
  EventsResponse,
  MyEventOrganizationsResponse,
  MyEventStatus,
  MyEventsSectionId,
  OrgSearchResult,
  TagSeverity,
  TravelFundAboutMe,
  TravelFundOrgFundingType,
  TravelFundRequestsResponse,
  VisaRequestsResponse,
  TravelFundStep,
  VisaRequestStep,
} from '../interfaces';

export const EVENT_ROLE_OPTIONS: FilterOption[] = [
  { label: 'All Roles', value: null },
  { label: 'Attendee', value: 'attendee' },
  { label: 'Registered', value: 'registered' },
  { label: 'Speaker', value: 'speaker' },
  { label: 'Sponsor', value: 'sponsor' },
];

export const MY_EVENT_STATUS_OPTIONS: FilterOption[] = [
  { label: 'All Statuses', value: null },
  { label: 'Registered', value: 'registered' },
  { label: 'Attended', value: 'attended' },
  { label: 'Not Registered', value: 'not-registered' },
];

/**
 * Canonical display values for a user's My Events registration status.
 * Derived server-side in EventsService.mapRowToEvent and consumed by the UI
 * (status tag + Download Certificate gating). Keep in sync with the table's statusSeverityMap.
 */
export const MY_EVENT_STATUS = {
  ATTENDED: 'Attended',
  REGISTERED: 'Registered',
  NOT_REGISTERED: 'Not Registered',
} as const;

/** Font Awesome icon per My Events status, shown on the table's status tag so a registration reads at a glance. */
export const MY_EVENT_STATUS_ICON_MAP: Partial<Record<MyEventStatus, string>> = {
  [MY_EVENT_STATUS.REGISTERED]: 'fa-light fa-circle-check',
  [MY_EVENT_STATUS.ATTENDED]: 'fa-light fa-badge-check',
};

/**
 * EVENT_SOURCE value marking a CSV-imported (backfilled) event registration.
 *
 * These rows are attendance records by construction — the upstream dbt model hard-codes
 * user_attended = TRUE for them because the import only exists for people who were there.
 * Their IS_PAST_EVENT flag, by contrast, is a build-time snapshot frozen into a materialized
 * table and can stay stale indefinitely against the synthetic dates these rows carry.
 * So for backfill rows USER_ATTENDED, not IS_PAST_EVENT, is the authoritative signal.
 */
export const EVENT_SOURCE_BACKFILL = 'backfill';

export const VISA_REQUEST_STATUS_OPTIONS: FilterOption[] = [
  { label: 'All Statuses', value: null },
  { label: 'Submitted', value: 'Submitted' },
  { label: 'Approved', value: 'Approved' },
  { label: 'Denied', value: 'Denied' },
  { label: 'Expired', value: 'Expired' },
];

export const EVENT_REQUEST_STATUS_SEVERITY_MAP: Partial<Record<string, TagSeverity>> = {
  Submitted: 'info',
  Approved: 'success',
  Denied: 'danger',
  Expired: 'secondary',
};

/**
 * Snowflake label on visa rows whose letter can be downloaded. Upstream renames `letter_issued` to
 * `Approved` today (see #2740), so this moves to `Issued` once that mapping lands.
 */
export const VISA_LETTER_DOWNLOADABLE_STATUS = 'Approved';

/** Error code the visa letter download returns when the events team issues the letter by email */
export const VISA_LETTER_MANUAL_ERROR_CODE = 'VISA_LETTER_MANUAL';

/** Error code the visa letter download returns when upstream has not issued the letter yet */
export const VISA_LETTER_NOT_ISSUED_ERROR_CODE = 'VISA_LETTER_NOT_ISSUED';

/**
 * `EVENT_REGISTRATIONS` column that marks a virtual registration, which doesn't qualify for a visa letter (#7318). Until
 * the warehouse build adds it, the visa reads fall back to reading without it.
 */
export const VIRTUAL_REGISTRATION_COLUMN = 'IS_VIRTUAL_REGISTRATION';

/**
 * Status filter options for Foundation Lens events.
 * Values are raw EVENT_STATUS DB values except 'coming-soon', which is a sentinel
 * that the server maps to `IN ('Pending', 'Planned')` rather than a parameterized bind.
 */
export const FOUNDATION_EVENT_STATUS_OPTIONS: FilterOption[] = [
  { label: 'All Statuses', value: null },
  { label: 'Coming Soon', value: 'coming-soon' }, // sentinel — maps to Pending + Planned in SQL
  { label: 'Completed', value: 'Completed' },
  { label: 'Registration Open', value: 'Active' }, // raw DB value; displayed as 'Registration Open'
];

/** Type filter on the foundation events list; the values are the raw EVENT_CATEGORY values, bound as SQL parameters. */
export const FOUNDATION_EVENT_TYPE_OPTIONS: FilterOption[] = [
  { label: 'All Types', value: null },
  { label: 'Conferences', value: 'Conference' },
  { label: 'Project events', value: 'Project Event' },
];

export const VALID_EVENT_TYPE_VALUES: ReadonlySet<string> = new Set(['Conference', 'Project Event']);

/** The warehouse `EVENT_STATUS` values the foundation events list shows. */
export const FOUNDATION_EVENTS_LISTED_STATUSES: readonly string[] = ['Planned', 'Pending', 'Completed', 'Active'];

/** Sentinel status value that maps server-side to `EVENT_STATUS IN ('Pending', 'Planned')`. */
export const COMING_SOON_SENTINEL = 'coming-soon';

/** SQL `LIKE` pattern (escape `!`) for the Gatewaze events-site ids, which repeat events the warehouse already holds. */
export const GATEWAZE_EVENT_ID_LIKE = 'gatewaze!_%';

export const VALID_EVENT_STATUS_VALUES: ReadonlySet<string> = new Set(['Active', 'Planned', 'Pending', 'Completed', COMING_SOON_SENTINEL]);
export const VALID_MY_EVENT_STATUS_VALUES: ReadonlySet<string> = new Set(['registered', 'attended', 'not-registered']);

/** My Events dashboard tabs in visible order (`upcoming` is the default) — single source for the tab-pills bar and `?tab=` validation. */
export const MY_EVENTS_TABS: (FilterPillOption & { id: EventTabId })[] = [
  { id: 'upcoming', label: 'Registered' },
  { id: 'past', label: 'Past' },
  { id: 'visa-letters', label: 'Visa Letters' },
  { id: 'travel-funding', label: 'Travel Funding' },
];

/** My Events section order (#7701): your registrations lead once you have any; until then, recommendations do. */
export const MY_EVENTS_SECTIONS_REGISTERED_FIRST: readonly MyEventsSectionId[] = ['events', 'recommended'];
export const MY_EVENTS_SECTIONS_RECOMMENDED_FIRST: readonly MyEventsSectionId[] = ['recommended', 'events'];

/** Where "Discover events" on the Me lens card goes: the Events page of the Foundation lens. */
export const DISCOVER_EVENTS_ROUTE = '/foundation/events';

/** Upcoming events the Me lens "Recommended for you" card shows at most (#6536). */
export const RECOMMENDED_EVENTS_LIMIT = 3;

/** Default tab for the My Events dashboard when `?tab=` is absent or invalid. */
export const DEFAULT_MY_EVENTS_TAB_ID: EventTabId = 'upcoming';
/** Derived from MY_EVENTS_TABS; used to validate `?tab=` query-param input. */
export const VALID_MY_EVENTS_TAB_IDS: ReadonlySet<EventTabId> = new Set(MY_EVENTS_TABS.map((t) => t.id));
/** The two request-style tabs (different filters, and deep-linkable via `?tab=<id>&event=<id>`). */
export const MY_EVENTS_REQUEST_TAB_IDS: ReadonlySet<EventTabId> = new Set(['visa-letters', 'travel-funding']);
/** Severity map for foundation event display statuses, used by the events table tag component. */
export const FOUNDATION_EVENT_STATUS_SEVERITY_MAP: Partial<Record<string, TagSeverity>> = {
  [FoundationEventStatus.REGISTRATION_OPEN]: 'warn',
  [FoundationEventStatus.COMING_SOON]: 'secondary',
  [FoundationEventStatus.COMPLETED]: 'success',
};

export const VALID_EVENT_SORT_FIELDS: ReadonlySet<string> = new Set(['EVENT_NAME', 'PROJECT_NAME', 'EVENT_START_DATE', 'EVENT_CITY']);
export const VALID_VISA_REQUEST_SORT_FIELDS: ReadonlySet<string> = new Set(['EVENT_NAME', 'EVENT_CITY', 'APPLICATION_DATE']);
export const DEFAULT_VISA_REQUEST_SORT_FIELD = 'APPLICATION_DATE';
export const DEFAULT_EVENT_SORT_FIELD = 'EVENT_START_DATE';
export const VALID_EVENT_SORT_ORDERS: readonly string[] = ['ASC', 'DESC'];
export const DEFAULT_EVENTS_PAGE_SIZE = 10;
export const MAX_EVENTS_PAGE_SIZE = 100;

/** Snowflake tables the event request lists read. Interpolated into SQL, so never derive one from request input. */
export const EVENT_REQUEST_SOURCE_TABLES = {
  VISA_LETTERS: 'ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS',
  TRAVEL_FUNDING: 'ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_REQUESTS',
} as const;

export const EMPTY_MY_EVENTS_RESPONSE: MyEventsResponse = { data: [], total: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE, offset: 0 };
export const EMPTY_EVENTS_RESPONSE: EventsResponse = { data: [], total: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE, offset: 0 };
export const EMPTY_ORGANIZATIONS_RESPONSE: MyEventOrganizationsResponse = { data: [] };
export const EMPTY_VISA_REQUESTS_RESPONSE: VisaRequestsResponse = { data: [], total: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE, offset: 0 };
export const EMPTY_TRAVEL_FUND_REQUESTS_RESPONSE: TravelFundRequestsResponse = { data: [], total: 0, pageSize: DEFAULT_EVENTS_PAGE_SIZE, offset: 0 };
export const YES_NO_OPTIONS: FilterOption[] = [
  { label: 'Yes', value: 'yes' },
  { label: 'No', value: 'no' },
];

export const ATTENDEE_TYPE_OPTIONS: { label: string; value: AttendeeType }[] = [
  { label: 'Attendee', value: 'attendee' },
  { label: 'Speaker', value: 'speaker' },
];

export const ACCOMMODATION_PAID_BY_OPTIONS: { label: string; value: AttendeeAccommodationPaidBy }[] = [
  { label: 'Delegate (self-paid)', value: 'delegate' },
  { label: "Delegate's Company", value: 'delegates_company' },
  { label: 'The Linux Foundation', value: 'the_linux_foundation' },
  { label: 'CNCF', value: 'cncf' },
];

/** Salesforce project IDs whose events ask project-specific travel fund questions (matched against TRAVEL_FUND_EVENTS.PROJECT_ID) */
export const TRAVEL_FUND_PROJECT_IDS = {
  CNCF: 'a0941000002wBz4AAE',
  PYTORCH: 'a092M00001LkQdtQAF',
} as const;

/** "Can you receive funds…" options for every event except CNCF */
export const TRAVEL_FUND_ORG_FUNDING_OPTIONS: { label: string; value: TravelFundOrgFundingType }[] = [
  { label: 'No', value: 'no_funding' },
  { label: 'Partial Assistance', value: 'partial_assistance' },
];

/** CNCF events also accept full funding from the applicant's company */
export const TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF: { label: string; value: TravelFundOrgFundingType }[] = [
  { label: 'Yes', value: 'yes' },
  { label: 'Partial Assistance', value: 'partial_assistance' },
  { label: 'No', value: 'no_funding' },
];

/** Default organization funding answer; also what an event switch resets to */
export const TRAVEL_FUND_DEFAULT_ORG_FUNDING: TravelFundOrgFundingType = 'no_funding';
/** Max length of the CNCF scholarship reason */
export const TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH = 750;
/** Max length of the CNCF contributed projects list */
export const TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH = 1000;
/** Max length of the underrepresented group "Other" description */
export const TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH = 255;

/**
 * Explains the Company search on the visa letter and travel fund forms: unlike the profile's Company
 * list (`ORGANIZATION_INFO_TOOLTIP`), it searches organization-service, and a missing company can be added there.
 */
export const ORG_SEARCH_COMPANY_INFO_TOOLTIP = "Search for your company by name and choose it from the list. If it isn't there, choose Add to create it.";

/**
 * A company domain organization-service accepts (its `IsValidDomain` rule): labels of letters, digits and hyphens,
 * ending in a top-level domain of at least two letters. Matched against the lowercase host `normalizeCompanyWebsite` returns.
 */
export const ORG_SEARCH_COMPANY_DOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

/** The longest domain name DNS allows. */
export const ORG_SEARCH_COMPANY_DOMAIN_MAX_LENGTH = 253;

/** organization-service's `create-org` limits: Name is 2–100 characters and Website at most 255. */
export const ORG_SEARCH_COMPANY_NAME_MIN_LENGTH = 2;
export const ORG_SEARCH_COMPANY_NAME_MAX_LENGTH = 100;
export const ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH = 255;

/** The fixed fields organization-service `POST /v1/orgs` receives for a company added from the Company field. */
export const ORG_SEARCH_CREATE_ORG_DEFAULTS = {
  Type: 'Prospect',
  Source: 'External Data Source',
  Industry: 'Other',
} as const;

/** Companies one user can add from the Company field per window, so a script can't fill organization-service with records. */
export const ORG_SEARCH_CREATE_ORG_RATE_LIMIT_MAX = 10;
export const ORG_SEARCH_CREATE_ORG_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

/**
 * The Company dropdown's last option. Choosing it, by mouse or by arrow keys and Enter, opens the Add Company dialog
 * instead of choosing a company. Its `id` is never an organization-service ID.
 */
export const ORG_SEARCH_ADD_COMPANY_OPTION: OrgSearchResult = { id: '__add_company__', name: '+ Add' };

/** Shown in the Add Company dialog when organization-service answers 409: the company already exists. */
export const ORG_SEARCH_ADD_COMPANY_EXISTS_MESSAGE = 'Company already exists please go back and select it';

/** Shown in the Add Company dialog when the domain check or the create fails for any reason but a 409. */
export const ORG_SEARCH_ADD_COMPANY_FAILED_MESSAGE = 'Failed to add the company. Please try again.';

export const TRAVEL_FUND_STEP_ORDER: TravelFundStep[] = ['select-event', 'terms', 'about-me', 'expenses'];
export const VIS_REQUEST_STEP_ORDER: VisaRequestStep[] = ['select-event', 'terms', 'apply'];

export const EVENT_SELECTION_PAGE_SIZE = 12;

/** Events open for travel funding, already filtered by status and deadline. Interpolated into SQL, so never derive it from request input. */
export const TRAVEL_FUND_EVENTS_TABLE = 'ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_EVENTS';
/** Text fields a community travel fund application must fill in (dates are checked separately). */
export const TRAVEL_FUND_COMMUNITY_EVENT_TEXT_FIELDS = ['name', 'country', 'address', 'city', 'state', 'zip'] as const;
/** The eventID user-service gets for the community event, as myprofile sent it, in place of the community record's ID. */
export const TRAVEL_FUND_COMMUNITY_USER_SERVICE_EVENT_ID = 'community';

// ---------------------------------------------------------------------------
// Travel fund Online presence (About Me step). Rules and copy match myprofile's travel fund form.
// ---------------------------------------------------------------------------

/** GitHub username rules: 1–39 alphanumerics or single hyphens between them, no leading or trailing hyphen. */
export const TRAVEL_FUND_GITHUB_HANDLE_REGEX = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
/** URL prefixes stripped from a LinkedIn value, leaving the bare vanity slug. */
export const TRAVEL_FUND_LINKEDIN_URL_PREFIX_REGEX = /^https?:\/\/(?:www\.|[a-z]{2}\.)?linkedin\.com\/(?:in|pub)\//i;
/** Bare LinkedIn vanity slug: 3–100 letters (any script), digits or hyphens, not starting with a hyphen. */
export const TRAVEL_FUND_LINKEDIN_SLUG_REGEX = /^[\p{L}\p{N}][\p{L}\p{N}-]{2,99}$/u;
/** The http(s) scheme a website must start with; the rest of the URL is checked by `isValidWebsiteUrl`. */
export const TRAVEL_FUND_WEBSITE_SCHEME_REGEX = /^https?:\/\//i;
/** Max length of the personal website URL */
export const TRAVEL_FUND_WEBSITE_MAX_LENGTH = 500;

/** sessionStorage key for an application saved while the applicant leaves to connect GitHub. */
export const TRAVEL_FUND_PENDING_APPLICATION_KEY = 'lfx_travel_fund_pending_application';
/** A saved application older than this is discarded rather than restored. */
export const TRAVEL_FUND_PENDING_APPLICATION_TTL_MS = 10 * 60 * 1000;
/** Where the GitHub connect started from the travel fund application returns; only its pathname survives the round trip. */
export const TRAVEL_FUND_GITHUB_CONNECT_RETURN_PATH = '/events';
/**
 * About Me answers left out of the application saved while the applicant connects GitHub: the
 * underrepresented-group answers, including the "Other" description, are special-category data that
 * shouldn't sit in browser storage, so the applicant answers them again. Typed against `TravelFundAboutMe`
 * so renaming one of these fields fails the build instead of letting its answer into storage.
 */
export const TRAVEL_FUND_PENDING_OMITTED_FIELDS = [
  'isLgbtqia',
  'isWoman',
  'isPersonWithDisability',
  'isDiversityOther',
  'diversityOtherDescription',
  'preferNotToAnswer',
] as const satisfies readonly (keyof TravelFundAboutMe)[];

/** The error code the server returns when the GitHub account named on submit is no longer linked. */
export const TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR = 'GITHUB_ACCOUNT_NOT_LINKED';
/** The error code the server returns when the email named on submit isn't one of the applicant's verified emails. */
export const TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR = 'TRAVEL_FUND_EMAIL_NOT_VERIFIED';
/**
 * The error code the server returns when a travel fund or visa letter submit can't resolve the applicant's Salesforce ID
 * from their own token (#6983). The ID is resolved only on the server, so this is the only place the client learns of it.
 */
export const SALESFORCE_ID_NOT_FOUND_ERROR = 'SALESFORCE_ID_NOT_FOUND';
/** The My Events toast key whose template carries the Contact Support action for a missing Salesforce ID. */
export const MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY = 'my-events-salesforce-error';
export const MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE = 'Your account is missing the required Salesforce ID. Please contact support.';

export const TRAVEL_FUND_GITHUB_REQUIRED_MESSAGE = 'GitHub is required — please connect your GitHub account.';
export const TRAVEL_FUND_GITHUB_CONNECT_FAILED_MESSAGE = "Couldn't connect GitHub. Please try again.";
export const TRAVEL_FUND_GITHUB_LOOKUP_FAILED_MESSAGE = "Couldn't check your linked GitHub account. Please try again.";
export const TRAVEL_FUND_GITHUB_ALREADY_LINKED_MESSAGE =
  'This GitHub account is already linked to another LFX account. Connect a different GitHub account, or contact support.';
export const TRAVEL_FUND_GITHUB_IMPERSONATING_MESSAGE = 'Connecting GitHub is not available while impersonating another user';
export const TRAVEL_FUND_GITHUB_NOT_LINKED_ON_SUBMIT_MESSAGE =
  'Your GitHub account is no longer linked to your LFX account. Connect it again in About Me, then submit.';
export const TRAVEL_FUND_EMAIL_NOT_VERIFIED_ON_SUBMIT_MESSAGE =
  "We couldn't confirm that email is one of your verified email addresses. Choose an email in About Me, then submit.";
export const TRAVEL_FUND_SUBMIT_IMPERSONATING_MESSAGE = 'Submitting an application is not available while impersonating another user';
export const TRAVEL_FUND_GITHUB_NO_USERNAME_MESSAGE = "Couldn't read your GitHub username after connecting. Please try again.";
export const TRAVEL_FUND_LINKEDIN_INVALID_MESSAGE = 'Enter a valid LinkedIn URL or handle (letters, numbers, and hyphens only).';
export const TRAVEL_FUND_WEBSITE_INVALID_MESSAGE = 'Enter a valid URL starting with http:// or https://';
export const TRAVEL_FUND_WEBSITE_TOO_LONG_MESSAGE = 'URL is too long';
