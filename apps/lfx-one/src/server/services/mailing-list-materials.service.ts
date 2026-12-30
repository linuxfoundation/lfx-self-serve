// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  BOARD_MAILING_LIST_MATERIALS_DEFAULT,
  BOARD_MAILING_LIST_MATERIALS_FLAG,
  BOARD_MEETING_TITLE_EXCLUDE_PATTERN,
  BOARD_MEETING_TITLE_PATTERN,
  MAILING_LIST_MATERIALS_MAX,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  QUERY_SERVICE_MAX_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import type {
  GroupsIOArtifactQueryResult,
  GroupsIOMailingList,
  GroupsIOMessageQueryResult,
  Meeting,
  MailingListArtifactMatch,
  MailingListMaterialEmail,
  MailingListMaterialsBoardMeeting,
  MailingListMaterialsList,
  MailingListMaterialsMeeting,
  MailingListMeetingMaterial,
  MailingListMeetingMaterials,
  MeetingCommittee,
  PastMeeting,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import { isGoverningBoard } from '@lfx-one/shared/utils/committee.utils';
import { firstValidTimestamp } from '@lfx-one/shared/utils/iso-timestamp.utils';
import {
  buildGroupsIoMessageUrl,
  capMailingListMaterials,
  getMailingListMaterialsWindow,
  latestMailingListSend,
  matchMailingListArtifact,
  parseMinutesDate,
  toHttpUrl,
  toMeetingDate,
} from '@lfx-one/shared/utils/mailing-list-materials.utils';
import { expandRecurrenceDates, RECURRENCE_EXPANSION_HORIZON_MS, resolveRecurrenceExpansionStart } from '@lfx-one/shared/utils/meeting-calendar.utils';
import { getMailingListDisplayName } from '@lfx-one/shared/utils/mailing-list.utils';
import { isSameOccurrenceId, occurrenceIdToMs } from '@lfx-one/shared/utils/rsvp-calculator.util';
import { Request } from 'express';

import { getArtifactDisplayName } from '../helpers/groupsio-artifact.helper';
import { fetchAllQueryResources, isUnsatisfiableFilterError } from '../helpers/query-service.helper';
import { CommitteeService } from './committee.service';
import { DocumentService } from './document.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MeetingService } from './meeting.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * Files and links emailed to a governing board's mailing lists, shown with the meeting occurrence they arrived for.
 *
 * Nothing is copied or stored: each call reads the `groupsio_artifact` records of the mailing lists the board committees
 * have now, and keeps those emailed after the previous occurrence of the series and up to this one. A meeting with nothing
 * earlier in its series, as when a board schedules each meeting on its own, starts after the board's previous meeting
 * instead, each board's lists going by that board's own meetings. Minutes are the exception to the dates: those naming the date of a board meeting show with that meeting,
 * whenever they were emailed. The lists are what
 * is asked because an artifact's own committee is set when it is created and does not follow the list. Access is the query service's: an artifact is
 * returned only to someone who can view its mailing list, and the caller has already been allowed to read the meeting
 * by the meeting read that supplies the committees and dates. Every failure to learn something degrades to less data
 * (no email details, no materials), never to more.
 */
export class MailingListMaterialsService {
  private readonly microserviceProxy = new MicroserviceProxyService();
  private readonly committeeService = new CommitteeService();
  private readonly documentService = new DocumentService();
  private readonly meetingService = new MeetingService();

  /** The emailed materials of one occurrence of a scheduled meeting; without `occurrenceId`, of its next upcoming one. */
  public async getForMeeting(req: Request, meetingUid: string, occurrenceId?: string): Promise<MailingListMeetingMaterials> {
    if (!(await this.isEnabled(req))) {
      return this.none();
    }

    const [meeting, pastStarts] = await Promise.all([this.meetingService.getMeetingById(req, meetingUid), this.pastOccurrenceStarts(req, meetingUid)]);
    // Without the series' history the previous occurrence is unknown and the window would reach back too far.
    if (!pastStarts) {
      return this.none();
    }

    const occurrences = meeting.occurrences ?? [];
    const startIso = this.resolveStart(meeting, occurrenceId);
    if (!startIso) {
      return this.none();
    }

    // A cancelled date never happened, so it does not end the previous window: what arrived before it belongs to the next held one.
    const held = occurrences.filter((o) => !this.isCancelled(o, meeting.cancelled_occurrences));
    const source = { meetingId: meetingUid, committees: meeting.committees, startIso, timezone: meeting.timezone };
    return this.collect(req, source, [...held.map((o) => o.start_time), ...pastStarts]);
  }

  /** The emailed materials of one past meeting occurrence. */
  public async getForPastMeeting(req: Request, pastMeetingUid: string): Promise<MailingListMeetingMaterials> {
    if (!(await this.isEnabled(req))) {
      return this.none();
    }

    const pastMeeting = await this.meetingService.getPastMeetingById(req, pastMeetingUid);
    // A past meeting can carry a zero-date scheduled start; the first real timestamp is the one that places it.
    const startIso = firstValidTimestamp(pastMeeting.scheduled_start_time, pastMeeting.start_time);
    if (!startIso) {
      return this.none();
    }

    // The series may be gone; its past occurrences alone still place this one in the timeline.
    const [pastStarts, liveMeeting] = await Promise.all([
      this.pastOccurrenceStarts(req, pastMeeting.meeting_id),
      this.meetingService.getMeetingById(req, pastMeeting.meeting_id).catch((): Meeting | null => null),
    ]);
    if (!pastStarts) {
      return this.none();
    }

    const scheduled = (liveMeeting?.occurrences ?? []).filter((o) => !this.isCancelled(o, liveMeeting?.cancelled_occurrences));
    const starts = [...pastStarts, ...scheduled.map((o) => o.start_time)];
    const source = {
      meetingId: pastMeeting.meeting_id,
      committees: pastMeeting.committees,
      startIso,
      timezone: pastMeeting.timezone,
      seriesUnread: !liveMeeting,
    };
    return this.collect(req, source, starts);
  }

  /**
   * The start the section is built for. A requested occurrence must exist and not be cancelled; with none requested a
   * recurring meeting uses its next upcoming occurrence and a one-time meeting, which has no occurrences, its own start.
   */
  private resolveStart(meeting: Meeting, occurrenceId?: string): string | undefined {
    const list = meeting.occurrences ?? [];
    if (occurrenceId) {
      const occurrence = list.find((o) => isSameOccurrenceId(o.occurrence_id, occurrenceId));
      return occurrence && !this.isCancelled(occurrence, meeting.cancelled_occurrences) ? occurrence.start_time : undefined;
    }
    if (list.length === 0) {
      return meeting.start_time || undefined;
    }
    return this.nextUpcomingOccurrence(list, meeting.cancelled_occurrences)?.start_time;
  }

  /**
   * Start times of the series' past occurrences, or null when that history could not be read completely. A partial or
   * failed read must not be treated as "no earlier occurrence", which would widen the window to files of earlier meetings.
   */
  private async pastOccurrenceStarts(req: Request, meetingUid: string): Promise<string[] | null> {
    try {
      const past = await this.meetingService.getPastOccurrencesForMeeting(req, meetingUid, { throwOnFailure: true });
      const starts = past.map((p) => firstValidTimestamp(p.scheduled_start_time));
      // A zero or unreadable start would parse as year 1 and make the window reach back indefinitely; without every
      // start the previous occurrence is unknown, the same as a failed read.
      if (starts.some((start) => !start)) {
        logger.warning(req, 'get_mailing_list_materials', 'Past occurrences have an unreadable start, showing no mailing list materials', {
          meeting_id: meetingUid,
        });
        return null;
      }
      return starts;
    } catch (error) {
      if (isUnsatisfiableFilterError(error)) {
        return [];
      }
      logger.warning(req, 'get_mailing_list_materials', 'Failed to read past occurrences, showing no mailing list materials', {
        meeting_id: meetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  private async isEnabled(req: Request): Promise<boolean> {
    return LaunchDarklyServerService.getInstance().isFlagEnabled(req, BOARD_MAILING_LIST_MATERIALS_FLAG, BOARD_MAILING_LIST_MATERIALS_DEFAULT);
  }

  /** Cancelled by its own record, or listed among its series' cancelled ids, which not every record repeats. */
  private isCancelled(occurrence: { occurrence_id?: string; status?: string; is_cancelled?: boolean }, cancelledIds?: string[]): boolean {
    return occurrence.status === 'cancel' || !!occurrence.is_cancelled || !!cancelledIds?.some((id) => isSameOccurrenceId(id, occurrence.occurrence_id));
  }

  private nextUpcomingOccurrence<T extends { occurrence_id?: string; start_time: string; status?: string; is_cancelled?: boolean }>(
    occurrences: T[],
    cancelledIds?: string[]
  ): T | undefined {
    const now = Date.now();
    return occurrences
      .filter((o) => !this.isCancelled(o, cancelledIds) && Date.parse(o.start_time) >= now)
      .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))[0];
  }

  private async collect(req: Request, source: MailingListMaterialsMeeting, occurrenceStarts: string[]): Promise<MailingListMeetingMaterials> {
    const { startIso, timezone } = source;
    const meetingDate = toMeetingDate(startIso, timezone);
    const boardUids = await this.governingBoardUids(req, source.committees);
    if (!meetingDate || boardUids.length === 0) {
      return this.none();
    }

    const mailingLists = await this.boardMailingLists(req, boardUids);
    const artifacts = await this.listArtifacts(req, [...mailingLists.keys()]);
    const minutesDates = new Map<string, string>();
    for (const artifact of artifacts) {
      const date = parseMinutesDate(getArtifactDisplayName(artifact, ''));
      if (date) {
        minutesDates.set(artifact.artifact_id, date);
      }
    }

    const seriesDates = new Set(occurrenceStarts.map((start) => toMeetingDate(start, timezone)));
    const firstOfSeries = !occurrenceStarts.some((start) => Date.parse(start) < Date.parse(startIso));
    // Minutes can only be taken off this meeting if the series' own dates would put them on it.
    const seriesWindow = getMailingListMaterialsWindow(startIso, occurrenceStarts);
    const namesAnotherDate =
      !!seriesWindow &&
      artifacts.some((artifact) => {
        const date = minutesDates.get(artifact.artifact_id);
        return !!date && date !== meetingDate && !seriesDates.has(date) && !!matchMailingListArtifact(artifact, seriesWindow);
      });
    // Read only when it can change the answer. A failed read gives nothing, as a guess could show another meeting's files.
    const boardMeetings = artifacts.length > 0 && (firstOfSeries || namesAnotherDate) ? await this.otherBoardMeetings(req, boardUids, source) : [];
    if (!boardMeetings) {
      return this.none();
    }

    // Each list goes by its own boards' meetings: on a joint meeting, one board having met does not end another's window.
    const timelines = new Map(
      [...mailingLists].map(([groupId, list]) => {
        const others = boardMeetings.filter((m) => m.boardUids.some((uid) => list.boardUids.includes(uid)));
        // Another session held the same day does not end the window of this one.
        const previousStarts = firstOfSeries ? others.filter((m) => m.date < meetingDate).map((m) => m.start) : [];
        const window = getMailingListMaterialsWindow(startIso, [...occurrenceStarts, ...previousStarts]);
        return [groupId, { window, meetingDates: new Set([...seriesDates, ...others.map((m) => m.date)]) }];
      })
    );

    const today = toMeetingDate(new Date().toISOString(), timezone) ?? meetingDate;
    const matched = new Map<string, MailingListArtifactMatch & { type?: string; artifact: GroupsIOArtifactQueryResult }>();
    for (const artifact of artifacts) {
      const timeline = timelines.get(artifact.group_id);
      if (!timeline?.window) {
        continue;
      }
      const named = minutesDates.get(artifact.artifact_id);
      // With the series unread, a date still to come may be a later one of its own; its held ones are past records.
      if (named && named !== meetingDate && ((source.seriesUnread && named >= today) || timeline.meetingDates.has(named))) {
        continue;
      }
      const match = named === meetingDate ? latestMailingListSend(artifact) : matchMailingListArtifact(artifact, timeline.window);
      if (match) {
        matched.set(artifact.artifact_id, { ...match, type: artifact.type, artifact });
      }
    }
    const shown = capMailingListMaterials([...matched.values()], MAILING_LIST_MATERIALS_MAX);
    if (shown.length === 0) {
      return this.none();
    }

    const messageIds = shown.map((entry) => this.messageId(entry.artifact, entry));
    const messages = await this.fetchMessages(req, messageIds);
    const materials = shown.map((entry, index): MailingListMeetingMaterial => {
      const { artifact } = entry;
      const isLink = artifact.type === 'link';
      return {
        artifact_id: artifact.artifact_id,
        name: getArtifactDisplayName(artifact, artifact.artifact_id),
        type: isLink ? 'link' : 'file',
        url: toHttpUrl(isLink ? artifact.link_url : (artifact.download_url ?? artifact.link_url)),
        media_type: artifact.media_type,
        mailing_list_name: mailingLists.get(artifact.group_id)?.name,
        received_at: entry.received_at,
        email: this.toEmail(messages.get(messageIds[index])),
      };
    });
    return { materials, omitted_count: matched.size - shown.length };
  }

  /**
   * When the boards' other board meetings are held, past and scheduled, as far as the caller can see them. Null when
   * they could not be read completely or one of them has no readable date.
   */
  private async otherBoardMeetings(
    req: Request,
    boardUids: string[],
    { meetingId, startIso }: MailingListMaterialsMeeting
  ): Promise<MailingListMaterialsBoardMeeting[] | null> {
    const read = async (type: 'v1_meeting' | 'v1_past_meeting'): Promise<(Meeting & Partial<PastMeeting>)[]> => {
      try {
        return await fetchAllQueryResources<Meeting & Partial<PastMeeting>>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting & Partial<PastMeeting>>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type,
              tags: boardUids.map((uid) => `committee_uid:${uid}`),
              page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        );
      } catch (error) {
        if (isUnsatisfiableFilterError(error)) {
          return [];
        }
        throw error;
      }
    };

    try {
      const [past, scheduled] = await Promise.all([read('v1_past_meeting'), read('v1_meeting')]);
      const meetings = [...past, ...scheduled].filter((m) => {
        const id = m.meeting_id || m.id;
        return String(id) !== String(meetingId) && BOARD_MEETING_TITLE_PATTERN.test(m.title) && !BOARD_MEETING_TITLE_EXCLUDE_PATTERN.test(m.title);
      });
      const starts = meetings.flatMap((m) => {
        const boards = this.boardsAmong(m.committees, boardUids);
        return this.meetingStarts(m, startIso).map((start) => ({ start, date: start ? toMeetingDate(start, m.timezone) : null, boardUids: boards }));
      });
      const dated = starts.flatMap((meeting) => (meeting.date ? [{ ...meeting, date: meeting.date }] : []));
      // A meeting left out for want of a date would let the window reach past it.
      if (dated.length !== starts.length) {
        logger.warning(req, 'get_mailing_list_materials', 'A board meeting has an unreadable start, showing no mailing list materials', {
          committee_count: boardUids.length,
        });
        return null;
      }
      return dated;
    } catch (error) {
      logger.warning(req, 'get_mailing_list_materials', 'Failed to read the board meetings, showing no mailing list materials', {
        committee_count: boardUids.length,
        err: error,
      });
      return null;
    }
  }

  /**
   * The starts a meeting record stands for; an empty string where it has none readable. The list of occurrences the query
   * service gives for a recurring meeting can be empty or stop short, so the rule supplies the upcoming dates after it,
   * up to `until`. Held dates are past meeting records of their own.
   */
  private meetingStarts(meeting: Meeting & Partial<PastMeeting>, until: string): string[] {
    const listed = meeting.occurrences ?? [];
    const starts = listed.filter((o) => !this.isCancelled(o, meeting.cancelled_occurrences)).map((o) => firstValidTimestamp(o.start_time));
    const start = firstValidTimestamp(meeting.scheduled_start_time, meeting.start_time);
    // A past meeting record is one held date, even when it carries the series' rule.
    if (!meeting.recurrence || meeting.meeting_and_occurrence_id) {
      return listed.length ? starts : [start];
    }
    if (!listed.length && !start) {
      return [start];
    }

    // An occurrence's id is its time under the rule, so one moved earlier does not bring that time back as another date.
    const lastListed = Math.max(0, ...listed.map((o) => occurrenceIdToMs(o.occurrence_id) ?? Date.parse(o.start_time)));
    // A cadence changed from one occurrence on is recorded on that occurrence and replaces the series' own.
    const recurrence = [...listed].reverse().find((o) => o.recurrence)?.recurrence ?? meeting.recurrence;
    const cancelledDays = this.cancelledDays(meeting);
    const next = firstValidTimestamp(meeting.next_occurrence_start_time);
    const extra = [
      ...this.ruleStarts({ ...meeting, recurrence }, until).filter((iso) => Date.parse(iso) > lastListed),
      ...(Date.parse(next) > Date.now() ? [next] : []),
    ];
    return [...starts, ...extra.filter((iso) => !cancelledDays.has(toMeetingDate(iso, meeting.timezone)))];
  }

  /** The upcoming dates of a recurring meeting's rule, one expansion after another until `until` is covered. */
  private ruleStarts(meeting: Meeting, until: string): string[] {
    const starts: string[] = [];
    let from = Date.now();
    // Ten expansions reach about five years ahead, and keep a meeting dated absurdly far off from running on.
    for (let i = 0; i < 10; i++) {
      const dates = expandRecurrenceDates(
        resolveRecurrenceExpansionStart(meeting),
        meeting.recurrence!,
        meeting.duration,
        meeting.cancelled_occurrences,
        new Date(from),
        meeting.timezone
      );
      starts.push(...dates.map((o) => o.start_time));
      from += RECURRENCE_EXPANSION_HORIZON_MS;
      if (from >= Date.parse(until)) {
        break;
      }
    }
    return starts;
  }

  /** The dates of the series' cancelled occurrences, for dates worked out from the rule, whose times can drift from them. */
  private cancelledDays({ cancelled_occurrences: ids, timezone }: Meeting): Set<string | null> {
    return new Set(
      (ids ?? []).flatMap((id) => {
        const at = new Date(Number(id) * 1000);
        return Number.isNaN(at.getTime()) ? [] : [toMeetingDate(at.toISOString(), timezone)];
      })
    );
  }

  /** The boards among a record's committees; all of them when it names none, which narrows rather than widens a window. */
  private boardsAmong(committees: { uid: string }[] | undefined, boardUids: string[]): string[] {
    const own = (committees ?? []).map((c) => c.uid).filter((uid) => boardUids.includes(uid));
    return own.length ? own : boardUids;
  }

  private none(): MailingListMeetingMaterials {
    return { materials: [], omitted_count: 0 };
  }

  /** The mailing lists linked to the boards, keyed by Groups.io group id. A failed read gives none. */
  private async boardMailingLists(req: Request, boardUids: string[]): Promise<Map<number, MailingListMaterialsList>> {
    try {
      const lists = await fetchAllQueryResources<GroupsIOMailingList>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'groupsio_mailing_list',
            tags: boardUids.map((uid) => `committee_uid:${uid}`),
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      );
      return new Map(
        lists.flatMap((list): [number, MailingListMaterialsList][] =>
          list.group_id == null
            ? []
            : [[list.group_id, { name: getMailingListDisplayName(list) || undefined, boardUids: this.boardsAmong(list.committees, boardUids) }]]
        )
      );
    } catch (error) {
      if (!isUnsatisfiableFilterError(error)) {
        logger.warning(req, 'get_mailing_list_materials', 'Failed to read the board mailing lists, showing no mailing list materials', {
          committee_count: boardUids.length,
          err: error,
        });
      }
      return new Map();
    }
  }

  /**
   * The live artifacts of the lists. All or nothing: the limit's choice and its count of what was left out are only true
   * of a complete read, so a failed one gives none.
   */
  private async listArtifacts(req: Request, groupIds: number[]): Promise<GroupsIOArtifactQueryResult[]> {
    const artifacts: GroupsIOArtifactQueryResult[] = [];
    try {
      for (let i = 0; i < groupIds.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
        const tags = groupIds.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE).map((id) => `group_id:${id}`);
        // The largest page keeps a list with a long history within the query service's page limit.
        const batch = await this.documentService.fetchLiveGroupsIOArtifacts(req, tags, { strict: true, pageSize: QUERY_SERVICE_MAX_PAGE_SIZE });
        for (const artifact of batch) {
          artifacts.push(artifact);
        }
      }
    } catch (error) {
      logger.warning(req, 'get_mailing_list_materials', 'Failed to read the mailing list artifacts, showing no mailing list materials', {
        mailing_list_count: groupIds.length,
        err: error,
      });
      return [];
    }
    return artifacts;
  }

  /** The committees of the meeting that are governing boards. A committee that cannot be read is left out. */
  private async governingBoardUids(req: Request, committees: MeetingCommittee[] | undefined): Promise<string[]> {
    const uids = [...new Set((committees ?? []).map((c) => c.uid).filter(Boolean))];
    const resolved = await Promise.all(
      uids.map(async (uid) => {
        try {
          const committee = await this.committeeService.getCommitteeBase(req, uid);
          return committee && isGoverningBoard(committee.category) ? uid : null;
        } catch (error) {
          logger.warning(req, 'get_mailing_list_materials', 'Failed to read committee, leaving it out', {
            committee_uid: uid,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return null;
        }
      })
    );
    return resolved.filter((uid): uid is string => uid !== null);
  }

  /** The message of the send that matched. v1 appends message ids, so the first one is the original. */
  private messageId(artifact: GroupsIOArtifactQueryResult, match: MailingListArtifactMatch): string {
    const first = artifact.message_ids?.[0];
    const latest = artifact.last_posted_message_id ?? artifact.message_ids?.at(-1);
    const id = match.latest_send ? latest : (first ?? latest);
    return id ? String(id) : '';
  }

  /** Message records keyed by `message_id`. A failed lookup gives no records, so the materials show without email details. */
  private async fetchMessages(req: Request, messageIds: string[]): Promise<Map<string, GroupsIOMessageQueryResult>> {
    const ids = [...new Set(messageIds.filter(Boolean))];
    const found = new Map<string, GroupsIOMessageQueryResult>();

    for (let i = 0; i < ids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      const batch = ids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE);
      try {
        const messages = await fetchAllQueryResources<GroupsIOMessageQueryResult>(req, (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMessageQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'groupsio_mailing_list_message',
            filters_or: batch.map((id) => `message_id:${id}`),
            ...(pageToken && { page_token: pageToken }),
          })
        );
        for (const message of messages) {
          found.set(String(message.message_id), message);
        }
      } catch (error) {
        if (!isUnsatisfiableFilterError(error)) {
          logger.warning(req, 'get_mailing_list_materials', 'Failed to fetch source messages, showing materials without email details', {
            message_count: batch.length,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      }
    }
    return found;
  }

  private toEmail(message: GroupsIOMessageQueryResult | undefined): MailingListMaterialEmail | undefined {
    if (!message) {
      return undefined;
    }
    return {
      subject: message.subject || undefined,
      sender_name: message.sender_name || undefined,
      sent_at: message.created_at || undefined,
      url: buildGroupsIoMessageUrl(message),
    };
  }
}
