// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingRegistrant } from './meeting.interface';
import type { MeetingMessageResponseFilter } from './meeting-message.interface';

/**
 * One choosable group in the "To" audience picker of the guest message and bulk resend drawers (#6840).
 */
export interface MeetingMessageAudienceGroup<T extends string = string> {
  /** Response filter or v2 committee UID */
  value: T;
  /** Visible label, e.g. "Awaiting" or the committee name */
  label: string;
  /** Distinct email addresses the group reaches for the chosen date */
  count: number;
}

/** A response group of the audience picker. */
export type MeetingMessageResponseGroup = MeetingMessageAudienceGroup<MeetingMessageResponseFilter>;

/**
 * An upcoming, non-cancelled date of a meeting the guest message and resend drawers can be about.
 */
export interface MeetingMessageOccurrenceOption {
  /** Occurrence id; null for a meeting that does not recur */
  value: string | null;
  /** "Mon, Dec 7 · 1:00 PM" in the viewer's time zone */
  label: string;
  /** Start of the date, ISO 8601 */
  start_time: string;
}

/**
 * The toast a send or resend result maps to.
 */
export interface MeetingMessageResultToast {
  severity: 'success' | 'warn' | 'error';
  summary: string;
  detail: string;
}

/**
 * The organizer roster an audience picker counts recipients over, for the chosen date.
 */
export interface MeetingMessageAudienceRoster {
  /** The read for the current date is in flight */
  loading: boolean;
  /** The last read failed; counts would be wrong, so sending is withheld */
  failed: boolean;
  /** Guests of the meeting with their RSVPs and v2 committee UIDs */
  registrants: MeetingRegistrant[];
}

/**
 * What the "Send to N people?" confirmation repeats back before a guest message goes out.
 */
export interface MeetingMessageConfirmSummary {
  /** Chosen groups and count, e.g. "Accepted, Maybe · 42" */
  audience: string;
  /** The date the message is about */
  date: string;
  /** Trimmed subject */
  subject: string;
}
