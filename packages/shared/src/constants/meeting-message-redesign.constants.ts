// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingMessageResponseFilter } from '../interfaces/meeting-message.interface';
import { MEETING_INVITE_RESEND_FAILED, MEETING_MESSAGE_PRECHECK_FAILED, MEETING_MESSAGE_SEND_FAILED } from './meeting-message.constants';

/** To popover label of each response, in the order it lists them (#6840). */
export const MEETING_MESSAGE_RESPONSE_LABELS: Readonly<Record<MeetingMessageResponseFilter, string>> = {
  accepted: 'Accepted',
  maybe: 'Maybe',
  pending: 'Awaiting',
  declined: 'Declined',
};

/** Width of the Message Guests dialog, in px. */
export const MEETING_MESSAGE_DIALOG_WIDTH = 640;

/** Failed guests a result toast names before "+N more". */
export const MEETING_MESSAGE_FAILED_NAMES_SHOWN = 3;

/** Toast description when a send or resend hit its rate limit (429). */
export const MEETING_MESSAGE_RATE_LIMITED_DESCRIPTION = "You've sent several messages recently. Try again later.";

/** Error codes the server sends only when no email went out (every send failed, or the checks before the first one did), so a retry is safe. */
export const MEETING_MESSAGE_NONE_SENT_CODES: readonly string[] = [MEETING_MESSAGE_SEND_FAILED, MEETING_INVITE_RESEND_FAILED, MEETING_MESSAGE_PRECHECK_FAILED];
