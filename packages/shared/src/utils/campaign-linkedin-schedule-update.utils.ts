// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LINKEDIN_SCHEDULE_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_CS_FLAG,
  LINKEDIN_SCHEDULE_UPDATE_CS_PREFIXES,
  LINKEDIN_SCHEDULE_UPDATE_DATE_PATTERN,
  LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE,
} from '../constants/campaign-linkedin-schedule.constants';

/**
 * Today's date in UTC, `YYYY-MM-DD`. campaign-service ends the campaign at 23:59:59.999 UTC of `end_date` and refuses
 * an end that has already passed, so "today" for this field is the UTC day, not the operator's local one.
 */
export function linkedInScheduleUpdateTodayUtc(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** Whether `value` is a real `YYYY-MM-DD` calendar date (no 2027-02-30), as campaign-service parses it. */
export function isLinkedInScheduleCalendarDate(value: string): boolean {
  if (!LINKEDIN_SCHEDULE_UPDATE_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

/**
 * Why `endDate` is not a date at all (missing, not `YYYY-MM-DD`, not a calendar day), or `null`: the BFF's check. Whether
 * it is past is left to campaign-service there, which accepts a past end LinkedIn already holds (a retry's repair).
 */
export function linkedInScheduleEndDateShapeRefusal(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return LINKEDIN_SCHEDULE_UPDATE_REQUIRED_MESSAGE;
  if (!isLinkedInScheduleCalendarDate(raw.trim())) return LINKEDIN_SCHEDULE_UPDATE_INVALID_MESSAGE;
  return null;
}

/** Why an open end-date panel cannot submit right now (a 412 proved the row stale, or another write is out), or `''`. */
export function linkedInScheduleUpdateBlockedReason(conflicted: boolean, otherWritePending: boolean): string {
  if (conflicted) return LINKEDIN_SCHEDULE_UPDATE_BLOCKED_STALE_REASON;
  if (otherWritePending) return LINKEDIN_SCHEDULE_UPDATE_BLOCKED_BUSY_REASON;
  return '';
}

/**
 * campaign-service's refusal as a sentence for the panel. Its 400 while `LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED` is off is
 * replaced with plain words; otherwise the lead-in that repeats the panel's heading is dropped, the reason starts with a
 * capital and ends with a full stop, and campaign-service's field name `end_date` reads as words. Every other message passes through unchanged apart from that casing.
 */
export function linkedInScheduleUpdateReadableMessage(message: string): string {
  const text = message.trim();
  if (text === '') return text;
  if (text.includes(LINKEDIN_SCHEDULE_UPDATE_CS_FLAG)) return LINKEDIN_SCHEDULE_UPDATE_CS_DISABLED_MESSAGE;
  const prefix = LINKEDIN_SCHEDULE_UPDATE_CS_PREFIXES.find((p) => text.toLowerCase().startsWith(p));
  // campaign-service names the field (`end_date 2099-03-31 is in the past`); the panel says it in words.
  const reason = (prefix === undefined ? text : text.slice(prefix.length).trim()).replace(/\bend_date\b/g, 'end date').replace(/\bstart_date\b/g, 'start date');
  const sentence = reason.charAt(0).toUpperCase() + reason.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}
