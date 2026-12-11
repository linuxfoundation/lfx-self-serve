// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingMessageResponseFilter } from '../interfaces/meeting-message.interface';
import type { RichEditorToolbarButton } from '../interfaces/rich-editor.interface';

/** Every response a meeting message or bulk resend audience can filter on (#6840). */
export const MEETING_MESSAGE_RESPONSE_FILTERS: readonly MeetingMessageResponseFilter[] = ['accepted', 'maybe', 'declined', 'pending'];

/** Longest subject a meeting message may carry, in characters after trimming. */
export const MEETING_MESSAGE_SUBJECT_MAX_LENGTH = 200;

/** Longest body a meeting message may carry, in characters of the editor's HTML before sanitizing. */
export const MEETING_MESSAGE_BODY_MAX_LENGTH = 20000;

/** Longest organizer name used in the From display name ("<name> via LFX"); longer names are cut. */
export const MEETING_MESSAGE_SENDER_NAME_MAX_LENGTH = 64;

/** Most committee IDs one audience may name; each costs a v2→v1 lookup. */
export const MEETING_MESSAGE_AUDIENCE_MAX_COMMITTEES = 50;

/** Most registrant IDs one audience may name. */
export const MEETING_MESSAGE_AUDIENCE_MAX_REGISTRANTS = 5000;

/**
 * Statuses a failure before the first email keeps as they are (validation, auth, not-found, conflict,
 * rate limit); any other pre-send failure becomes `MEETING_MESSAGE_PRECHECK_FAILED`.
 */
export const MEETING_MESSAGE_PRECHECK_PASSTHROUGH_STATUSES: readonly number[] = [400, 401, 403, 404, 409, 429];

/** Prefix of the subject of a test send, which goes only to the requesting organizer. */
export const MEETING_MESSAGE_TEST_SUBJECT_PREFIX = '[Test] ';

/**
 * Tags a meeting message body keeps after server-side sanitizing: what the editor produces (bold,
 * italic, underline, strike, links, lists, paragraphs). Everything else is dropped with its markup
 * and keeps its text.
 */
export const MEETING_MESSAGE_ALLOWED_TAGS: readonly string[] = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'a'];

/** Link schemes a meeting message body may use. */
export const MEETING_MESSAGE_ALLOWED_SCHEMES: readonly string[] = ['http', 'https', 'mailto'];

/** Emails sent at once while sending a meeting message; later batches start when the previous one settles. */
export const MEETING_MESSAGE_SEND_CONCURRENCY = 10;

/** Invitations resent at once by a bulk resend; later batches start when the previous one settles. */
export const MEETING_INVITE_RESEND_CONCURRENCY = 10;

/** Window shared by the meeting message and bulk resend rate limiters. */
export const MEETING_MESSAGE_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

/** Meeting messages one user may send per meeting per window, per pod. Test sends are counted separately. */
export const MEETING_MESSAGE_RATE_LIMIT_MAX = 10;

/** Test sends (to the organizer's own address) one user may make per window, per pod, across meetings. */
export const MEETING_MESSAGE_TEST_RATE_LIMIT_MAX = 30;

/** Bulk invite resends one user may request per meeting per window, per pod. */
export const MEETING_INVITE_RESEND_RATE_LIMIT_MAX = 10;

/** A meeting message is refused because the occurrence it is about was cancelled. */
export const MEETING_MESSAGE_OCCURRENCE_CANCELLED = 'MEETING_MESSAGE_OCCURRENCE_CANCELLED';

/** Pre-send checks failed before any meeting message email was attempted; nothing was sent, so a retry cannot duplicate it. */
export const MEETING_MESSAGE_PRECHECK_FAILED = 'MEETING_MESSAGE_PRECHECK_FAILED';

/** Every meeting message email was confirmed not sent: all attempts were rejected and none was uncertain. */
export const MEETING_MESSAGE_SEND_FAILED = 'MEETING_MESSAGE_SEND_FAILED';

/** Every invitation of a bulk resend failed. */
export const MEETING_INVITE_RESEND_FAILED = 'MEETING_INVITE_RESEND_FAILED';

/** LFX logo header of the meeting message email; `include_logo: false` leaves it out of the in-app preview. */
export const MEETING_MESSAGE_EMAIL_LOGO_HTML = `<div class="logo">
        <img src="https://itx-project-logos-png-prod.s3.us-west-2.amazonaws.com/lfx-logo-color.png" alt="LFX" width="120" height="32">
    </div>
    <hr>`;

/** The guest message editor's formatting: what the server keeps that the email reads well with. */
export const MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS: readonly RichEditorToolbarButton[] = [
  { id: 'bold', icon: 'fa-light fa-bold', label: 'Bold', command: 'bold', activeKey: 'bold' },
  { id: 'italic', icon: 'fa-light fa-italic', label: 'Italic', command: 'italic', activeKey: 'italic', divider: true },
  { id: 'link', icon: 'fa-light fa-link', label: 'Link', command: 'link', activeKey: 'link' },
  { id: 'bulletList', icon: 'fa-light fa-list-ul', label: 'Bullet list', command: 'bulletList', activeKey: 'bulletList' },
];
