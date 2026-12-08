// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingMessageResponseFilter } from '../interfaces/meeting-message.interface';

/** To popover label of each response, in the order it lists them (#6840). */
export const MEETING_MESSAGE_RESPONSE_LABELS: Readonly<Record<MeetingMessageResponseFilter, string>> = {
  accepted: 'Accepted',
  maybe: 'Maybe',
  pending: 'Awaiting',
  declined: 'Declined',
};

/** Width of the Message Guests and Resend Invites drawers, in px; they open over the 1080px details drawer. */
export const MEETING_MESSAGE_DRAWER_WIDTH = 640;

/** Failed guests a result toast names before "+N more". */
export const MEETING_MESSAGE_FAILED_NAMES_SHOWN = 3;

/** Toast description when a send or resend hit its rate limit (429). */
export const MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION = "You've sent several messages recently. Try again later.";
