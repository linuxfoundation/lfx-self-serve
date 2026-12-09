// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingMessageAudience, MeetingMessageResponseFilter } from '../interfaces/meeting-message.interface';

/** Responses in the order the audience picker lists them, with their labels (#6840). */
export const MEETING_MESSAGE_RESPONSE_GROUPS: readonly { value: MeetingMessageResponseFilter; label: string }[] = [
  { value: 'accepted', label: 'Accepted' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'pending', label: 'Awaiting' },
  { value: 'declined', label: 'Declined' },
];

/** An audience that selects nobody. */
export const MEETING_MESSAGE_EMPTY_AUDIENCE: MeetingMessageAudience = { all: false, responses: [], committee_uids: [], registrant_uids: [] };

/** Failed guest names a partial-send toast lists before "+k more". */
export const MEETING_MESSAGE_FAILED_NAMES_SHOWN = 3;

/** Shown when the message or resend rate limiter answers 429. */
export const MEETING_MESSAGE_RATE_LIMITED_TEXT = "You've sent several messages recently. Try again later.";

/**
 * Class for the send and resend result toasts: Datadog Session Replay masks it like `data-dd-privacy="mask"`. They can name the
 * guests an email failed for, and render in the app's global toast, outside the drawer's and dialog's masked overlays.
 */
export const MEETING_MESSAGE_TOAST_STYLE_CLASS = 'dd-privacy-mask';
