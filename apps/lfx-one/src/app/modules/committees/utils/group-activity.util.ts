// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_MEETING_TYPE_CONFIG, MEETING_TYPE_CONFIGS } from '@lfx-one/shared/constants';
import { ActivityEvent, ActivityFeedItem, Committee, GroupActivityRow, PastMeeting } from '@lfx-one/shared/interfaces';
import { filterActivityForVisitor, formatCompactRelativeTime, mapActivityEventsToFeedItems } from '@lfx-one/shared/utils';

/** Maps feed events to the items a viewer may see, with the same visitor rule as the v1 overview. */
export function toVisibleActivityItems(events: ActivityEvent[], committee: Committee, visitor: boolean): ActivityFeedItem[] {
  const items = mapActivityEventsToFeedItems(events, { votingEnabled: !!committee.enable_voting });
  return visitor ? filterActivityForVisitor(items, !!committee.calendar?.public) : items;
}

/** Builds timeline rows; a past meeting found in `pastMeetingsById` gets its type and duration as meta. */
export function toGroupActivityRows(items: ActivityFeedItem[], pastMeetingsById: ReadonlyMap<string, PastMeeting>): GroupActivityRow[] {
  return items.map((item) => {
    const date = new Date(item.timestamp);
    return {
      item,
      relative: formatCompactRelativeTime(date),
      // Viewer's local zone, not UTC, so an evening event keeps its calendar day.
      exact: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      meta: meetingMeta(item, pastMeetingsById),
    };
  });
}

function meetingMeta(item: ActivityFeedItem, pastMeetingsById: ReadonlyMap<string, PastMeeting>): string {
  if (item.action.kind !== 'past-meeting') return '';
  const meeting = pastMeetingsById.get(item.action.meetingId);
  if (!meeting) return '';
  const config = meeting.meeting_type ? (MEETING_TYPE_CONFIGS[meeting.meeting_type.toLowerCase()] ?? DEFAULT_MEETING_TYPE_CONFIG) : DEFAULT_MEETING_TYPE_CONFIG;
  // duration is in minutes here.
  return meeting.duration > 0 ? `${config.label} · ${meeting.duration}m` : config.label;
}
