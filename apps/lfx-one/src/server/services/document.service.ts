// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DELETED_ARTIFACT_TAG,
  MAILING_LIST_ARTIFACT_UID_PREFIX,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  QUERY_SERVICE_MAX_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import {
  CommitteeLinkQueryResult,
  GroupsIOArtifactQueryResult,
  GroupsIOMailingList,
  MeetingAttachment,
  MyCommittee,
  MyDocumentItem,
  MyDocumentSource,
  PastMeetingArtifactTombstone,
  PastMeetingAttachment,
  PastMeetingRecordingQueryResult,
  PastMeetingSummaryQueryResult,
  PastMeetingTranscriptQueryResult,
  QueryServiceCountResponse,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import { getMailingListDisplayName } from '@lfx-one/shared/utils/mailing-list.utils';
import { isPastMeetingArtifactDeleted } from '@lfx-one/shared/utils/past-meeting-artifact.utils';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { getArtifactDisplayName, getWritableMailingListUids, isArtifactDeleted } from '../helpers/groupsio-artifact.helper';
import { fetchAllQueryResources, isUnsatisfiableFilterError } from '../helpers/query-service.helper';
import { getEffectiveEmail } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { UserService } from './user.service';

type MeetingDetails = Map<string, { title: string; project_uid: string }>;

/**
 * Service for aggregating documents across a user's groups, meetings, and mailing lists.
 *
 * Uses a 4-stage query model:
 *   Stage 1: Fetch committee memberships and past occurrence IDs in parallel
 *   Stage 2: Fetch all raw attachments/recordings/artifacts in parallel
 *   Stage 3: Single batched meeting detail fetch (title + project_uid), then map to MyDocumentItem
 *   Stage 4: Batched HTTP lookup to resolve foundation display names for meeting-sourced documents
 */
export class DocumentService {
  private readonly microserviceProxy: MicroserviceProxyService;
  private readonly committeeService: CommitteeService;
  private readonly userService: UserService;
  private readonly accessCheckService: AccessCheckService;

  public constructor() {
    this.microserviceProxy = new MicroserviceProxyService();
    this.committeeService = new CommitteeService();
    this.userService = new UserService();
    this.accessCheckService = new AccessCheckService();
  }

  /**
   * Fetches all documents relevant to the current user across their groups and meetings.
   * Optionally scoped to a specific project via project_uid query param.
   */
  public async getMyDocuments(req: Request, query: Record<string, any> = {}): Promise<MyDocumentItem[]> {
    const projectUid = query['project_uid'] as string | undefined;
    const committeeUid = query['committee_uid'] as string | undefined;

    logger.info(req, 'get_my_documents', 'Starting 4-stage document aggregation', { project_uid: projectUid, committee_uid: committeeUid });

    // Stage 1 — Fetch committee memberships and (when not committee-scoped) past occurrence IDs.
    // occurrenceIds are skipped when committeeUid is set because all fetchers query via
    // committee parent refs directly and never read occurrenceIds in that path.
    const [myCommittees, occurrenceIds] = await Promise.all([
      this.committeeService.getMyCommittees(req, projectUid).catch((err) => {
        logger.warning(req, 'get_my_documents', 'Failed to fetch committee memberships, returning empty', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return [] as MyCommittee[];
      }),
      committeeUid
        ? Promise.resolve([] as string[])
        : this.userService.getPastMeetingOccurrenceIds(req).catch((err) => {
            logger.warning(req, 'get_my_documents', 'Failed to fetch past meeting occurrence IDs, returning empty', {
              error: err instanceof Error ? err.message : 'Unknown error',
            });
            return [] as string[];
          }),
    ]);

    // When scoped to a specific committee, filter memberships to that committee only.
    const scopedCommittees = committeeUid ? myCommittees.filter((c) => c.uid === committeeUid) : myCommittees;

    // A committee-scoped request is not gated on membership: committee links come from the
    // user's memberships (empty for non-members), while meeting and mailing list artifacts are
    // queried by committee ref and the query service enforces per-resource access.

    // Stage 2 — Fetch all raw items in parallel (no meeting enrichment yet).
    // When committeeUid is set, each fetcher queries directly by committee parent ref
    // (v1_meeting_attachment, v1_past_meeting_attachment, v1_past_meeting_recording,
    // v1_past_meeting_transcript, v1_past_meeting_summary all carry committee:{uid} parent
    // refs per the meeting service indexer contract). No intermediate meeting/occurrence ID
    // lookup needed — eliminates the previous two-step Stage 1.5 approach.
    const [committeeLinkItems, groupsioItems, rawMeetingAttachments, rawPastAttachments, rawPastRecordings, rawTranscripts, rawSummaries] = await Promise.all([
      this.getCommitteeDocuments(req, scopedCommittees),
      this.getGroupsIOArtifacts(req, projectUid ?? scopedCommittees.find((c) => c.project_uid)?.project_uid, committeeUid),
      this.fetchRawMeetingAttachments(req, projectUid, committeeUid),
      this.fetchRawPastMeetingAttachments(req, occurrenceIds, projectUid, committeeUid),
      this.fetchRawPastMeetingRecordings(req, occurrenceIds, projectUid, committeeUid),
      this.fetchRawPastMeetingTranscripts(req, occurrenceIds, projectUid, committeeUid),
      this.fetchRawPastMeetingSummaries(req, occurrenceIds, projectUid, committeeUid),
    ]);

    // Stage 3 — Batch all unique meeting IDs across all meeting-linked sources into ONE fetch
    const allMeetingIds = [
      ...new Set(
        [
          ...rawMeetingAttachments.map((a) => a.meeting_id),
          ...rawPastAttachments.map((a) => a.meeting_id),
          ...rawPastRecordings.map((r) => r.meeting_id),
          ...rawTranscripts.map((t) => t.meeting_id),
          ...rawSummaries.map((s) => s.meeting_id),
        ].filter(Boolean)
      ),
    ];

    const meetingDetails =
      allMeetingIds.length > 0 ? await this.fetchMeetingDetails(req, allMeetingIds) : new Map<string, { title: string; project_uid: string }>();

    const meetingAttachmentItems = this.mapMeetingAttachments(rawMeetingAttachments, meetingDetails);
    const pastMeetingItems = [
      ...this.mapPastMeetingAttachments(rawPastAttachments, meetingDetails),
      ...this.mapPastMeetingRecordings(rawPastRecordings, meetingDetails),
      ...this.mapPastMeetingTranscripts(rawTranscripts, meetingDetails),
      ...this.mapPastMeetingSummaries(rawSummaries, meetingDetails),
    ];

    const allDocuments = [...committeeLinkItems, ...groupsioItems, ...meetingAttachmentItems, ...pastMeetingItems];

    // Stage 4 — Resolve foundation names for docs that have a foundationUid but no foundationName
    const needsNameResolution: MyDocumentSource[] = ['file', 'recording', 'transcript', 'summary', 'meeting', 'mailing_list'];
    const foundationUids = [
      ...new Set(
        allDocuments.filter((d) => needsNameResolution.includes(d.source) && d.foundationUid && !d.foundationName).map((d) => d.foundationUid as string)
      ),
    ];

    const foundationNames = await this.fetchProjectNames(req, foundationUids);

    const enrichedDocuments = allDocuments.map((doc) => {
      if (needsNameResolution.includes(doc.source) && doc.foundationUid && !doc.foundationName) {
        const name = foundationNames.get(doc.foundationUid);
        return name ? { ...doc, foundationName: name } : doc;
      }
      return doc;
    });

    logger.info(req, 'get_my_documents', 'Completed 4-stage document aggregation', {
      committee_docs: committeeLinkItems.length,
      mailing_list_artifacts: groupsioItems.length,
      meeting_attachments: meetingAttachmentItems.length,
      past_meeting_items: pastMeetingItems.length,
      total: enrichedDocuments.length,
    });

    return enrichedDocuments;
  }

  /**
   * Counts every document a group's Documents tab can list — links, uploaded files, mailing list
   * artifacts and meeting attachments, recordings, transcripts and summaries — without fetching rows.
   * Folders are not counted: they are indexed as their own `committee_link_folder` type, separate from
   * `committee_link`. The total is all-or-nothing: if any source fails or reports `has_more`, this
   * throws so the caller can hide the badge instead of presenting a partial total as exact. The one
   * exception is the query service's documented "unsatisfiable filter" 400 (the filter names a
   * dimension no indexed document of that type carries): it is raised only for a zero result, so that
   * source genuinely counts as 0 (#6184).
   */
  public async getCommitteeDocumentCount(req: Request, committeeUid: string): Promise<number> {
    logger.debug(req, 'get_committee_document_count', 'Counting committee documents', { committee_uid: committeeUid });

    const byTag = ['committee_link', 'committee_document', 'groupsio_artifact'].map((type) => ({ type, tags: `committee_uid:${committeeUid}` }));
    const byParent = ['v1_meeting_attachment', 'v1_past_meeting_attachment'].map((type) => ({ type, parent: `committee:${committeeUid}` }));
    // An organizer's delete leaves these in the index as tombstones, which the count endpoint can't leave out,
    // so they are listed and counted without the deleted ones, matching what the Documents tab shows.
    const artifactTypes = ['v1_past_meeting_recording', 'v1_past_meeting_transcript', 'v1_past_meeting_summary'];

    // Soft-deleted mailing list artifacts stay indexed, and the count endpoint has no negative filter, so they are counted
    // by their `deleted:true` tag and taken off the total below. This source goes last: the total reads it from the end.
    const deleted = { type: 'groupsio_artifact', tags_all: [`committee_uid:${committeeUid}`, DELETED_ARTIFACT_TAG] };

    const counts = await Promise.all([
      ...[...byTag, ...byParent].map((params) => this.countDocumentSource(req, committeeUid, params.type, () => this.countQueryResources(req, params))),
      ...artifactTypes.map((type) =>
        this.countDocumentSource(req, committeeUid, type, () => this.countLivePastMeetingArtifacts(req, type, `committee:${committeeUid}`))
      ),
      this.countDocumentSource(req, committeeUid, deleted.type, () => this.countQueryResources(req, deleted)),
    ]);

    const deletedCount = counts[counts.length - 1];
    const liveCount = counts.slice(0, -1).reduce((total, count) => total + count, 0);
    return Math.max(0, liveCount - deletedCount);
  }

  /**
   * Lists the documents (files and links) shared on one mailing list, for its details page.
   *
   * The caller has already read the list through the query service, which only returns lists the user may view, so no
   * further read check is made. `mailingList.writer` is the writer flag from that same read and decides whether the
   * rows carry Rename and Delete, so this costs no extra permission call.
   */
  public async getMailingListDocuments(req: Request, mailingList: GroupsIOMailingList): Promise<MyDocumentItem[]> {
    // Artifacts are tagged with the list's numeric group id; a list without one has nothing to show.
    if (mailingList.group_id == null) {
      logger.debug(req, 'get_mailing_list_documents', 'Mailing list has no group id, returning no documents', { mailing_list_uid: mailingList.uid });
      return [];
    }

    // A failed or incomplete fetch is an error here, not an empty list: the page has a load-error state, and a silent
    // fallback would read as "no documents" or show a truncated list with a wrong count.
    const artifacts = await this.fetchLiveGroupsIOArtifacts(req, `group_id:${mailingList.group_id}`, { strict: true });
    const listInfo = { title: getMailingListDisplayName(mailingList), uid: mailingList.uid };

    return artifacts.map((a) => this.toMailingListDocumentItem(a, listInfo, mailingList.writer === true));
  }

  /**
   * Fetches the groupsio artifacts matching a tag from the query service, leaving out soft-deleted ones.
   *
   * By default failures are logged and give an empty list, and a partial fetch returns the rows read so far, so a broken
   * source never takes the combined Documents page down. With `strict`, a failure or an incomplete fetch throws instead,
   * for a caller that can show its own error and must not present a truncated list as complete. A filter no artifact
   * satisfies (nothing is indexed under the tag yet) is an empty list either way.
   */
  public async fetchLiveGroupsIOArtifacts(
    req: Request,
    tags: string | string[],
    options: { strict?: boolean; pageSize?: number } = {}
  ): Promise<GroupsIOArtifactQueryResult[]> {
    const { strict = false, pageSize } = options;
    logger.debug(req, 'get_my_documents', 'Fetching groupsio artifacts', { tags });

    const indexedArtifacts = await fetchAllQueryResources<GroupsIOArtifactQueryResult>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOArtifactQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'groupsio_artifact',
          tags,
          ...(pageSize && { page_size: pageSize }),
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: strict }
    ).catch((err) => {
      if (isUnsatisfiableFilterError(err)) {
        logger.debug(req, 'get_my_documents', 'groupsio_artifact filter is unsatisfiable, no mailing list documents', { tags });
        return [];
      }
      if (strict) {
        throw err;
      }
      logger.warning(req, 'get_my_documents', 'Failed to fetch groupsio artifacts', {
        tags,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });

    // Soft-deleted artifacts stay indexed (so history is kept); the list just doesn't show them.
    const artifacts = indexedArtifacts.filter((a) => !isArtifactDeleted(a));

    logger.info(req, 'get_my_documents', 'Fetched groupsio artifacts', {
      tags,
      artifact_count: artifacts.length,
      deleted_count: indexedArtifacts.length - artifacts.length,
    });

    return artifacts;
  }

  /**
   * Resolves mailing list display names for a set of groupsio artifacts by batching
   * groupsio_mailing_list lookups using project_uid tags, then matching on the
   * numeric group_id field. Returns a map of group_id (number) → mailing list title.
   */
  public async fetchMailingLists(req: Request, artifacts: GroupsIOArtifactQueryResult[]): Promise<Map<number, { title: string; uid: string }>> {
    const projectUids = [...new Set(artifacts.map((a) => a.project_uid).filter(Boolean) as string[])];
    if (projectUids.length === 0) return new Map();

    logger.debug(req, 'get_my_documents', 'Resolving mailing list names', { project_uid_count: projectUids.length });

    const batches: string[][] = [];
    for (let i = 0; i < projectUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(projectUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    const batchResults = await Promise.allSettled(
      batches.map((batch) =>
        fetchAllQueryResources<GroupsIOMailingList>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'groupsio_mailing_list',
              tags: batch.map((uid) => `project_uid:${uid}`),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );

    const listByGroupId = new Map<number, { title: string; uid: string }>();
    for (const [i, result] of batchResults.entries()) {
      if (result.status === 'fulfilled') {
        for (const ml of result.value) {
          const mailingListName = getMailingListDisplayName(ml);
          if (ml.group_id != null && mailingListName) {
            listByGroupId.set(ml.group_id, { title: mailingListName, uid: ml.uid });
          }
        }
      } else {
        logger.warning(req, 'get_my_documents', 'Failed to resolve mailing list names for batch, names will be omitted', {
          batch_index: i,
          error: result.reason instanceof Error ? result.reason.message : 'Unknown error',
        });
      }
    }
    return listByGroupId;
  }

  /** Runs one source's count; an unsatisfiable filter counts as zero, any other failure fails the total. */
  private async countDocumentSource(req: Request, committeeUid: string, type: string, count: () => Promise<number>): Promise<number> {
    try {
      return await count();
    } catch (err) {
      if (isUnsatisfiableFilterError(err)) {
        logger.debug(req, 'get_committee_document_count', 'Source filter is unsatisfiable, counting it as zero', {
          committee_uid: committeeUid,
          type,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return 0;
      }
      logger.warning(req, 'get_committee_document_count', 'Failed to count a document source, the total is unavailable', {
        committee_uid: committeeUid,
        type,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      throw err;
    }
  }

  private async countQueryResources(req: Request, params: Record<string, string | string[]>): Promise<number> {
    const { count, has_more } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources/count',
      'GET',
      params
    );
    if (has_more) {
      throw new Error('Count is incomplete (has_more)');
    }
    return count;
  }

  /**
   * Counts a past meeting artifact type under `parent`, leaving out the ones an organizer deleted. Pages are fetched
   * at the query service's largest size, so a committee's artifacts usually take one request. If even that hits the
   * pagination cap, the plain count is used instead (it includes deleted ones), so the badge stays rather than vanishing.
   */
  private async countLivePastMeetingArtifacts(req: Request, type: string, parent: string): Promise<number> {
    try {
      const resources = await fetchAllQueryResources<PastMeetingArtifactTombstone>(
        req,
        (pageToken) =>
          this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingArtifactTombstone>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type,
            parent,
            page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
            ...(pageToken && { page_token: pageToken }),
          }),
        { failOnPartial: true }
      );
      return resources.filter((resource) => !isPastMeetingArtifactDeleted(resource)).length;
    } catch (err) {
      if (!(err instanceof MicroserviceError && err.code === 'QUERY_SERVICE_PAGINATION_LIMIT')) throw err;
      logger.debug(req, 'get_committee_document_count', 'Too many artifacts to list, counting them with deleted ones included', { type, parent });
      return this.countQueryResources(req, { type, parent });
    }
  }

  // ─── Committee / Group Documents ────────────────────────────────────────────

  private async getCommitteeDocuments(req: Request, myCommittees: MyCommittee[]): Promise<MyDocumentItem[]> {
    if (myCommittees.length === 0) {
      return [];
    }

    logger.debug(req, 'get_my_documents', 'Fetching committee links using filters_or', {
      committee_count: myCommittees.length,
    });

    const filtersOr = myCommittees.map((c) => `committee_uid:${c.uid}`);

    // Fetch committee link documents (links and folders) via filters_or
    const linkAttachments = await fetchAllQueryResources<CommitteeLinkQueryResult>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeLinkQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'committee_link',
        filters_or: filtersOr,
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch committee links via query service, falling back', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });

    const committeeMap = new Map(myCommittees.map((c) => [c.uid, c]));

    return linkAttachments
      .filter((link) => link.url) // skip folders
      .map((link): MyDocumentItem => {
        const committee = link.committee_uid ? committeeMap.get(link.committee_uid) : undefined;
        return {
          id: `committee_link:${link.uid}`,
          name: link.name,
          source: 'link' as MyDocumentSource,
          foundationName: committee?.foundation_name || committee?.project_name || '',
          foundationUid: committee?.project_uid || undefined,
          groupOrMeetingName: committee?.name || '',
          groupOrMeetingUid: committee?.uid || link.committee_uid || '',
          date: link.created_at || '',
          url: link.url,
        };
      });
  }

  // ─── GroupsIO / Mailing List Artifacts ──────────────────────────────────────

  private async getGroupsIOArtifacts(req: Request, projectUid?: string, committeeUid?: string): Promise<MyDocumentItem[]> {
    let tags: string;
    if (committeeUid) {
      tags = `committee_uid:${committeeUid}`;
    } else if (projectUid) {
      tags = `project_uid:${projectUid}`;
    } else {
      return [];
    }

    const artifacts = await this.fetchLiveGroupsIOArtifacts(req, tags);

    const mailingListByGroupId = await this.fetchMailingLists(req, artifacts);
    const writableMailingListUids = await getWritableMailingListUids(
      req,
      this.accessCheckService,
      [...mailingListByGroupId.values()].map((ml) => ml.uid)
    );

    return artifacts.map((a) => {
      const mailingList = a.group_id ? mailingListByGroupId.get(a.group_id) : undefined;
      return this.toMailingListDocumentItem(a, mailingList, mailingList ? writableMailingListUids.has(mailingList.uid) : false);
    });
  }

  /** Maps an indexed artifact to a document row; `mailingList` is the list it was shared on, when it could be resolved. */
  private toMailingListDocumentItem(
    a: GroupsIOArtifactQueryResult,
    mailingList: { title: string; uid: string } | undefined,
    writable: boolean
  ): MyDocumentItem {
    const url = a.type === 'link' ? a.link_url : (a.download_url ?? a.link_url);
    const mailingListName = mailingList?.title;
    return {
      id: `${MAILING_LIST_ARTIFACT_UID_PREFIX}${a.artifact_id}`,
      name: getArtifactDisplayName(a, mailingListName || a.artifact_id),
      source: 'mailing_list' as MyDocumentSource,
      foundationName: '',
      foundationUid: a.project_uid || undefined,
      groupOrMeetingName: mailingListName || '',
      groupOrMeetingUid: a.committee_uid || '',
      date: a.last_posted_at || a.created_at || '',
      url,
      mailingListId: a.group_id ? String(a.group_id) : undefined,
      mailingListUid: mailingList?.uid,
      mailingListWritable: writable,
      fileType: a.media_type,
      documentKind: a.type === 'link' ? 'link' : 'file',
    };
  }

  // ─── Foundation Name Resolution ─────────────────────────────────────────────

  /**
   * Resolves a batch of project UIDs to display names via the project service HTTP API.
   * Uses bounded parallelism (10 concurrent) to avoid overwhelming upstream.
   * UIDs that fail or return no name are silently omitted from the result map.
   */
  private async fetchProjectNames(req: Request, uids: string[]): Promise<Map<string, string>> {
    if (uids.length === 0) return new Map();

    logger.debug(req, 'get_my_documents', 'Resolving foundation names via project service', { uid_count: uids.length });

    const CONCURRENCY = 10;
    const nameMap = new Map<string, string>();

    for (let i = 0; i < uids.length; i += CONCURRENCY) {
      const batch = uids.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map((uid) =>
          this.microserviceProxy.proxyRequest<{ name: string }>(req, 'LFX_V2_SERVICE', `/projects/${uid}`, 'GET').catch((err) => {
            logger.debug(req, 'get_my_documents', 'Failed to fetch project name, skipping', {
              uid,
              error: err instanceof Error ? err.message : String(err),
            });
            return null;
          })
        )
      );
      batch.forEach((uid, j) => {
        const p = results[j];
        if (p?.name) nameMap.set(uid, p.name);
      });
    }

    return nameMap;
  }

  // ─── Meeting Enrichment ─────────────────────────────────────────────────────

  /**
   * Fetches meeting details (title, project_uid, project_name) for a set of meeting IDs
   * using bounded parallelism (10 concurrent requests) to avoid overwhelming upstream.
   * Returns a map of meeting_id → enrichment data; missing/failed IDs are silently omitted.
   */
  private async fetchMeetingDetails(req: Request, meetingIds: string[]): Promise<MeetingDetails> {
    const CONCURRENCY = 10;
    const map: MeetingDetails = new Map();

    for (let i = 0; i < meetingIds.length; i += CONCURRENCY) {
      const batch = meetingIds.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map((id) =>
          this.microserviceProxy.proxyRequest<{ title: string; project_uid: string }>(req, 'LFX_V2_SERVICE', `/itx/meetings/${id}`, 'GET').catch((err) => {
            logger.debug(req, 'fetch_meeting_details', 'Failed to fetch meeting details, skipping', {
              meeting_id: id,
              error: err instanceof Error ? err.message : String(err),
            });
            return null;
          })
        )
      );
      batch.forEach((id, j) => {
        const m = results[j];
        if (m?.title) map.set(id, m);
      });
    }

    return map;
  }

  // ─── Upcoming Meeting Attachments ───────────────────────────────────────────

  private async fetchRawMeetingAttachments(req: Request, projectUid?: string, committeeUid?: string): Promise<MeetingAttachment[]> {
    if (committeeUid) {
      // Committee Documents tab: query directly by committee parent ref.
      // v1_meeting_attachment carries committee:{uid} parent refs per the indexer contract.
      logger.debug(req, 'get_my_documents', 'Fetching meeting attachments via committee parent ref', { committee_uid: committeeUid });
      return fetchAllQueryResources<MeetingAttachment>(req, (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting_attachment',
          parent: `committee:${committeeUid}`,
          ...(pageToken && { page_token: pageToken }),
        })
      ).catch((err) => {
        if (isUnsatisfiableFilterError(err)) {
          logger.debug(req, 'get_my_documents', 'v1_meeting_attachment filter is unsatisfiable, no meeting attachments', { committee_uid: committeeUid });
          return [];
        }
        logger.warning(req, 'get_my_documents', 'Failed to fetch meeting attachments by committee parent ref', {
          committee_uid: committeeUid,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
        return [];
      });
    }

    // Me lens: gate on meetings the user is registered for
    logger.debug(req, 'get_my_documents', 'Fetching user meeting registrations for attachments');
    const email = getEffectiveEmail(req) ?? undefined;
    const meetingIds = await this.userService.getUserRegisteredMeetingIds(req, email).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch user meeting registrations, returning empty', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return new Set<string>();
    });

    if (meetingIds.size === 0) return [];

    const filtersOr = Array.from(meetingIds).map((id) => `meeting_id:${id}`);
    logger.debug(req, 'get_my_documents', 'Fetching meeting attachments via filters_or', { meeting_count: meetingIds.size });

    return fetchAllQueryResources<MeetingAttachment>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'v1_meeting_attachment',
        filters_or: filtersOr,
        ...(projectUid && { tags: `project_uid:${projectUid}` }),
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch meeting attachments', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  private mapMeetingAttachments(attachments: MeetingAttachment[], meetingDetails: MeetingDetails): MyDocumentItem[] {
    return attachments.map((a): MyDocumentItem => {
      const meeting = meetingDetails.get(a.meeting_id);
      return {
        id: `meeting_attachment:${a.uid}`,
        name: a.name,
        source: a.type === 'file' ? ('file' as MyDocumentSource) : ('meeting' as MyDocumentSource),
        foundationName: '',
        foundationUid: meeting?.project_uid || undefined,
        groupOrMeetingName: meeting?.title || '',
        groupOrMeetingUid: a.meeting_id,
        date: a.created_at,
        url: a.link,
        attachmentUid: a.uid,
        meetingId: a.meeting_id,
        fileType: a.file_content_type,
      };
    });
  }

  // ─── Committee Parent Ref Helper ─────────────────────────────────────────────

  private async fetchByCommitteeParentRef<T>(req: Request, type: string, committeeUid: string, resourceLabel: string): Promise<T[]> {
    logger.debug(req, 'get_my_documents', `Fetching ${resourceLabel} via committee parent ref`, { committee_uid: committeeUid });
    return fetchAllQueryResources<T>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<T>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type,
        parent: `committee:${committeeUid}`,
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      if (isUnsatisfiableFilterError(err)) {
        logger.debug(req, 'get_my_documents', `${type} filter is unsatisfiable, no ${resourceLabel}`, { committee_uid: committeeUid });
        return [];
      }
      logger.warning(req, 'get_my_documents', `Failed to fetch ${resourceLabel} by committee parent ref`, {
        committee_uid: committeeUid,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  // ─── Past Meeting Items (Attachments + Recordings) ──────────────────────────

  private async fetchRawPastMeetingAttachments(
    req: Request,
    occurrenceIds: string[],
    projectUid?: string,
    committeeUid?: string
  ): Promise<PastMeetingAttachment[]> {
    if (committeeUid) {
      return this.fetchByCommitteeParentRef<PastMeetingAttachment>(req, 'v1_past_meeting_attachment', committeeUid, 'past meeting attachments');
    }

    if (occurrenceIds.length === 0) return [];

    const filtersOr = occurrenceIds.map((id) => `meeting_and_occurrence_id:${id}`);
    logger.debug(req, 'get_my_documents', 'Fetching past meeting attachments via filters_or', { occurrence_count: occurrenceIds.length });

    return fetchAllQueryResources<PastMeetingAttachment>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'v1_past_meeting_attachment',
        filters_or: filtersOr,
        ...(projectUid && { tags: `project_uid:${projectUid}` }),
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch past meeting attachments', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  private mapPastMeetingAttachments(attachments: PastMeetingAttachment[], meetingDetails: MeetingDetails): MyDocumentItem[] {
    return attachments.map((a): MyDocumentItem => {
      const meeting = meetingDetails.get(a.meeting_id);
      return {
        id: `past_meeting_attachment:${a.uid}`,
        name: a.name,
        source: a.type === 'file' ? ('file' as MyDocumentSource) : ('meeting' as MyDocumentSource),
        foundationName: '',
        foundationUid: meeting?.project_uid || undefined,
        groupOrMeetingName: meeting?.title || '',
        groupOrMeetingUid: a.meeting_and_occurrence_id,
        date: a.created_at,
        url: a.link,
        attachmentUid: a.uid,
        pastMeetingId: a.meeting_and_occurrence_id,
        fileType: a.file_content_type,
      };
    });
  }

  private async fetchRawPastMeetingRecordings(
    req: Request,
    occurrenceIds: string[],
    projectUid?: string,
    committeeUid?: string
  ): Promise<PastMeetingRecordingQueryResult[]> {
    if (committeeUid) {
      return this.fetchByCommitteeParentRef<PastMeetingRecordingQueryResult>(req, 'v1_past_meeting_recording', committeeUid, 'past meeting recordings');
    }

    if (occurrenceIds.length === 0) return [];

    const filtersOr = occurrenceIds.map((id) => `meeting_and_occurrence_id:${id}`);
    logger.debug(req, 'get_my_documents', 'Fetching past meeting recordings via filters_or', { occurrence_count: occurrenceIds.length });

    return fetchAllQueryResources<PastMeetingRecordingQueryResult>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingRecordingQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'v1_past_meeting_recording',
        filters_or: filtersOr,
        ...(projectUid && { tags: `project_uid:${projectUid}` }),
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch past meeting recordings', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  private mapPastMeetingRecordings(recordings: PastMeetingRecordingQueryResult[], meetingDetails: MeetingDetails): MyDocumentItem[] {
    // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
    return recordings
      .filter((r) => !isPastMeetingArtifactDeleted(r))
      .map((r): MyDocumentItem => {
        const meeting = meetingDetails.get(r.meeting_id);
        const url = r.sessions?.[0]?.share_url ?? r.recording_files?.[0]?.play_url;
        return {
          id: `past_meeting_recording:${r.id}`,
          name: r.title || 'Recording',
          source: 'recording' as MyDocumentSource,
          foundationName: '',
          foundationUid: meeting?.project_uid || undefined,
          groupOrMeetingName: meeting?.title || '',
          groupOrMeetingUid: r.meeting_and_occurrence_id,
          date: r.start_time || r.created_at,
          url,
          pastMeetingId: r.meeting_and_occurrence_id,
          fileType: r.recording_files?.[0]?.file_type,
        };
      });
  }

  // ─── Past Meeting Transcripts ────────────────────────────────────────────────

  private async fetchRawPastMeetingTranscripts(
    req: Request,
    occurrenceIds: string[],
    projectUid?: string,
    committeeUid?: string
  ): Promise<PastMeetingTranscriptQueryResult[]> {
    if (committeeUid) {
      return this.fetchByCommitteeParentRef<PastMeetingTranscriptQueryResult>(req, 'v1_past_meeting_transcript', committeeUid, 'past meeting transcripts');
    }

    if (occurrenceIds.length === 0) return [];

    const filtersOr = occurrenceIds.map((id) => `meeting_and_occurrence_id:${id}`);
    logger.debug(req, 'get_my_documents', 'Fetching past meeting transcripts via filters_or', { occurrence_count: occurrenceIds.length });

    return fetchAllQueryResources<PastMeetingTranscriptQueryResult>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingTranscriptQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'v1_past_meeting_transcript',
        filters_or: filtersOr,
        ...(projectUid && { tags: `project_uid:${projectUid}` }),
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch past meeting transcripts', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  private mapPastMeetingTranscripts(transcripts: PastMeetingTranscriptQueryResult[], meetingDetails: MeetingDetails): MyDocumentItem[] {
    // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
    return transcripts
      .filter((t) => !isPastMeetingArtifactDeleted(t))
      .map((t): MyDocumentItem => {
        const meeting = meetingDetails.get(t.meeting_id);
        const url = t.sessions?.[0]?.share_url ?? t.recording_files?.[0]?.download_url;
        return {
          id: `past_meeting_transcript:${t.id}`,
          name: t.title || 'Transcript',
          source: 'transcript' as MyDocumentSource,
          foundationName: '',
          foundationUid: meeting?.project_uid || undefined,
          groupOrMeetingName: meeting?.title || '',
          groupOrMeetingUid: t.meeting_and_occurrence_id,
          date: t.start_time || t.created_at,
          url,
          pastMeetingId: t.meeting_and_occurrence_id,
        };
      });
  }

  // ─── Past Meeting Summaries ──────────────────────────────────────────────────

  private async fetchRawPastMeetingSummaries(
    req: Request,
    occurrenceIds: string[],
    projectUid?: string,
    committeeUid?: string
  ): Promise<PastMeetingSummaryQueryResult[]> {
    if (committeeUid) {
      return this.fetchByCommitteeParentRef<PastMeetingSummaryQueryResult>(req, 'v1_past_meeting_summary', committeeUid, 'past meeting summaries');
    }

    if (occurrenceIds.length === 0) return [];

    const filtersOr = occurrenceIds.map((id) => `meeting_and_occurrence_id:${id}`);
    logger.debug(req, 'get_my_documents', 'Fetching past meeting summaries via filters_or', { occurrence_count: occurrenceIds.length });

    return fetchAllQueryResources<PastMeetingSummaryQueryResult>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingSummaryQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'v1_past_meeting_summary',
        filters_or: filtersOr,
        ...(projectUid && { tags: `project_uid:${projectUid}` }),
        ...(pageToken && { page_token: pageToken }),
      })
    ).catch((err) => {
      logger.warning(req, 'get_my_documents', 'Failed to fetch past meeting summaries', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return [];
    });
  }

  private mapPastMeetingSummaries(summaries: PastMeetingSummaryQueryResult[], meetingDetails: MeetingDetails): MyDocumentItem[] {
    // An organizer's delete leaves a tombstone in the index; it is gone from Documents too.
    return summaries
      .filter((s) => !isPastMeetingArtifactDeleted(s))
      .map((s): MyDocumentItem => {
        const meeting = meetingDetails.get(s.meeting_id);
        // edited_content is an empty string (not absent) for a summary nobody edited, so `??` would never fall back to content.
        const summaryContent = s.edited_content || s.content;
        return {
          id: `past_meeting_summary:${s.id}`,
          name: s.summary_title || s.zoom_meeting_topic || 'Meeting Summary',
          source: 'summary' as MyDocumentSource,
          foundationName: '',
          foundationUid: meeting?.project_uid || undefined,
          groupOrMeetingName: meeting?.title || '',
          groupOrMeetingUid: s.meeting_and_occurrence_id,
          date: s.summary_start_time || s.created_at,
          pastMeetingId: s.meeting_and_occurrence_id,
          summaryUid: s.id,
          summaryContent,
        };
      });
  }
}
