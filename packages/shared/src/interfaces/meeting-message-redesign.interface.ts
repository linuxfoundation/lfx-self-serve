// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingDialogOrigin, MeetingHomeRow } from './meeting-list.interface';
import type { Meeting, MeetingOccurrence, MeetingRegistrant } from './meeting.interface';

/**
 * What the meetings redesign's Message Guests and Resend Invites dialogs open on (#6840).
 */
export interface MeetingMessageDialogData {
  /** The meeting, with its occurrences to find the date. */
  meeting: Meeting;
  /** The date the dialog was opened from; null for a one-time meeting or a series without one. */
  occurrence: MeetingOccurrence | null;
  /** The row the dialog was opened for, shown as its meeting context. */
  row: MeetingHomeRow;
  /** `drawer` when opened over the meeting details drawer, which already shows the meeting. */
  origin: MeetingDialogOrigin;
  /** Registrant UIDs picked on the guest list; empty when opened from a menu. */
  selectedRegistrantUids: string[];
  /** Called after a send that reached at least one guest, e.g. to clear the guest list's selection. */
  onSent?: () => void;
}

/** One upcoming date a message or resend can be about. */
export interface MeetingMessageOccurrenceOption {
  /** Occurrence id; empty for a one-time meeting. */
  id: string;
  /** RFC3339 start. */
  startTime: string;
  durationMinutes: number;
  /** The date's own title, else the meeting title. */
  title: string;
  /** "Mon, Dec 7 · 1:00 PM" in the viewer's time zone. */
  label: string;
}

/** One group the To popover offers, with how many emails it would send. */
export interface MeetingMessageAudienceOption {
  /** Response filter or committee UID. */
  value: string;
  label: string;
  count: number;
}

/** Everything the To popover lists for the chosen date's roster. */
export interface MeetingMessageAudienceOptions {
  /** Emails the whole roster would get. */
  total: number;
  /** Empty when the meeting does not collect RSVPs. */
  responses: MeetingMessageAudienceOption[];
  /** Only committees present on the roster. */
  committees: MeetingMessageAudienceOption[];
  /** Emails the guests picked on the list would get; 0 when none were picked. */
  selected: number;
}

/** A group of the To popover a checkbox toggles. */
export type MeetingMessageAudienceGroup = 'all' | 'responses' | 'committees' | 'selected';

/** The organizer roster a dialog counts recipients on. */
export interface MeetingMessageRosterLoad {
  status: 'loading' | 'ready' | 'error';
  registrants: MeetingRegistrant[];
}
