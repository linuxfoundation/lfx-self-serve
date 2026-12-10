// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * A guest's response to a meeting date, as the message and bulk resend audiences filter on it.
 * @description `pending` means the guest has no RSVP that applies to the date.
 */
export type MeetingMessageResponseFilter = 'accepted' | 'maybe' | 'declined' | 'pending';

/** How a guest's response is read for an audience: the meeting's `is_invite_responses_enabled`, as the guest lists apply it. */
export interface MeetingMessageResponseOptions {
  inviteResponsesEnabled?: boolean;
}

/**
 * Who a meeting message or a bulk invite resend goes to (#6840).
 * @description The union of the selected groups (responses OR committees OR explicitly selected
 * guests), deduped by registrant. `all` selects every guest and the other lists are then ignored.
 * Resolved by `selectMeetingMessageRecipients` on both the client (live count) and the server.
 */
export interface MeetingMessageAudience {
  /** Every guest of the meeting (or of the occurrence); when true the other lists are ignored */
  all: boolean;
  /** Guests whose applicable RSVP is one of these responses */
  responses: MeetingMessageResponseFilter[];
  /** Guests added to the meeting from one of these committees (v2 committee UIDs) */
  committee_uids: string[];
  /** Explicitly selected guests (registrant UIDs, from row selection) */
  registrant_uids: string[];
}

/**
 * Request body for `POST /api/meetings/:uid/messages`.
 */
export interface SendMeetingMessageRequest {
  /** For a recurring meeting, the occurrence the message is about */
  occurrence_id?: string | null;
  /** Who receives the message; ignored when `test` is true */
  audience: MeetingMessageAudience;
  /** Email subject; required, trimmed, at most `MEETING_MESSAGE_SUBJECT_MAX_LENGTH` characters */
  subject: string;
  /** Rich text from the editor (bold, italic, link, lists); the server sanitizes it to an allowlist */
  body_html: string;
  /** Whether to add the meeting card (title, date and time, duration, join button) under the body */
  include_meeting_details: boolean;
  /** Send one copy only to the requesting organizer's own email address */
  test?: boolean;
}

/**
 * A guest a meeting message or invite resend was confirmed not to reach.
 */
export interface MeetingMessageFailedRecipient {
  /** Registrant UID; empty for a test send to the organizer */
  registrant_uid: string;
  /** Display name of the guest */
  name: string;
}

/**
 * Response of `POST /api/meetings/:uid/messages`.
 * @description Counts distinct email addresses: `total` = `sent` + `failed` + `uncertain` + `filtered` + `skipped`.
 * `failed` is confirmed not sent; `uncertain` may or may not have been sent (do not blindly retry);
 * `filtered` was accepted by the email service but not sent; `skipped` is guests without an email address.
 */
export interface SendMeetingMessageResponse {
  /** Distinct recipients the message was addressed to, including skipped guests */
  total: number;
  /** Emails the email service confirmed sending */
  sent: number;
  /** Emails confirmed not sent */
  failed: number;
  /** Emails whose outcome could not be confirmed */
  uncertain: number;
  /** Guests without an email address */
  skipped: number;
  /** Emails the email service accepted without sending (sending disabled, or the recipient filtered out, as in non-production) */
  filtered: number;
  /** Guests whose email was confirmed not sent */
  failed_recipients: MeetingMessageFailedRecipient[];
}

/**
 * Request body for `POST /api/meetings/:uid/registrants/resend`.
 */
export interface ResendMeetingInvitesRequest {
  /** For a recurring meeting, the occurrence whose guests are resolved */
  occurrence_id?: string | null;
  /** Whose invitations are resent */
  audience: MeetingMessageAudience;
}

/**
 * Response of `POST /api/meetings/:uid/registrants/resend`.
 * @description Counts distinct email addresses; guests without an email address are not resent.
 */
export interface ResendMeetingInvitesResponse {
  /** Distinct invitations attempted */
  total: number;
  /** Invitations the meeting service accepted */
  sent: number;
  /** Invitations the meeting service refused */
  failed: number;
  /** Invitations whose outcome is unknown (timeout or lost response): they may have gone out */
  uncertain: number;
  /** Guests whose invitation was refused */
  failed_recipients: MeetingMessageFailedRecipient[];
}

/**
 * The meeting card a meeting message carries when `include_meeting_details` is set.
 * @description Times are rendered in the meeting's own time zone plus UTC, because the BFF does not
 * know each recipient's time zone.
 */
export interface MeetingMessageEmailMeetingDetails {
  /** Meeting (or occurrence) title */
  title: string;
  /** Start of the meeting or occurrence, ISO 8601 */
  start_time: string;
  /** Duration in minutes */
  duration: number;
  /** The meeting's IANA time zone, e.g. `America/New_York` */
  timezone: string;
  /** LFX meeting page the "Join meeting" button links to; null omits the button */
  join_url: string | null;
}

/**
 * Everything `renderMeetingMessageEmail` needs to build a meeting message email (#6840).
 */
export interface MeetingMessageEmailContext {
  /** Subject as the organizer typed it (already trimmed) */
  subject: string;
  /** Body HTML, already sanitized with `sanitizeMeetingMessageHtml` */
  body_html: string;
  /** Requesting organizer's display name */
  organizer_name: string;
  /** Requesting organizer's email address for the reply line; null omits it */
  organizer_email: string | null;
  /** Meeting card; null omits it */
  meeting: MeetingMessageEmailMeetingDetails | null;
}

/**
 * Optional switches for `renderMeetingMessageEmail` (#6840).
 */
export interface MeetingMessageEmailRenderOptions {
  /**
   * Render the remote LFX logo header. Defaults to true. The in-app preview passes false because
   * `lfx-email-body-preview` blocks every subresource, which would show a broken image.
   */
  include_logo?: boolean;
}

/**
 * Where a meeting message or resend request validation error came from, for its log context.
 */
export interface MeetingMessageValidationContext {
  /** Operation name, e.g. `send_meeting_message` */
  operation: string;
  /** Request path */
  path?: string;
}
